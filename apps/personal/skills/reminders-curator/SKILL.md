---
name: reminders-curator
description: Mine every AGENTS.md and CLAUDE.md across local repos for guidance that repeats, then encode each repeated rule as an event-triggered reminder in the ezzs-way-of-coding hook so it stops being copy-pasted into every repo. Use whenever the user wants to curate or consolidate reminders, deduplicate AGENTS.md/CLAUDE.md guidance, "remove repetitiveness" across agent files, turn agent-file rules into hooks, or asks why the same instruction lives in several AGENTS.md files — even if they only say "my agent files keep repeating themselves".
---

# Reminders Curator

Guidance duplicated across AGENTS.md/CLAUDE.md files costs context in every
session of every repo, drifts as copies get edited independently, and still
misses new repos. A hook reminder fires once, event-scoped, everywhere — the
right home for any rule that has proven it generalizes by appearing in two or
more places.

## Locations

- Rules: `~/Desktop/January/agent-plugin/packages/ezzs-way-rules/src/`
  (rules live in `rules/<theme>.ts` files — evidence, change-safety, testing,
  collaboration, frontend, infra, failures, defaults — assembled by
  `rules/index.ts`; `rules.test.ts` is the black-box suite)
- Hook: `~/Desktop/January/agent-plugin/apps/personal/hooks/ezzs-way-of-coding/`
  (Claude Code executes the committed `bundle/hook.mjs` of the personal plugin on its hook
  events, so a rule edit reaches sessions after `npx nx run
  ezzs-way-of-coding:build` and a push of the commit that holds `bundle/`,
  once each machine updates the plugin to that commit)
- Explorer CLI: the `explore-agents-md` command (the personal plugin's `bin/`)
- Predicate reference: the package types at
  `node_modules/@deepagents/experimental/dist/coding-agent-reminders/types.d.ts`
  and `predicates/*.d.ts` in that folder — read them before writing a `when`

## Workflow

### 1. Inventory

```sh
explore-agents-md --json
```

Returns every folder holding a CLAUDE.md/AGENTS.md with paths, sizes, and
modified dates. Narrow with repeatable `--root <dir>` when the user scopes the
sweep.

### 2. Read and extract

Read each discovered file. With more than ~10 files, fan out subagents —
each reads a subset and returns candidate rules as
`{ rule: <one-sentence normalized statement>, file, quote }`. Normalize
aggressively: "never use jest" and "we strictly use the node test runner" are
the same rule.

### 3. Cluster

A rule qualifies for migration only when ALL of these hold:

- It appears (semantically, not verbatim) in **2+ files**.
- It is a **behavior** rule — how to work — not a repo fact. Repo-specific
  paths, commands, ports, schema names, and domain glossaries stay in their
  files; a reminder that fires in every repo must be true in every repo.
- It is **not safety-critical**. "Never push to main" style prohibitions must
  stay always-loaded in the files; reminders are contextual and may not fire
  when it matters.

Report the clusters to the user before encoding: rule, where it appears,
proposed trigger.

### 4. Encode

Add one `ReminderRule` per cluster to the matching `rules/<theme>.ts` file
(when no theme fits, create a new theme file and add it to `rules/index.ts` in three places: its name in
the destructured list, its `load('<theme>.ts', () => import('./<theme>.ts'))` entry, and the spread of its rules
into `reminderRules` or `guardRules`):

- **target/events** — prompt rules (`UserPromptSubmit`) for "when asked to X"
  guidance; tool rules (`PostToolUse`/`PostToolUseFailure`) for "when Y
  happens" guidance; session defaults only for the rare rule that applies to
  every turn.
- **when** — compose the package predicates (`contentPattern`, `toolCall`,
  `and`/`or`/`not`). Patterns must be precise enough that the reminder feels
  earned when it fires: require two independent signals (verb AND object) the
  way the existing `package-api-first` rule does.
- **False-positive discipline** — never grep free content for failure-ish or
  topic-ish words alone; a successful file read that merely *mentions* the
  topic will trigger it. Anchor on structured signals (event names, tool
  names, `toolCall({ state })`) or CLI-authored prefixes, the way
  `batchHasFailedCall` in `rules/failures.ts` matches `^Error: ` per result
  instead of grepping the joined batch text. That predicate exists because the
  word-grep version fired on every file that discussed errors.
- **message** — short, imperative, and carrying the *why*, so the agent can
  apply the rule to situations the pattern authors never saw.
- **model** — when the rule delegates auxiliary work to another AI call, pin
  Claude Sonnet 5 for Claude and `gpt-6.1-sol` for OpenAI. Use a larger model only when the rule documents a concrete
  capability gap. A `ReminderRule` only injects context into the active
  session and has no per-rule model field, so never claim that its message runs
  on a separate model unless the execution surface actually makes that call.

### 5. Test

Every new rule gets black-box tests in the package's `rules.test.ts` through
`evaluateReminderHook` (no lifecycle hooks; self-contained AAA): one prompt
that must fire it, and one near-miss that must not — the near-miss is what
keeps patterns honest. Then run the package's tests, build the hook, and run
the hook's tests, which run the built `bundle/`:

```sh
cd ~/Desktop/January/agent-plugin && npx nx run ezzs-way-rules:test
npx nx run ezzs-way-of-coding:build
npx nx run ezzs-way-of-coding:test
```

### 6. Trim the sources

For each migrated rule, propose — never auto-apply — removing the
now-redundant lines from each source AGENTS.md/CLAUDE.md, quoting every
removal verbatim so the user can judge and restore. Checked-in files are the
user's to approve per repo; apply only what they confirm, as ordinary
working-tree edits they review in `git diff`.

## Output

End with a table: rule → files it was mined from → rule id and theme file →
trigger summary → sources trimmed or pending. Remind the user that running
sessions snapshot hook config at startup, so new reminders appear from the
next session.
