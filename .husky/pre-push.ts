#!/usr/bin/env node
// .husky/pre-push is a link to this file. NewestRelease runs first: when npm has
// a newer @zukhruf release, it commits the bump of every pin and lockfile and
// stops the push once, so the next push builds against it (zukhruf git-hooks
// ADR 0007). Build builds each pushed commit in its own snapshot, never the
// working tree. NODE_ENV is set for the tools, so a shell that sets another
// value builds the same.
import { Build, NewestRelease, prePush } from '@zukhruf/git-hooks';

await prePush([
  new NewestRelease({ scope: '@zukhruf' }),
  new Build({ env: { NODE_ENV: 'production' } }),
]);
