#!/bin/sh
# The push guard (README.md). git 2.54 runs it as a user-level pre-push config
# hook: "$1" is the remote's name, "$2" its URL, and stdin holds a
# "<local ref> <local sha> <remote ref> <remote sha>" line for each ref the push
# updates (githooks(5)). It has two rules.

updates=$(cat)
status=0

# 1. The work address reaches only the work remotes, on every push, a human's
# too (Ezz, 2026-12-08: the work address is for work repos only). Both values
# live in the user's git config, not here, since this repo is public.
work_email=$(git config --get push-guard.workEmail)
if [ -n "$work_email" ]; then
	work_remotes=$(git config --get-all push-guard.workRemote)
	to_work=0
	for remote in $work_remotes; do
		case "$2" in *"$remote"*) to_work=1 ;; esac
	done
	if [ "$to_work" = 0 ]; then
		while read -r local_ref local_sha remote_ref remote_sha; do
			# A delete pushes no commit.
			case "$local_sha" in *[!0]*) ;; *) continue ;; esac
			# The commits this push sends. When the remote's tip is not here (a push
			# that has not fetched), all of the ref's history.
			case "$remote_sha" in
			*[!0]*)
				if git cat-file -e "$remote_sha^{commit}" 2>/dev/null; then
					range="$remote_sha..$local_sha"
				else
					range=$local_sha
				fi
				;;
			*) range="$local_sha --not --remotes=$1" ;;
			esac
			# shellcheck disable=SC2086 # $range holds a revision list.
			if git log --format='%ae%n%ce' $range | grep -qixF "$work_email"; then
				echo "push-guard: $local_ref carries commits by $work_email, which goes only to remotes that match: $(echo $work_remotes). Rewrite their author and committer to your own address (git filter-repo --mailmap), or push to a work remote (Ezz, 2026-12-08)." >&2
				status=1
			fi
		done <<EOF
$updates
EOF
	fi
fi

# 2. An agent pushes whole branches, never a chosen commit: Ezz, 2026-11-30, "I
# don't want the agent to specify commits to push. I want them to push
# everything regardless if the commits belong to another session." A push of
# the branch itself names it as the local ref (refs/heads/main), or as HEAD
# while HEAD is that branch; a chosen commit names a sha, HEAD~1 or a detached
# HEAD instead.

# A human push.
[ -n "$CLAUDE_CODE_SESSION_ID" ] || exit $status

# A test suite's fixture repo (copied from ../session-ledger/hook.sh; see README).
here=$(pwd -P)
for temp in "${TMPDIR:-/tmp}" "/tmp/claude-$(id -u)"; do
	real=$(cd "$temp" 2>/dev/null && pwd -P) || continue
	case "$here/" in "$real"/*) exit $status ;; esac
done

head=$(git symbolic-ref -q HEAD)
while read -r local_ref local_sha remote_ref remote_sha; do
	case "$remote_ref" in refs/heads/*) ;; *) continue ;; esac
	# A delete pushes no commit.
	case "$local_sha" in *[!0]*) ;; *) continue ;; esac
	[ "$local_ref" = "$remote_ref" ] && continue
	[ "$local_ref" = HEAD ] && [ "$head" = "$remote_ref" ] && continue
	branch=${remote_ref#refs/heads/}
	echo "push-guard: this pushes a chosen commit ($local_ref) to $remote_ref. Push everything: git push origin $branch. Every local commit ships, whoever made it, and no owner is asked first (Ezz, 2026-11-30)." >&2
	status=1
done <<EOF
$updates
EOF
exit $status
