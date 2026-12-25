// Shell traps that a machine can see in a Bash or Monitor command. Each check
// was measured against 45 days of real commands: under about 1 hit in 10 on good
// code. Word splitting, unmatched globs and `=word` have no check here: bash reads them
// as agents mean by default, and in zsh apps/coding/hooks/shell-guard/agent-shell.sh sets
// SH_WORD_SPLIT, NO_NOMATCH and NO_EQUALS.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from 'node:path';
import { parseArgs } from 'node:util';

import {
  type PathFrame,
  type ProgramCommand,
  type Reached,
  type Script,
  ShellSyntaxError,
  type ShellVariant,
  type Word as ShellWord,
  type UnknownProgramCommand,
  type UnwalkedScript,
} from '@zukhruf/shell';
import {
  BinCmdOperator,
  type BinaryCmd,
  type ForClause,
  type Node,
  type Stmt,
  type WhileClause,
  type Word,
  walk,
} from 'sh-syntax/sync';

import {
  FOLDER_MOVES,
  type ShellWalk,
  assumedFolder,
  commandCwd,
  isAndOr,
  isPipe,
  spelled,
  statementText,
  texts,
  untestedCd,
  wordText,
} from './shell-walk.ts';

export interface ShellCommand {
  command: string;
  tool: 'Bash' | 'Monitor';
  // The folder the session runs the command in, from the hook input.
  cwd: string;
  // The shell the tool runs the command in (CLAUDE_CODE_SHELL, else SHELL).
  dialect: Dialect;
}

export type Dialect = 'bash' | 'zsh';

// A parsed JSON value whose fields can be read. A list is an object here too: a check that
// must refuse one says so itself.
const isObject = (value: unknown): value is object =>
  typeof value === 'object' && value !== null;

// A simple command the walk reached, with every command of the walk by the statement that
// holds it, so a check can read the commands around it in its pipeline and list.
type Call = ProgramCommand & {
  readonly commands: ReadonlyMap<Stmt, readonly ProgramCommand[]>;
};

// Whether a word of a command, if there is one, is one of `names`.
const isOneOf = <const Name extends string>(
  word: string | null | undefined,
  names: readonly Name[],
): word is Name => names.some((name) => name === word);

// ---- zsh reads the text differently from bash ------------------------------
//
// These checks read each script of a command whole: the agent's command, and each script
// that a nested shell runs (a `-c` string, or a heredoc, here-string or piped text fed to a
// shell). A script is read in the language of the shell that runs it, so the zsh traps hold
// only in zsh, zsh's pipestatus is a trap only in bash, and the bare glob qualifier only in
// the agent's own zsh, which Claude Code starts with NO_BARE_GLOB_QUAL: a `zsh -c` starts
// with zsh's defaults, BARE_GLOB_QUAL on.

// The first value `find` gives for a node of the statements, in the order of the walk.
function firstOf<T>(
  stmts: readonly Stmt[],
  find: (node: Node, parent: Node | null, prop: string | null) => T | undefined,
): T | undefined {
  let found: T | undefined;
  walk(stmts, (node: Node, parent: Node | null, prop: string | null) => {
    if (found !== undefined) return false;
    found = find(node, parent, prop);
    return found === undefined;
  });
  return found;
}

// The value of a word of the script when the walk knows it at the script's start, else null.
function literal(script: Script, node: Word | undefined): string | null {
  if (!node) return null;
  const word = script.word(node);
  return word.kind === 'known' ? word.value : null;
}

// zsh (when it is the Bash tool's shell, or a nested `zsh -c`) reads `$p:l…` as `$p` with the `:l` (lowercase)
// modifier, `:t` as tail, `:h` as head, and so on: `nx run $p:lint` runs
// `nx run <p>int`, and a loop over projects prints nothing, which looks like a
// clean run. Braces end the name (`${p}:lint`). Single quotes, `\$` and a heredoc
// with a quoted delimiter do not expand. Only these letters are modifiers of a
// parameter in zsh 5.9; after any other letter (`$p:build`, `$c:packages`) the
// colon and the word stay as written. `g`, `f` and `w` act only before a
// modifier (`$p:generate` is `:ge`), and `F` only before a delimiter.
const ZSH_MODIFIER = /^(?:[fgw]?[aAcehlPQq-u]|F[^A-Za-z0-9\s])/;

// The parse tree holds `$p:lint` as an unbraced `$p` and the literal `:lint` after it.
function modifiedVariable({ stmts }: Script): string | null {
  const found = firstOf(stmts, (node) => {
    if (node.type !== 'Word' && node.type !== 'DblQuoted') return undefined;
    for (const [i, part] of node.parts.entries()) {
      const next = node.parts[i + 1];
      const name =
        part.type === 'ParamExp' && part.short ? part.param?.value : undefined;
      if (
        name === undefined ||
        !/^(?:[a-z_]\w*|\d)$/i.test(name) ||
        next?.type !== 'Lit'
      )
        continue;
      const word = next.value.match(/^:([a-z]\S*)/i)?.[1];
      const modifier = word?.match(ZSH_MODIFIER)?.[0];
      if (word !== undefined && modifier !== undefined)
        return {
          name,
          suffix: word.match(/^[a-z][\w.-]*/i)?.[0] ?? word,
          modifier,
        };
    }
    return undefined;
  });
  if (!found) return null;
  const { name, suffix, modifier } = found;
  return `Blocked: zsh reads \`$${name}:${suffix}\` as \`$${name}\` with the \`:${modifier}\` modifier, so the value changes before the command runs. Write \`\${${name}}:${suffix}\`.`;
}

// zsh keeps `status` for the last exit code and makes it read-only, and ties
// `path` to PATH: assigning either fails, or makes later commands "not found".
// Only shell assignments count: a word before the command, a name given to
// local/typeset/declare/export/readonly/integer/float, a `for`/`select` loop
// variable, and a name that `read` fills. An argument (`echo status=x`), quoted
// text and a heredoc body are not assignments.
const ZSH_RESERVED = new Set(['status', 'path']);
// zsh's own declarations, which the parse tree holds as plain calls.
const ZSH_DECLARATIONS = new Set(['integer', 'float']);

// The names that a node assigns.
function assignedNames(node: Node, script: Script): (string | null)[] {
  if (node.type === 'Assign') return [node.name?.value ?? null];
  if (node.type === 'WordIter')
    return [node.name, ...node.names].map((name) => name?.value ?? null);
  if (node.type !== 'CallExpr') return [];
  const [program, ...rest] = node.args.map((word) => literal(script, word));
  if (ZSH_DECLARATIONS.has(program ?? ''))
    return rest.map((word) => word?.match(/^([a-z_]\w*)(?:=|$)/i)?.[1] ?? null);
  if (program !== 'read') return [];
  const names: (string | null)[] = [];
  for (let i = 0; i < rest.length; i += 1) {
    const word = rest[i];
    if (word === '-d' || word === '-u') i += 1;
    else if (!word?.startsWith('-')) names.push(word?.split('?')[0] ?? null);
  }
  return names;
}

function reservedAssignment(script: Script): string | null {
  const name = firstOf(script.stmts, (node) =>
    assignedNames(node, script).find((name) => ZSH_RESERVED.has(name ?? '')),
  );
  if (name === undefined || name === null) return null;
  return name === 'status'
    ? 'Blocked: zsh keeps `status` for the last exit code and makes it read-only, so this assignment fails. Use another name, such as `run_state`.'
    : 'Blocked: zsh ties `path` to PATH, so this assignment replaces PATH and the commands after it are not found. Use another name, such as `file_path`.';
}

