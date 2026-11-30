# Push guard

Ezz, 2026-11-30: _"I don't want the agent to specify commits to push. I want them to push everything regardless if the commits belong to another session."_ A rule in words did not hold: in the 30 days before, agents pushed a chosen commit (`git push origin <sha>:main`) 216 times in 31 sessions, while a memory already said to push all of main.

## What it refuses

git 2.54 runs `hook.sh` as a user-level `pre-push` config hook (`hook.<name>.event` and `hook.<name>.command`, git-hook(1)). It runs beside a repo's own pre-push hook (husky's `core.hooksPath` too), and inside scripts, since git itself runs it. For each ref a push updates, git gives `<local ref> <local sha> <remote ref> <remote sha>`; the local ref is the source the push named.

For a push to a branch (`refs/heads/<branch>`), it allows:

- the branch itself: `git push origin main` names `refs/heads/main`;
- `HEAD`, while HEAD is that branch: `git push origin HEAD:main` on main;
- a delete, which pushes no commit.

It refuses every other source (a sha, `HEAD~1`, a detached HEAD, another branch) with a message that names the push to run instead, and the push fails before git sends anything.

It checks nothing:

- when `CLAUDE_CODE_SESSION_ID` is not set (a human push);
- in a repo under the real path of `$TMPDIR` (default `/tmp`) or of `/tmp`: a test suite's fixture repos push chosen commits on purpose.

## Install

```
sh <repo>/hooks/push-guard/install.sh
```

It registers the hook in your global git config, with the path of its own folder:

```
hook.push-guard.event pre-push
hook.push-guard.command sh '<repo>/hooks/push-guard/hook.sh'
```

Undo: `git config --global --remove-section hook.push-guard`.

## Copied from the session ledger

The temp-folder skip in `hook.sh` and the shape of `install.sh` are copies of `../session-ledger/hook.sh` and `../session-ledger/install.sh` (strike 2 of the Rule of Three). Mirror a fix to either in both, and name both files in the commit; extract them when a third hook needs them (agent-backlog item filed with this folder).

## Test

```
npm install --prefix hooks/push-guard
npm test --prefix hooks/push-guard
```
