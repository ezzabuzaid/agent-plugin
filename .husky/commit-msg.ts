#!/usr/bin/env node
// .husky/commit-msg is a link to this file.
import {
  ConsumerItems,
  FixTest,
  NoAttributionTrailer,
  NoBreakingChange,
  NxReleaseScope,
  ReleaseType,
  commitMsg,
} from '@zukhruf/git-hooks';

await commitMsg([
  new NxReleaseScope(),
  new NoBreakingChange(),
  new NoAttributionTrailer(),
  new ReleaseType(),
  new FixTest(),
  new ConsumerItems(),
]);
