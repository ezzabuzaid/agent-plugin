// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// src/files.ts
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
var codeOf = (error) => Error.isError(error) && "code" in error ? error.code : void 0;
var expandHome = (path) => path.startsWith("~/") ? `${homedir()}${path.slice(1)}` : path;
async function readText(path) {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    const code = codeOf(error);
    if (code === "ENOENT" || code === "EISDIR" || code === "ENOTDIR")
      return void 0;
    throw error;
  }
}

export {
  codeOf,
  expandHome,
  readText
};
