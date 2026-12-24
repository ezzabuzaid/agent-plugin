// The one way the named agents' checks run git. No package import, so each
// agent's check-report bundle stays small.
import { execFile } from 'node:child_process';

/**
 * What `git <args>` writes to stdout. It rejects with execFile's own error,
 * whose `code` is git's exit code (see codeOf in files.ts).
 */
export function git(args: string[], cwd?: string): Promise<string> {
  return new Promise((done, fail) => {
    execFile('git', args, { cwd }, (error: Error | null, stdout) => {
      if (error === null) done(stdout);
      else fail(error);
    });
  });
}
