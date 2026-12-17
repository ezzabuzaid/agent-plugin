# Session ledger

Housekeeping must know each commit and each push of a session. Before this folder, close-check found them in the output of the session's commands, and each new way to run git (a redirected push, a prefixed log line) needed a new parser. Here git itself records each commit and each tracking-ref update, at the moment it makes it, in a ledger of the session.

## What it records

git 2.54 runs `hook.sh` as two user-level config hooks (`hook.<name>.command` and `hook.<name>.event`, git-hook(1)), and `hook.sh` starts `node ledger.ts` when there is something to record. When `CLAUDE_CODE_SESSION_ID` is set (subagents get the id of their parent session), the ledger appends one JSON line per fact to `ledger/<session id>.jsonl` in Claude Code's config folder (`$CLAUDE_CONFIG_DIR`, else `~/.claude`, which `hook.sh` passes to `ledger.ts` as its third argument; a copy of `@deepagents/trajectory`'s `claudeCodeRoot`, C20 in [`docs/copied-code.md`](../../../../docs/copied-code.md)), in one append write:

| Event | Line |
| --- | --- |
| `post-commit` | `{"session":"<id>","kind":"commit","repo":"<top level>","sha":"<HEAD>","ref":"refs/heads/main","at":"<ISO time>"}`; `ref` is `null` on a detached HEAD |
| `reference-transaction`, state `committed` | `{"session":"<id>","kind":"ref","repo":"<top level>","ref":"refs/remotes/origin/main","new":"<sha>","by":"push","at":"<ISO time>"}`, one line for each updated ref under `refs/remotes/` |

`by` is `push`, `fetch` or `unknown`. git gives the reason for a ref update only in the reflog entry, which it writes in the same transaction, before the `committed` hook runs. A push writes `update by push` (git `transport.c`, `update_tracking_ref`). A fetch writes `<action>: <fast-forward|storing head|...>` (git `builtin/fetch.c`), so a pull, a clone and a remote update are `fetch` too. A repo with `core.logAllRefUpdates=false` has no reflog entry, and its lines are `unknown`. `GIT_REFLOG_ACTION` does not help: git push and git fetch do not set it (only pull does).

The ledger writes nothing:

- when `CLAUDE_CODE_SESSION_ID` is not set (a human commit or push);
- for a repo in a temp folder: under the real path of `$TMPDIR` (default `/tmp`) or of Claude Code's scratchpad root `/tmp/claude-<uid>` (so the rest of `/tmp` is recorded when `$TMPDIR` names another folder). A test suite that an agent runs passes the agent's session id to git, and its fixture repos and bare remotes live there and are gone after the run;
- in a bare repository (the receive-pack of a local bare remote runs the same user-level hook);
- for a ref outside `refs/remotes/`, a symbolic ref (`refs/remotes/origin/HEAD`), or a deleted ref (all-zero new value);
- for a rejected push, because git moves no tracking ref.

Each hook exits 0, also on an error (it then writes `ledger: <message>` to stderr). git ignores the exit of `post-commit` and of `reference-transaction` in state `committed` (githooks(5)), so the ledger never blocks git.

## Install

The personal plugin installs it: at each session start, [`../installer/install.ts`](../installer/README.md) copies `hook.sh` and `ledger.ts` into the plugin's data folder and registers the two hooks in your global git config, with the path of that copy:

```
hook.session-ledger-commit.event post-commit
hook.session-ledger-commit.command sh '<data>/git-hooks/<hash>/session-ledger/hook.sh' post-commit
hook.session-ledger-ref.event reference-transaction
hook.session-ledger-ref.command sh '<data>/git-hooks/<hash>/session-ledger/hook.sh' reference-transaction
```

It writes the install time (ISO 8601, UTC, one line) to `ledger/installed-at` in the same config folder when the two hooks were not registered before, or the marker holds no time; a move of the registration to a new copy keeps it. The ledger records every commit and every push of each session that began after `installed-at`, while both hooks stay registered. For a session that began before it, a missing line does not mean that the session made no commit or push.

git runs a config hook through the shell and appends the hook's arguments as `"$@"`, so for `reference-transaction` the state is `$2` of `hook.sh`. A node start takes 100 to 200 ms under load; `hook.sh` starts node only for `post-commit`, and for `reference-transaction` only in state `committed` (git runs it also in `preparing` and `prepared`) with a stdin line under `refs/remotes/`, which it passes on to node unchanged. So a commit starts node once, and the update of its branch none. A human commit or a commit in the temp folder starts no node.

Undo (the next session start of the personal plugin registers them again):

```
git config --global --remove-section hook.session-ledger-commit
git config --global --remove-section hook.session-ledger-ref
rm "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/ledger/installed-at"
```

## Limits

- A ref update that a tool other than git push or git fetch makes under `refs/remotes/` (for example `git update-ref`) is labelled `fetch`, from its reflog message.
- When two processes update the same tracking ref at once, the reflog entry that the hook reads can be the other one's.
- A deleted remote branch is not recorded.
- A repo under the real path of `$TMPDIR` (default `/tmp`) or of Claude Code's scratchpad root `/tmp/claude-<uid>` (`/private/tmp/claude-<uid>` on macOS) is not recorded. With `$TMPDIR` set elsewhere, a repo in the rest of `/tmp` is recorded.

## Test

```
npx nx run session-ledger:test
```

The tests run real git with a temporary `HOME` and `GIT_CONFIG_GLOBAL` that registers this folder's `hook.sh` as the installer registers its copy, an `installed-at`, a `TMPDIR` of their own, a `node` on `PATH` that logs each start, and a temporary bare remote. They do not read your git config, your session id or your `CLAUDE_CONFIG_DIR`. The fixtures live in the runner's temp folder, so the tests need one outside `/tmp` (macOS gives `/var/folders/...`); on a runner whose temp folder is `/tmp` the hook skips every fixture.