// Unquoted backticks are the same command substitution that $( ) is, so only the
// double-quoted form and the unquoted heredoc run text by accident. 2026-10-26: a
// backlog description ran a production `docker logs` that had just been denied. A
// quoted heredoc holds its body as literal text, so only an unquoted one holds backticks
// in the parse tree.
const BACKTICK_IN_HEREDOC =
  "Blocked: in an unquoted heredoc (<<EOF) zsh runs each `...` as a command before cat or the program reads the text. Quote the delimiter: <<'EOF'. If you do need a value in the text, use $( ) and escape every backtick as \\`.";
const BACKTICK_IN_QUOTES =
  'Blocked: inside double quotes zsh runs each `...` as a command, and the text then holds its output. For text with code spans, use single quotes, or D=$(cat <<\'EOF\' on one line, the text, then EOF and ) on their own lines. If you meant to run it, use "$( )".';

// What holds a node: double quotes, a heredoc body, or the script of a $( ), backticks
// or <( ), which starts unquoted.
function holder(
  node: Node,
  prop: string | null,
): 'double' | 'heredoc' | 'script' | undefined {
  if (node.type === 'DblQuoted') return 'double';
  if (node.type === 'CmdSubst' || node.type === 'ProcSubst') return 'script';
  return prop === 'hdoc' ? 'heredoc' : undefined;
}

// A backtick anywhere in a heredoc body speaks before one in double quotes.
function backtick({ stmts }: Script): string | null {
  const holders: ReturnType<typeof holder>[] = [];
  const found = new Set<'double' | 'heredoc'>();
  walk(stmts, {
    enter(node, _parent, prop) {
      if (node.type === 'CmdSubst' && node.backquotes) {
        if (holders.includes('heredoc')) found.add('heredoc');
        else if (holders.findLast(Boolean) === 'double') found.add('double');
      }
      holders.push(holder(node, prop));
      return !found.has('heredoc');
    },
    exit() {
      holders.pop();
      return !found.has('heredoc');
    },
  });
  if (found.has('heredoc')) return BACKTICK_IN_HEREDOC;
  return found.has('double') ? BACKTICK_IN_QUOTES : null;
}

// bash keeps the exit codes of the last pipeline in PIPESTATUS (0-based), zsh in pipestatus
// (1-based). Each shell reads the other's name as an unset variable, so a check on it reads
// as success. Every expansion of the name counts: `$name`, `${name[i]}`, `${#name}`, and a
// bare name in arithmetic. POSIX sh and ksh have neither array.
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

function pipestatus({ stmts, variant }: Script): string | null {
  if (variant !== 'bash' && variant !== 'zsh') return null;
  const { name, reason } = OTHER_PIPESTATUS[variant];
  return (
    firstOf(stmts, (node) =>
      node.type === 'ParamExp' && node.param?.value === name
        ? reason
        : undefined,
    ) ?? null
  );
}

// The wrapper sets NO_BARE_GLOB_QUAL and NO_EXTENDED_GLOB, so a qualifier is plain
// pattern text: the word matches nothing and reaches the command, or a loop, as is. zsh's
// parse tree holds a `(…)` at the end of a word as a literal of its own.
const QUALIFIER = /^[-./@=%*^:[\],+0-9AD-GIL-OR-UW-Yacdfgl-pr-uwx]+$/;
const OPTION_COMMANDS = new Set(['setopt', 'unsetopt', 'emulate']);

// Whether a setopt, unsetopt or emulate before `at` turns `option` on.
function optionSetBefore(script: Script, at: number, option: string): boolean {
  return (
    firstOf(script.stmts, (node) => {
      if (node.type !== 'CallExpr' || node.start >= at) return undefined;
      const [name, ...words] = node.args.map(
        (word) =>
          literal(script, word)?.toLowerCase().replaceAll('_', '') ?? '',
      );
      if (!OPTION_COMMANDS.has(name ?? '')) return undefined;
      // `unsetopt noX` turns X on, as `setopt X` does.
      return name === 'emulate' ||
        words.includes(name === 'setopt' ? option : `no${option}`)
        ? true
        : undefined;
    }) ?? false
  );
}

function bareQualifier(script: Script): string | null {
  const remedy =
    'the word matches nothing, and a loop runs once on the literal pattern. Use find <dir> -maxdepth 1, or ls -A <dir> | while read -r n.';
  return (
    firstOf(script.stmts, (node, parent, prop) => {
      // A scalar assignment does not expand a pattern.
      if (
        node.type !== 'Word' ||
        (parent?.type === 'Assign' && prop === 'value')
      )
        return undefined;
      const last = node.parts.at(-1);
      const before = node.parts.at(-2);
      if (last?.type !== 'Lit' || before?.type !== 'Lit') return undefined;
      const qualifier = last.value.match(/^\(([^)]*)\)$/)?.[1];
      const globbed = node.parts.some(
        (part) =>
          part !== last &&
          part.type === 'Lit' &&
          /[*?\]]/.test(part.value.replaceAll(/\\./gs, '')),
      );
      if (qualifier === undefined || !globbed) return undefined;
      const prefix = spelled(script, { start: node.start, end: last.start });
      if (qualifier.startsWith('#q'))
        return optionSetBefore(script, last.start, 'extendedglob')
          ? undefined
          : `Blocked: \`${prefix}(${qualifier})\` needs extendedglob, which is off here, so ${remedy}`;
      if (
        !QUALIFIER.test(qualifier) ||
        optionSetBefore(script, last.start, 'bareglobqual')
      )
        return undefined;
      return `Blocked: the Bash tool's zsh runs with NO_BARE_GLOB_QUAL, so \`(${qualifier})\` in \`${prefix}(${qualifier})\` is not a glob qualifier: ${remedy}`;
    }) ?? null
  );
}

// Whether the command's own text holds this script. A shell also reads files: one that the
// command sources, or a startup file such as ~/.zshenv, where the user sets path on purpose
// (#9311).
function isOwnText({ source }: Script): boolean {
  return 'in' in source ? isOwnText(source.in) : source.kind === 'line';
}

function trap(script: Script): string | null {
  const zsh = script.variant === 'zsh';
  const checks = [
    ...(zsh ? [modifiedVariable, reservedAssignment] : []),
    backtick,
    pipestatus,
    ...(zsh && script.depth === 0 ? [bareQualifier] : []),
  ];
  for (const check of checks) {
    const reason = check(script);
    if (reason !== null) return reason;
  }
  return null;
}

// One rule on every OS (Ezz, 2026-12-06, #7382): only a suffix attached to -i reads the
// same in GNU and BSD sed. The walk drops the wrappers that run sed here (sudo, env,
// timeout…) and gives the command of xargs and find -exec as a call of its own; fd runs it
// with its own operands. `ssh host sed` runs it on another machine.
const SED_IN_PLACE =
  "Blocked: sed -i differs between GNU sed (Linux) and BSD sed (macOS). Write `sed -i.bak 's/a/b/' file && rm file.bak`, which both read the same way, or edit the file with the Edit tool.";
const isSed = (word: string) => /^(?:\/usr\/bin\/)?sed$/.test(word);

// Where sed stands in a call's words, or -1 when the call does not run it.
function sedAt(words: readonly string[]): number {
  if (words[0]?.split('/').at(-1) === 'fd') return words.findIndex(isSed);
  return words[0] !== undefined && isSed(words[0]) ? 0 : -1;
}

function sedInPlace(call: Call): string | undefined {
  // sed on ssh's host or in a container is that machine's sed.
  if (call.place.kind === 'remote') return undefined;
  const words = texts(call);
  const at = sedAt(words);
  if (at === -1) return undefined;
  const operands = words.values().drop(at + 1);
  for (const word of operands) {
    if (word === '-e' || word === '-f') {
      operands.next();
      continue;
    }
    if (word.startsWith('--in-place')) return SED_IN_PLACE;
    if (!word.startsWith('-')) return undefined;
    if (/^-[A-Za-dg-z]*i$/.test(word)) return SED_IN_PLACE;
  }
  return undefined;
}

// ---- process control --------------------------------------------------------

