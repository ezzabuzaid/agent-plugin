# coding

The **Progressive Guardrails** output style, shipped as a native `/output-style`
component. Installing this plugin adds the style to the `/output-style` picker,
selectable like any built-in style. It layers three behaviors on top of the base coding
instructions (`keep-coding-instructions: true`):

- **Insights** — brief, codebase-specific educational notes before/after writing code.
- **Term checks** — flags when a word in your request conflicts with what the rest of
  the request describes, and proceeds on the likely intended term (or asks if ambiguous).
- **Guardrail blocks** — turns recurring pitfalls and your corrections into concrete,
  enforceable ESLint / TypeScript / Git hook / CI / Agent hook / Permission rule /
  Agent-Guidance recommendations. The guardrail skill picks the tool and confirms the check
  exists.

## How it works

Output styles are a first-class plugin component. The `.md` lives at
[`output-styles/progressive-guardrails.md`](./output-styles/progressive-guardrails.md)
(the default location — no `outputStyles` path needed in `plugin.json`). When the plugin
is enabled, Claude Code resolves the chosen style into the system prompt natively — not a
`SessionStart` hook injecting context. A native style is **selectable** via `/output-style`
and can fully replace the base coding instructions with `keep-coding-instructions: false`
(this one keeps it `true`, so the guardrails are additive).

A plugin installs from git with no `node_modules`, so a script that needs npm packages ships as a
committed esbuild bundle. [`tools/coding-bundle/src/bundle.ts`](../../tools/coding-bundle/src/bundle.ts) makes its options,
writes it, and lists its stale files; its `bundleCommand` is the program of a build file, which
writes the bundles, or with `--check` writes nothing and fails with the list of stale files. Each project's build script uses `bundle.ts`
(update-docs, write-test, node-native's four scripts, web-crawl, the named agents' checks in `hooks/subagents`, the hooks shell-guard and compile-guard, and in the personal plugin automations and ezzs-way-of-coding).
Every bundle is checked for staleness by its project's `bundle:check` target, which the pre-push runs. Each project keeps its own test that the
bundle runs alone. These packages are npm workspaces of the repository root: one `npm install` at
the root installs them, and none has a lockfile of its own.

## write-test skill

[`skills/write-test`](./skills/write-test/SKILL.md) decides which tests are worth writing
and how to write them black-box. Each test is gated on the break it catches, its claim is
checked against the request, and it is trusted only after a mutation proves it. Four agents
in [`agents/`](./agents) do the reading and the judging:

- **test-discoverer**: maps the repo's runner, surface, seams, and a precedent test.
- **test-claim-comparator**: checks the claim ledger against the request and the ticket,
  which it finds and fetches itself. It never reads the tests.
