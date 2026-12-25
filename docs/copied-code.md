# Copied code

Each entry is a piece of knowledge that two places hold as copies. Mirror each fix to the parts that an entry calls the same, in every copy, and name every copy's file in the commit message.

google-tasks moved here from text2sql's `tools/playground/google-tasks` on 2026-12-02. agent-backlog, which holds the source of C4, C5 and M4, moved on 2026-12-04 to its own repo, [ezzabuzaid/agent-backlog](https://github.com/ezzabuzaid/agent-backlog) (`apps/cli`), whose `docs/copied-code.md` holds the same entries: a fix to one of them lands in both repos.

## C4: the keywords-only warning of a search

Source: agent-backlog `packages/search/src/keywords-only-warning.ts`. Copy: `apps/personal/cli/google-tasks/src/search/keywords-only-warning.ts`.

The same parts: `KeywordsOnlyWarning`. The different part: its `code` (`AGENT_BACKLOG_SIMILAR_BY_WORDS_ONLY` in agent-backlog). Backlog #5704 holds the trigger, a third consumer.

## S1: the Linux read rule of a secret (closed)

The copies are gone (agent-plugin #7544, 2026-12-07): `apps/coding/hooks/shell-guard/agent-shell.sh`, `apps/personal/cli/google-tasks/src/search/openrouter-embedding-model.ts` `openRouterApiKey` and `tools/claude-pool`'s token store read each secret as an item of the OS keyring through `@zukhruf/keyring` (zukhruf #6350), which holds the rule once: an `Entry(service, account)`, the Keychain on macOS and the Secret Service on Linux. The systemd-creds read rule and `$CREDENTIALS_DIRECTORY` left with them. agent-backlog's mirror of this entry is #7516.

## C12: where Claude Code keeps its own login

`tools/claude-pool/token-store.ts` (`nativeLogin`) and deepagents `packages/providers/src/claude/local-credentials.ts` (`credentialStore`), the first made 2026-12-07 for #7524.

The same knowledge: on macOS Claude Code's login is the Keychain item of service `Claude Code-credentials`, followed by `-` and the first 8 hex digits of the sha256 of the NFC-normalized config folder when `CLAUDE_CONFIG_DIR` names it, and of account `$USER` or the OS user name; elsewhere it is `.credentials.json` in `CLAUDE_CONFIG_DIR` or `~/.claude`. Both follow `CLAUDE_SECURESTORAGE_CONFIG_DIR` (it names the folder before `CLAUDE_CONFIG_DIR`, and an empty one drops the suffix) and the `claude-code-user` account for a user name outside `[A-Za-z0-9._-]`, both read from Claude Code 2.1.332 (deepagents mirrored them in 010ec253, #7546). The different part: deepagents reads the item to refresh and write it, through @zukhruf/keyring, and falls back to the file on macOS when the item is missing. Interim rule: mirror every fix in both copies and name both files in the commit; backlog #7553 waits for a third reader.

## C5: the query side of a Qwen3 search

agent-backlog `packages/search/src/search-retrievers.ts` and `apps/personal/cli/google-tasks/src/search/task-search.ts` hold `QUERY_INSTRUCTION`.

The same parts: `WrappableModel` as the type of the search's `model` option, and a `wrapEmbeddingModel` over it that puts `QUERY_INSTRUCTION` before each query. The different parts: the task in `QUERY_INSTRUCTION`, and the prefixing, which in agent-backlog is `@zukhruf/model-middleware`'s `embeddingInstructionMiddleware` (its #8242, which closed #5733) and here is a hand-written `transformParams` until #8243.

The copy of `QUERY_INSTRUCTION` in agent-backlog's eval root `apps/eval/search` is gone since agent-backlog b178312, because the eval embeds with `perplexity/pplx-embed-v1-0.6b` (`apps/eval/search/src/indexing/embedding-model.ts`), which takes no instruction. A change to `QUERY_INSTRUCTION` has no mirror in the eval. While the eval held the third place, Ezz chose not to extract now (2026-12-10); with two copies the Rule of Three asks for no extraction.

## M4: the stand-in for the embedding model

agent-backlog `packages/search/src/backlog-search.test.ts` and `apps/personal/cli/google-tasks/src/search/task-search.test.ts`: `conceptModel`, and the function that gives the vector of a text: `embed` inside `conceptModel` in agent-backlog since 330e444, `conceptOf` here. The concepts are each test's own data. The different part: the `provider` and `modelId` of the stand-in (`llama.cpp.embedding` / `Qwen/Qwen3-Embedding-0.6B-GGUF:Q8_0` in agent-backlog since c8bb28c, OpenRouter's here).

M5, the OpenRouter embeddings endpoint and the routing tests of the model, ended: agent-backlog deleted its copy with its OpenRouter model in c8bb28c, and `apps/personal/cli/google-tasks/src/search/openrouter-embedding-model.test.ts` stays here with no copy.

## C6: reading a subagent's own transcript in a PreToolUse hook

Source: `apps/personal/hooks/ezzs-way-of-coding/rules/transcript.ts` (`subagentSteps`, `startsAgentTurn`, `handbackIds`, `handedBackThisTurn`, `claudeCode`). Copy: `apps/coding/hooks/subagents/src/transcript.ts` (moved there from the researcher's checks.ts on 2026-12-04, so coding:researcher and coding:reviewer import one copy), made 2026-12-03 for #7100 so the coding plugin's bundle does not reach into Ezz's own hooks.

The same parts: the subagent transcript path (`<session>/subagents/agent-<id>.jsonl` beside the hook input's `transcript_path`), the whole-read through `@deepagents/trajectory` that gives up on an invalid JSON line, where a subagent turn starts, and "handed back earlier this turn" leaving out the call being judged. The different part: the copy takes the steps it already read instead of reading them again, and inlines `handbackIds`. Backlog #7110 holds the trigger, a third hook or script that reads a subagent's transcript.

## C7: refuse a named agent's hand-back once, and feed back once at its stop

Moved to `apps/coding/hooks/subagents/src/handback-rules.ts` on 2026-12-05 (#7187), because a third named agent, coding:implementer, needs the same rules. coding:researcher, coding:reviewer and coding:implementer call its `handbackRules({ agent, id, problems })`; it returns the `<id>-handback-evidence` guard and the `<id>-report-evidence` stop reminder. Each agent passes only `problems(message, steps)`, which problems its hand-back has: the researcher adds its run checks (memory recall, fetched URLs), the reviewer checks its review report.

## C8: the programs of a TypeScript project, for a check after an agent's edit

Source: `apps/coding/hooks/compile-guard/compile-guard.ts` (`programs()`: a solution-style tsconfig.json, with `files: []` and no `include`, checks nothing itself, so its references inside the package are the programs; and the compiler run `--noEmit --composite false --pretty false -p <program>`). Copy: `apps/coding/hooks/subagents/src/implementer/feedback.ts` (`programs()` and `typecheck()`), made 2026-12-05 for #7087 so coding:implementer gets the type errors of the project it edits after each Edit or Write.

The same parts: what counts as solution-style, references kept inside the package, the compiler flags that read and write no .tsbuildinfo, and the read of the tsconfig.json as TypeScript reads it, with comments and trailing commas (`JSON.parse(stripJsonComments(source, { trailingCommas: true }))`, #7294), and a tsconfig.json that cannot be parsed or does not hold an object (such as `null`) is not solution-style, so the compiler runs on it as it is (#10007). The different parts: the copy is async, picks the compiler the way nx's run-commands does (tsgo when a package.json up to the root declares @typescript/native-preview, else the nearest node_modules/.bin/tsc), bounds each run at 20 s, and splits errors in the agent's own files (the edited file and its transcript's Edit and Write paths) from errors elsewhere. Backlog #7295 holds the trigger, a third consumer; until then, a fix to one copy goes into both (#7294, tsconfig with comments, is the first).

## C9: the temp-folder skip of a git config hook

Source: `apps/personal/git-hooks/session-ledger/hook.sh`. Copy: `apps/personal/git-hooks/push-guard/hook.sh` (its README's "Copied from the session ledger" holds the same note).

The same parts: the `here=$(pwd -P)` loop that ends the hook for a repo under the real path of `${TMPDIR:-/tmp}` or of Claude Code's scratchpad root `/tmp/claude-$(id -u)`. The different parts: the comment, which the copy points back to the source, and the exit status: the source exits 0, the copy exits `$status`, so a refusal of push-guard's rule 1 (the work address) still fails a push in a fixture repo (#7670). Interim rule: mirror every fix in both copies and name both files in the commit; extract when a third hook needs the skip (#7412 moved it from all of `/tmp` to the scratchpad root, in both copies).

## C10: the walk over a search-space declaration (closed)

The copy is gone: `smokeCover` in `apps/personal/skills/memory-curator/eval/run.ts` is deleted, and `--smoke` now calls `coveringArray(recallSpace, { strength: 1 })` of `@zukhruf/search-space` (faf6dd9, on littlebit e56eeaf). `apps/personal/skills/memory-curator/eval/print.ts` (`walk`: one row for each level, with its factor, the level it sits under and its source) holds the only walk. Backlog #7483 closed with it.

## C11: the command string of a nested shell (`bash -c '…'`) (closed)

The copies are gone (#7492 step 3): `scriptBlocks` in `apps/coding/hooks/shell-guard/block-git-mutation.ts` is deleted, and the shell-traps.ts copy went in 9e1832c. The mvdan/sh walker `apps/coding/hooks/shell-guard/shell-lex.ts` is deleted (#6301 step 2): shell-traps.ts and block-git-mutation's `walkGit` both read shell text through @zukhruf/shell's walk, on the one parser of `apps/coding/hooks/shell-guard/shell-walk.ts`. The walk reads a shell at a command position, and a command or shell that another command runs (`find -exec`, `xargs`, `env -C`/`-S`, `sudo -D`, `ssh`, `docker run|exec … sh -c`, fish, `eval`, an alias or array, `watch`). Backlog #7491 closes with it.

## C14: the claude -p judge runner (was a second C11; renumbered 2026-12-07)

`apps/personal/skills/memory-curator/eval/judge.ts` (`ask`, about lines 52-110) and `apps/coding/hooks/subagents/eval/harness.ts` (about lines 74-104), both in agent-plugin.

The same parts: `claude -p` with `--tools ''`, `--strict-mcp-config`, `--setting-sources ''`, `--disable-slash-commands`, `--no-session-persistence`, an empty or chosen `--system-prompt` and `--output-format json`, the prompt on stdin, and claude-pool's `ANTHROPIC_BASE_URL` read from `~/.claude/settings.json` and passed back with `--settings`. The different parts: the judge pins `claude-sonnet-5-5` and an empty system prompt (UMBRELA's), and parses `result` and `is_error`; the harness runs its own prompts. Not IR knowledge: at strike 3 it belongs with agent-plugin's claude-pool tooling. Interim rule: mirror every fix in both copies and name both files in the commit; #7506 holds the trigger.

## C13: a command that moves git to another repo (closed)

The copies are gone (#7492 step 2, family 6): `throwawayRepository` and `repoHookFolder` in `apps/coding/hooks/shell-guard/block-git-mutation.ts` no longer test the whole command with the `cd`/`GIT_DIR` regex. Each judges from the folder @zukhruf/shell's walk gives the git call (its `place`; shell-lex.ts's `Call.cwd` until #6301 step 2), and refuses only when that folder is unknown (a cd to an unknown path, pushd/popd, a function that moves, `GIT_DIR` or `GIT_WORK_TREE` set). Backlog #7563 closes with it.

## C15: is the upstream a rewrite of what this checkout holds

Source: zukhruf `packages/git-hooks/src/branch-commit.ts` (`mergeUpstream`, `droppedCommits`, `rewrittenTwins`; ADR 0008, zukhruf 87066698). Copy: `apps/coding/hooks/upstream-notice/notice.ts` (its README's "Copied code" holds the same note; zukhruf's `packages/git-hooks/docs/copied-code.md` names this copy).

The same parts: no merge base is a rewrite; a commit that an earlier value of the remote-tracking ref held (its reflog), that HEAD holds and the upstream no longer does, is a rewrite, checked before the behind count; without a reflog, a local and an upstream commit with the same patch (`--cherry-mark` `=`), author date, committer date and message are rewritten twins. The different parts: the source refuses the push and also reads the tracking ref's value from before its own fetch; the copy only tells the session. Interim rule: mirror every fix in both copies and name both files in the commit; extract when a third place needs it (#7705).

## C16: the project roots that Nx's package.json rule selects

Source: zukhruf `packages/nx/src/project-roots.ts` (`projectRootFiles`, last changed in zukhruf 7323185a). Copy: `tools/nx-plugin/src/project-roots.ts`, made 2026-12-16 for #8744 so the skill plugin names each SKILL.md folder's project only where no `project.json` or workspace `package.json` root already makes one; @zukhruf/nx does not export it.

The same parts: every `project.json` folder is a root, and a `package.json` folder is a root only when it has no `project.json` and the package-manager workspace globs match it, through `buildPackageJsonPatterns` and `buildPackageJsonWorkspacesMatcher` of `@nx/devkit/internal`. The different parts: the copy's doc comment drops the source's ADR 0003 sentence about each area, and the copy leaves out `nearestRoot`, which the skill plugin does not use. Interim rule: mirror every fix in both copies and name both files in the commit; extract (or export from @zukhruf/nx) when a third place needs the rule: zukhruf backlog #8755 waits for that third consumer.

## C17: the environment of a child nx run in a test

Source: `apps/coding/hooks/subagents/src/implementer/feedback.test.ts` (`childEnv`, agent-plugin cbeba30). Copy: `tools/nx-plugin/src/plugin.test.ts` (`workspace().env`, b323f3d), written before the source was found, for the same failure: the pre-push snapshot sets `NX_WORKSPACE_DATA_DIRECTORY`, and a child nx that inherits it writes its project graph over the outer run's, so every later build fails with "Could not find project".

The same parts: drop every `NX_*` variable of `process.env`, then set `NX_DAEMON: 'false'` and `NX_NO_CLOUD: 'true'`. The different parts: the source also drops `GIT_*` (its children run git inside the hook); the copy points `NX_WORKSPACE_DATA_DIRECTORY` and `NX_CACHE_DIRECTORY` into the probe workspace. Interim rule: mirror every fix in both copies and name both files in the commit; extract one helper when a third test needs it (#8768).

## C19: the Claude config folder from a session's transcript path

Source: `apps/coding/mods/hooks/rollover.ts` (`continuationOf`). Copy: `apps/personal/mods/hooks/register.ts` (`writeMeter`), made 2026-12-16 for #8744.

The same part: the config folder is the transcript path with `/projects/` and everything after it cut (`transcriptPath.replace(/\/projects\/.*$/, '')`). The different part: the source prefers `SessionInfo.configRoot` when it is set. Interim rule: mirror every fix in both copies and name both files in the commit; extract when a third mod needs the config folder.

## C20: where Claude Code keeps its config folder

Source: @deepagents/trajectory 7.115.0 `claudeCodeRoot` (deepagents 6476a87e). Copies, made 2026-12-17 for #8954:

- `apps/personal/git-hooks/session-ledger/hook.sh` (shell): `"${CLAUDE_CONFIG_DIR:-$HOME/.claude}"`, passed to `ledger.ts` as its third argument.
- `apps/personal/hooks/hooks.json`, the SessionStart command of `git-hooks/installer/install.ts` (shell): the same expansion, passed as the installer's second argument.
- `tools/claude-pool/install.ts` (`settingsPath`, TypeScript), whose dependency profile is zukhruf only.

`ledger.ts` and `install.ts` import only Node built-ins (the installer copies `ledger.ts` into the data folder with no `node_modules`), so they can load no env schema; they take the folder as an argument and read no environment.

The same part: the folder is `CLAUDE_CONFIG_DIR` when it is set and not empty, else `.claude` under the home folder (`env.CLAUDE_CONFIG_DIR || join(home, '.claude')`; an empty value counts as unset, as in Claude Code 2.1.351, and as the shell's `:-` reads it). The different part: the source takes the env as an argument; the shell copies read the shell's own variables, and claude-pool reads `process.env` and `homedir()`. Interim rule: mirror a fix in every copy and name each copy's file in the commit.

## C21: a test runner's environment without CLAUDE_CONFIG_DIR

Source: `apps/personal/skills/memory-curator/memory/cli/sealed-env.ts` (`sealedEnv`), shared by memory-curator's four CLI tests. Copies, made 2026-12-17 for #8954, in other packages:

- `apps/coding/skills/update-docs/scripts/src/update-docs.test.ts` (`sealedEnv`, byte-identical).
- `apps/personal/skills/housekeeping/src/close-check.test.mjs` (inline filter).

The same part: a child run gets `process.env` without `CLAUDE_CONFIG_DIR`, so a test inside a claude-pool session reads the temporary HOME's Claude folder, not the session's. The different part: housekeeping also drops `GIT_*` and `CLAUDE_CODE_SESSION_ID` and sets its own `PATH`. Interim rule: mirror a fix in each copy and name each copy's file in the commit.

## C22: the directory a shell segment runs in

Source: `apps/personal/hooks/ezzs-way-of-coding/rules/verification.ts` (`directoryOf`, `isCd` and the `cd` walk in `pushDirectories`; last changed in 75459f2). Copy: `apps/personal/hooks/ezzs-way-of-coding/rules/memory.ts` (`directoryOf`, `isCd` and the `cd` walk in `overwritesMemoryIndex`), made 2026-12-18 for #9295 so the memory-compaction-is-the-users rule finds a MEMORY.md that a Bash command names after a `cd`.

The same parts: the walk starts at the hook input's `cwd`; each `cd <dir>` segment, except `cd -`, moves it; `directoryOf` reads no word or `~` as the home folder, expands `~/`, keeps an absolute path and resolves a relative one against the current directory (none when there is no current directory). `directoryOf` and `isCd` are byte-identical. The different parts: the source records the directory of each `git push` (a `git -C` wins); the copy tests each segment for a write to the memory index. Interim rule: mirror every fix in both copies and name both files in the commit; extract when a third rule needs it (#9306).

## C23: one host and a request budget for an OpenRouter embedding model

Source: `apps/personal/cli/google-tasks/src/search/openrouter-embedding-model.ts`. Copy: agent-backlog `apps/eval/search/src/indexing/embedding-model.ts`, made 2026-12-24 in agent-backlog b178312 (#8281). agent-backlog's `docs/copied-code.md` holds the same entry as C22.

The same parts: both wrap `textEmbeddingModel` of `@openrouter/ai-sdk-provider` with `wrapEmbeddingModel`, and both hold two facts about OpenRouter. Hosts give different vectors for one text, so one pinned host makes them all, with no fallback. OpenRouter refuses a request whose texts together pass the model's context, so each request stays under it.

The different parts:

- The model and the host: `qwen/qwen3-embedding-8b` at `deepinfra` here, `perplexity/pplx-embed-v1-0.6b` at `perplexity` in the copy.
- The pin: `order` with `allow_fallbacks: false` and no `zdr` here, where the model id also names the host; `only` with `zdr: true` in the copy.
- The budget: 72,000 characters a request here, and a request that OpenRouter still refuses goes again as two halves; at most 16 texts a request in the copy (`overrideMaxEmbeddingsPerCall`), because each text is cut or a window.
- The dimensions: the source sends `dimensions`; the copy sends none.
- The key: `OPENROUTER_API_KEY` or the OS keyring here, `OPENROUTER_API_KEY` alone in the copy.

Interim rule: mirror every change of the two facts in both files and name both files in the commit. Backlog #10147 holds the trigger, a third consumer.

## C24: `git` as a promise of what it writes to stdout

Source: `apps/coding/hooks/subagents/src/git.ts` (`git`, 67701ff). Copy: `apps/personal/hooks/ezzs-way-of-coding/rules/verification.ts` (`git`, 37d9ce7), both made 2026-12-24 (#10007), because the personal plugin's bundle does not reach into the coding plugin's hooks.

The same parts: `execFile('git', args)` with no shell, resolved with stdout and rejected with execFile's own error, whose `code` is git's exit code or the errno of a git that did not start. The different parts: the source takes a `cwd`, and the copy's one caller names its folder with `git -C`; the source uses `new Promise`, the copy `Promise.withResolvers`. `apps/coding/skills/update-docs/scripts/src/git.ts` is no copy: its class has its own error type, environment and buffer limit. Interim rule: mirror every fix in both copies and name both files in the commit; both end when `@zukhruf/git` (zukhruf backlog #8574) replaces the private git wrappers.
