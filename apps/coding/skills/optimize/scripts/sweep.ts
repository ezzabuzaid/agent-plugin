import { hash } from 'node:crypto';
import { loadavg } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { ErrGroup } from '@zukhruf/async';
import { ConsumerGroup, type Format } from '@zukhruf/checkpoint';
import { SqliteCheckpointStore } from '@zukhruf/checkpoint/sqlite';
import { defaultRng } from '@zukhruf/random';
import {
  type Ban,
  type Configuration,
  type Factors,
  type Run,
  type Scalar,
  SearchSpace,
  SearchSpaceError,
  coveringArray,
  fractional,
  grid,
  responseSurface,
  runs,
  sample,
} from '@zukhruf/search-space';
import { Shutdown } from '@zukhruf/shutdown';
import { open } from '@zukhruf/sqlite-open';

import {
  type FactorValues,
  type Meta,
  type Response,
  declareTables,
  insertResponses,
  isFactorValues,
  label,
  readMeta,
  writeMeta,
} from './sweep-store.ts';

const usage = `Usage: node scripts/dist/sweep.mjs <experiment.ts> [--design screen] [--seed 1] [--replicates 10] [--limit 1] [--db sweep.sqlite]

Runs the configurations of a design in a seeded random order, each replicate
shuffled on its own, and stores each response in SQLite. A stopped sweep
(Ctrl-C) resumes where its last commit ended when run again with the same
design, seed and replicates.

<experiment.ts> exports plain data and one function, and needs no package
(assets/experiment.ts is a template; scripts/experiment.ts has its types):
  factors    each factor a list of levels [{ value, source }, ...] or a range
             { type: 'int' | 'float', low, high, step? | log?, source }
  bans       optional: [{ when: { factor: [values] | { gt, gte, lt, lte } },
             source }, ...], the combinations that cannot run
  baseline   the values of the configuration every variant is compared with
  measure    (values, signal) => Promise<{ value: number; output: string }>
             value is the response; output is what the run returned, held
             to the baseline's output (the oracle)

  --design D       screen (default): the baseline and each other level of
                   one factor at a time (a range: its low and high)
                   grid | sample=N | response-surface[=face-centered|box-behnken]
                   | fractional=K | covering=T; the baseline is always added
  --seed N         seeds the run order and sample= (default 1)
  --replicates N   runs of the whole design, each shuffled (default 10)
  --limit N        runs at once (default 1; keep 1 for timings)
  --db PATH        the SQLite file (default sweep.sqlite)
  -h, --help       print this help`;

type Design =
  | { readonly kind: 'screen' }
  | { readonly kind: 'grid' }
  | { readonly kind: 'sample'; readonly n: number }
  | {
      readonly kind: 'response-surface';
      readonly design: 'face-centered' | 'box-behnken';
    }
  | { readonly kind: 'fractional'; readonly reduction: number }
  | { readonly kind: 'covering'; readonly strength: number };

type Measured = { readonly value: number; readonly output: string };

type Measure = (values: FactorValues, signal: AbortSignal) => Promise<unknown>;

type Experiment = {
  readonly space: SearchSpace<Factors>;
  readonly baseline: Configuration<Factors>;
  readonly measure: Measure;
};

class UsageError extends Error {
  override name = 'UsageError';
}

/** The database holds another sweep, or the baseline broke its oracle. */
class RefusedError extends Error {
  override name = 'RefusedError';
}

function count(text: string | undefined, what: string): number {
  const value = Number(text);
  if (text === undefined || !Number.isInteger(value) || value < 1) {
    throw new UsageError(
      `${what} must be a whole number of at least 1, not "${text}".`,
    );
  }
  return value;
}

function parseDesign(text: string): Design {
  const [kind, argument] = text.split('=', 2);
  switch (kind) {
    case 'screen':
    case 'grid': {
      if (argument !== undefined) {
        throw new UsageError(`--design ${kind} takes no "=".`);
      }
      return { kind };
    }
    case 'sample': {
      return { kind, n: count(argument, '--design sample=N') };
    }
    case 'fractional': {
      return { kind, reduction: count(argument, '--design fractional=K') };
    }
    case 'covering': {
      return { kind, strength: count(argument, '--design covering=T') };
    }
    case 'response-surface': {
      if (
        argument === undefined ||
        argument === 'face-centered' ||
        argument === 'box-behnken'
      ) {
        return { kind, design: argument ?? 'face-centered' };
      }
      throw new UsageError(
        `--design response-surface takes =face-centered or =box-behnken, not "=${argument}".`,
      );
    }
    default: {
      throw new UsageError(`Unknown --design "${text}".`);
    }
  }
}

function designName(design: Design): string {
  switch (design.kind) {
    case 'screen':
    case 'grid': {
      return design.kind;
    }
    case 'sample': {
      return `sample=${design.n}`;
    }
    case 'response-surface': {
      return `response-surface=${design.design}`;
    }
    case 'fractional': {
      return `fractional=${design.reduction}`;
    }
    case 'covering': {
      return `covering=${design.strength}`;
    }
  }
}

