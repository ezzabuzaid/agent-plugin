import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { basename, dirname } from 'node:path';

import type { GitRepository } from '../domain/backlog-item.ts';

export class GitRepositoryRequiredError extends Error {
  constructor() {
    super('This command must run inside a Git repository.');
    this.name = 'GitRepositoryRequiredError';
  }
}

export function resolveCurrentGitRepository(
  directory: string = process.cwd(),
): GitRepository {
  try {
    const gitCommonDirectory = resolveGitCommonDirectory(directory);

    return {
      name: basename(dirname(gitCommonDirectory)),
      gitCommonDirectory,
    };
  } catch {
    throw new GitRepositoryRequiredError();
  }
}

function resolveGitCommonDirectory(directory: string): string {
  return resolveGitPath(directory, [
    'rev-parse',
    '--path-format=absolute',
    '--git-common-dir',
  ]);
}

function resolveGitPath(directory: string, args: string[]): string {
  return realpathSync(runGit(directory, args));
}

function runGit(directory: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd: directory,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}
