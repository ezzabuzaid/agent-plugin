# recall settings eval

Chooses the settings of `recall` (the embedder, the chunking, the indexed text, the search, BM25, RRF and the reranker) by an experiment on real use, not by a guess (agent-plugin #7435). The settings are a search space ([space.ts](space.ts), on [`@zukhruf/search-space`](https://github.com/JanuaryLabs/zukhruf/tree/main/packages/search-space)), and every level names the source that put it there.

## Steps

| Step                   | Command                                                                                        | Writes                                                                                                                             |
| ---------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| See the space          | `npx nx run memory-curator:eval-print`                                                         | every factor, level and source; the number of configurations; the cost of running all of them, from the configurations already run |
| Freeze the data        | `npx nx run memory-curator:eval-freeze`                                                        | `data/store`, `data/corpus.jsonl`, `data/queries.jsonl`, `data/snapshot.json`                                                      |
| Prove every level runs | `npx nx run memory-curator:eval-run -- --smoke` (3 queries, the first 100 memories)            | `data/smoke/<id>.json`: the time, or why it failed                                                                                 |
| Run configurations     | `npx nx run memory-curator:eval-run -- --slice` (or `--sample <n> --seed <s>`, `--ids <id>,…`) | `data/runs/<id>.trec`, `data/costs/<id>.json`                                                                                      |
| Judge the pool         | `npx nx run memory-curator:eval-judge`                                                         | `data/judgments.jsonl`, `data/qrels/{dev,test}.tsv`                                                                                |
| Score and decide       | `npx nx run memory-curator:eval-score`                                                         | `data/results/summary.md`, `report.html`, `report.md`                                                                              |

`data/` is out of git: it holds private memories and queries.

## Standards

| Part           | Standard                                                                                                                                                                 | Source                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Dataset layout | BEIR: `corpus.jsonl` (`_id`, `title`, `text`), `queries.jsonl` (`_id`, `text`), `qrels/{split}.tsv` (`query-id`, `corpus-id`, `score`, a header row)                     | beir-cellar/beir `data_loader.py` and its wiki                            |
| Run files      | TREC: `qid Q0 docno rank sim run_id`                                                                                                                                     | usnistgov/trec_eval `get_trec_results.c`                                  |
| Queries        | Topics from a search log: the `recall` calls in Claude Code sessions                                                                                                     | TREC topic writing                                                        |
| Pool           | The top 10 of every run (depth-10 pool)                                                                                                                                  | TREC 2019 Deep Learning overview, §5                                      |
| Judge prompt   | UMBRELA `qrel_zeroshot_bing`, byte for byte; its parser ported pattern for pattern                                                                                       | castorini/umbrela at e2c4e412 ([packages/umbrela](../../../../../packages/umbrela/src/umbrela/SOURCE.md)) |
| Grades         | TREC DL passage scale 0–3; binary measures relevant at 2 or more                                                                                                         | TREC 2019/2020 Deep Learning overviews                                    |
| Main score     | nDCG@10, gain = grade                                                                                                                                                    | MTEB (`main_score="ndcg_at_10"`)                                          |
| Scoring code   | `@zukhruf/evals/ranking`, which matches pytrec_eval                                                                                                                      | zukhruf ranking ADRs 0001 and 0002                                        |
| Model inputs   | Each embedder's own query and passage format and pooling                                                                                                                 | each model card                                                           |
| Decision       | Choose on dev; test once against shipped recall and the runner-up; paired permutation test (Smucker et al., CIKM 2007), its interval from a paired bootstrap; edge check | tuning-search §2 and §4; Ezz's rule of 2026-12-04; zukhruf evals ADR 0014 |

## Not standard

- **The judge model.** UMBRELA's paper judged with GPT-4o. This eval's judge is Claude Sonnet 5.5 (`claude-sonnet-5-5`, the model Ezz pins for auxiliary AI work), with UMBRELA's empty system message, run through `claude -p`. Its agreement with Ezz's own grades is not measured yet (#7485).
- **The query set** is 192 queries of one person's agents (98 dev, 94 test, frozen 2026-12-07): enough to separate large effects, not small ones. The split is fixed by a sha256 of each query's id, not drawn with a seed.
- **The positives filter.** A query with no memory graded 1 or more drops out of the scores. MTEB 2.26.28's `_filter_queries_without_positives` drops a query whose qrels are empty, which is the same thing only for qrels that hold positives alone; these qrels also hold the grade-0 judgments.

## Decisions

| Date       | Configurations                                                           | Chosen on dev                                                                       | Test, once, against recall as it ships                                | Ruling                                                                                                 |
| ---------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 2026-12-07 | the 12-cell slice: 3 embedders × reranker off or on × chunking off or on | EmbeddingGemma 2 q4, 512/128 chunks, no reranker (dev nDCG@10 0.895; shipped 0.854) | inconclusive: Δ nDCG@10 +0.019 [−0.004, 0.045], p = 0.116, 94 queries | keep the shipped settings; the test split is spent, so the next change waits for fresh queries (#7484) |

### Migration gate (2026-12-07)

Recall moved from its own retriever to an elt index searched through `@zukhruf/retrieval` (6edc7e0). The same 12 configurations ran on both paths over all 192 queries, and a paired bootstrap compared each configuration on nDCG@10 and Recall@8 (grade ≥ 2). No configuration got worse. Recall as it ships stayed the same (nDCG@10 0.850 → 0.849, Recall@8 0.591 → 0.592). Three chunked configurations got better, because the reranker now reads a memory's best chunk instead of its first 1,500 characters (Gemma 2 q4, 512/128 chunks, with the reranker: nDCG@10 0.855 → 0.873). With the reranker, a query's search measured 23–44 % longer, but not because of the new path: a stage probe of 30 queries gave 1,372 ms = 162 ms first stage + 1,211 ms cross-encoder + about 0 ms for `RerankRetriever` and the AI SDK's `rerank()`. The model's code and packages are the same on both paths, and the machine's load average was 24 of 32 cores during the second run (the first ran at night). Each cost file now records the load average, so a later comparison can tell (#7584). The old path's runs, costs and results are kept in `data/baseline-dd9776c/`; `data/results/` still holds the 2026-12-07 decision, because a new score would look at the test queries a second time.
