import { hash } from 'node:crypto';
import { loadavg } from 'node:os';
import { extname, join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { ErrGroup } from '@zukhruf/async';
import {
  CheckpointStore,
  ConsumerGroup,
  type Format,
} from '@zukhruf/checkpoint';
import { SqliteDatabase } from '@zukhruf/database/sqlite';
import { defaultRng } from '@zukhruf/random';
import {
  type Ban,
  type Configuration,
  type Factors,
  type Run,
  SearchSpace,
  SearchSpaceError,
  coveringArray,
  fractional,
  grid,
  neighbourhood,
  responseSurface,
  runs,
  sample,
  screening,
} from '@zukhruf/search-space';
import { Shutdown } from '@zukhruf/shutdown';
import { open } from '@zukhruf/sqlite-open';
import { transaction } from '@zukhruf/sqlite-transaction';
import { mean } from '@zukhruf/statistics';

import {
  caseIds,
  checkedScores,
  exportedSplit,
  refusedDeclaration,
  refusedSplit,
} from './quality.ts';
import {
  type Declared,
  type FactorValues,
  type Meta,
  type Plan,
  type QualityResponse,
  type Response,
  type Scores,
  type Split,
  StaleSweepError,
  canonicalJson,
  declareTables,
  insertQualityResponses,
  insertResponses,
  insertSmoke,
  isBans,
  isDecisionRule,
  isFactorValues,
  isFactors,
  isMeasures,
  label,
  readCases,
  readMeta,
  writeMeta,
} from './sweep-store.ts';

const usage = `Usage: node scripts/dist/sweep.mjs <experiment.ts> [--design screening] [--seed 1] [--replicates N] [--limit 1] [--db sweep.sqlite] [--smoke]

Runs the configurations of a design in a seeded random order, each replicate
shuffled on its own, and stores each response in SQLite. A stopped sweep
(Ctrl-C) resumes where its last commit ended when run again with the same
design, seed and replicates.

<experiment.ts> exports plain data and one function, and needs no package
(scripts/experiment.ts has its types). A timing experiment
(assets/experiment.ts is a template) exports:
  factors    each factor a list of levels [{ value, source }, ...] or a range
             { type: 'int' | 'float', low, high, step? | log?, source }
  bans       optional: [{ when: { factor: [values] | { gt, gte, lt, lte } },
             source }, ...], the combinations that cannot run
  baseline   the values of the configuration every variant is compared with
  measure    (values, signal, { smoke }) => Promise<{ value: number; output: string }>
             value is the response; output is what the run returned, held
             to the baseline's output (the oracle)

A quality experiment (assets/quality-experiment.ts is a template) exports
factors, bans and baseline, and:
  measures   [{ name, higherIsBetter }, ...], each measure and its direction
  rule       { success: [names], guardrails: [{ measure, margin: { absolute }
             | { relative } }], secondaries: [names] }: the DecisionRule of
             @zukhruf/evals that decides ship or dont-ship. It names every
             measure; the database stores it, with the measures, before the
             first run and refuses a later run whose rule or measures differ
  measure    (values, signal, { smoke }) => Promise<{ [measure]: { [case id]:
             score } }>: the score of each case, the same cases in every
             configuration; the labels it scores against are the oracle
  split      { test: [case ids] }: the cases held out of the choice; every
             other case is a dev case. compare decides on the dev cases, and
             compare --test scores the test cases once, for the dev winner
             and the runner-up. A design of three or more configurations
             needs it: choosing the best of several on the cases you report
             favours the luckiest one, so sweep refuses it without a split.
             Two configurations under a rule fixed in advance need none. The
             database stores it and refuses a later run whose split differs

  --design D       screening (default): few runs, balanced per factor, that
                   show which factors matter (a range: its low and high)
                   neighbourhood: each change of one factor of the baseline
                   grid | sample=N | response-surface[=face-centered|box-behnken]
                   | fractional=K | covering=T; the baseline is always added
  --seed N         seeds the run order, screening and sample= (default 1)
  --replicates N   runs of the whole design, each shuffled (default 10 for
                   timing, 1 for quality: its cases are the pairing unit, and
                   the replicates of a case are averaged)
  --limit N        runs at once (default 1; keep 1 for timings)
  --db PATH        the SQLite file (default sweep.sqlite)
  --smoke          runs each configuration once with { smoke: true }, so
                   measure can read a subset, and records it in the db's
                   smoke table, which compare never reads; takes no
                   --replicates
  -h, --help       print this help`;

type Design =
  | { readonly kind: 'screening' }
  | { readonly kind: 'neighbourhood' }
  | { readonly kind: 'grid' }
  | { readonly kind: 'sample'; readonly n: number }
  | {
      readonly kind: 'response-surface';
      readonly design: 'face-centered' | 'box-behnken';
    }
  | { readonly kind: 'fractional'; readonly reduction: number }
  | { readonly kind: 'covering'; readonly strength: number };

type Measured = { readonly value: number; readonly output: string };

type Trial = { readonly smoke: boolean };

type Measure = (
  values: FactorValues,
  signal: AbortSignal,
  trial: Trial,
) => Promise<unknown>;

type Experiment = {
  readonly space: SearchSpace<Factors>;
  readonly baseline: Configuration<Factors>;
  readonly measure: Measure;
} & ({ readonly kind: 'timing' } | Quality);

type Quality = Declared & {
  readonly kind: 'quality';
  readonly split?: Split;
};

type Asked = Plan & ({ readonly kind: 'timing' } | Quality);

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
      `${what} must be a whole number of at least 1, not "${text ?? 'undefined'}".`,
    );
  }
  return value;
}

