# Copied code

Each entry is a piece of knowledge that two places hold as copies. Mirror each fix to the parts that an entry calls the same, in every copy, and name every copy's file in the commit message.

google-tasks moved here from text2sql's `tools/playground/google-tasks` on 2026-12-02. agent-backlog, which holds the other half of C4, M4, M5 and C23 (its C22), moved on 2026-12-04 to its own repo, [ezzabuzaid/agent-backlog](https://github.com/ezzabuzaid/agent-backlog) (`apps/cli`), whose `docs/copied-code.md` holds the same entries: a fix to one of them lands in both repos.

## C4: the keywords-only warning of a search

Source: agent-backlog `packages/search/src/keywords-only-warning.ts`. Copy: `packages/google-tasks-cache/src/search/keywords-only-warning.ts`.

The same parts: `KeywordsOnlyWarning`. The different part: its `code` (`AGENT_BACKLOG_SIMILAR_BY_WORDS_ONLY` in agent-backlog). Backlog #5704 holds the trigger, a third consumer.

Since 2026-12-28 the fallback of `similar` is a copy too: agent-backlog `packages/search/src/backlog-search.ts`, here `packages/google-tasks-cache/src/search/task-search.ts`. The same parts: the read of `failures.get('meaning')`, the catch of `APICallError` and `RetryError` around the fused search, and the second search by words with the warning "The embedding model did not answer". Both catches go when zukhruf #11527 is released.

## S1: the Linux read rule of a secret (closed)

