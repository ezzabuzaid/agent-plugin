// File reads shared by the named agents' checks. No package import, so each
// agent's check-report bundle stays small.
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';

// The errno string of a failed fs call, or the exit code of a failed execFile.
export const codeOf = (error: unknown): unknown =>
  Error.isError(error) && 'code' in error ? error.code : undefined;

export const expandHome = (path: string) =>
  path === '~' || path.startsWith('~/') ? `${homedir()}${path.slice(1)}` : path;

export async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    const code = codeOf(error);
    if (code === 'ENOENT' || code === 'EISDIR' || code === 'ENOTDIR')
      return undefined;
    throw error;
  }
}
