import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  Backoff,
  delay
} from "./chunk-NSAKXB3Z.mjs";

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

export {
  isErrno,
  atomicWrite
};
