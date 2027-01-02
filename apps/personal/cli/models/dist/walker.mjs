// ../../../../node_modules/@zukhruf/model-discovery/dist/walker.js
import { lstat as lstat2, stat as stat2 } from "node:fs/promises";

// ../../../../node_modules/@zukhruf/async/dist/backoff.js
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

// ../../../../node_modules/@zukhruf/async/dist/latch.js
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

// ../../../../node_modules/@zukhruf/async/dist/future.js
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

// ../../../../node_modules/@zukhruf/async/dist/until-aborted.js
import { addAbortListener } from "node:events";
function untilAborted(promise, signal) {
  if (!signal)
    return promise;
  const { promise: settled2, resolve: resolve2, reject } = Promise.withResolvers();
  const listening = addAbortListener(signal, () => reject(signal.reason));
  promise.then((value) => {
    listening[Symbol.dispose]();
    resolve2(value);
  }, (error) => {
    listening[Symbol.dispose]();
    reject(error);
  });
  return settled2;
}

// ../../../../node_modules/@zukhruf/async/dist/delay.js
var TIMER_MAX = 2 ** 31 - 1;

// ../../../../node_modules/@zukhruf/async/dist/outstanding-disposables.js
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

// ../../../../node_modules/@zukhruf/async/dist/wait-line.js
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

// ../../../../node_modules/@zukhruf/async/dist/semaphore-slim.js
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

// ../../../../node_modules/@zukhruf/async/dist/err-group.js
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

// ../../../../node_modules/@zukhruf/async/dist/idle-handle.js
var IdleHandle = class {
  #port = new MessageChannel().port1;
  constructor() {
    this.#port.unref();
  }
  ref() {
    this.#port.ref();
  }
  unref() {
    this.#port.unref();
  }
};

// ../../../../node_modules/@zukhruf/async/dist/sliding-window-rate-limiter.js
var spent = Object.freeze({ [Symbol.dispose]: () => {
} });

// ../../../../node_modules/@zukhruf/async/dist/token-bucket-rate-limiter.js
var spent2 = Object.freeze({ [Symbol.dispose]: () => {
} });

// ../../../../node_modules/@zukhruf/async/dist/ref-count.js
var RefCount = class {
  #handle;
  /** The tokens that their holders have not disposed yet, so a second dispose of one token counts nothing. */
  #holds = new OutstandingDisposables(() => {
    if (this.#holds.size === 0)
      this.#handle.unref();
  });
  constructor(handle) {
    this.#handle = handle;
  }
  /** Holds the handle ref'd until the token is disposed: `using _work = refs.hold()`. */
  hold() {
    const token = this.#holds.issue();
    if (this.#holds.size === 1)
      this.#handle.ref();
    return token;
  }
};

// ../../../../node_modules/@zukhruf/model-discovery/dist/folder-problem.js
import { constants as constants2 } from "node:os";

// ../../../../node_modules/@zukhruf/fs/dist/draft.js
import { randomUUID } from "node:crypto";
var draftOf = (path) => `${path}.${randomUUID()}.tmp`;
var draftSuffixLength = draftOf("").length;

// ../../../../node_modules/@zukhruf/fs/dist/errno.js
function isErrno(error, code) {
  return Error.isError(error) && "code" in error && error.code === code;
}
function isMissingFileError(error) {
  return isErrno(error, "ENOENT") || isErrno(error, "ENOTDIR");
}

// ../../../../node_modules/@zukhruf/fs/dist/patiently.js
var PATIENCE_BACKOFF = new Backoff({
  initial: 5,
  multiplier: 2,
  max: 100,
  jitter: { kind: "none" }
});

