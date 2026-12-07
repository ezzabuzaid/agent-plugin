// Shell traps that a machine can see in a Bash or Monitor command. Each check
// was measured against 45 days of real commands: under about 1 hit in 10 on good
// code. Word splitting, unmatched globs and `=word` have no check here: bash reads them
// as agents mean by default, and in zsh agent-shell.sh (beside this file) sets
// SH_WORD_SPLIT, NO_NOMATCH and NO_EQUALS.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';

import {
  BinCmdOperator,
  type BinaryCmd,
  type Node,
  type Stmt,
  type Word,
  walk,
} from 'sh-syntax/sync';

import {
  type Call,
  type CallWord,
  type Delimiter,
  HEREDOC_BODY,
  type PathFrame,
  SHELL_PRECOMMANDS,
  type ShellVariant,
  type UnreadableCommand,
  WRAPPERS,
  type Wrapper,
  type ZshContext,
  afterWrapper,
  parseCommand,
  redirection,
  splitSegments,
  splitWithDelimiters,
  tokenizeSegment,
  trimQuotes,
  unquote,
  walkCommands,
  withoutDataHeredocs,
  wordValue,
  zshWalk,
} from './shell-lex.ts';

export interface ShellCommand {
  command: string;
  tool: 'Bash' | 'Monitor';
  // The folder the session runs the command in, from the hook input.
  cwd: string;
  // The shell the tool runs the command in (CLAUDE_CODE_SHELL, else SHELL).
  dialect: Dialect;
}

export type Dialect = 'bash' | 'zsh';

// ---- zsh reads the text differently from bash ------------------------------

// zsh (when it is the Bash tool's shell, or a nested `zsh -c`) reads `$p:l…` as `$p` with the `:l` (lowercase)
// modifier, `:t` as tail, `:h` as head, and so on: `nx run $p:lint` runs
// `nx run <p>int`, and a loop over projects prints nothing, which looks like a
// clean run. Braces end the name (`${p}:lint`). Single quotes, `\$` and a heredoc
// with a quoted delimiter do not expand. Only these letters are modifiers of a
// parameter in zsh 5.9; after any other letter (`$p:build`, `$c:packages`) the
// colon and the word stay as written. `g`, `f` and `w` act only before a
// modifier (`$p:generate` is `:ge`), and `F` only before a delimiter.
const ZSH_MODIFIER = /^(?:[fgw]?[aAcehlPqQrstu]|F[^A-Za-z0-9\s])/;