function parseDesign(text: string): Design {
  const [kind, argument] = text.split('=', 2);
  switch (kind) {
    case 'screening':
    case 'neighbourhood':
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
    case 'screening':
    case 'neighbourhood':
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

function generated(
  design: Design,
  space: SearchSpace<Factors>,
  baseline: Configuration<Factors>,
  seed: number,
): Configuration<Factors>[] {
  switch (design.kind) {
    case 'screening': {
      return screening(space, { random: defaultRng(seed) });
    }
    case 'neighbourhood': {
      return neighbourhood(space, baseline);
    }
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

/** The design's configurations; a design the space cannot give is a usage error with the package's reason. */
function designed(
  design: Design,
  space: SearchSpace<Factors>,
  baseline: Configuration<Factors>,
  seed: number,
): Configuration<Factors>[] {
  try {
    return generated(design, space, baseline, seed);
  } catch (error) {
    if (!(error instanceof SearchSpaceError)) throw error;
    throw new UsageError(`--design ${designName(design)}: ${error.message}`);
  }
}

function isMeasure(value: unknown): value is Measure {
  return typeof value === 'function';
}

const imported = <Module>(file: string): Promise<Module> =>
  import(pathToFileURL(resolve(file)).href);

async function loadExperiment(file: string): Promise<Experiment> {
  const {
    factors,
    bans = [],
    baseline,
    measure,
    measures,
    rule,
    split,
  } = await imported<Record<string, unknown>>(file);
  if (
    !isFactors(factors) ||
    !isBans(bans) ||
    !isFactorValues(baseline) ||
    !isMeasure(measure)
  ) {
    throw new UsageError(
      `${file} must export factors (an object of factors), optionally bans (a list), baseline (its values) and measure(values, signal, trial).`,
    );
  }
  const declared = { ...declaredSpace(file, factors, bans, baseline), measure };
  if (measures === undefined && rule === undefined) {
    if (split !== undefined) {
      throw new UsageError(
        `${file}: split holds out cases of a quality experiment; a timing experiment has no cases.`,
      );
    }
    return { ...declared, kind: 'timing' };
  }
  if (!isMeasures(measures) || !isDecisionRule(rule)) {
    throw new UsageError(
      `${file}: a quality experiment exports both measures ([{ name, higherIsBetter }, ...]) and rule ({ success, guardrails, secondaries }).`,
    );
  }
  const refused = refusedDeclaration({ rule, measures });
  if (refused !== undefined) throw new UsageError(`${file}: ${refused}`);
  const quality = { ...declared, kind: 'quality', rule, measures } as const;
  if (split === undefined) return quality;
  const exported = exportedSplit(split);
  if ('refused' in exported) {
    throw new UsageError(`${file}: ${exported.refused}`);
  }
  return { ...quality, split: exported.split };
}

/** The space and the baseline's configuration; a declaration the package refuses is a usage error with its reason. */
function declaredSpace(
  file: string,
  factors: Factors,
  bans: readonly Ban<Factors>[],
  baseline: FactorValues,
): Pick<Experiment, 'space' | 'baseline'> {
  try {
    const space = new SearchSpace(factors, { bans });
    return { space, baseline: space.configuration(baseline) };
  } catch (error) {
    if (!(error instanceof SearchSpaceError)) throw error;
    throw new UsageError(`${file}: ${error.message}`);
  }
}

async function measured(
  experiment: Experiment,
  values: FactorValues,
  signal: AbortSignal,
  trial: Trial,
): Promise<Measured> {
  const result = await experiment.measure(values, signal, trial);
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

function refusal(db: string, stored: Meta, asked: Asked) {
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
  if (stored.kind !== asked.kind) {
    return `${db} holds a ${stored.kind} sweep, and the experiment is of the ${asked.kind} kind. Give another --db.`;
  }
  if (stored.kind === 'quality' && asked.kind === 'quality') {
    for (const part of ['rule', 'measures'] as const) {
      const before = canonicalJson(stored[part]);
      const now = canonicalJson(asked[part]);
      if (before !== now) {
        return `${db} holds a sweep decided by the ${part} ${before}, not ${now}: the decision is fixed before any score. Give another --db to sweep with the new ${part}.`;
      }
    }
    const held = (split: Split | undefined) =>
      split === undefined ? 'no split' : `the split ${canonicalJson(split)}`;
    if (held(stored.split) !== held(asked.split)) {
      return `${db} holds a sweep with ${held(stored.split)}, not ${held(asked.split)}: the cases held out are fixed before any score. Give another --db to sweep with the new split.`;
    }
  }
  return undefined;
}

type Options = {
  readonly file: string;
  readonly design: Design;
  readonly seed: number;
  readonly replicates: number | undefined;
  readonly limit: number;
  readonly db: string;
  readonly smoke: boolean;
};

function parsed(): Options | undefined {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      design: { type: 'string', default: 'screening' },
      seed: { type: 'string', default: '1' },
      replicates: { type: 'string' },
      limit: { type: 'string', default: '1' },
      db: { type: 'string', default: 'sweep.sqlite' },
      smoke: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (options.help) {
    console.log(usage);
    return undefined;
  }
  const [file, ...rest] = positionals;
  if (file === undefined || rest.length > 0) {
    throw new UsageError('Give one experiment file.');
  }
  const seed = Number(options.seed);
  if (!Number.isSafeInteger(seed) || seed < 0) {
    throw new UsageError(
      `--seed must be a whole number of at least 0, not "${options.seed}".`,
    );
  }
  if (options.smoke && options.replicates !== undefined) {
    throw new UsageError(
      '--smoke runs each configuration once: drop --replicates.',
    );
  }
  return {
    file,
    design: parseDesign(options.design),
    seed,
    replicates:
      options.replicates === undefined
        ? undefined
        : count(options.replicates, '--replicates'),
    limit: count(options.limit, '--limit'),
    db: resolve(options.db),
    smoke: options.smoke,
  };
}

type RunFacts = Pick<Response, 'run' | 'replicate' | 'values' | 'load'>;

/** What a sweep of one kind measures, stores and prints for each run. */
type Kind<R extends RunFacts> = {
  readonly run: (run: Run<Factors>, signal: AbortSignal) => Promise<R>;
  readonly insert: (database: DatabaseSync, responses: readonly R[]) => void;
  readonly line: (response: R) => string;
};

const timingRun = (experiment: Experiment): Kind<Response> => ({
  async run(run, signal) {
    const load = loadavg()[0] ?? Number.NaN;
    const { value, output } = await measured(
      experiment,
      run.configuration.values,
      signal,
      { smoke: false },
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
  insert: insertResponses,
  line: (response) => `${response.value}`,
});

const means = (scores: Scores) =>
  [...scores]
    .map(
      ([name, cases]) =>
        `${name} ${Number(mean([...cases.values()]).toPrecision(4))}`,
    )
    .join(', ');

/** Refused when `split` holds out a case that is not one of `cases`, or every case. */
function checkSplit(split: Split | undefined, cases: readonly string[]): void {
  const refused = split && refusedSplit(split, cases);
  if (refused !== undefined) throw new RefusedError(refused);
}

/**
 * Each run of a quality sweep scores the cases of the first run, and the
 * split holds out some of them, or the sweep refuses the run before its
 * commit.
 */
function qualityRun(
  experiment: Experiment & Quality,
  first: readonly string[] | undefined,
): Kind<QualityResponse> {
  let cases = first;
  return {
    async run(run, signal) {
      const load = loadavg()[0] ?? Number.NaN;
      const at = new Date().toISOString();
      const values = run.configuration.values;
      const scores = checkedScores(
        await experiment.measure(values, signal, { smoke: false }),
        experiment.measures,
        values,
      );
      const scored = caseIds(scores);
      cases ??= scored;
      if (scored.join('\n') !== cases.join('\n')) {
        throw new RefusedError(
          `measure(${JSON.stringify(values)}) scored the cases ${scored.join(', ')}, not the cases of the first run, ${cases.join(', ')}: every configuration scores the same cases, so each case pairs a variant with the baseline.`,
        );
      }
      checkSplit(experiment.split, scored);
      return {
        run: run.order,
        configuration: run.configuration.id,
        values,
        replicate: run.replicate,
        load,
        at,
        scores,
      };
    },
    insert: insertQualityResponses,
    line: (response) => means(response.scores),
  };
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

/** Each configuration once, with { smoke: true }, recorded in the smoke table only. */
async function smoke(
  experiment: Experiment,
  configurations: readonly Configuration<Factors>[],
  { design, db, limit }: Options,
  signal: AbortSignal,
): Promise<void> {
  console.log(
    `smoke ${designName(design)}: ${configurations.length} configurations, once each; db ${db}`,
  );
  const trial = { smoke: true };
  const smoked = await ErrGroup.map(
    configurations,
    { limit, signal },
    async (configuration, signal) => {
      const { values } = configuration;
      if (experiment.kind === 'timing') {
        const { value, output } = await measured(
          experiment,
          values,
          signal,
          trial,
        );
        return {
          configuration,
          line: `${value}`,
          measured: JSON.stringify({ value, output: sha256(output) }),
          cases: [],
        };
      }
      const scores = checkedScores(
        await experiment.measure(values, signal, trial),
        experiment.measures,
        values,
      );
      return {
        configuration,
        line: `${caseIds(scores).length} cases, ${means(scores)}`,
        measured: JSON.stringify(
          Object.fromEntries(
            [...scores].map(([name, cases]) => [
              name,
              Object.fromEntries(cases),
            ]),
          ),
        ),
        cases: caseIds(scores),
      };
    },
  );
  const [reference] = smoked;
  const other = smoked.find(
    ({ cases }) => cases.join('\n') !== reference?.cases.join('\n'),
  );
  if (other !== undefined && reference !== undefined) {
    throw new RefusedError(
      `measure(${JSON.stringify(other.configuration.values)}) scored the cases ${other.cases.join(', ')}, and measure(${JSON.stringify(reference.configuration.values)}) ${reference.cases.join(', ')}: every configuration scores the same cases, so each case pairs a variant with the baseline.`,
    );
  }
  using database = open(db);
  declareTables(database);
  const started = new Date().toISOString();
  transaction(
    database,
    () => {
      insertSmoke(
        database,
        started,
        smoked.map(({ configuration, measured }) => ({
          configuration: configuration.id,
          values: configuration.values,
          measured,
        })),
      );
    },
    { mode: 'immediate' },
  );
  for (const { configuration, line } of smoked) {
    console.log(
      `smoke ${label(configuration.values, experiment.baseline.values)}: ${line}`,
    );
  }
  console.log(
    `smoke done: ${smoked.length} configurations in the smoke table of ${db}, which compare never reads; sweep without --smoke to measure.`,
  );
}

async function main(): Promise<void> {
  const options = parsed();
  if (options === undefined) return;
  const { design, seed, limit, db } = options;

  const experiment = await loadExperiment(options.file);
  const { space, baseline } = experiment;
  const configurations = designed(design, space, baseline, seed);
  const withBaseline = [
    baseline,
    ...configurations.filter(
      (configuration) => configuration.id !== baseline.id,
    ),
  ];
  if (
    experiment.kind === 'quality' &&
    experiment.split === undefined &&
    withBaseline.length > 2
  ) {
    throw new RefusedError(
      `--design ${designName(design)} gives ${withBaseline.length} configurations, and ${options.file} exports no split: choosing the best of three or more on the cases you report favours the luckiest one. Export split = { test: [case ids] }, the cases held out of the choice: compare decides on the other (dev) cases, and compare --test scores the test cases once, for the dev winner and the runner-up.`,
    );
  }
  using shutdown = new Shutdown();
  if (options.smoke) {
    await smoke(experiment, withBaseline, options, shutdown.signal);
    return;
  }
  const replicates =
    options.replicates ?? (experiment.kind === 'timing' ? 10 : 1);
  const list: Run<Factors>[] = runs(withBaseline, {
    randomize: defaultRng(seed),
    replicates,
  });
  const plan: Plan = {
    factors: space.factors,
    bans: space.bans,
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
  const asked: Asked =
    experiment.kind === 'timing'
      ? { ...plan, kind: 'timing' }
      : {
          ...plan,
          kind: 'quality',
          rule: experiment.rule,
          measures: experiment.measures,
          ...(experiment.split && { split: experiment.split }),
        };

  using database = open(db);
  declareTables(database);
  const stored = readMeta(database, db);
  const refused = stored && refusal(db, stored, asked);
  if (refused !== undefined) throw new RefusedError(refused);

  const context = await new ConsumerGroup(
    'sweep',
    new CheckpointStore(new SqliteDatabase(database)),
  ).claim(
    {
      stream: 'runs',
      partition: `${plan.design}/seed=${seed}/replicates=${replicates}`,
    },
    nextRun,
  );
  const start = context.checkpoint?.position ?? 0;
  console.log(
    `sweep ${plan.design}, seed ${seed}, ${replicates} replicates: ${withBaseline.length} configurations, ${list.length} runs, ${start} done; db ${db}`,
  );

  if (start < list.length) {
    if (asked.kind === 'timing') {
      const warmUp = await measured(
        experiment,
        baseline.values,
        shutdown.signal,
        {
          smoke: false,
        },
      );
      const oracle = sha256(warmUp.output);
      if (stored === undefined) {
        writeMeta(database, { ...asked, oracle });
      } else if (stored.kind === 'timing' && stored.oracle !== oracle) {
        throw new RefusedError(
          `The baseline's warm-up output differs from the oracle ${db} recorded: the baseline is not deterministic, or what it measures changed. Freeze what varies (step 4) and start a new --db.`,
        );
      }
    } else if (stored === undefined) {
      writeMeta(database, asked);
    }
  }

  const measureRuns = async <R extends RunFacts>(
    kind: Kind<R>,
  ): Promise<'done' | 'stopped'> => {
    for (let at = start; at < list.length; at += limit) {
      const batch = list.slice(at, at + limit);
      const responses = await ErrGroup.map(
        batch,
        { limit, signal: shutdown.signal },
        kind.run,
      ).catch((error: unknown) => {
        if (!shutdown.signal.aborted) throw error;
        return undefined;
      });
      if (responses === undefined) {
        console.log(
          `stopped: ${at} of ${list.length} runs committed in ${db}; run the same command to resume.`,
        );
        return 'stopped';
      }
      await context.commit(at + batch.length, {
        write: (transaction) => {
          kind.insert(transaction.connection, responses);
        },
      });
      for (const response of responses) {
        console.log(
          `run ${response.run + 1}/${list.length} replicate ${response.replicate + 1} ${label(response.values, baseline.values)}: ${kind.line(response)} (load ${response.load.toFixed(2)})`,
        );
      }
    }
    return 'done';
  };
  const ended =
    experiment.kind === 'timing'
      ? await measureRuns(timingRun(experiment))
      : await measureRuns(qualityRun(experiment, readCases(database)));
  if (ended === 'stopped') return;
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
  if (error instanceof RefusedError || error instanceof StaleSweepError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
