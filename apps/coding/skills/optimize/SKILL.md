---
name: optimize
description: >-
  Makes a number the user feels (wall time, latency, throughput, cost, recall) better by measured experiment, not by guess: baseline, find where the time goes, an oracle that rejects wrong answers, a seeded sweep with replicates, confidence intervals, then ship the winner small. Use when asked to make something faster, cheaper or better ("optimize", "tune", "why is it slow", "which settings are best", "is X faster than Y"), and before changing a setting or a design for performance.
---

# Optimize

A change chosen by guess usually tunes the wrong layer, and a timing without its spread cannot tell a gain from noise. Each step below ends with a check; do not start a step before the previous check passes.

The scripts do the deterministic work. Each runs from `${CLAUDE_SKILL_DIR}/scripts/dist/`, with its packages bundled in, so it needs no install; build.ts makes the bundles of `scripts/<name>.ts`. They need a Node.js that has `node:sqlite` and runs an experiment file written in TypeScript (tested on Node 26).

| Script                     | Step    | Does                                                                                                         |
| -------------------------- | ------- | ------------------------------------------------------------------------------------------------------------ |
| `scripts/dist/time.mjs`    | 1, 9    | times a command R times after a warm-up; median, range, load average                                         |
| `scripts/dist/sweep.mjs`   | 4, 6, 7 | runs a design's configurations in seeded random order, resumable, oracle-checked                             |
| `scripts/dist/compare.mjs` | 6, 7    | each variant against the baseline: median CI, ratio CI, paired p, Holm p, a verdict; a screen's main effects |
| `assets/experiment.ts`     | 5       | the template of the file `sweep.mjs` runs: factors, baseline, `measure`                                      |

Each script prints its usage with `--help`.

## Steps

1. **Define the metric.** One number the user feels on a real task: the wall time of the command they run, not a microbenchmark. `node ${CLAUDE_SKILL_DIR}/scripts/dist/time.mjs --runs 10 -- <command>`.
   Check: "today X takes N ms, median of R runs (range, load)".
2. **Characterize the workload.** Real inputs, each part weighted by how often it runs (from logs, history, or the user). A benchmark of inputs nobody sends optimizes the wrong path. Copy live data before you measure on it; never measure on a database another program is writing.
   Check: a weight per part, with its source.
3. **Decompose before you choose.** Time each layer (startup, I/O, query, network, compute) directly: a profiler (`node --cpu-prof`, `EXPLAIN QUERY PLAN`) shows where CPU goes, not what a layer costs, so put timers around the layers or time the program doing nothing (e.g. `--help`). A layer can win at most its share (Amdahl's law). Choose the largest share, not the layer you suspect.
   Check: a table of layer → ms → share; the chosen layer is the largest one you can change.
4. **Build the oracle.** Decide what a correct run returns (rows, output, a checksum) before changing anything, and make runs repeatable: seed every random choice, fix clocks and ids. `measure` returns it as `output`; `sweep.mjs` holds every variant to the baseline's, and `compare.mjs` marks a mismatch WRONG ANSWER.
   Check: two baseline runs give the same output.
5. **List hypotheses with sources.** Each candidate change is a factor; each level names why it is worth trying (a doc line, a profile line, another tool's default). A level with no source is not tried. Copy `assets/experiment.ts` into a folder outside the project (with the sweep's database and results) and fill in `factors`, `baseline` and `measure`; [references/designs.md](references/designs.md) has the declaration shapes.
   Check: every level has a source you can open.
6. **Screen.** A screening design, few balanced runs that vary every factor at once: `node ${CLAUDE_SKILL_DIR}/scripts/dist/sweep.mjs experiment.ts --replicates 10`, then `node ${CLAUDE_SKILL_DIR}/scripts/dist/compare.mjs`. Drop each factor whose every level's main effect is noise (its CI holds 0). Keep `--limit 1` for timings.
   Check: compare's main-effects table, and the list of factors that survive. [references/statistics.md](references/statistics.md) explains each column.
7. **Optimize what survives.** Choose the design by the question ([references/designs.md](references/designs.md)) and pass it as `--design`. Once a configuration wins, make it the `baseline` and run `--design neighbourhood`: no single change of one factor should beat it. When settings run out, add code-level variants (an index, a lazy import, a cache) as new levels, each with its source. Stop at the budget the user set.
   Check: the best configuration, its ratio CI, and no WRONG ANSWER.
8. **Ship the winner small.** One minimal change, only in what the user asked you to change (a settings question is answered with the settings, not an edit); a test that fails without it and passes with it (show both); a before/after `time.mjs` table of the real task; the repository's own checks.
   Check: the red/green proof and the timing table go in the commit message.
9. **Verify in production.** Time the installed or deployed program, not only the checkout.
   Check: the production timing next to the step 1 baseline.
10. **Report and loop.** Answer the user's question first, then the evidence: the layer table, compare's table for the winner, what changed (files), and what did not help. Leave out this skill's step numbers and internals. Offer to record the result in the repository; do not edit its docs unasked. The bottleneck has moved: the next round starts at step 3.
    Check: the report names the numbers, the spread and the date.

## Gotchas

- **Guessing a layer's share** → the work goes to a layer that costs 1 % → time the layer itself (step 3) before you put a number on it.
- **Machine noise** → load swings medians by 10 % or more → keep `sweep.mjs`'s random order and replicates, read the CI not one median, raise replicates on a busy machine.
- **Parallel timings** → runs share CPU, disk and caches and distort each other → `--limit 1` for timings; parallel only for quality scores.
- **Too few replicates** → compare says "underpowered" however big the gain → screen fewer variants at once, use at least 10 replicates.
- **A faster wrong answer** → a skipped check, a stale cache or `synchronous=OFF` looks like a win → every variant runs against the oracle (step 4).
- **Below the clock's resolution** → a CI like "73.0–73.0" or a 1.4× "effect" on 150 ns timings is rounding, not a result → repeat the work inside one `measure` until a run takes well over a millisecond, and report per-unit times.
- **The live system** → measuring disturbs it or reads a moving target → work on copies; never open a live database as its writer.
- **Harness in the product** → benchmark code, databases or installs land in the user's project → keep every experiment file outside it, install nothing in it; ship only the winning change.
