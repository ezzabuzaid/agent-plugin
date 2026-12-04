# Code copied from run.ts

`review.ts` is a blind A/B eval of two coding:reviewer texts. `run.ts` is the same kind of eval for coding:researcher. The second eval needed the runner, the isolation flags and the blind judge loop that `run.ts` already had, so `review.ts` holds its own copy of that code and does not share it yet.

The reason is the Rule of Three. It counts places, not files. Code that a second place needs is copied, and it is extracted only when a third place needs it (backlog #7226). The shared module then takes its boundary from three working copies, not from a guess. Until then, a fix in one copy is made in the other copy too, and the commit names both files.

## Copied without a change

- The account pool env (`ANTHROPIC_BASE_URL` from `~/.claude/settings.json`, which `--setting-sources project` drops).
- `isolation()`: `--setting-sources project`, the block-git-mutation hook, `--strict-mcp-config`, `dontAsk`, the git write deny list.
- `claude()`: `claude -p … --output-format json --` with the prompt on stdin.
- `exists()`, `records()`, the `refusalsOf()` transcript walk, the resumable worker queues, the random X/Y order of the judge.

## Copied with a change

| In run.ts                                                                   | In review.ts                                                                                    | Why                                                                           |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Arms are `agents` (checks off) or `plugin` (checks on)                      | Arms are plugin folders only                                                                    | Both reviewers must run under the coding hooks, as agent type coding:reviewer |
| `briefs.jsonl` of free-text research briefs                                 | `key.jsonl` of fixtures with known bugs                                                         | A review has a ground truth, a research brief has none                        |
| `isolation` allows WebFetch and WebSearch; grep.app MCP                     | No web tools                                                                                    | A review reads the fixture repo only                                          |
| `REFUSAL` matches the researcher's texts                                    | Matches the reviewer's texts                                                                    | Each agent's hook says its own refusals                                       |
| `reportOf` falls back to the last transcript reply with a Verdict           | The report file, else the final reply                                                           | Both arms write the report file in plugin mode                                |
| Judge scores false claims, citations, misses, actionability, source quality | Judge scores each known bug found or missed, and labels each other finding real, false or noise | The question is recall and precision against the key                          |
| Timeout 90 min                                                              | 60 min                                                                                          | A review of one commit is shorter than a research run                         |

## The microVM run, copied from tuning-search's eval

`sandboxed()` and `poolToken()` in `review.ts` copy the clean-room run of `~/.claude/skills/tuning-search/evals/run-case.sh` (strike 2, backlog #7251): `msb run claude-clean:2.1.333-git` with an empty home, read-only mounts, network denied except `api.anthropic.com`, `--tls-intercept` and `--secret CLAUDE_CODE_OAUTH_TOKEN@api.anthropic.com` with the claude-pool account `pclaude`'s Keychain token. A fix to one copy is made in the other, and the commit names both files.

| In run-case.sh                                                       | In review.ts                                                                                                                 | Why                                                                                          |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| bash, `--model claude-opus-5-5 --effort high --permission-mode plan` | TypeScript, `--model sonnet` main thread that calls `coding:reviewer` (Opus), `--permission-mode dontAsk` with an allow-list | The reviewer writes its report, and the plugin's hooks must run                              |
| Mounts at `/work/<repo>`                                             | Mounts at each host path                                                                                                     | The report's `Repo:` line and citations must resolve on the host for the judge and the hooks |
| Also `api.openai.com` and datahub's key                              | Anthropic only                                                                                                               | A review calls no other API                                                                  |
| `/root/.claude/plans` mounted out                                    | `/root/.claude/projects` mounted out                                                                                         | The hook refusals are read from the subagent transcripts                                     |
