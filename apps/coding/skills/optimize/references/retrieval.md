# Search and ranking decisions

Read this, after [quality.md](quality.md), when the setting belongs to a search or retrieval system: chunk size and overlap, the embedding model, a reranker, fusion (RRF k), how many results. Every part named here is in `@zukhruf/evals/ranking`, which matches pytrec_eval per query, bit for bit.

## Measures

| Need                   | Part                                                                                                                                                                      | Note                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Main score             | `new NormalizedDcg({ k: 10 })`                                                                                                                                            | nDCG@10, gain = grade (MTEB's `main_score`)                                                                        |
| Recall, precision at k | `new RankedRecall({ k, relevanceLevel: 2 })`, `new RankedPrecision({ k, relevanceLevel: 2 })`                                                                             | trec_eval's recall_k / P_k; relevant at grade 2 or more on the TREC DL 0–3 scale                                   |
| First relevant result  | `new ReciprocalRank({ k })`, `new HitRate({ k })`                                                                                                                         |                                                                                                                    |
| Coverage of the grades | `new Unjudged({ k })`                                                                                                                                                     | trec_eval's unj@k: the share of the first k with no grade, named `Unjudged@k`. Report `Unjudged@10` beside nDCG@10 |
| Incomplete grades      | `judgedOnly: true` on `NormalizedDcg`, `RankedRecall`, `RankedPrecision`, `AveragePrecision`, `ReciprocalRank`, `HitRate`; `BinaryPreference`; `InferredAveragePrecision` | trec_eval -J (the condensed list), bpref, infAP                                                                    |

`scripts/dist/score.mjs` scores stored runs against their grades with these parts (TREC, BEIR, ranx JSON or JSON Lines files; `--help` lists the shapes and `--field` maps JSON Lines keys), so neither you nor the repository's own scorer computes a measure by hand:

```sh
node ${CLAUDE_SKILL_DIR}/scripts/dist/score.mjs --qrels judgments.jsonl runs/256-64.jsonl runs/512-128.jsonl --baseline 256-64
```

It prints each run's mean per measure (default nDCG@10, RR@10, Unjudged@10), how many judged queries grade no document above 0, and with `--baseline` a paired comparison query by query.

In a quality experiment, `measure` writes the configuration's run, calls `score.mjs --json` on it and returns `runs.<name>.scores`, which is already the `{ [measure]: { [case id]: score } }` that `sweep.mjs` takes; `score.mjs --help` shows the five lines. Name the measures in `measures` and `rule` by the same names (`nDCG@10`, `Unjudged@10` with `higherIsBetter: false`, …).

## Grades and the pool

- **Pool**: the top 10 of every run (`new DepthPool({ depth: 10 })`, TREC 2019 Deep Learning, §5). Grade only the pairs of the pool that have no grade yet.
- **Judge**: UMBRELA's `qrel_zeroshot_bing` prompt byte for byte, with its parser; grades on the TREC DL passage scale 0–3.
- **Files**: BEIR layout for corpus, queries and qrels (`BeirLayout`, `BeirQrels`); TREC run files (`Run`). The next decision reads them again.
- **Queries**: from real use (a search log, the tool's calls in transcripts), each with its source.

## Example

A finished decision, end to end: [../examples/embedder-choice.md](../examples/embedder-choice.md).
