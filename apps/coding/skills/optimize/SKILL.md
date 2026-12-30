---
name: optimize
description: >-
  Makes one number the user feels better by measured experiment, not by guess: a time (wall time of a real command, latency, throughput, cost) or a quality score of each case (recall, nDCG, a pass rate, a judged answer grade). Baseline, find where the time or the misses go, an oracle or labels that reject wrong answers, a decision rule fixed before any score, a seeded sweep that the scripts run, confidence intervals, then ship the winner small.
when_to_use: >-
  Use when asked to make something faster, cheaper or better, or to choose a setting by evidence: "optimize", "tune", "why is it slow", "which settings are best", "is X faster than Y", "is X better than Y", and search or retrieval settings (chunk size, overlap, embedding model, reranker, fusion or RRF k, top-k). Use before changing a setting or a design for performance or quality.
argument-hint: '[the number to improve, e.g. wall time of npm test, or recall of proposal search]'
compatibility: Node.js with node:sqlite that runs a TypeScript file directly (tested on Node 26).
allowed-tools: Bash(node ${CLAUDE_SKILL_DIR}/scripts/dist/*)
---

# Optimize

A change chosen by guess usually tunes the wrong layer, and a number without its spread cannot tell a gain from noise. Each step below ends with a check; do not start a step before the previous check passes.

The scripts do the deterministic work: they run the experiment, hold every variant to the oracle and do the statistics. Each runs from `${CLAUDE_SKILL_DIR}/scripts/dist/` with its packages bundled in, so it needs no install.

| File                           | Step     | Does                                                                                                                                                      |
| ------------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/dist/time.mjs`        | 1, 9     | times a command R times after a warm-up; median, range, load average                                                                                      |
| `scripts/dist/sweep.mjs`       | 4, 6, 7  | runs a design's configurations in seeded random order, resumable, held to the oracle; `--smoke` proves each level runs                                    |
| `scripts/dist/compare.mjs`     | 6, 7, 10 | timing: each variant against the baseline (ratio CI, Holm p, a verdict); quality: ship or dont-ship under the rule, and a report page                     |
| `scripts/dist/score.mjs`       | 1, 4, 6  | scores stored runs against their grades with `@zukhruf/evals` (nDCG, recall, RR, unjudged share), paired run against run; a quality `measure` can call it |
| `assets/experiment.ts`         | 5        | template of a timing experiment: factors, baseline, `measure` returns a value and the output                                                              |
| `assets/quality-experiment.ts` | 5        | template of a quality experiment: also `measures` and the decision `rule`; `measure` returns the score of each case                                       |

Each script prints its usage with `--help`. For a quality score, read [references/quality.md](references/quality.md) at step 1; it changes steps 4 to 7.

## Steps

1. **Define the metric.** One number the user feels on a real task: the wall time of the command they run (not a microbenchmark), or a score over real cases. `node ${CLAUDE_SKILL_DIR}/scripts/dist/time.mjs --runs 10 -- <command>`; for a score, today's value on the labelled cases, recomputed from the stored runs and grades with `node ${CLAUDE_SKILL_DIR}/scripts/dist/score.mjs --qrels <grades> <run>...` (built on `@zukhruf/evals`), not by re-running a repository's own scorer, and say which queries count: one judged query with no relevant document read 0.785 with every grade in the qrels (it scores 0, as in every leading tool) and 0.808 where the repository's scorer kept only grades above 0, so the query had no qrels and dropped out.
   Check: "today X is N, median of R runs (range, load)", or "today the score is S over C cases".
2. **Characterize the workload.** Real inputs, each part weighted by how often it runs (from logs, history, or the user); for a score, cases taken from real use. A benchmark of inputs nobody sends optimizes the wrong path. When the setting can change the output itself (generated text, sampling, speculative decoding), the unit of replication is the input: time many inputs once each, not one input many times, and let each run end where a real one ends (no `ignore_eos` or forced length). Copy live data before you measure on it; never measure on a database another program is writing.
   Check: a weight or a source for each part.
3. **Decompose before you choose.** Time each layer (startup, I/O, query, network, compute) directly: a profiler (`node --cpu-prof`, `EXPLAIN QUERY PLAN`) shows where CPU goes, not what a layer costs, so put timers around the layers or time the program doing nothing (e.g. `--help`). A layer can win at most its share (Amdahl's law). Choose the largest share, not the layer you suspect. For a score, read the failed cases and group them by cause the same way.
   Check: a table of layer (or cause) → cost → share; the chosen one is the largest you can change.
4. **Build the oracle.** Decide what a correct run returns before changing anything, and make runs repeatable: seed every random choice, fix clocks and ids. Timing: `measure` returns the output, `sweep.mjs` holds every variant to the baseline's, and `compare.mjs` marks a mismatch WRONG ANSWER. For generated text, return a hash of the text, not its length; when equal text cannot be required, log the hash beside the timing and report the share of inputs with equal text. Quality: the labels are the oracle ([references/quality.md](references/quality.md)). A new setting returns outputs nobody graded: grade them by default, blind (the judge sees the case and the output, never the setting or its rank), on the old scale, and do not ask whether to grade them; when the judge can grade every item for every case (a small corpus, such as 57 people), grade everything instead of pooling. When every compared output already has a grade, say so. Then show the user the candidates and the decision `rule`, and get the approval before any new score.
   Check: two baseline runs give the same output, or every case has a label.
5. **List hypotheses with sources.** Each candidate change is a factor; each level names why it is worth trying (a doc line, a profile line, another tool's default). A level with no source is not tried. Copy the template into a durable folder outside the project and outside any scratch folder, beside the sweep's database, and fill it in; [references/designs.md](references/designs.md) has the declaration shapes.
   Check: every level has a source you can open.
6. **Screen.** First `sweep.mjs experiment.ts --smoke`: each configuration runs once, on the subset `measure` reads when `smoke` is set. Then a screening design, few balanced runs that vary every factor at once: `node ${CLAUDE_SKILL_DIR}/scripts/dist/sweep.mjs experiment.ts` (10 replicates for timing, 1 for quality: its cases pair), then `node ${CLAUDE_SKILL_DIR}/scripts/dist/compare.mjs`. Drop each factor whose effect is noise, and write down the best row of compare's first table (`gain`, or `ship` for a score; of rows as good as each other, the one that changes the fewest factors): step 7 must match it, because a screen can drop two settings that work together and keep one that does nothing. Keep `--limit 1` for timings. When the setting can change the output (step 2), these replicates do not stand in for inputs: log each input's time per configuration and pair by input.
   Check: compare's table, the list of factors that survive and the best row. [references/statistics.md](references/statistics.md) explains each column.
7. **Optimize what survives.** Choose the design by the question ([references/designs.md](references/designs.md)) and pass it as `--design`. When no configuration does as well against the baseline as the best row of the screen, the screen dropped a factor that works together with another: put back every factor that row changes, and run `--design grid` on them and the survivors. Once a configuration wins, make it the `baseline` and run `--design neighbourhood`: no single change of one factor should beat it. An `edge:` line means the winner holds the smallest or largest value that ran: say so, and try the value it names (a line that names none, such as a batch of 1, is a true floor). For a score, choosing among three or more settings on the cases you report favours the luckiest: export a `split`, choose on the dev cases, and score the test cases once with `compare.mjs --test`; the test split is then spent. When settings run out, add code-level variants (an index, a lazy import, a cache) as new levels, each with its source. Stop at the budget the user set.
   Check: the best configuration, its ratio CI or its ship decision, no worse than the best row of the screen, no WRONG ANSWER and no `edge:` line that names a value not yet tried.
8. **Ship the winner small.** When the winner was picked on few inputs, first run it against the baseline on unseen inputs, paired by input, with the pass rule written before the first number; if it fails the rule, keep the baseline. Then one minimal change, only in what the user asked you to change (a settings question is answered with the settings, not an edit); a test that fails without it and passes with it (show both); a before/after table of the real task; the repository's own checks.
   Check: the red/green proof and the before/after table go in the commit message.
9. **Verify in production.** Measure the installed or deployed program, not only the checkout.
   Check: the production number next to the step 1 baseline.
10. **Report and loop.** Answer the user's question first, then the evidence: the layer table, compare's table for the winner (and its report page for a score), what changed (files), and what did not help. Leave out this skill's step numbers and internals. Offer to record the result in the repository; do not edit its docs unasked. The bottleneck has moved: the next round starts at step 3.
    Check: the report names the numbers, the spread and the date.

## Gotchas

- **Guessing a layer's share** → the work goes to a layer that costs 1 % → time the layer itself (step 3) before you put a number on it.
- **Machine noise** → load swings medians by 10 % or more → keep `sweep.mjs`'s random order and replicates, read the CI not one median, raise replicates on a busy machine.
- **Parallel timings** → runs share CPU, disk and caches and distort each other → `--limit 1` for timings; parallel only for quality scores.
- **Too few replicates** → compare says "underpowered" however big the gain → screen fewer variants at once, use at least 10 replicates.
- **Replicates of one input** → a fixed seed repeats one output, so a tight CI covers clock noise only: ten runs of one prompt gave 0.878x (Holm p 0.012), and 180 unseen prompts gave 0.99x, because the setting changed the text and the text moved the speed by 30 % → many inputs, paired (step 2), then unseen inputs before you ship (step 8).
- **A faster wrong answer** → a skipped check, a stale cache or `synchronous=OFF` looks like a win → every variant runs against the oracle (step 4).
- **Below the clock's resolution** → a CI like "73.0–73.0" or a 1.4× "effect" on 150 ns timings is rounding, not a result → repeat the work inside one `measure` until a run takes well over a millisecond, and report per-unit times.
- **The live system** → measuring disturbs it or reads a moving target → work on copies; never open a live database as its writer.
- **Harness in the product** → benchmark code, databases or installs land in the user's project → keep every experiment file outside it, install nothing in it; ship only the winning change.
- **Data that leaves** → a candidate sends the user's data to an outside service the system does not use yet (a reranker API, another embedding provider) → ask before the first run; data that leaves cannot be called back. The Claude of this session grading new outputs is not such a service: grade without asking.