type Screen = {
  readonly configurations: Configuration<Factors>[];
  readonly skipped: string[];
};

/** The factors that exist under the baseline's levels: the top ones and those its chosen levels own. */
function chosenFactors(
  factors: Factors,
  baseline: FactorValues,
): [string, Factors[string]][] {
  return Object.entries(factors).flatMap(([name, factor]) => {
    if ('type' in factor) return [[name, factor]];
    const chosen = factor.find((level) => level.value === baseline[name]);
    return [
      [name, factor],
      ...(chosen?.factors === undefined
        ? []
        : chosenFactors(chosen.factors, baseline)),
    ];
  });
}

function screen(space: SearchSpace<Factors>, baseline: FactorValues): Screen {
  const configurations: Configuration<Factors>[] = [];
  const skipped: string[] = [];
  for (const [name, factor] of chosenFactors(space.factors, baseline)) {
    const candidates: Scalar[] =
      'type' in factor
        ? [factor.low, factor.high]
        : factor.map((level) => level.value);
    for (const candidate of candidates.filter(
      (value) => value !== baseline[name],
    )) {
      try {
        configurations.push(
          space.configuration({
            ...baseline,
            [name]: candidate,
          }),
        );
      } catch (error) {
        if (!(error instanceof SearchSpaceError)) throw error;
        skipped.push(`${name}=${String(candidate)}: ${error.message}`);
      }
    }
  }
  return { configurations, skipped };
}

function generated(
  design: Exclude<Design, { readonly kind: 'screen' }>,
  space: SearchSpace<Factors>,
  seed: number,
): Configuration<Factors>[] {
  switch (design.kind) {
    case 'grid': {
      return [...grid(space)];
    }
    case 'sample': {
      return sample(space, design.n, defaultRng(seed));
    }
    case 'response-surface': {
      return responseSurface(space, { design: design.design });
    }
    case 'fractional': {
      return fractional(space, { reduction: design.reduction });
    }
    case 'covering': {
      return coveringArray(space, { strength: design.strength });
    }
  }
}

function designed(
  design: Design,
  space: SearchSpace<Factors>,
  baseline: FactorValues,
  seed: number,
): Screen {
  if (design.kind === 'screen') return screen(space, baseline);
  return { configurations: generated(design, space, seed), skipped: [] };
}

