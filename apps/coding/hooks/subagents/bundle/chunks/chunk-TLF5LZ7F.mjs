// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// src/files.ts
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
var codeOf = (error) => Error.isError(error) && "code" in error ? error.code : void 0;
var expandHome = (path) => path === "~" || path.startsWith("~/") ? `${homedir()}${path.slice(1)}` : path;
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

// src/handback.ts
var HANDBACK_WORDS = 300;
var wordCount = (text) => text.split(/\s+/).filter(Boolean).length;
var cut = (line, words, ending = "\u2026") => {
  const parts = line.split(/\s+/).filter(Boolean);
  return parts.length <= words ? line : `${parts.slice(0, words).join(" ")} ${ending}`;
};
async function handbackReport(message) {
  const problems = [];
  const words = wordCount(message);
  if (words > HANDBACK_WORDS)
    problems.push(
      `The hand-back has ${words} words; keep it to ${HANDBACK_WORDS} and leave the rest in the report.`
    );
  const paths = [
    ...message.matchAll(/(?<![\w:/.~-])(?:~|\/)[^\s`'")\]]+\.md\b/g)
  ].map((match) => match[0]);
  const labelled = message.match(
    /^Report:\s*((?:~|\/)[^\s`'")\]]+\.md)\b/m
  )?.[1];
  const path = labelled ?? paths.at(-1);
  const report = path === void 0 ? void 0 : await readText(expandHome(path));
  if (report === void 0)
    problems.push(
      path === void 0 ? "The hand-back names no report file; write the report and name its path." : `The report ${path} does not exist; write it, then hand back its path.`
    );
  return { problems, report };
}

export {
  codeOf,
  expandHome,
  readText,
  HANDBACK_WORDS,
  wordCount,
  cut,
  handbackReport
};
