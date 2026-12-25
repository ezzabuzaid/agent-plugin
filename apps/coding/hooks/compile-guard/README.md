# Compile guard

In a shared checkout, many sessions build from the same files on disk. A draft that does not compile breaks the build of every other session. This hook refuses the stop of an agent (a session or a subagent) while a TypeScript file that it wrote does not compile. The agent then makes the file compile, or moves the draft to a patch file outside the repo.

## What it checks

At `Stop` and `SubagentStop`, `compile-guard.ts` (run from its bundle, see Install):

1. Reads the agent's own transcript through [`@deepagents/trajectory`](https://www.npmjs.com/package/@deepagents/trajectory) (pinned in `package.json`): `agent_transcript_path` for a subagent, `transcript_path` for a session. It collects the `.ts`, `.tsx`, `.mts` and `.cts` files of each `Edit`, `Write`, `MultiEdit` and `NotebookEdit` call of the agent's steps. A transcript that is not there yet, or that holds no step, names no file.
2. Keeps the files in a repo whose committed `.claude/settings.json` sets `"env": { "SHARED_CHECKOUT": "1" }`. The repo opts in by its own settings, so no shared file lists repos.
3. Keeps the files that `git status` shows as changed or new. A committed file is not a draft.
4. Runs the repo's own `node_modules/.bin/tsc --noEmit` on the package of each file: the nearest `tsconfig.json`, or each program that a solution-style `tsconfig.json` (`files: []`) references inside the package, such as `tsconfig.lib.json` and `tsconfig.spec.json`. The flags `--composite false --incremental false` keep tsc from reading or writing a `.tsbuildinfo` file.
5. Refuses the stop with `{"decision":"block"}` when an error is in one of the agent's own files. An error in a file that the agent did not write, such as a peer's draft, does not count.

A `tsconfig.json` that cannot be parsed, or that does not hold an object (such as `null`), goes to tsc as it is, so a type error in the agent's own file still refuses the stop.

The hook fails open: when it cannot run, it writes the error to stderr and lets the stop go on. Input that is not an object, or a transcript path that is not text, names no transcript, so the stop goes on with no output. A missing `cwd` means the folder that the hook runs in. When `cwd` is not text and the transcript names a relative path, the stop goes on with no output.

## Limits

- A file that an agent writes through Bash (`sed -i`, a heredoc) is not in the transcript as a write, so the hook does not see it.
- An error that the agent's change causes in a file that it did not write does not count.
- The hook checks only tsc. Lint and format stay with the repo's own hooks.

## Install

The hook reads transcripts through `@deepagents/trajectory`, pinned in `package.json`. Claude Code runs the committed `bundle/compile-guard.mjs`, which holds that package, so the hook reads no `node_modules` and a root `npm install` cannot break it (#7099). Edit `compile-guard.ts`, then `npx nx run compile-guard:build`, and commit the bundle with the source; `npx nx run compile-guard:bundle:check` fails while the bundle is stale, and the pre-push runs it.

The hook ships with the `coding` plugin: [`../hooks.json`](../hooks.json) runs `node "${CLAUDE_PLUGIN_ROOT}/hooks/compile-guard/bundle/compile-guard.mjs"` at `Stop` and at `SubagentStop`, with a 60 s timeout. A machine that registered it before holds a second entry: delete from `~/.claude/settings.json` the `hooks.Stop` and `hooks.SubagentStop` entries whose command runs `hooks/compile-guard/bundle/compile-guard.mjs`. Do it only after both machines that share that file through Syncthing (the Mac and devbox) run coding 1.8.47 or newer and one session has shown the plugin hook running; the order is on agent-backlog #7728.

Then mark each shared checkout in its own `.claude/settings.json`:

```json
{ "env": { "SHARED_CHECKOUT": "1" } }
```

A session reads its settings when it starts.

## Test

```
npx nx run compile-guard:test
```

The tests run the bundle as a child process and use the `tsc` of the workspace root. Set `COMPILE_GUARD_SCRIPT` to run the suite against a scratch copy of the hook.