// Whether a simple command in `node` (a statement, a list of them) runs a program whose
// words, past wrappers, pass `test`.
function runs(
  call: Call,
  node: unknown,
  test: (words: string[]) => boolean,
): boolean {
  let found = false;
  walk(node, (child: Node) => {
    if (found) return false;
    found = child.type === 'Stmt' && test(statementWords(call, child));
    return !found;
  });
  return found;
}

// The statement a frame of a path stands at.
const frameStmt = (frame: PathFrame) =>
  frame.kind === 'list'
    ? frame.list[frame.index]
    : frame.side === 'x'
      ? frame.cmd.x
      : frame.cmd.y;

// The loops that run the call again and again: a `while` or `until` whose condition or
// body holds it, and a `for` whose body holds it, also around the $( ) that holds it. A
// `for`'s words run once.
function loopsAround(call: Call): (WhileClause | ForClause)[] {
  const loops: (WhileClause | ForClause)[] = [];
  const paths = [call.path];
  for (let around = call.substitution; around; around = around.outer)
    paths.push(around.path);
  for (const path of paths)
    for (const [i, frame] of path.entries()) {
      const outer = path[i - 1];
      if (outer === undefined || frame.kind !== 'list') continue;
      // `time` and `coproc` hold their statement with no frame of its own, and a function
      // its body.
      let holder = frameStmt(outer)?.cmd;
      if (holder?.type === 'TimeClause' || holder?.type === 'CoprocClause')
        holder = holder.stmt?.cmd;
      else if (holder?.type === 'FuncDecl') holder = holder.body?.cmd;
      if (
        holder?.type === 'WhileClause' &&
        (holder.cond === frame.list || holder.do === frame.list)
      )
        loops.push(holder);
      else if (holder?.type === 'ForClause' && holder.do === frame.list)
        loops.push(holder);
    }
  return loops;
}

// The statements of the pipeline around the call that run on its right (`after`) or its
// left (`before`).
function piped(call: Call, side: 'after' | 'before'): Stmt[] {
  const top = pipeTop(call);
  if (top === null) return [];
  return call.path.slice(top).flatMap((frame) => {
    if (frame.kind !== 'binary' || !isPipe(frame.cmd)) return [];
    if (side === 'after')
      return frame.side === 'x' && frame.cmd.y ? [frame.cmd.y] : [];
    return frame.side === 'y' && frame.cmd.x ? [frame.cmd.x] : [];
  });
}

// pgrep skips itself and its ancestors, so a lone watcher ends. It still matches
// every other shell that holds the text: a retry, a peer session, a forked sibling.
// Two such watchers keep each other alive for ever (28 hours on 2026-11-07/08, 9.5
// hours on 2026-11-06/07, both from foreground calls that the harness moved to the
// background). So the tool and the background flag do not matter here.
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

// The flags of a pgrep call before its pattern, and the pattern.
function pgrepCall(call: Call): {
  flags: string;
  pattern: ShellWord | undefined;
} {
  const words = call.args.values();
  let flags = '';
  for (const word of words) {
    const text = wordText(word);
    if (!text.startsWith('-') || text.length === 1)
      return { flags, pattern: word };
    flags += text.slice(1);
    if (PGREP_VALUE_FLAGS.has(text)) words.next();
  }
  return { flags, pattern: undefined };
}

function pgrepWatcher(call: Call): string | undefined {
  if (call.program.value !== 'pgrep') return undefined;
  const { flags, pattern } = pgrepCall(call);
  if (!flags.includes('f') || pattern === undefined) return undefined;
  if (!loopsAround(call).some(({ type }) => type === 'WhileClause'))
    return undefined;
  if (pattern.kind === 'unknown') return undefined;
  const source = pattern.value;
  let matcher: RegExp;
  try {
    matcher = new RegExp(source);
  } catch {
    return undefined;
  }
  return matcher.test(call.script.text)
    ? "Blocked: this loop waits on a `pgrep -f` pattern that matches its own text, so a second such shell keeps it alive for ever. Wait on the PID (`while kill -0 <pid> 2>/dev/null; do sleep 5; done`), or with no PID bracket one letter: `pgrep -f '[n]x run a:test'`."
    : undefined;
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
  const options = words.values().drop(at + 1);
  for (const word of options) {
    if (!word.startsWith('-')) return false;
    if (word === '-s' || word === '--signal') {
      if (KILL_SIGNAL.test(options.next().value ?? '')) return true;
    } else if (word.startsWith('--signal='))
      return KILL_SIGNAL.test(word.slice('--signal='.length));
    else if (word.startsWith('-s') && KILL_SIGNAL.test(word.slice(2)))
      return true;
    else if (word === '-k' || word === '--kill-after') options.next();
  }
  return false;
}

// nx itself, or a launcher running it (`pnpm nx …`), read with the wrappers in front of it.
function killTimeoutAroundRunner(call: Call): string | undefined {
  const [program, ...args] = texts(call);
  const nx =
    program === 'nx' ||
    (NX_LAUNCHERS.includes(program ?? '') &&
      args.find((word) => !word.startsWith('-')) === 'nx');
  if (!nx) return undefined;
  const wrappers = call.wrappers.flatMap(({ name, words }) => [
    name,
    ...words.map(wordText),
  ]);
  return killTimeoutIn(wrappers) ? KILL_TIMEOUT : undefined;
}

// kill -0 and kill -s 0 are probes. `words` starts at kill.
function killProbe(words: readonly string[]): boolean {
  const [first, second] = words.slice(1);
  return first === '-0' || (first === '-s' && second === '0');
}

const kills = (words: readonly string[]) =>
  words[0] === 'kill' && !killProbe(words);

// A pgrep or ps|grep call selects by name. `pgrep -P` selects children, `pgrep -x`
// one exact name, `ps -p` the PIDs given, and a `$`-anchored pattern one executable
// with no arguments, which no shell text matches.
function selectsByPattern(call: Call): boolean {
  const [name, ...args] = texts(call);
  if (name === 'pgrep')
    return (
      !(args.at(-1) ?? '').endsWith('$') &&
      (args.some((arg) => /^-[a-zA-Z]*f/.test(arg)) ||
        !args.some((arg) => /^-[a-zA-Z]*[Px]/.test(arg)))
    );
  return (
    name === 'ps' &&
    !args.some((arg) => /^-p\b/.test(arg)) &&
    piped(call, 'after').some((stmt) =>
      runs(call, stmt, ([program]) => program === 'grep'),
    )
  );
}

// Whether the output of a call that selects by name reaches kill: as its operands through
// $( ), or through xargs. A variable that holds it (an assignment of the $( ), a `for`
// over it, a `while read` after the pipe) goes into `chosen`, for a kill that reads it.
function selectionKilled(call: Call, chosen: Set<string>): boolean {
  for (let around = call.substitution; around; around = around.outer) {
    const cmd = around.stmt.cmd;
    if (cmd?.type === 'CallExpr' && cmd.args.length > 0) {
      if (kills(statementWords(call, around.stmt))) return true;
    } else if (cmd?.type === 'CallExpr' || cmd?.type === 'DeclClause') {
      for (const assign of cmd.type === 'CallExpr' ? cmd.assigns : cmd.args)
        if (assign.name && holdsSubstitution(assign.value))
          chosen.add(assign.name.value);
    } else if (cmd?.type === 'ForClause' && cmd.loop?.type === 'WordIter') {
      if (cmd.loop.name) chosen.add(cmd.loop.name.value);
    }
  }
  let killed = false;
  walk(piped(call, 'after'), (node: Node) => {
    if (killed) return false;
    if (node.type === 'Stmt') {
      const words = statementWords(call, node);
      const at = words[0] === 'xargs' ? words.indexOf('kill') : -1;
      killed = at !== -1 && kills(words.slice(at));
    } else if (node.type === 'WhileClause') {
      const [name, ...operands] = statementWords(call, node.cond[0] ?? null);
      const variable = operands.find((word) => !word.startsWith('-'));
      if (name === 'read' && variable !== undefined && variable !== '')
        chosen.add(variable);
    }
    return !killed;
  });
  return killed;
}

