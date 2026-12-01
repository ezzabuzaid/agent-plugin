import { execFile } from 'node:child_process';
import { dirname } from 'node:path';
import { promisify } from 'node:util';

import type { CheckResult } from './npm-registry.ts';

const run = promisify(execFile);

/** Reads the uncommitted files of a repository's main checkout. */
export class GitWorkingTree {
  /** Whether the checkout has no uncommitted file that matches the glob. */
  async checkClean(
    gitCommonDirectory: string,
    glob: string,
  ): Promise<CheckResult> {
    const checkout = dirname(gitCommonDirectory);
    try {
      // --git-dir keeps git from walking up to a parent repository when the
      // checkout lost its .git folder.
      const { stdout } = await run(
        'git',
        [
          '--git-dir',
          gitCommonDirectory,
          '--work-tree',
          checkout,
          'status',
          '--porcelain',
          '--',
          `:(glob)${glob}`,
        ],
        { cwd: checkout, encoding: 'utf8' },
      );
      const files = stdout.split('\n').filter(Boolean);
      return files.length === 0
        ? { state: 'met', detail: `No uncommitted file matches ${glob}` }
        : {
            state: 'not-met',
            detail: `${files.length} uncommitted ${files.length === 1 ? 'file matches' : 'files match'} ${glob}`,
          };
    } catch (error) {
      return {
        state: 'unknown',
        detail: `git status in ${checkout}: ${Error.isError(error) ? error.message : String(error)}`,
      };
    }
  }
}
