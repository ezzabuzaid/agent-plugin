# Copied code

Each entry is a piece of knowledge that two places hold as copies. Mirror each fix to the parts that an entry calls the same, in every copy, and name every copy's file in the commit message.

google-tasks moved here from text2sql's `tools/playground/google-tasks` on 2026-12-02. agent-backlog, which holds the source of C4, C5, M4 and M5, moved on 2026-12-04 to its own repo, [ezzabuzaid/agent-backlog](https://github.com/ezzabuzaid/agent-backlog) (`apps/cli`), whose `docs/copied-code.md` holds the same entries: a fix to one of them lands in both repos.

## C4: the OpenRouter embedding model and the keywords-only warning of a search

Source: agent-backlog `packages/search/src/openrouter-embedding-model.ts` and agent-backlog `packages/search/src/keywords-only-warning.ts`. Copy: `tools/google-tasks/src/search/openrouter-embedding-model.ts` and `tools/google-tasks/src/search/keywords-only-warning.ts`.

The same parts: `openRouterApiKey` (`OPENROUTER_API_KEY`, else the macOS Keychain item of service `openrouter` and account `agent-backlog`), `openRouterEmbeddingModel` (Qwen3-Embedding-8B on DeepInfra alone at 1024 dimensions, requests of at most 72,000 characters, a refused request halved), and `KeywordsOnlyWarning`. The different parts: the import of `EMBEDDING_DIMENSIONS`, the command that `OpenRouterKeyMissingError` names (`--similar` in agent-backlog, `similar` in the copy), and the `code` of the warning (`AGENT_BACKLOG_SIMILAR_BY_WORDS_ONLY` in agent-backlog). Backlog #5704 holds the trigger, a third consumer.

## C5: the query side of a Qwen3 search

agent-backlog `packages/search/src/backlog-search.ts` and `tools/google-tasks/src/search/task-search.ts`.

The same parts: `WrappableModel` as the type of the search's `model` option, and a `wrapEmbeddingModel` over it whose `transformParams` puts `QUERY_INSTRUCTION` before each query. The different part: the task in `QUERY_INSTRUCTION`. Backlog #5733 holds the trigger, a third search.

## M4: the stand-in for Qwen3-Embedding on OpenRouter

agent-backlog `packages/search/src/backlog-search.test.ts` and `tools/google-tasks/src/search/task-search.test.ts`: `conceptModel` and `conceptOf`. The concepts are each test's own data. This entry moves with C4.

## M5: the OpenRouter embeddings endpoint and the routing tests of the model

agent-backlog `packages/search/src/openrouter-embedding-model.test.ts` and `tools/google-tasks/src/search/openrouter-embedding-model.test.ts`: `openRouterEmbeddings()`, `boundedEmbeddings(limit)` and `indexWaitingForVectors`, through `Msw` of `@zukhruf/testing/msw`. These tests need `@zukhruf/testing` with #6881, because the test runner of `@zukhruf/nx` runs them at the same time. The test of a task or item longer than every provider reads the `<name>_embeddings` and `<name>_passage_texts` tables of the vectorizer, the names since elt 0.13.32 (before: `<name>_chunk_vectors` and `<name>_chunk_texts`).

## C6: reading a subagent's own transcript in a PreToolUse hook

Source: `hooks/ezzs-way-of-coding/rules/transcript.ts` (`subagentSteps`, `startsAgentTurn`, `handbackIds`, `handedBackThisTurn`, `claudeCode`). Copy: `coding/subagents/src/transcript.ts` (moved there from the researcher's checks.ts on 2026-12-04, so coding:researcher and coding:reviewer import one copy), made 2026-12-03 for #7100 so the coding plugin's bundle does not reach into Ezz's own hooks.

The same parts: the subagent transcript path (`<session>/subagents/agent-<id>.jsonl` beside the hook input's `transcript_path`), the whole-read through `@deepagents/trajectory` that gives up on an invalid JSON line, where a subagent turn starts, and "handed back earlier this turn" leaving out the call being judged. The different part: the copy takes the steps it already read instead of reading them again, and inlines `handbackIds`. Backlog #7110 holds the trigger, a third hook or script that reads a subagent's transcript.

## C7: refuse a named agent's hand-back once, and feed back once at its stop

Source: `coding/subagents/src/researcher/checks.ts` (`researcher-handback-evidence` guard, `researcher-report-evidence` stop reminder). Copy: `coding/subagents/src/reviewer/checks.ts` (`reviewer-handback-evidence`, `reviewer-report-evidence`), made 2026-12-04 for #7087.

The same parts: act only on the agent's own `agent_type`; read its transcript; skip when it already handed back this turn (a second hand-back or a continued stop goes through); keep the problems found in `when()` in a WeakMap for `deny()`/`message()`; the deny and feedback texts. The different part: which problems (the researcher adds its run checks: memory recall, fetched URLs; the reviewer checks its review report). Interim rule: mirror every fix in both copies and name both files in the commit. The backlog item that waits for a third named agent holds the extraction.
