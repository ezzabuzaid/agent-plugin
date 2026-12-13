# Format on write

An agent writes code that Prettier would format differently. The repo's `format:check` target or its pre-commit Format step then fails with "Code style issues found", and the agent spends a turn fixing it and running the check again. That message appears in 3,430 of the 13,699 Claude Code transcripts of the 30 days before 2026-12-13. This hook formats each file right after the agent writes it, so the check passes the first time.

## What it does

After each `Edit`, `Write` and `MultiEdit` (`PostToolUse`), `format-on-write.ts`:

1. Reads `tool_input.file_path` from the hook's stdin JSON.
2. Finds the repo's own Prettier: the nearest `node_modules/.bin/prettier` in the file's folder or above it. When there is none, it does nothing. It never downloads Prettier.
3. Runs `prettier --write --ignore-unknown <file>` from the folder that holds that `node_modules`. Prettier's own config resolution, `.prettierignore` and `.gitignore` decide, as they do for the repo's own format target. A file that no Prettier parser handles is left as it is.

It formats that one file only. In a shared checkout, the other files are other sessions' work.

The hook fails open: when it cannot run, or Prettier fails (a file that does not parse yet), it writes the error to stderr and exits 0. The format check stays the gate.

Claude Code sees the change before the agent's next turn: it tells the agent that the file changed on disk and shows the new text, and a later `Edit` of the file works without a new `Read` (probed with Claude Code 2.1.332 on 2026-12-13, with the hook run between two of the agent's turns, not yet as a registered `PostToolUse` hook).

## Limits

- A file that an agent writes through Bash (`sed -i`, a heredoc) is not an `Edit` or `Write` call, so the hook does not see it.
- `NotebookEdit` is not matched: Prettier has no parser for `.ipynb`.
- The agent's next `Edit` must match the formatted text, not the text that it wrote.
- Prettier gets 8 s, inside the 10 s timeout of `hooks.json`.

## Install

The hook ships with the `coding` plugin: [`../hooks/hooks.json`](../hooks/hooks.json) runs `node "${CLAUDE_PLUGIN_ROOT}/format-on-write/format-on-write.ts"` at `PostToolUse` for `Edit|Write|MultiEdit`, with a 10 s timeout. It imports only Node built-ins, so Node runs the source as it is, as for `upstream-notice`, and there is no bundle to build.

## Test

```
npx nx run format-on-write:test
```

The tests run the hook as a child process on a temporary repo, with the Prettier of the workspace root linked as the repo's own.
