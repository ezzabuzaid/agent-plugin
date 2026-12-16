import { readFile } from 'node:fs/promises';

import type { GuardRule } from '@deepagents/experimental/coding-agent-reminders';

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
  String.raw`${SHRINK}\s+(?:[\w'-]+\s+){0,4}(?:[\x60"']?\S*(?:\bMEMORY\.md|/memory/\S+\.md)|index\b|memory files?\b)`,
  'i',
);
const SIZE = String.raw`\b(?:under|below|to|within|at most|about|~)\s*~?\d+(?:\.\d+)?\s*`;
const FILE_SIZE = new RegExp(String.raw`${SIZE}(?:KB|kB|K|KiB|bytes)\b`, 'i');
const SIZE_TARGET = new RegExp(
  String.raw`${SIZE}(?:KB|kB|K|KiB|bytes|lines|chars|characters)\b`,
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
  String.raw`\b(?:for example|for instance|e\.g\.|such as|tests? that)[\s,:]*${QUOTED}(?:\s*(?:,|\bor\b|\band\b)\s*${QUOTED})*`,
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
        return false;
      } catch {
        return false;
      }
    },
    deny: "A MEMORY.md compaction is the user's to start (memory-compaction-needs-consent). Add your line above line ~190 and leave the rest.",
  },
];
