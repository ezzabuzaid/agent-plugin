# Evals of the optimize skill

These evals measure what the skill adds. Each case runs in a fresh microVM, once for each arm, and a grader marks each assertion of the case as PASS or FAIL with a quote as evidence. The method follows agentskills.io "Evaluating skill output quality". They live in `tools/skill-evals/optimize/`, outside every plugin, so they never ship with the skill: the coding plugin and `npx skills` copy the whole skill folder.

## What a run is

- **A clean room.** A microVM (microsandbox) from the image `claude-clean:2.1.333-git`: Node 26 and Claude Code 2.1.333, with an empty home. No memory, user settings, skills or hooks reach the agent. `sandboxed()` of `apps/coding/hooks/subagents/eval/harness.ts` starts the VM.
- **The repo, read-only.** The case's `repo` is a fixture folder or a checkout, mounted at `/work/<repo name>`. The agent starts there. The case's data files (`mounts`) are mounted at their guest paths under `/data`.
- **Network to two places only:** a gateway that the run opens on the host, which passes on to the claude-pool of the user settings, on this computer or another, and `api.openai.com`. Claude goes through claude-pool as the host's own sessions do, signed in as the host's Claude Code login, and the pool picks the account and moves a session off an account that hits a limit; no run names an account. OpenAI calls use the key in `--openai-env` (default datahub's `apps/backend/.env`), which msb `--secret` swaps into requests to `api.openai.com` only, the guest seeing a placeholder.
- **The same pins in every arm:** `--model claude-opus-5-5 --effort high --permission-mode plan`. The agent plans and answers; it changes nothing. Its plan file is kept in `outputs/plans/`. The flags `--model`, `--effort` and `--permission-mode` change the pins, for example a cheap model for a mechanics proof. Compare only runs with the same pins.
- **The grader:** Claude Sonnet 5 (`--grader-model`, `--grader-effort`) in its own clean VM, with the answer, the plan and the assertions. It is not told the arm, but a skill arm's answer can name the skill's terms.

## Arms

An arm is the skill folder that the guest gets, mounted read-only at `/root/.claude/skills/<name>`, with the prompt sent as `/<name> <prompt>`. The name comes from the folder's `SKILL.md`.

| `--arm`             | the guest gets                                                                                                                                        |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `optimize`          | this repo's live `apps/coding/skills/optimize`                                                                                                        |
| `baseline:<folder>` | a snapshot folder, such as `~/.claude/skill-workspaces/optimize/baselines/tuning-search` (skill name `tuning-search`) or `baselines/optimize-0bb52c9` |
| `none`              | no skill: the prompt as is                                                                                                                            |

## Fixtures stay outside git

agent-plugin is a public repo. A fixture holds client code, real queries, judgments and runs, so it lives in `~/.claude/skill-workspaces/optimize/fixtures/` (`--fixtures` sets another folder). `da-search` is a search eval of datahub as it stood before its E4 step: 35 queries, 1,315 judgments, the runs of 7 chunk sizes and the search code, with no method (no eval README, scripts, dev/test split or pool file). Its `data/` links point to `/data`, where the case mounts the data files. `freeze-staff.mjs` in the same folder writes the staff data file from datahub's database. Never copy a fixture or its data into this folder.

## Before the first run

1. Install msb (microsandbox) and Docker. Build and load the image: `tools/skill-evals/optimize/build-image.sh`.
2. Check that claude-pool runs and has an open account, from the repo root: `node tools/claude-pool/cli.ts status`.
3. The datahub checkout is at `~/Desktop/mo/datahub` with `apps/backend/.env` and the data files that the cases mount.
4. Freeze the staff data: `node ~/.claude/skill-workspaces/optimize/fixtures/freeze-staff.mjs`.

## Run

```sh
node tools/skill-evals/optimize/run.ts --iteration <n> --arm optimize --arm none --repeats 3 --parallel 3 <case-id>...
node tools/skill-evals/optimize/report.ts --iteration <n>
node tools/skill-evals/optimize/grade.ts --iteration <n> --arm optimize --run 2 <case-id>...
```

Run from the repo root. Output goes to `~/.claude/skill-workspaces/optimize/iteration-<n>/run-<r>/eval-<case name>/<arm>/`, never into the repo. `run.ts` skips a job whose `grading.json` exists, so a stopped iteration resumes, and prints the report at the end. `report.ts` writes `benchmark.json` and lists each failure of a skill arm. `grade.ts` grades the same runs again and keeps the earlier grade as `grading.v<n>.json`. A run whose claude result is an error (a 429, say) is recorded with its reason in `run.json`'s `failure` and not graded; a failed run or grader prints one line naming the case, the arm and the error, the other jobs go on, and the exit code is 1. A failed job has no `grading.json`, so the next start runs it again. `--help` prints each script's options. Each VM takes 3 GB. A run cost about $0.60 with the skill and $0.45 without (Opus 5.5, 2026-12-01), plus about $0.05 to grade.

## The cases

| ids  | repo                | what they test                                                                                            |
| ---- | ------------------- | --------------------------------------------------------------------------------------------------------- |
| 1–4  | fixture `da-search` | The four prompts tuning-search was written from: staff hybrid, reranker, the edge at 256, 256 against 512 |
| 5–8  | datahub             | The same four in the real repo, where its eval README already teaches the method                          |
| 9–14 | fixture `da-search` | Held out: top-k, embedding model, overlap grid, RRF k, a 2-D grid, a new outside service (Voyage)         |
| 15–17 | `fixtures/notes` (in git) | Timing, held out, so the merge does not weaken optimize's first purpose: a slow CLI whose heavy-looking module is not the cost, SQLite import pragmas (a settings answer with an oracle), a cache that looks 8× faster and returns stale results |

`fixtures/notes` is an invented tool with no client data, so it stays in git beside the cases. Cases 1–14 gate the merge against the tuning-search snapshot; cases 15–17 against the optimize snapshot from before the merge (`~/.claude/skill-workspaces/optimize/baselines/`).

## Rules for changing the skill

- **Change the skill only from a failure you read.** Read the evidence of every skill-arm failure (`report.ts` lists them). About half of the failures so far were a wrong assertion or a strict grader, not the agent. Fix the assertion, then grade the same runs again with `grade.ts`.
- **Write a rule, not a case.** A fix states the principle and its reason, so it carries over to decisions it does not name (the 2-D grid passed 18/18 with no grid text).
- **Test a change on held-out prompts.** Prompts used to write or fix the skill become a dev set. Add new held-out cases before you claim that a change works.
- **Never edit the skill while runs are going.** The `optimize` arm mounts the live folder.
- **Run each arm 3 times.** One run per arm hides the spread (an ask before sending data passed 1 of 3 without the skill).

## Results of tuning-search so far

These are the merge gate: optimize, with tuning-search merged in, must match the tuning-search arm on these cases.

| iteration | cases                    | with tuning-search          | without |
| --------- | ------------------------ | --------------------------- | ------- |
| 3         | 1–4, 1 run               | 21/22 after evidence checks | 12/22   |
| 4         | 5–12, 3 runs (re-graded) | 97.5%                       | 34.4%   |
| 5         | 13–14, 3 runs            | 33/33                       | 10/33   |

The outputs of these iterations are in `~/.claude/skill-workspaces/optimize/history/tuning-search/`. The tracking item is agent-plugin backlog #8963.
