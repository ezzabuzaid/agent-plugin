#!/bin/bash
# The guest side of one implementer-eval run (implement.ts), in a fresh microVM:
# copy the read-only fixture repo to /work/repo, install it (the key's setup),
# run the `claude -p …` command this script is given as its arguments from /work
# (so dontAsk lets it write the repo, the report and its scratch), save the
# agent's change, copy the hidden tests in over the repo's and run the key's test.
# Its stdout is claude's JSON alone; everything else goes to files in $OUT.
# Env: FIXTURE (holds repo/ and hidden/), OUT (writable), SETUP, TEST.
set -uo pipefail

cp -R "$FIXTURE/repo" /work/repo
mkdir -p /work/report /work/scratch
if ! (eval "$SETUP") </dev/null >"$OUT/setup.log" 2>&1; then
  echo "setup failed: see $OUT/setup.log" >&2
  exit 97
fi

cd /work
"$@"
echo $? >"$OUT/claude.exit"

# The agent's change, untracked files included, before the hidden tests land.
git -C /work/repo status --porcelain >"$OUT/status.txt"
{
  git -C /work/repo diff
  git -C /work/repo ls-files --others --exclude-standard -z |
    while IFS= read -r -d '' path; do
      git -C /work/repo diff --no-index -- /dev/null "$path"
    done
} >"$OUT/diff.patch"
mkdir -p "$OUT/report"
cp -R /work/report/. "$OUT/report/"

cp -R "$FIXTURE/hidden/." /work/repo/
(eval "$TEST") </dev/null >"$OUT/test.log" 2>&1
echo $? >"$OUT/test.exit"
exit 0
