#!/bin/sh
# The push guard (README.md). git 2.54 runs it as a user-level pre-push config
# hook, with "<local ref> <local sha> <remote ref> <remote sha>" lines on stdin
# for each ref the push updates (githooks(5)). It refuses an agent's push of a
# chosen commit to a branch: Ezz, 2026-11-30, "I don't want the agent to specify
# commits to push. I want them to push everything regardless if the commits
# belong to another session." A push of the branch itself names it as the local
# ref (refs/heads/main), or as HEAD while HEAD is that branch; a chosen commit
# names a sha, HEAD~1 or a detached HEAD instead.

# A human push.
[ -n "$CLAUDE_CODE_SESSION_ID" ] || exit 0

# A test suite's fixture repo (copied from ../session-ledger/hook.sh; see README).
here=$(pwd -P)
for temp in "${TMPDIR:-/tmp}" "/tmp/claude-$(id -u)"; do
	real=$(cd "$temp" 2>/dev/null && pwd -P) || continue
	case "$here/" in "$real"/*) exit 0 ;; esac
done

head=$(git symbolic-ref -q HEAD)
status=0
while read -r local_ref local_sha remote_ref remote_sha; do
	case "$remote_ref" in refs/heads/*) ;; *) continue ;; esac
	# A delete pushes no commit.
	case "$local_sha" in *[!0]*) ;; *) continue ;; esac
	[ "$local_ref" = "$remote_ref" ] && continue
	[ "$local_ref" = HEAD ] && [ "$head" = "$remote_ref" ] && continue
	branch=${remote_ref#refs/heads/}
	echo "push-guard: this pushes a chosen commit ($local_ref) to $remote_ref. Push everything: git push origin $branch. Every local commit ships, whoever made it, and no owner is asked first (Ezz, 2026-11-30)." >&2
	status=1
done
exit $status
