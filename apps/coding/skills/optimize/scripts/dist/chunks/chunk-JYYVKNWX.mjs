import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  Backoff,
  ErrorScope,
  delay
} from "./chunk-IDZITGVM.mjs";

// node_modules/@zukhruf/fs/dist/atomic-write.js
import { chmod, rm, writeFile } from "node:fs/promises";

// node_modules/@zukhruf/fs/dist/draft.js
import { randomUUID } from "node:crypto";
var draftOf = (path) => `${path}.${randomUUID()}.tmp`;
var draftSuffixLength = draftOf("").length;

// node_modules/@zukhruf/fs/dist/replace-file.js
import { rename } from "node:fs/promises";

// node_modules/@zukhruf/fs/dist/errno.js
function isErrno(error, code) {
  return Error.isError(error) && "code" in error && error.code === code;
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

// node_modules/@zukhruf/fs/dist/replace-file.js
function replaceFile(draft, path, clock) {
  return patiently(() => rename(draft, path), { clock });
}

// node_modules/@zukhruf/fs/dist/atomic-write.js
async function atomicWrite(path, content, { clock, mode }) {
  const draft = draftOf(path);
  try {
    await writeFile(draft, content, { mode });
    if (mode !== void 0)
      await chmod(draft, mode);
    await replaceFile(draft, path, clock);
  } catch (error) {
    await rm(draft, { force: true });
    throw error;
  }
}

// node_modules/@zukhruf/fs/dist/directory-hash.js
var bufferBytes = 1024 * 1024;

// node_modules/@zukhruf/fs/dist/errors.js
var errors = new ErrorScope("@zukhruf/fs");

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

export {
  isErrno,
  atomicWrite
};
