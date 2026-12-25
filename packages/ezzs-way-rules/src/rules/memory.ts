import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';

import type { GuardRule } from '@deepagents/experimental/coding-agent-reminders';

import { shellSegments } from './shell.ts';

// Claude Code's own notice ("Rewrite it to under 17.1KB now") is not the
// user's consent: he answers a compaction offer with "Leave it"
// (memory-compaction-needs-consent). The notice is built into Claude Code, so
// the guard sits on what an agent does after it: a brief that orders the
// compaction, or a Write or Edit that drops index lines.

// A brief that asks to make MEMORY.md smaller than a size: "Rewrite it to under
// 17.1KB", "compact MEMORY.md to about 15 KB", "trim the index below 200 lines".
// The verb and the size share one sentence, and either the size is a file size
// or the verb's object is the index or a memory file. So "never rewrite
// history", a report "under 30 lines" and a report of counts "(trimmed, pruned,
// kept) in under 25 lines" are not an order (#6171).
const SHRINK = String.raw`\b(?:compact|compress|condense|shorten|shrink|trim|rewrite|consolidate)\w*`;
const SHRINK_VERB = new RegExp(String.raw`${SHRINK}\b`, 'i');
// The object follows the verb within four words, with no punctuation between.
const SHRINKS_MEMORY = new RegExp(
  String.raw`${SHRINK}\s+(?:[\w'-]+\s+){0,4}(?:\S*(?:\bMEMORY\.md|/memory/\S+\.md)|index\b|memory files?\b)`,
  'i',
);
const SIZE = String.raw`\b(?:under|below|to|within|at most|about|~)\s*~?\d+(?:\.\d+)?\s*`;
const FILE_SIZE = new RegExp(String.raw`${SIZE}(?:KB|K|KiB|bytes)\b`, 'i');
const SIZE_TARGET = new RegExp(
  String.raw`${SIZE}(?:KB|K|KiB|bytes|lines|chars|characters)\b`,
  'i',
);

function ordersAShrink(sentence: string): boolean {
  return (
    (SHRINK_VERB.test(sentence) && FILE_SIZE.test(sentence)) ||
    (SHRINKS_MEMORY.test(sentence) && SIZE_TARGET.test(sentence))
  );
}

// A quoted order that a framing phrase gives as an example or a test case is
// not an order: 'keep tests that a real order (for example "<order>", "<order>")
// is still refused' (#6233). A quoted order with no framing phrase still is.
const QUOTED = String.raw`(?:"[^"\n]*"|\x60[^\x60\n]*\x60|“[^”\n]*”)`;
const QUOTED_EXAMPLES = new RegExp(
  String.raw`\b(?:for example|for instance|e\.g\.|such as|tests? that)[\s,:]*${QUOTED}(?:\s*(?:,|or|and)\s*${QUOTED})*`,
  'gi',
);

function briefsACompaction(prompt: string): boolean {
  return (
    /\bMEMORY\.md\b/.test(prompt) &&
    prompt
      .replace(QUOTED_EXAMPLES, '')
      .split(/(?<=[.!?])\s+|\n/)
      .some(ordersAShrink)
  );
}

