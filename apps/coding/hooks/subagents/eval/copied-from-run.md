# Code copied from run.ts, now shared in harness.ts

`review.ts` is a blind A/B eval of two coding:reviewer texts. `run.ts` is the same kind of eval for coding:researcher. The second eval needed the runner, the isolation flags and the blind judge loop that `run.ts` already had, so `review.ts` held its own copy (strike 2, backlog #7226). The implementer eval is the third place (`study research/implementer-eval/README.md`), so the shared knowledge moved to `harness.ts` (strike 3), with its boundary taken from the working copies.

## Moved to harness.ts

- The account pool env (`ANTHROPIC_BASE_URL` from `~/.claude/settings.json`, which `--setting-sources project` drops).
- `isolation(allowed)`: `--setting-sources project`, the block-git-mutation hook, `--strict-mcp-config`, `dontAsk` with Read, Grep, Glob and Bash plus `allowed`, the git write deny list.
- `claude(args, cwd, input, minutes)`: `claude -p … --output-format json --` with the prompt on stdin.
- `sandboxed()` and its `pooled()`: the microVM run (see below), with the allowed hosts, the mounts and the claude args as parameters.
- `refusalsOf(sessionId, refusal, projects?)`: the transcript walk, with each agent's refusal pattern as a parameter.
- `commandLine(usage)`: the step and the config path, or the usage and exit 2.
- `readJson()` and `readJsonl()`, which parse a file with a zod schema, and the schemas `runResult`, `transcriptEntry` and `judged(report)`.
- `exists()`, `resumable()` (the worker queue that skips a job whose file exists) and `judgeBlind()` (the random X/Y order, the verdict schema around each eval's report schema, and the `judged/<n>.json` record).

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

## Copied in both, on the record

`reportOf` of `run.ts` and of `review.ts` end with the same throw for a claude result of an error subtype that left no report: `run <n>-<arm> has no report: <subtype> <errors>`. What each one tries before it differs (the row of `reportOf` above), so the two functions are not one; `implement.ts` reads `diff.patch` and has no such throw. Mirror every fix of the message or its fields in both files and name both in the commit. A third eval that needs it moves it to `harness.ts` (#10285).

## The microVM run

`sandboxed()` in `harness.ts` came from the clean-room run of `~/.claude/skills/tuning-search/evals/run-case.sh` (backlog #7251): `msb run claude-clean:2.1.333-git` with an empty home, read-only mounts, and network denied except Anthropic and the caller's hosts. Both copies signed in with one claude-pool account's OAuth token, found by alias in `~/.config/claude-pool/accounts.json` and swapped in by msb `--secret` for `api.anthropic.com` (backlog #7544).

Since 2026-12-17 (#8963) a VM goes through claude-pool, as the host's sessions do, and names no account (Ezz: "just use the pool ... not care what sub behind it"): a proof run had hit a 429 weekly limit on its pinned account while another pool account was open. Since 2026-12-24 (#9992) `poolGateway()` opens a TCP gateway on a free port of the host for each run and passes its connections on to the pool of the user settings (`ANTHROPIC_BASE_URL`; the port of `tools/claude-pool/config.ts` when they name none), which may run on another computer. `pooled()` reads the host's own Claude Code login with `tokenStore().read({ source: 'native' })` of `tools/claude-pool/token-store.ts`, imported at run time. The guest gets `ANTHROPIC_BASE_URL=http://host.microsandbox.internal:<port of the gateway>` and that login's access token through `-e CLAUDE_CODE_OAUTH_TOKEN` (msb copies the host's value, so no argv holds it); the network allows that port on `172.16.0.0/12` and DNS, plus `--tls-intercept` only for the caller's outside hosts and `secrets`. The pool knows the bearer as a member and moves the guest's session (`x-claude-code-session-id`) to another account when its account hits a limit. The token goes in plain because the pool speaks plain HTTP, where msb swaps no secret.

Since #8963 (2026-12-17) tuning-search's evals live in `tools/skill-evals/optimize/` and run through `sandboxed()`; the bash copy is gone, so harness.ts holds the only copy of the microVM run. What the bash copy needed and the other evals did not became options of `sandboxed()`: `mounts` (a folder at a guest path of its own: the skill at `/root/.claude/skills/<name>`, a case's data at `/data`, the plan folder out), `workdir` (the read-only repo as the start folder), and `secrets` (a keyed API past Anthropic's: `api.openai.com` and datahub's key).
