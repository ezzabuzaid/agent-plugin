import type { Dirent, Stats } from 'node:fs';
import { lstat, opendir, readlink, stat } from 'node:fs/promises';
import { constants } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';

import { ErrGroup } from '@zukhruf/async';
import { isErrno } from '@zukhruf/fs';

import { coremlBundles } from './formats/coreml.ts';
import {
  ambiguousExtensions,
  ambiguousLeastBytes,
  hasModelExtension,
} from './formats/registry.ts';
import type { WalkEvent } from './walk-events.ts';

/**
 * Folders read at once. Each read is one fs call at a time, so each holds at most one libuv pool thread; the probe
 * starts the walker with UV_THREADPOOL_SIZE=64, so a read never waits in the pool's queue and a folder that makes
 * no progress is one whose call blocks, not one that waits for a thread.
 */
const concurrentFolders = 32;

/** The least time between two progress events of one folder. */
const progressEveryMs = 1000;

interface Folder {
  path: string;
  /** The device of the root: a folder on another one is a mount point, and the walk skips it. */
  device: number;
  root: boolean;
}

type Emit = (event: WalkEvent) => void;

/**
 * macOS answers a read of a dataless folder (one File Provider evicted, as iCloud Drive does) with EDEADLK when it
 * will not download it; libuv has no name for that errno, so it is matched by number.
 */
function deadlockAvoided(error: unknown): boolean {
  return (
    Error.isError(error) &&
    'errno' in error &&
    error.errno === -constants.errno.EDEADLK
  );
}

function refused(error: unknown): string | undefined {
  if (deadlockAvoided(error)) return 'EDEADLK';
  return ['EACCES', 'EPERM'].find((code) => isErrno(error, code));
}

/** A file or folder that went away between the listing and the stat. */
function vanished(error: unknown): boolean {
  return ['ENOENT', 'ENOTDIR'].some((code) => isErrno(error, code));
}

/** Whether a file of this name and size is a candidate: a model extension at any size, else from 1 MiB. */
function candidate(name: string, bytes: number): boolean {
  if (hasModelExtension(name)) return true;
  const extension = extname(name).toLowerCase();
  return (
    (extension === '' || ambiguousExtensions.has(extension)) &&
    bytes >= ambiguousLeastBytes
  );
}

/** Whether the name alone can make a file a candidate, so its size is worth a stat. */
function candidateName(name: string): boolean {
  const extension = extname(name).toLowerCase();
  return (
    extension === '' ||
    hasModelExtension(name) ||
    ambiguousExtensions.has(extension)
  );
}

/**
 * A File Provider placeholder (an evicted iCloud file) has a size and no blocks on disk; reading its head would
 * download it, so the walk leaves it.
 */
function dataless(stats: Stats): boolean {
  return process.platform === 'darwin' && stats.blocks === 0 && stats.size > 0;
}

async function kind(
  entry: Dirent,
  path: string,
): Promise<'folder' | 'file' | 'link' | 'other'> {
  if (entry.isDirectory()) return 'folder';
  if (entry.isFile()) return 'file';
  if (entry.isSymbolicLink()) return 'link';
  if (
    entry.isBlockDevice() ||
    entry.isCharacterDevice() ||
    entry.isFIFO() ||
    entry.isSocket()
  ) {
    return 'other';
  }
  // A file system that gives no type in its listing (DT_UNKNOWN).
  const stats = await lstat(path);
  if (stats.isDirectory()) return 'folder';
  if (stats.isFile()) return 'file';
  return stats.isSymbolicLink() ? 'link' : 'other';
}

/** The bytes of every file under a folder, without following links. */
async function folderBytes(
  path: string,
  progressed: () => void,
): Promise<number> {
  let total = 0;
  for await (const entry of await opendir(path, { recursive: true })) {
    progressed();
    if (!entry.isFile()) continue;
    const stats = await lstat(join(entry.parentPath, entry.name));
    total += stats.size;
  }
  return total;
}

