// How the tests run a program to its end: git, and the agents' check-report.
import { execFile } from 'node:child_process';

interface RunOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}

interface Ended {
  code: number;
  stdout: string;
  stderr: string;
}

/** Any exit code is a value; it rejects when the program did not start or a signal ended it. */
export function runToEnd(
  file: string,
  args: string[],
  options: RunOptions = {},
): Promise<Ended> {
  return new Promise((done, fail) => {
    execFile(file, args, options, (error: Error | null, stdout, stderr) => {
      if (error === null) done({ code: 0, stdout, stderr });
      else if ('code' in error && typeof error.code === 'number')
        done({ code: error.code, stdout, stderr });
      else fail(error);
    });
  });
}

/** A run that must exit with 0. */
export async function run(
  file: string,
  args: string[],
  options: RunOptions = {},
): Promise<Ended> {
  const ended = await runToEnd(file, args, options);
  if (ended.code !== 0)
    throw new Error(
      `${file} ${args.join(' ')} exited with ${ended.code}: ${ended.stderr}`,
    );
  return ended;
}
