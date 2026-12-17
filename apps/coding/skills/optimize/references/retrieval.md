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

In the experiment file, `measure` runs the search for one configuration, scores the run with a `RelevanceEvaluator` (pytrec_eval's `evaluate(run)`: every judged query, a missing one scored 0), and returns its per-query scores; `compare.mjs` pairs them by query:

```ts
import {
  NormalizedDcg,
  RelevanceEvaluator,
  Unjudged,
} from '@zukhruf/evals/ranking';

// collection: the corpus, queries and qrels (e.g. read with BeirLayout)
const evaluator = new RelevanceEvaluator(collection, [
  new NormalizedDcg({ k: 10 }), // nDCG@10
  new Unjudged({ k: 10 }), // Unjudged@10
]);
// in measure(values, signal, { smoke }): run = the configuration's Run of ranked lists
const { scores } = evaluator.evaluate(run); // measure → query → value
return Object.fromEntries(
  scores
    .entries()
    .map(([name, byQuery]) => [name, Object.fromEntries(byQuery)]),
);
```

Name the measures in `measures` and `rule` by these names (`nDCG@10`, `Unjudged@10`, …).

## Grades and the pool

- **Pool**: the top 10 of every run (`new DepthPool({ depth: 10 })`, TREC 2019 Deep Learning, §5). Grade only the pairs of the pool that have no grade yet.
- **Judge**: UMBRELA's `qrel_zeroshot_bing` prompt byte for byte, with its parser; grades on the TREC DL passage scale 0–3.
- **Files**: BEIR layout for corpus, queries and qrels (`BeirLayout`, `BeirQrels`); TREC run files (`Run`). The next decision reads them again.
- **Queries**: from real use (a search log, the tool's calls in transcripts), each with its source.

## Example

A finished decision, end to end: [../examples/embedder-choice.md](../examples/embedder-choice.md).