async function visitFile(path: string, name: string, emit: Emit) {
  if (!candidateName(name)) return;
  const stats = await stat(path);
  if (dataless(stats) || !candidate(name, stats.size)) return;
  emit({ type: 'candidate', path, bytes: stats.size });
}

/** A link whose name makes a candidate names its target: Hugging Face hub blobs, named by hash, get names this way. */
async function visitLink(path: string, name: string, emit: Emit) {
  if (!candidateName(name) || extname(name) === '') return;
  const target = resolve(dirname(path), await readlink(path));
  try {
    const stats = await stat(target);
    if (!stats.isFile() || dataless(stats) || !candidate(name, stats.size)) {
      return;
    }
    emit({ type: 'candidate', path: target, bytes: stats.size, alias: name });
  } catch (error) {
    if (vanished(error) || isErrno(error, 'ELOOP') || refused(error)) return;
    throw error;
  }
}

async function visit(
  folder: Folder,
  found: (folder: Folder) => void,
  emit: Emit,
) {
  emit({ type: 'start', path: folder.path });
  let progressedAt = performance.now();
  /** Each step of the folder (a listing batch came back, a stat finished) ends one fs call, so it is progress. */
  const progressed = () => {
    const now = performance.now();
    if (now - progressedAt < progressEveryMs) return;
    progressedAt = now;
    emit({ type: 'progress', path: folder.path });
  };
  let entries = 0;
  try {
    if (!folder.root && (await lstat(folder.path)).dev !== folder.device) {
      return;
    }
    for await (const entry of await opendir(folder.path, { bufferSize: 256 })) {
      progressed();
      entries += 1;
      const path = join(folder.path, entry.name);
      try {
        const type = await kind(entry, path);
        if (type === 'folder') {
          if (entry.name === '.git') continue;
          if (coremlBundles.includes(extname(entry.name).toLowerCase())) {
            emit({
              type: 'bundle',
              path,
              bytes: await folderBytes(path, progressed),
            });
          } else {
            found({ path, device: folder.device, root: false });
          }
        } else if (type === 'file') {
          await visitFile(path, entry.name, emit);
        } else if (type === 'link') {
          await visitLink(path, entry.name, emit);
        }
      } catch (error) {
        if (!vanished(error)) throw error;
      }
    }
  } catch (error) {
    const code = refused(error);
    if (code !== undefined) {
      emit({ type: 'unreadable', path: folder.path, code });
    } else if (!vanished(error)) {
      throw error;
    }
  } finally {
    emit({ type: 'done', path: folder.path, entries });
  }
}

/** Walks each root breadth first and emits what it finds; a root that does not exist is left out. */
export async function walk(
  roots: readonly string[],
  emit: Emit,
): Promise<void> {
  const queue: Folder[] = [];
  let head = 0;
  const next = (): Folder | undefined => {
    const folder = queue[head];
    if (folder === undefined) return undefined;
    head += 1;
    if (head > 4096 && head * 2 > queue.length) {
      queue.splice(0, head);
      head = 0;
    }
    return folder;
  };

  for (const root of roots) {
    try {
      const stats = await stat(root);
      emit({ type: 'root', path: root });
      queue.push({ path: root, device: stats.dev, root: true });
    } catch (error) {
      if (!isErrno(error, 'ENOENT')) throw error;
    }
  }

  await ErrGroup.run(
    { limit: concurrentFolders, signal: undefined },
    async (group) => {
      const work = async () => {
        for (let folder = next(); folder !== undefined; folder = next()) {
          await visit(folder, found, emit);
        }
      };
      const found = (folder: Folder) => {
        queue.push(folder);
        group.tryGo(work);
      };
      while (head < queue.length && group.tryGo(work)) {
        // Starts a worker for each root, up to the limit.
      }
    },
  );
}
