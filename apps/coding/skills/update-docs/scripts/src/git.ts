import { execFile } from 'node:child_process';

export class GitFailed extends Error {
  override name = 'GitFailed';
  readonly exitCode: number;

  constructor(args: readonly string[], exitCode: number, stderr: string) {
    super(`git ${args.join(' ')} exited ${exitCode}: ${stderr.trim()}`);
    this.exitCode = exitCode;
  }
}

/** The environment each child process of the tool gets. */
export type Variables = Readonly<Record<string, string | undefined>>;

/** One git working tree, read through the git command line. */
export class Git {
  readonly directory: string;
  readonly #variables: Variables;

  constructor(directory: string, variables: Variables) {
    this.directory = directory;
    this.#variables = variables;
  }

  /** Another git working tree, run with the same environment. */
  at(directory: string): Git {
    return new Git(directory, this.#variables);
  }

  async run(args: readonly string[]): Promise<string> {
    const ended = Promise.withResolvers<string>();
    execFile(
      'git',
      ['-C', this.directory, ...args],
      {
        encoding: 'utf8',
        env: this.#variables,
        maxBuffer: 512 * 1024 * 1024,
      },
      settle(args, ended),
    );
    return await ended.promise;
  }

  /** Output that may not be text, such as a blob. */
  async bytes(args: readonly string[]): Promise<Buffer> {
    const ended = Promise.withResolvers<Buffer>();
    execFile(
      'git',
      ['-C', this.directory, ...args],
      {
        encoding: 'buffer',
        env: this.#variables,
        maxBuffer: 512 * 1024 * 1024,
      },
      settle(args, ended),
    );
    return await ended.promise;
  }

  /** git grep exits 1 when nothing matches: that is an empty result. */
  async grep(args: readonly string[]): Promise<string> {
    try {
      return await this.run(['grep', ...args]);
    } catch (error) {
      if (error instanceof GitFailed && error.exitCode === 1) {
        return '';
      }
      throw error;
    }
  }
}

/**
 * The callback of an execFile of git: a git that exited with a code rejects
 * with GitFailed, and one that did not start or was ended with execFile's own
 * error, which holds the output as promisify(execFile) gives it.
 */
function settle<Output extends string | Buffer>(
  args: readonly string[],
  { resolve, reject }: PromiseWithResolvers<Output>,
) {
  return (error: Error | null, stdout: Output, stderr: Output): void => {
    if (error === null) {
      resolve(stdout);
    } else if ('code' in error && typeof error.code === 'number') {
      reject(new GitFailed(args, error.code, String(stderr)));
    } else {
      reject(Object.assign(error, { stdout, stderr }));
    }
  };
}
