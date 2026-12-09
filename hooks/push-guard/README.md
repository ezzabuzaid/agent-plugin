# Push guard

git 2.54 runs `hook.sh` as a user-level `pre-push` config hook (`hook.<name>.event` and `hook.<name>.command`, git-hook(1)). It runs beside a repo's own pre-push hook (husky's `core.hooksPath` too), and inside scripts, since git itself runs it. For each ref a push updates, git gives `<local ref> <local sha> <remote ref> <remote sha>`; the local ref is the source the push named. A refused push fails before git sends anything. The hook has two rules.

## 1. The work address reaches only work remotes

Ezz, 2026-12-08: the work address is for work repos only. Months of personal commits had gone to GitHub with it, from a global `user.email` that was the work address, and history rewritten off a remote comes back with the next merge pull from a checkout that still holds it.

For every push, a human's too, it refuses a ref whose new commits have the work address as author or committer, unless the remote's URL contains one of the work remotes. The new commits are those after the remote's tip; for a new branch, those that no ref of that remote holds; when the remote's tip is not in the local repo (a push that has not fetched), the ref's whole history.

Both values live in your git config, since this repo is public. Without `push-guard.workEmail`, the rule checks nothing:

```
git config --global push-guard.workEmail <work address>
git config --global --add push-guard.workRemote <part of a work remote's URL, such as dev.azure.com/Company>
```

## 2. An agent pushes whole branches

Ezz, 2026-11-30: _"I don't want the agent to specify commits to push. I want them to push everything regardless if the commits belong to another session."_ A rule in words did not hold: in the 30 days before, agents pushed a chosen commit (`git push origin <sha>:main`) 216 times in 31 sessions, while a memory already said to push all of main.

For a push to a branch (`refs/heads/<branch>`), it allows:

- the branch itself: `git push origin main` names `refs/heads/main`;
- `HEAD`, while HEAD is that branch: `git push origin HEAD:main` on main;
- a delete, which pushes no commit.

It refuses every other source (a sha, `HEAD~1`, a detached HEAD, another branch) with a message that names the push to run instead.

This rule checks nothing:

- when `CLAUDE_CODE_SESSION_ID` is not set (a human push);
- in a repo under the real path of `$TMPDIR` (default `/tmp`) or of Claude Code's scratchpad root `/tmp/claude-<uid>`: a test suite's fixture repos push chosen commits on purpose.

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
npx nx run push-guard:test
```
