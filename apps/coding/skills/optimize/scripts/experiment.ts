/**
 * The exports `node scripts/dist/sweep.mjs <experiment.ts>` reads. An experiment
 * file imports these with `import type` from a relative path, so Node erases
 * the import and the file runs with no package installed beside it.
 */
import type { Ban, Factors, Values } from '@zukhruf/search-space';

export type { Factors };

export type Bans<F extends Factors> = readonly Ban<F>[];

export type Baseline<F extends Factors> = Values<F>;

/** `value` is the response; `output` is what the run returned, held to the baseline's output (the oracle). */
export type Measured = { readonly value: number; readonly output: string };

export type Measure<F extends Factors> = (
  values: Values<F>,
  signal: AbortSignal,
) => Promise<Measured>;

/** The module shape: `factors`, optional `bans`, `baseline` and `measure`. */
export type Experiment<F extends Factors> = {
  readonly factors: F;
  readonly bans?: Bans<F>;
  readonly baseline: Baseline<F>;
  readonly measure: Measure<F>;
};
