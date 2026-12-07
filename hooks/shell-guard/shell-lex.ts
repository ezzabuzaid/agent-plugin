// Reads shell text for the agent command hooks. Moved from block-git-mutation.ts.
import { homedir } from 'node:os';
import { isAbsolute, resolve } from 'node:path';

import {
  BinCmdOperator,
  type BinaryCmd,
  type DeclClause,
  ErrorCode,
  type File,
  LangVariant,
  type Node,
  ParseError,
  type Processor,
  RedirOperator,
  type Redirect,
  ShSyntaxError,
  type Stmt,
  type Word,
  type WordPart,
  processor as firstProcessor,
  getProcessor,
  walk,
} from 'sh-syntax/sync';

import { wasm } from './sh-wasm.ts';

function tokenizeSegment(segment: string): string[] {
  return segment.match(/(?:[^\s"'\\]+|'[^']*'|"([^"\\]|\\.)*")+/g) ?? [];
}

function trimQuotes(token: string): string {
  if (
    (token.startsWith("'") && token.endsWith("'")) ||
    (token.startsWith('"') && token.endsWith('"'))
  ) {
    return token.slice(1, -1);
  }
  return token;
}

// Tokens that may legitimately precede the actual command in a segment.
const COMMAND_PREFIXES = new Set([
  'command',
  'exec',
  'sudo',
  'env',
  'time',
  'nice',
  'nohup',
  'builtin',
  'xargs',
  'do',
  'then',
  'else',
  'elif',
  'if',
  'while',
  'until',
]);

// The shells that run a heredoc fed to them as commands, and the ones whose
// -c string is a script. To anything else (`cat > file`, `git commit -F -`,
// `node`) a heredoc is data; a node or python body is still read for process calls.
export const SHELLS = new Set([
  'bash',
  'sh',
  'zsh',
  'dash',
  'ksh',
  'fish',
  'ssh',
]);

// The options of a command prefix that take a value, from macOS `man env`,
// `man sudo`, `man nice`, `man time`, `man xargs` and zsh's `exec -a`. The value
// is a word of its own, so it is not the segment's command.
const ENV_VALUE_OPTIONS = new Set(['-C', '-P', '-S', '-u']);
const PREFIX_VALUE_OPTIONS = new Map<string, ReadonlySet<string>>([
  ['env', ENV_VALUE_OPTIONS],
  [
    'sudo',
    new Set([
      '-C',
      '-D',
      '-g',
      '-h',
      '-p',
      '-R',
      '-T',
      '-U',
      '-u',
      '--close-from',
      '--chdir',
      '--group',
      '--host',
      '--prompt',
      '--chroot',
      '--command-timeout',
      '--other-user',
      '--user',
    ]),
  ],
  ['nice', new Set(['-n'])],
  ['time', new Set(['-o'])],
  ['xargs', new Set(['-E', '-I', '-J', '-L', '-n', '-P', '-R', '-S', '-s'])],
  ['exec', new Set(['-a'])],
]);

interface OptionValue {
  option: string;
  // The value inside the word (`-C/tmp`, `--user=root`); undefined when it is the next word.
  value: string | undefined;
}

function optionValue(
  options: ReadonlySet<string>,
  word: string,
): OptionValue | null {
  if (options.has(word)) return { option: word, value: undefined };
  if (word.startsWith('--')) {
    const equals = word.indexOf('=');
    const option = word.slice(0, equals);
    return equals > 0 && options.has(option)
      ? { option, value: word.slice(equals + 1) }
      : null;
  }
  if (!word.startsWith('-')) return null;
  const letters = word.slice(1);
  const at = [...letters].findIndex((letter) => options.has(`-${letter}`));
  if (at === -1) return null;
  return {
    option: `-${letters[at]}`,
    value: at === letters.length - 1 ? undefined : letters.slice(at + 1),
  };
}

const commandName = (word: string) => word.split('/').pop() ?? word;

// `env -S '<string>'` splits its string into words that env reads as its own
// arguments, so `env -S 'git reset --hard'` runs git: the string's words take
// its place, and env's options among them are read in turn.
export function splitEnvStrings(words: string[]): string[] {
  const split = [...words];
  for (let i = 0; i < split.length; i += 1) {
    if (commandName(split[i]!) !== 'env') continue;
    let j = i + 1;
    while (j < split.length && split[j]!.startsWith('-') && split[j] !== '--') {
      const found = optionValue(ENV_VALUE_OPTIONS, split[j]!);
      if (found?.option !== '-S') {
        j += found && found.value === undefined ? 2 : 1;
        continue;
      }
      const string = found.value ?? split[j + 1] ?? '';
      split.splice(
        j,
        found.value === undefined ? 2 : 1,
        ...tokenizeSegment(string).map(trimQuotes),
      );
    }
  }
  return split;
}

// Where a segment's command word is: past assignments (FOO=bar), command
// prefixes (sudo, /usr/bin/env, xargs…) with their options and option values,
// shell keywords (do, then…) and grouping. -1 when the segment has none.
export function commandIndex(words: string[]): number {
  let options: ReadonlySet<string> = new Set();
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!;
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) continue;
    const name = commandName(word);
    if (COMMAND_PREFIXES.has(name)) {
      options = PREFIX_VALUE_OPTIONS.get(name) ?? new Set();
      continue;
    }
    if (word.startsWith('-')) {
      const found = optionValue(options, word);
      if (found && found.value === undefined) i += 1;
      continue;
    }
    if (word === '{' || word === '(' || word === '!') continue;
    return i;
  }
  return -1;
}

// Where a character of a zsh command stands: plain shell words, inside "…"
// (where `$` still expands), inside (( )) or $(( )), or inside [[ ]].
export type ZshContext = 'unquoted' | 'double' | 'arithmetic' | 'test';

export interface ZshFrame {
  kind: 'top' | 'substitution' | 'double' | 'arithmetic' | 'test';
  parens: number;
}

// Calls `visit` for each character zsh reads, with its context. Quoting nests:
// inside "…" a $( ) starts plain shell words again, with quotes of its own, as
// in "$(tr -d '"')". Single-quoted text, $'…', a character after a backslash
// and a comment are not visited.
export function zshWalk(
  text: string,
  visit: (i: number, context: ZshContext) => void,
  substitutionEdge: (i: number) => void = () => {},
): void {
  const stack: ZshFrame[] = [{ kind: 'top', parens: 0 }];
  const push = (kind: ZshFrame['kind']) => stack.push({ kind, parens: 0 });
  for (let i = 0; i < text.length; i += 1) {
    const frame = stack.at(-1)!;
    const ch = text[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (frame.kind === 'double') {
      if (ch === '"') stack.pop();
      else if (text.startsWith('$((', i)) {
        push('arithmetic');
        i += 2;
      } else if (text.startsWith('$(', i)) {
        push('substitution');
        substitutionEdge(i + 1);
        i += 1;
      } else visit(i, 'double');
      continue;
    }
    const wordStart = i === 0 || /[\s;|&(]/.test(text[i - 1]!);
    if (ch === "'" || text.startsWith("$'", i)) {
      const open = ch === "'" ? i : i + 1;
      let close = open + 1;
      while (close < text.length && text[close] !== "'")
        close += ch === '$' && text[close] === '\\' ? 2 : 1;
      i = close;
      continue;
    }
    if (ch === '"') {
      push('double');
      continue;
    }
    if (
      wordStart &&
      ch === '#' &&
      (frame.kind === 'top' || frame.kind === 'substitution')
    ) {
      const end = text.indexOf('\n', i);
      i = end === -1 ? text.length : end - 1;
      continue;
    }
    if (text.startsWith('$((', i)) {
      push('arithmetic');
      i += 2;
      continue;
    }
    if (text.startsWith('$(', i)) {
      push('substitution');
      substitutionEdge(i + 1);
      i += 1;
      continue;
    }
    if (frame.kind === 'arithmetic' || frame.kind === 'substitution') {
      if (ch === '(') frame.parens += 1;
      if (ch === ')') {
        if (frame.parens > 0) frame.parens -= 1;
        else if (frame.kind === 'substitution') {
          stack.pop();
          substitutionEdge(i);
          continue;
        } else if (text.startsWith('))', i)) {
          stack.pop();
          i += 1;
          continue;
        }
      }
    }
    if (frame.kind !== 'arithmetic' && wordStart && text.startsWith('((', i)) {
      push('arithmetic');
      i += 1;
      continue;
    }
    if (
      frame.kind !== 'arithmetic' &&
      wordStart &&
      /^\[\[\s/.test(text.slice(i, i + 3))
    ) {
      push('test');
      i += 1;
      continue;
    }
    if (frame.kind === 'test' && text.startsWith(']]', i)) {
      stack.pop();
      i += 1;
      continue;
    }
    visit(
      i,
      frame.kind === 'arithmetic' || frame.kind === 'test'
        ? frame.kind
        : 'unquoted',
    );
  }
}

// ---- wrappers: words that run the command after them ------------------------

export const unquote = (word: string) => word.replace(/^(['"])(.*)\1$/s, '$2');

// A word that runs the command after its own options, as its synopsis gives them:
// `flags` take no value, `values` take the rest of the cluster or the next word, `long`
// are whole words that take no value, `longValues` take `=value` or the next word, and
// `operands` reads what stands between the options and the command. `path` is true for a
// program, which a path such as /usr/bin/time also names.
export interface Wrapper {
  flags: string;
  values: string;
  long: string[];
  longValues: string[];
  operands: (words: string[], i: number) => number | null;
  path: boolean;
}

const noOperands = (_words: string[], i: number) => i;
const assignments = (pattern: RegExp) => (words: string[], i: number) => {
  let j = i;
  while (j < words.length && pattern.test(unquote(words[j]!))) j += 1;
  return j;
};
const DURATION = /^(?:\d+(?:\.\d+)?[smhd]?|\$\{?[A-Za-z_]\w*\}?)$/;
const duration = (words: string[], i: number) =>
  i < words.length && DURATION.test(unquote(words[i]!)) ? i + 1 : null;
const plain = (path: boolean): Wrapper => ({
  flags: '',
  values: '',
  long: [],
  longValues: [],
  operands: noOperands,
  path,
});
// zsh's precommand modifiers and its `time` keyword run a builtin such as cd in this shell.
const PRECOMMANDS: [string, Wrapper][] = [
  [
    'command',
    {
      flags: 'p',
      values: '',
      long: [],
      longValues: [],
      operands: noOperands,
      path: false,
    },
  ],
  ['builtin', plain(false)],
  ['noglob', plain(false)],
  ['nocorrect', plain(false)],
];
export const SHELL_PRECOMMANDS = new Map<string, Wrapper>([
  ...PRECOMMANDS,
  ['time', plain(false)],
]);
// GNU and BSD timeout. Options that change the folder or the search path (env -C, env -P,
// sudo -D) are left out, so the command after them is not read. xargs is left out too:
// stdin adds operands to its command, so the text does not hold the call.
const timeout: Wrapper = {
  flags: 'fpv',
  values: 'ks',
  long: ['--foreground', '--preserve-status', '--verbose'],
  longValues: ['--kill-after', '--signal'],
  operands: duration,
  path: true,
};
export const WRAPPERS = new Map<string, Wrapper>([
  ...PRECOMMANDS,
  [
    'exec',
    {
      flags: 'cl',
      values: 'a',
      long: [],
      longValues: [],
      operands: noOperands,
      path: false,
    },
  ],
  // The zsh keyword, and /usr/bin/time with its options.
  [
    'time',
    {
      flags: 'alhp',
      values: 'o',
      long: [],
      longValues: [],
      operands: noOperands,
      path: true,
    },
  ],
  ['timeout', timeout],
  ['gtimeout', timeout],
  [
    'nice',
    {
      flags: '',
      values: 'n',
      long: [],
      longValues: [],
      operands: noOperands,
      path: true,
    },
  ],
  [
    'env',
    {
      flags: 'iv',
      values: 'u',
      long: ['-', '--ignore-environment'],
      longValues: ['--unset'],
      operands: assignments(/^[^=]+=/),
      path: true,
    },
  ],
  [
    'caffeinate',
    {
      flags: 'dimsu',
      values: 'tw',
      long: [],
      longValues: [],
      operands: noOperands,
      path: true,
    },
  ],
  ['nohup', plain(true)],
  [
    'sudo',
    {
      flags: 'AbEHiknPSs',
      values: 'CghpRTUu',
      long: [],
      longValues: [],
      operands: assignments(/^[A-Za-z_]\w*=/),
      path: true,
    },
  ],
]);

// The index after the wrapper at `i` and its options, or null when `words[i]` is no
// wrapper or its words do not fit the synopsis.
export function afterWrapper(
  words: string[],
  i: number,
  wrappers: ReadonlyMap<string, Wrapper>,
): number | null {
  const name = words[i]!.split('/').at(-1)!;
  const wrapper = wrappers.get(name);
  if (wrapper === undefined || (name !== words[i] && !wrapper.path))
    return null;
  let j = i + 1;
  for (; j < words.length; j += 1) {
    const word = unquote(words[j]!);
    if (word === '--') {
      j += 1;
      break;
    }
    if (wrapper.long.includes(word)) continue;
    if (word.startsWith('--')) {
      if (!wrapper.longValues.includes(word.split('=')[0]!)) return null;
      if (!word.includes('=')) j += 1;
      continue;
    }
    if (!/^-./.test(word)) break;
    for (let k = 1; k < word.length; k += 1) {
      if (wrapper.values.includes(word[k]!)) {
        if (k === word.length - 1) j += 1;
        break;
      }
      if (!wrapper.flags.includes(word[k]!)) return null;
    }
  }
  return wrapper.operands(words, j);
}

// ---- the parse tree: mvdan/sh through sh-syntax ------------------------------

// The language a command is read in: the agent's shell (bash, or zsh when it is the
// tool's shell), or the shell a nested `bash -c`, `sh -c`, `zsh -c` or `ksh -c` starts.
export type ShellVariant = 'bash' | 'sh' | 'zsh' | 'ksh';

const LANGUAGES: Record<ShellVariant, LangVariant> = {
  bash: LangVariant.LangBash,
  sh: LangVariant.LangPOSIX,
  zsh: LangVariant.LangZsh,
  ksh: LangVariant.LangMirBSDKorn,
};

// Node offsets (`start`, `end`) count UTF-8 bytes, not string indexes, so a node's text
// is cut from `source`.
export interface ParsedCommand {
  kind: 'parsed';
  file: File;
  source: Buffer;
  variant: ShellVariant;
}

// mvdan/sh parses all or nothing: a part it cannot read leaves no tree. The error is a
// syntax error, a feature of another language, such as `${(f)x}` in bash or `${!x}` in
// zsh, or a failure of the parser itself: it recurses once per nesting level and
// overflows the stack on a deep enough tree.
export interface UnreadableCommand {
  kind: 'unreadable';
  command: string;
  variant: ShellVariant;
  // `syntax`: the text is not in the language. `failure`: the parser or the walk failed
  // on it, so it says nothing about the text.
  cause: 'syntax' | 'failure';
  // Where and why the parser stopped, such as `line 1:6: reached EOF without …`.
  message: string;
}

function unreadableCommand(
  command: string,
  variant: ShellVariant,
  error: unknown,
): UnreadableCommand {
  const unread = { kind: 'unreadable', command, variant } as const;
  // sh-syntax counts a ParseError's column from 0, mvdan/sh's messages from 1.
  if (error instanceof ParseError)
    return {
      ...unread,
      cause: 'syntax',
      message: error.pos
        ? `line ${error.pos.line}:${error.pos.column + 1}: ${error.text}`
        : error.text,
    };
  // A language error starts with its place: `1:6: parameter expansion flags are …`.
  if (error instanceof ShSyntaxError && error.code === ErrorCode.Language)
    return {
      ...unread,
      cause: 'syntax',
      message: /^\d+:\d+: /.test(error.message)
        ? `line ${error.message}`
        : error.message,
    };
  return {
    ...unread,
    cause: 'failure',
    message: Error.isError(error)
      ? `${error.name}: ${error.message}`
      : String(error),
  };
}

// One Go runtime of sh-syntax serves the parses. A throw from inside it, such as a stack
// overflow in its allocator, can stop it in the middle of its own work, and a later parse
// on it then fails as well ("memory access out of bounds", "Invalid DataView length 4")
// or ends it ("fatal error: bad sweepgen in refill"). Such a throw drops the runtime, and
// the next parse starts a new one, at its own stack depth rather than the full stack of
// the throw. A ParseError or ShSyntaxError is the runtime's answer, which leaves it whole.
const startRuntime = (): Processor => getProcessor(wasm());

class ShellParser {
  // The runtime of the next parse: the one the last parse ran on, or a new one.
  #next: () => Processor = () => firstProcessor;

  parse(text: string, variant: ShellVariant): File {
    const processor = this.#next();
    this.#next = () => processor;
    try {
      return processor(text, { variant: LANGUAGES[variant] });
    } catch (error) {
      if (!(error instanceof ParseError || error instanceof ShSyntaxError))
        this.#next = startRuntime;
      throw error;
    }
  }
}

const parser = new ShellParser();

export function parseCommand(
  text: string,
  variant: ShellVariant,
): ParsedCommand | UnreadableCommand {
  try {
    return {
      kind: 'parsed',
      file: parser.parse(text, variant),
      source: Buffer.from(text),
      variant,
    };
  } catch (error) {
    // Any throw leaves no tree, so no check could read the command: the guard refuses
    // it rather than let it through unread (a RangeError of a stack overflow, a plain
    // Error of wire.js and a Go runtime error alike).
    return unreadableCommand(text, variant, error);
  }
}

const sourceOf = (source: Buffer, node: { start: number; end: number }) =>
  source.subarray(node.start, node.end).toString();

// What a word's value depends on: the folder (null once a `cd` goes where the text does
// not say) and the variables assigned so far (null when the value is not known).
export interface Known {
  cwd: string | null;
  vars: ReadonlyMap<string, string | null>;
}

// What the walk knows at a statement, with the variables that `export` (or `declare -x`)
// gave to the commands it runs, until an `unset`.
interface Scope extends Known {
  vars: Map<string, string | null>;
  exported: Set<string>;
}

const inner = (scope: Scope): Scope => ({
  cwd: scope.cwd,
  vars: new Map(scope.vars),
  exported: new Set(scope.exported),
});

const unescape = (text: string) =>
  text.replaceAll(/\\(.)/gs, (_, ch: string) => (ch === '\n' ? '' : ch));
// Inside "…" a backslash quotes only $ ` " \ and a newline.
const unescapeDouble = (text: string) =>
  text.replaceAll(/\\([$`"\\\n])/g, (_, ch: string) => (ch === '\n' ? '' : ch));
// The escapes bash decodes in $'…'; any other backslash stays as written.
const ANSI_C: Record<string, string> = {
  a: '\x07',
  b: '\b',
  e: '\x1b',
  E: '\x1b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
  v: '\v',
  '\\': '\\',
  "'": "'",
  '"': '"',
  '?': '?',
};
const ANSI_C_ESCAPE =
  /\\(?:([0-7]{1,3})|x([\dA-Fa-f]{1,2})|u([\dA-Fa-f]{1,4})|U([\dA-Fa-f]{1,8})|c(.)|(.))/gs;
const unescapeAnsiC = (text: string) =>
  text
    .replaceAll(
      ANSI_C_ESCAPE,
      (
        escape: string,
        octal?: string,
        hex?: string,
        u4?: string,
        u8?: string,
        control?: string,
        other?: string,
      ) => {
        if (octal !== undefined)
          return String.fromCharCode(Number.parseInt(octal, 8) & 0xff);
        if (hex !== undefined)
          return String.fromCharCode(Number.parseInt(hex, 16));
        const point = u4 ?? u8;
        if (point !== undefined) {
          const code = Number.parseInt(point, 16);
          return code <= 0x10_ff_ff ? String.fromCodePoint(code) : escape;
        }
        // \cX is the control character of X: \c[ is ESC, \c? is DEL.
        if (control !== undefined)
          return control === '?'
            ? '\x7f'
            : String.fromCharCode(control.charCodeAt(0) & 0x1f);
        return ANSI_C[other ?? ''] ?? escape;
      },
    )
    // An argument is a C string: bash cuts it at a decoded NUL, `$'a\0b'` is `a`.
    .split('\0')[0]!;

function paramValue(
  source: Buffer,
  part: WordPart,
  scope: Known,
): string | null {
  const name = /^\$(?:([A-Za-z_]\w*)|\{([A-Za-z_]\w*)\})$/.exec(
    sourceOf(source, part),
  );
  const key = name?.[1] ?? name?.[2];
  if (key === undefined) return null;
  if (scope.vars.has(key)) return scope.vars.get(key) ?? null;
  if (key === 'HOME') return homedir();
  if (key === 'PWD') return scope.cwd;
  return null;
}

// The literal value of a word, or null when an expansion the walk cannot resolve sits in it.
export function wordValue(
  source: Buffer,
  word: { parts: WordPart[] },
  scope: Known,
  quoted = false,
): string | null {
  let out = '';
  for (const [i, part] of word.parts.entries()) {
    let value: string | null = null;
    if (part.type === 'Lit') {
      value = quoted ? unescapeDouble(part.value) : unescape(part.value);
      if (!quoted && i === 0 && (value === '~' || value.startsWith('~/')))
        value = homedir() + value.slice(1);
      // `~user` is another user's home, which the walk does not know.
      else if (!quoted && i === 0 && value.startsWith('~')) return null;
    } else if (part.type === 'SglQuoted')
      value = part.dollar ? unescapeAnsiC(part.value) : part.value;
    else if (part.type === 'DblQuoted')
      value = wordValue(source, part, scope, true);
    else if (part.type === 'ParamExp') value = paramValue(source, part, scope);
    if (value === null) return null;
    out += value;
  }
  return out;
}

// The text after quote removal with expansions kept as written: the script that a
// nested `-c` word runs (the outer shell fills the expansions in).
export function scriptText(source: Buffer, word: Word): string {
  return word.parts
    .map((part) => {
      if (part.type === 'Lit') return unescape(part.value);
      if (part.type === 'SglQuoted')
        return part.dollar ? unescapeAnsiC(part.value) : part.value;
      if (part.type === 'DblQuoted')
        return unescapeDouble(sourceOf(source, part).slice(1, -1));
      return sourceOf(source, part);
    })
    .join('');
}

// The script a heredoc holds, as written. The heredoc word's `end` reaches past the closing
// delimiter line, so a literal part gives its value and not a cut of the source.
function heredocBody(source: Buffer, word: Word): string {
  return word.parts
    .map((part) => (part.type === 'Lit' ? part.value : sourceOf(source, part)))
    .join('');
}

// A word of a simple command: its node and its text, the literal value when the walk
// knows it and the source as written when it does not.
export interface CallWord {
  node: Word;
  text: string;
}

// One simple command the walk reached, in execution order.
export interface Call {
  // From the program on: the wrappers before it (sudo, env, timeout…) are dropped.
  words: readonly CallWord[];
  cwd: string | null;
  vars: ReadonlyMap<string, string | null>;
  // The variables an earlier `export` of this script (or the shell that started it) gave
  // to the commands it runs, with their values (null when the walk does not know one).
  // The call's own prefix assignments and env wrapper are not applied: see
  // processEnvironment.
  environment: ReadonlyMap<string, string | null>;
  // Whether its stdout is read by something other than the agent: the left side of a
  // pipe, a stdout redirect on it or on a group around it, $( ), backticks or <( ).
  filtered: boolean;
  variant: ShellVariant;
  // 0 for the agent's command, 1 for a script a nested shell runs, and so on.
  depth: number;
  stmt: Stmt;
  // The frames from the statement list of its script down to `stmt`, outermost first. A
  // nested shell's script and a $( ), backticks or <( ) start a path of their own.
  path: readonly PathFrame[];
  // Where the $( ), backticks or <( ) around the call stands, and the one around that;
  // null outside one, or once a nested shell starts a script of its own.
  substitution: Substitution | null;
  source: Buffer;
}

// A $( ), backticks or <( ): `stmt` is the statement whose word, assignment or redirect
// holds it, `path` the frames down to that statement.
export interface Substitution {
  stmt: Stmt;
  path: readonly PathFrame[];
  outer: Substitution | null;
}

// One level of a Call's path: a statement in a list (joined by `;`, a newline or `&`;
// `list[index].background` says `&`), or a side of `|`, `|&`, `&&` or `||`.
export type PathFrame =
  | { kind: 'list'; list: readonly Stmt[]; index: number }
  | { kind: 'binary'; cmd: BinaryCmd; side: 'x' | 'y' };

// A script the walk parsed: the agent's command, or the script a nested shell runs.
export interface Script {
  stmts: readonly Stmt[];
  source: Buffer;
  variant: ShellVariant;
  // 0 for the agent's command, 1 for a script a nested shell runs, and so on.
  depth: number;
  // The folder it starts in.
  cwd: string | null;
}

export type Walk<T> =
  { kind: 'stopped'; value: T } | { kind: 'finished' } | UnreadableCommand;

interface Walker<T> {
  source: Buffer;
  variant: ShellVariant;
  depth: number;
  visit: (call: Call) => T | undefined;
  onScript: (script: Script) => void;
  stop: Exclude<Walk<T>, { kind: 'finished' }> | undefined;
  // The functions declared so far whose body changes the folder: a call of one leaves it
  // unknown.
  movers: Set<string>;
  // The script that the left side of a pipe writes as literal text, by the statement on
  // its right side: a shell there with no script of its own runs it.
  piped: Map<Stmt, string>;
  // The frames down to the statement being walked.
  path: PathFrame[];
  // The substitution being walked.
  substitution: Substitution | null;
}

// A nested shell runs a script that may start a shell again; past this depth the walk stops.
const NESTED_DEPTH = 4;
export const SHELL_LANGUAGES = new Map<string, ShellVariant>([
  ['bash', 'bash'],
  ['sh', 'sh'],
  ['dash', 'sh'],
  ['ash', 'sh'],
  ['zsh', 'zsh'],
  ['ksh', 'ksh'],
  ['mksh', 'ksh'],
]);

// Visits each simple command of `command` in execution order, carrying the folder, the
// assignments and whether stdout is filtered, into a nested `-c` script, a heredoc or
// here-string fed to a shell, and function bodies (as written: a body runs when called).
// The walk stops at the first call `visit` returns a value for. `onScript` gets each
// script as it is parsed, before its calls: the agent's command first, then each nested
// script in the order the walk reaches it, one with no call too. A $( ) is part of the
// script around it.
export function walkCommands<T>(
  command: string,
  variant: ShellVariant,
  cwd: string | null,
  visit: (call: Call) => T | undefined,
  onScript: (script: Script) => void = () => {},
): Walk<T> {
  try {
    return walkScript(
      command,
      variant,
      { cwd, vars: new Map(), exported: new Set() },
      visit,
      onScript,
      0,
      false,
    );
  } catch (error) {
    // The walk recurses once per nesting level, so a tree deep enough can overflow the
    // stack after it parsed: the command is then as unread as one that did not parse.
    if (!(error instanceof RangeError)) throw error;
    return unreadableCommand(command, variant, error);
  }
}

function walkScript<T>(
  command: string,
  variant: ShellVariant,
  scope: Scope,
  visit: (call: Call) => T | undefined,
  onScript: (script: Script) => void,
  depth: number,
  filtered: boolean,
): Walk<T> {
  const parsed = parseCommand(command, variant);
  if (parsed.kind === 'unreadable') return parsed;
  onScript({
    stmts: parsed.file.stmts,
    source: parsed.source,
    variant,
    depth,
    cwd: scope.cwd,
  });
  const walker: Walker<T> = {
    source: parsed.source,
    variant,
    depth,
    visit,
    onScript,
    stop: undefined,
    movers: new Set(),
    piped: new Map(),
    path: [],
    substitution: null,
  };
  statements(walker, parsed.file.stmts, scope, filtered);
  return walker.stop ?? { kind: 'finished' };
}

const STDOUT_TO_FILE = new Set<number>([
  RedirOperator.RdrOut,
  RedirOperator.AppOut,
  RedirOperator.RdrClob,
  RedirOperator.AppClob,
]);
const ALL_TO_FILE = new Set<number>([
  RedirOperator.RdrAll,
  RedirOperator.RdrAllClob,
  RedirOperator.AppAll,
  RedirOperator.AppAllClob,
]);

function stdoutToFile(source: Buffer, redirect: Redirect): boolean {
  if (ALL_TO_FILE.has(redirect.op)) return true;
  const fd = redirect.n?.value ?? '';
  if (fd !== '' && fd !== '1') return false;
  if (STDOUT_TO_FILE.has(redirect.op)) return true;
  // `>&name` sends stdout and stderr to a file; `>&2` and `>&-` do not.
  return (
    redirect.op === RedirOperator.DplOut &&
    redirect.word !== null &&
    !/^(?:\d+|-)$/.test(sourceOf(source, redirect.word))
  );
}

function statements<T>(
  walker: Walker<T>,
  list: readonly Stmt[],
  scope: Scope,
  filtered: boolean,
): void {
  for (const [index, stmt] of list.entries())
    framed(walker, { kind: 'list', list, index }, () =>
      statement(walker, stmt, scope, filtered),
    );
}

function framed<T>(
  walker: Walker<T>,
  frame: PathFrame,
  walk: () => void,
): void {
  walker.path.push(frame);
  walk();
  walker.path.pop();
}

function statement<T>(
  walker: Walker<T>,
  stmt: Stmt | null,
  scope: Scope,
  filtered: boolean,
): void {
  if (walker.stop || stmt === null) return;
  const stdoutFiltered =
    filtered || stmt.redirs.some((r) => stdoutToFile(walker.source, r));
  // Substitutions in a redirect target and in an unquoted heredoc run too.
  for (const redirect of stmt.redirs)
    substitutions(walker, stmt, redirect, scope);
  if (stmt.cmd) command(walker, stmt, scope, stdoutFiltered);
}

// The $( ), backticks and <( ) inside `node` (a word, an assignment, a test or
// arithmetic expression of `stmt`) run in a subshell whose stdout the outer command reads.
function substitutions<T>(
  walker: Walker<T>,
  stmt: Stmt,
  node: unknown,
  scope: Scope,
): void {
  walk(node, (child: Node) => {
    if (walker.stop) return false;
    if (child.type !== 'CmdSubst' && child.type !== 'ProcSubst') return;
    // The substitution's script starts a path of its own.
    const { path, substitution } = walker;
    walker.substitution = { stmt, path: [...path], outer: substitution };
    walker.path = [];
    statements(walker, child.stmts, inner(scope), true);
    walker.path = path;
    walker.substitution = substitution;
    return false;
  });
}

function command<T>(
  walker: Walker<T>,
  stmt: Stmt,
  scope: Scope,
  filtered: boolean,
): void {
  const cmd = stmt.cmd;
  if (cmd === null) return;
  switch (cmd.type) {
    case 'CallExpr': {
      substitutions(walker, stmt, cmd.assigns, scope);
      substitutions(walker, stmt, cmd.args, scope);
      if (walker.stop) return;
      if (cmd.args.length === 0) {
        for (const assign of cmd.assigns) assignVariable(walker, assign, scope);
        return;
      }
      call(walker, stmt, cmd.args, scope, filtered);
      return;
    }
    case 'BinaryCmd': {
      if (cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll) {
        // Each side of a pipe runs in a subshell; the left side's stdout feeds the right.
        const script = literalOutput(walker, cmd.x, scope);
        if (script !== null && cmd.y) walker.piped.set(cmd.y, script);
        framed(walker, { kind: 'binary', cmd, side: 'x' }, () =>
          statement(walker, cmd.x, inner(scope), true),
        );
        framed(walker, { kind: 'binary', cmd, side: 'y' }, () =>
          statement(walker, cmd.y, inner(scope), filtered),
        );
      } else if (cmd.op === BinCmdOperator.AndStmt) {
        // `a && b && c`: each part runs only after the part before it succeeded, so an
        // export in one counts for the parts after it. After the list, only the first
        // part surely ran.
        let first: Set<string> | undefined;
        andList(walker, cmd, scope, filtered, () => {
          first ??= new Set(scope.exported);
        });
        for (const name of scope.exported)
          if (first && !first.has(name)) scope.exported.delete(name);
      } else {
        framed(walker, { kind: 'binary', cmd, side: 'x' }, () =>
          statement(walker, cmd.x, scope, filtered),
        );
        mayRun(scope, () =>
          framed(walker, { kind: 'binary', cmd, side: 'y' }, () =>
            statement(walker, cmd.y, scope, filtered),
          ),
        );
      }
      return;
    }
    case 'Subshell':
      statements(walker, cmd.stmts, inner(scope), filtered);
      return;
    case 'Block':
      statements(walker, cmd.stmts, scope, filtered);
      return;
    case 'IfClause': {
      statements(walker, cmd.cond, scope, filtered);
      mayRun(scope, () => statements(walker, cmd.then, scope, filtered));
      // An `else` or `elif` is an IfClause of its own.
      let next = cmd.else;
      while (next) {
        const clause = next;
        mayRun(scope, () => {
          statements(walker, clause.cond, scope, filtered);
          statements(walker, clause.then, scope, filtered);
        });
        next = next.else;
      }
      return;
    }
    case 'WhileClause':
      statements(walker, cmd.cond, scope, filtered);
      mayRun(scope, () => statements(walker, cmd.do, scope, filtered));
      return;
    case 'ForClause':
      substitutions(walker, stmt, cmd.loop, scope);
      mayRun(scope, () => statements(walker, cmd.do, scope, filtered));
      return;
    case 'RepeatClause':
      substitutions(walker, stmt, cmd.count, scope);
      mayRun(scope, () => statements(walker, cmd.do, scope, filtered));
      return;
    case 'CaseClause':
      substitutions(walker, stmt, cmd.word, scope);
      for (const item of cmd.items) {
        substitutions(walker, stmt, item.patterns, scope);
        mayRun(scope, () => statements(walker, item.stmts, scope, filtered));
      }
      return;
    case 'TryClause':
      if (cmd.try) statements(walker, cmd.try.stmts, scope, filtered);
      if (cmd.always) statements(walker, cmd.always.stmts, scope, filtered);
      return;
    case 'TimeClause':
    case 'CoprocClause':
      statement(walker, cmd.stmt, scope, filtered);
      return;
    case 'FuncDecl':
      if (changesFolder(walker, cmd.body))
        for (const name of [cmd.name, ...cmd.names])
          if (name) walker.movers.add(name.value);
      // The body runs when the function is called: it is read as written, where it stands.
      statement(walker, cmd.body, inner(scope), filtered);
      return;
    case 'DeclClause':
      substitutions(walker, stmt, cmd.args, scope);
      for (const assign of cmd.args)
        if (!assign.naked) assignVariable(walker, assign, scope);
      exportVariables(walker, cmd, scope);
      return;
    case 'TestClause':
    case 'ArithmCmd':
    case 'LetClause':
    case 'TestDecl':
      substitutions(walker, stmt, cmd, scope);
      return;
  }
}

// The parts of an `&&` list, which mvdan/sh nests on the left: `afterFirst` runs once
// the first part is walked.
function andList<T>(
  walker: Walker<T>,
  cmd: BinaryCmd,
  scope: Scope,
  filtered: boolean,
  afterFirst: () => void,
): void {
  const left = cmd.x;
  framed(walker, { kind: 'binary', cmd, side: 'x' }, () => {
    if (
      left !== null &&
      left.cmd?.type === 'BinaryCmd' &&
      left.cmd.op === BinCmdOperator.AndStmt &&
      left.redirs.length === 0 &&
      !left.negated
    )
      andList(walker, left.cmd, scope, filtered, afterFirst);
    else {
      statement(walker, left, scope, filtered);
      afterFirst();
    }
  });
  framed(walker, { kind: 'binary', cmd, side: 'y' }, () =>
    statement(walker, cmd.y, scope, filtered),
  );
}

// A branch that may not run (an if, elif or else body, a case item, a loop body, the right
// side of ||, a part of && after the first): an export in it counts for the calls inside
// it, not after it.
function mayRun(scope: Scope, walk: () => void): void {
  const before = new Set(scope.exported);
  walk();
  for (const name of scope.exported)
    if (!before.has(name)) scope.exported.delete(name);
}

function assignVariable<T>(
  walker: Walker<T>,
  assign: {
    name: { value: string } | null;
    value: Word | null;
    array: unknown;
  },
  scope: Scope,
): void {
  if (assign.name === null) return;
  scope.vars.set(
    assign.name.value,
    assign.array === null
      ? assign.value
        ? wordValue(walker.source, assign.value, scope)
        : ''
      : null,
  );
}

// `export NAME[=value]` and `declare -x` (or `typeset -x`) give NAME to the commands
// this shell runs.
function exportVariables<T>(
  walker: Walker<T>,
  cmd: DeclClause,
  scope: Scope,
): void {
  const flags = cmd.args.flatMap(({ name, value }) =>
    name === null && value
      ? [wordValue(walker.source, value, scope) ?? '']
      : [],
  );
  const variant = cmd.variant?.value;
  const declares = variant === 'declare' || variant === 'typeset';
  const exports =
    variant === 'export' ||
    (declares && flags.some((flag) => /^[-+]\w*x/.test(flag)));
  if (!exports) return;
  // `export -n`, and `declare +x` or `typeset +x`, take the export back.
  const unexport =
    (variant === 'export' && flags.some((flag) => /^-\w*n/.test(flag))) ||
    (declares && flags.some((flag) => /^\+\w*x/.test(flag)));
  for (const { name } of cmd.args)
    if (name)
      if (unexport) scope.exported.delete(name.value);
      else scope.exported.add(name.value);
}

// The exported variables whose value this script assigned (or a shell passed in). One it
// exports with no value here comes from the agent's environment, which the walk does not
// read.
function exportedEnvironment(scope: Scope): Map<string, string | null> {
  return new Map([...scope.vars].filter(([name]) => scope.exported.has(name)));
}

// A word before a program: its text, and its value when the walk knows it.
export interface PrefixWord {
  text: string;
  value: string | null;
}

const ENV_VALUE_FLAGS = 'CPS';

// The environment a program starts with: `base`, then the words in front of it, its own
// assignments (`NAME=value cmd`) and each env wrapper: -i, --ignore-environment or `-`
// empty it, -u NAME and --unset[=]NAME drop NAME, and its NAME=value operands set NAME.
export function processEnvironment(
  base: ReadonlyMap<string, string | null>,
  words: readonly PrefixWord[],
): Map<string, string | null> {
  const environment = new Map(base);
  const assign = ({ text, value }: PrefixWord) => {
    const name = /^([A-Za-z_]\w*)=/.exec(text)?.[1];
    if (name === undefined) return false;
    environment.set(name, value === null ? null : value.slice(name.length + 1));
    return true;
  };
  for (let i = 0; i < words.length; i += 1) {
    if (assign(words[i]!)) continue;
    if (words[i]!.text.split('/').at(-1) !== 'env') continue;
    for (i += 1; i < words.length; i += 1) {
      const text = words[i]!.text;
      if (text === '--') break;
      if (text === '-' || text === '--ignore-environment') environment.clear();
      else if (text === '--unset')
        environment.delete(words[(i += 1)]?.text ?? '');
      else if (text.startsWith('--unset='))
        environment.delete(text.slice('--unset='.length));
      else if (/^-[^-]/.test(text)) {
        for (let k = 1; k < text.length; k += 1) {
          const flag = text[k]!;
          if (flag === 'i') environment.clear();
          else if (flag === 'u' || ENV_VALUE_FLAGS.includes(flag)) {
            const value =
              k === text.length - 1
                ? (words[(i += 1)]?.text ?? '')
                : text.slice(k + 1);
            if (flag === 'u') environment.delete(value);
            break;
          }
        }
      } else if (!assign(words[i]!)) {
        i -= 1;
        break;
      }
    }
  }
  return environment;
}

// The words from the program on, past wrappers such as sudo, env and timeout, or past only
// the precommands that keep a builtin in this shell (command, builtin, noglob, time).
function program(
  source: Buffer,
  args: readonly Word[],
  scope: Known,
  wrappers: ReadonlyMap<string, Wrapper> = WRAPPERS,
): CallWord[] {
  const words = args.map((node) => ({
    node,
    text: wordValue(source, node, scope) ?? sourceOf(source, node),
  }));
  const texts = words.map((word) => word.text);
  let at = 0;
  for (;;) {
    const next = at < texts.length ? afterWrapper(texts, at, wrappers) : null;
    if (next === null) return words.slice(at);
    at = next;
  }
}

function call<T>(
  walker: Walker<T>,
  stmt: Stmt,
  args: Word[],
  scope: Scope,
  filtered: boolean,
): void {
  const words = program(walker.source, args, scope);
  const value = walker.visit({
    words,
    cwd: scope.cwd,
    vars: scope.vars,
    environment: exportedEnvironment(scope),
    filtered,
    variant: walker.variant,
    depth: walker.depth,
    stmt,
    path: [...walker.path],
    substitution: walker.substitution,
    source: walker.source,
  });
  if (value !== undefined) {
    walker.stop = { kind: 'stopped', value };
    return;
  }
  // A program such as nohup or timeout runs a builtin in a child process: this shell
  // stays in its folder.
  const builtin = program(walker.source, args, scope, SHELL_PRECOMMANDS);
  const name = builtin[0]?.text ?? '';
  if (name === 'cd') changeFolder(walker, builtin, scope);
  // `unset NAME` ends what an export gave the commands after it; -f names a function.
  else if (name === 'unset' && !builtin.some(({ text }) => /^-\w*f/.test(text)))
    for (const { text } of builtin.slice(1)) scope.exported.delete(text);
  // pushd and popd go where the stack says, and a function that changes the folder
  // leaves the caller in it.
  else if (FOLDER_STACK.has(name) || walker.movers.has(name)) scope.cwd = null;
  nestedShell(walker, stmt, words, scope, filtered);
}

const FOLDER_STACK = new Set(['pushd', 'popd']);

// Whether a function body runs a cd, pushd or popd, or calls a function that does.
function changesFolder<T>(walker: Walker<T>, body: Stmt | null): boolean {
  let changes = false;
  walk(body, (child: Node) => {
    if (changes) return false;
    if (child.type !== 'CallExpr') return;
    const name =
      program(walker.source, child.args, { cwd: null, vars: new Map() })[0]
        ?.text ?? '';
    changes =
      name === 'cd' || FOLDER_STACK.has(name) || walker.movers.has(name);
    return;
  });
  return changes;
}

function changeFolder<T>(
  walker: Walker<T>,
  words: readonly CallWord[],
  scope: Scope,
): void {
  const target = words
    .slice(1)
    .find((word) => word.text !== '--' && !/^-[qsLP]+$/.test(word.text));
  const folder = target
    ? wordValue(walker.source, target.node, scope)
    : homedir();
  if (folder === null || folder === '-') scope.cwd = null;
  else if (isAbsolute(folder)) scope.cwd = resolve(folder);
  else scope.cwd = scope.cwd === null ? null : resolve(scope.cwd, folder);
}

// The text a statement writes to stdout when the command says it in full: the heredoc
// or here-string of a bare `cat`, the words of an `echo`, or a `printf` of literal text.
// Null for anything else.
function literalOutput<T>(
  walker: Walker<T>,
  stmt: Stmt | null,
  scope: Scope,
): string | null {
  if (stmt?.cmd?.type !== 'CallExpr') return null;
  const [name, ...operands] = program(walker.source, stmt.cmd.args, scope);
  if (name?.text === 'cat')
    return operands.length === 0 ? stdinScript(walker.source, stmt) : null;
  const values = operands.map((word) =>
    wordValue(walker.source, word.node, scope),
  );
  if (!values.every((value) => value !== null)) return null;
  if (name?.text === 'echo')
    // An option such as -e or -n changes what echo writes.
    return values.some((value) => value.startsWith('-'))
      ? null
      : `${values.join(' ')}\n`;
  if (name?.text !== 'printf') return null;
  const [format, ...rest] = values;
  // printf repeats its format for each argument.
  if (format === '%s') return rest.join('');
  if (format === String.raw`%s\n`)
    return rest.map((value) => `${value}\n`).join('');
  // A format with no conversion and no argument is printed with its escapes decoded.
  return format !== undefined && rest.length === 0 && !format.includes('%')
    ? unescapeAnsiC(format)
    : null;
}

// The script a heredoc or here-string on `stmt` feeds to its stdin, or null.
export function stdinScript(source: Buffer, stmt: Stmt): string | null {
  for (const redirect of stmt.redirs) {
    if (
      (redirect.op === RedirOperator.Hdoc ||
        redirect.op === RedirOperator.DashHdoc) &&
      redirect.hdoc
    )
      return heredocBody(source, redirect.hdoc);
    if (redirect.op === RedirOperator.WordHdoc && redirect.word)
      return scriptText(source, redirect.word);
  }
  return null;
}

// The assignments and wrapper words in front of `program` in a simple command.
function prefixWords(
  source: Buffer,
  stmt: Stmt,
  program: Word | undefined,
  scope: Known,
): PrefixWord[] {
  const cmd = stmt.cmd;
  if (cmd?.type !== 'CallExpr') return [];
  const at =
    program === undefined ? cmd.args.length : cmd.args.indexOf(program);
  return [
    ...cmd.assigns.map((assign) => {
      const text = sourceOf(source, assign);
      if (assign.name === null || assign.array !== null)
        return { text, value: null };
      const value = assign.value ? wordValue(source, assign.value, scope) : '';
      return {
        text,
        value: value === null ? null : `${assign.name.value}=${value}`,
      };
    }),
    ...cmd.args.slice(0, at).map((word) => ({
      text: wordValue(source, word, scope) ?? scriptText(source, word),
      value: wordValue(source, word, scope),
    })),
  ];
}

// Long options of bash and zsh that take the next word as their value.
const SHELL_VALUE_OPTIONS = new Set(['--rcfile', '--init-file', '--emulate']);
// A long option with no value: bash's --norc, --login, --posix, zsh's --no-rcs and
// any zsh option by name, `--option-name` or `+-option-name`.
const LONG_OPTION = /^(?:--|\+-)[A-Za-z][\w-]*$/;

// `bash -c '<script>'`, and a heredoc, here-string or piped text fed to a shell, run a
// script of their own: it is parsed in that shell's language and walked from the same
// folder.
function nestedShell<T>(
  walker: Walker<T>,
  stmt: Stmt,
  words: readonly CallWord[],
  scope: Scope,
  filtered: boolean,
): void {
  const variant = SHELL_LANGUAGES.get(words[0]?.text.split('/').at(-1) ?? '');
  if (walker.depth >= NESTED_DEPTH || variant === undefined) return;
  // The nested shell gets the exported variables, as the assignments and the env wrapper
  // in front of it leave them.
  const environment = processEnvironment(
    exportedEnvironment(scope),
    prefixWords(walker.source, stmt, words[0]?.node, scope),
  );
  const nested = (script: string) => {
    const result = walkScript(
      script,
      variant,
      {
        cwd: scope.cwd,
        vars: environment,
        exported: new Set(environment.keys()),
      },
      walker.visit,
      walker.onScript,
      walker.depth + 1,
      filtered,
    );
    if (result.kind !== 'finished') walker.stop = result;
  };
  let runsString = false;
  let readsStdin = false;
  let pipefail = false;
  let operand: CallWord | undefined;
  for (let i = 1; i < words.length; i += 1) {
    const text = words[i]!.text;
    // `--` and `-` end the options.
    if (text === '--' || text === '-') {
      operand = words[i + 1];
      break;
    }
    if (SHELL_VALUE_OPTIONS.has(text)) {
      i += 1;
      continue;
    }
    if (LONG_OPTION.test(text)) continue;
    if (/^[-+][A-Za-z]+$/.test(text)) {
      if (text.startsWith('-') && text.includes('c')) runsString = true;
      if (text.startsWith('-') && text.includes('s')) readsStdin = true;
      // -o and -O take an option name, one word each.
      const names = words
        .slice(i + 1, i + 1 + (text.match(/[oO]/g)?.length ?? 0))
        .map((word) => word.text);
      if (text.startsWith('-') && names.includes('pipefail')) pipefail = true;
      i += names.length;
      continue;
    }
    operand = words[i];
    break;
  }
  if (runsString) {
    if (operand === undefined) return;
    // The option sets pipefail before the string runs, as a first `set` line does.
    const script = scriptText(walker.source, operand.node);
    nested(pipefail ? `set -o pipefail\n${script}` : script);
    return;
  }
  // Without -c or -s the first operand is a script file: stdin is its data. With -s the
  // operands are positional parameters and stdin is the script.
  if (operand !== undefined && !readsStdin) return;
  // A heredoc or here-string on the shell replaces the pipe as its stdin.
  const script =
    stdinScript(walker.source, stmt) ?? walker.piped.get(stmt) ?? null;
  if (script !== null) nested(script);
}
