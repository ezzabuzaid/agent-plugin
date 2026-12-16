#!/usr/bin/env node
// .husky/pre-push is a link to this file. MergeUpstream runs first: when
// origin/main has commits that main lacks, it merges them as git pull does and
// stops the push once, so no agent pulls (zukhruf git-hooks ADR 0008).
// NewestRelease runs next: when npm has a newer @zukhruf release, it commits the bump of every pin and lockfile and
// stops the push once, so the next push builds against it (zukhruf git-hooks
// ADR 0007). Build builds each pushed commit in its own snapshot, never the
// working tree. NODE_ENV is set for the tools, so a shell that sets another
// value builds the same.
import {
  Build,
  MergeUpstream,
  NewestRelease,
  prePush,
} from '@zukhruf/git-hooks';

await prePush([
  new MergeUpstream(),
  new NewestRelease({ scope: '@zukhruf' }),
  // This repo has no CI, so the push is the only gate that runs the tests (Ezz, 2026-12-04,
  // zukhruf #7232).
  new Build({
    targets: ['build', 'test', 'api-report', 'skill:check'],
    env: { NODE_ENV: 'production' },
  }),
]);
