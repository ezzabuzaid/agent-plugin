# Copied code

Each entry is a piece of knowledge that two places hold as copies. Mirror each fix to the parts that an entry calls the same, in every copy, and name every copy's file in the commit message.

agent-backlog moved here from text2sql's `tools/playground/agent-backlog` on 2026-12-01 (#6871). Its copies with google-tasks, which stays in text2sql, came with it. text2sql's `docs/copied-code.md` and `docs/copied-test-code.md` hold the same entries with the paths of that repo; a change to an entry changes both ledgers.

## C4: the OpenRouter embedding model and the keywords-only warning of a search

Source: `tools/agent-backlog/src/search/openrouter-embedding-model.ts` and `tools/agent-backlog/src/search/keywords-only-warning.ts`. Copy: text2sql `tools/playground/google-tasks/search/openrouter-embedding-model.ts` and `tools/playground/google-tasks/search/keywords-only-warning.ts`.

The same parts: `openRouterApiKey` (`OPENROUTER_API_KEY`, else the macOS Keychain item of service `openrouter` and account `agent-backlog`), `openRouterEmbeddingModel` (Qwen3-Embedding-8B on DeepInfra alone at 1024 dimensions, requests of at most 72,000 characters, a refused request halved), and `KeywordsOnlyWarning`. The different parts: the import of `EMBEDDING_DIMENSIONS`, the command that `OpenRouterKeyMissingError` names (`--similar` here, `similar` in the copy), and the `code` of the warning (`AGENT_BACKLOG_SIMILAR_BY_WORDS_ONLY` here). text2sql's entry C4 has the full list. Backlog #5704 holds the trigger, a third consumer.

## C5: the query side of a Qwen3 search

`tools/agent-backlog/src/search/backlog-search.ts` and text2sql `tools/playground/google-tasks/search/task-search.ts`.

The same parts: `WrappableModel` as the type of the search's `model` option, and a `wrapEmbeddingModel` over it whose `transformParams` puts `QUERY_INSTRUCTION` before each query. The different part: the task in `QUERY_INSTRUCTION`. Backlog #5733 holds the trigger, a third search.

The 2026-12-01 move dropped `SQLiteCheckpointStore` from `backlog-search.ts`, because elt 0.13.25 keeps a copy's checkpoint in its destination (elt 32d406bf). That part is not in this entry: google-tasks meets it when it moves to that elt.

## M3: run the agent-backlog CLI in a child with its own HOME

Both copies are in this package: `tools/agent-backlog/src/cli/add.test.ts` (`agentBacklog` and `gitRepository`, with `spawnSync`) and `tools/agent-backlog/src/cli/readiness.test.ts` (the same two helpers with `execFile`, `--json` on each command, and a fake npm registry as `npm_config_registry`). Backlog #4210 tracks the move to `tools/agent-backlog/src/testing/` when a third test file needs them.

## M4: the stand-in for Qwen3-Embedding on OpenRouter

`tools/agent-backlog/src/search/backlog-search.test.ts` and text2sql `tools/playground/google-tasks/search/task-search.test.ts`: `conceptModel` and `conceptOf`. The concepts are each test's own data. This entry moves with C4.

## M5: the OpenRouter embeddings endpoint and the routing tests of the model

`tools/agent-backlog/src/search/openrouter-embedding-model.test.ts` and text2sql `tools/playground/google-tasks/search/openrouter-embedding-model.test.ts`: `openRouterEmbeddings()`, `boundedEmbeddings(limit)` and `indexWaitingForVectors`, through `Msw` of `@zukhruf/testing/msw`. These tests need `@zukhruf/testing` with #6881, because the test runner of `@zukhruf/nx` runs them at the same time.
