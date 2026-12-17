# Example: the embedder of memory recall (2026-12-07)

A real quality decision, end to end (agent-plugin #7435; its eval: `apps/personal/skills/memory-curator/eval/`). The figures are copied from that eval's README, not rounded or rewritten.

**Question.** Which settings should `recall` (memory search) use: the embedding model, chunking, a reranker?

**Number.** nDCG@10 over real recall queries, grade 0–3, judged blind. Cost (RAM, latency) went into the decision rule as guardrails.

**Workload.** 192 queries taken from the `recall` calls in Claude Code sessions, frozen on 2026-12-07; 2,750 memories. Split by a sha256 of each query's id: 98 dev, 94 test.

**Candidates.** A typed space on `@zukhruf/search-space` (171,252 configurations, each level with its source); a 12-cell slice ran: 3 embedders (bge-small-en-v1.5, EmbeddingGemma 2 q4, Qwen3-Embedding-0.6B q8) × reranker off or on × chunking off or on.

**Labels.** Depth-10 pool of every run; UMBRELA `qrel_zeroshot_bing` prompt, byte for byte, with Claude Sonnet 5.5 as judge: 4,531 pairs in 26.5 min at concurrency 6.

**What went wrong on the way, and the rule each became** (now in [../references/quality.md](../references/quality.md)):

- A smoke run over the full corpus embedded everything once per embedder and chunking pair (hours) → a smoke run reads a subset.
- Smoke output shared the run folder, so 3-query runs were pooled and ranked as full configurations → a smoke run writes its own record.
- The edge check compared the choice with every level of the space, not the levels that ran → the edge is of the levels that ran.
- The scratchpad was cleared at a restart and the first eval was lost → the eval folder is durable.

**Result.**

| Split                       | Chosen                                           | Score                                                                     |
| --------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------- |
| dev                         | EmbeddingGemma 2 q4, 512/128 chunks, no reranker | nDCG@10 0.895 (shipped settings: 0.854)                                   |
| test, once, against shipped | the same                                         | Δ nDCG@10 +0.019 [−0.004, 0.045], p = 0.116, 94 queries: **inconclusive** |

**Decision.** Keep the shipped settings. The dev gain did not hold on test, and the test split is now spent, so the next change waits for fresh queries (#7484).

**Why this is a good result.** The method stopped a change that looked like a 4-point gain on dev. Reporting "inconclusive", with the interval, is the correct output when the interval holds 0.