function modifiedVariable(command: string): string | null {
  const text = command.replace(
    /<<-?\s*(['"])([A-Za-z_][A-Za-z0-9_]*)\1[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$)/g,
    '',
  );
  // A holder, since a variable assigned only inside the callback stays `null`
  // to the type checker after the walk.
  const first: {
    found?: { name: string; suffix: string; modifier: string };
  } = {};
  zshWalk(text, (i) => {
    if (first.found || text[i] !== '$') return;
    const match = text
      .slice(i)
      .match(/^\$([A-Za-z_][A-Za-z0-9_]*|[0-9]):([A-Za-z]\S*)/);
    const modifier = match?.[2]?.match(ZSH_MODIFIER)?.[0];
    if (match && modifier)
      first.found = {
        name: match[1]!,
        suffix: match[2]!.match(/^[A-Za-z][\w.-]*/)?.[0] ?? match[2]!,
        modifier,
      };
  });
  if (!first.found) return null;
  const { name, suffix, modifier } = first.found;
  return `Blocked: zsh reads \`$${name}:${suffix}\` as \`$${name}\` with the \`:${modifier}\` modifier, so the value changes before the command runs. Write \`\${${name}}:${suffix}\`.`;
}

// zsh keeps `status` for the last exit code and makes it read-only, and ties
// `path` to PATH: assigning either fails, or makes later commands "not found".
// Only shell assignments count: a word before the command, a name given to
// local/typeset/declare/export/readonly/integer/float, a `for`/`select` loop
// variable, and a name that `read` fills. An argument (`echo status=x`), quoted
// text and a heredoc body are not assignments.
const ZSH_RESERVED = new Set(['status', 'path']);
const DECLARATIONS = new Set([
  'local',
  'typeset',
  'declare',
  'export',
  'readonly',
  'integer',
  'float',
]);

function reservedAssignmentName(command: string): string | null {
  const reserved = (name: string | undefined) =>
    name && ZSH_RESERVED.has(name) ? name : null;
  for (const segment of splitSegments(command.replace(HEREDOC_BODY, '$1'))) {
    const raw = tokenizeSegment(segment);
    let i = 0;
    while (
      i < raw.length &&
      (/^(?:if|then|else|elif|do|while|until|time|!|\{|\()$/.test(raw[i]!) ||
        /^[A-Za-z_]\w*\(\)$/.test(raw[i]!))
    )
      i += 1;
    for (; i < raw.length; i += 1) {
      const name = raw[i]!.match(/^([A-Za-z_]\w*)(?:\[[^\]]*\])?\+?=/)?.[1];
      if (!name) break;
      if (reserved(name)) return name;
    }
    const [word, ...rest] = raw.slice(i);
    if (word === undefined) continue;
    if (DECLARATIONS.has(word)) {
      for (const token of rest) {
        const hit = reserved(token.match(/^([A-Za-z_]\w*)(?:=|$)/)?.[1]);
        if (hit) return hit;
      }
      continue;
    }
    if (word === 'for' || word === 'select') {
      const hit = reserved(rest[0]);
      if (hit) return hit;
      continue;
    }
    if (word !== 'read') continue;
    for (let j = 0; j < rest.length; j += 1) {
      const token = rest[j]!;
      if (redirection(token)) break;
      if (token === '-d' || token === '-u') {
        j += 1;
        continue;
      }
      if (token.startsWith('-')) continue;
      const hit = reserved(token.split('?')[0]);
      if (hit) return hit;
    }
  }
  return null;
}

function reservedAssignment(command: string): string | null {
  const name = reservedAssignmentName(command);
  if (!name) return null;
  return name === 'status'
    ? 'Blocked: zsh keeps `status` for the last exit code and makes it read-only, so this assignment fails. Use another name, such as `run_state`.'
    : 'Blocked: zsh ties `path` to PATH, so this assignment replaces PATH and the commands after it are not found. Use another name, such as `file_path`.';
}

// Takes each heredoc body out of the text, with the operator found by the walker,
// so an apostrophe in a body cannot flip the quote state and a "<<EOF" inside
// quotes is not an operator. HEREDOC_BODY misses `<<\EOF` and `<<'A-B'`.
const HEREDOC_OPERATOR =
  /^<<-?[ \t]*(?:'([^'\n]+)'|"([^"\n]+)"|\\([^\s;|&()<>]+)|([^\s;|&()<>'"\\]+))/;

function parseHeredocs(command: string): {
  text: string;
  bodies: { quoted: boolean; body: string }[];
} {
  let text = command;
  const bodies: { quoted: boolean; body: string }[] = [];
  if (!text.includes('<<')) return { text, bodies };
  let from = 0;
  for (;;) {
    let operatorAt = -1;
    zshWalk(text, (i, context) => {
      if (
        operatorAt !== -1 ||
        i < from ||
        context !== 'unquoted' ||
        text[i] !== '<'
      )
        return;
      if (text[i + 1] !== '<' || text[i + 2] === '<' || text[i - 1] === '<')
        return;
      if (HEREDOC_OPERATOR.test(text.slice(i, i + 200))) operatorAt = i;
    });
    if (operatorAt === -1) return { text, bodies };
    const match = text
      .slice(operatorAt, operatorAt + 200)
      .match(HEREDOC_OPERATOR)!;
    const delimiter = match[1] ?? match[2] ?? match[3] ?? match[4];
    const stripsTabs = match[0].startsWith('<<-');
    const lineEnd = text.indexOf('\n', operatorAt);
    from = operatorAt + match[0].length;
    if (lineEnd === -1) continue;
    let cursor = lineEnd + 1;
    let close = -1;
    let closeEnd = text.length;
    while (cursor <= text.length) {
      let end = text.indexOf('\n', cursor);
      if (end === -1) end = text.length;
      const line = text.slice(cursor, end);
      if ((stripsTabs ? line.replace(/^\t+/, '') : line) === delimiter) {
        close = cursor;
        closeEnd = end;
        break;
      }
      if (end === text.length) break;
      cursor = end + 1;
    }
    bodies.push({
      quoted: match[4] === undefined,
      body: text.slice(lineEnd + 1, close === -1 ? text.length : close),
    });
    text = text.slice(0, lineEnd) + text.slice(closeEnd);
  }
}

// One entry per character: its context, or undefined when the shell does not read
// it there (quoted text, a backslash pair, a comment). `edges` holds where a $( )
// opens and closes.
interface Contexts {
  at: (ZshContext | undefined)[];
  edges: Set<number>;
}

function contexts(text: string): Contexts {
  const at = new Array<ZshContext | undefined>(text.length);
  const edges = new Set<number>();
  zshWalk(
    text,
    (i, context) => {
      at[i] = context;
    },
    (i) => edges.add(i),
  );
  return { at, edges };
}

// Unquoted backticks are the same command substitution that $( ) is, so only the
// double-quoted form and the unquoted heredoc run text by accident. 2026-10-26: a
// backlog description ran a production `docker logs` that had just been denied.
function backtick(command: string): string | null {
  const { text, bodies } = parseHeredocs(command);
  for (const { quoted, body } of bodies) {
    if (!quoted && /(^|[^\\])(\\\\)*`/.test(body))
      return "Blocked: in an unquoted heredoc (<<EOF) zsh runs each `...` as a command before cat or the program reads the text. Quote the delimiter: <<'EOF'. If you do need a value in the text, use $( ) and escape every backtick as \\`.";
  }
  if (!text.includes('`')) return null;
  let hit = false;
  zshWalk(text, (i, context) => {
    if (context === 'double' && text[i] === '`') hit = true;
  });
  return hit
    ? 'Blocked: inside double quotes zsh runs each `...` as a command, and the text then holds its output. For text with code spans, use single quotes, or D=$(cat <<\'EOF\' on one line, the text, then EOF and ) on their own lines. If you meant to run it, use "$( )".'
    : null;
}

// bash keeps the exit codes of the last pipeline in PIPESTATUS (0-based), zsh in pipestatus
// (1-based). Each shell reads the other's name as an unset variable, so a check on it reads
// as success.
const OTHER_PIPESTATUS = {
  zsh: {
    name: 'PIPESTATUS',
    reason:
      'Blocked: PIPESTATUS is bash; in zsh it is always empty, so the check reads as success. Write $pipestatus[1] (1-based), or set -o pipefail. In a bash script, use a quoted heredoc so that zsh does not expand it first.',
  },
  bash: {
    name: 'pipestatus',
    reason:
      'Blocked: pipestatus is zsh; in bash it is always empty, so the check reads as success. Write ${PIPESTATUS[0]} (0-based), or set -o pipefail. In a zsh script, use a quoted heredoc so that bash does not expand it first.',
  },
} as const;

function pipestatus(command: string, dialect: Dialect): string | null {
  const { name, reason } = OTHER_PIPESTATUS[dialect];
  if (!command.includes(name)) return null;
  const { text, bodies } = parseHeredocs(command);
  if (
    bodies.some(
      ({ quoted, body }) =>
        !quoted &&
        new RegExp(String.raw`(^|[^\\])\$(\{#?)?${name}\b`).test(body),
    )
  )
    return reason;
  const { at } = contexts(text);
  for (const match of text.matchAll(
    new RegExp(String.raw`\$(?:\{#?)?${name}\b`, 'g'),
  )) {
    if (at[match.index] !== undefined) return reason;
  }
  return null;
}

// One rule on every OS (Ezz, 2026-12-06, #7382): only a suffix attached to -i reads the
// same in GNU and BSD sed. The walk drops the wrappers that run sed here (sudo, env,
// timeout…); xargs and fd run it with their own operands, and find runs it after -exec,
// -execdir or -ok. `ssh host sed` runs it elsewhere.
const SED_IN_PLACE =
  "Blocked: sed -i differs between GNU sed (Linux) and BSD sed (macOS). Write `sed -i.bak 's/a/b/' file && rm file.bak`, which both read the same way, or edit the file with the Edit tool.";
const FIND_RUNS = new Set(['-exec', '-execdir', '-ok']);
const isSed = (word: CallWord) => /^(?:\/usr\/bin\/)?sed$/.test(word.text);

// Where sed stands in a call's words, or -1 when the call does not run it.
function sedAt(words: readonly CallWord[]): number {
  const name = words[0]?.text.split('/').at(-1);
  if (name === 'xargs' || name === 'fd') return words.findIndex(isSed);
  if (name === 'find') {
    const run = words.findIndex((word) => FIND_RUNS.has(word.text));
    return run === -1
      ? -1
      : words.findIndex((word, i) => i > run && isSed(word));
  }
  return words[0] !== undefined && isSed(words[0]) ? 0 : -1;
}

function sedInPlace(call: Call): string | undefined {
  const at = sedAt(call.words);
  if (at === -1) return undefined;
  for (let k = at + 1; k < call.words.length; k += 1) {
    const word = call.words[k]!.text;
    if (word === '-e' || word === '-f') {
      k += 1;
      continue;
    }
    if (word.startsWith('--in-place')) return SED_IN_PLACE;
    if (!word.startsWith('-')) return undefined;
    if (/^-[A-Za-dg-z]*i$/.test(word)) return SED_IN_PLACE;
  }
  return undefined;
}

// The wrapper sets NO_BARE_GLOB_QUAL and NO_EXTENDED_GLOB, so a qualifier is plain
// pattern text: the word matches nothing and reaches the command, or a loop, as is.
const QUALIFIER = /^[-./@=p%*rwxAIERWXsStfugUGoOnLlmacdNDFMTY^:[\],+0-9]+$/;

function optionSetBefore(
  text: string,
  { at }: Contexts,
  i: number,
  option: string,
): boolean {
  for (const match of text
    .slice(0, i)
    .matchAll(/(?:^|[\s;|&(])(setopt|unsetopt|emulate)\b([^;|&\n]*)/g)) {
    if (at[match.index + match[0].indexOf(match[1]!)] !== 'unquoted') continue;
    if (match[1] === 'emulate') return true;
    const words = match[2]!
      .toLowerCase()
      .replaceAll('_', '')
      .split(/\s+/)
      .filter(Boolean);
    // `unsetopt noX` turns X on, as `setopt X` does.
    if (words.includes(match[1] === 'setopt' ? option : `no${option}`))
      return true;
  }
  return false;
}

function bareQualifier(command: string): string | null {
  if (!command.includes('(')) return null;
  const { text } = parseHeredocs(command);
  const ctx = contexts(text);
  const isBreak = (j: number) =>
    ctx.at[j] === 'unquoted' && /[\s;|&()<>]/.test(text[j]!);
  const remedy =
    'the word matches nothing, and a loop runs once on the literal pattern. Use find <dir> -maxdepth 1, or ls -A <dir> | while read -r n.';
  for (let i = 1; i < text.length; i += 1) {
    if (text[i] !== '(' || ctx.at[i] !== 'unquoted') continue;
    if (isBreak(i - 1) || ctx.at[i - 1] === undefined) continue;
    let start = i;
    while (
      start > 0 &&
      !isBreak(start - 1) &&
      !(ctx.edges.has(start - 1) && text[start - 1] === '(')
    )
      start -= 1;
    const prefix = text.slice(start, i);
    let globbed = false;
    for (let j = start; j < i; j += 1)
      if (ctx.at[j] === 'unquoted' && /[*?\]]/.test(text[j]!)) globbed = true;
    if (!globbed || /^[A-Za-z_][\w]*(\[.*\])?\+?=/.test(prefix)) continue;
    const close = text.indexOf(')', i);
    if (close === -1) continue;
    if (close + 1 < text.length && !/[\s;|&)<>]/.test(text[close + 1]!))
      continue;
    const qualifier = text.slice(i + 1, close);
    if (qualifier.startsWith('#q')) {
      if (optionSetBefore(text, ctx, i, 'extendedglob')) continue;
      return `Blocked: \`${prefix}(${qualifier})\` needs extendedglob, which is off here, so ${remedy}`;
    }
    if (
      !QUALIFIER.test(qualifier) ||
      optionSetBefore(text, ctx, i, 'bareglobqual')
    )
      continue;
    return `Blocked: the Bash tool's zsh runs with NO_BARE_GLOB_QUAL, so \`(${qualifier})\` in \`${prefix}(${qualifier})\` is not a glob qualifier: ${remedy}`;
  }
  return null;
}

// ---- finding commands in the text ------------------------------------------

const shellWords = (simple: string) =>
  simple.match(/(?:[^\s"'\\]+|\\.|'[^']*'|"(?:[^"\\]|\\.)*")+/g) ?? [];
// Shell keywords after which a command starts.
const KEYWORDS = new Set([
  'do',
  'then',
  'else',
  'elif',
  'if',
  'while',
  'until',
  '!',
  '{',
]);

function openPositions(text: string, ...kinds: ZshContext[]): Set<number> {
  const open = new Set<number>();
  zshWalk(text, (i, context) => {
    if (kinds.includes(context)) open.add(i);
  });
  return open;
}

// Whether `words` from `from` on are wrappers, each with its options, and nothing else.
function onlyWrappers(
  words: string[],
  from: number,
  wrappers: ReadonlyMap<string, Wrapper>,
): boolean {
  let i: number | null = from;
  while (i !== null && i < words.length) i = afterWrapper(words, i, wrappers);
  return i === words.length;
}

// A chain of wrappers is a few words long, so a command is looked for this far back.
const WRAPPER_WORDS = 16;

// Where a command named `name` starts: read by the shell, first word of a command or the
// command that a chain of `wrappers` runs, after the start, a keyword or an assignment.
function commandStarts(
  text: string,
  name: string,
  wrappers: ReadonlyMap<string, Wrapper>,
): number[] {
  const { at, edges } = contexts(text);
  const open = (i: number) => at[i] === 'unquoted' || at[i] === 'test';
  const starts = (i: number) =>
    (open(i) && /[;&|(\n`]/.test(text[i]!)) ||
    (edges.has(i) && text[i] === '(');
  const positions: number[] = [];
  for (const match of text.matchAll(
    new RegExp(`(?<![\\w./=-])${name}(?![\\w./-])`, 'g'),
  )) {
    if (!open(match.index)) continue;
    let start = match.index;
    while (start > 0 && !starts(start - 1)) start -= 1;
    const words = shellWords(text.slice(start, match.index));
    for (
      let k = Math.max(0, words.length - WRAPPER_WORDS);
      k <= words.length;
      k += 1
    ) {
      const after =
        k === 0 ||
        KEYWORDS.has(words[k - 1]!) ||
        /^[A-Za-z_]\w*=/.test(words[k - 1]!);
      if (after && onlyWrappers(words, k, wrappers)) {
        positions.push(match.index);
        break;
      }
    }
  }
  return positions;
}

// A program such as npm or ln runs after any wrapper.
const commandPositions = (text: string, name: string) =>
  commandStarts(text, name, WRAPPERS);
// A builtin such as cd changes this shell only when no program wraps it.
const builtinPositions = (text: string, name: string) =>
  commandStarts(text, name, SHELL_PRECOMMANDS);

// The simple command that starts at `at`: up to an unquoted ; & | newline or the ) that closes it.
function simpleCommand(text: string, at: number): string {
  const open = openPositions(text, 'unquoted');
  let depth = 0;
  for (let i = at; i < text.length; i += 1) {
    const ch = text[i]!;
    if (text.startsWith('$(', i)) {
      depth += 1;
      i += 1;
      continue;
    }
    if (ch === '(') {
      if (open.has(i)) depth += 1;
      continue;
    }
    if (ch === ')') {
      if (depth === 0 && open.has(i)) return text.slice(at, i);
      if (depth > 0) depth -= 1;
      continue;
    }
    if (depth > 0 || !open.has(i)) continue;
    if (';|\n`'.includes(ch)) return text.slice(at, i);
    if (ch === '&' && text[i - 1] !== '>' && text[i + 1] !== '>')
      return text.slice(at, i);
  }
  return text.slice(at);
}

// ---- process control --------------------------------------------------------

// pgrep skips itself and its ancestors, so a lone watcher ends. It still matches
// every other shell that holds the text: a retry, a peer session, a forked sibling.
// Two such watchers keep each other alive for ever (28 hours on 2026-11-07/08, 9.5
// hours on 2026-11-06/07, both from foreground calls that the harness moved to the
// background). So the tool and the background flag do not matter here.
type LoopSpan = { keyword: string; start: number; end: number };

function loopSpans(text: string): LoopSpan[] {
  const open = openPositions(text, 'unquoted', 'test');
  const spans: LoopSpan[] = [];
  const stack: { keyword: string; at: number }[] = [];
  for (const match of text.matchAll(
    /(?<![\w./=-])(while|until|for|repeat|done)(?![\w./=-])/g,
  )) {
    if (!open.has(match.index)) continue;
    const before = text.slice(0, match.index).replace(/[ \t]+$/, '');
    if (
      before !== '' &&
      !/[;&|(\n`{]$/.test(before) &&
      !/(?:^|\s)(do|then|else|!)$/.test(before)
    )
      continue;
    if (match[1] === 'done') {
      const opened = stack.pop();
      if (opened)
        spans.push({
          keyword: opened.keyword,
          start: opened.at,
          end: match.index,
        });
    } else stack.push({ keyword: match[1]!, at: match.index });
  }
  for (const { keyword, at } of stack)
    spans.push({ keyword, start: at, end: text.length });
  return spans;
}

const waitLoops = (text: string) =>
  loopSpans(text).filter(
    ({ keyword }) => keyword === 'while' || keyword === 'until',
  );

const PGREP_VALUE_FLAGS = new Set([
  '-d',
  '-F',
  '-G',
  '-g',
  '-J',
  '-M',
  '-N',
  '-P',
  '-t',
  '-U',
  '-u',
  '-L',
]);

function pgrepCall(simple: string): {
  flags: string;
  pattern: string | undefined;
} {
  const words = shellWords(simple).slice(1);
  let flags = '';
  let pattern: string | undefined;
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!;
    if (/^\d?>|^</.test(word)) {
      if (/^\d?>&?$|^<$/.test(word)) i += 1;
      continue;
    }
    if (word.startsWith('-') && word.length > 1 && pattern === undefined) {
      flags += word.slice(1);
      if (PGREP_VALUE_FLAGS.has(word)) i += 1;
      continue;
    }
    pattern ??= word;
  }
  return { flags, pattern };
}

function pgrepWatcher(command: string): string | null {
  const text = withoutDataHeredocs(command);
  if (!text.includes('pgrep')) return null;
  const spans = waitLoops(text);
  if (spans.length === 0) return null;
  for (const at of commandPositions(text, 'pgrep')) {
    const { flags, pattern } = pgrepCall(simpleCommand(text, at));
    if (!flags.includes('f') || pattern === undefined) continue;
    if (!spans.some(({ start, end }) => at > start && at < end)) continue;
    let source = unquote(pattern);
    const variable = source.match(/^\$\{?([A-Za-z_]\w*)\}?$/);
    if (variable) {
      const assigned = text.match(
        new RegExp(
          `(?:^|[\\s;&])${variable[1]}=(?:"([^"]*)"|'([^']*)'|(\\S+))`,
        ),
      );
      if (!assigned) continue;
      source = assigned[1] ?? assigned[2] ?? assigned[3]!;
    }
    let matcher: RegExp;
    try {
      matcher = new RegExp(source);
    } catch {
      continue;
    }
    if (matcher.test(command))
      return "Blocked: this loop waits on a `pgrep -f` pattern that matches its own text, so a second such shell keeps it alive for ever. Wait on the PID (`while kill -0 <pid> 2>/dev/null; do sleep 5; done`), or with no PID bracket one letter: `pgrep -f '[n]x run a:test'`.";
  }
  return null;
}

const KILL_BY_PATTERN =
  "Blocked: this kill picks targets by a pattern, so it can hit other sessions' runs and any shell holding that text. List them with `pgrep -fl <pattern>`, then run `kill <pids you started>` in its own call (for children of your own PID use `pgrep -P <pid>`).";

// `timeout -s KILL` signals its own process group, but nx starts a task's
// test runner in a process group of its own, so the KILL leaves the test running
// as an orphan: a 4.5-hour case on 2026-11-28, reproduced on 2026-12-04 with
// `gtimeout -s KILL 15 npx nx run write-test-skill:test`. The default TERM
// reaches nx, which stops its tasks (probed the same day). #7217.
const KILL_TIMEOUT =
  'Blocked: `timeout -s KILL` around nx leaves its test running: nx starts the test runner in a process group of its own, which the KILL never reaches, so it runs on as an orphan. Use the default signal (`gtimeout 900 npx nx run …`): nx stops its tasks on TERM. Add `-k 30` to kill what is left 30 s after the TERM.';
// Programs that run nx for a command: `npx nx …`, `pnpm nx …`.
const NX_LAUNCHERS = ['npx', 'pnpm', 'pnpx', 'yarn', 'bunx'];
const KILL_SIGNAL = /^(?:SIG)?KILL$|^9$/;

// True when the words in front of a program hold a timeout that sends KILL.
function killTimeoutIn(words: string[]): boolean {
  const at = words.findIndex((word) =>
    /^g?timeout$/.test(word.split('/').at(-1) ?? ''),
  );
  if (at < 0) return false;
  for (let i = at + 1; i < words.length && words[i]!.startsWith('-'); i += 1) {
    const word = words[i]!;
    if (word === '-s' || word === '--signal') {
      if (KILL_SIGNAL.test(words[i + 1] ?? '')) return true;
      i += 1;
    } else if (word.startsWith('--signal='))
      return KILL_SIGNAL.test(word.slice('--signal='.length));
    else if (word.startsWith('-s') && KILL_SIGNAL.test(word.slice(2)))
      return true;
    else if (word === '-k' || word === '--kill-after') i += 1;
  }
  return false;
}

// Offsets where nx starts: `nx …` itself or a launcher running it (`npx nx …`).
function nxStarts(text: string): number[] {
  const throughLaunchers = NX_LAUNCHERS.flatMap((launcher) =>
    commandPositions(text, launcher).filter((at) => {
      const firstArgument = shellWords(simpleCommand(text, at))
        .slice(1)
        .map(unquote)
        .find((word) => !word.startsWith('-'));
      return firstArgument === 'nx';
    }),
  );
  return [...commandPositions(text, 'nx'), ...throughLaunchers];
}

function killTimeoutAroundRunner(command: string): string | null {
  const text = withoutDataHeredocs(command);
  if (!text.includes('timeout')) return null;
  for (const at of nxStarts(text)) {
    let start = at;
    while (start > 0 && !/[;&|(\n`]/.test(text[start - 1]!)) start -= 1;
    const words = shellWords(text.slice(start, at)).map(unquote);
    if (killTimeoutIn(words)) return KILL_TIMEOUT;
  }
  return null;
}

// kill -0 and kill -s 0 are probes.
function killProbe(words: string[]): boolean {
  const [first, second] = words.slice(1).map(unquote);
  return first === '-0' || (first === '-s' && second === '0');
}

// A pgrep or ps|grep source selects by name. `pgrep -P` selects children, `pgrep -x`
// one exact name, `ps -p` the PIDs given, and a `$`-anchored pattern one executable
// with no arguments, which no shell text matches.
function selectsByPattern(source: string): boolean {
  for (const match of source.matchAll(/(?<![\w./-])pgrep\s+([^|;&)]*)/g)) {
    if (/\$['"]?\s*$/.test(match[1]!)) continue;
    if (
      /(^|\s)-[a-zA-Z]*f/.test(match[1]!) ||
      !/(^|\s)-[a-zA-Z]*[Px]/.test(match[1]!)
    )
      return true;
  }
  const ps = source.match(/(?<![\w./-])ps\b([^|;&)]*)\|[^;&)]*\bgrep\b/);
  return ps !== null && !/(^|\s)-p\b/.test(ps[1]!);
}

// The text of the substitution that opens at `open` ("$(" or a backtick), balanced.
function substitutionAt(text: string, open: number): string {
  if (text[open] === '`') {
    const end = text.indexOf('`', open + 1);
    return text.slice(open + 1, end < 0 ? text.length : end);
  }
  let depth = 1;
  let quote: string | null = null;
  for (let i = open + 2; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === quote && text[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return text.slice(open + 2, i);
    }
  }
  return text.slice(open + 2);
}

// The settings deny `pkill` and `killall`, but a rule cannot see where kill's PIDs
// come from. A literal PID list, and `kill $(lsof -ti:port)`, have one owner.
function killByPattern(command: string): string | null {
  const text = withoutDataHeredocs(command);
  if (!text.includes('kill')) return null;
  for (const at of commandPositions(text, 'kill')) {
    const words = shellWords(simpleCommand(text, at));
    if (killProbe(words)) continue;
    const args = words.slice(1).join(' ');
    if (/\$\(|`/.test(args) && selectsByPattern(args)) return KILL_BY_PATTERN;
    for (const variable of args.matchAll(/\$\{?([A-Za-z_]\w*)\}?/g)) {
      const name = variable[1];
      const assigned = new RegExp(`(?:^|[\\s;&(])${name}=("?)(\\$\\(|\`)`).exec(
        text,
      );
      if (
        assigned &&
        selectsByPattern(
          substitutionAt(
            text,
            assigned.index + assigned[0].length - assigned[2]!.length,
          ),
        )
      )
        return KILL_BY_PATTERN;
      const loop = text.match(
        new RegExp(`(?:^|[\\s;&(])for\\s+${name}\\s+in\\s+([^;\\n]*)`),
      );
      if (loop && selectsByPattern(loop[1]!)) return KILL_BY_PATTERN;
      const piped = text.match(
        new RegExp(`([^\\n;]*)\\|\\s*while\\s+read\\s+(?:-r\\s+)?${name}\\b`),
      );
      if (piped && selectsByPattern(piped[1]!)) return KILL_BY_PATTERN;
    }
  }
  for (const at of commandPositions(text, 'xargs')) {
    const words = shellWords(simpleCommand(text, at));
    const killIndex = words.findIndex((word) => unquote(word) === 'kill');
    if (killIndex < 0 || killProbe(words.slice(killIndex))) continue;
    const before = text.slice(Math.max(text.lastIndexOf('\n', at), 0), at);
    if (
      selectsByPattern(
        before.slice(
          Math.max(before.lastIndexOf(';'), before.lastIndexOf('&&')) + 1,
        ),
      )
    )
      return KILL_BY_PATTERN;
  }
  return null;
}

// ---- waiting on a release ----------------------------------------------------

// Ezz asked four times (memory no-waiting-on-releases) that an agent never hold up its
// work on a zukhruf release, and agents kept arming 30-60 minute Bash loops on npm:
// `until v=$(npm view @zukhruf/x version) && [ "$v" != 0.8.43 ]; do sleep 60; done`,
// `watch -n 60 npm view …`. A while or until loop, `watch`, or a for loop that sleeps
// between its reads is that wait. A for loop with no sleep reads each package once.
// On 2026-12-05 (#7258) he allowed the same watch under the Monitor tool ("Monitor with a
// cap"), because an agent-backlog `--published` item only turns the item ready and wakes
// no session. The check runs for Bash only and does not read Monitor's `timeout_ms`: the
// tool requires it, defaults it to 5 minutes and caps it at 30, so every Monitor watch
// has a cap and tells the session when it fires or expires.
const REGISTRY_READS = new Set(['view', 'info', 'show', 'v']);

function zukhrufPackage(word: string, text: string): boolean {
  if (word.startsWith('@zukhruf/')) return true;
  const variable = word.match(/^\$\{?([A-Za-z_]\w*)\}?/);
  return (
    variable !== null &&
    new RegExp(`(?:^|[\\s;&(])${variable[1]}=["']?@zukhruf/`).test(text)
  );
}

// `words` starts at npm.
function readsZukhrufRelease(words: string[], text: string): boolean {
  const [subcommand, ...rest] = words
    .slice(1)
    .map(unquote)
    .filter((word) => !word.startsWith('-'));
  return (
    REGISTRY_READS.has(subcommand ?? '') &&
    rest.some((word) => zukhrufPackage(word, text))
  );
}

// No consumer runs an unreleased package (Ezz, 2026-11-22), so the refusal gives no way to
// try the change in a consumer before npm has it.
const RELEASE_WAIT =
  'Blocked: this Bash loop polls npm for a zukhruf release. Watch the release with the Monitor tool instead: its watch is time-capped (`timeout_ms`, 30 minutes at most) and tells the session when npm has the version. To pick the work up later, file the consumer\'s pin as an agent-backlog item with `--published "@zukhruf/<pkg>@>=<next>"`, which marks the item ready when npm has it but notifies no session. See memory no-waiting-on-releases.';

function zukhrufReleaseWait(command: string): string | null {
  const text = withoutDataHeredocs(command);
  if (!text.includes('npm') || !text.includes('@zukhruf/')) return null;
  for (const at of commandPositions(text, 'watch')) {
    // `watch` takes its command as words or as one quoted string.
    const words = shellWords(simpleCommand(text, at)).flatMap((word) =>
      unquote(word).split(/\s+/),
    );
    const npm = words.indexOf('npm');
    if (npm !== -1 && readsZukhrufRelease(words.slice(npm), text))
      return RELEASE_WAIT;
  }
  const sleeps = commandPositions(text, 'sleep');
  const waits = loopSpans(text).filter(
    ({ keyword, start, end }) =>
      keyword === 'while' ||
      keyword === 'until' ||
      (keyword === 'for' && sleeps.some((at) => at > start && at < end)),
  );
  if (waits.length === 0) return null;
  for (const at of commandPositions(text, 'npm')) {
    if (!waits.some(({ start, end }) => at > start && at < end)) continue;
    if (readsZukhrufRelease(shellWords(simpleCommand(text, at)), text))
      return RELEASE_WAIT;
  }
  return null;
}

// ---- commands that hide a failure --------------------------------------------

// pipedWatch still reads the text, split into segments at each operator.
type Part = { segment: string; delimiter: Delimiter };

function pipelineParts(command: string): Part[] {
  const text = command
    .replace(HEREDOC_BODY, '$1')
    .replace(/\\\n/g, ' ')
    .replace(/^[ \t]*#.*$/gm, '');
  return splitWithDelimiters(text).filter(
    ({ segment, delimiter }) => !(segment.trim() === '' && delimiter === ';'),
  );
}

const COMMAND_WRAPPERS = new Set([
  'command',
  'exec',
  'env',
  'time',
  'nice',
  'nohup',
  'builtin',
  'do',
  'then',
  'else',
  'elif',
  'if',
  'while',
  'until',
  '{',
  '(',
  '!',
  'caffeinate',
  'timeout',
  'gtimeout',
  'npx',
  'pnpm',
  'yarn',
  'bunx',
]);

// The words of a segment after its wrappers and environment prefixes.
function commandWords(segment: string): string[] {
  return programWords(
    tokenizeSegment(
      segment
        .trim()
        .replace(/^[({\s]+/, '')
        .replace(/^\w+=\$\(/, ''),
    ).map(trimQuotes),
  );
}

// The words from the program on: past wrappers, environment prefixes and the options
// and durations of the wrappers, each program named by its base name.
function programWords(words: readonly string[]): string[] {
  let i = 0;
  for (; i < words.length; i += 1) {
    const word = words[i]!;
    if (
      /^[A-Za-z_]\w*=/.test(word) ||
      COMMAND_WRAPPERS.has(word) ||
      word.startsWith('-')
    )
      continue;
    if (
      /^\d+[smh]?$/.test(word) &&
      words.slice(0, i).some((earlier) => /timeout$/.test(earlier))
    )
      continue;
    if (word === 'KILL' || word === 'TERM') continue;
    break;
  }
  return words.slice(i).map((word) => word.split('/').pop()!);
}

function testOrBuild(words: string[]): string | null {
  const [first, second] = words;
  if (first === 'nx') {
    if (
      [
        'run',
        'run-many',
        'affected',
        'test',
        'build',
        'lint',
        'typecheck',
        'e2e',
      ].includes(second!)
    )
      return 'nx';
    return second && /^[@\w./-]+:[\w:-]+$/.test(second) ? 'nx' : null;
  }
  if (first === 'node' && words.includes('--test')) return 'node --test';
  if (
    first === 'cargo' &&
    ['test', 'build', 'check', 'clippy', 'nextest', 'run'].includes(second!)
  )
    return 'cargo';
  if (
    first === 'gh' &&
    second === 'run' &&
    words[2] === 'watch' &&
    words.includes('--exit-status')
  )
    return 'gh run watch';
  return null;
}

function verification(words: string[]): boolean {
  if (testOrBuild(words)) return true;
  const [first, second] = words;
  if (first === 'tsc' || first === 'eslint') return true;
  if (first === 'prettier') return words.includes('--check');
  return (
    first === 'npm' &&
    (second === 'test' ||
      (second === 'run' && /^(test|build|lint|typecheck)/.test(words[2] ?? '')))
  );
}

function gitSubcommand(words: string[]): string | null {
  if (words[0] !== 'git') return null;
  let i = 1;
  while (
    i < words.length &&
    (words[i]!.startsWith('-') ||
      words[i - 1] === '-C' ||
      words[i - 1] === '-c')
  )
    i += 1;
  return words[i] ?? null;
}

function mutation(words: string[]): string | null {
  const [first, second, third] = words;
  if (first === 'git') {
    const subcommand = gitSubcommand(words);
    return subcommand &&
      ['push', 'commit', 'pull', 'merge', 'rebase'].includes(subcommand)
      ? `git ${subcommand}`
      : null;
  }
  if (
    first === 'gh' &&
    ((second === 'pr' &&
      ['merge', 'create', 'close', 'edit'].includes(third!)) ||
      (second === 'release' && third === 'create') ||
      (second === 'workflow' && third === 'run'))
  )
    return `gh ${second} ${third}`;
  if (first === 'npm' && second === 'publish') return 'npm publish';
  if (first === 'pulumi' && ['up', 'destroy', 'refresh'].includes(second!))
    return `pulumi ${second}`;
  if (
    first === 'gcloud' &&
    words.some((word) =>
      ['deploy', 'create', 'delete', 'update'].includes(word),
    )
  )
    return 'gcloud';
  if (first === 'docker' && ['push', 'build', 'compose'].includes(second!))
    return `docker ${second}`;
  if (first === 'kubectl' && ['apply', 'delete'].includes(second!))
    return `kubectl ${second}`;
  if (first === 'terraform' && ['apply', 'destroy'].includes(second!))
    return `terraform ${second}`;
  return null;
}

const textUpTo = (parts: Part[], at: number) =>
  parts
    .slice(0, at + 1)
    .map(({ segment }) => segment)
    .join(' ; ');
const pipefailEarlier = (text: string) =>
  /(^|[\s;(&|])(set\s+(-\w+\s+)*-?\w*o?\s*pipefail|setopt\s+(\w+\s+)*pipe_?fail|set\s+-\w*o\s+pipefail)/i.test(
    text,
  );
const readsPipestatus = (text: string) => /pipestatus/i.test(text);

function pipelineEnd(parts: Part[], at: number): number {
  let end = at;
  while (parts[end]!.delimiter === '|') end += 1;
  return end;
}

const startsPipeline = (parts: Part[], at: number) =>
  parts[at]!.delimiter === '|' &&
  (at === 0 || parts[at - 1]!.delimiter !== '|');

// The first piped test or build, unless pipefail or a PIPESTATUS read keeps its status.
function pipedRun(parts: Part[]): string | null {
  for (let at = 0; at < parts.length; at += 1) {
    if (!startsPipeline(parts, at)) continue;
    const words = commandWords(parts[at]!.segment);
    const runner = testOrBuild(words);
    if (!runner || words.includes('--help')) continue;
    if (pipefailEarlier(textUpTo(parts, at))) return null;
    const end = pipelineEnd(parts, at);
    if (
      readsPipestatus(
        parts
          .slice(end + 1)
          .map(({ segment }) => segment)
          .join(' ; '),
      )
    )
      return null;
    return runner;
  }
  return null;
}

function pipedWatch(command: string): string | null {
  if (!command.includes('|') || !command.includes('--exit-status')) return null;
  if (/\bgh\s+run\s+view\b/.test(command)) return null; // the conclusion is read afterwards
  return pipedRun(pipelineParts(command)) === 'gh run watch'
    ? 'Blocked: `--exit-status` exists only for its exit code, and a pipe replaces it. Drop the pipe, or use `gh run view <id> --json status,conclusion`.'
    : null;
}

// The checks below read a call's place in the parse tree: the pipeline it heads, the
// operator after that pipeline, and the statements before and after it.

const isPipe = (cmd: BinaryCmd) =>
  cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll;
const isAndOr = (cmd: BinaryCmd) =>
  cmd.op === BinCmdOperator.AndStmt || cmd.op === BinCmdOperator.OrStmt;
const binaryOf = (stmt: Stmt | null) =>
  stmt?.cmd?.type === 'BinaryCmd' ? stmt.cmd : null;
const pipeFrame = (frame: PathFrame | undefined) =>
  frame?.kind === 'binary' && isPipe(frame.cmd);
const andOrFrame = (frame: PathFrame | undefined) =>
  frame?.kind === 'binary' && isAndOr(frame.cmd);

// The words of a simple command as written, each its value when the walk knows it.
function argTexts(call: Call, args: readonly Word[]): string[] {
  const scope = { cwd: call.cwd, vars: new Map(call.vars) };
  return args.map(
    (word) =>
      wordValue(call.source, word, scope) ??
      call.source.subarray(word.start, word.end).toString(),
  );
}

// The words of a statement's simple command as written, or none for any other command.
const rawWords = (call: Call, stmt: Stmt | null) =>
  stmt?.cmd?.type === 'CallExpr' ? argTexts(call, stmt.cmd.args) : [];

const statementWords = (call: Call, stmt: Stmt | null) =>
  programWords(rawWords(call, stmt));

// The simple command a statement starts with: past `{ }`, `( )` and the left side of
// `|`, `&&` and `||`.
function firstCommand(stmt: Stmt | null): Stmt | null {
  let at = stmt;
  for (;;) {
    const cmd = at?.cmd;
    if (cmd?.type === 'BinaryCmd') at = cmd.x;
    else if (
      (cmd?.type === 'Subshell' || cmd?.type === 'Block') &&
      cmd.stmts.length > 0
    )
      at = cmd.stmts[0]!;
    else return at;
  }
}

// The last command of a pipeline, or the statement itself when it is no pipeline.
function lastCommand(stmt: Stmt | null): Stmt | null {
  let at = stmt;
  for (let cmd = binaryOf(at); cmd && isPipe(cmd); cmd = binaryOf(at))
    at = cmd.y;
  return at;
}

// The index in the call's path of the outermost `|` frame of the pipeline around it, or
// null when no pipe holds it. A `{ }` or `( )` between them keeps it in the pipeline; an
// `&&` or `||` ends it.
function pipeTop(call: Call): number | null {
  const { path } = call;
  let at = path.length - 1;
  while (at >= 0 && path[at]!.kind === 'list') at -= 1;
  if (!pipeFrame(path[at])) return null;
  while (pipeFrame(path[at - 1])) at -= 1;
  return at;
}

// The pipeline that the call starts, as its pipeTop, or null.
function headedPipe(call: Call): number | null {
  const top = pipeTop(call);
  const frame = top === null ? undefined : call.path[top];
  return frame?.kind === 'binary' && firstCommand(frame.cmd.x) === call.stmt
    ? top
    : null;
}

// The statement that the frame at path[at] is in: the one whose command is that `|`,
// `&&` or `||`, or the `{ }` or `( )` whose statement list it is. The call's own at
// path.length; null for any other list (an `if`, a loop, the script).
function statementAt(call: Call, at: number): Stmt | null {
  const { path } = call;
  if (at === path.length) return call.stmt;
  const frame = path[at]!;
  const parent = path[at - 1];
  let stmt =
    parent?.kind === 'list'
      ? parent.list[parent.index]!
      : parent?.side === 'x'
        ? parent.cmd.x
        : (parent?.cmd.y ?? null);
  // A function body, `time` and `coproc` hold their statement with no frame of its own.
  // mvdan/sh reads `f() { …; } && next` as a body of `{ …; } && next`.
  const holder = stmt?.cmd;
  if (holder?.type === 'FuncDecl') stmt = holder.body;
  else if (holder?.type === 'TimeClause' || holder?.type === 'CoprocClause')
    stmt = holder.stmt;
  const cmd = stmt?.cmd;
  if (frame.kind === 'binary') return cmd === frame.cmd ? stmt : null;
  return (cmd?.type === 'Subshell' || cmd?.type === 'Block') &&
    cmd.stmts === frame.list
    ? stmt
    : null;
}

type Step = { stmt: Stmt; op: '&&' | '||' | null };

// The steps of an `&&`/`||` list in order, each with the operator after it.
function andOrSteps(stmt: Stmt | null): Step[] {
  if (stmt === null) return [];
  // The definition itself is the first step of the body that statementAt explains.
  const body = stmt.cmd?.type === 'FuncDecl' ? stmt.cmd.body : null;
  const chained = binaryOf(body);
  if (chained && isAndOr(chained)) {
    const [definition, ...rest] = andOrSteps(body);
    return [{ stmt, op: definition!.op }, ...rest];
  }
  const cmd = binaryOf(stmt);
  if (!cmd || !isAndOr(cmd)) return [{ stmt, op: null }];
  const left = andOrSteps(cmd.x);
  const last = left.at(-1);
  if (last) last.op = cmd.op === BinCmdOperator.AndStmt ? '&&' : '||';
  return [...left, ...andOrSteps(cmd.y)];
}

// Where the statement at path[at] stands: the steps of the `&&`/`||` list around it, its
// index there, and the index in the path of the frame around that list.
interface Place {
  steps: Step[];
  index: number;
  outer: number;
}

function place(call: Call, at: number): Place | null {
  const unit = statementAt(call, at);
  let root = at;
  while (andOrFrame(call.path[root - 1])) root -= 1;
  const steps = andOrSteps(root === at ? unit : statementAt(call, root));
  const index = steps.findIndex(({ stmt }) => stmt === unit);
  return unit === null || index === -1
    ? null
    : { steps, index, outer: root - 1 };
}

// What runs after the statement at path[at]: the operator that joins it to the next step
// (`;` for a newline too) and that step. After the last statement of a `{ }` or `( )`,
// what follows the group.
function following(
  call: Call,
  at: number,
): { op: '&&' | '||' | ';'; next: Stmt } | { op: '&' | 'end' } | null {
  const where = place(call, at);
  if (where === null) return null;
  const { steps, index, outer } = where;
  const step = steps[index]!;
  if (step.op) return { op: step.op, next: steps[index + 1]!.stmt };
  const frame = call.path[outer];
  if (frame?.kind !== 'list') return { op: 'end' };
  if (frame.list[frame.index]!.background) return { op: '&' };
  const next = frame.list[frame.index + 1];
  if (next) return { op: ';', next };
  return statementAt(call, outer) ? following(call, outer) : { op: 'end' };
}

// The statement list whose earlier statements run right before the statement at
// path[at], when only `;` or a newline stands between: null after `&&`, `||` or `|`.
function preceding(
  call: Call,
  at: number,
): Extract<PathFrame, { kind: 'list' }> | null {
  const where = place(call, at);
  if (where === null || where.index !== 0) return null;
  const frame = call.path[where.outer];
  if (frame?.kind !== 'list') return null;
  if (frame.index > 0) return frame;
  return statementAt(call, where.outer) ? preceding(call, where.outer) : null;
}

// The pipeline whose status is the statement's: the last step of an `&&`/`||` list, the
// last statement of a `{ }` or `( )`, or of the $( ) of an assignment such as
// `r=$(nx run a:test | tail)`.
function lastPipeline(stmt: Stmt): Stmt {
  let at = stmt;
  for (;;) {
    const cmd = at.cmd;
    if (cmd?.type === 'BinaryCmd' && isAndOr(cmd) && cmd.y) at = cmd.y;
    else if (
      (cmd?.type === 'Subshell' || cmd?.type === 'Block') &&
      cmd.stmts.length > 0
    )
      at = cmd.stmts.at(-1)!;
    else if (
      cmd?.type === 'CallExpr' &&
      cmd.args.length === 0 &&
      cmd.assigns.length === 1
    ) {
      const part = cmd.assigns[0]!.value?.parts[0];
      if (part?.type !== 'CmdSubst' || part.stmts.length === 0) return at;
      at = part.stmts.at(-1)!;
    } else return at;
  }
}

// What a statement runs first: its first simple command, the condition of an `if` or a
// loop, or the words of a `for` or `case`; not the body of either.
function firstStep(stmt: Stmt | null): unknown {
  const first = firstCommand(stmt);
  const cmd = first?.cmd;
  if (cmd?.type === 'IfClause' || cmd?.type === 'WhileClause')
    return firstStep(cmd.cond[0] ?? null);
  if (cmd?.type === 'ForClause') return cmd.loop;
  if (cmd?.type === 'CaseClause') return cmd.word;
  return first;
}

// Every statement of the script that runs after path[at]: later steps and statements at
// each level.
function later(call: Call, at: number): Stmt[] {
  const out: Stmt[] = [];
  for (let i = at - 1; i >= 0; i -= 1) {
    const frame = call.path[i]!;
    if (frame.kind === 'list') out.push(...frame.list.slice(frame.index + 1));
    else if (frame.side === 'x' && frame.cmd.y) out.push(frame.cmd.y);
  }
  return out;
}

// Every statement of the script that ran before the call, in the order they ran.
function earlier(call: Call): Stmt[] {
  return call.path.flatMap((frame) => {
    if (frame.kind === 'list') return frame.list.slice(0, frame.index);
    return frame.side === 'y' && frame.cmd.x ? [frame.cmd.x] : [];
  });
}

// A PIPESTATUS (bash) or pipestatus (zsh) read anywhere in the statements.
function readsPipestatusIn(stmts: readonly Stmt[]): boolean {
  let found = false;
  walk(stmts, (node: Node) => {
    if (found) return false;
    found =
      node.type === 'ParamExp' && /^pipestatus$/i.test(node.param?.value ?? '');
    return !found;
  });
  return found;
}

// `$?` outside a $( ) or backticks of its own, which reads that inner run.
function readsStatus(node: unknown): boolean {
  let found = false;
  walk(node, (node: Node) => {
    if (found || node.type === 'CmdSubst') return false;
    found = node.type === 'ParamExp' && node.param?.value === '?';
    return !found;
  });
  return found;
}

const optionName = (word: string) => word.toLowerCase().replaceAll('_', '');

// `set -o pipefail`, `set -euo pipefail`, `setopt pipefail` and the `set -o pipefail`
// line that `bash -o pipefail -c` adds.
function setsPipefail(words: readonly string[]): boolean {
  if (words[0] === 'setopt')
    return words.slice(1).some((word) => optionName(word) === 'pipefail');
  return (
    words[0] === 'set' &&
    words.some(
      (word, i) =>
        i > 1 &&
        optionName(word) === 'pipefail' &&
        /^-\w*o$/.test(words[i - 1]!),
    )
  );
}

// A pipe in last position stays allowed: about 334 uses a day, and the failure text
// usually reaches the agent. So does a background run that does not keep its own exit
// code: a blind judge called 29 of 30 such hits good, because whether a failure stays
// visible depends on what the output prints, which the command text cannot show. These
// checks cover what a later step then believes.
// `pipefail` holds the scripts (one source each) that set pipefail before the call.
function hiddenFailure(call: Call, pipefail: Set<Buffer>): string | undefined {
  const words = programWords(call.words.map(({ text }) => text));
  if (setsPipefail(words)) {
    pipefail.add(call.source);
    return undefined;
  }
  // The pipeline the call heads, unless pipefail keeps its status, and then unless a
  // later PIPESTATUS read keeps it too.
  const head = headedPipe(call);
  const piped = head !== null && !pipefail.has(call.source) ? head : null;
  const unread =
    piped !== null && !readsPipestatusIn(later(call, piped)) ? piped : null;
  if (unread !== null) {
    const gated =
      gatedOnPipedRun(call, words, unread) ??
      gatedOnPipedMutation(call, words, unread);
    if (gated !== undefined) return gated;
  }
  return (
    commitAfterVerification(call, words) ??
    mutationThenSemicolon(call, words) ??
    (piped === null ? undefined : exitAfterPipe(call, words, piped)) ??
    privateIndexGate(call, words)
  );
}

// Where the pipeline at path[head] gives its status: the statement `x=$( … )` when the
// pipeline is the last of that $( ) (an assignment alone has the status of its $( )), as
// a call at that statement and its index, or the pipeline itself.
function statusPlace(call: Call, head: number): { call: Call; at: number } {
  const holder = call.substitution;
  const cmd = holder?.stmt.cmd;
  // bash gives an assignment-only statement the status of its last command
  // substitution, wherever it sits: in any assignment, inside double quotes.
  const part =
    cmd?.type === 'CallExpr' && cmd.args.length === 0
      ? cmd.assigns
          .flatMap((assign) => assign.value?.parts ?? [])
          .flatMap((p) => (p.type === 'DblQuoted' ? p.parts : [p]))
          .findLast((p) => p.type === 'CmdSubst')
      : undefined;
  const scope = call.path[0];
  const last =
    part?.type === 'CmdSubst' &&
    scope?.kind === 'list' &&
    part.stmts === scope.list
      ? part.stmts.at(-1)
      : undefined;
  if (
    !holder ||
    !last ||
    following(call, head)?.op !== 'end' ||
    lastPipeline(last) !== statementAt(call, head)
  )
    return { call, at: head };
  const { stmt, path, outer } = holder;
  return {
    call: { ...call, stmt, path, substitution: outer },
    at: path.length,
  };
}

function gatedOnPipedRun(
  call: Call,
  words: string[],
  head: number,
): string | undefined {
  if (!testOrBuild(words) || words.includes('--help')) return undefined;
  const pipe = call.path[head];
  const status = statusPlace(call, head);
  if (pipe?.kind !== 'binary' || following(status.call, status.at)?.op !== '&&')
    return undefined;
  const filter = rawWords(call, lastCommand(pipe.cmd.y));
  if (/^(grep|rg|egrep)$/.test(filter[0] ?? '')) {
    if (filter.some((word) => /^-[a-zA-Z]*q/.test(word) || word === '--quiet'))
      return undefined; // grep -q is the test
    const pattern = filter
      .slice(1)
      .filter((word) => !word.startsWith('-'))
      .join(' ');
    if (pattern && !/err|fail|✖|warn/i.test(pattern)) return undefined; // a match means success: grep is a real gate
  }
  return 'Blocked: a pipe after a test or build hides its exit status, so the `&&` step runs after a failure. Write `cmd > <scratch>/x.log 2>&1 && next`, or put `set -o pipefail;` first and drop any `| head`, which then fails with 141.';
}

// A change, or a success claim, that an `&&` step after a piped change runs.
function laterMutation(words: string[]): boolean {
  const [first, second, third] = words;
  if (first === 'git')
    return ['commit', 'push', 'merge', 'rebase', 'cherry-pick'].includes(
      gitSubcommand(words) ?? '',
    );
  if (first === 'echo' || first === 'printf' || first === 'print')
    return /\b(pushed|committed|merged|deployed|released|published|done|ok|success\w*|landed)\b/i.test(
      words.slice(1).join(' '),
    );
  return (
    (first === 'agent-backlog' &&
      ['done', 'close', 'complete'].includes(second!)) ||
    (first === 'npm' && second === 'publish') ||
    (first === 'gh' &&
      ((second === 'pr' && ['merge', 'create'].includes(third!)) ||
        (second === 'release' && third === 'create'))) ||
    (first === 'pulumi' && ['up', 'destroy'].includes(second!)) ||
    (first === 'nx' && second === 'release')
  );
}

// A piped `git commit` before `&&` is the git guard's own `piped-commit` reason.
function gatedOnPipedMutation(
  call: Call,
  words: string[],
  head: number,
): string | undefined {
  const changed = mutation(words);
  if (!changed || changed === 'git commit') return undefined;
  if (
    words.includes('--dry-run') ||
    (words.includes('-n') && changed.startsWith('git '))
  )
    return undefined;
  const status = statusPlace(call, head);
  const at = place(status.call, status.at);
  if (!at) return undefined;
  for (let i = at.index; at.steps[i]!.op === '&&'; i += 1) {
    const step = statementWords(call, firstCommand(at.steps[i + 1]!.stmt));
    if (laterMutation(step))
      return `Blocked: the pipe hides the exit status of \`${changed}\`, so the next step runs after a failure. Drop the pipe, or put \`set -o pipefail;\` first.`;
  }
  return undefined;
}

// A change that a commit refused with `;` would still make.
function nextMutation(words: string[]): boolean {
  const [first, second, third] = words;
  if (first === 'git')
    return ['commit', 'push', 'merge'].includes(gitSubcommand(words) ?? '');
  return (
    (first === 'agent-backlog' &&
      ['done', 'close', 'complete'].includes(second!)) ||
    (first === 'npm' && second === 'publish') ||
    (first === 'gh' &&
      ((second === 'pr' && third === 'merge') ||
        (second === 'release' && third === 'create')))
  );
}

function mutationThenSemicolon(
  call: Call,
  words: string[],
): string | undefined {
  if (!['commit', 'push', 'merge', 'pull'].includes(gitSubcommand(words) ?? ''))
    return undefined;
  if (words.includes('--dry-run') || words.includes('--help')) return undefined;
  const next = following(call, pipeTop(call) ?? call.path.length);
  return next?.op === ';' &&
    nextMutation(statementWords(call, firstCommand(next.next)))
    ? 'Blocked: a commit can be refused, and `;` runs the next step anyway. Chain with `&&`, or use one Bash call per commit and read each result.'
    : undefined;
}

const ECHO_STEPS = new Set(['echo', 'printf', ':', 'true']);

function commitAfterVerification(
  call: Call,
  words: string[],
): string | undefined {
  if (gitSubcommand(words) !== 'commit' || words.includes('--dry-run'))
    return undefined;
  const top = pipeTop(call);
  if (top !== null && headedPipe(call) === null) return undefined;
  const before = preceding(call, top ?? call.path.length);
  if (before === null) return undefined;
  for (let i = before.index - 1; i >= 0; i -= 1) {
    const stmt = before.list[i]!;
    // A verification sent to the background on purpose runs beside the commit.
    if (stmt.background) return undefined;
    const last = lastPipeline(stmt);
    const echo = ECHO_STEPS.has(rawWords(call, lastCommand(last))[0] ?? '');
    if (echo && last === stmt && binaryOf(stmt) === null) continue;
    if (echo || !verification(statementWords(call, firstCommand(last))))
      return undefined;
    return 'Blocked: a verification followed by `;` does not stop the commit. Write `verify && git commit …`.';
  }
  return undefined;
}

// How each shell reads the exit code of a pipeline's first command; sh (dash) has no way.
const FIRST_STATUS: Record<ShellVariant, string | null> = {
  zsh: '${pipestatus[1]}',
  bash: '${PIPESTATUS[0]}',
  ksh: '${PIPESTATUS[0]}',
  sh: null,
};

function exitAfterPipe(
  call: Call,
  words: string[],
  head: number,
): string | undefined {
  if (!testOrBuild(words) && !mutation(words) && !verification(words))
    return undefined;
  const next = following(call, head);
  if (next?.op !== ';' || !readsStatus(firstStep(next.next))) return undefined;
  const firstStatus = FIRST_STATUS[call.variant];
  const advice =
    firstStatus === null
      ? 'Redirect the run to a file.'
      : `Write \`${firstStatus}\`, or redirect to a file.`;
  return `Blocked: \`$?\` here is the status of the last filter, not of the run. ${advice}`;
}

// Whether GIT_INDEX_FILE is exported when the call runs: an earlier `export
// GIT_INDEX_FILE=` that no `unset GIT_INDEX_FILE` cancelled.
function indexExported(call: Call): boolean {
  let exported = false;
  for (const stmt of earlier(call))
    walk(stmt, (node: Node) => {
      if (node.type === 'DeclClause') {
        if (
          node.variant?.value === 'export' &&
          node.args.some(
            (arg) => arg.name?.value === 'GIT_INDEX_FILE' && !arg.naked,
          )
        )
          exported = true;
      } else if (node.type === 'CallExpr') {
        const [name, ...operands] = argTexts(call, node.args);
        if (name === 'unset' && operands.includes('GIT_INDEX_FILE'))
          exported = false;
      }
      return undefined;
    });
  return exported;
}

// #6392, 2026-11-28: a whole gate run with GIT_INDEX_FILE set gave 4 false failures:
// every git process the tests start inherits it, also git init repos in their temp
// folders. It reaches a call as one of its own prefixes, or from an earlier
// `export GIT_INDEX_FILE=` that no `unset` cancelled.
function privateIndexGate(call: Call, words: string[]): string | undefined {
  if (words[0] !== 'nx' || !['affected', 'run-many'].includes(words[1]!))
    return undefined;
  const targets = words.flatMap((word, i) =>
    word === '-t' || word === '--target' || word === '--targets'
      ? [words[i + 1] ?? '']
      : word.startsWith('--target')
        ? [word.split('=')[1] ?? '']
        : [],
  );
  if (!targets.some((target) => target.split(',').includes('test')))
    return undefined;
  const cmd = call.stmt.cmd;
  const prefixed =
    cmd?.type === 'CallExpr' &&
    (cmd.assigns.some((assign) => assign.name?.value === 'GIT_INDEX_FILE') ||
      rawWords(call, call.stmt).some((word) =>
        word.startsWith('GIT_INDEX_FILE='),
      ));
  return prefixed || indexExported(call)
    ? 'Blocked: GIT_INDEX_FILE reaches a whole-suite test run, and every git process the tests start inherits it, their temp repos too, so tests fail falsely (4 false failures on 2026-11-28, #6392). Run the gate on the normal index; set GIT_INDEX_FILE only on the one test that must read the private index: nx run <project>:test -- <file>.'
    : undefined;
}

// ---- links into node_modules ---------------------------------------------------

// How an agent consumes a change to another checkout's package (Ezz, 2026-11-22).
const RELEASE_ROUTE =
  'push the package (a push to its main releases it), then `npm install` the published version (`npm view <pkg> version` shows when npm has it)';

// Ezz, 2026-11-02: "Always npm install". npm does not record a link made by hand in
// node_modules, and the next install replaces or removes it. Of 892 past commands that
// run `ln` (24,694 transcripts, to 2026-11-16), this check refuses 33, each a link into
// the node_modules of a checkout. A node_modules in a scratch folder stays open.
const SCRATCH_ROOTS = [
  tmpdir(),
  '/tmp',
  '/private/tmp',
  '/var/folders',
  '/private/var/folders',
  join(homedir(), '.claude/scratch'),
]
  .filter((root): root is string => Boolean(root))
  .map((root) => resolve(root));

const inScratch = (folder: string) =>
  `${folder}/`.includes('/scratchpad/') ||
  SCRATCH_ROOTS.some(
    (root) => folder === root || folder.startsWith(`${root}/`),
  );

// The subshell or $( ) around each position, as the index where it opens (-1 for none),
// and the one around each of those. A `cd` or an assignment reaches only the commands
// inside its own subshell.
interface Groups {
  at: number[];
  around: Map<number, number>;
}

function groups(text: string): Groups {
  const at = new Array<number>(text.length).fill(-1);
  const around = new Map<number, number>();
  const stack: { open: number; subshell: boolean }[] = [];
  const innermost = () =>
    stack.findLast(({ subshell }) => subshell)?.open ?? -1;
  const open = (i: number, subshell: boolean) => {
    if (subshell) around.set(i, innermost());
    stack.push({ open: i, subshell });
  };
  zshWalk(
    text,
    (i, context) => {
      at[i] = innermost();
      if (context !== 'unquoted') return;
      if (text[i] === '(') open(i, i === 0 || /[\s;|&(]/.test(text[i - 1]!));
      else if (text[i] === ')') stack.pop();
    },
    (i) => (text[i] === '(' ? open(i, true) : stack.pop()),
  );
  return { at, around };
}

function reaches({ at, around }: Groups, from: number, to: number): boolean {
  for (let group = at[to]!; group !== -1; group = around.get(group) ?? -1)
    if (group === at[from]) return true;
  return at[from] === -1;
}

interface Script {
  text: string;
  // Null when the text does not tell the folder: a nested shell after a `cd "$dir"`.
  cwd: string | null;
  groups: Groups;
  open: Set<number>;
}

// The words of the simple command at `at`, or null when a backtick ends it: the words
// then hold the output of a command.
function wordsAt(text: string, at: number): string[] | null {
  const simple = simpleCommand(text, at);
  return text[at + simple.length] === '`' ? null : shellWords(simple);
}

// The last `name=value` before `at` that reaches it, as its value (null when a backtick
// makes it) and position.
function assignmentBefore(
  { text, groups: scopes, open }: Script,
  name: string,
  at: number,
): { value: string | null; at: number } | null {
  let found: { value: string | null; at: number } | null = null;
  for (const match of text.matchAll(
    new RegExp(`(?<=^|[\\s;&|(])${name}=`, 'g'),
  )) {
    if (match.index >= at) break;
    if (!open.has(match.index) || !reaches(scopes, match.index, at)) continue;
    const from = match.index + match[0].length;
    const words = /^[\s;&|)]?$/.test(text.charAt(from))
      ? ['']
      : wordsAt(text, from);
    found = { value: words && (words[0] ?? ''), at: match.index };
  }
  return found;
}

function variable(
  script: Script,
  name: string,
  at: number,
  pwd: string | null,
): string | null {
  const assigned = assignmentBefore(script, name, at);
  if (assigned)
    return assigned.value === null || assigned.value.startsWith('(')
      ? null
      : expand(
          script,
          assigned.value,
          assigned.at,
          folderAt(script, assigned.at),
        );
  if (name === 'HOME') return homedir();
  return name === 'PWD' ? pwd : null;
}

// The word after zsh expands it at `at`, or null when the text does not hold its value:
// the output of a command, a variable it does not assign, another user's home.
function expand(
  script: Script,
  word: string,
  at: number,
  pwd: string | null,
): string | null {
  let out = '';
  let i = 0;
  if (word === '~' || word.startsWith('~/')) {
    out = homedir();
    i = 1;
  } else if (word.startsWith('~')) return null;
  let quoted = false;
  while (i < word.length) {
    const ch = word[i];
    if (ch === "'" && !quoted) {
      const end = word.indexOf("'", i + 1);
      if (end === -1) return null;
      out += word.slice(i + 1, end);
      i = end + 1;
    } else if (ch === '"') {
      quoted = !quoted;
      i += 1;
    } else if (ch === '\\') {
      out += word.charAt(i + 1);
      i += 2;
    } else if (ch === '$') {
      const name = word
        .slice(i)
        .match(/^\$(?:([A-Za-z_]\w*)|\{([A-Za-z_]\w*)\})/);
      const value = name && variable(script, name[1] ?? name[2]!, at, pwd);
      if (!name || value === null) return null;
      out += value;
      i += name[0].length;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

// The folder a command at `at` runs in: the cwd, then each `cd` before it that reaches it.
// Null when a `cd` goes where the text cannot tell, or the cwd is unknown and no `cd` to
// an absolute path follows.
function folderAt(script: Script, at: number): string | null {
  let folder = script.cwd;
  for (const cd of builtinPositions(script.text, 'cd')) {
    if (cd >= at || !reaches(script.groups, cd, at)) continue;
    const words = wordsAt(script.text, cd);
    if (!words) return null;
    const target = words
      .slice(1)
      .find((word) => word !== '--' && !/^-[qsLP]+$/.test(word));
    if (target === '-') return null;
    const path =
      target === undefined ? homedir() : expand(script, target, cd, folder);
    if (path === null) return null;
    if (isAbsolute(path)) folder = resolve(path);
    else if (folder !== null) folder = resolve(folder, path);
  }
  return folder;
}

// The values of a call's words, from the program on: null for a word whose value the walk
// does not know, such as the output of a command, a variable the command does not assign,
// or `~user`, another user's home.
function values(call: Call): (string | null)[] {
  const scope = { cwd: call.cwd, vars: new Map(call.vars) };
  return call.words.map(({ node }) => wordValue(call.source, node, scope));
}

// Where `ln -s` puts its link: the last operand, or the folder of -t. GNU ln takes -t and
// long options; BSD ln, the one on macOS, takes neither. With more than two operands, the
// last one is the folder that holds the links. A null word is an operand whose value the
// walk does not know.
function linkDestination(
  words: readonly (string | null)[],
): { word: string | null; folder: boolean } | null {
  let symbolic = false;
  let folder: string | null | undefined;
  const operands: (string | null)[] = [];
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i] ?? null;
    if (word === null) operands.push(word);
    else if (word === '--') {
      operands.push(...words.slice(i + 1));
      break;
    } else if (word.startsWith('--')) {
      if (word === '--symbolic') symbolic = true;
      else if (word.startsWith('--target-directory='))
        folder = word.slice('--target-directory='.length);
      else if (word === '--target-directory') folder = words[(i += 1)];
      else if (word === '--suffix') i += 1;
    } else if (word.startsWith('-') && word.length > 1) {
      for (let k = 1; k < word.length; k += 1) {
        if (word[k] === 's') symbolic = true;
        if (word[k] !== 't' && word[k] !== 'S') continue;
        const value = word.slice(k + 1) || words[(i += 1)];
        if (word[k] === 't') folder = value;
        break;
      }
    } else operands.push(word);
  }
  if (!symbolic) return null;
  if (folder !== undefined)
    return operands.length > 0 ? { word: folder, folder: true } : null;
  return operands.length > 1
    ? { word: operands.at(-1)!, folder: operands.length > 2 }
    : null;
}

// The walk drops the wrappers before ln (sudo, timeout…) and resolves the destination from
// the folder the call runs in. When an earlier `cd` goes where the text does not say, or
// the destination holds a value the walk does not know, the call is let through.
function nodeModulesSymlink(call: Call): string | undefined {
  if (call.words[0]?.text !== 'ln' || call.cwd === null) return undefined;
  const destination = linkDestination(values(call).slice(1));
  if (!destination || destination.word === null) return undefined;
  const resolved = resolve(call.cwd, destination.word);
  const holder =
    destination.folder || destination.word.endsWith('/')
      ? resolved
      : dirname(resolved);
  const segments = holder.split('/');
  const nodeModules = segments.indexOf('node_modules');
  if (
    nodeModules === -1 ||
    inScratch(segments.slice(0, nodeModules).join('/') || '/')
  )
    return undefined;
  return `Blocked: this \`ln -s\` makes a link by hand in ${holder}; npm never records it and the next \`npm install\` deletes it. Run \`npm install\` at the repo root for this repo's own workspaces, and \`npm rebuild <pkg>\` for a \`.bin\` link. For another checkout's package, ${RELEASE_ROUTE}. Links in a scratch folder are allowed.`;
}

// ---- a tracked file rewritten behind a backup ----------------------------------------

// Ezz, 2026-11-30 (#6711): a break-it check or a trace that rewrites a tracked file of a
// shared checkout and restores it from a backup lets every peer build, test and commit the
// rewritten file, and an interrupted restore leaves it there (a full disk left a mutant in
// offers' src/task.ts on 2026-11-11). Its first step is the backup: a cp or mv of the
// tracked file onto a .bak, .orig or .keep name. Over 21 days of commands, 37 of its 39 hits
// were such rewrites, as judged by an agent that did not write the check.
const BACKUP_NAME = /\.(?:bak|orig|keep)$/;

// A file that git tracks in a checkout outside a scratch folder: git ls-files names it.
function trackedFile(file: string): boolean {
  if (inScratch(dirname(file))) return false;
  return (
    spawnSync('git', ['ls-files', '--error-unmatch', '--', file], {
      cwd: dirname(file),
      stdio: 'ignore',
    }).status === 0
  );
}

// A cp or mv whose last operand is a backup name, from the folder the call runs in. An
// unknown folder or an operand the walk cannot read lets that path through.
function backupOfTrackedFile(call: Call): string | undefined {
  const name = call.words[0]?.text;
  if ((name !== 'cp' && name !== 'mv') || call.cwd === null) return undefined;
  const operands = values(call)
    .slice(1)
    .filter((word) => !word?.startsWith('-'));
  const backup = operands.at(-1);
  if (operands.length < 2 || !backup || !BACKUP_NAME.test(backup))
    return undefined;
  for (const source of operands.slice(0, -1)) {
    if (source === null) continue;
    const file = resolve(call.cwd, source);
    if (!trackedFile(file)) continue;
    return `Blocked: this saves a backup of ${file}, a file git tracks, to rewrite it in place. In a shared checkout every peer's build, test and commit sees the rewritten file, and an interrupted restore leaves it there. Git already holds the original (\`git show HEAD:<path>\`). To break code for a test, use write-test's mutate.mjs, which breaks it in memory; to trace, use a test or a debugger, not a write into the shared file. A backup in a scratch folder is allowed.`;
  }
  return undefined;
}

// ---- unreleased packages from another checkout -----------------------------------

// Ezz, 2026-11-22: agents stop consuming an unreleased package through `npm link` or a
// path to another checkout. A bare `npm link` stays open: it registers the current
// package's CLI globally.
const UNRELEASED = `Blocked: this consumes an unreleased package from another checkout (\`npm link <pkg>\`, or \`npm install\` of a path outside this repo). Instead, ${RELEASE_ROUTE}.`;

const NPM_LINK = new Set(['link', 'ln']);
// install and install-test with their aliases, from npm's lib/utils/cmd-list.js.
const NPM_INSTALL = new Set([
  'install',
  'i',
  'add',
  'in',
  'ins',
  'inst',
  'insta',
  'instal',
  'isnt',
  'isnta',
  'isntal',
  'isntall',
  'install-test',
  'it',
]);
// npm options that an install or a link takes with the next word as their value (no
// Boolean type in npm's config definitions), so that word is not read as a package.
const NPM_VALUE_OPTIONS = new Set([
  '-w',
  '--workspace',
  '-C',
  '--prefix',
  '-L',
  '--location',
  '--tag',
  '--registry',
  '--omit',
  '--include',
  '--install-strategy',
  '--loglevel',
  '--cache',
  '--userconfig',
  '--globalconfig',
  '--save-prefix',
  '--before',
  '--min-release-age',
  '--allow-scripts',
  '--cpu',
  '--os',
  '--libc',
  '--lockfile-version',
  '--script-shell',
  '--otp',
]);

// A null word is one whose value the walk does not know; undefined is a word that is not
// there (a value option at the end).
interface NpmCall {
  subcommand: string | null | undefined;
  operands: (string | null)[];
  prefix: string | null | undefined;
  global: boolean;
}

// `words` starts at npm.
function npmCall(words: readonly (string | null)[]): NpmCall {
  const operands: (string | null)[] = [];
  let prefix: string | null | undefined;
  let global = false;
  for (let i = 1; i < words.length; i += 1) {
    const word = words[i] ?? null;
    if (word === null) operands.push(word);
    else if (NPM_VALUE_OPTIONS.has(word)) {
      const value = words[(i += 1)];
      if (word === '-C' || word === '--prefix') prefix = value;
      if ((word === '-L' || word === '--location') && value === 'global')
        global = true;
    } else if (word.startsWith('--prefix='))
      prefix = word.slice('--prefix='.length);
    else if (
      word === '-g' ||
      word === '--global' ||
      word === '--location=global'
    )
      global = true;
    else if (!word.startsWith('-')) operands.push(word);
  }
  const [subcommand, ...rest] = operands;
  return { subcommand, operands: rest, prefix, global };
}

// The folder that holds .git at or above `folder`: the checkout's root, or null outside one.
function checkoutRoot(folder: string): string | null {
  for (let dir = folder; ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return dir;
    if (dirname(dir) === dir) return null;
  }
}

// The folder a path operand of npm install names, or null when the operand names a
// package. npm reads a spec as a path when it starts with `file:`, `.`, `/` or `~/`, and
// resolves it against the folder npm runs in.
function installPath(operand: string, pwd: string): string | null {
  const file = operand.match(/^file:(?:\/\/(?=\/))?(.*)$/s);
  const spec = file ? file[1]! : operand;
  if (!file && !/^(?:[./]|~\/)/.test(spec)) return null;
  return resolve(
    pwd,
    spec.startsWith('~/') ? join(homedir(), spec.slice(2)) : spec,
  );
}

// `npm link <pkg>` is refused wherever it runs. An install resolves its paths from the
// folder the call runs in, or its --prefix; an unknown folder lets it through.
function unreleasedPackage(call: Call): string | undefined {
  if (call.words[0]?.text !== 'npm') return undefined;
  const npm = npmCall(values(call));
  const { subcommand } = npm;
  if (subcommand === undefined || subcommand === null) return undefined;
  if (NPM_LINK.has(subcommand) && npm.operands.length > 0) return UNRELEASED;
  if (!NPM_INSTALL.has(subcommand) || npm.global || call.cwd === null)
    return undefined;
  const prefix = npm.prefix === undefined ? call.cwd : npm.prefix;
  if (prefix === null) return undefined;
  const root = checkoutRoot(resolve(call.cwd, prefix));
  if (root === null) return undefined;
  for (const operand of npm.operands) {
    const path = operand === null ? null : installPath(operand, call.cwd);
    if (path !== null && path !== root && !path.startsWith(`${root}/`))
      return UNRELEASED;
  }
  return undefined;
}

// ---- the close-out check read through a filter -----------------------------------
//
// #5874, 2026-12-07: agents read the housekeeping close-out check (close-check.mjs)
// through grep, head, tail or cut, or sent it to a file, in 227 of 227 runs, so a duty
// line could be cut before the agent read it; two thirds of Ezz's "double check"
// challenges after a "done" found a real gap. Ezz chose that a run of the check reaches
// the agent whole: its stdout goes into no pipe, no file and no capture. `2>&1` keeps it
// on stdout.
const CLOSE_CHECK = /(?:^|\/)housekeeping\/scripts\/close-check\.mjs$/;
const CLOSE_CHECK_FILTERED =
  'Blocked: close-check prints every duty: read it whole. Run it without a pipe, redirect or capture; the default prints the open lines and a count per section, and --all lists every line.';
// node options that take the next word as their value, and options with which node
// runs no script file (from `node --help`, Node 26). `--test` runs its files.
const NODE_VALUE_OPTIONS = new Set([
  '-r',
  '--require',
  '--import',
  '--loader',
  '--experimental-loader',
  '-C',
  '--conditions',
  '--env-file',
  '--env-file-if-exists',
  '--input-type',
  '--title',
]);
const NODE_NO_SCRIPT = new Set([
  '-e',
  '--eval',
  '-p',
  '--print',
  '-c',
  '--check',
]);

// The script file a call runs: the program itself, or the script node runs. `perl -e
// 'alarm 120; exec @ARGV' <program>` is a timeout where none is installed: perl sets the
// alarm and becomes the program.
function scriptOf(words: readonly CallWord[]): string | null {
  const [name, option, code] = words;
  if (
    name?.text.split('/').at(-1) === 'perl' &&
    option?.text === '-e' &&
    /\bexec\s+@ARGV\b/.test(code?.text ?? '')
  )
    return scriptOf(words.slice(3));
  if (name === undefined) return null;
  if (name.text.split('/').at(-1) !== 'node') return name.text;
  for (let i = 1; i < words.length; i += 1) {
    const word = words[i]!.text;
    if (NODE_NO_SCRIPT.has(word)) return null;
    if (NODE_VALUE_OPTIONS.has(word)) i += 1;
    else if (!word.startsWith('-')) return word;
  }
  return null;
}

// A run of the check whose stdout the agent does not read whole: the walk marks a call
// filtered on the left side of a pipe, under a stdout redirect on it or on a group
// around it, and inside $( ), backticks or <( ). A relative path names the script
// through the folder the call runs in (`cd skills/housekeeping && node
// scripts/close-check.mjs`).
function closeCheckFiltered(call: Call): string | undefined {
  if (!call.filtered) return undefined;
  const script = scriptOf(call.words);
  if (script === null || !/(?:^|\/)close-check\.mjs$/.test(script))
    return undefined;
  const named =
    CLOSE_CHECK.test(script) ||
    (call.cwd !== null && CLOSE_CHECK.test(resolve(call.cwd, script)));
  return named ? CLOSE_CHECK_FILTERED : undefined;
}

// ---- the string a nested shell runs -------------------------------------------
//
// #7489, 2026-12-07: the checks read only the outer text, so `bash -c "sed -i 's/a/b/' f"`
// ran a refused command. A shell that a command position starts with -c runs its string
// as commands, so the checks read that string too, in the folder the shell starts in. The
// zsh traps (a modifier, a reserved name, PIPESTATUS) hold only in zsh, zsh's pipestatus is
// a trap only in bash, and the bare glob qualifier only in the agent's own zsh, which Claude
// Code starts with NO_BARE_GLOB_QUAL: a `zsh -c` starts with zsh's defaults, BARE_GLOB_QUAL
// on. The agent's own shell is a dialect (bash or zsh), and a nested shell keeps its own.
type Shell = 'agent-zsh' | 'zsh' | 'bash' | 'sh';

// The shell as a command word, for commandStarts: bash, zsh or sh, by name or by path.
const NESTED_SHELL = String.raw`(?:[^\s;|&()<>'"\x60]*/)?(?:bash|zsh|sh)`;
// Long options of bash that take the next word as their value.
const SHELL_VALUE_OPTIONS = new Set(['--rcfile', '--init-file']);

// `words` starts at the shell: the word that -c runs, with whether `-o pipefail` is set
// for it, or null when the shell reads a file or stdin.
function commandString(
  words: string[],
): { word: string; pipefail: boolean } | null {
  let runsString = false;
  let pipefail = false;
  for (let i = 1; i < words.length; i += 1) {
    const word = unquote(words[i]!);
    if (word === '--' || word === '-') {
      const next = words[i + 1];
      return runsString && next !== undefined ? { word: next, pipefail } : null;
    }
    if (SHELL_VALUE_OPTIONS.has(word)) i += 1;
    else if (/^[-+][A-Za-z]+$/.test(word)) {
      if (word[0] === '-' && word.includes('c')) runsString = true;
      // -o and -O take an option name, one word each.
      const names = words
        .slice(i + 1, i + 1 + (word.match(/[oO]/g)?.length ?? 0))
        .map(unquote);
      if (word[0] === '-' && names.includes('pipefail')) pipefail = true;
      i += names.length;
    } else if (!word.startsWith('--'))
      return runsString ? { word: words[i]!, pipefail } : null;
  }
  return null;
}

// The text of a shell word after quote removal, with its expansions left as written:
// the outer shell fills them in, and the checks read `$name` as a value they do not know.
function wordText(word: string): string {
  let out = '';
  let i = 0;
  while (i < word.length) {
    if (word[i] === "'") {
      const end = word.indexOf("'", i + 1);
      out += word.slice(i + 1, end === -1 ? word.length : end);
      i = end === -1 ? word.length : end + 1;
    } else if (word.startsWith("$'", i)) {
      const body = word.slice(i + 2).match(/^(?:[^'\\]|\\.)*/s)![0];
      out += body.replace(/\\(.)/gs, (_, ch: string) => {
        if (ch === 'n') return '\n';
        if (ch === 't') return '\t';
        return ch;
      });
      i += body.length + 3;
    } else if (word[i] === '"') {
      const body = word.slice(i + 1).match(/^(?:[^"\\]|\\.)*/s)![0];
      out += body.replace(/\\([$`"\\\n])/g, (_, ch: string) =>
        ch === '\n' ? '' : ch,
      );
      i += body.length + 2;
    } else if (word[i] === '\\') {
      out += word[i + 1] === '\n' ? '' : word.charAt(i + 1);
      i += 2;
    } else {
      out += word[i];
      i += 1;
    }
  }
  return out;
}

// The command strings that a `bash -c`, `zsh -c` or `sh -c` in `command` runs, each with
// its shell and the folder it starts in.
function nestedShells(
  command: string,
  cwd: string | null,
): { shell: Shell; command: string; cwd: string | null }[] {
  const text = withoutDataHeredocs(command);
  if (!/(?:^|[^\w.-])(?:ba|z)?sh\s/.test(text)) return [];
  const script: Script = {
    text,
    cwd,
    groups: groups(text),
    open: openPositions(text, 'unquoted'),
  };
  return commandPositions(text, NESTED_SHELL).flatMap((at) => {
    const words = wordsAt(text, at);
    const string = words && commandString(words);
    const name = words?.[0]?.split('/').at(-1);
    if (!string || (name !== 'bash' && name !== 'zsh' && name !== 'sh'))
      return [];
    // The option sets pipefail before the string runs, as a first `set` line does.
    const inner = wordText(string.word);
    return [
      {
        shell: name,
        command: string.pipefail ? `set -o pipefail\n${inner}` : inner,
        cwd: folderAt(script, at),
      },
    ];
  });
}

function trap(
  command: string,
  tool: ShellCommand['tool'],
  cwd: string | null,
  shell: Shell,
): string | null {
  const dialect = shell === 'agent-zsh' ? 'zsh' : shell;
  const checks = [
    ...(dialect === 'zsh' ? [modifiedVariable, reservedAssignment] : []),
    backtick,
    ...(dialect === 'sh' ? [] : [(text: string) => pipestatus(text, dialect)]),
    ...(shell === 'agent-zsh' ? [bareQualifier] : []),
    pgrepWatcher,
    killByPattern,
    ...(tool === 'Bash' ? [zukhrufReleaseWait, pipedWatch] : []),
    // Last, so a more specific refusal of the same command speaks first.
    killTimeoutAroundRunner,
  ];
  for (const check of checks) {
    const reason = check(command);
    if (reason) return reason;
  }
  for (const nested of nestedShells(command, cwd)) {
    const reason = trap(nested.command, tool, nested.cwd, nested.shell);
    if (reason) return reason;
  }
  return null;
}

// The checks read the parse tree, so a command the parser cannot read, or a nested
// `-c` script or a heredoc to a shell it cannot read, is refused: no check could see it.
// The refusal says where the parser stopped, or that bash text the parser cannot read is
// zsh syntax, which is how an agent that writes zsh hits it.
function unreadable(walked: UnreadableCommand, dialect: Dialect): string {
  const start = 'Blocked: the shell guard cannot read this command';
  if (
    dialect === 'bash' &&
    walked.cause === 'syntax' &&
    walked.variant === 'bash' &&
    parseCommand(walked.command, 'zsh').kind === 'parsed'
  )
    return `${start}: it is zsh syntax, but bash runs it.`;
  return `${start} (${walked.message}); split it or quote it.`;
}

// Monitor streams through grep by design, so the pipe checks are for Bash only, but a
// Monitor run of close-check is held to the same rule as Bash. A time-capped Monitor
// watch of a zukhruf release is allowed (#7258).
export function shellTrap({
  command,
  tool,
  cwd,
  dialect,
}: ShellCommand): string | null {
  const pipefail = new Set<Buffer>();
  const walked = walkCommands(
    command,
    dialect,
    cwd,
    (call) =>
      sedInPlace(call) ??
      closeCheckFiltered(call) ??
      nodeModulesSymlink(call) ??
      unreleasedPackage(call) ??
      backupOfTrackedFile(call) ??
      (tool === 'Bash' ? hiddenFailure(call, pipefail) : undefined),
  );
  if (walked.kind === 'unreadable') return unreadable(walked, dialect);
  if (walked.kind === 'stopped') return walked.value;
  return trap(command, tool, cwd, dialect === 'zsh' ? 'agent-zsh' : 'bash');
}
