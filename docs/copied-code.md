# Copied code

Each entry is a piece of knowledge that two places hold as copies. Mirror each fix to the parts that an entry calls the same, in every copy, and name every copy's file in the commit message.

google-tasks moved here from text2sql's `tools/playground/google-tasks` on 2026-12-02. agent-backlog, which holds the source of C4, C5 and M4, moved on 2026-12-04 to its own repo, [ezzabuzaid/agent-backlog](https://github.com/ezzabuzaid/agent-backlog) (`apps/cli`), whose `docs/copied-code.md` holds the same entries: a fix to one of them lands in both repos.

## C4: the keywords-only warning of a search

Source: agent-backlog `packages/search/src/keywords-only-warning.ts`. Copy: `tools/google-tasks/src/search/keywords-only-warning.ts`.

The same parts: `KeywordsOnlyWarning`. The different part: its `code` (`AGENT_BACKLOG_SIMILAR_BY_WORDS_ONLY` in agent-backlog). Backlog #5704 holds the trigger, a third consumer.

`tools/google-tasks/src/search/openrouter-embedding-model.ts` is no longer a copy: agent-backlog c8bb28c moved `--similar` to a llama.cpp server and deleted its OpenRouter model and key reader.

## S1: the Linux read rule of a secret (closed)

The copies are gone (agent-plugin #7544, 2026-12-07): `hooks/shell-guard/agent-shell.sh`, `tools/google-tasks/src/search/openrouter-embedding-model.ts` `openRouterApiKey` and `tools/claude-pool`'s token store read each secret as an item of the OS keyring through `@zukhruf/keyring` (zukhruf #6350), which holds the rule once: an `Entry(service, account)`, the Keychain on macOS and the Secret Service on Linux. The systemd-creds read rule and `$CREDENTIALS_DIRECTORY` left with them. agent-backlog's mirror of this entry is #7516.

## C12: where Claude Code keeps its own login

`tools/claude-pool/token-store.ts` (`nativeLogin`) and deepagents `packages/agent/src/providers/claude/local-credentials.ts` (`credentialStore`), the first made 2026-12-07 for #7524.

The same knowledge: on macOS Claude Code's login is the Keychain item of service `Claude Code-credentials`, followed by `-` and the first 8 hex digits of the sha256 of the NFC-normalized config folder when `CLAUDE_CONFIG_DIR` names it, and of account `$USER` or the OS user name; elsewhere it is `.credentials.json` in `CLAUDE_CONFIG_DIR` or `~/.claude`. The different parts: claude-pool also follows `CLAUDE_SECURESTORAGE_CONFIG_DIR` (it names the folder before `CLAUDE_CONFIG_DIR`, and an empty one drops the suffix) and the `claude-code-user` account for a user name outside `[A-Za-z0-9._-]`, both read from Claude Code 2.1.332; deepagents lacks both, reads the item to refresh and write it, and falls back to the file on macOS when the item is missing. Interim rule: mirror every fix in both copies and name both files in the commit; backlog #7553 waits for a third reader.

## C5: the query side of a Qwen3 search

agent-backlog `packages/search/src/search-retrievers.ts` and `tools/google-tasks/src/search/task-search.ts`.

The same parts: `WrappableModel` as the type of the search's `model` option, and a `wrapEmbeddingModel` over it whose `transformParams` puts `QUERY_INSTRUCTION` before each query. The different part: the task in `QUERY_INSTRUCTION`. Backlog #5733 holds the trigger, a third search.

## M4: the stand-in for the embedding model

agent-backlog `packages/search/src/backlog-search.test.ts` and `tools/google-tasks/src/search/task-search.test.ts`: `conceptModel` and `conceptOf`. The concepts are each test's own data. The different part: the `provider` and `modelId` of the stand-in (`llama.cpp.embedding` / `Qwen/Qwen3-Embedding-0.6B-GGUF:Q8_0` in agent-backlog since c8bb28c, OpenRouter's here).

