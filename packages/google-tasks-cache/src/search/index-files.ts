/**
 * index-files.ts — the SQLite file of a search index, which is deleted and built again when it fails.
 *
 * A session runs the plugin version that it started with, so several versions use one folder at
 * the same time (agent-plugin #10562). The hash of the declaration in the name keeps them from
 * building one file again in turns. It is no promise that a file fits: a version can put into it
 * what no hash sees, and then the file is built again, from the vectors that vector-cache.ts keeps.
 *
 * Copied from packages/memory-recall/src/index-files.ts: see docs/copied-from-memory-recall.md.
 */
import { hash } from 'node:crypto';
import { readdir, rm, stat, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { warehouse } from '@eltjs/elt-sqlite';
import { MissingError, open, sqliteResultCode } from '@zukhruf/sqlite-open';

const UNUSED_MS = 14 * 24 * 60 * 60 * 1000;

/** Every entry of one index, by the hash in its name; the index made before the hash has none. */
const entryName = /^search(-[0-9a-f]{16})?(?:\.|$)/;

/** The index failed, and failed again when it was built from nothing. */
export class IndexFileError extends Error {
  override readonly name = 'IndexFileError';

  constructor(path: string, cause: unknown) {
    super(
      `The index ${path} failed again after it was built anew: ${Error.isError(cause) ? cause.message : String(cause)}`,
      { cause },
    );
  }
}

export class IndexFiles {
  readonly path: string;
  readonly lock: string;
  readonly #directory: string;
  readonly #suffix: string;

  /** `declaration` is what the file must hold beside elt's own objects. */
  constructor(directory: string, declaration: unknown) {
    const identity = JSON.stringify([warehouse.statements, declaration]);
    this.#suffix = `-${hash('sha256', identity, 'hex').slice(0, 16)}`;
    this.#directory = directory;
    this.path = join(directory, `search${this.#suffix}.sqlite`);
    this.lock = join(directory, `search${this.#suffix}.lock`);
  }

  /**
   * Runs `work`, which makes the file when it is missing. When it fails, the file is deleted and
   * `work` runs once more, so `work` must not fail for a fault of anything else. Each other index
   * that no process used for 14 days goes.
   */
  async build<T>(work: () => Promise<T>): Promise<T> {
    await this.#markUsed();
    let result: T;
    try {
      result = await work();
    } catch {
      await this.#remove();
      try {
        result = await work();
      } catch (cause) {
        throw new IndexFileError(this.path, cause);
      }
    }
    await this.#removeUnused();
    return result;
  }

  open(): DatabaseSync {
    // SqliteKeywordIndex loads the native scoring of @zukhruf/retrieval into the connection.
    return open(this.path, { readOnly: true, allowExtension: true });
  }

  /**
   * Runs `work` on a connection to the index. A refresh does not read every page, so damage can
   * show only here: the file is then deleted, `refresh` builds it and `work` runs once more.
   */
  async read<T>(
    work: (database: DatabaseSync) => Promise<T>,
    refresh: () => Promise<unknown>,
  ): Promise<T> {
    try {
      using database = this.open();
      return await work(database);
    } catch (error) {
      if (!isFileError(error)) throw error;
    }
    await this.#remove();
    await refresh();
    try {
      using database = this.open();
      return await work(database);
    } catch (error) {
      throw isFileError(error) ? new IndexFileError(this.path, error) : error;
    }
  }

  async #remove(): Promise<void> {
    for (const suffix of ['', '-wal', '-shm', '-journal'])
      await rm(`${this.path}${suffix}`, { force: true });
  }

  /** The modification time marks a use, since a file system can be mounted without the access time. */
  async #markUsed(): Promise<void> {
    const now = new Date();
    try {
      await utimes(this.path, now, now);
    } catch (error) {
      if (!(Error.isError(error) && 'code' in error && error.code === 'ENOENT'))
        throw error;
    }
  }

  async #removeUnused(): Promise<void> {
    const names = (await readdir(this.#directory)).filter((name) =>
      entryName.test(name),
    );
    const indexes = Map.groupBy(names, (name) => entryName.exec(name)?.[1]);
    indexes.delete(this.#suffix);
    for (const entries of indexes.values()) {
      const paths = entries.map((name) => join(this.#directory, name));
      const found = await Promise.all(
        paths.map((path) => stat(path, { throwIfNoEntry: false })),
      );
      const used = Math.max(...found.map((stats) => stats?.mtimeMs ?? 0));
      if (Date.now() - used < UNUSED_MS) continue;
      for (const path of paths)
        await rm(path, { recursive: true, force: true });
    }
  }
}

export function isFileError(error: unknown): boolean {
  return error instanceof MissingError || sqliteResultCode(error) !== undefined;
}
