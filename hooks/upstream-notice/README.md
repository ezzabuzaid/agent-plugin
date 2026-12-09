# Upstream notice

Many Claude Code sessions work in one shared checkout, on main. A session that starts while the upstream branch has moved on does not know which files a merge will bring in, and edits them into a conflict. This Claude Code SessionStart hook tells the session, at its start, how far its branch is behind its upstream and which files the upstream side changed.

It never pulls. A pull at session start would change files under the live peer sessions of the same checkout. The hook only fetches, which moves the remote-tracking ref and nothing else, and reports. In a repo whose pre-push hook runs `MergeUpstream` (`@zukhruf/git-hooks`), that step merges at push time; elsewhere the merge stays a `git pull`. The hook runs in every repo, so its text names no step.

## What it does

`node notice.ts` reads the SessionStart JSON on stdin and, in its `cwd`:

1. Stops when `cwd` is not in a git work tree, HEAD is on no branch, or the branch has no upstream (`branch.<name>.remote` and `branch.<name>.merge`).
2. Runs `git fetch --quiet --no-write-fetch-head --no-auto-maintenance --no-recurse-submodules <remote> <merge ref>`, killed after 5 s, with `GIT_TERMINAL_PROMPT=0`. With the remote's default refspec, git also updates the branch's remote-tracking ref. A fetch that fails or times out stops the hook. It writes no `FETCH_HEAD` and starts no gc, so a peer's own fetch or merge sees nothing it wrote.
3. Counts `HEAD..@{u}`. At 0 it prints nothing. Otherwise it prints:

```json
{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"main is 2 commits behind origin/main. Incoming files: a.ts, b.ts. Until they are merged, an edit to these files can conflict."}}
```

When the branch also has unpushed commits (`@{u}..HEAD`), the first sentence reads `main has diverged from origin/main: 2 commits behind and 1 unpushed commit ahead.` The files are `git diff --name-only --no-renames HEAD...@{u}`: what the upstream side changed since the merge base, a renamed file under both paths, at most 20 names and then `(+K more)`.

The hook exits 0 on every path. An unexpected error writes `upstream-notice: <message>` to stderr.

## Install

Run this once:

```
sh <repo>/hooks/upstream-notice/install.sh
```

It adds this entry to `hooks.SessionStart` in `~/.claude/settings.json`, with the path of its own folder, and keeps every other setting. Run again, it finds the entry by its command and adds nothing.

```json
{
  "matcher": "startup|resume",
  "hooks": [{ "type": "command", "command": "node '<repo>/hooks/upstream-notice/notice.ts'", "timeout": 15 }]
}
```

Undo: delete that entry from `~/.claude/settings.json`.

## Test

```
npx nx run upstream-notice:test
```

The tests run `node notice.ts` against real repos in a temporary folder (a bare remote and two clones), with a `HOME` and a git config of their own, and run `install.sh` against a temporary `HOME`.
