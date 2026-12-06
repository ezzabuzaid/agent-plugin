# Code copied from run.ts, now shared in harness.ts

`review.ts` is a blind A/B eval of two coding:reviewer texts. `run.ts` is the same kind of eval for coding:researcher. The second eval needed the runner, the isolation flags and the blind judge loop that `run.ts` already had, so `review.ts` held its own copy (strike 2, backlog #7226). The implementer eval is the third place (`study research/implementer-eval/README.md`), so the shared knowledge moved to `harness.ts` (strike 3), with its boundary taken from the working copies.

## Moved to harness.ts

- The account pool env (`ANTHROPIC_BASE_URL` from `~/.claude/settings.json`, which `--setting-sources project` drops).
- `isolation(allowed)`: `--setting-sources project`, the block-git-mutation hook, `--strict-mcp-config`, `dontAsk` with Read, Grep, Glob and Bash plus `allowed`, the git write deny list.
- `claude(args, cwd, input, minutes)`: `claude -p … --output-format json --` with the prompt on stdin.
- `sandboxed()` and its `poolToken()`: the microVM run (see below), with the allowed hosts, the mounts, the claude args and the account as parameters.
- `refusalsOf(sessionId, refusal, projects?)`: the transcript walk, with each agent's refusal pattern as a parameter.
- `exists()`, `readJsonl()`, `resumable()` (the worker queue that skips a job whose file exists) and `judgeBlind()` (the random X/Y order, the verdict schema around each eval's report schema, and the `judged/<n>.json` record).

## What stays in each eval

| In run.ts                                                                   | In review.ts                                                                                    | Why                                                                           |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Arms are `agents` (checks off) or `plugin` (checks on)                      | Arms are plugin folders only, local or sandboxed                                                | Both reviewers must run under the coding hooks, as agent type coding:reviewer |
| `briefs.jsonl` of free-text research briefs                                 | `key.jsonl` of fixtures with known bugs                                                         | A review has a ground truth, a research brief has none                        |
| `isolation` also allows WebFetch and WebSearch; grep.app MCP                | No web tools                                                                                    | A review reads the fixture repo only                                          |
| `REFUSAL` matches the researcher's texts                                    | Matches the reviewer's texts                                                                    | Each agent's hook says its own refusals                                       |
| `reportOf` falls back to the last transcript reply with a Verdict           | The report file, else the final reply                                                           | Both arms write the report file in plugin mode                                |
| Judge scores false claims, citations, misses, actionability, source quality | Judge scores each known bug found or missed, and labels each other finding real, false or noise | The question is recall and precision against the key                          |
| Timeout 90 min                                                              | 60 min                                                                                          | A review of one commit is shorter than a research run                         |
| The table                                                                   | The table                                                                                       | Each table sums its own judge schema                                          |

## The microVM run

`sandboxed()` in `harness.ts` came from the clean-room run of `~/.claude/skills/tuning-search/evals/run-case.sh` (backlog #7251): `msb run claude-clean:2.1.333-git` with an empty home, read-only mounts, network denied except `api.anthropic.com` and the caller's hosts, `--tls-intercept` and `--secret CLAUDE_CODE_OAUTH_TOKEN@api.anthropic.com` with a claude-pool account's OAuth token. Both copies read that token the same way: the account entry found by alias in the `rotation` and `excluded` lists of `~/.config/claude-pool/accounts.json`, then `tokenStore().read(entry)` of `tools/claude-pool/platform.ts`, which picks the Keychain on macOS and TPM-sealed systemd credentials (`~/.config/credstore.encrypted/<service>.<account>`) on Linux (backlog #7398/#7399). run-case.sh imports platform.ts in its `pool_token` line (`node --input-type=module -e …`); harness.ts imports it at run time in `poolToken()`. Mirror a change to this read in both. run-case.sh keeps its bash copy, because it is not in a git repo.

| In run-case.sh                                                       | In harness.ts                                           | Why                                                                                          |
| -------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| bash, `--model claude-opus-5-5 --effort high --permission-mode plan` | TypeScript; the claude args are the caller's            | The reviewer writes its report and the plugin's hooks must run; each eval picks its flags    |
| Mounts at `/work/<repo>`                                             | Mounts at each host path                                | The report's `Repo:` line and citations must resolve on the host for the judge and the hooks |
| Also `api.openai.com` and datahub's key                              | `api.anthropic.com` plus the caller's hosts, one secret | The implementer eval also needs registry.npmjs.org; no eval calls another keyed API          |
| `/root/.claude/plans` mounted out                                    | `/root/.claude/projects` mounted out                    | The hook refusals are read from the subagent transcripts                                     |
