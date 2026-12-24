# personal

Ezz's own setup: the hooks and skills that hold his rules, his machines and his schedule. The
shareable coding tools are in the [`coding`](../coding/README.md) plugin.

## ezzs-way-of-coding hook

[`hooks/hooks.json`](./hooks/hooks.json) runs
[`hooks/ezzs-way-of-coding/`](./hooks/ezzs-way-of-coding/README.md), Ezz's coding reminders and
guards, from its committed bundle, which reads no `node_modules`, as
`node "${CLAUDE_PLUGIN_ROOT}/hooks/ezzs-way-of-coding/bundle/hook.mjs" "$CLAUDE_CODE_ENTRYPOINT"` at
Setup, SessionStart, UserPromptSubmit, UserPromptExpansion, PreToolUse, PostToolUse,
PostToolUseFailure, PostToolBatch, Stop, SubagentStart and SubagentStop.

It is the Nx project `ezzs-way-of-coding`: edit the source, run
`npx nx run ezzs-way-of-coding:build` and commit the bundle with it. A project whose build file
calls `bundleCommand` is checked for a stale bundle by its `bundle:check` target, which the pre-push
runs; one that does not yet is checked by a test of its own.

## native-deps hook

The skills run from committed bundles, but a bundle cannot carry a package that loads native files
from its own folder. [`hooks/native-deps/install.ts`](./hooks/native-deps/install.ts) installs
those packages, pinned by `hooks/native-deps/native/package-lock.json`, into
`${CLAUDE_PLUGIN_DATA}/native/<lockfile hash>`: at SessionStart, as
`node "${CLAUDE_PLUGIN_ROOT}/hooks/native-deps/install.ts" start "${CLAUDE_PLUGIN_DATA}"`, it starts
the install in a detached process and returns at once; a skill runs it as `install.ts ensure`,
which waits for that install, or installs the set when none ran, and prints the set's folder. The
data folder outlives plugin versions, so a set installs once per lockfile, and an install removes
the sets unused for a week. `memory-curator` loads onnxruntime-node, sharp and
`@zukhruf/sqlite-open` from it, and `google-tasks` loads `@zukhruf/keyring` (with its
`@napi-rs/keyring`) and `@zukhruf/sqlite-open`. It imports only Node built-ins and runs as source.

## bin/ commands

Claude Code puts an enabled plugin's `bin/` on the Bash tool's PATH, so these run as bare commands.
Each imports a committed bundle; `memory` and `google-tasks` first set `CLAUDE_PLUGIN_DATA` from
their own path in the plugin cache, so their bundles find the native set:

- `memory`: the [`memory-curator`](./skills/memory-curator/SKILL.md) CLI.
- `models`: [`cli/models`](./cli/models/), the model files on Ezz's hosts.
- `explore-agents-md`: [`cli/explore-agents-md`](./cli/explore-agents-md/), the AGENTS.md and
  CLAUDE.md files under a root.
- `google-tasks`: [`cli/google-tasks`](./cli/google-tasks/), Google Tasks in a local SQLite cache.

Each CLI under `cli/` is an Nx project: edit the source, run `npx nx run <project>:build` and commit
`dist/` with it. A project whose build file calls `bundleCommand` is checked for a stale bundle by its
`bundle:check` target, which the pre-push runs; one that does not yet is checked by a test of its own.

## git hooks

[`git-hooks/`](./git-hooks/) holds the user-level git hooks
[`push-guard`](./git-hooks/push-guard/README.md) (a `pre-push` hook that keeps the work address
off personal remotes and makes an agent push whole branches) and
[`session-ledger`](./git-hooks/session-ledger/README.md) (records each commit and push of a
session in `<config>/ledger/<session id>.jsonl`, where `<config>` is `$CLAUDE_CONFIG_DIR`, else `~/.claude`). At SessionStart,
[`git-hooks/installer/install.ts`](./git-hooks/installer/README.md) copies them into
`${CLAUDE_PLUGIN_DATA}/git-hooks/<content hash>` and points the global git config's `hook.*`
entries at that copy, so git never runs a file from a plugin cache version that Claude Code may
delete. Each is an Nx project: `push-guard`, `session-ledger` and `git-hooks-installer`.

## status-line mod

[`mods/hooks/register.ts`](./mods/hooks/register.ts) draws the status line under the prompt,
`[Opus 5.5] 42% context · week 65% · 5h 12%`: the model's display name, the context use and each
rate-limit window, floored, the line that Open Island's `open-island-statusline` script printed.
It rewrites the `text` of the `StatusLine` render site from `$.session.usage()` and
`$.session.model()`, so it needs no `statusLine` command in the settings and spawns no process.
The engine gives a model's display name only with a context breakdown
(`$.session.usage({ breakdown: 'summary' })`), so the mod asks for one when the model's id changes.

At each `session.measure` (after each main-thread turn, and when a rate-limit window moves a
whole point) it redraws the line and writes two files: the context use as
`{"usedPercentage": 42}` to `~/.claude/context-meter/<session id>.json`, which
[`apps/coding/mods/e2e.py`](../coding/mods/e2e.py) reads to prove a rollover, and the rate-limit
windows in the shape of the status line input's `rate_limits` to `/tmp/open-island-rl.json`, which
Open Island's notch panel reads. A settings command refreshed the line after each response; the
mod refreshes it at the end of each turn, when a turn starts or ends, and when the terminal's width
changes.

`apps/personal/mods` is the Nx project `personal-mods`, set up as `coding-mods` is (see the
[coding README](../coding/README.md#resume-mod)): `npx nx run personal-mods:test` runs
`claude plugin test apps/personal/mods`, and `npx nx run personal-mods:generate` loads the
plugin, with no model call, and writes the declarations to `apps/personal/.claude-plugin/types/` and
`apps/personal/tsconfig.json` (both gitignored); `lint` and `typecheck` depend on it.

## automations skill

[`skills/automations`](./skills/automations/SKILL.md) makes, changes, pauses, runs and lists
Claude Code prompts that run headless on a schedule on a Mac, through launchd and `claude -p`
on the usage of the Claude plan, with no open session. An automation is a folder under
`~/.claude/automations/` with an RFC 5545 schedule. The script ships as
[`scripts/dist/automations.mjs`](./skills/automations/scripts/dist/automations.mjs), the
source and its packages bundled by `npx nx run automations:build`, so it runs from the plugin with
no install; `npx nx run automations:bundle:check`, which the pre-push runs, fails while the bundle
does not match the source. `sync` copies the bundle to `~/.claude/automations/runner.mjs`, which the
launchd jobs run, so a plugin update reaches them at the next `sync`. macOS and Claude Code only.

The script has its own tests: `npx nx run automations:test`.

## More skills

Each says in its frontmatter when it applies:
[`claude-code-anatomy`](./skills/claude-code-anatomy/SKILL.md),
[`codex-anatomy`](./skills/codex-anatomy/SKILL.md),
[`housekeeping`](./skills/housekeeping/SKILL.md),
[`memory-curator`](./skills/memory-curator/SKILL.md),
[`reminders-curator`](./skills/reminders-curator/SKILL.md),
[`session-review`](./skills/session-review/SKILL.md) and
[`skill-forensics`](./skills/skill-forensics/SKILL.md). `housekeeping` and `memory-curator` keep
their packages in their own folders: `npm ci --prefix apps/personal/skills/<name>` from the repo root.

## Install

```
/plugin marketplace add ezzabuzaid/agent-plugin
/plugin install personal@ezzabuzaid
```

Run `/reload-plugins` (or restart) to load it.
