import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';

import type { DecisionRule, Score } from '@zukhruf/evals';
import type { Ban, Factors, Scalar } from '@zukhruf/search-space';
import canonicalize from 'canonicalize';

export type FactorValues = Readonly<Record<string, Scalar>>;

/** What fixes the run list of a sweep. */
export type Plan = {
  /** The experiment's declaration, so compare.mjs rebuilds its SearchSpace without the experiment file. */
  readonly factors: Factors;
  readonly bans: readonly Ban<Factors>[];
  readonly design: string;
  readonly seed: number;
  readonly replicates: number;
  readonly baseline: string;
  readonly baselineValues: FactorValues;
  readonly runs: number;
  /** The SHA-256 of the run list (configuration id and replicate of each run, in order). */
  readonly fingerprint: string;
};

/** The decision of a quality sweep, declared before any score. */
export type Declared = {
  readonly rule: DecisionRule;
  readonly measures: readonly Score[];
};

/**
 * The cases a quality sweep holds out: compare decides on every other case
 * (dev), and `compare --test` scores these once. The ids are sorted, so the
 * same split in another order is the same split.
 */
export type Split = { readonly test: readonly [string, ...string[]] };

/** A timing sweep holds every run to the SHA-256 of the warm-up baseline's output: every run must print the same. */
export type TimingMeta = Plan & {
  readonly kind: 'timing';
  readonly oracle: string;
};

/** A quality sweep's oracle is the labels its measure scores against; its rule decides. */
export type QualityMeta = Plan &
  Declared & {
    readonly kind: 'quality';
    /** Absent when the sweep compares two configurations under a rule fixed in advance. */
    readonly split?: Split;
  };

export type Meta = TimingMeta | QualityMeta;

type RunFacts = {
  readonly run: number;
  readonly configuration: string;
  readonly values: FactorValues;
  readonly replicate: number;
  readonly load: number;
};

/** A run of a timing sweep. */
export type Response = RunFacts & {
  readonly value: number;
  readonly output: string;
};

/** Measure name → case id → score. */
export type Scores = ReadonlyMap<string, ReadonlyMap<string, number>>;

/** A run of a quality sweep: when it started, and the score of each case for each measure. */
export type QualityResponse = RunFacts & {
  readonly at: string;
  readonly scores: Scores;
};