/** An object of factors; the SearchSpace constructor checks each factor. */
function isFactors(value: unknown): value is Factors {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A list; the SearchSpace constructor checks each ban. */
function isBans(value: unknown): value is readonly Ban<Factors>[] {
  return Array.isArray(value);
}

function isMeasure(value: unknown): value is Measure {
  return typeof value === 'function';
}

async function loadExperiment(file: string): Promise<Experiment> {
  const module: Record<string, unknown> = await import(
    pathToFileURL(resolve(file)).href
  );
  const { factors, bans = [], baseline, measure } = module;
  if (
    !isFactors(factors) ||
    !isBans(bans) ||
    !isFactorValues(baseline) ||
    !isMeasure(measure)
  ) {
    throw new UsageError(
      `${file} must export factors (an object of factors), optionally bans (a list), baseline (its values) and measure(values, signal).`,
    );
  }
  try {
    const space = new SearchSpace(factors, { bans });
    return { space, baseline: space.configuration(baseline), measure };
  } catch (error) {
    if (!(error instanceof SearchSpaceError)) throw error;
    throw new UsageError(`${file}: ${error.message}`);
  }
}

async function measured(
  experiment: Experiment,
  values: FactorValues,
  signal: AbortSignal,
): Promise<Measured> {
  const result = await experiment.measure(values, signal);
  if (
    typeof result === 'object' &&
    result !== null &&
    'value' in result &&
    typeof result.value === 'number' &&
    Number.isFinite(result.value) &&
    'output' in result &&
    typeof result.output === 'string'
  ) {
    return { value: result.value, output: result.output };
  }
  throw new TypeError(
    `measure(${JSON.stringify(values)}) gave ${JSON.stringify(result)}; it must give { value: a finite number, output: a string }.`,
  );
}

const sha256 = (text: string) => hash('sha256', text);

const nextRun: Format<number> = {
  version: 1,
  encode: (order) => order,
  decode: (version, json) => {
    if (version !== 1 || typeof json !== 'number') {
      throw new TypeError(
        `Unknown checkpoint position ${JSON.stringify(json)} of version ${version}`,
      );
    }
    return json;
  },
};

function refusal(db: string, stored: Meta, asked: Omit<Meta, 'oracle'>) {
  if (
    stored.design !== asked.design ||
    stored.seed !== asked.seed ||
    stored.replicates !== asked.replicates
  ) {
    return `${db} holds the sweep --design ${stored.design} --seed ${stored.seed} --replicates ${stored.replicates}, not --design ${asked.design} --seed ${asked.seed} --replicates ${asked.replicates}. Run with those options to resume it, or give another --db.`;
  }
  if (stored.baseline !== asked.baseline) {
    return `${db} holds a sweep of the baseline ${JSON.stringify(stored.baselineValues)}, not ${JSON.stringify(asked.baselineValues)}. Give another --db.`;
  }
  if (stored.fingerprint !== asked.fingerprint) {
    return `${db} holds a sweep of other configurations: the experiment's space changed since it started. Give another --db.`;
  }
  return undefined;
}

async function main(): Promise<void> {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      design: { type: 'string', default: 'screen' },
      seed: { type: 'string', default: '1' },
      replicates: { type: 'string', default: '10' },
      limit: { type: 'string', default: '1' },
      db: { type: 'string', default: 'sweep.sqlite' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (options.help) {
    console.log(usage);
    return;
  }
  const [file, ...rest] = positionals;
  if (file === undefined || rest.length > 0) {
    throw new UsageError('Give one experiment file.');
  }
  const design = parseDesign(options.design);
  const seed = Number(options.seed);
  if (!Number.isSafeInteger(seed) || seed < 0) {
    throw new UsageError(
      `--seed must be a whole number of at least 0, not "${options.seed}".`,
    );
  }
  const replicates = count(options.replicates, '--replicates');
  const limit = count(options.limit, '--limit');
  const db = resolve(options.db);

  const experiment = await loadExperiment(file);
  const { space, baseline } = experiment;
  const { configurations, skipped } = designed(
    design,
    space,
    baseline.values,
    seed,
  );
  for (const reason of skipped) console.log(`skipped ${reason}`);
  const withBaseline = [
    baseline,
    ...configurations.filter(
      (configuration) => configuration.id !== baseline.id,
    ),
  ];
  const list: Run<Factors>[] = runs(withBaseline, {
    randomize: defaultRng(seed),
    replicates,
  });
  const asked = {
    design: designName(design),
    seed,
    replicates,
    baseline: baseline.id,
    baselineValues: baseline.values,
    runs: list.length,
    fingerprint: sha256(
      list.map((run) => `${run.configuration.id}:${run.replicate}`).join('\n'),
    ),
  };

  using shutdown = new Shutdown();
  using database = open(db);
  SqliteCheckpointStore.declaration.apply(database, { rows: 'keep' });
  declareTables(database);
  const stored = readMeta(database);
  const refused = stored && refusal(db, stored, asked);
  if (refused !== undefined) throw new RefusedError(refused);

  const context = await new ConsumerGroup(
    'sweep',
    new SqliteCheckpointStore({ database }),
  ).claim(
    {
      stream: 'runs',
      partition: `${asked.design}/seed=${seed}/replicates=${replicates}`,
    },
    nextRun,
  );
  const start = context.checkpoint?.position ?? 0;
  console.log(
    `sweep ${asked.design}, seed ${seed}, ${replicates} replicates: ${withBaseline.length} configurations, ${list.length} runs, ${start} done; db ${db}`,
  );

  if (start < list.length) {
    const warmUp = await measured(experiment, baseline.values, shutdown.signal);
    const oracle = sha256(warmUp.output);
    if (stored === undefined) {
      writeMeta(database, { ...asked, oracle });
    } else if (stored.oracle !== oracle) {
      throw new RefusedError(
        `The baseline's warm-up output differs from the oracle ${db} recorded: the baseline is not deterministic, or what it measures changed. Freeze what varies (step 4) and start a new --db.`,
      );
    }
  }

  for (let at = start; at < list.length; at += limit) {
    const batch = list.slice(at, at + limit);
    const responses = await ErrGroup.map(
      batch,
      { limit, signal: shutdown.signal },
      async (run, signal): Promise<Response> => {
        const load = loadavg()[0] ?? Number.NaN;
        const { value, output } = await measured(
          experiment,
          run.configuration.values,
          signal,
        );
        return {
          run: run.order,
          configuration: run.configuration.id,
          values: run.configuration.values,
          replicate: run.replicate,
          value,
          output: sha256(output),
          load,
        };
      },
    ).catch((error: unknown) => {
      if (!shutdown.signal.aborted) throw error;
      return undefined;
    });
    if (responses === undefined) {
      console.log(
        `stopped: ${at} of ${list.length} runs committed in ${db}; run the same command to resume.`,
      );
      return;
    }
    await context.commit(at + batch.length, {
      write: (transaction) => {
        insertResponses(transaction, responses);
      },
    });
    for (const response of responses) {
      console.log(
        `run ${response.run + 1}/${list.length} replicate ${response.replicate + 1} ${label(response.values, baseline.values)}: ${response.value} (load ${response.load.toFixed(2)})`,
      );
    }
  }
  console.log(
    `done: ${list.length} runs in ${db}\nnext: node ${join(import.meta.dirname, `compare${extname(import.meta.filename)}`)} --db ${db}`,
  );
}

try {
  await main();
} catch (error) {
  if (error instanceof UsageError) {
    console.error(`${error.message}\n\n${usage}`);
    process.exit(2);
  }
  if (error instanceof RefusedError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
