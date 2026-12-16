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
`npx nx run ezzs-way-of-coding:build` and commit the bundle with it; a test fails while the bundle
is stale.

## automations skill

[`skills/automations`](./skills/automations/SKILL.md) makes, changes, pauses, runs and lists
Claude Code prompts that run headless on a schedule on a Mac, through launchd and `claude -p`
on the usage of the Claude plan, with no open session. An automation is a folder under
`~/.claude/automations/` with an RFC 5545 schedule. The script ships as
[`scripts/dist/automations.mjs`](./skills/automations/scripts/dist/automations.mjs), the
source and its packages bundled by `npx nx run automations:build`, so it runs from the plugin with
no install; a test fails while the bundle does not match the source. `sync` copies the bundle to
`~/.claude/automations/runner.mjs`, which the launchd jobs run, so a plugin update reaches
them at the next `sync`. macOS and Claude Code only.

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