M5, the OpenRouter embeddings endpoint and the routing tests of the model, ended: agent-backlog deleted its copy with its OpenRouter model in c8bb28c, and `tools/google-tasks/src/search/openrouter-embedding-model.test.ts` stays here with no copy.

## C6: reading a subagent's own transcript in a PreToolUse hook

Source: `hooks/ezzs-way-of-coding/rules/transcript.ts` (`subagentSteps`, `startsAgentTurn`, `handbackIds`, `handedBackThisTurn`, `claudeCode`). Copy: `coding/subagents/src/transcript.ts` (moved there from the researcher's checks.ts on 2026-12-04, so coding:researcher and coding:reviewer import one copy), made 2026-12-03 for #7100 so the coding plugin's bundle does not reach into Ezz's own hooks.

The same parts: the subagent transcript path (`<session>/subagents/agent-<id>.jsonl` beside the hook input's `transcript_path`), the whole-read through `@deepagents/trajectory` that gives up on an invalid JSON line, where a subagent turn starts, and "handed back earlier this turn" leaving out the call being judged. The different part: the copy takes the steps it already read instead of reading them again, and inlines `handbackIds`. Backlog #7110 holds the trigger, a third hook or script that reads a subagent's transcript.

## C7: refuse a named agent's hand-back once, and feed back once at its stop

Moved to `coding/subagents/src/handback-rules.ts` on 2026-12-05 (#7187), because a third named agent, coding:implementer, needs the same rules. coding:researcher, coding:reviewer and coding:implementer call its `handbackRules({ agent, id, problems })`; it returns the `<id>-handback-evidence` guard and the `<id>-report-evidence` stop reminder. Each agent passes only `problems(message, steps)`, which problems its hand-back has: the researcher adds its run checks (memory recall, fetched URLs), the reviewer checks its review report.

## C8: the programs of a TypeScript project, for a check after an agent's edit

Source: `hooks/compile-guard/compile-guard.ts` (`programs()`: a solution-style tsconfig.json, with `files: []` and no `include`, checks nothing itself, so its references inside the package are the programs; and the compiler run `--noEmit --composite false --pretty false -p <program>`). Copy: `coding/subagents/src/implementer/feedback.ts` (`programs()` and `typecheck()`), made 2026-12-05 for #7087 so coding:implementer gets the type errors of the project it edits after each Edit or Write.

The same parts: what counts as solution-style, references kept inside the package, the compiler flags that read and write no .tsbuildinfo, and the read of the tsconfig.json as TypeScript reads it, with comments and trailing commas (`JSON.parse(stripJsonComments(source, { trailingCommas: true }))`, #7294). The different parts: the copy is async, picks the compiler the way nx's run-commands does (tsgo when a package.json up to the root declares @typescript/native-preview, else the nearest node_modules/.bin/tsc), bounds each run at 20 s, and splits errors in the agent's own files (the edited file and its transcript's Edit and Write paths) from errors elsewhere. Backlog #7295 holds the trigger, a third consumer; until then, a fix to one copy goes into both (#7294, tsconfig with comments, is the first).

## C9: the temp-folder skip of a git config hook

Source: `hooks/session-ledger/hook.sh`. Copy: `hooks/push-guard/hook.sh` (its README's "Copied from the session ledger" holds the same note).

The same parts: the `here=$(pwd -P)` loop that exits 0 for a repo under the real path of `${TMPDIR:-/tmp}` or of Claude Code's scratchpad root `/tmp/claude-$(id -u)`. The different part: the comment, which the copy points back to the source. Interim rule: mirror every fix in both copies and name both files in the commit; extract when a third hook needs the skip (#7412 moved it from all of `/tmp` to the scratchpad root, in both copies).

## C10: the walk over a search-space declaration

`skills/memory-curator/eval/print.ts` (`walk`: one row for each level, with its factor, the level it sits under and its source) and `skills/memory-curator/eval/run.ts` (`smokeCover`'s `walk`: one `factor=value` pair for each level), both made 2026-12-07 for #7435.

The same parts: the tree shape of a `@littlebit/search-space` declaration (a factor name maps to an array of levels; a level has a `value`, a `source` and optional nested `factors`) and the descent into each level's `factors`. The different part: what each collects. Interim rule: mirror every fix in both copies and name both files in the commit; backlog #7483 holds the trigger, a third walk, when the walk moves into `@littlebit/search-space` as an API.

## C11: the command string of a nested shell (`bash -c '…'`)

`hooks/shell-guard/block-git-mutation.ts` (`isShellExecutable`, `isShellCommandFlag` and the loop in `blockedGitCommands` that checks the word after them, depth-capped at 2) and `nestedShell` in `hooks/shell-guard/shell-lex.ts` (#7492 step 1, 1dd01e9), which `walkCommands` uses on mvdan/sh's tree. The shell-traps.ts copy (`nestedShells`, `commandString`, `wordText`, made 2026-12-07 for #7489) was deleted in 9e1832c, when the last shell-traps checks moved onto `walkCommands`. This entry closes by deletion, not extraction: #7492 step 2's git-guard family moves block-git-mutation.ts onto `walkCommands`, and step 3 deletes its reader and this entry.

The same knowledge: a shell (sh, bash, zsh) given `-c` runs its command-string word as commands, so a guard checks that string as it checks the outer command, recursively. The different parts: the git guard reads tokens (a shell name, then any option word that holds `c`, then the next token) and also counts fish; shell-traps finds the shell at a command position (through its wrappers), reads option clusters, `-o`/`-O` values, `--rcfile` and `--`, unquotes the word (`'…'`, `"…"`, `$'…'`, `'\''`), takes the folder at that position, and carries `-o pipefail` into the string. Interim rule: mirror every fix in both copies and name both files in the commit; backlog #7491 holds the trigger, a third reader.

## C11: the claude -p judge runner

`skills/memory-curator/eval/judge.ts` (`ask`, about lines 52-110) and `coding/subagents/eval/harness.ts` (about lines 74-104), both in agent-plugin.

The same parts: `claude -p` with `--tools ''`, `--strict-mcp-config`, `--setting-sources ''`, `--disable-slash-commands`, `--no-session-persistence`, an empty or chosen `--system-prompt` and `--output-format json`, the prompt on stdin, and claude-pool's `ANTHROPIC_BASE_URL` read from `~/.claude/settings.json` and passed back with `--settings`. The different parts: the judge pins `claude-sonnet-5-5` and an empty system prompt (UMBRELA's), and parses `result` and `is_error`; the harness runs its own prompts. Not IR knowledge: at strike 3 it belongs with agent-plugin's claude-pool tooling. Interim rule: mirror every fix in both copies and name both files in the commit; #7506 holds the trigger.

## C13: a command that moves git to another repo

Source: `hooks/shell-guard/block-git-mutation.ts` `throwawayRepository` (the tag rule). Copy: `repoHookFolder` in the same file (the `-c core.hooksPath` rule), made 2026-12-07 in d9d546a for #7534.

The same parts: the test `/\bGIT_(?:DIR|WORK_TREE)=|(?:^|[^\w-])(?:cd|pushd|popd|chdir)\b|\bcwd\b/` over the whole Bash command, which keeps a repo-dependent allowance refused when the command can move git to a repo the hook does not read. The different parts: the tag rule also refuses `--git-dir`, `--work-tree` and a `$` or backtick in `-C`, and resolves `-C` itself; the hooks rule hands `-C`, `--git-dir` and `--work-tree` to `git rev-parse --show-toplevel`. Interim rule: mirror every fix in both copies and name both functions in the commit; backlog #7563 waits for a third consumer.
