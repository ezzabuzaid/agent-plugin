// Built from scripts/src by build.ts: edit the source, then run `npm run build`.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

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
    row.plugin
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
  __require,
  __commonJS,
  __toESM,
  parseSpec,
  memberOf,
  pinnedSpecs,
  readCatalog
};