// ../../../../node_modules/@zukhruf/errors/dist/index.js
var operational = /* @__PURE__ */ Symbol.for("@zukhruf/errors/operational");
var ErrorScope = class {
  #package;
  constructor(pkg) {
    this.#package = pkg;
  }
  /**
   * Brands a leaf: a concrete class with one literal `name`, which is its key.
   * Makes `instanceof errorClass` recognize an error of any copy of the
   * package, and an error rebuilt without its constructor.
   */
  brand(errorClass, name) {
    this.#brand(errorClass, name);
  }
  /**
   * Brands a leaf as `brand` does, and marks it as operational: the program is
   * right, and a person can fix what stopped it (no key, no file, a refused
   * call). `report` gives the message of such an error, so the message must
   * hold no secret.
   */
  brandOperational(errorClass, name) {
    this.#brand(errorClass, name);
    Object.defineProperty(errorClass.prototype, operational, { value: true });
  }
  /**
   * Brands a family: an abstract class whose `name` is the union of its
   * leaves' names. Its key is `name`, which is none of its leaves' names.
   */
  brandFamily(familyClass, name) {
    this.#brand(familyClass, name);
  }
  // The key is on the prototype, so an error rebuilt without its constructor
  // carries it (ADR 0001); the check holds only for a real error (ADR 0004).
  // A subclass that is not branded inherits this Symbol.hasInstance, and for it
  // the check is the prototype chain, as Temporal's. The scope keeps no names:
  // a module evaluated again ('?copy', hot reload) brands a new class with the
  // same key, which is legal; two classes with one name are a lint error
  // (zukhruf/unique-error-name, ADR 0002).
  #brand(errorClass, name) {
    const marker = /* @__PURE__ */ Symbol.for(`${this.#package}/${name}`);
    Object.defineProperty(errorClass.prototype, marker, { value: true });
    Object.defineProperty(errorClass, Symbol.hasInstance, {
      value(value) {
        if (this !== errorClass) {
          return Function.prototype[Symbol.hasInstance].call(this, value);
        }
        return Error.isError(value) && Reflect.get(value, marker) === true;
      }
    });
  }
};
var afterCode = new RegExp("(?<=\\[[\\d;]*m|\\\\[bfnrtv]|\\\\x\\p{AHex}{2}|\\\\u\\p{AHex}{4}|%\\p{AHex}{2})", "u").source;
var secretShapes = [
  new RegExp(String.raw`(?<=(?:(?<![a-z0-9])|${afterCode})api[ _-]?key['"]? ?[:=] ?['"]?)(?=[\w.~+/-]*\d)[\w.~+/-]{8,}(?![\w*])`, "iu"),
  /(?<=[?&](?:api[_-]?key|key|access_token|token|sig)=)[^\s&'"]+/iu,
  new RegExp(String.raw`(?<=(?:\b|${afterCode})Bearer )(?=[\w.~+/-]*\d|[\w.~+/-]{20})[\w.~+/-]{10,}=*`, "iu"),
  new RegExp(String.raw`(?:(?<![A-Za-z0-9])|${afterCode})(?:sk[-_]|csk-|gsk_|xai-|hf_|dapi|AIza|AQ\.|vck_|pplx-|nvapi-|r8_|fw_|pa-)[\w-]{16,}`, "u"),
  new RegExp(String.raw`(?:(?<![A-Za-z0-9])|${afterCode})ya29\.[\w.~+/-]{20,}`, "u"),
  new RegExp(String.raw`(?:\b|${afterCode})(?:AKIA|ASIA)[0-9A-Z]{16}\b`, "u"),
  new RegExp(String.raw`(?:(?<![\w-])|${afterCode})eyJ[\w-]{10,}\.[\w-]+\.[\w-]*`, "u")
];
var anySecret = new RegExp(secretShapes.map(({ source, ignoreCase }) => ignoreCase ? `(?i:${source})` : source).join("|"), "gu");

// ../../../../node_modules/@zukhruf/fs/dist/errors.js
var errors = new ErrorScope("@zukhruf/fs");

// ../../../../node_modules/@zukhruf/fs/dist/pending-file-warning.js
var PendingFileWarning = class extends Error {
  name = "PendingFileWarning";
  static {
    errors.brand(this, "PendingFileWarning");
  }
  code = "ZUKHRUF_FS_PENDING_FILE_REMOVE_FAILED";
  detail;
  constructor(failure, { draft }) {
    super(`The removal of the draft failed, and the draft stays: ${Error.isError(failure) ? failure.message : String(failure)}`, { cause: failure });
    this.detail = `draft: ${draft}`;
  }
};

// ../../../../node_modules/@zukhruf/fs/dist/create-exclusive-warning.js
var CreateExclusiveWarning = class extends Error {
  name = "CreateExclusiveWarning";
  static {
    errors.brand(this, "CreateExclusiveWarning");
  }
  code = "ZUKHRUF_FS_DRAFT_REMOVE_FAILED";
  detail;
  constructor(failure, { draft }) {
    super(`The removal of the draft failed, and the draft stays: ${Error.isError(failure) ? failure.message : String(failure)}`, { cause: failure });
    this.detail = `draft: ${draft}`;
  }
};

// ../../../../node_modules/@zukhruf/fs/dist/directory-hash.js
var bufferBytes = 1024 * 1024;

// ../../../../node_modules/@zukhruf/fs/dist/file-not-found-error.js
var FileNotFoundError = class extends Error {
  name = "FileNotFoundError";
  static {
    errors.brandOperational(this, "FileNotFoundError");
  }
  /** The name that `open` or `readDir` was given, or that `snapshot` read: `.` for the root. */
  path;
  /** The root of the file system. */
  root;
  /**
   * `kind` is what the thrower looked for at `path`; `.` names the root, which
   * is a folder. `cause` is the error underneath, such as Node's `ENOENT` or
   * `ENOTDIR`.
   */
  constructor(kind, path, root, options) {
    super(path === "." ? `There is no folder ${root}: make it, or correct the path` : `${root} has no ${kind} ${JSON.stringify(path)}: put it there, or correct the name`, options);
    this.path = path;
    this.root = root;
  }
};

// ../../../../node_modules/@zukhruf/sqlite-open/dist/open.js
import { DatabaseSync } from "node:sqlite";

// ../../../../node_modules/@zukhruf/sqlite-open/dist/write-ahead-log.js
var sizeLimit = 64 * 1024 * 1024;

// ../../../../node_modules/@zukhruf/sqlite-open/dist/persistent-write-ahead-log.js
var lib = new URL("../lib/", import.meta.url);

// ../../../../node_modules/@zukhruf/fs/dist/network-directory-error.js
var NetworkDirectoryError = class extends Error {
  name = "NetworkDirectoryError";
  static {
    errors.brandOperational(this, "NetworkDirectoryError");
  }
  directory;
  /** The network file system the directory is on, for example `NFS`. */
  fileSystem;
  constructor(directory, fileSystem) {
    super(`The directory ${JSON.stringify(directory)} is on a network file system (${fileSystem}), where file locks are not shared reliably between machines. Use a local directory.`);
    this.directory = directory;
    this.fileSystem = fileSystem;
  }
};

// ../../../../node_modules/@zukhruf/fs/dist/unexpected-end-of-file-error.js
var UnexpectedEndOfFileError = class extends Error {
  name = "UnexpectedEndOfFileError";
  static {
    errors.brandOperational(this, "UnexpectedEndOfFileError");
  }
  /** The name of the file that the reader was given. */
  path;
  /** `available` is how many bytes of the range, from `start`, the file has. */
  constructor(path, range) {
    super(range.start === range.end ? `${path} gave no bytes at ${range.start}: the range starts past the end that the reader was given, so if the file was cut, get the whole file again` : `${path} gave ${range.available} of the ${range.end - range.start} bytes at ${range.start}: the file ends there, so get the whole file again`);
    this.path = path;
  }
};

// ../../../../node_modules/@zukhruf/fs/dist/random-access-file.js
var READ_LENGTH = 2 ** 30;

// ../../../../node_modules/@zukhruf/process/dist/file.js
import { delimiter, extname, posix, resolve } from "node:path";
var DEFAULT_PATHEXT = [".com", ".exe", ".bat", ".cmd"].join(delimiter);

// ../../../../node_modules/@zukhruf/process/dist/keeper.js
import { constants } from "node:os";
var NOT_IGNORED = /* @__PURE__ */ new Set(["SIGKILL", "SIGSTOP", "SIGCONT", "SIGCHLD"]);
var REAL_TIME = process.platform === "linux" ? Array.from({ length: 64 - 34 + 1 }, (_, index) => 34 + index) : [];
var IGNORED = [
  ...Object.entries(constants.signals).filter(([name]) => !NOT_IGNORED.has(name)).map(([, number]) => number),
  ...REAL_TIME
];
var KEEPER = `
case $(
  unset -f kill echo read
  kill -0 -$$ 2>/dev/null || { echo 'keeper: start me detached' >&2; echo no; exit; }
  (
    trap '' ${IGNORED.join(" ")}
    exec /bin/sh -c '
      exec >/dev/null
      while read -r _; do :; done <&3
      kill -0 "$1" 2>/dev/null || exit 0
      kill -TERM -"$1"; case "$3" in ?*) "$3" "$2" ;; esac; kill -KILL -"$1"
    ' keeper-watcher "$$" "$1" "$2"
  ) </dev/null 2>/dev/null 4>&- &
) in no) exit 126 ;; esac
exec 3<&-
shift 2
`;

// ../../../../node_modules/@zukhruf/process/dist/errors.js
var errors2 = new ErrorScope("@zukhruf/process");

// ../../../../node_modules/@zukhruf/process/dist/output-cut-error.js
var OutputCutError = class extends Error {
  name = "OutputCutError";
  static {
    errors2.brandOperational(this, "OutputCutError");
  }
  stream;
  /**
   * The limit, give or take a chunk, on the bytes of one output that this
   * program holds and that its reader has not taken: for a piped stdout from the
   * exit of the program on, for a 'stream' once a stop has ended the group.
   */
  limit;
  constructor(process2, stream, limit) {
    super(`The ${stream} of ${process2} was cut after a stop: this program held ${limit / 1024 / 1024} MiB of it that its reader had not taken`);
    this.stream = stream;
    this.limit = limit;
  }
};

// ../../../../node_modules/@zukhruf/process/dist/kept-output.js
var UNREAD_LIMIT = 16 * 1024 * 1024;
var FULL_READ = 64 * 1024;

// ../../../../node_modules/@zukhruf/process/dist/start-error.js
var StartError = class extends Error {
  static {
    errors2.brandFamily(this, "StartError");
  }
};
var ProgramNotFoundError = class extends StartError {
  name = "ProgramNotFoundError";
  static {
    errors2.brandOperational(this, "ProgramNotFoundError");
  }
  /** The file of the command, as the caller gave it. */
  file;
  /** `why` says where no file is, and what a person does about it. */
  constructor(process2, file, why, options) {
    super(`${process2} could not start: ${why}`, options);
    this.file = file;
  }
};
var ProgramNotExecutableError = class extends StartError {
  name = "ProgramNotExecutableError";
  static {
    errors2.brandOperational(this, "ProgramNotExecutableError");
  }
  /**
   * The absolute path that this user may not run, that is a script too, or
   * whose first line has a form that the package does not read.
   */
  path;
  /** `why` says what is wrong with the path, and what a person does about it. */
  constructor(process2, path, why, options) {
    super(`${process2} could not start: ${why}`, options);
    this.path = path;
  }
};
var WorkingDirectoryError = class extends StartError {
  name = "WorkingDirectoryError";
  static {
    errors2.brand(this, "WorkingDirectoryError");
  }
  /**
   * The absolute folder. When `process.cwd()` throws, because the folder of the
   * calling program is deleted and Node has not kept its path, no absolute one
   * is known: the `cwd` as the caller gave it, `.` for none.
   */
  cwd;
  /** `why` says why the process cannot enter the folder. */
  constructor(process2, cwd, why, options) {
    super(`${process2} could not start: ${why}`, options);
    this.cwd = cwd;
  }
};
var SpawnRefusedError = class extends StartError {
  name = "SpawnRefusedError";
  static {
    errors2.brand(this, "SpawnRefusedError");
  }
  constructor(process2, cause) {
    super(`${process2} could not start: ${cause.message}`, { cause });
  }
};

// ../../../../node_modules/@zukhruf/process/dist/process-ended-error.js
var ProcessEndedError = class extends Error {
  name = "ProcessEndedError";
  static {
    errors2.brand(this, "ProcessEndedError");
  }
  end;
  /** The stderr tail of the process. */
  stderr;
  /** `before` says what the caller waited for, such as "it was ready". */
  constructor(process2, end, stderr, before) {
    const how = end.signal === void 0 ? `exit code ${end.exitCode}` : end.signal;
    const text = stderr.replace(/\r?\n$/, "");
    super(`${process2} ended (${how}) before ${before}${text === "" ? "" : `: ${text}`}`);
    this.end = end;
    this.stderr = stderr;
  }
};

// ../../../../node_modules/@zukhruf/process/dist/started-process.js
var TAIL = 16 * 1024;
var stops = new RefCount(new IdleHandle());

// ../../../../node_modules/@zukhruf/process/dist/exit-error.js
var ExitError = class extends Error {
  name = "ExitError";
  static {
    errors2.brandOperational(this, "ExitError");
  }
  end;
  /** The stderr tail of the run. */
  stderr;
  constructor(process2, ended) {
    const end = ended.signal === void 0 ? { exitCode: ended.exitCode } : { signal: ended.signal };
    const how = end.signal === void 0 ? `exit code ${end.exitCode}` : end.signal;
    const stderr = (ended.stderr ?? "").slice(-TAIL);
    const text = stderr.replace(/\r?\n$/, "");
    super(`${process2} ended (${how})${text === "" ? "" : `: ${text}`}`);
    this.end = end;
    this.stderr = stderr;
  }
};

// ../../../../node_modules/@zukhruf/model-discovery/dist/folder-problem.js
var refusals = ["EACCES", "EPERM"];
function isDeadlock(error) {
  return Error.isError(error) && "errno" in error && error.errno === -constants2.errno.EDEADLK;
}
function folderRefusal(error) {
  if (isMissingFileError(error))
    return "absent";
  const code = isDeadlock(error) ? "EDEADLK" : refusals.find((each) => isErrno(error, each));
  if (code === void 0)
    throw error;
  return code;
}

// ../../../../node_modules/@zukhruf/model-discovery/dist/folder-tree.js
import { lstat, opendir, readdir, stat } from "node:fs/promises";
import { basename, dirname, extname as extname2, join, matchesGlob, sep } from "node:path";
var modelExtensions = /* @__PURE__ */ new Set([
  ".gguf",
  ".ggml",
  ".safetensors",
  ".onnx",
  ".ort",
  ".onnx_data",
  ".onnx.data",
  ".pt",
  ".pth",
  ".ckpt",
  ".tflite",
  ".litertlm",
  ".h5",
  ".hdf5",
  ".keras",
  ".mlmodel"
]);
var ambiguousExtensions = /* @__PURE__ */ new Set([
  ".bin",
  ".dat",
  ".model",
  ".weights"
]);
var ambiguousLeastBytes = 1024 * 1024;
var coremlFolders = /* @__PURE__ */ new Set([
  ".mlmodelc",
  ".mlpackage"
]);
function hasModelExtension(name) {
  const last = extname2(name);
  const lastTwo = extname2(name.slice(0, name.length - last.length)) + last;
  return modelExtensions.has(last.toLowerCase()) || modelExtensions.has(lastTwo.toLowerCase());
}
function candidateName(name) {
  const extension = extname2(name).toLowerCase();
  return extension === "" || hasModelExtension(name) || ambiguousExtensions.has(extension);
}
async function entryKind(entry, path) {
  if (entry.isDirectory())
    return "folder";
  if (entry.isFile())
    return "file";
  if (entry.isSymbolicLink())
    return "link";
  if (entry.isBlockDevice() || entry.isCharacterDevice() || entry.isFIFO() || entry.isSocket())
    return "other";
  const stats = await lstat(path);
  if (stats.isDirectory())
    return "folder";
  if (stats.isFile())
    return "file";
  return stats.isSymbolicLink() ? "link" : "other";
}
async function readFolder(folder, progressed) {
  const folders = [];
  const candidates = [];
  let configured = false;
  let onlyFolders = true;
  const unreadable = [];
  for await (const entry of await opendir(folder, { bufferSize: 256 })) {
    progressed();
    const path = join(folder, entry.name);
    let kind;
    try {
      kind = await entryKind(entry, path);
    } catch (error) {
      if (isMissingFileError(error))
        continue;
      throw error;
    }
    if (kind === "folder") {
      if (coremlFolders.has(extname2(entry.name).toLowerCase()))
        candidates.push(path);
      else if (entry.name !== ".git")
        folders.push(path);
      continue;
    }
    if (!entry.name.startsWith("."))
      onlyFolders = false;
    if (entry.name === "config.json" && kind === "file")
      configured = true;
    if (kind === "other" || !candidateName(entry.name))
      continue;
    let candidate;
    try {
      candidate = await isCandidate(path, entry.name);
    } catch (error) {
      const refusal = folderRefusal(error);
      if (refusal !== "absent")
        unreadable.push({ path, code: refusal });
      continue;
    } finally {
      progressed();
    }
    if (candidate)
      candidates.push(path);
  }
  return { folders, candidates, configured, onlyFolders, unreadable };
}
async function isCandidate(path, name) {
  let stats;
  try {
    stats = await stat(path, { throwIfNoEntry: false });
  } catch (error) {
    if (isErrno(error, "ELOOP"))
      return false;
    throw error;
  }
  if (stats?.isFile() !== true)
    return false;
  if (process.platform === "darwin" && stats.blocks === 0 && stats.size > 0)
    return false;
  if (hasModelExtension(name))
    return true;
  return stats.size >= ambiguousLeastBytes;
}

// ../../../../node_modules/@zukhruf/model-discovery/dist/walker.js
var concurrentFolders = 32;
var progressEveryMs = 1e3;
async function visit(folder, found, emit, clock) {
  emit({ type: "start", path: folder.path });
  let progressedAt = clock.performance.now();
  const progressed = () => {
    const now = clock.performance.now();
    if (now - progressedAt < progressEveryMs)
      return;
    progressedAt = now;
    emit({ type: "progress", path: folder.path });
  };
  try {
    let device;
    if (folder.kind === "root")
      device = (await stat2(folder.path)).dev;
    else {
      device = folder.device;
      if ((await lstat2(folder.path)).dev !== device)
        return;
    }
    const listing = await readFolder(folder.path, progressed);
    for (const path of listing.folders)
      found({ kind: "below", path, device });
    emit({
      type: "listed",
      path: folder.path,
      candidates: [...listing.candidates],
      configured: listing.configured,
      onlyFolders: listing.onlyFolders,
      unreadable: [...listing.unreadable]
    });
  } catch (error) {
    const refusal = folderRefusal(error);
    if (refusal !== "absent")
      emit({ type: "refused", path: folder.path, code: refusal });
  } finally {
    emit({ type: "done", path: folder.path });
  }
}
async function walk(roots, emit, clock) {
  const queue = roots.map((path) => ({ kind: "root", path }));
  let head = 0;
  const next = () => {
    const folder = queue[head];
    if (folder === void 0)
      return void 0;
    head += 1;
    if (head > 4096 && head * 2 > queue.length) {
      queue.splice(0, head);
      head = 0;
    }
    return folder;
  };
  await ErrGroup.run({ limit: concurrentFolders, signal: void 0 }, async (group) => {
    const work = async () => {
      for (let folder = next(); folder !== void 0; folder = next())
        await visit(folder, found, emit, clock);
    };
    const found = (folder) => {
      queue.push(folder);
      group.tryGo(work);
    };
    while (head < queue.length && group.tryGo(work)) {
    }
  });
}
await walk(process.argv.slice(2), (event) => {
  process.stdout.write(`${JSON.stringify(event)}
`);
}, globalThis);
