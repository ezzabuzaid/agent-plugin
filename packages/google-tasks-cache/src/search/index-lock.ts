/**
 * index-lock.ts — one process at a time works on an index: elt lets the newest load of a file close
 * the one before it, so a search would stop the sync that runs, and the other way round.
 */
import { timeout } from '@zukhruf/async';
import { type Acquired, Modes, Mutex, type NotAcquired } from '@zukhruf/mutex';
import { SqliteStore } from '@zukhruf/mutex/sqlite';

/** A sync that embeds the tasks of a day ends inside it. */
const LOCK_LIMIT_MS = 120_000;

const KEY = 'index';

/** Another process works on the search index for longer than a search waits. */
export class SearchIndexBusyError extends Error {
  override readonly name = 'SearchIndexBusyError';

  constructor() {
    super(
      `Another google-tasks process has worked on the search index for more than ${LOCK_LIMIT_MS / 1000} seconds. Try again when it ends.`,
    );
  }
}

export class IndexLock {
  readonly #mutex: Mutex;

  constructor(path: string) {
    this.#mutex = new Mutex(new SqliteStore(path, { clock: globalThis }));
  }

  /** Runs `work`, unless another process works on the index. */
  async tryRun<T>(work: () => Promise<T>): Promise<Acquired<T> | NotAcquired> {
    return await this.#mutex.acquire(KEY, work, { mode: Modes.skipIfBusy() });
  }

  /** Runs `work` when no other process works on the index. `onWait` runs before a wait. */
  async run<T>(work: () => Promise<T>, onWait: () => void): Promise<T> {
    const tried = await this.tryRun(work);
    if (tried.acquired) return tried.value;
    onWait();
    using deadline = timeout(LOCK_LIMIT_MS, { clock: globalThis, ref: true });
    try {
      // The signal of an acquire bounds only the wait for the lock.
      return await this.#mutex.acquire(KEY, work, { signal: deadline.signal });
    } catch (error) {
      if (error === deadline.signal.reason) throw new SearchIndexBusyError();
      throw error;
    }
  }
}
