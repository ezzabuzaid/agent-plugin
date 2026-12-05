# Memory sync

Claude Code's memories and setup (`~/.claude` and `~/.agents`), and every agent's sessions, are shared between the Mac and devbox by Syncthing, with a copy on each machine (machines repo, `modules/syncthing.nix`). A session that starts right after the other machine changed a memory could read the old version, and when both machines change one file before they sync, Syncthing keeps the other machine's version beside it as a `*.sync-conflict-*` copy that nothing reads. This hook makes a session start from the latest memories and merges the conflict copies of `MEMORY.md`.

## What it does

At `SessionStart`, `memory-sync.ts` (run from its bundle, see Install):

1. Finds Syncthing's REST API in its `config.xml`: `~/.config/syncthing` (the NixOS service), `~/Library/Application Support/Syncthing` (Homebrew on macOS) or `~/.local/state/syncthing` (Syncthing 2's default on Linux). A machine without one gets no output.
2. Waits until Syncthing needs no memory or setup file from a connected device, for 10 s at most. It reads each folder's needed files from `/rest/db/need`, page by page. That list also names each folder on the way to a needed file; a folder holds no content of its own, so only files are waited for, deleted ones included. The other machine's live sessions write to their files all the time, so the hook never waits for a session file: any file of a folder other than `~/.claude` and `~/.agents` (such as `~/.codex/sessions` and `~/.dsh/sessions`), and in `~/.claude` everything in `projects/<dir>/` but `memory/` (transcripts, session folders, the sessions index), `file-history/` and `tasks/`. Every other file of `~/.claude`, and every file of `~/.agents`, is a memory or setup file. When no device it shares with is connected, it says at once that memories may be stale. When Syncthing does not answer, or memory and setup files are still needed at 10 s, it says so, with how many each folder still needs.
3. Merges each `~/.claude/projects/*/memory/MEMORY.sync-conflict-*.md` into the `MEMORY.md` beside it, in name order (date and time): it adds the lines the index lacks, deletes the copy and reports the added lines. `MEMORY.md` holds one line per memory, so adding lines loses nothing.

It writes `{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":…}}`, or nothing when there is nothing to say.

## Limits

- A conflict copy of any other file (a topic file, `settings.json`, a skill) is left as Syncthing keeps it: the newest version wins and the other stays beside it as `*.sync-conflict-*`. No session merges it (Ezz, 2026-12-04: no AI in conflict handling, and the same repo never runs on both machines, so such a conflict is rare).
- While Syncthing is down the hook cannot wait. It still merges the `MEMORY.md` copies already on disk.

## Install

Claude Code runs the committed `bundle/memory-sync.mjs`, which holds zod, so the hook reads no `node_modules` and a root `npm install` cannot break it (#7099). Edit `memory-sync.ts`, then `npx nx run memory-sync:build`, and commit the bundle with the source; a test fails while the bundle is stale. Add this to the `SessionStart` hooks of `~/.claude/settings.json`, which Syncthing shares, so both machines run it:

```json
{
  "hooks": [
    {
      "type": "command",
      "command": "node /Users/ezzabuzaid/Desktop/January/agent-plugin/hooks/memory-sync/bundle/memory-sync.mjs",
      "timeout": 15
    }
  ]
}
```
