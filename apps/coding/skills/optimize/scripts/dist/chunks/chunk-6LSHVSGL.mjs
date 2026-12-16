import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// node_modules/@zukhruf/async/dist/latch.js
var Latch = class {
  /** Holds the value in a box, so it never adopts a promise and never rejects, whatever `T` is. */
  #opened = Promise.withResolvers();
  /**
   * A later open changes nothing. A type that names a promise is refused: a
   * wait would adopt the promise, and could then reject.
   */
  open(value) {
    this.#opened.resolve({ value });
  }
  wait() {
    return this.#opened.promise.then(({ value }) => value);
  }
};

// node_modules/@zukhruf/async/dist/future.js
var Future = class _Future {
  #outcome = new Latch();
  /** Settles the future with the outcome of `work`. A work that throws at once fails as an async work does. */
  static run(work) {
    const future = new _Future();
    void Promise.allSettled([Promise.try(work)]).then(([outcome]) => future.#outcome.open(outcome));
    return future;
  }
  /**
   * A settled future ignores it. A type that names a promise is refused: the
   * future would adopt the promise, and its value could then be a failure.
   */
  resolve(value) {
    this.#outcome.open({ status: "fulfilled", value });
  }
  /** A settled future ignores it. */
  reject(reason) {
    this.#outcome.open({ status: "rejected", reason });
  }
  async wait() {
    const outcome = await this.#outcome.wait();
    if (outcome.status === "rejected")
      throw outcome.reason;
    return outcome.value;
  }
};

// node_modules/@zukhruf/async/dist/outstanding-disposables.js
var OutstandingDisposables = class {
  #issued = /* @__PURE__ */ new Set();
  #onDispose;
  /** `onDispose` runs after each first dispose, when `size` no longer counts that disposable. */
  constructor(onDispose) {
    this.#onDispose = onDispose;
  }
  /** How many issued disposables are not disposed yet. */
  get size() {
    return this.#issued.size;
  }
  /** Gives a new disposable, counted in `size` until its first dispose. */
  issue() {
    const disposable = {
      [Symbol.dispose]: () => {
        if (this.#issued.delete(disposable))
          this.#onDispose();
      }
    };
    this.#issued.add(disposable);
    return disposable;
  }
};

// node_modules/@zukhruf/async/dist/until-aborted.js
import { addAbortListener } from "node:events";
function untilAborted(promise, signal) {
  if (!signal)
    return promise;
  return new Promise((resolve, reject) => {
    const listening = addAbortListener(signal, () => reject(signal.reason));
    promise.then((value) => {
      listening[Symbol.dispose]();
      resolve(value);
    }, (error) => {
      listening[Symbol.dispose]();
      reject(error);
    });
  });
}

// node_modules/@zukhruf/async/dist/wait-line.js
var WaitLine = class {
  /** The turns of the waiters, first in line first. */
  #turns = [];
  /** How many callers wait. */
  get length() {
    return this.#turns.length;
  }
  /**
   * Waits at the end of the line and returns the value of the turn. When the
   * signal aborts, also before the call, the caller leaves the line and the
   * wait rejects with `signal.reason`. When the turn came in the same step as
   * the cancel, the cancel wins and `passOn` gets the value of the turn, to
   * give it to the next waiter.
   */
  async wait(signal, passOn) {
    const turn = Promise.withResolvers();
    let given;
    const waiter = (value) => {
      given = { value };
      turn.resolve(value);
    };
    this.#turns.push(waiter);
    try {
      return await untilAborted(turn.promise, signal);
    } catch (error) {
      if (given)
        passOn(given.value);
      else
        this.#turns.splice(this.#turns.indexOf(waiter), 1);
      throw error;
    }
  }
  /** Gives the turn to the first waiter with `value`. Returns `false` when nobody waits. */
  next(value) {
    const first = this.#turns.shift();
    if (!first)
      return false;
    first(value);
    return true;
  }
};

// node_modules/@zukhruf/async/dist/semaphore-slim.js
var SemaphoreSlim = class {
  #free;
  /** The callers that wait for a permit. A dispose gives it to the first one. */
  #line = new WaitLine();
  /** The permits that holders have not disposed yet, so a second dispose of one permit frees nothing. */
  #held = new OutstandingDisposables(() => this.#release());
  constructor(permits) {
    if (!(Number.isInteger(permits) && permits > 0))
      throw new RangeError(`permits must be a positive integer, not ${permits}`);
    this.#free = permits;
  }
  /**
   * Gives a permit when one is free, or waits in the line for one. Dispose
   * the permit to give it back: `using permit = await semaphore.acquire(…)`.
   * When the signal aborts, also before the call, the caller takes no permit.
   */
  async acquire({ signal }) {
    signal?.throwIfAborted();
    const free = this.tryAcquire();
    if (free)
      return free;
    await this.#line.wait(signal, () => this.#release());
    return this.#held.issue();
  }
  /** Gives a permit only when one is free, which is never while callers wait in the line. */
  tryAcquire() {
    if (this.#free === 0)
      return void 0;
    this.#free--;
    return this.#held.issue();
  }
  #release() {
    if (!this.#line.next())
      this.#free++;
  }
};

// node_modules/@zukhruf/async/dist/err-group.js
var settled = {
  issue() {
    throw new Error("The run of this error group has settled, so it starts no more work");
  }
};
var noPlace = { [Symbol.dispose]() {
} };
var unlimited = {
  acquire: async () => noPlace,
  tryAcquire: () => noPlace
};
var ErrGroup = class _ErrGroup {
  #own = new AbortController();
  #signal;
  #places;
  /** The first of a failure or a stop. The run reads it once every work has settled. */
  #outcome = new Future();
  /** The body, each work, and each `go` that waits for a place. */
  #inFlight = new OutstandingDisposables(() => {
    if (this.#inFlight.size > 0)
      return;
    this.#admission = settled;
    this.#allSettled.open();
  });
  #allSettled = new Latch();
  /** Counts a new work in flight, until the run has settled. */
  #admission = this.#inFlight;
  constructor({ limit, signal }) {
    this.#signal = signal ? AbortSignal.any([signal, this.#own.signal]) : this.#own.signal;
    this.#places = limit === Infinity ? unlimited : new SemaphoreSlim(limit);
  }
  /**
   * Runs `body(group)`, which starts works with `go`. Settles when the body
   * and every work have settled: it resolves when nothing aborted the group
   * or a stop came first, and else rejects with the first failure or the
   * caller's `signal.reason`. A sync throw of `body` is a throw of the body.
   */
  static async run(options, body) {
    const { limit, signal } = options;
    if (!(limit === Infinity || Number.isInteger(limit) && limit > 0))
      throw new RangeError(`limit must be a positive integer or Infinity, not ${limit}`);
    signal?.throwIfAborted();
    const group = new _ErrGroup(options);
    group.#start(() => body(group), group.#admission.issue());
    await group.#allSettled.wait();
    if (group.#signal.aborted)
      group.#outcome.reject(group.#signal.reason);
    else
      group.#outcome.resolve();
    await group.#outcome.wait();
  }
  /**
   * Runs `fn(item, signal)` for each item, at most `limit` at once, and
   * resolves with the results in input order. It reads the next item only
   * when a place is free. The rules of `run` hold.
   */
  static async map(items, options, fn) {
    const results = [];
    await _ErrGroup.run(options, async (group) => {
      let index = 0;
      let reserved = await group.#reserve();
      try {
        for await (const item of items) {
          const at = index++;
          group.#start(async () => {
            results[at] = await fn(item, group.#signal);
          }, reserved.move());
          reserved = await group.#reserve();
        }
      } finally {
        reserved.dispose();
      }
    });
    return results;
  }
  /** Aborts on the first failure, the caller's abort, a throw of the body, or `stop()`. */
  get signal() {
    return this.#signal;
  }
  /**
   * Starts `work(signal)` before it returns when a place is free, as Go's
   * `errgroup.Go` does; when the group is full it waits for a place, then
   * starts the work. It resolves once the work started. After the abort it
   * rejects with the group's reason, and the work never starts.
   */
  async go(work) {
    if (this.tryGo(work))
      return;
    this.#start(() => work(this.#signal), await this.#reserve());
  }
  /** Starts `work(signal)` and gives `true` only when a place is free now and the group has not aborted. */
  tryGo(work) {
    using pending = new DisposableStack();
    pending.use(this.#admission.issue());
    if (this.#signal.aborted)
      return false;
    const place = this.#places.tryAcquire();
    if (!place)
      return false;
    pending.use(place);
    this.#start(() => work(this.#signal), pending.move());
    return true;
  }
  /** Ends the group early with no failure: aborts the signal with an `AbortError`. After an abort it changes nothing. */
  stop() {
    if (this.#signal.aborted)
      return;
    this.#outcome.resolve();
    this.#own.abort();
  }
  /** Holds a place and counts the work in flight; an abort while it waits for the place rejects with the group's reason, and `#start` checks an abort that comes after. */
  async #reserve() {
    using pending = new DisposableStack();
    pending.use(this.#admission.issue());
    pending.use(await this.#places.acquire({ signal: this.#signal }));
    return pending.move();
  }
  /** Starts the work, or, after the abort, gives back what it holds and throws the group's reason. */
  #start(work, held) {
    if (this.#signal.aborted) {
      held[Symbol.dispose]();
      this.#signal.throwIfAborted();
    }
    void (async () => {
      using _held = held;
      try {
        await work();
      } catch (error) {
        this.#fail(error);
      }
    })();
  }
  /** After the abort, an error is the group's own reason, which is no failure, or a later failure, which is dropped. */
  #fail(error) {
    if (this.#signal.aborted)
      return;
    this.#outcome.reject(error);
    this.#own.abort(error);
  }
};

// node_modules/@zukhruf/async/dist/backoff.js
var Backoff = class {
  #initial;
  #multiplier;
  #max;
  #jitter;
  #random;
  constructor(options) {
    const { initial, multiplier, max, jitter } = options;
    if (!(initial > 0))
      throw new RangeError(`initial must be a positive number of milliseconds, not ${initial}`);
    if (!(multiplier >= 1 && Number.isFinite(multiplier)))
      throw new RangeError(`multiplier must be a finite number of 1 or more, not ${multiplier}`);
    if (!(max >= initial && Number.isFinite(max)))
      throw new RangeError(`max must be a finite number of initial (${initial}) or more, not ${max}`);
    if (jitter.kind === "ratio" && !(jitter.ratio > 0 && jitter.ratio <= 1))
      throw new RangeError(`ratio must be above 0 and at most 1, not ${jitter.ratio}`);
    this.#initial = initial;
    this.#multiplier = multiplier;
    this.#max = max;
    this.#jitter = jitter;
    this.#random = options.random ?? Math.random;
  }
  /**
   * The wait in milliseconds before the next retry. `retries` is the number
   * of retries before this wait: 0 before the first retry.
   */
  duration(retries) {
    if (!(Number.isInteger(retries) && retries >= 0))
      throw new RangeError(`retries must be an integer of 0 or more, not ${retries}`);
    const d = Math.min(this.#max, this.#initial * this.#multiplier ** retries);
    switch (this.#jitter.kind) {
      case "none":
        return d;
      case "ratio":
        return d + d * this.#jitter.ratio * (2 * this.#random() - 1);
      case "full":
        return this.#random() * d;
      case "equal":
        return d / 2 + this.#random() * d / 2;
    }
  }
};

// node_modules/@zukhruf/async/dist/delay.js
import { addAbortListener as addAbortListener2 } from "node:events";
var TIMER_MAX = 2 ** 31 - 1;
async function delay(ms, options) {
  const end = options.clock.performance.now() + ms;
  let left = ms;
  while (left > TIMER_MAX) {
    await wait(TIMER_MAX, options);
    left = end - options.clock.performance.now();
  }
  await wait(left, options);
}
function wait(ms, { clock, signal, ref }) {
  const { promise, resolve } = Promise.withResolvers();
  const timer = clock.setTimeout(resolve, ms);
  if (ref === false)
    unref(timer);
  if (!signal)
    return promise;
  const listening = addAbortListener2(signal, () => clock.clearTimeout(timer));
  return untilAborted(promise, signal).finally(() => listening[Symbol.dispose]());
}
function unref(timer) {
  if (typeof timer === "object" && timer !== null && "unref" in timer && typeof timer.unref === "function") {
    timer.unref();
  }
}

// node_modules/@zukhruf/async/dist/lock.js
var Lock = class {
  #semaphore = new SemaphoreSlim(1);
  /** Waits in the line for the lock. Dispose the handle to free it: `using held = await lock.acquire(…)`. */
  acquire(options) {
    return this.#semaphore.acquire(options);
  }
  /** Gives the lock only when it is free and nobody waits. */
  tryAcquire() {
    return this.#semaphore.tryAcquire();
  }
  /** Holds the lock while `work` runs, and frees it when the work ends, also when the work fails. */
  async run(work, options) {
    using _held = await this.acquire(options);
    return await work();
  }
};

// node_modules/@zukhruf/async/dist/poll.js
async function poll(attempt, { interval, signal, clock, deadline, ref }) {
  for (; ; ) {
    const value = await attempt();
    if (value !== void 0)
      return value;
    if (deadline !== void 0 && clock.performance.now() >= deadline) {
      return void 0;
    }
    await delay(interval, { clock, signal, ref });
  }
}

// node_modules/@zukhruf/async/dist/sliding-window-rate-limiter.js
var spent = Object.freeze({ [Symbol.dispose]: () => {
} });

// node_modules/@zukhruf/async/dist/token-bucket-rate-limiter.js
var spent2 = Object.freeze({ [Symbol.dispose]: () => {
} });

// node_modules/@zukhruf/sqlite-open/dist/unavailable-error.js
import { closeSync, openSync } from "node:fs";

// node_modules/@zukhruf/sqlite-open/dist/result-code.js
var SQLITE_BUSY = 5;
var SQLITE_CANTOPEN = 14;
var SQLITE_READONLY_DIRECTORY = 1544;
function sqliteResultCode(error) {
  if (!Error.isError(error) || !("errcode" in error) || typeof error.errcode !== "number") {
    return void 0;
  }
  return { code: error.errcode & 255, extendedCode: error.errcode };
}

// node_modules/@zukhruf/sqlite-open/dist/unavailable-error.js
var missingCodes = /* @__PURE__ */ new Set(["ENOENT", "ENOTDIR"]);
var deniedCodes = /* @__PURE__ */ new Set(["EACCES", "EPERM"]);
var UnavailableError = class extends Error {
  path;
  constructor(path, cause) {
    super(`The database at ${JSON.stringify(path)} cannot be opened: the file is missing, or this process has no access to it. Give the process access, or check the path.`, { cause });
    this.name = "UnavailableError";
    this.path = path;
  }
  /**
   * The UnavailableError for an error of SQLite or of the file system that
   * means the file is missing or denied (ADR 0005), else undefined. It is a
   * MissingError or a DeniedError when the error says which (ADR 0008).
   */
  static from(path, error) {
    if (!Error.isError(error))
      return void 0;
    const extendedCode = sqliteResultCode(error)?.extendedCode;
    if (extendedCode === SQLITE_READONLY_DIRECTORY)
      return new DeniedError(path, error);
    if (extendedCode === SQLITE_CANTOPEN)
      return ofCantOpen(path, error);
    if ("code" in error && typeof error.code === "string")
      return ofFileSystemCode(path, error.code, error);
    return void 0;
  }
};
var MissingError = class extends UnavailableError {
  constructor(path, cause) {
    super(path, cause);
    this.name = "MissingError";
    this.message = `The database at ${JSON.stringify(path)} cannot be opened: the file, or a folder on its path, is not there. Check the path, or make the database first.`;
  }
};
var DeniedError = class extends UnavailableError {
  constructor(path, cause) {
    super(path, cause);
    this.name = "DeniedError";
    this.message = `The database at ${JSON.stringify(path)} cannot be opened: the system denies this process access to the file, or to a folder on its path. Give the process access.`;
  }
};
function ofFileSystemCode(path, code, cause) {
  if (missingCodes.has(code))
    return new MissingError(path, cause);
  if (deniedCodes.has(code))
    return new DeniedError(path, cause);
  return void 0;
}
function ofCantOpen(path, cause) {
  if (path.startsWith("file:"))
    return new UnavailableError(path, cause);
  let descriptor;
  try {
    descriptor = openSync(path, "r");
  } catch (error) {
    return (Error.isError(error) && "code" in error && typeof error.code === "string" ? ofFileSystemCode(path, error.code, cause) : void 0) ?? new UnavailableError(path, cause);
  }
  closeSync(descriptor);
  return new UnavailableError(path, cause);
}

// node_modules/@zukhruf/sqlite-open/dist/open.js
import { DatabaseSync } from "node:sqlite";

// node_modules/@zukhruf/sqlite-open/dist/write-ahead-log.js
var sizeLimit = 64 * 1024 * 1024;
var WriteAheadLog = class {
  #pageSize;
  #synchronous;
  constructor(options = {}) {
    this.#pageSize = options.pageSize;
    this.#synchronous = options.synchronous ?? "normal";
  }
  apply(database) {
    if (this.#pageSize !== void 0)
      database.exec(`PRAGMA page_size = ${this.#pageSize}`);
    const journal = switchToWriteAheadLog(database);
    if (journal !== "wal")
      throw new Error(`SQLite kept the journal ${JSON.stringify(journal)} of ${JSON.stringify(database.location())}, not a write-ahead log.`);
    database.exec(`PRAGMA journal_size_limit = ${sizeLimit}`);
    database.exec(`PRAGMA synchronous = ${this.#synchronous.toUpperCase()}`);
  }
};
function switchToWriteAheadLog(database) {
  const statement = database.prepare("PRAGMA journal_mode = WAL");
  statement.setReturnArrays(false);
  const timeout2 = busyTimeout(database);
  let left = timeout2;
  database.exec("PRAGMA busy_timeout = 0");
  try {
    for (; ; ) {
      try {
        return statement.get()?.journal_mode;
      } catch (error) {
        if (sqliteResultCode(error)?.code !== SQLITE_BUSY || left === 0)
          throw error;
        const wait2 = Math.ceil(left / 2);
        left -= wait2;
        waitForLocks(database, wait2);
      }
    }
  } finally {
    database.exec(`PRAGMA busy_timeout = ${timeout2}`);
  }
}
function waitForLocks(database, wait2) {
  database.exec(`PRAGMA busy_timeout = ${wait2}`);
  try {
    database.exec("BEGIN EXCLUSIVE");
    database.exec("ROLLBACK");
  } catch (error) {
    if (sqliteResultCode(error)?.code !== SQLITE_BUSY)
      throw error;
  } finally {
    database.exec("PRAGMA busy_timeout = 0");
  }
}
function busyTimeout(database) {
  const statement = database.prepare("PRAGMA busy_timeout");
  statement.setReturnArrays(false);
  statement.setReadBigInts(false);
  return Number(statement.get()?.timeout);
}

// node_modules/@zukhruf/sqlite-open/dist/open.js
function open(path, options = {}) {
  if (options.readOnly)
    return connect(path, options);
  const { journal = new WriteAheadLog(), ...settings } = options;
  if (inMemory(path))
    return connect(path, settings);
  const database = connect(path, { ...settings, allowExtension: true });
  try {
    journal.apply(database);
    database.enableLoadExtension(settings.allowExtension ?? false);
    return database;
  } catch (error) {
    database.close();
    throw UnavailableError.from(String(path), error) ?? error;
  }
}
var busyTimeout2 = 5e3;
function inMemory(path) {
  const name = path instanceof URL ? path.href : String(path);
  if (name === ":memory:" || name === "")
    return true;
  if (!name.startsWith("file:"))
    return false;
  return name.startsWith("file::memory:") || /[?&]mode=memory(&|$)/.test(name);
}
function connect(path, options) {
  try {
    return new DatabaseSync(path, {
      ...options,
      timeout: options.timeout ?? busyTimeout2
    });
  } catch (error) {
    throw UnavailableError.from(String(path), error) ?? error;
  }
}

// node_modules/@zukhruf/sqlite-open/dist/persistent-write-ahead-log.js
var lib = new URL("../lib/", import.meta.url);

export {
  Backoff,
  Latch,
  untilAborted,
  delay,
  ErrGroup,
  Lock,
  poll,
  MissingError,
  open
};