The copies are gone (agent-plugin #7544, 2026-12-07): `apps/coding/hooks/shell-guard/agent-shell.sh`, `packages/google-tasks-cache/src/search/openrouter-embedding-model.ts` `openRouterApiKey` and `tools/claude-pool`'s token store read each secret as an item of the OS keyring through `@zukhruf/keyring` (zukhruf #6350), which holds the rule once: an `Entry(service, account)`, the Keychain on macOS and the Secret Service on Linux. The systemd-creds read rule and `$CREDENTIALS_DIRECTORY` left with them. agent-backlog's mirror of this entry is #7516.

## C12: where Claude Code keeps its own login

`tools/claude-pool/token-store.ts` (`nativeLogin`) and deepagents `packages/providers/src/claude/local-credentials.ts` (`credentialStore`), the first made 2026-12-07 for #7524.

The same knowledge: on macOS Claude Code's login is the Keychain item of service `Claude Code-credentials`, followed by `-` and the first 8 hex digits of the sha256 of the NFC-normalized config folder when `CLAUDE_CONFIG_DIR` names it, and of account `$USER` or the OS user name; elsewhere it is `.credentials.json` in `CLAUDE_CONFIG_DIR` or `~/.claude`. Both follow `CLAUDE_SECURESTORAGE_CONFIG_DIR` (it names the folder before `CLAUDE_CONFIG_DIR`, and an empty one drops the suffix) and the `claude-code-user` account for a user name outside `[A-Za-z0-9._-]`, both read from Claude Code 2.1.332 (deepagents mirrored them in 010ec253, #7546). The different part: deepagents reads the item to refresh and write it, through @zukhruf/keyring, and falls back to the file on macOS when the item is missing. Interim rule: mirror every fix in both copies and name both files in the commit; backlog #7553 waits for a third reader.

## C5: the query side of a Qwen3 search (closed)

agent-backlog's copies are gone: its eval's in b178312 and its CLI's in 67b8545 (#9458), with its use of `embeddingInstructionMiddleware`. Both now embed with `perplexity/pplx-embed-v1-0.6b`, which takes no instruction, so `packages/google-tasks-cache/src/search/task-search.ts` now holds the only `QUERY_INSTRUCTION`, and a change to it has no mirror. It puts the instruction before each query with a hand-written `transformParams` until #8243.

## M4: the stand-in for the embedding model

agent-backlog `packages/search/src/backlog-search.test.ts` and `packages/google-tasks-cache/src/search/task-search.test.ts`: `conceptModel`, and the function that gives the vector of a text: `embed` inside `conceptModel` in agent-backlog since 330e444, `conceptOf` here. The concepts are each test's own data. The different parts: the `provider` and `modelId` of the stand-in, as each product has its own OpenRouter model (`openrouter` / `perplexity/pplx-embed-v1-0.6b:perplexity` in agent-backlog, `openrouter.embedding` / `qwen/qwen3-embedding-8b` here), and the query, which only the stand-in here reads after an instruction.

## M5: OpenRouter's embeddings endpoint in a test

`openRouter` in agent-backlog `packages/search/src/embedding-model.test.ts` and `openRouterEmbeddings` in `packages/google-tasks-cache/src/search/openrouter-embedding-model.test.ts`. The same parts: an msw answer with one vector for each input, and a test that the body pins the host. agent-backlog's copy came back with its OpenRouter model (#9458). Interim rule: mirror a change of the endpoint's shape in both files and name both in the commit.

## C6: reading a subagent's own transcript in a PreToolUse hook

Source: `packages/ezzs-way-rules/src/rules/transcript.ts` (`subagentSteps`, `startsAgentTurn`, `handbackIds`, `handedBackThisTurn`, `claudeCode`). Copy: `apps/coding/hooks/subagents/src/transcript.ts` (moved there from the researcher's checks.ts on 2026-12-04, so coding:researcher and coding:reviewer import one copy), made 2026-12-03 for #7100 so the coding plugin's bundle does not reach into Ezz's own hooks.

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

The copies are gone (#7492 step 3): `scriptBlocks` in `apps/coding/hooks/shell-guard/block-git-mutation.ts` is deleted, and the shell-traps.ts copy went in 9e1832c. The mvdan/sh walker `apps/coding/hooks/shell-guard/shell-lex.ts` is deleted (#6301 step 2): shell-traps.ts and block-git-mutation's `walkGit` both read shell text with @zukhruf/shell's walk, through the `ShellWalk` of `packages/shell-traps/src/shell-walk.ts`, on the one parser that `block-git-mutation.ts` gives it. The walk reads a shell at a command position, and a command or shell that another command runs (`find -exec`, `xargs`, `env -C`/`-S`, `sudo -D`, `ssh`, `docker run|exec … sh -c`, fish, `eval`, an alias or array, `watch`). Backlog #7491 closes with it.

## C14: the claude -p judge runner (was a second C11; renumbered 2026-12-07)

`apps/personal/skills/memory-curator/eval/judge.ts` (`pool` and `ask`) and `apps/coding/hooks/subagents/eval/harness.ts` (`pool`, `env`, `isolation` and `claude`), both in agent-plugin.

The same parts: `claude -p` with `--strict-mcp-config` and `--output-format json`, a `--setting-sources` value that leaves the user settings out, the prompt on stdin, the JSON output read through a zod schema, and claude-pool's `ANTHROPIC_BASE_URL` read from Claude Code's `settings.json` (`pool`) and given back to the child, because `--setting-sources` drops it. The different parts: the judge (`ask`) has `--setting-sources ''`, passes the pool address in `--settings`, adds `--tools ''`, `--disable-slash-commands` and `--no-session-persistence`, pins `claude-sonnet-5-5` and an empty `--system-prompt` (UMBRELA's), and rejects on `is_error`. The harness has `--setting-sources project`, passes the pool address in the child's environment (`env`), gives `--settings` the block-git-mutation hook, sets `--permission-mode dontAsk` with `--allowedTools` and `--disallowedTools` (`isolation`), and runs in a given folder with a timeout (`claude`); its callers add the model and the prompts. Not IR knowledge: at strike 3 it belongs with agent-plugin's claude-pool tooling. Interim rule: mirror every fix in both copies and name both files in the commit; #7506 holds the trigger.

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

Source: `apps/personal/skills/memory-curator/memory/testing/sealed-env.ts` (`sealedEnv`), shared by memory-curator's four CLI tests. Copies, made 2026-12-17 for #8954, in other packages:

- `apps/coding/skills/update-docs/scripts/test/update-docs.test.ts` (`sealedEnv`, byte-identical).
- `apps/personal/skills/housekeeping/src/close-check.test.mjs` (inline filter).

The same part: a child run gets `process.env` without `CLAUDE_CONFIG_DIR`, so a test inside a claude-pool session reads the temporary HOME's Claude folder, not the session's. The different part: housekeeping also drops `GIT_*` and `CLAUDE_CODE_SESSION_ID` and sets its own `PATH`. Interim rule: mirror a fix in each copy and name each copy's file in the commit.

## C22: the directory a shell segment runs in

Source: `packages/ezzs-way-rules/src/rules/verification.ts` (`directoryOf`, `isCd` and the `cd` walk in `pushDirectories`; last changed in 75459f2). Copy: `packages/ezzs-way-rules/src/rules/memory.ts` (`directoryOf`, `isCd` and the `cd` walk in `overwritesMemoryIndex`), made 2026-12-18 for #9295 so the memory-compaction-is-the-users rule finds a MEMORY.md that a Bash command names after a `cd`.

The same parts: the walk starts at the hook input's `cwd`; each `cd <dir>` segment, except `cd -`, moves it; `directoryOf` reads no word or `~` as the home folder, expands `~/`, keeps an absolute path and resolves a relative one against the current directory (none when there is no current directory). `directoryOf` and `isCd` are byte-identical. The different parts: the source records the directory of each `git push` (a `git -C` wins); the copy tests each segment for a write to the memory index. Interim rule: mirror every fix in both copies and name both files in the commit; extract when a third rule needs it (#9306).

## C23: one host and a request budget for an OpenRouter embedding model

Source: `packages/google-tasks-cache/src/search/openrouter-embedding-model.ts`. Copy: agent-backlog `apps/eval/search/src/indexing/embedding-model.ts`, made 2026-12-24 in agent-backlog b178312 (#8281). agent-backlog's `docs/copied-code.md` holds the same entry as C22.

The same parts: both wrap `textEmbeddingModel` of `@openrouter/ai-sdk-provider` with `wrapEmbeddingModel`, and both hold two facts about OpenRouter. Hosts give different vectors for one text, so one pinned host makes them all, with no fallback. OpenRouter refuses a request whose texts together pass the model's context, so each request stays under it.

The different parts:

- The model and the host: `qwen/qwen3-embedding-8b` at `deepinfra` here, `perplexity/pplx-embed-v1-0.6b` at `perplexity` in the copy.
- The pin: `only` with `zdr: true` in both; the model id also names the host here.
- The budget: the AI SDK's byte limit per call, 32,000, here; at most 16 texts a request in the copy (`overrideMaxEmbeddingsPerCall`), because each text is cut or a window.
- The dimensions: the source sends `dimensions`; the copy sends none.
- The key: `OPENROUTER_API_KEY` or the OS keyring here, `OPENROUTER_API_KEY` alone in the copy.

agent-backlog's CLI is the third place since 67b8545 (#9458): `embeddingModel` in its `packages/search/src/embedding-model.ts` holds both facts, for the model and host of the eval. Like the source, it is composed from settings of the AI SDK and the OpenRouter provider: `only` with `zdr: true`, the host in the model id, and the AI SDK's byte limit per call, 32,000. No shared code is extracted, because the eval is to import that model in place of its copy (#9458), which leaves two places.

Interim rule: mirror every change of the two facts in the three files and name them in the commit (#10147).

## C24: `git` as a promise of what it writes to stdout

Source: `apps/coding/hooks/subagents/src/git.ts` (`git`, 67701ff). Copy: `packages/ezzs-way-rules/src/rules/verification.ts` (`git`, 37d9ce7), both made 2026-12-24 (#10007), because the personal plugin's bundle does not reach into the coding plugin's hooks.

The same parts: `execFile('git', args)` with no shell, resolved with stdout and rejected with execFile's own error, whose `code` is git's exit code or the errno of a git that did not start. The different parts: the source takes a `cwd`, and the copy's one caller names its folder with `git -C`; the source uses `new Promise`, the copy `Promise.withResolvers`. `apps/coding/skills/update-docs/scripts/src/git.ts` is no copy: its class has its own error type, environment and buffer limit. Interim rule: mirror every fix in both copies and name both files in the commit; both end when `@zukhruf/git` (zukhruf backlog #8574) replaces the private git wrappers.

## C25: a fake `msb`, login and claude-pool for a test of the VM evals

Source: `apps/coding/hooks/subagents/eval/harness.test.ts` (`fakeHome` and the optimize test's setup, 5cb87a5). Copy: `tools/skill-evals/optimize/run.test.ts` (`temporaryHome` and `evaluate`), made 2026-12-25 for #10007, because one project's test does not import another's.

The same parts: a temporary home whose `.claude/settings.json` names a listening local port as `ANTHROPIC_BASE_URL`; a `.claude/.credentials.json` with a fake login that does not expire; an `openai.env` with a fake key; a Node script named `msb`, first on the `PATH`, that reads its stdin to the end and then prints a claude result; the skip on macOS, where the login is in the Keychain. The different parts: the source's fake can also be named `claude`, and it prints one text and exits with 0; the copy's prints one output for the agent and one for the grader (the VM with `2G` of memory), each with its own stderr and exit code. Interim rule: mirror every fix in both copies and name both files in the commit; extract when a third test needs a fake VM (#10373).

## C26: the refusal of a wrapper whose words hide the command it runs

Source: `packages/shell-traps/src/shell-traps.ts` (`unwalked()`, the reason `unknown-option`). Copy: `apps/coding/hooks/shell-guard/block-git-mutation.ts` (`REASONS['unwalked-unknown-option']`, and its short label in `UNWALKED_WHY`), both in these words since 67a0124 (#10159).

The same parts, word for word: the second cause, "or a value that is not quoted or may be an option", also in the label, and the cures, "drop the option; quote the value (env A="$x" ls), with -- before it where the wrapper still reads options (timeout -- "$T" ls); or write the command out" (the copy starts a sentence with them). Both name an unknown wrapper option as the first cause. The different parts: the first words, as the source is the reason of a trap ("the shell guard cannot tell which command this runs") and the copy that of the git guard, about a shell command that a node or python script runs ("the guard cannot tell which command it runs: it may be git"). They stay two texts because the git guard is the hook's entry and must be able to refuse when the checks do not load; they become one text when `@zukhruf/shell` tells the two causes apart (zukhruf #10997). Interim rule: mirror every change of these words in both files and name both files in the commit.

## C27: UMBRELA's zero-shot Bing prompt

Source: `packages/umbrela/src/umbrela/qrel_zeroshot_bing.yaml` (its `prefix_user` block) and `umbrelaPrompt` in `packages/umbrela/src/umbrela.ts`; until #10007 both were in `apps/personal/skills/memory-curator/eval/`. Copy: capricious (`~/Desktop/experiments/capricious`) `packages/assessor/src/umbrela/umbrela-judge.ts` (`template`) and `packages/assessor/src/judging/rubric-judge.ts` (`RubricJudge.#render`). The copy's own ledger is capricious `packages/assessor/docs/copied-from-memory-curator.md`.

The same parts: the lines of the prompt, byte for byte castorini/umbrela's at e2c4e412, three of them with a space at the end; the scale of 0 to 3; and the fill of `{query}` and `{passage}` in one pass, so a placeholder or a `$` inside an inserted text stays as it is. The different parts: the source reads the vendored YAML, and the copy holds the lines in its code; the copy leaves out the last line ("Do not provide any code in result. …"), because its model answers in a structured output; so the copy has no `umbrelaGrade`, and an answer that does not fit the structure is a failed pair. Interim rule: mirror every fix of the same parts in both copies and name both files in the commit; capricious backlog #7691 holds the trigger, a third consumer.

## C28: a stand-in for `node` that prints a report as the probe of models

Source: `apps/personal/cli/models/src/cli.test.ts` (`modelsOfReport`, 3985c90). Copy: `apps/personal/cli/models/src/bundle.test.ts` (inline in the test "the bundle prints the table of this machine from the plugin with no node_modules"), made 2026-12-26 in fd0e8d2 for #9626.

The same parts: an executable script named `node`, in a `bin` folder first on the `PATH`, that starts with `#!` and the real Node's path and only writes the report's JSON to stdout, so the caller's probe scans nothing; and the run of the caller with no arguments, an empty temporary `HOME` and no `FORCE_COLOR`. The different parts: the source runs `cli.ts`, and the copy runs the built `cli.mjs` from a copy of `dist` in a temporary folder with no `node_modules`; the source takes the report as an argument, and the copy holds one report. Interim rule: mirror every fix in both copies and name both files in the commit; when a third place needs the stand-in, move it into one test module.
