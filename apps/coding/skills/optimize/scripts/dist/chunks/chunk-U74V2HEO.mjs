import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  Backoff,
  ErrorScope,
  delay
} from "./chunk-6IPOAXSM.mjs";

// node_modules/@zukhruf/fs/dist/atomic-write.js
import { chmod, writeFile } from "node:fs/promises";

// node_modules/@zukhruf/fs/dist/pending-file.js
import { lstat, unlink } from "node:fs/promises";

// node_modules/@zukhruf/fs/dist/draft.js
import { randomUUID } from "node:crypto";
var draftOf = (path) => `${path}.${randomUUID()}.tmp`;
var draftSuffixLength = draftOf("").length;

// node_modules/@zukhruf/fs/dist/errno.js
function isErrno(error, code) {
  return Error.isError(error) && "code" in error && error.code === code;
}
function isMissingFileError(error) {
  return isErrno(error, "ENOENT") || isErrno(error, "ENOTDIR");
}

// node_modules/@zukhruf/fs/dist/patiently.js
var PATIENCE = 1e3;
var PATIENCE_BACKOFF = new Backoff({
  initial: 5,
  multiplier: 2,
  max: 100,
  jitter: { kind: "none" }
});
function isRefusedForNow(error) {
  return process.platform === "win32" && ["EPERM", "EACCES", "EBUSY"].some((code) => isErrno(error, code));
}
async function patiently(operation, { clock }) {
  const started = clock.performance.now();
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!isRefusedForNow(error) || clock.performance.now() - started > PATIENCE)
        throw error;
      await delay(PATIENCE_BACKOFF.duration(attempt), {
        clock,
        signal: void 0
      });
    }
  }
}

// node_modules/@zukhruf/fs/dist/errors.js
var errors = new ErrorScope("@zukhruf/fs");

// node_modules/@zukhruf/fs/dist/pending-file-warning.js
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

// node_modules/@zukhruf/fs/dist/replace-file.js
import { rename } from "node:fs/promises";
function replaceFile(draft, path, clock) {
  return patiently(() => rename(draft, path), { clock });
}

// node_modules/@zukhruf/fs/dist/pending-file.js
var PendingFile = class {
  /** The path of the draft, beside `path`, which the caller writes. */
  draft;
  #path;
  #clock;
  /** `clock` runs the waits of `replace` and of the disposal while Windows refuses the file for a moment: `globalThis` in production. */
  constructor(path, { clock }) {
    this.draft = draftOf(path);
    this.#path = path;
    this.#clock = clock;
  }
  /** Moves the draft over `path` in one step. It rejects with the error of the rename: `ENOENT` when no draft is there. */
  async replace() {
    await replaceFile(this.draft, this.#path, this.#clock);
  }
  /** Removes a draft that no `replace` moved. It never rejects: a draft that it cannot remove stays, and the process gets a `PendingFileWarning`. */
  async [Symbol.asyncDispose]() {
    try {
      await patiently(() => unlink(this.draft), { clock: this.#clock });
    } catch (error) {
      if (!saysNoDraft(error) && await mayBeThere(this.draft))
        process.emitWarning(new PendingFileWarning(error, { draft: this.draft }));
    }
  }
};
async function mayBeThere(draft) {
  try {
    await lstat(draft);
    return true;
  } catch (error) {
    return !saysNoDraft(error);
  }
}
function saysNoDraft(error) {
  return isMissingFileError(error) || isErrno(error, "ENAMETOOLONG") || isErrno(error, "ELOOP") || isErrno(error, "ERR_INVALID_ARG_VALUE");
}

// node_modules/@zukhruf/fs/dist/atomic-write.js
async function atomicWrite(path, content, { clock, mode }) {
  await using pending = new PendingFile(path, { clock });
  await writeFile(pending.draft, content, { mode });
  if (mode !== void 0)
    await chmod(pending.draft, mode);
  await pending.replace();
}

// node_modules/@zukhruf/fs/dist/create-exclusive-warning.js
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

// node_modules/@zukhruf/fs/dist/directory-hash.js
var bufferBytes = 1024 * 1024;

// node_modules/@zukhruf/fs/dist/file-not-found-error.js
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

// node_modules/@zukhruf/fs/dist/network-directory-error.js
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

// node_modules/@zukhruf/fs/dist/unexpected-end-of-file-error.js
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

// node_modules/@zukhruf/fs/dist/random-access-file.js
var READ_LENGTH = 2 ** 30;

export {
  isErrno,
  atomicWrite
};
