// Built from hook.ts and rules/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import "./chunk-66BOEFZ3.mjs";

// rules/memory.ts
import { readFile } from "node:fs/promises";
var SHRINK = String.raw`\b(?:compact|compress|condense|shorten|shrink|trim|rewrite|consolidate)\w*`;
var SHRINK_VERB = new RegExp(String.raw`${SHRINK}\b`, "i");
var SHRINKS_MEMORY = new RegExp(
  String.raw`${SHRINK}\s+(?:[\w'-]+\s+){0,4}(?:[\x60"']?\S*(?:\bMEMORY\.md|/memory/\S+\.md)|index\b|memory files?\b)`,
  "i"
);
var SIZE = String.raw`\b(?:under|below|to|within|at most|about|~)\s*~?\d+(?:\.\d+)?\s*`;
var FILE_SIZE = new RegExp(String.raw`${SIZE}(?:KB|kB|K|KiB|bytes)\b`, "i");
var SIZE_TARGET = new RegExp(
  String.raw`${SIZE}(?:KB|kB|K|KiB|bytes|lines|chars|characters)\b`,
  "i"
);
function ordersAShrink(sentence) {
  return SHRINK_VERB.test(sentence) && FILE_SIZE.test(sentence) || SHRINKS_MEMORY.test(sentence) && SIZE_TARGET.test(sentence);
}
var QUOTED = String.raw`(?:"[^"\n]*"|\x60[^\x60\n]*\x60|“[^”\n]*”)`;
var QUOTED_EXAMPLES = new RegExp(
  String.raw`\b(?:for example|for instance|e\.g\.|such as|tests? that)[\s,:]*${QUOTED}(?:\s*(?:,|\bor\b|\band\b)\s*${QUOTED})*`,
  "gi"
);
function briefsACompaction(prompt) {
  return /\bMEMORY\.md\b/.test(prompt) && prompt.replace(QUOTED_EXAMPLES, "").split(/(?<=[.!?])\s+|\n/).some(ordersAShrink);
}
var MEMORY_INDEX = /\/\.claude\/projects\/[^/]+\/memory\/MEMORY\.md$/;
var INDEX_LINE = /^\s*[-*] \[/;
var MAX_DROPPED_SHARE = 0.1;
function indexLines(text) {
  return text.split("\n").filter((line) => INDEX_LINE.test(line));
}
function dropsIndexLines(before, after) {
  const old = indexLines(before);
  if (old.length === 0) return false;
  const kept = new Set(indexLines(after));
  const dropped = old.filter((line) => !kept.has(line)).length;
  return dropped > Math.max(1, old.length * MAX_DROPPED_SHARE);
}
async function dropsIndexLinesOnDisk(filePath, after) {
  let before;
  try {
    before = await readFile(filePath, "utf8");
  } catch {
    return false;
  }
  return dropsIndexLines(before, after(before));
}
function edited(before, oldString, newString, replaceAll) {
  return replaceAll === true ? before.replaceAll(oldString, () => newString) : before.replace(oldString, () => newString);
}
var memoryGuards = [
  {
    id: "memory-compaction-is-the-users",
    // The library denies when a guard throws; this guard must fail open.
    when: async (input) => {
      try {
        const tool = input.tool_input;
        if (input.tool_name === "Agent") {
          return typeof tool?.prompt === "string" && briefsACompaction(tool.prompt);
        }
        if (input.tool_name === "Write") {
          const { file_path: filePath, content } = tool ?? {};
          return typeof filePath === "string" && typeof content === "string" && MEMORY_INDEX.test(filePath) && await dropsIndexLinesOnDisk(filePath, () => content);
        }
        if (input.tool_name === "Edit") {
          const {
            file_path: filePath,
            old_string: oldString,
            new_string: newString,
            replace_all: replaceAll
          } = tool ?? {};
          return typeof filePath === "string" && typeof oldString === "string" && typeof newString === "string" && MEMORY_INDEX.test(filePath) && await dropsIndexLinesOnDisk(
            filePath,
            (before) => edited(before, oldString, newString, replaceAll)
          );
        }
        return false;
      } catch {
        return false;
      }
    },
    deny: "A MEMORY.md compaction is the user's to start (memory-compaction-needs-consent). Add your line above line ~190 and leave the rest."
  }
];
export {
  memoryGuards
};
