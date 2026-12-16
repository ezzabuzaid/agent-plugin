// Which writes a read-only named agent may make: only files git cannot commit.
import { execFile } from 'node:child_process';
import { realpath, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { promisify } from 'node:util';

import { codeOf } from './files.ts';

export const WRITES = new Set(['Edit', 'Write', 'NotebookEdit']);

const git = promisify(execFile);

/** Whether `path` is a folder; false when nothing is there. */
export async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    const code = codeOf(error);
    if (code === 'ENOENT' || code === 'ENOTDIR') return false;
    throw error;
  }
}

// Whether `folder` is the top of a work tree: check-ignore from its parent
// cannot see it (128 outside any work tree), so git runs from the folder.
async function workTreeRoot(folder: string): Promise<boolean> {
  try {
    const { stdout } = await git('git', [
      '-C',
      folder,
      'rev-parse',
      '--show-toplevel',
    ]);
    return stdout.trim() === (await realpath(folder));
  } catch (error) {
    if (codeOf(error) === 128) return false;
    throw error;
  }
}

/**
 * A path git could commit: a work tree's top folder, or a path inside a work
 * tree and not ignored there. A new file's folder may not exist yet, so git
 * runs from its nearest existing ancestor; check-ignore exits 0 for an
 * ignored path, 1 for a path git would commit and 128 outside any work tree.
 */
export async function committable(path: string): Promise<boolean> {
  if ((await isFolder(path)) && (await workTreeRoot(path))) return true;
  let folder = dirname(path);
  while (!(await isFolder(folder))) {
    if (dirname(folder) === folder) return false;
    folder = dirname(folder);
  }
  try {
    await git('git', ['-C', folder, 'check-ignore', '-q', '--', path]);
    return false;
  } catch (error) {
    const code = codeOf(error);
    if (code === 1) return true;
    if (code === 128) return false;
    throw error;
  }
}
