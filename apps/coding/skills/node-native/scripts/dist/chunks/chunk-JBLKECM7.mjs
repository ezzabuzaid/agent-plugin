// Built from scripts/src by build.ts: edit the source, then run `npm run build`.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// scripts/src/catalog.mjs
import { readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
var SPEC = /^((?:@[^/@\s]+\/)?[^/@\s]+)(?:@(\d+\.\d+\.\d[^/\s]*))?(\/\S+)?$/;
function parseSpec(spec) {
  const match = SPEC.exec(spec);
  return match ? { name: match[1], version: match[2], subpath: match[3] } : null;
}
var memberOf = (key) => key.split(": ")[0];
var pinnedSpecs = (entry) => ({
  replaces: Object.keys(entry.replaces ?? {}),
  commands: Object.keys(entry.commands ?? {}),
  lint: Object.values(entry.lint ?? {}).flatMap((row) => [
    `eslint@${row.eslint}`,
    row.plugin,
    ..."parser" in row ? [row.parser] : []
  ])
});
async function readCatalog(directory, ids) {
  let files;
  try {
    files = await readdir(directory);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const entries = [];
  for (const file of files.filter((name) => name.endsWith(".mjs")).sort()) {
    const id = basename(file, ".mjs");
    if (ids && !ids.includes(id)) continue;
    const url = pathToFileURL(join(directory, file)).href;
    const { default: entry } = await import(url);
    entries.push({ id, url, entry });
  }
  return entries;
}

export {
  parseSpec,
  memberOf,
  pinnedSpecs,
  readCatalog
};
