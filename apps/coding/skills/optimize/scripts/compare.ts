import { basename, dirname, extname, join, resolve } from 'node:path';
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
import {
  MissingError,
  SQLITE_CONSTRAINT_UNIQUE,
  open,
  sqliteResultCode,
} from '@zukhruf/sqlite-open';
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
  type QualityComparison,
  compareQuality,
  decisionsMarkdown,
  reportPage,
  restricted,
  verdictsMarkdown,
} from './compare-quality.ts';
import { type Edge, edgeLine, edges } from './edge.ts';
import { RefusedError, number, probability, range } from './format.ts';
import { caseIds, devCases } from './quality.ts';
import {
  type QualityMeta,
  type QualityResponse,
  type Response,
  type Split,
  StaleSweepError,
  type TestRead,
  type TimingMeta,
  insertTestRead,
  label,
  readMeta,
  readQualityResponses,
  readResponses,
  readTestRead,
} from './sweep-store.ts';

const usage = `Usage: node scripts/dist/compare.mjs [--db sweep.sqlite] [--seed 1] [--higher-is-better] [--json out.json] [--report PATH] [--test]

A timing sweep: compares each variant with its baseline, pairing them by replicate:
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

A quality sweep: pairs each variant with the baseline case by case, the
replicates of a case averaged. One table gives each variant's decision under
the rule the sweep stored (RiskAwareDecision of @zukhruf/evals, Spotify's
risk-aware rule): each success measure won | lost | neutral, each guardrail
safe | lost | neutral against its margin, each secondary reported, with the
mean difference from the baseline, and

  ship           a success measure won (or the rule has none), every
                 guardrail is safe and no success measure lost
  dont-ship      otherwise

Another gives each measure's verdict, the variants one family
(ManyToOneVerdicts: the rule's first measure is primary and gates the
others): the difference, its simultaneous interval, the adjusted p and
better | worse | inconclusive | untested. Both use 10000 paired bootstrap
and permutation resamples. compare also writes a report page of each
variant's verdicts and each case's scores as PATH.html and PATH.md.

A quality sweep whose experiment exports a split decides on its dev cases
only (every case the split does not hold out): the tables, the edge and the
report page. It names the dev winner and the runner-up: the variants that
ship before those that do not, then by the mean of the rule's first measure
in its direction. compare --test then scores the test cases once, for the
dev winner and the runner-up against the baseline, under the same rule, and
records in the db that the test split was read: a second --test is refused,
as the next decision needs fresh cases.

Both kinds flag an edge: when the best configuration (timing: the best
median that is not a WRONG ANSWER; quality: the best mean of the rule's
first measure) holds the smallest or largest value of a numeric factor that
ran in this sweep, compare names the factor and the next value to try.

  --db PATH            the sweep's SQLite file (default sweep.sqlite)
  --seed N             seeds the bootstrap and the permutations (default 1)
  --higher-is-better   timing: a larger response is better (default: lower);
                       a quality sweep reads each measure's direction
  --json PATH          also write the rows (quality: the decisions and
                       verdicts), main effects and edges as JSON
  --report PATH        quality: the report page, PATH.html and PATH.md
                       (default: <db name>-report beside the db)
  --test               quality with a split: score the test cases once, for
                       the dev winner and the runner-up; once the sweep has
                       finished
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

type Sweep = {
  readonly meta: TimingMeta;
  readonly responses: readonly Response[];
};

type QualityRead = {
  readonly kind: 'quality';
  readonly meta: QualityMeta;
  readonly responses: readonly QualityResponse[];
  readonly testRead: TestRead | undefined;
};

type Read = (Sweep & { readonly kind: 'timing' }) | QualityRead;

type Effects =
  | { readonly kind: 'not screened' }
  | { readonly kind: 'fitted'; readonly branches: readonly BranchEffects[] }
  | { readonly kind: 'unfit'; readonly reason: string };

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

function read(db: string): Read {
  using database = openSweep(db);
  const meta = readMeta(database, db);
  if (meta === undefined) {
    throw new RefusedError(`${db} holds no sweep yet.`);
  }
  return meta.kind === 'timing'
    ? { kind: 'timing', meta, responses: readResponses(database) }
    : {
        kind: 'quality',
        meta,
        responses: readQualityResponses(database),
        testRead: readTestRead(database),
      };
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

/** The values of each configuration that ran, once each. */
const ranValues = (responses: readonly (Response | QualityResponse)[]) =>
  [
    ...Map.groupBy(responses, (response) => response.configuration).values(),
  ].flatMap(([first]) => (first === undefined ? [] : [first.values]));

/** The best row by median that is not a WRONG ANSWER. */
function timingEdges(
  { meta, responses }: Sweep,
  rows: readonly Row[],
  higherIsBetter: boolean,
): Edge[] {
  const direction = higherIsBetter ? 1 : -1;
  const [best] = rows
    .filter((row) => row.kind === 'baseline' || row.verdict !== 'WRONG ANSWER')
    .toSorted((a, b) => direction * (b.median - a.median));
  const values = responses.find(
    (response) => response.configuration === best?.configuration,
  )?.values;
  return best === undefined || values === undefined
    ? []
    : edges(meta.factors, ranValues(responses), { label: best.label, values });
}

async function timing(
  db: string,
  sweep: Sweep,
  seed: number,
  higherIsBetter: boolean,
  json: string | undefined,
): Promise<void> {
  const { rows, notes } = compare(db, sweep, seed, higherIsBetter);
  const effects = fitEffects(sweep);
  const edged = timingEdges(sweep, rows, higherIsBetter);
  console.log(markdown(rows));
  if (effects.kind === 'fitted') {
    console.log(`\n${effectsMarkdown(effects.branches)}`);
  }
  const allNotes =
    effects.kind === 'unfit' ? [...notes, effects.reason] : notes;
  for (const note of allNotes) console.log(`\n${note}`);
  for (const edge of edged) console.log(`\n${edgeLine(edge)}`);
  if (json !== undefined) {
    const fitted =
      effects.kind === 'fitted' ? { mainEffects: effects.branches } : {};
    await atomicWrite(
      json,
      `${JSON.stringify({ db, higherIsBetter, design: sweep.meta.design, rows, ...fitted, notes: allNotes, edges: edged }, null, 2)}\n`,
      { clock: globalThis },
    );
  }
}

/** The case ids of the sweep's first run, sorted. */
const sweptCases = (responses: readonly QualityResponse[]) =>
  responses[0] === undefined ? [] : caseIds(responses[0].scores);

/** The dev winner and the runner-up, when there is one. */
function chosen({
  ranked: [winner, ...others],
}: QualityComparison): QualityComparison['ranked'] {
  return [winner, ...others.slice(0, 1)];
}

function labels(comparison: QualityComparison): readonly [string, ...string[]] {
  const [winner, ...others] = chosen(comparison);
  return [winner.log.info.label, ...others.map(({ log }) => log.info.label)];
}

function chosenJson(comparison: QualityComparison) {
  const [winner, runnerUp] = labels(comparison);
  return { winner, ...(runnerUp !== undefined && { runnerUp }) };
}

/** A split and the dev cases it leaves of the sweep's cases. */
type Held = { readonly split: Split; readonly dev: readonly string[] };

const held = (split: Split, responses: readonly QualityResponse[]): Held => ({
  split,
  dev: devCases(split, sweptCases(responses)),
});

function splitNotes(
  comparison: QualityComparison,
  { split, dev }: Held,
  testRead: TestRead | undefined,
): string[] {
  const [winner, runnerUp] = labels(comparison);
  const named = runnerUp === undefined ? winner : `${winner} and ${runnerUp}`;
  return [
    `dev: decided on ${dev.length} dev cases; ${split.test.length} test cases are held out. dev winner: ${winner}${runnerUp === undefined ? '' : `; runner-up: ${runnerUp}`}.`,
    testRead === undefined
      ? `next: compare --test scores the ${split.test.length} test cases once, for ${named}.`
      : `test: the test split was read at ${testRead.at} for ${testRead.configurations.join(' and ')}; it is spent: the next decision needs fresh cases.`,
  ];
}

async function quality(
  db: string,
  { meta, responses, testRead }: QualityRead,
  seed: number,
  json: string | undefined,
  report: string,
): Promise<void> {
  const cases = meta.split && held(meta.split, responses);
  const compared = compareQuality(
    db,
    meta,
    cases === undefined ? responses : restricted(responses, cases.dev),
    seed,
  );
  const edged = edges(meta.factors, ranValues(responses), compared.best);
  const notes = [
    ...unfinished(db, responses.length, meta.runs),
    ...(cases === undefined ? [] : splitNotes(compared, cases, testRead)),
  ];
  const page = reportPage(db, compared, meta);
  const html = `${report}.html`;
  const markdownPage = `${report}.md`;
  await atomicWrite(html, page.html, { clock: globalThis });
  await atomicWrite(markdownPage, page.markdown, { clock: globalThis });
  console.log(decisionsMarkdown(compared, meta));
  console.log(`\n${verdictsMarkdown(compared)}`);
  for (const note of notes) console.log(`\n${note}`);
  for (const edge of edged) console.log(`\n${edgeLine(edge)}`);
  console.log(`\nreport: ${html} and ${markdownPage}`);
  if (json !== undefined) {
    const splitJson = cases && {
      split: { dev: cases.dev, test: cases.split.test },
      chosen: chosenJson(compared),
      ...(testRead && { testRead }),
    };
    await atomicWrite(
      json,
      `${JSON.stringify(
        {
          db,
          kind: 'quality',
          design: meta.design,
          rule: meta.rule,
          measures: meta.measures,
          ...splitJson,
          decisions: compared.decisions,
          verdicts: compared.verdicts,
          notes,
          edges: edged,
          report: { html, markdown: markdownPage },
        },
        null,
        2,
      )}\n`,
      { clock: globalThis },
    );
  }
}

/** Records the test split's one reading, or refuses a second. */
function spend(db: string, read: TestRead): void {
  using database = open(db);
  try {
    insertTestRead(database, read);
  } catch (error) {
    if (sqliteResultCode(error)?.extendedCode !== SQLITE_CONSTRAINT_UNIQUE) {
      throw error;
    }
    const spent = readTestRead(database);
    throw new RefusedError(
      `The test split is spent${spent === undefined ? '' : `: it was read at ${spent.at} for ${spent.configurations.join(' and ')}`}; the next decision needs fresh cases.`,
    );
  }
}

/**
 * Scores the test cases once, for the dev winner and the runner-up against
 * the baseline, under the stored rule, and records the reading in the db.
 */
async function qualityTest(
  db: string,
  { meta, responses }: QualityRead,
  split: Split,
  seed: number,
  json: string | undefined,
): Promise<void> {
  if (responses.length < meta.runs) {
    throw new RefusedError(
      `${responses.length} of ${meta.runs} runs are in ${db}: the sweep has not finished, and the test split is read once. Finish the sweep, then run --test.`,
    );
  }
  const { dev } = held(split, responses);
  const decided = compareQuality(db, meta, restricted(responses, dev), seed);
  const scored = new Set([
    meta.baseline,
    ...chosen(decided).map(({ id }) => id),
  ]);
  const tested = compareQuality(
    db,
    meta,
    restricted(
      responses.filter(({ configuration }) => scored.has(configuration)),
      split.test,
    ),
    seed,
  );
  const read: TestRead = {
    at: new Date().toISOString(),
    configurations: labels(decided),
  };
  spend(db, read);
  console.log(decisionsMarkdown(tested, meta));
  console.log(`\n${verdictsMarkdown(tested)}`);
  console.log(
    `\ntest: ${split.test.length} test cases, read once at ${read.at} for ${read.configurations.join(' and ')}; the test split is now spent: the next decision needs fresh cases.`,
  );
  if (json !== undefined) {
    await atomicWrite(
      json,
      `${JSON.stringify(
        {
          db,
          kind: 'quality',
          design: meta.design,
          rule: meta.rule,
          measures: meta.measures,
          split: { dev, test: split.test },
          chosen: chosenJson(decided),
          testRead: read,
          decisions: tested.decisions,
          verdicts: tested.verdicts,
        },
        null,
        2,
      )}\n`,
      { clock: globalThis },
    );
  }
}

function misuse(message: string): never {
  console.error(`${message}\n\n${usage}`);
  process.exit(2);
}

async function main(): Promise<void> {
  const { values: options } = parseArgs({
    options: {
      db: { type: 'string', default: 'sweep.sqlite' },
      seed: { type: 'string', default: '1' },
      'higher-is-better': { type: 'boolean', default: false },
      json: { type: 'string' },
      report: { type: 'string' },
      test: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (options.help) {
    console.log(usage);
    return;
  }
  const seed = Number(options.seed);
  if (!Number.isSafeInteger(seed) || seed < 0) {
    misuse(
      `--seed must be a whole number of at least 0, not "${options.seed}".`,
    );
  }
  const db = resolve(options.db);
  const sweep = read(db);
  if (sweep.kind === 'timing') {
    if (options.report !== undefined) {
      misuse(
        `--report writes the page of a quality sweep; ${db} holds a timing sweep.`,
      );
    }
    if (options.test) {
      misuse(
        `--test scores the test split of a quality sweep; ${db} holds a timing sweep.`,
      );
    }
    await timing(db, sweep, seed, options['higher-is-better'], options.json);
    return;
  }
  if (options['higher-is-better']) {
    misuse(
      `--higher-is-better is of a timing sweep; ${db} holds a quality sweep, which reads each measure's direction from the measures it stored.`,
    );
  }
  if (options.test) {
    const { split } = sweep.meta;
    if (split === undefined) {
      misuse(
        `--test scores the test split, and ${db} holds a sweep whose experiment exports no split.`,
      );
    }
    if (options.report !== undefined) {
      misuse(
        '--report writes the page of the dev cases; --test prints the decisions on the test cases.',
      );
    }
    await qualityTest(db, sweep, split, seed, options.json);
    return;
  }
  await quality(
    db,
    sweep,
    seed,
    options.json,
    resolve(
      options.report ??
        join(dirname(db), `${basename(db, extname(db))}-report`),
    ),
  );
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
