// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  shellSegments
} from "./chunk-MZYK24W6.mjs";
import "./chunk-2UR44S2X.mjs";

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/memory.ts
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
var SHRINK = String.raw`\b(?:compact|compress|condense|shorten|shrink|trim|rewrite|consolidate)\w*`;
var SHRINK_VERB = new RegExp(String.raw`${SHRINK}\b`, "i");
var SHRINKS_MEMORY = new RegExp(
  String.raw`${SHRINK}\s+(?:[\w'-]+\s+){0,4}(?:\S*(?:\bMEMORY\.md|/memory/\S+\.md)|index\b|memory files?\b)`,
  "i"
);
var SIZE = String.raw`\b(?:under|below|to|within|at most|about|~)\s*~?\d+(?:\.\d+)?\s*`;
var FILE_SIZE = new RegExp(String.raw`${SIZE}(?:KB|K|KiB|bytes)\b`, "i");
var SIZE_TARGET = new RegExp(
  String.raw`${SIZE}(?:KB|K|KiB|bytes|lines|chars|characters)\b`,
  "i"
);
function ordersAShrink(sentence) {
  return SHRINK_VERB.test(sentence) && FILE_SIZE.test(sentence) || SHRINKS_MEMORY.test(sentence) && SIZE_TARGET.test(sentence);
}
var QUOTED = String.raw`(?:"[^"\n]*"|\x60[^\x60\n]*\x60|“[^”\n]*”)`;
var QUOTED_EXAMPLES = new RegExp(
  String.raw`\b(?:for example|for instance|e\.g\.|such as|tests? that)[\s,:]*${QUOTED}(?:\s*(?:,|or|and)\s*${QUOTED})*`,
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
var MEMORY_FOLDER = /\/\.claude\/projects\/[^/]+\/memory\/?$/;
var NAMES_MEMORY_INDEX = /(?:^|[/\s'"`=(,])MEMORY\.md\b/;
var NAMES_MEMORY_FOLDER = /\.claude\/projects\/[^/\s'"`]+\/memory\b|\.claude['"`]\s*,\s*['"`]projects\b/;
var SCRIPT_WRITE = /\b(?:writeFileSync|writeFile|write_text|write_bytes|writeTextFile|renameSync|rename|rmSync|unlinkSync|unlink|truncateSync|truncate)\s*\(|\bBun\.write\b|\bopen\s*\([^)]*,\s*['"`][wx+][^'"`]*['"`]|\bFile\.write\b/;
var INTERPRETER = /^(?:node|bun|deno|python\d*(?:\.\d+)?|ruby|perl|tsx)$/;
var WRAPPERS = /* @__PURE__ */ new Set(["sudo", "env", "nohup", "time", "command", "exec"]);
var TIMEOUT = /^g?timeout$/;
function directoryOf(word, from) {
  if (word === void 0 || word === "~") return homedir();
  const path = word.startsWith("~/") ? join(homedir(), word.slice(2)) : word;
  if (isAbsolute(path)) return path;
  return from === void 0 ? void 0 : resolve(from, path);
}
var isCd = (words) => words[0]?.replace(/^[({]+/, "") === "cd";
function programAt(words) {
  let at = 0;
  while (at < words.length) {
    const word = words[at]?.replace(/^[({]+/, "") ?? "";
    if (/^\w+=/.test(word) || WRAPPERS.has(word)) at++;
    else if (TIMEOUT.test(word)) {
      at++;
      while (words[at]?.startsWith("-"))
        at += /^-[sk]$/.test(words[at] ?? "") ? 2 : 1;
      at++;
    } else break;
  }
  return at;
}
function isMemoryIndex(word, directory) {
  if (!/(?:^|\/)MEMORY\.md$/.test(word)) return false;
  const path = directoryOf(word, directory);
  return path !== void 0 && MEMORY_INDEX.test(path);
}
function redirectsOver(codeWords, words, directory) {
  return codeWords.some((code, at) => {
    const redirect = /^(?:\d*|&)>(?!>|&)(.*)$/.exec(code);
    if (!redirect || code.includes(">>")) return false;
    const target = redirect[1] !== void 0 && redirect[1] !== "" ? words[at]?.slice(code.length - redirect[1].length) : words[at + 1];
    return target !== void 0 && isMemoryIndex(target, directory);
  });
}
function writtenOperands(program, args) {
  const operands = args.filter((word) => !word.startsWith("-"));
  if (["mv", "rm", "truncate"].includes(program)) return operands;
  if (["cp", "install", "ln"].includes(program)) return operands.slice(-1);
  return [];
}
function overwritesMemoryIndex(command, cwd) {
  let directory = cwd;
  for (const { code, words } of shellSegments(command.replaceAll(">|", ">"))) {
    const codeWords = code.trim().split(/\s+/).filter(Boolean);
    if (isCd(words)) {
      if (words[1] !== "-") directory = directoryOf(words[1], directory);
      continue;
    }
    if (redirectsOver(codeWords, words, directory)) return true;
    const at = programAt(words);
    const program = words[at]?.split("/").at(-1) ?? "";
    const args = words.slice(at + 1);
    const namesIndex = args.some((word) => isMemoryIndex(word, directory));
    if (program === "tee" && namesIndex && !args.some((word) => /^-\w*a|^--append$/.test(word)))
      return true;
    if ((program === "sed" || program === "perl") && namesIndex && args.some((word) => /^-\w*i|^--in-place/.test(word)))
      return true;
    if (program === "dd" && args.some(
      (word) => word.startsWith("of=") && isMemoryIndex(word.slice(3), directory)
    ))
      return true;
    if (writtenOperands(program, args).some(
      (word) => isMemoryIndex(word, directory)
    ))
      return true;
    if (INTERPRETER.test(program)) {
      const script = code.includes("<<") ? command : words.join(" ");
      if (SCRIPT_WRITE.test(script) && NAMES_MEMORY_INDEX.test(script) && (NAMES_MEMORY_FOLDER.test(script) || directory !== void 0 && MEMORY_FOLDER.test(directory)))
        return true;
    }
  }
  return false;
}
var DENY = "A MEMORY.md compaction is the user's to start (memory-compaction-needs-consent). Add your line above line ~190 and leave the rest.";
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
        if (input.tool_name === "Bash") {
          return typeof tool?.command === "string" && overwritesMemoryIndex(
            tool.command,
            typeof input.cwd === "string" ? input.cwd : void 0
          );
        }
        return false;
      } catch {
        return false;
      }
    },
    deny: (input) => input.tool_name === "Bash" ? `${DENY} A Bash command may only append to it (>>, tee -a); make any other change with Edit.` : DENY
  }
];
export {
  memoryGuards
};