// The index of an auto-memory folder: ~/.claude/projects/<project>/memory/MEMORY.md.
const MEMORY_INDEX = /\/\.claude\/projects\/[^/]+\/memory\/MEMORY\.md$/;
// An index entry is a list line: "- [Title](file.md) — hook".
const INDEX_LINE = /^\s*[-*] \[/;
// A Write or Edit may drop one index line, or at most this share of the index lines on
// disk: removing a stale entry passes, a compaction does not.
const MAX_DROPPED_SHARE = 0.1;

function indexLines(text: string): string[] {
  return text.split('\n').filter((line) => INDEX_LINE.test(line));
}

function dropsIndexLines(before: string, after: string): boolean {
  const old = indexLines(before);
  if (old.length === 0) return false;
  const kept = new Set(indexLines(after));
  const dropped = old.filter((line) => !kept.has(line)).length;
  return dropped > Math.max(1, old.length * MAX_DROPPED_SHARE);
}

// The index on disk against the file the call leaves. A missing file is a new
// index, which drops nothing.
async function dropsIndexLinesOnDisk(
  filePath: string,
  after: (before: string) => string,
): Promise<boolean> {
  let before: string;
  try {
    before = await readFile(filePath, 'utf8');
  } catch {
    return false;
  }
  return dropsIndexLines(before, after(before));
}

// The file an Edit leaves. The replacement is a function, so a `$&` in
// new_string is inserted as written, as the Edit tool does; an old_string that
// is not in the file leaves it unchanged (the Edit tool then fails on its own).
function edited(
  before: string,
  oldString: string,
  newString: string,
  replaceAll: unknown,
): string {
  return replaceAll === true
    ? before.replaceAll(oldString, () => newString)
    : before.replace(oldString, () => newString);
}

// A Bash command cannot be diffed before it runs, so the guard routes by kind:
// it refuses every write of an auto-memory MEMORY.md that is not a pure append
// (>>, tee -a, appendFileSync), since only an append cannot remove a line. On
// 2026-12-18 a session cut 30 of 168 index lines with
// `cd ~/.claude/projects/<p>/memory && node -e '… writeFileSync("MEMORY.md", …)'` (#9295).
const MEMORY_FOLDER = /\/\.claude\/projects\/[^/]+\/memory\/?$/;
const NAMES_MEMORY_INDEX = /(?:^|[/\s'"`=(,])MEMORY\.md\b/;
const NAMES_MEMORY_FOLDER =
  /\.claude\/projects\/[^/\s'"`]+\/memory\b|\.claude['"`]\s*,\s*['"`]projects\b/;
// Writes that replace or remove a file; an append (appendFileSync, open(…, 'a')) is not one.
const SCRIPT_WRITE =
  /\b(?:writeFileSync|writeFile|write_text|write_bytes|writeTextFile|renameSync|rename|rmSync|unlinkSync|unlink|truncateSync|truncate)\s*\(|\bBun\.write\b|\bopen\s*\([^)]*,\s*['"`][wx+][^'"`]*['"`]|\bFile\.write\b/;
const INTERPRETER = /^(?:node|bun|deno|python\d*(?:\.\d+)?|ruby|perl|tsx)$/;
// Programs that run the program after them; timeout's duration and options are skipped too.
const WRAPPERS = new Set(['sudo', 'env', 'nohup', 'time', 'command', 'exec']);
const TIMEOUT = /^g?timeout$/;

// Copied from directoryOf, isCd and the cd walk in verification.ts
// (docs/copied-code.md C22): memory.ts needs the same cd tracking for a
// relative MEMORY.md. Mirror a fix in both; extract at a third rule (#9306).
function directoryOf(word: string | undefined, from: string | undefined) {
  if (word === undefined || word === '~') return homedir();
  const path = word.startsWith('~/') ? join(homedir(), word.slice(2)) : word;
  if (isAbsolute(path)) return path;
  return from === undefined ? undefined : resolve(from, path);
}
const isCd = (words: string[]) => words[0]?.replace(/^[({]+/, '') === 'cd';

// The index of program in words, after variable assignments and wrappers.
function programAt(words: string[]): number {
  let at = 0;
  while (at < words.length) {
    const word = words[at]?.replace(/^[({]+/, '') ?? '';
    if (/^\w+=/.test(word) || WRAPPERS.has(word)) at++;
    else if (TIMEOUT.test(word)) {
      at++;
      while (words[at]?.startsWith('-'))
        at += /^-[sk]$/.test(words[at] ?? '') ? 2 : 1;
      at++;
    } else break;
  }
  return at;
}

function isMemoryIndex(word: string, directory: string | undefined): boolean {
  if (!/(?:^|\/)MEMORY\.md$/.test(word)) return false;
  const path = directoryOf(word, directory);
  return path !== undefined && MEMORY_INDEX.test(path);
}

// A `>` redirect (not `>>`, not `>&fd`) whose target is the index. codeWords
// has each quoted string emptied, so a `>` inside quotes is no redirect.
function redirectsOver(
  codeWords: string[],
  words: string[],
  directory: string | undefined,
): boolean {
  return codeWords.some((code, at) => {
    const redirect = /^(?:\d*|&)>(?!>|&)(.*)$/.exec(code);
    if (!redirect || code.includes('>>')) return false;
    const target =
      redirect[1] !== undefined && redirect[1] !== ''
        ? words[at]?.slice(code.length - redirect[1].length)
        : words[at + 1];
    return target !== undefined && isMemoryIndex(target, directory);
  });
}

// mv, rm and truncate remove every operand; cp, install and ln replace the last one.
function writtenOperands(program: string, args: string[]): string[] {
  const operands = args.filter((word) => !word.startsWith('-'));
  if (['mv', 'rm', 'truncate'].includes(program)) return operands;
  if (['cp', 'install', 'ln'].includes(program)) return operands.slice(-1);
  return [];
}

function overwritesMemoryIndex(
  command: string,
  cwd: string | undefined,
): boolean {
  let directory = cwd;
  // shellSegments splits at a `|`, so `>|` (clobber) is read as the `>` it is.
  for (const { code, words } of shellSegments(command.replaceAll('>|', '>'))) {
    const codeWords = code.trim().split(/\s+/).filter(Boolean);
    if (isCd(words)) {
      if (words[1] !== '-') directory = directoryOf(words[1], directory);
      continue;
    }
    if (redirectsOver(codeWords, words, directory)) return true;
    const at = programAt(words);
    const program = words[at]?.split('/').at(-1) ?? '';
    const args = words.slice(at + 1);
    const namesIndex = args.some((word) => isMemoryIndex(word, directory));
    if (
      program === 'tee' &&
      namesIndex &&
      !args.some((word) => /^-\w*a|^--append$/.test(word))
    )
      return true;
    if (
      (program === 'sed' || program === 'perl') &&
      namesIndex &&
      args.some((word) => /^-\w*i|^--in-place/.test(word))
    )
      return true;
    if (
      program === 'dd' &&
      args.some(
        (word) =>
          word.startsWith('of=') && isMemoryIndex(word.slice(3), directory),
      )
    )
      return true;
    if (
      writtenOperands(program, args).some((word) =>
        isMemoryIndex(word, directory),
      )
    )
      return true;
    if (INTERPRETER.test(program)) {
      // A heredoc body is not in the segment's words; the whole command holds it.
      const script = code.includes('<<') ? command : words.join(' ');
      if (
        SCRIPT_WRITE.test(script) &&
        NAMES_MEMORY_INDEX.test(script) &&
        (NAMES_MEMORY_FOLDER.test(script) ||
          (directory !== undefined && MEMORY_FOLDER.test(directory)))
      )
        return true;
    }
  }
  return false;
}

const DENY =
  "A MEMORY.md compaction is the user's to start (memory-compaction-needs-consent). Add your line above line ~190 and leave the rest.";

export const memoryGuards: GuardRule[] = [
  {
    id: 'memory-compaction-is-the-users',
    // The library denies when a guard throws; this guard must fail open.
    when: async (input) => {
      try {
        const tool = input.tool_input;
        if (input.tool_name === 'Agent') {
          return (
            typeof tool?.prompt === 'string' && briefsACompaction(tool.prompt)
          );
        }
        if (input.tool_name === 'Write') {
          const { file_path: filePath, content } = tool ?? {};
          return (
            typeof filePath === 'string' &&
            typeof content === 'string' &&
            MEMORY_INDEX.test(filePath) &&
            (await dropsIndexLinesOnDisk(filePath, () => content))
          );
        }
        if (input.tool_name === 'Edit') {
          const {
            file_path: filePath,
            old_string: oldString,
            new_string: newString,
            replace_all: replaceAll,
          } = tool ?? {};
          return (
            typeof filePath === 'string' &&
            typeof oldString === 'string' &&
            typeof newString === 'string' &&
            MEMORY_INDEX.test(filePath) &&
            (await dropsIndexLinesOnDisk(filePath, (before) =>
              edited(before, oldString, newString, replaceAll),
            ))
          );
        }
        if (input.tool_name === 'Bash') {
          return (
            typeof tool?.command === 'string' &&
            overwritesMemoryIndex(
              tool.command,
              typeof input.cwd === 'string' ? input.cwd : undefined,
            )
          );
        }
        return false;
      } catch {
        return false;
      }
    },
    deny: (input) =>
      input.tool_name === 'Bash'
        ? `${DENY} A Bash command may only append to it (>>, tee -a); make any other change with Edit.`
        : DENY,
  },
];
