/**
 * The exports `node scripts/dist/sweep.mjs <experiment.ts>` reads. An experiment
 * file imports these with `import type` from a relative path, so Node erases
 * the import and the file runs with no package installed beside it.
 *
 * An experiment is of one of two kinds, told apart by its exports. A timing
 * experiment exports `factors`, optional `bans`, `baseline` and a `measure`
 * that gives one response and the output it computed. A quality experiment
 * also exports `measures` and the decision `rule`, and its `measure` gives a
 * score of each case for each measure; it exports a `split` when it chooses
 * among three or more configurations.
 */
import type { DecisionRule, Score } from '@zukhruf/evals';
import type { Ban, Factors, Values } from '@zukhruf/search-space';

export type { DecisionRule, Factors };

export type Bans<F extends Factors> = readonly Ban<F>[];

export type Baseline<F extends Factors> = Values<F>;

/**
 * What a run is for. A smoke run (`sweep --smoke`) runs each configuration
 * once to prove the experiment works: measure may read a subset of its cases.
 */
export type Trial = { readonly smoke: boolean };

/** `value` is the response; `output` is what the run returned, held to the baseline's output (the oracle). */
export type Measured = { readonly value: number; readonly output: string };

/** The measure of a timing experiment. */
export type Measure<F extends Factors> = (
  values: Values<F>,
  signal: AbortSignal,
  trial: Trial,
) => Promise<Measured>;

/** The module shape of a timing experiment: `factors`, optional `bans`, `baseline` and `measure`. */
export type TimingExperiment<F extends Factors> = {
  readonly factors: F;
  readonly bans?: Bans<F>;
  readonly baseline: Baseline<F>;
  readonly measure: Measure<F>;
  readonly measures?: never;
  readonly rule?: never;
  readonly split?: never;
};

/** Each measure of a quality experiment with its direction, as @zukhruf/evals reads a score. */
export type Measures<M extends string> = readonly (Score & {
  readonly name: M;
})[];

/**
 * The score of each case for each measure, `{ [measure]: { [case id]: score } }`:
 * the measures of `measures`, each over the same cases, and the same cases in
 * every configuration, so each case pairs a variant with the baseline.
 */
export type CaseScores<M extends string> = Readonly<
  Record<M, Readonly<Record<string, number>>>
>;

/** The measure of a quality experiment. */
export type QualityMeasure<F extends Factors, M extends string> = (
  values: Values<F>,
  signal: AbortSignal,
  trial: Trial,
) => Promise<CaseScores<M>>;

/**
 * The cases a quality experiment holds out of the choice, fixed before any
 * score: compare decides on every other case (dev), and `compare --test`
 * scores these once, for the dev winner and the runner-up. Choosing the best
 * of three or more configurations on the cases you report favours the
 * luckiest one, so the sweep refuses such a design without a split; two
 * configurations under a rule fixed in advance need none.
 */
export type Split<C extends string = string> = {
  readonly test: readonly [C, ...C[]];
};

/**
 * The module shape of a quality experiment. The labels its measure scores
 * against are its oracle. `rule` is fixed before any score: the sweep stores
 * it and refuses a later run whose rule or measures differ.
 */
export type QualityExperiment<F extends Factors, M extends string> = {
  readonly factors: F;
  readonly bans?: Bans<F>;
  readonly baseline: Baseline<F>;
  readonly measures: Measures<M>;
  readonly rule: DecisionRule<M>;
  readonly measure: QualityMeasure<F, M>;
  readonly split?: Split;
};

export type Experiment<F extends Factors, M extends string = string> =
  TimingExperiment<F> | QualityExperiment<F, M>;
