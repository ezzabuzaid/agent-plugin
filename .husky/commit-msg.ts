#!/usr/bin/env node
// .husky/commit-msg is a link to this file.
import { NxReleaseScope, commitMsg } from '@zukhruf/git-hooks';

await commitMsg([new NxReleaseScope()]);