export function declareTables(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      kind TEXT NOT NULL CHECK (kind IN ('timing', 'quality')),
      factors TEXT NOT NULL,
      bans TEXT NOT NULL,
      design TEXT NOT NULL,
      seed INTEGER NOT NULL,
      replicates INTEGER NOT NULL,
      baseline TEXT NOT NULL,
      baseline_values TEXT NOT NULL,
      oracle TEXT CHECK ((kind = 'timing') = (oracle IS NOT NULL)),
      rule TEXT CHECK ((kind = 'quality') = (rule IS NOT NULL)),
      measures TEXT CHECK ((kind = 'quality') = (measures IS NOT NULL)),
      split TEXT CHECK (kind = 'quality' OR split IS NULL),
      runs INTEGER NOT NULL,
      fingerprint TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS responses (
      run INTEGER PRIMARY KEY,
      configuration TEXT NOT NULL,
      configuration_values TEXT NOT NULL,
      replicate INTEGER NOT NULL,
      value REAL NOT NULL,
      output TEXT NOT NULL,
      load REAL NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS quality_responses (
      run INTEGER PRIMARY KEY,
      configuration TEXT NOT NULL,
      configuration_values TEXT NOT NULL,
      replicate INTEGER NOT NULL,
      load REAL NOT NULL,
      at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS scores (
      run INTEGER NOT NULL REFERENCES quality_responses (run),
      measure TEXT NOT NULL,
      case_id TEXT NOT NULL,
      value REAL NOT NULL,
      PRIMARY KEY (run, measure, case_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS test_read (
      once INTEGER NOT NULL UNIQUE CHECK (once = 1),
      at TEXT NOT NULL,
      configurations TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS smoke (
      smoke TEXT NOT NULL,
      configuration TEXT NOT NULL,
      configuration_values TEXT NOT NULL,
      measured TEXT NOT NULL,
      PRIMARY KEY (smoke, configuration)
    ) STRICT;
  `);
}

type Row = Record<string, SQLOutputValue>;

function text(row: Row, column: string): string {
  const value = row[column];
  if (typeof value !== 'string') {
    throw new TypeError(
      `The column ${column} holds ${typeof value}, not text.`,
    );
  }
  return value;
}

function number(row: Row, column: string): number {
  const value = row[column];
  if (typeof value !== 'number') {
    throw new TypeError(
      `The column ${column} holds ${typeof value}, not a number.`,
    );
  }
  return value;
}

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function isFactorValues(value: unknown): value is FactorValues {
  return (
    isObject(value) &&
    Object.values(value).every((one) =>
      ['string', 'number', 'boolean'].includes(typeof one),
    )
  );
}

function factorValues(row: Row, column: string): FactorValues {
  const parsed: unknown = JSON.parse(text(row, column));
  if (!isFactorValues(parsed)) {
    throw new TypeError(
      `The column ${column} holds ${text(row, column)}, not factor values.`,
    );
  }
  return parsed;
}

/** An object of factors; the SearchSpace constructor checks each factor. */
export function isFactors(value: unknown): value is Factors {
  return isObject(value);
}

/** A list; the SearchSpace constructor checks each ban. */
export function isBans(value: unknown): value is readonly Ban<Factors>[] {
  return Array.isArray(value);
}

/** Each measure a name and a direction. */
export function isMeasures(value: unknown): value is readonly Score[] {
  return (
    Array.isArray(value) &&
    value.every(
      (one: unknown) =>
        isObject(one) &&
        typeof one['name'] === 'string' &&
        typeof one['higherIsBetter'] === 'boolean',
    )
  );
}

/**
 * The shape of a rule: lists of success measures, guardrails and secondaries.
 * RiskAwareDecision checks the rest (names, margins, directions).
 */
export function isDecisionRule(value: unknown): value is DecisionRule {
  return (
    isObject(value) &&
    Array.isArray(value['success']) &&
    Array.isArray(value['guardrails']) &&
    Array.isArray(value['secondaries'])
  );
}

/** A split as the database stores it: a non-empty list of sorted, distinct case ids. */
export function isSplit(value: unknown): value is Split {
  if (!isObject(value) || Object.keys(value).join() !== 'test') return false;
  const test = value['test'];
  return (
    Array.isArray(test) &&
    test.length > 0 &&
    test.every(
      (id: unknown, at) =>
        typeof id === 'string' && (at === 0 || String(test[at - 1]) < id),
    )
  );
}

function json<T>(
  row: Row,
  column: string,
  is: (value: unknown) => value is T,
): T {
  const parsed: unknown = JSON.parse(text(row, column));
  if (!is(parsed)) {
    throw new TypeError(
      `The column ${column} holds ${text(row, column)}, not ${column}.`,
    );
  }
  return parsed;
}

/** The database holds a sweep of an earlier version of this skill, whose tables this version cannot read. */
export class StaleSweepError extends Error {
  override name = 'StaleSweepError';
}

function selectMeta(database: DatabaseSync, db: string): Row | undefined {
  try {
    return database
      .prepare(
        'SELECT kind, factors, bans, design, seed, replicates, baseline, baseline_values, oracle, rule, measures, split, runs, fingerprint FROM meta WHERE id = 1',
      )
      .get();
  } catch (error) {
    if (
      Error.isError(error) &&
      'errcode' in error &&
      error.errcode === 1 &&
      error.message.startsWith('no such column:')
    ) {
      throw new StaleSweepError(
        `${db} holds a sweep of an earlier version of this skill, whose tables this version cannot read: it can neither resume nor be compared. Start a new --db.`,
        { cause: error },
      );
    }
    throw error;
  }
}

/** Throws StaleSweepError when `db` holds a sweep of an earlier version of this skill. */
export function readMeta(database: DatabaseSync, db: string): Meta | undefined {
  const row = selectMeta(database, db);
  if (row === undefined) return undefined;
  const plan: Plan = {
    factors: json(row, 'factors', isFactors),
    bans: json(row, 'bans', isBans),
    design: text(row, 'design'),
    seed: number(row, 'seed'),
    replicates: number(row, 'replicates'),
    baseline: text(row, 'baseline'),
    baselineValues: factorValues(row, 'baseline_values'),
    runs: number(row, 'runs'),
    fingerprint: text(row, 'fingerprint'),
  };
  const kind = text(row, 'kind');
  switch (kind) {
    case 'timing': {
      return { ...plan, kind, oracle: text(row, 'oracle') };
    }
    case 'quality': {
      const declared = {
        ...plan,
        kind,
        rule: json(row, 'rule', isDecisionRule),
        measures: json(row, 'measures', isMeasures),
      };
      return row['split'] === null
        ? declared
        : { ...declared, split: json(row, 'split', isSplit) };
    }
    default: {
      throw new TypeError(`The column kind holds ${kind}.`);
    }
  }
}

/** The canonical JSON (RFC 8785) of a declaration, so a reordered key is the same rule. */
export function canonicalJson(
  value: DecisionRule | readonly Score[] | Split,
): string {
  const canonical = canonicalize(value);
  if (canonical === undefined) {
    throw new TypeError(`${JSON.stringify(value)} has no JSON.`);
  }
  return canonical;
}

export function writeMeta(database: DatabaseSync, meta: Meta): void {
  database
    .prepare(
      'INSERT INTO meta (id, kind, factors, bans, design, seed, replicates, baseline, baseline_values, oracle, rule, measures, split, runs, fingerprint) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .run(
      meta.kind,
      JSON.stringify(meta.factors),
      JSON.stringify(meta.bans),
      meta.design,
      meta.seed,
      meta.replicates,
      meta.baseline,
      JSON.stringify(meta.baselineValues),
      meta.kind === 'timing' ? meta.oracle : null,
      meta.kind === 'quality' ? canonicalJson(meta.rule) : null,
      meta.kind === 'quality' ? canonicalJson(meta.measures) : null,
      meta.kind === 'quality' && meta.split !== undefined
        ? canonicalJson(meta.split)
        : null,
      meta.runs,
      meta.fingerprint,
    );
}

export function insertResponses(
  database: DatabaseSync,
  responses: readonly Response[],
): void {
  const insert = database.prepare(
    'INSERT INTO responses (run, configuration, configuration_values, replicate, value, output, load) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  for (const response of responses) {
    insert.run(
      response.run,
      response.configuration,
      JSON.stringify(response.values),
      response.replicate,
      response.value,
      response.output,
      response.load,
    );
  }
}

export function readResponses(database: DatabaseSync): Response[] {
  return database
    .prepare('SELECT * FROM responses ORDER BY run')
    .all()
    .map((row) => ({
      run: number(row, 'run'),
      configuration: text(row, 'configuration'),
      values: factorValues(row, 'configuration_values'),
      replicate: number(row, 'replicate'),
      value: number(row, 'value'),
      output: text(row, 'output'),
      load: number(row, 'load'),
    }));
}

export function insertQualityResponses(
  database: DatabaseSync,
  responses: readonly QualityResponse[],
): void {
  const insert = database.prepare(
    'INSERT INTO quality_responses (run, configuration, configuration_values, replicate, load, at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const score = database.prepare(
    'INSERT INTO scores (run, measure, case_id, value) VALUES (?, ?, ?, ?)',
  );
  for (const response of responses) {
    insert.run(
      response.run,
      response.configuration,
      JSON.stringify(response.values),
      response.replicate,
      response.load,
      response.at,
    );
    for (const [measure, cases] of response.scores) {
      for (const [id, value] of cases) {
        score.run(response.run, measure, id, value);
      }
    }
  }
}

export function readQualityResponses(
  database: DatabaseSync,
): QualityResponse[] {
  const scores = new Map<number, Map<string, Map<string, number>>>();
  for (const row of database
    .prepare('SELECT * FROM scores ORDER BY run, measure, case_id')
    .all()) {
    scores
      .getOrInsertComputed(number(row, 'run'), () => new Map())
      .getOrInsertComputed(text(row, 'measure'), () => new Map())
      .set(text(row, 'case_id'), number(row, 'value'));
  }
  return database
    .prepare('SELECT * FROM quality_responses ORDER BY run')
    .all()
    .map((row) => ({
      run: number(row, 'run'),
      configuration: text(row, 'configuration'),
      values: factorValues(row, 'configuration_values'),
      replicate: number(row, 'replicate'),
      load: number(row, 'load'),
      at: text(row, 'at'),
      scores: scores.get(number(row, 'run')) ?? new Map(),
    }));
}

/** The case ids of the first stored run of a quality sweep, sorted, or undefined before any run. */
export function readCases(database: DatabaseSync): string[] | undefined {
  const rows = database
    .prepare(
      'SELECT DISTINCT case_id FROM scores WHERE run = (SELECT min(run) FROM scores) ORDER BY case_id',
    )
    .all();
  return rows.length === 0
    ? undefined
    : rows.map((row) => text(row, 'case_id'));
}

/** The one reading of a sweep's test split: when, and for which configurations. */
export type TestRead = {
  readonly at: string;
  readonly configurations: readonly string[];
};

const isLabels = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((one) => typeof one === 'string');

export function readTestRead(database: DatabaseSync): TestRead | undefined {
  const row = database
    .prepare('SELECT at, configurations FROM test_read')
    .get();
  return row === undefined
    ? undefined
    : {
        at: text(row, 'at'),
        configurations: json(row, 'configurations', isLabels),
      };
}

/** Records the test split's one reading; a second insert fails on the UNIQUE once. */
export function insertTestRead(database: DatabaseSync, read: TestRead): void {
  database
    .prepare(
      'INSERT INTO test_read (once, at, configurations) VALUES (1, ?, ?)',
    )
    .run(read.at, JSON.stringify(read.configurations));
}

export type Smoked = {
  readonly configuration: string;
  readonly values: FactorValues;
  /** What measure gave, as JSON: a timing's value and the SHA-256 of its output, or a quality's scores. */
  readonly measured: string;
};

/** One smoke run's record, apart from the sweep: compare never reads it. */
export function insertSmoke(
  database: DatabaseSync,
  smoke: string,
  smoked: readonly Smoked[],
): void {
  const insert = database.prepare(
    'INSERT INTO smoke (smoke, configuration, configuration_values, measured) VALUES (?, ?, ?, ?)',
  );
  for (const one of smoked) {
    insert.run(
      smoke,
      one.configuration,
      JSON.stringify(one.values),
      one.measured,
    );
  }
}

/** The factors whose value differs from the baseline, as `name=value`, or `baseline`. */
export function label(values: FactorValues, baseline: FactorValues): string {
  const changed = Object.entries(values)
    .filter(([name, value]) => baseline[name] !== value)
    .map(([name, value]) => `${name}=${String(value)}`);
  const dropped = Object.keys(baseline).filter((name) => !(name in values));
  return changed.length === 0 && dropped.length === 0
    ? 'baseline'
    : [...changed, ...dropped.map((name) => `-${name}`)].join(' ');
}
