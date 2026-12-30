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
- **noise**: none of the above: this configuration is no better than the baseline. Which factor to drop is read from the main effects (below).
- **unpaired**: one replicate, so no pairing: only a ratio CI. Rerun with `--replicates 10` before you claim anything; when the setting can change the output, use many inputs paired by input instead (SKILL.md step 2).

Use `--higher-is-better` for a timing response where more is better (throughput). A score of each case (recall, nDCG) is a quality experiment: its `measures` give each direction (below).

## Main effects (screening)

A `screening` sweep also gets one table of main effects, fitted on every run (the baseline's included) by least squares, as [`mainEffects`](https://www.npmjs.com/package/@zukhruf/search-space) of `@zukhruf/search-space/analysis` does. A sweep with any WRONG ANSWER gets no main effects, only a note: a wrong answer's value measures no correct run.

| Column            | Meaning                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `effect`          | how far this level moves the response from the mean of all levels; a factor's effects sum to 0 |
| `95% CI`          | the t interval of the effect                                                                   |
| `verdict`         | **matters** when the CI excludes 0, **noise** when it holds 0                                  |
| mean, residual df | in the heading: the fitted mean, and the runs left over after the fit (more replicates, more)  |

A factor whose every level is noise is dropped. With too few runs to fit, compare prints a note instead of the table.

The fit reads each factor as if it acts alone. When two factors work together, their joint effect lands on other factors of so small a design, and the table looks clean. In a screen of four two-level factors where `a` alone and `b` alone each cut the time by 20 %, both together cut nothing, and `d` did nothing, compare gave `a` and `b` as noise and `d` as **matters**, effect 10 with a CI of 9.8 to 10.3. More replicates only narrow the wrong CI. The first table is measured, not fitted, and there `a=on d=on` was a gain at 0.81, so the best row of that table is the bar for step 7 (SKILL.md). A screen crosses every two factors, so it runs almost every pair of levels; a factor with many levels beside two-level ones can miss a pair. When a source says that two settings work together, do not leave it to the screen: run `--design grid` on those two.

## Quality sweeps

A sweep of a quality experiment pairs each variant with the baseline case by case (the replicates of a case averaged), through [`@zukhruf/evals`](https://www.npmjs.com/package/@zukhruf/evals). Its two tables:

| Table     | Each row                                                                                                                                                                                                                                      |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| decisions | a variant under the stored rule (`RiskAwareDecision`, Spotify's risk-aware rule): each success measure won, lost or neutral, each guardrail safe, lost or neutral against its margin, each secondary reported, then **ship** or **dont-ship** |
| verdicts  | a measure of a variant (`ManyToOneVerdicts`, the variants one family; the rule's first measure is primary and gates the others): the difference, its simultaneous interval, the adjusted p, better, worse, inconclusive or untested           |

**ship** needs a success measure won (or a rule with none), every guardrail safe and no success measure lost. Both tables use 10000 paired resamples. Quality runs can go in parallel (`--limit`); timings cannot. The method behind the rules: [quality.md](quality.md).

With a `split`, both tables, the edge line and the report page use the dev cases only, and compare prints which cases it held out, the dev winner and the runner-up. `compare.mjs --test` then scores the test cases once, for the dev winner and the runner-up against the baseline, under the same rule; a second `--test` is refused, because the test split is spent.

## Not covered

- No unpaired permutation test: a design with one run per configuration (`sample=N`, one replicate) gives a ratio CI only.
- No CPU time of a child process: the scripts measure wall time.
- No model fit beyond a screen's main effects (interactions, ANOVA, quadratic surface).

## Sources

Gregg, _Systems Performance_ (2nd ed., 2020): the scientific method, drill-down analysis, the streetlight anti-method. Montgomery, _Design and Analysis of Experiments_: randomization, replication, blocking. Georges, Buytaert & Eeckhout, "Statistically Rigorous Java Performance Evaluation" (OOPSLA 2007): confidence intervals over single numbers.
