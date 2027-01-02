#!/usr/bin/env node
// .husky/pre-push is a link to this file. MergeUpstream runs first: when
// origin/main has commits that main lacks, it merges them as git pull does and
// stops the push once, so no agent pulls (zukhruf git-hooks ADR 0008).
// NewestRelease runs next: when npm has a newer @zukhruf, @eltjs or @testrig
// release, it commits the bump of every pin and lockfile and stops the push
// once, so the next push builds against it (zukhruf git-hooks ADR 0007). The
// scopes move in one commit, as @eltjs asks for @zukhruf with `^` ranges and an old @eltjs
// can break under a new @zukhruf. Build builds each pushed commit in its own
// snapshot, never the working tree. It sets NODE_ENV=production for the tools,
// so a shell that sets another value builds the same.
import {
  Build,
  MergeUpstream,
  NewestRelease,
  prePush,
} from '@zukhruf/git-hooks';

await prePush([
  new MergeUpstream(),
  new NewestRelease({ scopes: ['@zukhruf', '@eltjs', '@testrig'] }),
  // A step of its own, before the build: a `build` task writes the bundles in the
  // snapshot, so a `bundle:check` that runs after it finds a stale one fresh.
  new Build({ targets: ['bundle:check'] }),
  // This repo has no CI, so the push is the only gate that runs the tests (Ezz, 2026-12-04,
  // zukhruf #7232).
  new Build({
    targets: [
      'lint',
      'typecheck',
      'build',
      'test',
      'api-report',
      'skill:check',
      'catalog:check',
    ],
  }),
]);
