# Upstream notice

Many Claude Code sessions work in one shared checkout, on main. A session that starts while the upstream branch has moved on does not know which files a merge will bring in, and edits them into a conflict. This Claude Code SessionStart hook tells the session, at its start, how far its branch is behind its upstream and which files the upstream side changed.

It never pulls. A pull at session start would change files under the live peer sessions of the same checkout. The hook only fetches, which moves the remote-tracking ref and nothing else, and reports. In a repo whose pre-push hook runs `MergeUpstream` (`@zukhruf/git-hooks`), that step merges at push time; elsewhere the merge stays a `git pull`. The hook runs in every repo, so its text names no step.

## What it does

`node notice.ts` reads the SessionStart JSON on stdin and, in its `cwd`:

1. Stops when `cwd` is not in a git work tree, HEAD is on no branch, or the branch has no upstream (`branch.<name>.remote` and `branch.<name>.merge`).
2. Runs `git fetch --quiet --no-write-fetch-head --no-auto-maintenance --no-recurse-submodules <remote> <merge ref>`, killed after 5 s, with `GIT_TERMINAL_PROMPT=0`. With the remote's default refspec, git also updates the branch's remote-tracking ref. A fetch that fails or times out stops the hook. It writes no `FETCH_HEAD` and starts no gc, so a peer's own fetch or merge sees nothing it wrote.
3. Checks whether the upstream was rewritten under this checkout, before it counts anything (the notice for that case is below). Then it counts `HEAD..@{u}`. At 0 it prints nothing. Otherwise it prints:

```json
{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"main is 2 commits behind origin/main. Incoming files: a.ts, b.ts. Until they are merged, an edit to these files can conflict."}}
```

When the branch also has unpushed commits (`@{u}..HEAD`), the first sentence reads `main has diverged from origin/main: 2 commits behind and 1 unpushed commit ahead.` The files are `git diff --name-only --no-renames HEAD...@{u}`: what the upstream side changed since the merge base, a renamed file under both paths, at most 20 names and then `(+K more)`.

When the upstream was rewritten under this checkout, the notice is instead `origin/main was rewritten: this checkout holds the old history. Move it onto origin/main before you work; a merge would bring the old history back.` That is when HEAD and the upstream share no commit, when HEAD still holds a commit that the upstream held before (the reflog of `refs/remotes/origin/main`) and dropped, as a squash or a rewind does, or, without a reflog, when a local and an upstream commit are twins: the same patch, author date, committer date and message (see "Copied code"). It says so even when the branch is not behind.

The hook exits 0 on every path. An unexpected error writes `upstream-notice: <message>` to stderr.

## Where it runs

The hook ships with the `coding` plugin: a machine that has the plugin runs it. [`../hooks/hooks.json`](../hooks/hooks.json) registers it for `SessionStart` with the matcher `startup|resume` and a 15 s timeout, as `node "${CLAUDE_PLUGIN_ROOT}/upstream-notice/notice.ts"`. It imports only Node built-ins and Node strips its types, so the plugin cache runs this source as is.

A machine that ran the old `install.sh` holds a second entry: delete the `hooks.SessionStart` entry whose command runs `hooks/upstream-notice/notice.ts` from `~/.claude/settings.json`.

## Test

```
npx nx run upstream-notice:test
```

The tests run `node notice.ts` against real repos in a temporary folder (a bare remote and two clones), with a `HOME` and a git config of their own.

## Copied code

**Is the upstream a rewrite of what this checkout holds.** Copied from zukhruf `packages/git-hooks/src/branch-commit.ts` (`mergeUpstream`, `droppedCommits`, `rewrittenTwins`; ADR 0008, zukhruf 87066698), the second place of this rule (#7700).

- Same: no merge base is a rewrite; a commit that an earlier value of the remote-tracking ref held (its reflog), that HEAD holds and the upstream no longer does, is a rewrite, checked before the behind count; without a reflog, a local and an upstream commit with the same patch (`--cherry-mark` `=`), author date, committer date and message are rewritten twins.
- Differs: this hook only reads and tells the session; the step refuses the push. The step reads the tracking ref's value from before its own fetch too; this hook's fetch writes that value into the reflog.
- Until a third place needs it, a fix in one copy goes into the other, and the commit names both files.
