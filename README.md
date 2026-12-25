# agent-plugin

A Claude Code plugin marketplace by [@ezzabuzaid](https://github.com/ezzabuzaid).

## Install

```
/plugin marketplace add ezzabuzaid/agent-plugin
/plugin install coding@ezzabuzaid
/plugin install personal@ezzabuzaid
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
from evidence, and the **rollover** skill and mod, which give a session a fresh context at
93% context use: the agent writes a continuation, the mod runs `/clear` and the session resumes from
it, and the **web-crawl** skill, which saves one web page, or every page of a site below a start
URL, as Markdown files. It also has the **house-rules**, **kickoff**, **optimize**,
**harness-experiment-builder**, **portless-target**, **setup-agent-debug-logs** and **socratic**
skills. Its SessionStart hook **upstream-notice** fetches the branch's upstream, never pulls, and tells
a new session how far its branch is behind, which incoming files may conflict, or that the
upstream was rewritten. Its other hooks: **shell-guard** (checks each Bash and Monitor command,
and puts `agent-shell.sh` in front of each Bash command), **compile-guard** (at Stop, checks that
the turn's TypeScript drafts compile) and **format-on-write** (formats each file that Edit or Write
saves with the repo's own Prettier). See
[apps/coding/README.md](./apps/coding/README.md).

### personal

Ezz's own setup: the **ezzs-way-of-coding** hook (his coding reminders and guards on every hook
event) and the **automations** skill, which runs Claude Code prompts headless on a schedule on a
Mac, through launchd. See [apps/personal/README.md](./apps/personal/README.md).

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
| `apps/` | The plugins `coding` and `personal`: in each, `hooks/hooks.json` with one folder per code hook (`hooks/<name>/`), `skills/<name>/`, `mods/` with the plugin's mods (each an Nx project: `coding-mods`, `personal-mods`), in `coding` also `agents/` and `output-styles/`, and in `personal` also `git-hooks/` with the git hooks `push-guard` and `session-ledger` and their installer | The marketplace in `.claude-plugin/marketplace.json`, installed from git; Claude Code versions each plugin by the commit of its folder. The skills that moved from the root `skills/` folder ship in these plugins too; until the cut-over (#8744 step 6), the `~/.agents/skills/<name>` links on each machine still point into `apps/*/skills/<name>` |
| `apps/personal/cli/` | CLIs: `google-tasks`, `explore-agents-md`, and `models`, which lists every ML model file on this machine and on each Host of `~/.ssh/config`; each runs from a committed bundle (`dist/`) | `apps/personal/bin/google-tasks`, `apps/personal/bin/models` and `apps/personal/bin/explore-agents-md` (with `memory`), on the Bash tool's PATH while the `personal` plugin is enabled |
| `packages/` | Private libraries: `ezzs-way-rules`, the rules of the `ezzs-way-of-coding` hook and their tests; `shell-traps`, the shell checks of the `shell-guard` hook and the walk that reads a command; `memory-recall`, the search of the `memory-curator` skill's `recall` command; `google-tasks-cache`, the task database and the search of the `google-tasks` CLI; and `umbrela`, the judge prompt and the grade parser of the `memory-curator` skill's eval | `ezzs-way-rules` and `shell-traps`: in the committed `bundle/` of the hook that imports it. `memory-recall`: in the committed `dist/` of the skill. `google-tasks-cache`: in the committed `dist/` of the CLI. `umbrela` ships in no bundle: only the eval, run from this repo, imports it |
| `tools/` | Repo tools: `claude-pool`, the account pool; `coding-bundle`; `nx-plugin`; `skill-evals/optimize` (Nx project `optimize-evals`), the optimize skill's clean-room behavior evals, kept out of the shipped plugin; `web-crawl`, the source and the tests of the web-crawl skill, whose build writes the script that the skill ships | `claude-pool` runs as the launchd job `com.ezzabuzaid.claude-pool` on the Mac, and on devbox (Linux) as ezz's systemd user service that follows `main` (machines `modules/claude-pool.nix`) |

Each tool and hook is an Nx project: `npx nx run <project>:typecheck` (it runs format and lint first) and `npx nx run <project>:test`. The tools (with `tools/coding-bundle`, the build setup of the plugins' bundles, kept out of `apps/` because Claude Code copies a whole plugin folder into its cache), the hooks (with the git hooks in `apps/personal/git-hooks/`) and the plugins' packages (in `apps/coding/hooks/`: `subagents`, `upstream-notice`, `format-on-write`, `compile-guard` and `shell-guard`; `apps/personal/hooks/ezzs-way-of-coding`; the automations, update-docs and write-test scripts; and the skills `apps/coding/skills/node-native` and `apps/coding/skills/harness-experiment-builder`) and the libraries in `packages/` are npm workspaces and install at the root; what a plugin runs from its cache, which holds its own folder alone, is a committed bundle or Node built-ins. A skill with runtime dependencies outside the root workspaces (`apps/personal/skills/housekeeping`, `apps/personal/skills/memory-curator`, `apps/coding/skills/optimize`) keeps its own lockfile for development and runs from a committed bundle, so the plugin needs no install; the native packages of memory-curator and google-tasks (`onnxruntime-node`, `sharp`, `@zukhruf/sqlite-open`, `@zukhruf/keyring`; the set is `apps/personal/hooks/native-deps/native/package.json`) cannot be bundled, so the personal plugin's `native-deps` SessionStart hook installs them once per lockfile into `${CLAUDE_PLUGIN_DATA}` and the bundles load them from there. Each folder with a `SKILL.md` is an Nx project too, made by the local plugin `tools/nx-plugin` ([ADR 0001](docs/adr/0001-a-local-nx-plugin-makes-each-skill-folder-a-project.md)); its `skill:check` target checks the frontmatter, and in `apps/coding/skills/house-rules` that no file names a local path. The same plugin gives the root project `marketplace:check`, which fails when a `${CLAUDE_PLUGIN_ROOT}/…` path in a local plugin's `hooks/hooks.json` or agents, or a `${CLAUDE_SKILL_DIR}/…` path in its SKILL.md files, names a file the plugin does not ship from git. It also gives `bundle:check` to each project whose `build.ts` or `build.mjs` calls `bundleCommand(`: the target fails when a committed bundle differs from a build of its source, and the pre-push runs it before the build. `agent-backlog` and its `backlog-tickets` mod moved to [ezzabuzaid/agent-backlog](https://github.com/ezzabuzaid/agent-backlog) on 2026-12-04.

A Claude hook runs on every tool call of every session: edit it in a copy, check it, then move the copy over the file in one `mv`. A hook that imports an npm package (`compile-guard`, `ezzs-way-of-coding`, `shell-guard`) runs from its committed `bundle/`, so it reads no `node_modules` and a root `npm install` cannot break it (#7099): edit the source, run `npx nx run <project>:build` (each file of the bundle is written to a draft and renamed over the old one), and commit the bundle with the source. Every bundle is checked for staleness by its project's `bundle:check` target, which the pre-push runs. `compile-guard` and `shell-guard` ship with the `coding` plugin and `ezzs-way-of-coding` with `personal`, each run from the plugin's cache, so a change goes live when a machine updates the plugin to the commit that holds it. `shell-guard`'s bundle reads the `main.wasm` of `sh-syntax` from a copy beside it, which the build writes too. The hooks with no npm import run their source: the `coding` plugin's `upstream-notice` and `format-on-write` from its cache, and the git hooks `session-ledger` and `push-guard` from the copy in `${CLAUDE_PLUGIN_DATA}/git-hooks/<content hash>` that the `personal` plugin's SessionStart hook `git-hooks/installer` makes and points the global `git config hook.*` entries at, since Claude Code deletes old cache versions and git aborts a commit or fetch whose hook file is gone.
