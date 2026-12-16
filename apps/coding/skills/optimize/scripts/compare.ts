import { resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';

import { atomicWrite } from '@zukhruf/fs';
import { defaultRng } from '@zukhruf/random';
import {
  type Scalar,
  SearchSpace,
  SearchSpaceError,
} from '@zukhruf/search-space';
import { type Estimate, mainEffects } from '@zukhruf/search-space/analysis';
import { MissingError, open } from '@zukhruf/sqlite-open';
import {
  type ConfidenceInterval,
  Holm,
  IidBootstrap,
  Linear,
  PairedPermutation,
  PercentileInterval,
  mean,
} from '@zukhruf/statistics';

import {
  type Meta,
  type Response,
  StaleSweepError,
  label,
  readMeta,
  readResponses,
} from './sweep-store.ts';

const usage = `Usage: node scripts/dist/compare.mjs [--db sweep.sqlite] [--seed 1] [--higher-is-better] [--json out.json]

Compares each variant of a sweep with its baseline, pairing them by replicate:
median and 95% bootstrap CI (2000 resamples), ratio of medians to the
baseline and its CI, paired permutation p of the mean paired difference (the
sign-flip test: exact up to 13 pairs, else 9999 resamples) and the smallest
p it can reach, Holm-adjusted p across the variants, and a verdict:

  WRONG ANSWER   an output differs from the baseline's (the oracle)
  unpaired       one replicate: no pairing, so a ratio CI only
  underpowered   the smallest reachable p is above the variant's Holm level
  gain | loss    the ratio CI is wholly on the better | worse side of 1 and
                 the Holm-adjusted p is at most 0.05: a gain | loss needs both
  noise          none of the above

A screening sweep also gets a table of main effects: how far each level of
each factor moves the response from the mean, fitted on every run, with its
95% t interval, and a verdict:

  matters        the interval excludes 0
  noise          the interval holds 0

  --db PATH            the sweep's SQLite file (default sweep.sqlite)
  --seed N             seeds the bootstrap and the permutations (default 1)
  --higher-is-better   a larger response is better (default: lower)
  --json PATH          also write the rows and main effects as JSON
  -h, --help           print this help`;

const alpha = 0.05;

type Interval = { readonly low: number; readonly high: number };

type Summary = {
  readonly configuration: string;
  readonly label: string;
  readonly n: number;
  readonly median: number;
  readonly medianCi: Interval;
};

type Ratio = { readonly ratio: number; readonly ratioCi: Interval };

type PermutationTest = {
  readonly p: number;
  readonly holmP: number;
  /** The level Holm's step-down holds this test to: alpha / (m − rank). */
  readonly holmLevel: number;
  readonly smallestP: number;
};

type PairedVerdict =
  'WRONG ANSWER' | 'gain' | 'loss' | 'underpowered' | 'noise';

type Row =
  | (Summary & { readonly kind: 'baseline' })
  | (Summary &
      Ratio & {
        readonly kind: 'paired';
        readonly test: PermutationTest;
        readonly verdict: PairedVerdict;
      })
  | (Summary &
      Ratio & {
        readonly kind: 'unpaired';
        readonly verdict: 'WRONG ANSWER' | 'unpaired';
      });

type LevelEffect = {
  readonly value: Scalar;
  readonly effect: Estimate;
  readonly verdict: 'matters' | 'noise';
};

/** The main effects of one branch of the space, each level with its verdict. */
type BranchEffects = {
  readonly branch: Readonly<Record<string, Scalar>>;
  readonly mean: Estimate;
  readonly residualDf: number;
  readonly factors: readonly {
    readonly name: string;
    readonly levels: readonly LevelEffect[];
  }[];
};

type Sweep = { readonly meta: Meta; readonly responses: readonly Response[] };

type Effects =
  | { readonly kind: 'not screened' }
  | { readonly kind: 'fitted'; readonly branches: readonly BranchEffects[] }
  | { readonly kind: 'unfit'; readonly reason: string };

class RefusedError extends Error {
  override name = 'RefusedError';
}

const plain = ({ low, high }: ConfidenceInterval): Interval => ({ low, high });

function openSweep(db: string): DatabaseSync {
  try {
    return open(db, { readOnly: true });
  } catch (error) {
    if (error instanceof MissingError) {
      throw new RefusedError(`No sweep database at ${db}.`);
    }
    throw error;
  }
}

function read(db: string): Sweep {
  using database = openSweep(db);
  const meta = readMeta(database, db);
  if (meta === undefined) {
    throw new RefusedError(`${db} holds no sweep yet.`);
  }
  return { meta, responses: readResponses(database) };
}

function compare(
  db: string,
  { meta, responses }: Sweep,
  seed: number,
  higherIsBetter: boolean,
): { readonly rows: Row[]; readonly notes: string[] } {
  const byConfiguration = Map.groupBy(
    responses,
    (response) => response.configuration,
  );
  const baselineResponses = byConfiguration.get(meta.baseline) ?? [];
  if (baselineResponses.length === 0) {
    throw new RefusedError(`${db} holds no run of the baseline yet.`);
  }
  if (baselineResponses.some((response) => response.output !== meta.oracle)) {
    throw new RefusedError(
      `The baseline's output differs between its runs in ${db}, so it is no oracle: freeze what varies (step 4) and sweep again.`,
    );
  }

  const random = defaultRng(seed);
  const randomIndex = (n: number) => random.integers(0, n, 1)[0] ?? Number.NaN;
  const median = (values: readonly number[]) =>
    new Linear().of(
      values.toSorted((a, b) => a - b),
      0.5,
    );
  const bootstrap = new IidBootstrap({ nResamples: 2000, randomIndex });
  const interval = new PercentileInterval({
    low: alpha / 2,
    high: 1 - alpha / 2,
    method: new Linear(),
  });
  const permutation = new PairedPermutation({ nResamples: 9999, randomIndex });
  const responseValues = (list: readonly Response[]) =>
    list.map((response) => response.value);
  const summary = (
    configuration: string,
    list: readonly Response[],
  ): Summary => {
    const values = responseValues(list);
    return {
      configuration,
      label: label(list[0]?.values ?? {}, meta.baselineValues),
      n: values.length,
      median: median(values),
      medianCi: plain(bootstrap.interval(values, median, interval)),
    };
  };
  const isGain = (ci: ConfidenceInterval) =>
    higherIsBetter ? ci.isAbove(1) : ci.isBelow(1);
  const isLoss = (ci: ConfidenceInterval) =>
    higherIsBetter ? ci.isBelow(1) : ci.isAbove(1);

  const baseline = summary(meta.baseline, baselineResponses);
  const variants = [...byConfiguration]
    .filter(([configuration]) => configuration !== meta.baseline)
    .map(([configuration, list]) => ({
      summary: summary(configuration, list),
      list,
      wrong: list.some((response) => response.output !== meta.oracle),
    }))
    .toSorted((a, b) => a.summary.label.localeCompare(b.summary.label));

  if (meta.replicates === 1) {
    const baselineMedians = bootstrap.distribution(
      responseValues(baselineResponses),
      median,
    );
    const rows = variants.map(({ summary, list, wrong }): Row => {
      const ratios = bootstrap
        .distribution(responseValues(list), median)
        .map((value, at) => value / (baselineMedians[at] ?? Number.NaN));
      return {
        ...summary,
        kind: 'unpaired',
        ratio: summary.median / baseline.median,
        ratioCi: plain(interval.of(ratios)),
        verdict: wrong ? 'WRONG ANSWER' : 'unpaired',
      };
    });
    return {
      rows: [{ ...baseline, kind: 'baseline' }, ...rows],
      notes: [
        ...unfinished(db, responses.length, meta.runs),
        'One replicate per configuration: there is no pairing unit, so no permutation p. The ratio CI divides the bootstrap medians of the variant by the baseline’s, item by item; with one run per side it is a point, so it gives no verdict.',
      ],
    };
  }

  const baselineByReplicate = new Map(
    baselineResponses.map((response) => [response.replicate, response.value]),
  );
  const tested = variants.map((variant) => {
    const pairs = variant.list.flatMap((response) => {
      const value = baselineByReplicate.get(response.replicate);
      return value === undefined
        ? []
        : [{ baseline: value, variant: response.value }];
    });
    const ratioCi = bootstrap.interval(
      pairs,
      (resample) =>
        median(resample.map((pair) => pair.variant)) /
        median(resample.map((pair) => pair.baseline)),
      interval,
    );
    const test = permutation.test(
      pairs.map((pair) => pair.variant),
      pairs.map((pair) => pair.baseline),
      (x, y) => mean(x.map((value, i) => value - (y[i] ?? Number.NaN))),
    );
    return { ...variant, ratioCi, test };
  });
  const ps = tested.map(({ test }) => test.p);
  const holmPs = new Holm().adjust(ps);
  const rank = new Map(
    ps
      .map((p, at) => ({ p, at }))
      .toSorted((a, b) => a.p - b.p)
      .map(({ at }, position) => [at, position]),
  );
  const rows = tested.map(({ summary, wrong, ratioCi, test }, at): Row => {
    const holmLevel = alpha / (ps.length - (rank.get(at) ?? 0));
    const holmP = holmPs[at] ?? Number.NaN;
    const pairedVerdict = (): PairedVerdict => {
      if (wrong) return 'WRONG ANSWER';
      if (test.smallestP > holmLevel) return 'underpowered';
      if (holmP > alpha) return 'noise';
      if (isGain(ratioCi)) return 'gain';
      if (isLoss(ratioCi)) return 'loss';
      return 'noise';
    };
    return {
      ...summary,
      kind: 'paired',
      ratio: summary.median / baseline.median,
      ratioCi: plain(ratioCi),
      test: {
        p: test.p,
        holmP,
        holmLevel,
        smallestP: test.smallestP,
      },
      verdict: pairedVerdict(),
    };
  });
  return {
    rows: [{ ...baseline, kind: 'baseline' }, ...rows],
    notes: unfinished(db, responses.length, meta.runs),
  };
}

/** The main effects of a screening sweep, fitted on every run of every configuration, the baseline's included. */
function screened({ meta, responses }: Sweep): BranchEffects[] {
  const space = new SearchSpace(meta.factors, { bans: meta.bans });
  return mainEffects(
    space,
    responses.map((response) => ({
      configuration: space.configuration(response.values),
      value: response.value,
    })),
    { level: 1 - alpha },
  ).map(({ branch, mean, residualDf, factors }) => ({
    branch,
    mean,
    residualDf,
    factors: factors.map(({ name, levels }) => ({
      name,
      levels: levels.map(({ value, effect }) => ({
        value,
        effect,
        verdict:
          effect.interval.low > 0 || effect.interval.high < 0
            ? 'matters'
            : 'noise',
      })),
    })),
  }));
}

/**
 * Too few runs, runs that cannot separate the factors, or a run whose output breaks the oracle leave the
 * main effects unfit; compare's table still stands. A wrong answer's value measures no correct run, so an
 * effect fitted with it would credit a factor for breaking the output.
 */
function fitEffects(sweep: Sweep): Effects {
  if (sweep.meta.design !== 'screening') return { kind: 'not screened' };
  const wrong = sweep.responses.filter(
    (response) => response.output !== sweep.meta.oracle,
  );
  if (wrong.length > 0)
    return {
      kind: 'unfit',
      reason: `No main effects: ${wrong.length} of ${sweep.responses.length} runs give a WRONG ANSWER; fix what breaks the oracle, then sweep again.`,
    };
  try {
    return { kind: 'fitted', branches: screened(sweep) };
  } catch (error) {
    if (!(error instanceof RangeError || error instanceof SearchSpaceError)) {
      throw error;
    }
    return { kind: 'unfit', reason: `No main effects: ${error.message}` };
  }
}

function unfinished(db: string, done: number, runs: number): string[] {
  return done < runs
    ? [`${done} of ${runs} runs are in ${db}: the sweep has not finished.`]
    : [];
}

const number = (value: number) => Number(value.toPrecision(4)).toString();
const range = ({ low, high }: Interval) => `${number(low)}–${number(high)}`;
const probability = (value: number) =>
  value < 0.0001 ? '<0.0001' : value.toFixed(4);

function cells(row: Row): (string | number)[] {
  const head = [row.label, row.n, number(row.median), range(row.medianCi)];
  switch (row.kind) {
    case 'baseline': {
      return [...head, '1', '—', '—', '—', '—', '—'];
    }
    case 'unpaired': {
      return [
        ...head,
        number(row.ratio),
        range(row.ratioCi),
        '—',
        '—',
        '—',
        row.verdict,
      ];
    }
    case 'paired': {
      return [
        ...head,
        number(row.ratio),
        range(row.ratioCi),
        probability(row.test.p),
        probability(row.test.holmP),
        probability(row.test.smallestP),
        row.verdict,
      ];
    }
  }
}

function effectsMarkdown(branches: readonly BranchEffects[]): string {
  return branches
    .map(({ branch, mean, residualDf, factors }) => {
      const fixed = Object.entries(branch)
        .map(([name, value]) => ` ${name}=${String(value)}`)
        .join('');
      return [
        `Main effects${fixed === '' ? '' : ` of${fixed}`} (mean ${number(mean.estimate)}, residual df ${String(residualDf)}):`,
        '',
        '| factor | level | effect | 95% CI | verdict |',
        '| --- | --- | --- | --- | --- |',
        ...factors.flatMap(({ name, levels }) =>
          levels.map(
            ({ value, effect, verdict }) =>
              `| ${name} | ${String(value)} | ${number(effect.estimate)} | ${range(effect.interval)} | ${verdict} |`,
          ),
        ),
      ].join('\n');
    })
    .join('\n\n');
}

function markdown(rows: readonly Row[]): string {
  return [
    '| configuration | n | median | 95% CI | ratio | ratio 95% CI | p | Holm p | smallest p | verdict |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map((row) => `| ${cells(row).join(' | ')} |`),
  ].join('\n');
}

async function main(): Promise<void> {
  const { values: options } = parseArgs({
    options: {
      db: { type: 'string', default: 'sweep.sqlite' },
      seed: { type: 'string', default: '1' },
      'higher-is-better': { type: 'boolean', default: false },
      json: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (options.help) {
    console.log(usage);
    return;
  }
  const seed = Number(options.seed);
  if (!Number.isSafeInteger(seed) || seed < 0) {
    console.error(
      `--seed must be a whole number of at least 0, not "${options.seed}".\n\n${usage}`,
    );
    process.exit(2);
  }
  const db = resolve(options.db);
  const higherIsBetter = options['higher-is-better'];
  const sweep = read(db);
  const { rows, notes } = compare(db, sweep, seed, higherIsBetter);
  const effects = fitEffects(sweep);
  console.log(markdown(rows));
  if (effects.kind === 'fitted') {
    console.log(`\n${effectsMarkdown(effects.branches)}`);
  }
  const allNotes =
    effects.kind === 'unfit' ? [...notes, effects.reason] : notes;
  for (const note of allNotes) console.log(`\n${note}`);
  if (options.json !== undefined) {
    const fitted =
      effects.kind === 'fitted' ? { mainEffects: effects.branches } : {};
    await atomicWrite(
      options.json,
      `${JSON.stringify({ db, higherIsBetter, design: sweep.meta.design, rows, ...fitted, notes: allNotes }, null, 2)}\n`,
      { clock: globalThis },
    );
  }
}

try {
  await main();
} catch (error) {
  if (!(error instanceof RefusedError || error instanceof StaleSweepError)) {
    throw error;
  }
  console.error(error.message);
  process.exit(1);
}