// A $( ) or backticks in a word.
function holdsSubstitution(word: Word | null): boolean {
  let found = false;
  walk(word, (node: Node) => {
    found ||= node.type === 'CmdSubst';
    return !found;
  });
  return found;
}

// A read of one of `names` in a word: `$p`, `${p}`, `"$p"`.
function readsVariable(word: Word, names: ReadonlySet<string>): boolean {
  let found = false;
  walk(word, (node: Node) => {
    found ||= node.type === 'ParamExp' && names.has(node.param?.value ?? '');
    return !found;
  });
  return found;
}

// The settings deny `pkill` and `killall`, but a rule cannot see where kill's PIDs
// come from. A literal PID list, and `kill $(lsof -ti:port)`, have one owner.
// `chosen` holds, by script, the variables that hold PIDs selected by name.
function killByPattern(
  call: Call,
  chosen: Map<Script, Set<string>>,
): string | undefined {
  const names = chosen.get(call.script) ?? new Set<string>();
  chosen.set(call.script, names);
  if (selectsByPattern(call) && selectionKilled(call, names))
    return KILL_BY_PATTERN;
  if (!kills(texts(call))) return undefined;
  return call.args.some(({ node }) => readsVariable(node, names))
    ? KILL_BY_PATTERN
    : undefined;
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

// `words` starts at npm.
function readsZukhrufRelease(words: readonly string[]): boolean {
  const [subcommand, ...rest] = words
    .slice(1)
    .filter((word) => !word.startsWith('-'));
  return (
    REGISTRY_READS.has(subcommand ?? '') &&
    rest.some((word) => word.startsWith('@zukhruf/'))
  );
}

// No consumer runs an unreleased package (Ezz, 2026-11-22), so the refusal gives no way to
// try the change in a consumer before npm has it.
const RELEASE_WAIT =
  'Blocked: this Bash loop polls npm for a zukhruf release. Watch the release with the Monitor tool instead: its watch is time-capped (`timeout_ms`, 30 minutes at most) and tells the session when npm has the version. To pick the work up later, file the consumer\'s pin as an agent-backlog item with `--published "@zukhruf/<pkg>@>=<next>"`, which marks the item ready when npm has it but notifies no session. See memory no-waiting-on-releases.';

function zukhrufReleaseWait(call: Call): string | undefined {
  const words = texts(call);
  if (words[0] !== 'npm' || !readsZukhrufRelease(words)) return undefined;
  if (call.repeated) return RELEASE_WAIT;
  return loopsAround(call).some(
    (loop) =>
      loop.type === 'WhileClause' ||
      runs(call, loop.do, ([program]) => program === 'sleep'),
  )
    ? RELEASE_WAIT
    : undefined;
}

// ---- commands that hide a failure --------------------------------------------

// `pnpm nx` and `yarn nx` run nx; the walk leaves pnpm and yarn as the program (npx and
// `pnpm exec` are wrappers it takes off).
const LAUNCHERS = new Set(['pnpm', 'yarn']);

// The words from the program on, each by its base name, past a launcher and its options.
function programWords(words: readonly string[]): string[] {
  let i = 0;
  if (LAUNCHERS.has(words[0] ?? ''))
    for (i = 1; words[i]?.startsWith('-'); i += 1);
  return words.slice(i).map((word) => word.slice(word.lastIndexOf('/') + 1));
}

function testOrBuild(words: string[]): string | null {
  const [first, second] = words;
  if (first === 'nx') {
    if (
      isOneOf(second, [
        'run',
        'run-many',
        'affected',
        'test',
        'build',
        'lint',
        'typecheck',
        'e2e',
      ])
    )
      return 'nx';
    return second !== undefined && /^[@\w./-]+:[\w:-]+$/.test(second)
      ? 'nx'
      : null;
  }
  if (first === 'node' && words.includes('--test')) return 'node --test';
  if (
    first === 'cargo' &&
    isOneOf(second, ['test', 'build', 'check', 'clippy', 'nextest', 'run'])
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
  if (testOrBuild(words) !== null) return true;
  const [first, second] = words;
  if (first === 'tsc' || first === 'eslint') return true;
  if (first === 'prettier') return words.includes('--check');
  return (
    first === 'npm' &&
    (second === 'test' ||
      (second === 'run' &&
        /^(?:test|build|lint|typecheck)/.test(words[2] ?? '')))
  );
}

function gitSubcommand(words: string[]): string | null {
  if (words[0] !== 'git') return null;
  const subcommand = words.find(
    (word, i) =>
      i > 0 && !word.startsWith('-') && !isOneOf(words[i - 1], ['-C', '-c']),
  );
  return subcommand ?? null;
}

function mutation(words: string[]): string | null {
  const [first, second, third] = words;
  if (first === 'git') {
    const subcommand = gitSubcommand(words);
    return isOneOf(subcommand, ['push', 'commit', 'pull', 'merge', 'rebase'])
      ? `git ${subcommand}`
      : null;
  }
  if (
    first === 'gh' &&
    ((second === 'pr' &&
      isOneOf(third, ['merge', 'create', 'close', 'edit'])) ||
      (second === 'release' && third === 'create') ||
      (second === 'workflow' && third === 'run'))
  )
    return `gh ${second} ${third}`;
  if (first === 'npm' && second === 'publish') return 'npm publish';
  if (first === 'pulumi' && isOneOf(second, ['up', 'destroy', 'refresh']))
    return `pulumi ${second}`;
  if (
    first === 'gcloud' &&
    words.some((word) =>
      ['deploy', 'create', 'delete', 'update'].includes(word),
    )
  )
    return 'gcloud';
  if (first === 'docker' && isOneOf(second, ['push', 'build', 'compose']))
    return `docker ${second}`;
  if (first === 'kubectl' && isOneOf(second, ['apply', 'delete']))
    return `kubectl ${second}`;
  if (first === 'terraform' && isOneOf(second, ['apply', 'destroy']))
    return `terraform ${second}`;
  return null;
}

// The checks below read a call's place in the parse tree: the pipeline it heads, the
// operator after that pipeline, and the statements before and after it.

const binaryOf = (stmt: Stmt | null) =>
  stmt?.cmd?.type === 'BinaryCmd' ? stmt.cmd : null;
const pipeFrame = (frame: PathFrame | undefined) =>
  frame?.kind === 'binary' && isPipe(frame.cmd);
const andOrFrame = (frame: PathFrame | undefined) =>
  frame?.kind === 'binary' && isAndOr(frame.cmd);

// The words of the command the walk reached at a statement, or none for any other
// statement. A statement that runs a command in turn (find -exec, xargs) or an alias
// holds more than one; the first is the statement as written.
function rawWords(call: Call, stmt: Stmt | null): string[] {
  const [command] = (stmt && call.commands.get(stmt)) ?? [];
  return command ? texts(command) : [];
}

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
      cmd.stmts[0] !== undefined
    )
      at = cmd.stmts[0];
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
  while (path[at]?.kind === 'list') at -= 1;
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
  const frame = path[at];
  if (frame === undefined) return call.stmt;
  const parent = path[at - 1];
  let stmt =
    parent?.kind === 'list'
      ? (parent.list[parent.index] ?? null)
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
  if (chained && isAndOr(chained))
    return andOrSteps(body).map((step, i) =>
      i === 0 ? { stmt, op: step.op } : step,
    );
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
  const step = steps[index];
  const after = steps[index + 1];
  if (step?.op && after) return { op: step.op, next: after.stmt };
  const frame = call.path[outer];
  if (frame?.kind !== 'list') return { op: 'end' };
  if (frame.list[frame.index]?.background === true) return { op: '&' };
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
  if (where?.index !== 0) return null;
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
    if (cmd?.type === 'BinaryCmd' && isAndOr(cmd) && cmd.y) {
      at = cmd.y;
      continue;
    }
    let last: Stmt | undefined;
    if (cmd?.type === 'Subshell' || cmd?.type === 'Block')
      last = cmd.stmts.at(-1);
    else if (
      cmd?.type === 'CallExpr' &&
      cmd.args.length === 0 &&
      cmd.assigns.length === 1
    ) {
      const part = cmd.assigns[0]?.value?.parts[0];
      if (part?.type === 'CmdSubst') last = part.stmts.at(-1);
    }
    if (last === undefined) return at;
    at = last;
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
  for (const frame of call.path.slice(0, at).toReversed()) {
    if (frame.kind === 'list') out.push(...frame.list.slice(frame.index + 1));
    else if (frame.side === 'x' && frame.cmd.y) out.push(frame.cmd.y);
  }
  return out;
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

// `set -o pipefail`, `set -euo pipefail` and `setopt pipefail`.
function setsPipefail(words: readonly string[]): boolean {
  if (words[0] === 'setopt')
    return words.slice(1).some((word) => optionName(word) === 'pipefail');
  return (
    words[0] === 'set' &&
    words.some(
      (word, i) =>
        i > 1 &&
        optionName(word) === 'pipefail' &&
        /^-\w*o$/.test(words[i - 1] ?? ''),
    )
  );
}

// The shells whose -o takes pipefail.
const PIPEFAIL_SHELLS = new Set(['bash', 'zsh', 'ksh', 'mksh', 'sh', 'dash']);

// A shell started with pipefail on: `bash -o pipefail -c …`, `bash -euo pipefail -s`.
function startsWithPipefail(command: ProgramCommand): boolean {
  const words = texts(command);
  return (
    PIPEFAIL_SHELLS.has(basename(command.program.value)) &&
    words.some(
      (word, i) =>
        i > 1 &&
        optionName(word) === 'pipefail' &&
        /^-\w*o$/.test(words[i - 1] ?? ''),
    )
  );
}

// A pipe in last position stays allowed: about 334 uses a day, and the failure text
// usually reaches the agent. So does a background run that does not keep its own exit
// code: a blind judge called 29 of 30 such hits good, because whether a failure stays
// visible depends on what the output prints, which the command text cannot show. These
// checks cover what a later step then believes.
// `pipefail` holds the scripts that set pipefail before the call.
function hiddenFailure(call: Call, pipefail: Set<Script>): string | undefined {
  const words = programWords(texts(call));
  if (setsPipefail(words)) {
    pipefail.add(call.script);
    return undefined;
  }
  // The pipeline the call heads, unless pipefail keeps its status, and then unless a
  // later PIPESTATUS read keeps it too.
  const head = headedPipe(call);
  const piped = head !== null && !pipefail.has(call.script) ? head : null;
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
    privateIndexGate(call, words) ??
    (unread === null ? undefined : pipedWatch(call, words, unread))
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
  if (testOrBuild(words) === null || words.includes('--help')) return undefined;
  const pipe = call.path[head];
  const status = statusPlace(call, head);
  if (pipe?.kind !== 'binary' || following(status.call, status.at)?.op !== '&&')
    return undefined;
  const filter = rawWords(call, lastCommand(pipe.cmd.y));
  if (/^(?:grep|rg|egrep)$/.test(filter[0] ?? '')) {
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
    return /\b(?:pushed|committed|merged|deployed|released|published|done|ok|success\w*|landed)\b/i.test(
      words.slice(1).join(' '),
    );
  return (
    (first === 'agent-backlog' && second === 'items' && third === 'complete') ||
    (first === 'npm' && second === 'publish') ||
    (first === 'gh' &&
      ((second === 'pr' && isOneOf(third, ['merge', 'create'])) ||
        (second === 'release' && third === 'create'))) ||
    (first === 'pulumi' && isOneOf(second, ['up', 'destroy'])) ||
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
  if (changed === null || changed === 'git commit') return undefined;
  if (
    words.includes('--dry-run') ||
    (words.includes('-n') && changed.startsWith('git '))
  )
    return undefined;
  const status = statusPlace(call, head);
  const at = place(status.call, status.at);
  if (!at) return undefined;
  for (let i = at.index; at.steps[i]?.op === '&&'; i += 1) {
    const next = at.steps[i + 1]?.stmt ?? null;
    const step = statementWords(call, firstCommand(next));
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
    (first === 'agent-backlog' && second === 'items' && third === 'complete') ||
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
  for (const stmt of before.list.slice(0, before.index).toReversed()) {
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
  posix: null,
};

function exitAfterPipe(
  call: Call,
  words: string[],
  head: number,
): string | undefined {
  if (mutation(words) === null && !verification(words)) return undefined;
  const next = following(call, head);
  if (next?.op !== ';' || !readsStatus(firstStep(next.next))) return undefined;
  const firstStatus = FIRST_STATUS[call.script.variant];
  const advice =
    firstStatus === null
      ? 'Redirect the run to a file.'
      : `Write \`${firstStatus}\`, or redirect to a file.`;
  return `Blocked: \`$?\` here is the status of the last filter, not of the run. ${advice}`;
}

// `--exit-status` exists only for its exit code, so a pipe after `gh run watch` loses
// all it gives, unless a later `gh run view` reads the conclusion.
function pipedWatch(
  call: Call,
  words: string[],
  head: number,
): string | undefined {
  if (testOrBuild(words) !== 'gh run watch' || words.includes('--help'))
    return undefined;
  const viewed = later(call, head).some((stmt) =>
    runs(
      call,
      stmt,
      ([gh, run, view]) => gh === 'gh' && run === 'run' && view === 'view',
    ),
  );
  return viewed
    ? undefined
    : 'Blocked: `--exit-status` exists only for its exit code, and a pipe replaces it. Drop the pipe, or use `gh run view <id> --json status,conclusion`.';
}

// #7598, 2026-12-07: `gh run watch` polls every 3 s by default, and a few
// sessions' watches spent the account's shared 5,000/hour REST quota.
function fastWatch(call: Call): string | undefined {
  const words = programWords(texts(call));
  const [gh, run, watch, ...args] = words;
  if (gh !== 'gh' || run !== 'run' || watch !== 'watch') return undefined;
  const { values } = parseArgs({
    args,
    options: {
      interval: { type: 'string', short: 'i' },
      help: { type: 'boolean' },
    },
    strict: false,
    allowPositionals: true,
  });
  if (values.help === true || Number(values.interval) >= 60) return undefined;
  return "Blocked: `gh run watch` polls every 3 s unless told otherwise, and those polls spend the account's shared 5,000/hour GitHub REST quota (#7598). Add `--interval 60` or more.";
}

// #6392, 2026-11-28: a whole gate run with GIT_INDEX_FILE set gave 4 false failures:
// every git process the tests start inherits it, also git init repos in their temp
// folders. It reaches a call as one of its own prefixes, an env wrapper, or an earlier
// `export GIT_INDEX_FILE=` that no `unset` cancelled: the environment the walk gives.
function privateIndexGate(call: Call, words: string[]): string | undefined {
  if (words[0] !== 'nx' || !isOneOf(words[1], ['affected', 'run-many']))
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
  // Set, set to a value the walk does not know, or set on some paths: each reaches it.
  // `unset` is a name surely absent (`env -u GIT_INDEX_FILE`, or sudo's env_reset).
  const index =
    call.place.kind === 'local'
      ? call.place.environment.variables.get('GIT_INDEX_FILE')
      : undefined;
  return index !== undefined && index.kind !== 'unset'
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

// #9052: a relative path that a folder check reads in a folder the walk does not know
// (`cd A || cd B; cmd` leaves one of two, `cd "$x" && cmd` any). The check cannot decide
// the call there, so it throws this instead of letting the call through.
class UnknownFolder extends Error {
  readonly path: string;
  constructor(path: string) {
    super(`the folder that resolves ${path} is not known`);
    this.path = path;
  }
}

// A path of a call, from the folder the call runs in: an absolute path needs no folder.
function within(cwd: string | null, path: string): string {
  if (isAbsolute(path)) return resolve(path);
  if (cwd === null) throw new UnknownFolder(path);
  return resolve(cwd, path);
}

// The values of a call's words, from the program on: null for a word whose value the walk
// does not know, such as the output of a command, a variable the command does not assign,
// or `~user`, another user's home.
function values(call: Call): (string | null)[] {
  return [
    call.program.value,
    ...call.args.map((word) => (word.kind === 'known' ? word.value : null)),
  ];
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
  const last = operands.at(-1);
  return last !== undefined && operands.length > 1
    ? { word: last, folder: operands.length > 2 }
    : null;
}

// The walk drops the wrappers before ln (sudo, timeout…) and resolves the destination from
// the folder the call runs in. When an earlier `cd` goes where the text does not say, or
// the destination holds a value the walk does not know, the call is let through. Unlike the
// other folder checks, ln in an unknown folder is not refused (#9052): a 14-day replay
// found 11 such links, all in scratch folders, and none a guard should refuse.
function nodeModulesSymlink(
  call: Call,
  cwd: string | null,
): string | undefined {
  if (call.program.value !== 'ln' || cwd === null) return undefined;
  const destination = linkDestination(values(call).slice(1));
  if (typeof destination?.word !== 'string') return undefined;
  const resolved = resolve(cwd, destination.word);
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

// A cp or mv whose last operand is a backup name, from the folder the call runs in. A
// source the walk cannot read lets that path through. A last operand whose value the walk
// does not know is a backup name when its text ends in one (`$S/x.bak`): an expansion as
// written ends in a name character, `}` or `)`, so that end is literal text.
function backupOfTrackedFile(
  call: Call,
  cwd: string | null,
): string | undefined {
  const name = call.program.value;
  if (name !== 'cp' && name !== 'mv') return undefined;
  const operands = call.args.filter(
    (word) => word.kind !== 'known' || !word.value.startsWith('-'),
  );
  const backup = operands.at(-1);
  if (operands.length < 2 || !backup || !BACKUP_NAME.test(wordText(backup)))
    return undefined;
  for (const source of operands.slice(0, -1)) {
    if (source.kind !== 'known') continue;
    const file = within(cwd, source.value);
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
function installPath(operand: string, pwd: string | null): string | null {
  const spec = operand.replace(/^file:(?:\/\/(?=\/))?/, '');
  if (spec === operand && !/^(?:[./]|~\/)/.test(spec)) return null;
  return within(
    pwd,
    spec.startsWith('~/') ? join(homedir(), spec.slice(2)) : spec,
  );
}

// `npm link <pkg>` is refused wherever it runs. An install resolves its paths from the
// folder the call runs in, or its --prefix; an install of packages alone reads no folder.
function unreleasedPackage(call: Call, cwd: string | null): string | undefined {
  if (call.program.value !== 'npm') return undefined;
  const npm = npmCall(values(call));
  const { subcommand } = npm;
  if (subcommand === undefined || subcommand === null) return undefined;
  if (NPM_LINK.has(subcommand) && npm.operands.length > 0) return UNRELEASED;
  if (!NPM_INSTALL.has(subcommand) || npm.global || npm.prefix === null)
    return undefined;
  const paths = npm.operands.flatMap((operand) => {
    const path = operand === null ? null : installPath(operand, cwd);
    return path === null ? [] : [path];
  });
  if (paths.length === 0) return undefined;
  const root = checkoutRoot(within(cwd, npm.prefix ?? '.'));
  if (root === null) return undefined;
  return paths.some((path) => path !== root && !path.startsWith(`${root}/`))
    ? UNRELEASED
    : undefined;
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

// The index of the script file a call runs in its words: the program itself, or the
// script node runs. `perl -e 'alarm 120; exec @ARGV' <program>` is a timeout where none is
// installed: perl sets the alarm and becomes the program.
function scriptOf(words: readonly string[], from = 0): number | null {
  const [name, option, code] = words.slice(from);
  if (
    name?.split('/').at(-1) === 'perl' &&
    option === '-e' &&
    /\bexec\s+@ARGV\b/.test(code ?? '')
  )
    return scriptOf(words, from + 3);
  if (name === undefined) return null;
  if (name.split('/').at(-1) !== 'node') return from;
  const options = words.entries().drop(from + 1);
  for (const [i, word] of options) {
    if (NODE_NO_SCRIPT.has(word)) return null;
    if (NODE_VALUE_OPTIONS.has(word)) options.next();
    else if (!word.startsWith('-')) return i;
  }
  return null;
}

// A run of the check whose stdout the agent does not read whole: the walk marks a call
// filtered on the left side of a pipe, under a stdout redirect on it or on a group
// around it, and inside $( ), backticks or <( ). A relative path names the script
// through the folder the call runs in (`cd skills/housekeeping && node
// scripts/close-check.mjs`). A script word whose value the walk does not know is read
// as written, and in an unknown folder it is let through.
function closeCheckFiltered(
  call: Call,
  cwd: string | null,
): string | undefined {
  if (call.stdout !== 'redirected') return undefined;
  const words = texts(call);
  const at = scriptOf(words);
  const script = at === null ? undefined : words[at];
  if (
    at === null ||
    script === undefined ||
    !/(?:^|\/)close-check\.mjs$/.test(script)
  )
    return undefined;
  if (CLOSE_CHECK.test(script)) return CLOSE_CHECK_FILTERED;
  if (cwd === null && at > 0 && call.args[at - 1]?.kind !== 'known')
    return undefined;
  return CLOSE_CHECK.test(within(cwd, script))
    ? CLOSE_CHECK_FILTERED
    : undefined;
}

// ---- a project's tests run by bare node --test -----------------------------------
//
// #9843, Ezz 2026-12-24: a test of an Nx project runs through the project's test target,
// which builds its dependencies first and runs node --test with the project's own flags
// from the project's folder. A bare `node --test` on its files skips both. The target
// passes the words after `--` to node --test, so file paths and filters go there.

// node options that take the next word as their value (`node --help`, Node 26), so that
// word is no path of the run. `--test-isolation` lists without `=…` in the help text.
const NODE_TEST_VALUE_OPTIONS = new Set([
  ...NODE_VALUE_OPTIONS,
  '--disable-warning',
  '--experimental-test-tag-filter',
  '--experimental-test-isolation',
  '--test-concurrency',
  '--test-coverage-branches',
  '--test-coverage-exclude',
  '--test-coverage-functions',
  '--test-coverage-include',
  '--test-coverage-lines',
  '--test-global-setup',
  '--test-isolation',
  '--test-name-pattern',
  '--test-random-seed',
  '--test-reporter',
  '--test-reporter-destination',
  '--test-rerun-failures',
  '--test-shard',
  '--test-skip-pattern',
  '--test-timeout',
  '--watch-path',
]);

// The options that choose which tests run: the target takes them after `--`.
const NODE_TEST_FILTERS = new Set([
  '--test-name-pattern',
  '--test-skip-pattern',
  '--test-only',
  '--experimental-test-tag-filter',
]);

interface NodeTestRun {
  // The paths the run names, as written: files, folders or globs.
  paths: string[];
  // The filter options as the script spells them, each with its value.
  filters: string[];
}

// A `node --test` call: its paths and filters, or null for any other call. Without --test
// before it, node's first operand is a script, and the words after it are the script's. A
// word whose value the walk does not know is neither a path nor a filter.
function nodeTestRun(call: Call): NodeTestRun | null {
  if (call.program.value.split('/').at(-1) !== 'node') return null;
  const run: NodeTestRun = { paths: [], filters: [] };
  let test = false;
  let options = true;
  const args = call.args.values();
  for (const word of args) {
    if (word.kind !== 'known') continue;
    const { value } = word;
    if (!options || !value.startsWith('-')) {
      if (!test) return null;
      run.paths.push(value);
      continue;
    }
    if (value === '--') {
      options = false;
      continue;
    }
    if (value === '--test') test = true;
    if (NODE_NO_SCRIPT.has(value)) return null;
    const name = value.replace(/=.*/s, '');
    const takesNext = !value.includes('=') && NODE_TEST_VALUE_OPTIONS.has(name);
    const spelling = [spelled(call.script, word.node)];
    const next = takesNext ? args.next().value : undefined;
    if (next !== undefined) spelling.push(spelled(call.script, next.node));
    if (NODE_TEST_FILTERS.has(name)) run.filters.push(spelling.join(' '));
  }
  return test ? run : null;
}

interface NxProject {
  name: string;
  // The project's folder, from the workspace root.
  root: string;
  // The workspace root.
  workspace: string;
}

// The folder that holds nx.json at or above `folder`, or null outside an Nx workspace.
function nxWorkspace(folder: string): string | null {
  for (let dir = folder; ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'nx.json'))) return dir;
    if (dirname(dir) === dir) return null;
  }
}

// The Nx project with a test target that holds `path`. Nx's own project graph, which it
// writes to .nx/workspace-data after each computation, names each project's root and the
// targets its plugins inferred; `nx show project` computes the same graph but starts Nx,
// seconds a hook cannot spend. A workspace whose graph Nx has not written yet, or is
// writing (a half-written file), has no project to name.
function nxTestProject(path: string): NxProject | null {
  const workspace = nxWorkspace(path);
  if (workspace === null) return null;
  const file = join(workspace, '.nx/workspace-data/project-graph.json');
  let graph: unknown;
  try {
    graph = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if (
      error instanceof SyntaxError ||
      (Error.isError(error) && 'code' in error && error.code === 'ENOENT')
    )
      return null;
    throw error;
  }
  if (!isObject(graph) || !('nodes' in graph) || !isObject(graph.nodes))
    throw new Error(`the Nx project graph ${file} has no \`nodes\``);
  const nodes: [string, unknown][] = Object.entries(graph.nodes);
  const inside = relative(workspace, path);
  let found: NxProject | null = null;
  for (const [name, node] of nodes) {
    if (!isObject(node) || !('data' in node) || !isObject(node.data))
      throw new Error(
        `the node ${name} of the Nx project graph ${file} has no \`data\``,
      );
    const { data } = node;
    if (!('root' in data) || typeof data.root !== 'string')
      throw new Error(
        `the \`root\` of the node ${name} in the Nx project graph ${file} is not text`,
      );
    const { root } = data;
    if (root === '.' || (inside !== root && !inside.startsWith(`${root}/`)))
      continue;
    if (!('targets' in data)) continue;
    if (!isObject(data.targets))
      throw new Error(
        `the \`targets\` of the node ${name} in the Nx project graph ${file} is no object`,
      );
    if (
      'test' in data.targets &&
      (found === null || root.length > found.root.length)
    )
      found = { name, root, workspace };
  }
  return found;
}

// A word quoted for bash when it holds a character the shell reads.
const shellWord = (word: string) =>
  /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;

// The literal folder or file of a path: a glob is cut at its first glob character.
function literalPath(path: string): string {
  const glob = path.search(/[*?[{]/);
  return glob === -1 ? path : dirname(`${path.slice(0, glob)}x`);
}

// A relative path is read in the folder the call runs in, or, after untested cds (`cd /a; cd
// b && node --test …`), in the folder they reach when each works: the refusal names the
// target, which needs no cd. In a folder the walk cannot tell (`cd "$x"`), a relative path
// is let through, and so is a run on another machine.
function bareNodeTest(
  call: Call,
  moves: readonly ProgramCommand[],
): string | undefined {
  if (call.place.kind !== 'local') return undefined;
  const run = nodeTestRun(call);
  if (run === null) return undefined;
  const cwd = commandCwd(call) ?? assumedFolder(call, moves);
  const projects = new Map<string, { project: NxProject; files: string[] }>();
  for (const path of run.paths.length > 0 ? run.paths : ['.']) {
    if (!isAbsolute(path) && cwd === null) continue;
    const project = nxTestProject(within(cwd, literalPath(path)));
    if (project === null) continue;
    const entry = projects.get(project.name) ?? { project, files: [] };
    const file = relative(
      join(project.workspace, project.root),
      within(cwd, path),
    );
    if (file !== '') entry.files.push(file);
    projects.set(project.name, entry);
  }
  if (projects.size === 0) return undefined;
  const commands = [...projects.values()].map(({ project, files }) => {
    const args = [...files.map(shellWord), ...run.filters];
    return `\`npx nx run ${project.name}:test${args.length > 0 ? ` -- ${args.join(' ')}` : ''}\``;
  });
  const roots = [...projects.values()]
    .map(({ project }) => `${project.name} (${project.root})`)
    .join(' and ');
  return `Blocked: this node --test runs the tests of the Nx project ${roots} bare, which skips the build of its dependencies and the project's own test flags. Run ${commands.join(' and ')}: the target runs node --test in the project's folder and passes the words after -- to it, so test files go there relative to that folder, with filters such as --test-name-pattern. To prove a test against a mutant, use write-test's mutate.mjs. A test file in no Nx project, such as a probe in a scratch folder, may run bare.`;
}

// ---- the folder a call runs in ---------------------------------------------------

// The checks that read the folder a call runs in. In a folder the walk does not know, a
// check decides a call whose paths are absolute, and throws UnknownFolder for a relative
// path it needs the folder to read; nodeModulesSymlink lets such a call through instead.
const FOLDER_CHECKS = [
  closeCheckFiltered,
  nodeModulesSymlink,
  unreleasedPackage,
  backupOfTrackedFile,
];

// The pipeline that holds a call, as the script spells it: a `cd <folder> && ` before it
// keeps what the pipe does with the call's output.
function pipelineText({ script, stmt, path }: ProgramCommand): string {
  let pipeline: Stmt | BinaryCmd = stmt;
  for (const frame of path.toReversed()) {
    if (frame.kind !== 'binary' || !isPipe(frame.cmd)) break;
    pipeline = frame.cmd;
  }
  return pipeline === stmt
    ? statementText(script, stmt)
    : spelled(script, pipeline);
}

// A refusal, or the first relative path a check could not read in an unknown folder.
function folderCheck(call: Call, cwd: string): string | undefined;
function folderCheck(
  call: Call,
  cwd: string | null,
): string | UnknownFolder | undefined;
function folderCheck(
  call: Call,
  cwd: string | null,
): string | UnknownFolder | undefined {
  let unknown: UnknownFolder | undefined;
  for (const check of FOLDER_CHECKS) {
    try {
      const reason = check(call, cwd);
      if (reason !== undefined) return reason;
    } catch (error) {
      if (!(error instanceof UnknownFolder)) throw error;
      unknown ??= error;
    }
  }
  return unknown;
}

// A refusal that needs no folder (an absolute path) stands as it is. Otherwise a call whose
// folder the walk does not know is read in X after an untested `cd X` (#8849), and the
// refusal asks for `cd X || exit` (#9143); with no such cd, a check that needs the folder
// refuses it (#9052). On another machine the hook holds none of the folder's files, so such
// a call is let through.
function folderRefusal(
  call: Call,
  moves: readonly ProgramCommand[],
): string | undefined {
  const verdict = folderCheck(call, commandCwd(call));
  if (typeof verdict === 'string') return verdict;
  const cd = untestedCd(call, moves);
  if (cd !== null) {
    const reason = folderCheck(call, cd.folder);
    return reason === undefined ? undefined : `${reason} ${cd.hint}`;
  }
  if (verdict === undefined || call.place.kind !== 'local') return undefined;
  const command = pipelineText(call);
  return `Blocked: the shell guard cannot tell which folder this runs in (a cd to one of two folders, or to a value it cannot know), and it needs the folder to read ${verdict.path}: ${command}; run it in one known folder (\`cd <folder> && ${command}\`), or write ${verdict.path} as an absolute path.`;
}

// A `.` or `source` of a relative path after an untested `cd X`: the walk does not know the
// folder, so it cannot read the file, and `cd X || exit` lets it (#9143).
function sourceAfterUntestedCd(
  item: UnwalkedScript,
  moves: readonly ProgramCommand[],
): string | null {
  const { by } = item;
  const [file] = by.args;
  if (
    (by.name !== '.' && by.name !== 'source') ||
    file?.kind !== 'known' ||
    file.value.startsWith('/')
  )
    return null;
  return untestedCd(by, moves)?.hint ?? null;
}

// The checks read the parse tree, so a command the parser cannot read, or a nested
// `-c` script or a heredoc to a shell it cannot read, is refused: no check could see it.
// The refusal says where the parser stopped, or that bash text the parser cannot read is
// zsh syntax, which is how an agent that writes zsh hits it.
function unreadable(walk: ShellWalk, error: unknown, dialect: Dialect): string {
  const start = 'Blocked: the shell guard cannot read this command';
  if (!(error instanceof ShellSyntaxError))
    return `${start} (${Error.isError(error) ? `${error.name}: ${error.message}` : String(error)}); split it or quote it.`;
  if (
    dialect === 'bash' &&
    error.variant === 'bash' &&
    walk.parses(error.text, 'zsh')
  )
    return `${start}: it is zsh syntax, but bash runs it.`;
  return `${start} (line ${error.line}:${error.column}: ${error.reason}); split it or quote it.`;
}

// The command that runs a script the walk did not read, with the pipe that writes into it:
// the pipe's left side is the script a shell there reads (`curl x | bash`).
function runnerText({ script, stmt, path }: ProgramCommand): string {
  const frame = path.at(-1);
  return frame?.kind === 'binary' && frame.side === 'y' && isPipe(frame.cmd)
    ? spelled(script, frame.cmd)
    : statementText(script, stmt);
}

// A script the walk did not read may run anything, so no check could pass it. The refusal
// names the command that runs it.
function unwalked(item: UnwalkedScript | UnknownProgramCommand): string {
  if (item.kind === 'unknown-program') {
    const command = statementText(item.script, item.stmt);
    return /[$`]/.test(item.program.text)
      ? `Blocked: the shell guard cannot tell which program this runs (its name comes from a value the guard cannot know): ${command}; write the program name out.`
      : `Blocked: the shell guard cannot tell which program this runs (brace expansion, a glob or a split by an IFS the command sets could change its name): ${command}; write the program name out.`;
  }
  const by = runnerText(item.by);
  switch (item.reason) {
    case 'depth':
      return `Blocked: the shell guard cannot read a script this command runs (it is nested more than 4 shells deep): ${by}; write the command out.`;
    case 'unknown-text':
      return `Blocked: the shell guard cannot read a script this command runs (its text depends on a value the guard cannot know): ${by}; write the command out.`;
    case 'unknown-option':
      return `Blocked: the shell guard cannot tell which command this runs (a wrapper option it does not know, or a value that is not quoted or may be an option): ${by}; drop the option; quote the value (env A="$x" ls), with -- before it where the wrapper still reads options (timeout -- "$T" ls); or write the command out.`;
    case 'npm-environment':
      return `Blocked: the shell guard cannot tell which command this runs (its environment may set a config key of the package runner: npm's script-shell or node-options, pnpm's node-options): ${by}; run it in a command of its own.`;
    case 'unread-shell':
      return `Blocked: the shell guard cannot read a script this command runs (${item.by.name} is a shell whose language it does not read): ${by}; write the command out.`;
  }
}

// Monitor streams through grep by design, so the pipe checks are for Bash only, but a
// Monitor run of close-check is held to the same rule as Bash. A time-capped Monitor
// watch of a zukhruf release is allowed (#7258).
export async function shellTrap(
  walk: ShellWalk,
  { command, tool, cwd, dialect }: ShellCommand,
): Promise<string | null> {
  // Every item first: a check reads the commands around its own, also those after it.
  const items: Reached[] = [];
  let failure: { error: unknown } | null = null;
  try {
    for await (const item of walk.line(command, dialect, cwd)) items.push(item);
  } catch (error) {
    // A text the parser cannot read, a parser whose Go runtime broke on a deep tree (a
    // RangeError of a stack overflow) and a walk that overflowed alike leave the command
    // unread: the guard refuses it rather than let it through.
    failure = { error };
  }
  const commands = new Map<Stmt, ProgramCommand[]>();
  for (const item of items)
    if (item.kind === 'program')
      commands.set(item.stmt, [...(commands.get(item.stmt) ?? []), item]);
  const pipefail = new Set<Script>();
  const chosen = new Map<Script, Set<string>>();
  // The commands of each script that moved its folder, in the order the walk met them.
  const moves = new Map<Script, ProgramCommand[]>();
  // Each script the walk parsed, the agent's command first. The walk goes on past a script
  // it could not read (a login shell's startup file that evals a program's output), so the
  // checks also read the commands after it.
  const scripts: Script[] = [];
  let unread: UnwalkedScript | UnknownProgramCommand | null = null;
  // The `cd X || exit` hint of that script's refusal, when its folder is the reason.
  let unreadHint: string | null = null;
  // The walk yields a nested shell's script right after the command that starts it.
  let runner: ProgramCommand | null = null;
  // The first bare node --test of a project's tests. Every other refusal of the command
  // speaks first: once the command is fixed for it, this one still holds.
  let bare: string | undefined;
  for (const item of items) {
    if (item.kind === 'script') {
      scripts.push(item);
      if (
        runner !== null &&
        item.depth === runner.script.depth + 1 &&
        startsWithPipefail(runner)
      )
        pipefail.add(item);
    } else if (item.kind === 'program') {
      runner = item;
      const call: Call = { ...item, commands };
      const reason =
        sedInPlace(call) ??
        folderRefusal(call, moves.get(call.script) ?? []) ??
        // Before the watcher, so a pgrep that feeds kill gets the kill's refusal.
        killByPattern(call, chosen) ??
        pgrepWatcher(call) ??
        (tool === 'Bash'
          ? (zukhrufReleaseWait(call) ?? hiddenFailure(call, pipefail))
          : undefined) ??
        fastWatch(call) ??
        // Last, so a more specific refusal of the same call speaks first.
        killTimeoutAroundRunner(call);
      if (reason !== undefined) return reason;
      bare ??= bareNodeTest(call, moves.get(call.script) ?? []);
      if (FOLDER_MOVES.has(item.name))
        moves.set(item.script, [...(moves.get(item.script) ?? []), item]);
    } else if (unread === null) {
      unread = item;
      if (item.kind === 'unwalked')
        unreadHint = sourceAfterUntestedCd(
          item,
          moves.get(item.by.script) ?? [],
        );
    }
  }
  if (unread === null && failure !== null)
    return unreadable(walk, failure.error, dialect);
  // A refusal of a command or a script the walk read speaks before a script it could not
  // read: it names the fix.
  for (const script of scripts.filter(isOwnText)) {
    const reason = trap(script);
    if (reason !== null) return reason;
  }
  if (bare !== undefined) return bare;
  if (unread === null) return null;
  return unreadHint === null
    ? unwalked(unread)
    : `${unwalked(unread)} ${unreadHint}`;
}
