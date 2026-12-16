import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';

import type { Ban, Factors, Scalar } from '@zukhruf/search-space';

export type FactorValues = Readonly<Record<string, Scalar>>;

/** What fixes the run list of a sweep, and the oracle its runs are held to. */
export type Meta = {
  /** The experiment's declaration, so compare.mjs rebuilds its SearchSpace without the experiment file. */
  readonly factors: Factors;
  readonly bans: readonly Ban<Factors>[];
  readonly design: string;
  readonly seed: number;
  readonly replicates: number;
  readonly baseline: string;
  readonly baselineValues: FactorValues;
  /** The SHA-256 of the warm-up baseline's output: every run must print the same. */
  readonly oracle: string;
  readonly runs: number;
  /** The SHA-256 of the run list (configuration id and replicate of each run, in order). */
  readonly fingerprint: string;
};

export type Response = {
  readonly run: number;
  readonly configuration: string;
  readonly values: FactorValues;
  readonly replicate: number;
  readonly value: number;
  readonly output: string;
  readonly load: number;
};

export function declareTables(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      factors TEXT NOT NULL,
      bans TEXT NOT NULL,
      design TEXT NOT NULL,
      seed INTEGER NOT NULL,
      replicates INTEGER NOT NULL,
      baseline TEXT NOT NULL,
      baseline_values TEXT NOT NULL,
      oracle TEXT NOT NULL,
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

export function isFactorValues(value: unknown): value is FactorValues {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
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
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A list; the SearchSpace constructor checks each ban. */
export function isBans(value: unknown): value is readonly Ban<Factors>[] {
  return Array.isArray(value);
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

/** The database holds a sweep of an earlier version of this skill, whose meta lacks the experiment's declaration. */
export class StaleSweepError extends Error {
  override name = 'StaleSweepError';
}

function selectMeta(database: DatabaseSync, db: string): Row | undefined {
  try {
    return database
      .prepare(
        'SELECT factors, bans, design, seed, replicates, baseline, baseline_values, oracle, runs, fingerprint FROM meta WHERE id = 1',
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
        `${db} holds a sweep of an earlier version of this skill, which ran its designs in another order and kept no factors: it can neither resume nor be compared. Start a new --db.`,
        { cause: error },
      );
    }
    throw error;
  }
}

/** Throws StaleSweepError when `db` holds a sweep of an earlier version of this skill. */
export function readMeta(database: DatabaseSync, db: string): Meta | undefined {
  const row = selectMeta(database, db);
  return row === undefined
    ? undefined
    : {
        factors: json(row, 'factors', isFactors),
        bans: json(row, 'bans', isBans),
        design: text(row, 'design'),
        seed: number(row, 'seed'),
        replicates: number(row, 'replicates'),
        baseline: text(row, 'baseline'),
        baselineValues: factorValues(row, 'baseline_values'),
        oracle: text(row, 'oracle'),
        runs: number(row, 'runs'),
        fingerprint: text(row, 'fingerprint'),
      };
}

export function writeMeta(database: DatabaseSync, meta: Meta): void {
  database
    .prepare(
      'INSERT INTO meta (id, factors, bans, design, seed, replicates, baseline, baseline_values, oracle, runs, fingerprint) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .run(
      JSON.stringify(meta.factors),
      JSON.stringify(meta.bans),
      meta.design,
      meta.seed,
      meta.replicates,
      meta.baseline,
      JSON.stringify(meta.baselineValues),
      meta.oracle,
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
