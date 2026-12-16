# Reading compare's table

`compare.mjs` pairs each variant with the baseline by replicate: replicate i of a variant ran in the same shuffled pass as replicate i of the baseline, so slow minutes of the machine hit both.

| Column                  | Meaning                                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| `median`, `95% CI`      | the variant's median and its bootstrap interval (2000 resamples)                               |
| `ratio`, `ratio 95% CI` | variant median ÷ baseline median, and its interval; below 1 is faster when lower is better     |
| `p`                     | sign-flip test of the mean paired difference (exact up to 13 pairs, else 9999 resamples)       |
| `Holm p`                | `p` corrected for testing several variants at once (Holm), so one lucky variant is not a "win" |
| `smallest p`            | the lowest `p` this many pairs can ever reach                                                  |
| `verdict`               | see below                                                                                      |

## Verdicts

- **WRONG ANSWER**: an output differs from the baseline's. The variant is out, however fast.
- **gain** / **loss**: the ratio CI is wholly on the better / worse side of 1.
- **underpowered**: `smallest p` is above the variant's Holm level, so no difference could show. With n pairs the smallest p is 2/2^n (0.002 at 10 pairs). Add replicates or screen fewer variants at once.
- **noise**: none of the above. Drop the factor.
- **unpaired**: one replicate, so no pairing: only a ratio CI. Rerun with `--replicates 10` before you claim anything.

Use `--higher-is-better` for throughput, recall or any score where more is better.

## Main effects (screening)

A `screening` sweep also gets one table of main effects, fitted on every run (the baseline's included) by least squares, as [`mainEffects`](https://www.npmjs.com/package/@zukhruf/search-space) of `@zukhruf/search-space/analysis` does. A sweep with any WRONG ANSWER gets no main effects, only a note: a wrong answer's value measures no correct run.

| Column            | Meaning                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `effect`          | how far this level moves the response from the mean of all levels; a factor's effects sum to 0 |
| `95% CI`          | the t interval of the effect                                                                   |
| `verdict`         | **matters** when the CI excludes 0, **noise** when it holds 0                                  |
| mean, residual df | in the heading: the fitted mean, and the runs left over after the fit (more replicates, more)  |

A factor whose every level is noise is dropped. With too few runs to fit, compare prints a note instead of the table.

## Quality scores instead of timings

For a score that is a mean over test cases (recall, a pass rate, reciprocal rank), compare per case rather than by medians of runs. [`@zukhruf/evals`](https://www.npmjs.com/package/@zukhruf/evals) does this: one `Experiment` per configuration, then `ManyToOneVerdicts` (variants against a baseline) or `AllPairsVerdicts` (every pair). Quality runs can go in parallel; timings cannot.

## Not covered

- No unpaired permutation test: a design with one run per configuration (`sample=N`, one replicate) gives a ratio CI only.
- No CPU time of a child process: the scripts measure wall time.
- No model fit beyond a screen's main effects (interactions, ANOVA, quadratic surface).

## Sources

Gregg, _Systems Performance_ (2nd ed., 2020): the scientific method, drill-down analysis, the streetlight anti-method. Montgomery, _Design and Analysis of Experiments_: randomization, replication, blocking. Georges, Buytaert & Eeckhout, "Statistically Rigorous Java Performance Evaluation" (OOPSLA 2007): confidence intervals over single numbers.
