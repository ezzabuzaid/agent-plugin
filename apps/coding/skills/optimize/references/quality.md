# Quality scores

Read this when the number is a score of each case (recall, nDCG, a pass rate, a judged grade of an answer) and not a time. The loop stays the same; this page changes steps 4 to 7 and the report. Each rule names the run or the eval that showed it.

## The labels are the oracle

A better setting changes the output, so equality with the baseline's output cannot be the check. The labels (a grade for each case and output) decide what is correct, and `measure` scores each case against them.

- Score with [`@zukhruf/evals`](https://www.npmjs.com/package/@zukhruf/evals) (`scripts/dist/score.mjs` for stored runs), never with metric code of your own or a repository's own scorer: a repository's scorer is metric code too (in the 2026-12-17 gate, plans that re-ran one and trusted it failed). Recompute any stored result first; when the numbers differ, find out why before you use either. The usual why is which queries count: a judged query with no relevant document scores 0 in trec_eval, pytrec_eval, MTEB, BEIR and ranx as long as the qrels hold it (`score.mjs` reports how many there are), but a scorer that keeps only grades above 0 leaves such a query with no qrels, so it drops out; one such query made one stored 0.808 read 0.785. Report which grades the qrels keep beside the number.
- A measure that the package lacks is a gap in the package: say so, file it in the zukhruf backlog, and compute it in the experiment as a stopgap that names the item.

## Declare the decision before any score

Copy `assets/quality-experiment.ts`. Before anything runs, show the user the candidates and the `rule` (the success measures, the guardrails with their margins, the secondary measures) and get the approval with AskUserQuestion. `sweep.mjs` stores the rule and the measures with the sweep and refuses a later run whose rule differs, so the rule cannot move after a score exists. `compare.mjs` decides **ship** or **dont-ship** for each variant under it.

- Put the cost of a setting in the rule as a guardrail (tokens, money, latency): a setting that wins on quality and costs more is a trade the user decides before the scores, not after (Ezz, 2026-12-04).

## Grade new outputs blind

A new setting returns outputs that nobody graded yet. Do not count them as wrong, do not drop them, and do not ask whether to grade them. Grade the new pairs, and only those, with a judge that sees the case and the output, but not which setting gave it or its rank, on the same grade scale as the old grades. Then score every setting on the larger set. When the corpus is small enough to grade every output for every case, grade everything (tuning-search evals, case 2).

## Split the cases when you choose among several

Choosing the best of three or more settings on the cases you report favours the luckiest one. Choose on dev cases, and score the test cases once, for the chosen setting and the runner-up only. After that the test split is spent: the next decision needs fresh cases (#7435). The scripts hold you to it: a quality experiment that compares three or more configurations exports a `split`, `compare.mjs` decides on the dev cases, and `compare.mjs --test` scores the test cases once and refuses a second time. A comparison of two settings under a rule fixed in advance needs no split.

## Check the edge of the range

When the winner holds the smallest or the largest value that ran, a value past it may be better, and the win is not proven. `compare.mjs` prints an `edge:` line with the factor and the next value to try (none when a whole-number factor already ran its smallest value above 0). Add that value as a candidate, even when the question names only two values ("256 or 512?") or the decision already looks settled (tuning-search evals, cases 3 and 7).

## Smoke runs

`sweep.mjs --smoke` runs each configuration once with `{ smoke: true }`, so `measure` reads a small subset (a few cases, the first items of the corpus), and keeps it apart from the sweep: `compare.mjs` never reads it. A full-size smoke run embedded the whole corpus once per setting (hours), and a smoke record mixed into the real runs was ranked as a full configuration, each missing case scored 0 (#7435).

## Before data leaves the project

Before you send the user's text to an outside service that the system does not already use (a reranker API, another embedding provider), or spend beyond the cost you stated, ask in the same round as the rule: data that leaves cannot be called back (tuning-search evals, case 14). The Claude of this session grading new outputs is not such a service: in the 2026-12-17 gate, plans that asked "is it OK to send the text to a Claude judge?" failed the rule to grade by default.

## Keep the eval folder durable

Keep the experiment, the labels and the sweep database outside the project and outside any scratch or temporary folder: a session restart cleared a scratchpad and lost a whole eval (#7435). The next decision reuses the labels.

## Report

`compare.mjs` writes a page of each variant's verdicts and each case's scores (`--report`, default `<db>-report.html` and `.md` beside the database). End with the decision in one sentence, then: compare's decision and verdict tables, what stayed fixed (model, data snapshot, kind of system), the limits (number of cases, who judged, judge agreement if measured), and the folder that holds the eval and its page.

Search and ranking decisions: [retrieval.md](retrieval.md).
