# agent-plugin

A Claude Code plugin marketplace by [@ezzabuzaid](https://github.com/ezzabuzaid).

## Install

```
/plugin marketplace add ezzabuzaid/agent-plugin
/plugin install coding@ezzabuzaid
/plugin install backlog-tickets@ezzabuzaid
```

(Private clone? Use `git@github.com:ezzabuzaid/agent-plugin.git` in place of the shorthand.)

## Plugins

### coding

The **Progressive Guardrails** output style, shipped as a native `/output-style`
component. Three layers on top of normal coding work:

- **Insights** — brief, codebase-specific educational notes as you work.
- **Term checks** — flags when a word in your request conflicts with what the rest of
  the request describes.
- **Guardrail blocks** — turns recurring pitfalls and your corrections into concrete,
  enforceable ESLint / TypeScript / Git hook / CI / Agent hook / Permission rule /
  Agent-Guidance recommendations. The guardrail skill picks the tool and confirms the check
  exists.

It also ships the **write-test** skill and its four test agents (discoverer, claim
comparator, mutation prover, gotcha reviewer), the **remove-code** skill, the
**guardrail** skill, which turns a rule stated in words into a check that a machine runs,
the **node-native** skill, which reports what the current Node LTS already does for a
codebase, each claim proved by a probe, the **lib-creator** skill, which creates a library
package from the decision that it should exist to the last consumer that moves onto it, and the
**update-docs** skill and its three docs agents, which keep each library project's docs current
from evidence, the **automations** skill, which runs Claude Code prompts headless on a schedule on
a Mac, through launchd, and the **rollover** skill and mod, which give a session a fresh context at
93% context use: the agent writes a continuation, the mod runs `/clear` and the session resumes from
it. Its SessionStart hook **upstream-notice** fetches the branch's upstream, never pulls, and tells
a new session how far its branch is behind, which incoming files may conflict, or that the
upstream was rewritten. Ezz's coding hooks ship with it too: **ezzs-way-of-coding** (his coding
reminders and guards on every hook event), **shell-guard** (checks each Bash and Monitor command,
and puts `agent-shell.sh` in front of each Bash command), **compile-guard** (at Stop, checks that
the turn's TypeScript drafts compile) and **format-on-write** (formats each file that Edit or Write
saves with the repo's own Prettier). See
[coding/README.md](./coding/README.md).

### backlog-tickets

A mod that makes each ticket id like `#7194` in Claude's replies a link to its `agent-backlog` ticket.
It lives with `agent-backlog` in [ezzabuzaid/agent-backlog](https://github.com/ezzabuzaid/agent-backlog);
this marketplace installs it from there.

## Selecting the style

After installing, run `/reload-plugins`, then switch styles with `/output-style`:

1. Type `/output-style` and press Enter to open the picker.
2. Choose **Progressive Guardrails**.

The choice persists per project and stays active until you pick another style.

## The hub of agent tools

Besides the plugins, this repository holds the tools that support coding agents on Ezz's Mac (#6873). It is an Nx workspace on the monorepo standard of `@zukhruf/nx`.

| Folder | What lives there | How a session reaches it |
| --- | --- | --- |
| `tools/` | CLIs: `google-tasks`, `explore-agents-md`, `claude-pool`, the account pool, and `models`, which lists every ML model file on this machine and on each Host of `~/.ssh/config` | `npm link` from the tool's folder (with the nvm npm and with `/opt/homebrew/bin/npm`); `claude-pool` runs as the launchd job `com.ezzabuzaid.claude-pool` on the Mac, and on devbox (Linux) as ezz's systemd user service that follows `main` (machines `modules/claude-pool.nix`) |
| `hooks/` | The Claude Code hook `context-meter-statusline` and git hooks (`push-guard`, `session-ledger`) | Claude hooks: `~/.claude/settings.json` runs each by its absolute path. Git hooks: global `git config hook.*` |
| `skills/` | Standalone skills | `~/.agents/skills/<name>` links here, and `~/.claude/skills/<name>` links to that |
| `bin/` | Shell commands | `~/.local/bin/<name>` links here |

Each tool and hook is an Nx project: `npx nx run <project>:typecheck` (it runs format and lint first) and `npx nx run <project>:test`. The tools (with `tools/coding-bundle`, the build setup of the `coding` plugin's bundles, kept out of `coding/` because Claude Code copies that whole folder into its cache), the hooks and the `coding` plugin's packages (`coding/subagents`, `coding/upstream-notice`, `coding/format-on-write`, the hooks `coding/compile-guard`, `coding/ezzs-way-of-coding` and `coding/shell-guard`, the automations, update-docs and write-test scripts, and the skills `coding/skills/node-native` and `skills/harness-experiment-builder`) are npm workspaces and install at the root; what the plugin runs from its cache, which holds `coding/` alone, is a committed bundle or Node built-ins. A standalone skill under `skills/` with runtime dependencies (housekeeping, memory-curator, optimize) keeps them inside itself (`npm install --prefix <skill folder>`), because it runs from its link in `~/.agents/skills`. Each folder with a `SKILL.md` is an Nx project too, made by the local plugin `tools/nx-plugin` ([ADR 0001](docs/adr/0001-a-local-nx-plugin-makes-each-skill-folder-a-project.md)); its `skill:check` target checks the frontmatter, and in `coding/skills/house-rules` that no file names a local path. `agent-backlog` and its `backlog-tickets` mod moved to [ezzabuzaid/agent-backlog](https://github.com/ezzabuzaid/agent-backlog) on 2026-12-04.

A Claude hook runs on every tool call of every session: edit it in a copy, check it, then move the copy over the file in one `mv`. A hook that imports an npm package (`compile-guard`, `ezzs-way-of-coding`, `shell-guard`) runs from its committed `bundle/`, so it reads no `node_modules` and a root `npm install` cannot break it (#7099): edit the source, run `npx nx run <project>:build` (each file of the bundle is written to a draft and renamed over the old one), and commit the bundle with the source; a test fails while the bundle is stale. These three ship with the `coding` plugin, which runs the bundle from its cache, so a change goes live with the next release of the plugin. `shell-guard`'s bundle reads the `main.wasm` of `sh-syntax` from a copy beside it, which the build writes too. The hooks with no npm import run their source: `session-ledger`, `push-guard` and `context-meter-statusline` from `hooks/`, and the `coding` plugin's `upstream-notice` and `format-on-write` from its cache.