- **test-mutation-prover**: breaks the source in the memory of the test processes (or, for a
  claim only the type checker sees, in the memory of the project's own TypeScript), never in
  a copy of the tree (a mod's tests run in a copy of the mod's folder), and reports CAUGHT or SURVIVED per test, using the skill's `scripts/`.
- **test-gotcha-reviewer**: checks the diff against the skill's gotchas.

The scripts have their own tests: `npx nx run write-test-skill:test` (the shell guard refuses a bare `node --test` on them, #9843).

## remove-code skill

[`skills/remove-code`](./skills/remove-code/SKILL.md) stops you from owning code a
dependency already owns: it deletes hand-written workarounds, wrappers, and glue that the
tool provides officially, and reaches new goals through the tool's official API or config.

## guardrail skill

[`skills/guardrail`](./skills/guardrail/SKILL.md) turns a rule stated in words into a
check that a machine runs, or says why no machine can run one. It writes the violation that
a machine would see, picks the highest exact rung (eliminate, block, catch late, remind),
prefers a check that already exists, and proves that the check fires.
[`REFERENCE.md`](./skills/guardrail/REFERENCE.md) maps each place where a violation lives to
its tool.

## node-native skill

[`skills/node-native`](./skills/node-native/SKILL.md) reads a repo and reports what the
current Node LTS already does for it: dependencies with a native replacement (chalk →
`util.styleText`), hand-written code that re-implements a native API (a `deferred()` helper →
`Promise.withResolvers`), calls to APIs that Node deprecated, and start commands that Node can
run by itself or that spell a flag the old way (nodemon → `--watch`,
`--experimental-strip-types`). The current LTS is the only
yardstick; the repo's declared Node version is ignored. Every claim comes from a probe that
ran: each module in [`catalog/`](./skills/node-native/catalog) holds rows, and each row runs two
sides on the same input and compares the results: a package and Node, hand-written code and
Node, a program of a start command and a Node flag, an older spelling of a start and the
current one, or Node with an opt-in feature and without it. The scan is read-only; `remove-code` applies
its findings.

[`node-native-refresh`](../../.claude/skills/node-native-refresh/SKILL.md), a skill of this
repository only (it loads in a session of this checkout, not with the plugin), runs only when you
start it, after a new LTS ships. It rebuilds the surface snapshot (every API the LTS ships)
and runs every probe again, so a gap that Node has closed shows up as `gap-closed`.

The scripts have their own tests: `npx nx run node-native-skill:test` (the skill runs each script from its bundle in `scripts/dist`, built from `scripts/src` by `npx nx run node-native-skill:build`; a script whose Node is not the snapshot's fetches that Node and runs itself on it).

## lib-creator skill

[`skills/lib-creator`](./skills/lib-creator/SKILL.md) creates a library package from the
first question to the last consumer. It decides whether the library should exist (own
packages, native Node, npm, the Rule of Three) and where, takes the scope and the name from
the standard libraries of Go and .NET, puts the API on paper for review before any code,
scaffolds the package from the repo's newest package commit, tests it with `write-test`,
releases it the way the repo releases, and moves each consumer off its copy with
`remove-code`. [`references/RULINGS.md`](./skills/lib-creator/references/RULINGS.md) gives
the decision behind each step and how conflicting rulings were settled.

## update-docs skill

[`skills/update-docs`](./skills/update-docs/SKILL.md) keeps the docs of each library project
of a repository current from evidence: the project's commits, its consumers' call sites, Claude
Code transcripts and memories. The `docs-analyst` agent finds the gaps, one `docs-writer` agent
writes each picked file, and the blind `docs-judge` agent approves or rejects each draft before
the lead commits it. A tool in [`scripts/`](./skills/update-docs/scripts) owns every change to
git and to the ledger: a run claims its paths, stamps each draft, and commits only what the
stamps prove is its own, so peer sessions in the same checkout keep their edits. A repository
opts in with `.claude/update-docs.json`, which names its docs guide, its map file and the paths
no run may claim. `/coding:update-docs all` runs one lead subagent per due project.

## web-crawl skill

[`skills/web-crawl`](./skills/web-crawl/SKILL.md) saves one web page, or every page of a site
below a start URL, as Markdown files with YAML front matter. It asks each site for Markdown first
and converts the HTML when there is none. It obeys `robots.txt` and waits a second between two
requests to one site. After a crawl, `web-crawl.json` lists what became of each URL, also of those
that a stopped crawl did not reach. Pages that need a login, a click or JavaScript are outside it.

The source and the tests are in [`tools/web-crawl`](../../tools/web-crawl):
`npx nx run web-crawl:build` writes the bundle, `scripts/web-crawl.mjs`, and
`npx nx run web-crawl:test` runs the tests.

## rollover skill and mod

A rollover gives a session a fresh context and keeps the session: its process, subagents and
shells stay, and only the messages go. The mod [`mods/hooks/rollover.ts`](./mods/hooks/rollover.ts)
watches the context use the status line shows. At the end of a main-loop turn at 93% or more
(the `rolloverPercent` option), it asks the agent, in Ezz's own words, for a continuation at
`~/.claude/continuations/<session id>.md`. When the turn that the ask started ends and the file
exists, it runs `/clear` and submits one prompt that resumes from the file. With no file it asks
once more, then stops with a toast and never clears. It skips subagent turns, interrupted turns
and `claude -p` runs. [`skills/rollover`](./skills/rollover/SKILL.md) says what a continuation
holds, how the fresh context resumes, and how a typed "give me a handoff" works. Claude Code
only: no settings hook can run `/clear`, so this is a plugin hooks module (a mod).

## resume mod

The mod [`mods/hooks/resume.ts`](./mods/hooks/resume.ts) resumes a main-loop turn that died on
a transient API error, so nobody has to type "continue": it submits one prompt that names the
error and asks the agent to continue the task, after 30 s, then 2 min, then 5 min for failures
in a row. A fourth failure in a row gets a toast that it gave up; a main-loop answer starts the
count again, and a prompt the person types (or sends from Remote Control) during the wait
cancels the resume. It acts only on `server_error` (an overload, status 529, and a dropped
connection arrive as this) and `overloaded`. It leaves a usage limit (`rate_limit`) to Claude
Code, which resumes those itself, "Prompt is too long" (`invalid_request`) to the rollover mod,
and authentication, billing and `unknown` errors to the person; it skips subagents and `claude
-p` runs. It hooks `classic.StopFailure` and not `turn.complete`, because only StopFailure
carries the error's kind: `turn.complete` says `reason: 'error'` and nothing more.

The engine loads one hooks module per plugin, so `mods/hooks/hooks.json` names
[`mods/hooks/register.ts`](./mods/hooks/register.ts), which registers both mods.

`apps/coding/mods` is the Nx project `coding-mods`. Its tests run with `npx nx run coding-mods:test`,
which runs `claude plugin test apps/coding/mods`: on `apps/coding/mods`, not `apps/coding`, because the runner
loads every `*.test.ts` under the folder, and the Node tests of the skills do not load there.

The mods import their types from `claude-code` and `claude-code/testing`. Claude Code writes
those declarations, into `apps/coding/.claude-plugin/types/` and `apps/coding/tsconfig.json` (both
gitignored), only when a session loads the plugin from its folder. `npx nx run coding-mods:generate`
loads the plugin for that with `claude --plugin-dir apps/coding -p /reload-plugins` and
`CLAUDE_CODE_PLUGIN_DIR_WATCH=1`, and makes no model call; `lint` and `typecheck` depend on it.
`apps/coding/mods/tsconfig.json` extends the generated config.

## upstream-notice hook

[`hooks/upstream-notice/`](./hooks/upstream-notice/README.md) is a SessionStart hook (startup and resume):
[`hooks/hooks.json`](./hooks/hooks.json) runs `node "${CLAUDE_PLUGIN_ROOT}/hooks/upstream-notice/notice.ts"`.
It fetches the branch's upstream, never pulls, and tells a new session how far its branch is behind,
which incoming files may conflict, or that the upstream was rewritten. It imports only Node
built-ins and Node strips its types, so the plugin runs its source with no bundle.

## format-on-write hook

[`hooks/format-on-write/`](./hooks/format-on-write/README.md) is a PostToolUse hook on Edit, Write and
MultiEdit: [`hooks/hooks.json`](./hooks/hooks.json) runs
`node "${CLAUDE_PLUGIN_ROOT}/hooks/format-on-write/format-on-write.ts"`. It runs the repo's own Prettier
(`prettier --write --ignore-unknown`) on the one file that the tool call wrote, so a later
`format:check` or pre-commit Format step does not fail on it, and does nothing in a repo without its
own Prettier. Like upstream-notice, it imports only Node built-ins and runs as source.

## shell-guard and compile-guard hooks

[`hooks/hooks.json`](./hooks/hooks.json) runs each from its committed bundle, which reads no
`node_modules`:

- [`hooks/shell-guard/`](./hooks/shell-guard/README.md): `bundle/block-git-mutation.mjs` checks each Bash and
  Monitor command before it runs; its shell checks are the library
  [`packages/shell-traps`](../../packages/shell-traps/README.md). At each SessionStart `source-agent-shell.ts` (Node built-ins, run
  as source) appends `source '<plugin root>/hooks/shell-guard/agent-shell.sh'` to the session's
  `CLAUDE_ENV_FILE`, and Claude Code runs that file's text before every Bash command.
- [`hooks/compile-guard/`](./hooks/compile-guard/README.md): `bundle/compile-guard.mjs` at Stop and
  SubagentStop checks that the TypeScript drafts of the turn compile.

Each is an Nx project: edit the source, run `npx nx run <project>:build` and commit the bundle with
it. Every bundle is checked for staleness by its project's `bundle:check` target, which the
pre-push runs.

## researcher agent

[`agents/researcher.md`](./agents/researcher.md) (`coding:researcher`) answers one question that
needs a wide or deep read: how the leading tools or Ezz's repos do something, what a dependency
offers, prior art, or a map of a codebase. It writes a cited report to
`~/.claude/scratch/research/<slug>.md`, marks each finding `probed`, `read` or `unproven`, and
hands back at most 300 words. Quick lookups stay in the main session. Its rules come from 816
November research runs and Ezz's corrections after them; the sourcing, the contract and two blind
tests are in the study repo (`research/researcher-agent-*.md`).

The parts of its contract that code can check live in [`hooks/subagents/`](./hooks/subagents) (`src/researcher/`),
the Nx project for the plugin's named agents, in two roles:

- **Hooks** (enforcement: Claude Code runs them on a tool call, and the agent cannot skip them).
  [`hooks/hooks.json`](./hooks/hooks.json) runs `hooks/subagents/bundle/hook.mjs` before every Edit,
  Write, NotebookEdit, Bash and SubagentHandback, after every Edit and Write, and on every SubagentStop. Plugin hooks see every agent's calls; it reads the input
  and returns at once unless `agent_type` is `coding:researcher`, `coding:reviewer` or `coding:implementer` (`src/hook.ts` dispatches each to its own rules). For the researcher it refuses a write to a file git
  could commit (`researcher-writes-uncommittable-only`), and refuses a hand-back once when the report
  lacks its Verdict, Proof column or Searched section, claims an absence with no search list, cites a
  `path:line` that does not resolve or a URL the run never retrieved, or when the run never searched
  Ezz's memories (`researcher-handback-evidence`). A second hand-back in the same turn goes through. A run does not always get the SubagentHandback tool (in `claude -p` with `dontAsk`, project-only settings or a Haiku main thread it ended with plain text), so the same checks also run on every SubagentStop (`researcher-report-evidence`): their feedback makes the agent continue once, and a turn that already handed back is left to the hand-back check.
- **A script the agent runs** (capability: the agent chooses when, to see the state of its work).
  `hooks/subagents/bundle/researcher/check-report.mjs <report>` lists what the report lacks, by the same report checks
  the hand-back runs, so the agent fixes them while it works. When the report passes, it prints the hand-back
  built from the report (the verdict, the `unproven` items and gap candidates that fit, the counts by proof
  level, the path), cut to 300 words; the agent hands that back as it is, so it no longer overruns the limit. The agent finds it at
  `${CLAUDE_PLUGIN_ROOT}/hooks/subagents/bundle/researcher/check-report.mjs`, which Claude Code fills in inside a
  plugin agent's prompt.

Both entries call one module (`src/researcher/report.ts` for the report checks, `src/researcher/checks.ts` for the rest; the transcript readers, the write check and the hand-back length and path check are shared in `src/`).
A plugin agent's own frontmatter `hooks:` do not run, so they are not used. `bundle/` is committed
(the plugin installs from git with no `node_modules`): edit `src/`, then `npm run build`. Every
bundle is checked for staleness by its project's `bundle:check` target, which the pre-push runs.

## house-rules skill

[`skills/house-rules`](./skills/house-rules) holds Ezz's 13 coding house rules (Rule of Three, Stable
Dependencies, illegal states, EAFP, checks over prose, no taglines, UX/DX/AX, self-contained tests, no
backward compatibility, newest stable release, his own packages first, maintained tools first, modern
Node and TypeScript), each with why, when a change breaks it and when it does not, and one file per rule
in `rules/` with an Incorrect/Correct pair and a look-alike that is fine. It is portable: it names no
local path and needs no CLAUDE.md. Agents preload it with `skills: [coding:house-rules]` (coding:reviewer
does). The rule text also stays in Ezz's `~/.claude/CLAUDE.md` (his ruling, 2026-12-04).

## reviewer agent

[`agents/reviewer.md`](./agents/reviewer.md) (`coding:reviewer`) judges one change (a commit, a diff,
a plan step) or one claim (a fix works, data or a doc matches its source) against its standard. It
finds candidates from fixed angles (the diff line by line, deleted guards, callers, the repo's and
Ezz's rules, the latter from the preloaded [`house-rules`](./skills/house-rules) skill), checks each one
fresh, drops the noise kinds its text lists, and votes CONFIRMED (a quoted line and a triggering input) or
PLAUSIBLE (real mechanism, uncertain trigger, with what would confirm it). It writes a report with a
verdict line and findings in the shape of the built-in `/code-review` (file:line, failure scenario,
severity important / pre_existing / nit) to `~/.claude/scratch/review/<slug>.md`, and hands back the
text its check-report prints. It never fixes and never changes a repo. Not for grading, doc or design critique.
The sourcing (163 November review runs), the prior art and the approved contract are in the study
repo (`research/reviewer-agent-*.md`).

Its checks live in [`hooks/subagents/`](./hooks/subagents) (`src/reviewer/`), run by the same hook entry (the
hook also runs before every Bash call, and returns at once for other agents):

- **Hooks.** `reviewer-read-only` refuses an Edit, Write or NotebookEdit of a file git could commit,
  and a Bash command that changes a repo: git writes (add, commit, stash, checkout, reset, apply
  without `--check`, …), package installs, `nx sync`/`format`/generators, `prettier --write`,
  `eslint --fix`, and a `>` redirect into a committable file (parsed with shell-quote).
  `reviewer-readable-bash`, shared with the implementer, first refuses a line the shell parser
  cannot read or a program named by a variable, with the route around it.
  `reviewer-handback-evidence` refuses a hand-back once, and `reviewer-report-evidence` feeds back
  once at SubagentStop, when the report lacks its verdict, Repo line or findings table, a finding lacks
  a valid severity, vote or failure scenario, a file:line does not resolve at the Repo, a CONFIRMED
  finding's quoted line is not at its file:line, or a PLAUSIBLE finding says nothing that would
  confirm it.
- **A script the agent runs.** `hooks/subagents/bundle/reviewer/check-report.mjs <report>` lists what the
  report lacks, by the same report checks. When the report passes, it prints the hand-back built from
  the report (the verdict, the important findings that fit, the counts, the path), cut to 300 words.

The hand-back hook judges the report named after `Report:`, else the last `.md` path, so a hand-back
that mentions another file first (such as `~/.claude/CLAUDE.md`) is not judged by that file.

## implementer agent

[`agents/implementer.md`](./agents/implementer.md) (`coding:implementer`) implements one change a
brief describes in a shared git checkout, keeps the tree compiling and formatted at every saved
state, runs the repo's gates, and hands back what changed and what passed. The main session reviews
and commits. Its rules come from 2,584 implementation and mechanical subagent runs; the sourcing, the
contract and the eval are in the study repo (`research/implementer-agent-*.md`,
`research/implementer-eval/`).

The checks live in `hooks/subagents/src/implementer/`, on the same hook entry:

- **Hooks.** git is read-only by an allowlist of read forms (seen through wrappers, `sh -c`, `eval`,
  `$( )`, backticks, heredocs fed to a shell and `find -exec`). Writes to `~/.claude/projects` and
  `~/.claude/settings*.json` are refused, and when the latest main-session message with a `Touch only:` line (one line: paths, folders and globs split by `,`, `;` or `and`, a glob with no `/` matching at any depth; `outside`, `except`, `excluding` or `not` starts exclusions; words that are not a path are prose, which lets a write through with a reminder and is never read as a path) (the brief or a later message that resumed the implementer; `Repo:` likewise) names paths, so are writes to
  committable paths outside it, by Edit/Write or by Bash (redirects, `tee`, `sed -i`, prettier,
  `eslint --fix`, `nx format`, `cp`/`mv`/`rm`, folder operands, and `git apply` paths as git reads
  them). A line the shell parser cannot read is refused with the route around it. The guards model a
  cooperative agent; the contract names the forms they do not cover. The hand-back needs a report with
  `Result`, `Repo`, `Changed`, a `Gates` table with exit codes (a `done` result names one), `Commit
  status` and `Open`.
- **Feedback after each Edit or Write** (`src/implementer/feedback.ts`). The owning project's typecheck
  (the nearest tsconfig, a solution-style one expanded to its programs, with tsgo or tsc as nx runs it),
  and `nx sync:check` after a package.json or project.json edit; each
  is bounded at 20 s. Errors in the agent's own files come back with the patch route; errors only in
  files it did not edit come back as a separate block (fix them if its change broke a caller, else
  name them in Open). A pass says nothing.
- **A script the agent runs.** `hooks/subagents/bundle/implementer/check-report.mjs <report>` lists what the
  report lacks and, when it passes, prints the hand-back built from it.

`eval/implement.ts` runs the blind eval against general-purpose, one microVM per fixture and arm.

## More skills

Each says in its frontmatter when it applies:
[`harness-experiment-builder`](./skills/harness-experiment-builder/SKILL.md),
[`kickoff`](./skills/kickoff/SKILL.md), [`optimize`](./skills/optimize/SKILL.md),
[`portless-target`](./skills/portless-target/SKILL.md),
[`setup-agent-debug-logs`](./skills/setup-agent-debug-logs/SKILL.md) and
[`socratic`](./skills/socratic/SKILL.md). `optimize` keeps its packages in its own folder:
`npm ci --prefix apps/coding/skills/optimize` from the repo root.

## Install

```
/plugin marketplace add ezzabuzaid/agent-plugin
/plugin install coding@ezzabuzaid
```

Run `/reload-plugins` (or restart) to load it.

## Selecting the style

Output styles are switched with the `/output-style` command:

1. Type `/output-style` and press Enter — a picker lists every installed style.
2. Choose **Progressive Guardrails**.

The choice persists per project (in `.claude/settings.local.json`) and stays active until you switch. Run `/output-style` again anytime to change it or return to `default`.
