# Agent Backlog

A repository-local SQLite backlog that coding agents maintain through a global
CLI. Each repository owns its backlog database while the CLI derives repository
identity from Git.

## Storage

One global database for every repository: `~/.agent-backlog/backlog.sqlite`
(plus its WAL files while open), and its search index beside it:
`~/.agent-backlog/search.sqlite`. No per-repo files. The one setting is the
OpenRouter API key of `--similar`: `OPENROUTER_API_KEY`, or the macOS Keychain
item of service `openrouter` and account `agent-backlog`.

The first command run inside a repository registers it by its canonical Git
common directory, and the repository name derives from that directory too, so
commands run from worktrees identify (and name) the same logical repository as
the main checkout.

## Install the global command

From the root of agent-plugin, after `npm install`:

```sh
cd tools/agent-backlog
npm link
```

The code lived in text2sql's `tools/playground/agent-backlog` until 2026-12-01;
its history is there, up to text2sql commit `eaad5da60`.

Then use it from any directory:

```sh
agent-backlog add "Prevent generated client edits" \
  --kind risk \
  --work-type internal \
  --description "Agents repeatedly edit generated API files." \
  --source codex

agent-backlog doctor
agent-backlog list --status open
agent-backlog list --all-repos
agent-backlog list --repo text2sql --kind defect
agent-backlog list --work-type unplanned
agent-backlog list --all-repos --search "generated edits"
agent-backlog list --all-repos --similar "agents edit generated files" --limit 5
agent-backlog repos
agent-backlog stats
agent-backlog explore
agent-backlog list --kind defect --json
agent-backlog done 1
```

With `--json`, a failed command writes its error as one plain line to stderr, nothing to stdout,
and exits 1.

Every item is classified on two axes:

- `--kind` — what the item **is** (Unicorn Project investment categories):
  `feature` (new capability) · `defect` (incorrect behavior) · `risk`
  (security/reliability/recurring-failure exposure) · `debt` (friction that
  slows future work).
- `--work-type` — how the work **entered the system** (Phoenix Project four
  types): `business` (direct customer/business value) · `internal` (own
  capability/tooling) · `change` (scheduled modification) · `unplanned`
  (interrupt or incident).

`stats` reports the open distribution on both axes plus the completed-last-30-days
unplanned share — the ratio the work-type axis exists to measure.

`add` and `list` default to the current Git repository. `--repo <name|id>`
selects another registered repository instead. `repos`, `explore`,
`list --all-repos`, and `add` or `list` with `--repo` work from any directory.
Run `agent-backlog --help` for the complete command reference. Fully specified
commands never prompt; missing interactive values and the cross-repository
explorer use Clack prompts.

`doctor` checks the configured storage path, Node and SQLite versions, schema
version, database integrity, foreign key consistency, and current Git repository
registration. It is read-only and exits unsuccessfully when a required check
fails. Outside a Git repository, the registration check is reported as skipped.

## Readiness

This section describes the design of #4203.
`CONTEXT.md` defines the terms, and
`docs/adr/0001-an-item-is-ready-when-its-conditions-are-met.md` records the
decision.

Some items cannot start until a fact is true. Give that fact to the tool as a
condition. An open item is ready when all its conditions are met.

Add conditions when you add an item, or later with `wait`:

```sh
agent-backlog add "Move bench.ts to images.prune" --kind debt --work-type internal \
  --published '@zukhruf/docker@>=0.8.11'
agent-backlog wait 4190 --clean 'deepagents:apps/docs/**'
agent-backlog wait 4135 --after 4195
agent-backlog wait 4135 --until "a third consumer reads the same data"
```

Ask the user a question, and record the answer in the user's own words:

```sh
agent-backlog ask 3692 "Make ContextEngine take a clock now?"
agent-backlog decide 3692 "Backlog, not now"
```

Find work that can start, and the questions that wait for the user:

```sh
agent-backlog ready --all-repos
agent-backlog decisions --all-repos
```

When an until event happens, mark the condition met with a note:

```sh
agent-backlog met <condition-id> --note "packages/x is the third copy"
```

The tool checks blocked-by conditions in the database, published conditions
with `npm view`, and clean conditions with `git status`. If a check cannot
answer, the condition is unknown, and the item is not ready.

`ready` tells you that the work can start. It does not tell you that the work
is still necessary. Check the premise of the item before you start.

## Sessions

Each write of an item records one event when the CLI runs with
`CLAUDE_CODE_SESSION_ID` set, as Claude Code sets it for every Bash call of a
session and its subagents: `add`, `update`, `wait`, `met`, `ask`, `decide`,
`done`, `reopen` and `remove`, with the command name as the action. Without the
variable, a write records no event. The event and its write commit in one
transaction.

List the items that a session wrote, in any status:

```sh
agent-backlog list --session "$CLAUDE_CODE_SESSION_ID" --all-repos --json
```

Each item of the JSON carries `sessionEvents`, the writes of that session to
it, oldest first: `[{ "action": "add", "atMs": 1795000000000 }, …]`. Without
`--all-repos` or `--repo`, the list keeps to the current repository, as `list`
does. `--session` takes no `--search` or `--similar`. A removed item is not
listed, but its events stay in `item_events`.

## Run the playground

Opening `agent-backlog.playground` serves the UI over the global database.

To start it manually:

```sh
nx run agent-backlog:serve
```

The interface defaults to all repositories and refreshes from SQLite every five
seconds. All mutations remain in the CLI so there is one CMS surface for agents.

## SQLite contract

The schema uses `STRICT` tables, database-generated millisecond timestamps, a
stored status generated from `completed_at_ms`, repository summary and joined
backlog views, focused update and version triggers, and the `item_events`
table of the session writes. Search reads
`~/.agent-backlog/search.sqlite`, which an elt pipeline keeps from the changes of
the backlog before each search: one passage per item, its keywords (FTS5) and
its vector (Qwen3-Embedding-8B on OpenRouter, served by DeepInfra alone,
1024 dimensions). Delete the file
and the next search makes it again. The implementation
uses the SQLite engine bundled with the active Node runtime through `node:sqlite`.

A file at schema 4, 5 or 6 upgrades step by step to the current schema when it
opens; any other version fails with an explicit error. The v2 → v3 one-off migration (single-axis
`bug`/`improvement`/`guardrail` to the two-axis model, with
`work_type = 'internal'` backfill) and the per-repo → global consolidation were
both executed on 2026-07-17; the migration code was removed afterwards. The
v3 → v4 one-off migration, which added the readiness tables, ran on 2026-11-10,
and its code was removed afterwards.
