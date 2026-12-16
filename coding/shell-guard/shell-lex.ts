// Reads shell text for the agent command hooks. Moved from block-git-mutation.ts.
import { homedir } from 'node:os';
import { isAbsolute, resolve } from 'node:path';

import {
  type ArithmExpr,
  type ArrayExpr,
  BinAritOperator,
  BinCmdOperator,
  type BinaryCmd,
  type DeclClause,
  ErrorCode,
  type File,
  type ForClause,
  LangVariant,
  type Node,
  ParseError,
  type Processor,
  RedirOperator,
  type Redirect,
  ShSyntaxError,
  type Stmt,
  UnAritOperator,
  type Word,
  type WordPart,
  processor as firstProcessor,
  getProcessor,
  walk,
} from 'sh-syntax/sync';

import { wasm } from './sh-wasm.ts';

// ---- wrappers: words that run the command after them ------------------------

const unquote = (word: string) => word.replace(/^(['"])(.*)\1$/s, '$2');

// A word of a simple command: its text (the literal value when the walk knows it, else the
// source as written) and its value (null when the walk does not know it).
interface WordText {
  text: string;
  value: string | null;
}

// A word that runs the command after its own options, as its synopsis gives them:
// `flags` take no value, `values` take the rest of the cluster or the next word, `optional`
// take the rest of the cluster only (xargs -i[R]), `long` are whole words that take no
// value (or an optional `=value`), `longValues` take `=value` or the next word, `obsolete`
// matches the whole words of an old syntax that take no value (nice's -N, --N and -+N),
// and `operands` reads what stands between the options and the command. `path` is true for a
// program, which a path such as /usr/bin/time also names. `folder` names the options whose
// value is the folder the command starts in (env -C, sudo -D), and `split` env's -S,
// whose string env splits into words that it reads in its place. `none` names the options
// after which it runs no command (command -v, sudo -l, --help). `call` names a runner's
// options whose value is a script for sh (npx -c), and `shell` its flags that make the
// command's words a script for sh (pnpm exec -c).
interface Wrapper {
  flags: string;
  values: string;
  optional: string;
  long: string[];
  longValues: string[];
  obsolete: RegExp;
  operands: (words: readonly WordText[], i: number) => number | null;
  path: boolean;
  folder: string[];
  split: string[];
  none: string[];
  call: string[];
  shell: string[];
}

const noOperands = (_words: readonly WordText[], i: number) => i;
const assignments =
  (pattern: RegExp) => (words: readonly WordText[], i: number) => {
    let j = i;
    while (j < words.length && pattern.test(unquote(words[j]!.text))) j += 1;
    return j;
  };
const DURATION = /^(?:\d+(?:\.\d+)?[smhd]?|\$\{?[A-Za-z_]\w*\}?)$/;
const duration = (words: readonly WordText[], i: number) =>
  i < words.length && DURATION.test(unquote(words[i]!.text)) ? i + 1 : null;
const plain = (path: boolean): Wrapper => ({
  flags: '',
  values: '',
  optional: '',
  long: [],
  longValues: [],
  obsolete: /(?!)/,
  operands: noOperands,
  path,
  folder: [],
  split: [],
  none: [],
  call: [],
  shell: [],
});
// zsh's precommand modifiers run a builtin such as cd in this shell.
const PRECOMMANDS: [string, Wrapper][] = [
  ['command', { ...plain(false), flags: 'p', none: ['-v', '-V'] }],
  ['builtin', plain(false)],
  ['noglob', plain(false)],
  ['nocorrect', plain(false)],
];
const SHELL_PRECOMMANDS = new Map<string, Wrapper>([
  ...PRECOMMANDS,
  ['time', plain(false)],
]);
const HELP = ['--help', '--version'];
// The `time` keyword, and /usr/bin/time (GNU and BSD) with its options. mvdan/sh leaves the
// options of the keyword in the words of the command it times: `time -o f git …`.
const TIME: Wrapper = {
  ...plain(true),
  flags: 'ahlpqv',
  values: 'fo',
  long: ['--append', '--portability', '--quiet', '--verbose'],
  longValues: ['--format', '--output'],
  none: ['-V', ...HELP],
};
// GNU and BSD timeout.
const timeout: Wrapper = {
  ...plain(true),
  flags: 'fpv',
  values: 'ks',
  long: ['--foreground', '--preserve-status', '--verbose'],
  longValues: ['--kill-after', '--signal'],
  operands: duration,
  none: HELP,
};
// xargs runs its command with more operands from stdin, so it is no wrapper: see runs.
const WRAPPERS = new Map<string, Wrapper>([
  ...PRECOMMANDS,
  ['exec', { ...plain(false), flags: 'cl', values: 'a' }],
  ['time', TIME],
  ['timeout', timeout],
  ['gtimeout', timeout],
  // GNU and BSD nice: -n N, --adjustment=N and the old -N; GNU's nice.c also reads --N
  // and -+N, a sign and then digits.
  [
    'nice',
    {
      ...plain(true),
      values: 'n',
      obsolete: /^-[-+]?\d+$/,
      longValues: ['--adjustment'],
      none: HELP,
    },
  ],
  [
    'env',
    {
      ...plain(true),
      flags: 'iv0',
      values: 'uCPS',
      // GNU env's signal options take a value only after `=`.
      long: [
        '-',
        '--ignore-environment',
        '--null',
        '--debug',
        '--block-signal',
        '--default-signal',
        '--ignore-signal',
        '--list-signal-handling',
      ],
      longValues: ['--unset', '--chdir', '--split-string'],
      operands: assignments(/^[^=]+=/),
      folder: ['-C', '--chdir'],
      split: ['-S', '--split-string'],
      none: HELP,
    },
  ],
  ['caffeinate', { ...plain(true), flags: 'dimsu', values: 'tw' }],
  ['nohup', plain(true)],
  [
    'sudo',
    {
      ...plain(true),
      flags: 'AbBEHiknNPSs',
      values: 'CDghpRrTtUu',
      long: [
        '--askpass',
        '--background',
        '--bell',
        '--login',
        '--no-update',
        '--non-interactive',
        '--preserve-env',
        '--preserve-groups',
        '--reset-timestamp',
        '--set-home',
        '--shell',
        '--stdin',
      ],
      longValues: [
        '--chdir',
        '--chroot',
        '--close-from',
        '--command-timeout',
        '--group',
        '--host',
        '--other-user',
        '--prompt',
        '--role',
        '--type',
        '--user',
      ],
      operands: assignments(/^[A-Za-z_]\w*=/),
      folder: ['-D', '--chdir'],
      // sudoedit's files, a list or a check of what may run, and a timestamp's removal.
      none: [
        '-e',
        '-K',
        '-l',
        '-V',
        '-v',
        '--edit',
        '--list',
        '--remove-timestamp',
        '--validate',
        ...HELP,
      ],
    },
  ],
]);

// How a runner hands its command to sh: not at all, as the value of its call option
// (npx -c, null when the walk does not know it), or as its words joined (pnpm exec -c).
type ShellMode =
  { kind: 'off' } | { kind: 'call'; script: string | null } | { kind: 'words' };

// What a wrapper and its options leave: the index of the next word, with the folders its
// options name (null for one the walk does not know) and the shell mode they set, or env's
// -S string with the words before it (`options`, as written) and the index after it.
// `unknown` is an option the wrapper's table does not hold.
type Unwrapped =
  | {
      kind: 'next';
      at: number;
      folders: (string | null)[];
      shellMode: ShellMode;
    }
  | { kind: 'split'; options: string[]; string: string | null; at: number }
  | { kind: 'unknown' };

// The words after a wrapper's options from `from` on, or null when it runs no command: an
// option such as --help says so, or the words do not fit its synopsis. `source` gives a
// word as written.
function unwrap(
  wrapper: Wrapper,
  words: readonly WordText[],
  from: number,
  source: (i: number) => string,
): Unwrapped | null {
  const folders: (string | null)[] = [];
  let shellMode: ShellMode = { kind: 'off' };
  let j = from;
  for (; j < words.length; j += 1) {
    const word = unquote(words[j]!.text);
    if (word === '--') {
      j += 1;
      break;
    }
    const start = j;
    // The value of the option at `start`: the rest of its word after `cut` characters, or
    // the next word.
    const valueOf = (cut: number) =>
      cut < word.length
        ? (words[start]!.value?.slice(cut) ?? null)
        : (words[(j += 1)]?.value ?? null);
    let option: string;
    let value: string | null;
    let before = '';
    if (
      wrapper.long.includes(word.split('=')[0]!) ||
      wrapper.obsolete.test(word)
    ) {
      if (wrapper.shell.includes(word)) shellMode = { kind: 'words' };
      continue;
    }
    if (word.startsWith('--')) {
      option = word.split('=')[0]!;
      if (wrapper.none.includes(option)) return null;
      if (!wrapper.longValues.includes(option)) return { kind: 'unknown' };
      value = valueOf(word.includes('=') ? option.length + 1 : word.length);
    } else {
      if (!/^-./.test(word)) break;
      const k = word
        .split('')
        .findIndex((letter, i) => i > 0 && !wrapper.flags.includes(letter));
      if (
        word
          .slice(1, k === -1 ? word.length : k + 1)
          .split('')
          .some((letter) => wrapper.none.includes(`-${letter}`))
      )
        return null;
      if (
        word
          .slice(1, k === -1 ? word.length : k)
          .split('')
          .some((letter) => wrapper.shell.includes(`-${letter}`))
      )
        shellMode = { kind: 'words' };
      if (k === -1 || wrapper.optional.includes(word[k]!)) continue;
      if (!wrapper.values.includes(word[k]!)) return { kind: 'unknown' };
      option = `-${word[k]}`;
      before = word.slice(1, k);
      value = valueOf(k + 1);
    }
    if (wrapper.split.includes(option))
      return {
        kind: 'split',
        options: [
          ...Array.from({ length: start - from }, (_, i) => source(from + i)),
          ...(before ? [`-${before}`] : []),
        ],
        string: value,
        at: j + 1,
      };
    if (wrapper.folder.includes(option)) folders.push(value);
    if (wrapper.call.includes(option))
      shellMode = { kind: 'call', script: value };
  }
  const at = wrapper.operands(words, j);
  return at === null ? null : { kind: 'next', at, folders, shellMode };
}

// The words after the wrapper at `i` and its options, or null when `words[i]` is no wrapper
// or its words do not fit the synopsis.
function afterWrapper(
  words: readonly WordText[],
  i: number,
  wrappers: ReadonlyMap<string, Wrapper>,
  source: (i: number) => string,
): Unwrapped | null {
  const text = words[i]!.text;
  const name = text.split('/').at(-1)!;
  const wrapper = wrappers.get(name);
  if (wrapper === undefined || (name !== text && !wrapper.path)) return null;
  return unwrap(wrapper, words, i + 1, source);
}

// The programs that run a command given in their words, which the walk visits as a call of
// its own (see runs). xargs adds operands from stdin after the command's words.
// GNU's -e, -i and -l, and --eof, --replace and --max-lines, take their value only in the
// same word.
const XARGS: Wrapper = {
  ...plain(true),
  flags: '0oprtx',
  values: 'EIJLnPRSsad',
  optional: 'eil',
  long: [
    '--null',
    '--no-run-if-empty',
    '--verbose',
    '--interactive',
    '--exit',
    '--open-tty',
    '--show-limits',
    '--eof',
    '--replace',
    '--max-lines',
  ],
  longValues: [
    '--arg-file',
    '--delimiter',
    '--max-args',
    '--max-procs',
    '--max-chars',
    '--process-slot-var',
  ],
  none: HELP,
};
// ssh's options from OpenSSH's synopsis, then the host: the words after it are the command
// the remote shell runs.
const SSH: Wrapper = {
  ...plain(true),
  flags: '46AaCfGgKkMNnqsTtVvXxYy',
  values: 'BbcDEeFIiJLlmOoPpQRSWw',
  operands: (words, i) => (i < words.length ? i + 1 : null),
};
// watch's options (procps-ng and the BSD port), then the command it runs through sh -c.
const WATCH: Wrapper = {
  ...plain(true),
  flags: 'bcdeghprtwxC',
  values: 'nq',
  long: [
    '--beep',
    '--color',
    '--no-color',
    '--differences',
    '--errexit',
    '--chgexit',
    '--no-title',
    '--exec',
    '--precise',
    '--no-wrap',
    '--no-rerun',
  ],
  longValues: ['--interval', '--equexit'],
  none: HELP,
};
// The runners whose shell mode hands sh a script, with the options before their exec
// subcommand: npx -c '<cmd>' (npm exec --call), pnpm exec -c and pnpx -c, whose command's
// words are joined into the script. The tables are @zukhruf/shell's wrappers.ts (3147701a).
// npm's config options, which npm and npx take before the command (npm-config(7)).
const NPM_CONFIG = {
  flags: 'sqd',
  long: [
    '--silent',
    '--quiet',
    '--prefer-offline',
    '--prefer-online',
    '--offline',
  ],
  longValues: ['--loglevel', '--registry', '--cache', '--userconfig'],
};
const NPM_OPTIONS = {
  flags: `y${NPM_CONFIG.flags}`,
  long: [
    '--yes',
    '--no',
    '--workspaces',
    '--include-workspace-root',
    ...NPM_CONFIG.long,
  ],
};
// npm-exec(1): npm exec [--package=<pkg>]… -- <cmd> [args…], npm exec -c '<cmd> [args…]',
// and its short form npx.
const NPM_EXEC: Wrapper = {
  ...plain(true),
  ...NPM_OPTIONS,
  values: 'pwc',
  longValues: ['--package', '--workspace', '--call', ...NPM_CONFIG.longValues],
  call: ['-c', '--call'],
};
// pnpm's options before `exec` (pnpm.io/cli/exec, /filtering, /pnpm-cli), then exec's own.
const PNPM_EXEC: Wrapper = {
  ...plain(true),
  flags: 'rc',
  values: 'F',
  long: [
    '--recursive',
    '--parallel',
    '--no-reporter-hide-prefix',
    '--report-summary',
    '--shell-mode',
  ],
  longValues: ['--resume-from', '--filter'],
  shell: ['-c', '--shell-mode'],
};
const RUNNERS = new Map<
  string,
  readonly [Wrapper] | readonly [Wrapper, string, Wrapper]
>([
  ['npx', [NPM_EXEC]],
  [
    'npm',
    [
      {
        ...plain(true),
        ...NPM_OPTIONS,
        values: 'w',
        longValues: ['--workspace', ...NPM_CONFIG.longValues],
      },
      'exec',
      NPM_EXEC,
    ],
  ],
  // pnpx is pnpm dlx (pnpm.io/cli/dlx).
  [
    'pnpx',
    [
      {
        ...plain(true),
        flags: 'cs',
        long: ['--shell-mode', '--silent'],
        longValues: ['--package', '--allow-build'],
        shell: ['-c', '--shell-mode'],
      },
    ],
  ],
  [
    'pnpm',
    [
      {
        ...plain(true),
        flags: 'rw',
        values: 'CF',
        long: ['--recursive', '--workspace-root'],
        longValues: ['--dir', '--filter'],
        folder: ['-C', '--dir'],
      },
      'exec',
      PNPM_EXEC,
    ],
  ],
]);
// A word that may put a runner in shell mode: -c alone or in a cluster, --call or
// --shell-mode. Without one the runner runs no script of sh, and its options are not read.
const SHELL_MODE_WORD = /^-[A-Za-z]*c|^--(?:call|shell-mode)(?:=|$)/;

// The find actions that run a command up to `;` or `+`; -execdir and -okdir run it in the
// folder of each file.
const FIND_RUNS = new Map([
  ['-exec', 'here'],
  ['-ok', 'here'],
  ['-execdir', 'file'],
  ['-okdir', 'file'],
]);
// The options of `docker run` and `docker exec` (`docker run --help`, `docker exec
// --help`), then the image or container: the words after it are the command.
const DOCKER_RUN: Wrapper = {
  ...plain(true),
  flags: 'dPiqt',
  values: 'acehlmpuvw',
  long: [
    '--detach',
    '--disable-content-trust',
    '--init',
    '--interactive',
    '--no-healthcheck',
    '--oom-kill-disable',
    '--privileged',
    '--publish-all',
    '--quiet',
    '--read-only',
    '--rm',
    '--sig-proxy',
    '--tty',
    '--use-api-socket',
  ],
  longValues: [
    '--add-host',
    '--annotation',
    '--attach',
    '--blkio-weight',
    '--blkio-weight-device',
    '--cap-add',
    '--cap-drop',
    '--cgroup-parent',
    '--cgroupns',
    '--cidfile',
    '--cpu-count',
    '--cpu-percent',
    '--cpu-period',
    '--cpu-quota',
    '--cpu-rt-period',
    '--cpu-rt-runtime',
    '--cpu-shares',
    '--cpus',
    '--cpuset-cpus',
    '--cpuset-mems',
    '--detach-keys',
    '--device',
    '--device-cgroup-rule',
    '--device-read-bps',
    '--device-read-iops',
    '--device-write-bps',
    '--device-write-iops',
    '--dns',
    '--dns-option',
    '--dns-search',
    '--domainname',
    '--entrypoint',
    '--env',
    '--env-file',
    '--expose',
    '--gpus',
    '--group-add',
    '--health-cmd',
    '--health-interval',
    '--health-retries',
    '--health-start-interval',
    '--health-start-period',
    '--health-timeout',
    '--hostname',
    '--io-maxbandwidth',
    '--io-maxiops',
    '--ip',
    '--ip6',
    '--ipc',
    '--isolation',
    '--kernel-memory',
    '--label',
    '--label-file',
    '--link',
    '--link-local-ip',
    '--log-driver',
    '--log-opt',
    '--mac-address',
    '--memory',
    '--memory-reservation',
    '--memory-swap',
    '--memory-swappiness',
    '--mount',
    '--name',
    '--net',
    '--net-alias',
    '--network',
    '--network-alias',
    '--oom-score-adj',
    '--pid',
    '--pids-limit',
    '--platform',
    '--publish',
    '--pull',
    '--restart',
    '--runtime',
    '--security-opt',
    '--shm-size',
    '--stop-signal',
    '--stop-timeout',
    '--storage-opt',
    '--sysctl',
    '--tmpfs',
    '--ulimit',
    '--user',
    '--userns',
    '--uts',
    '--volume',
    '--volume-driver',
    '--volumes-from',
    '--workdir',
  ],
  operands: (words, i) => (i < words.length ? i + 1 : null),
  none: ['--help'],
};
const DOCKER_GLOBAL_FLAGS = new Set(['-D', '--debug', '--tls', '--tlsverify']);

// Where the command of `docker [container] run|exec … <image|container> <command>` starts,
// or null when the words are no such call or run no command.
function dockerCommand(
  words: readonly WordText[],
  source: (i: number) => string,
): Unwrapped | null {
  let i = 1;
  while (i < words.length && words[i]!.text.startsWith('-'))
    i +=
      words[i]!.text.includes('=') || DOCKER_GLOBAL_FLAGS.has(words[i]!.text)
        ? 1
        : 2;
  if (words[i]?.text === 'container') i += 1;
  if (words[i]?.text !== 'run' && words[i]?.text !== 'exec') return null;
  return unwrap(DOCKER_RUN, words, i + 1, source);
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
// gave to the commands it runs, until an `unset`, the aliases and the arrays whose every
// element it knows, and the functions declared so far whose body changes the folder: a
// call of one leaves it unknown. bash reads a whole line before it runs it, so an alias
// the line defines (`lineAliases`) applies from the next line, or the next eval, on.
interface Scope extends Known {
  vars: Map<string, string | null>;
  exported: Set<string>;
  aliases: Map<string, string>;
  lineAliases: Map<string, string>;
  arrays: Map<string, readonly string[]>;
  movers: Set<string>;
}

// A shell's scope at its start, with the variables it gets from the shell that runs it.
const startScope = (
  cwd: string | null,
  environment: ReadonlyMap<string, string | null>,
): Scope => ({
  cwd,
  vars: new Map(environment),
  exported: new Set(environment.keys()),
  aliases: new Map(),
  lineAliases: new Map(),
  arrays: new Map(),
  movers: new Set(),
});

const inner = (scope: Scope): Scope => ({
  cwd: scope.cwd,
  vars: new Map(scope.vars),
  exported: new Set(scope.exported),
  aliases: new Map(scope.aliases),
  lineAliases: new Map(scope.lineAliases),
  arrays: new Map(scope.arrays),
  movers: new Set(scope.movers),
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

// An integer constant of bash arithmetic: decimal, octal after a 0, or hex after 0x.
function integer(text: string): bigint | null {
  const trimmed = text.trim();
  if (/^(?:0[xX][\dA-Fa-f]+|[1-9]\d*)$/.test(trimmed)) return BigInt(trimmed);
  if (/^0[0-7]*$/.test(trimmed)) return BigInt(`0o${trimmed.slice(1) || '0'}`);
  return null;
}

// bash's binary operators of 64-bit integers that assign nothing; division by zero is an
// error, a negative power too.
const ARITHMETIC = new Map<number, (x: bigint, y: bigint) => bigint | null>([
  [BinAritOperator.Add, (x, y) => x + y],
  [BinAritOperator.Sub, (x, y) => x - y],
  [BinAritOperator.Mul, (x, y) => x * y],
  [BinAritOperator.Quo, (x, y) => (y === 0n ? null : x / y)],
  [BinAritOperator.Rem, (x, y) => (y === 0n ? null : x % y)],
  [BinAritOperator.Pow, power],
]);

function power(base: bigint, exponent: bigint): bigint | null {
  if (exponent < 0n) return null;
  let result = 1n;
  let square = base;
  for (let rest = exponent; rest > 0n; rest >>= 1n) {
    if (rest & 1n) result = BigInt.asIntN(64, result * square);
    square = BigInt.asIntN(64, square * square);
  }
  return result;
}

// The value of an arithmetic expression whose operands are constants or variables the walk
// knows, or null. A variable holds a constant here; one that holds an expression is null.
function arithmValue(
  source: Buffer,
  expr: ArithmExpr | null,
  scope: Known,
): bigint | null {
  if (expr === null) return null;
  switch (expr.type) {
    case 'Word': {
      const [part, ...others] = expr.parts;
      const name =
        part?.type === 'Lit' && others.length === 0
          ? /^[A-Za-z_]\w*$/.exec(part.value)?.[0]
          : undefined;
      const text =
        name === undefined
          ? wordValue(source, expr, scope)
          : (scope.vars.get(name) ?? null);
      return text === null ? null : integer(text);
    }
    case 'ParenArithm':
      return arithmValue(source, expr.x, scope);
    case 'UnaryArithm': {
      const x = arithmValue(source, expr.x, scope);
      if (x === null) return null;
      if (expr.op === UnAritOperator.Plus) return x;
      if (expr.op === UnAritOperator.Minus) return BigInt.asIntN(64, -x);
      return null;
    }
    case 'BinaryArithm': {
      const operate = ARITHMETIC.get(expr.op);
      const x = arithmValue(source, expr.x, scope);
      const y = arithmValue(source, expr.y, scope);
      if (operate === undefined || x === null || y === null) return null;
      const value = operate(x, y);
      return value === null ? null : BigInt.asIntN(64, value);
    }
    default:
      return null;
  }
}

// The text of `$((…))`, or null when the walk does not know its value.
function arithmExpansion(
  source: Buffer,
  part: WordPart,
  scope: Known,
): string | null {
  if (part.type !== 'ArithmExp' || part.unsigned) return null;
  const value = arithmValue(source, part.x, scope);
  return value === null ? null : String(value);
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
    else if (part.type === 'ArithmExp')
      value = arithmExpansion(source, part, scope);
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

// The script that eval, ssh, watch or a runner in shell mode joins from its words: this
// shell fills each word in first, so a word whose value the walk does not know leaves the
// script unknown, as written.
function joinedScript(
  source: Buffer,
  words: readonly CallWord[],
  scope: Known,
): string | UnwalkedScript {
  const values = words.map(({ node }) => wordValue(source, node, scope));
  return values.every((value) => value !== null)
    ? values.join(' ')
    : unknownText(words.map(({ node }) => sourceOf(source, node)).join(' '));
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

// Where a command runs: on this machine, or on another one whose files, folders and
// programs are not this machine's (the host of ssh, a docker container).
export type Machine = 'local' | 'other';

// One simple command the walk reached, in execution order. A command that another one runs
// is a call of its own on the same statement: the command after find's -exec (`{}` is a
// word of its own) and xargs' command (stdin gives it more operands).
export interface Call {
  // From the program on: the wrappers before it (sudo, env, timeout…) are dropped.
  words: readonly CallWord[];
  // The folder it runs in, null when the walk does not know it.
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
  // 0 for the agent's command, 1 for a script a nested shell runs, and so on. A script that
  // eval, an alias or env -S makes runs in the shell that reads it, at its depth.
  depth: number;
  machine: Machine;
  // Whether `watch` runs it again and again: it stands in the script a watch runs.
  repeated: boolean;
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

// A script the walk parsed: the agent's command, the script a nested shell runs, or the
// text that eval, an alias, an array or env -S makes into a command.
export interface Script {
  stmts: readonly Stmt[];
  source: Buffer;
  variant: ShellVariant;
  // 0 for the agent's command, 1 for a script a nested shell runs, and so on.
  depth: number;
  // The folder it starts in.
  cwd: string | null;
}

// A script the walk stops at instead of reading it, so a guard can refuse what it did not
// check: `unknown-text`, an eval, a shell's -c string, heredoc or here-string whose text
// depends on a value the walk does not know; `depth`, a script nested past NESTED_DEPTH;
// `unknown-option`, a wrapper with an option its table does not hold, so the walk cannot
// tell where the command it runs starts; `unknown-program`, a program word that brace
// expansion, a glob or a split by an IFS the command sets could change. `script` is that
// text as the command spells it, or as far as the walk knows it.
export interface UnwalkedScript {
  kind: 'unwalked';
  reason: 'depth' | 'unknown-text' | 'unknown-option' | 'unknown-program';
  script: string;
}

const unknownText = (script: string): UnwalkedScript => ({
  kind: 'unwalked',
  reason: 'unknown-text',
  script,
});
const unknownOption = (script: string): UnwalkedScript => ({
  kind: 'unwalked',
  reason: 'unknown-option',
  script,
});
const unknownProgram = (script: string): UnwalkedScript => ({
  kind: 'unwalked',
  reason: 'unknown-program',
  script,
});

export type Walk<T> =
  | { kind: 'stopped'; value: T }
  | { kind: 'finished' }
  | UnreadableCommand
  | UnwalkedScript;

interface Walker<T> {
  source: Buffer;
  variant: ShellVariant;
  depth: number;
  visit: (call: Call) => T | undefined;
  onScript: (script: Script) => void;
  stop: Exclude<Walk<T>, { kind: 'finished' }> | undefined;
  machine: Machine;
  repeated: boolean;
  // How many scripts that eval, an alias or env -S makes stand around this one.
  rereads: number;
  // How many loop bodies the walk of the agent's command walked per item: see forLoop.
  loops: { walks: number };
  // The statements a `time` keyword holds, whose words begin with time's options.
  timed: Set<Stmt>;
  // The script that the left side of a pipe writes (unwalked unless it is literal text),
  // by the statement on its right side: a shell there with no script of its own runs it.
  piped: Map<Stmt, string | UnwalkedScript>;
  // The frames down to the statement being walked.
  path: PathFrame[];
  // The substitution being walked.
  substitution: Substitution | null;
}

// A nested shell runs a script that may start a shell again; past this depth the walk stops
// with an UnwalkedScript, as it does past as many scripts that eval, an alias or env -S
// makes, one in another: a guard cannot pass what it did not read.
const NESTED_DEPTH = 4;
// fish is read as bash: a fish script that mvdan/sh cannot parse is refused as unreadable.
const SHELL_LANGUAGES = new Map<string, ShellVariant>([
  ['bash', 'bash'],
  ['sh', 'sh'],
  ['dash', 'sh'],
  ['ash', 'sh'],
  ['zsh', 'zsh'],
  ['ksh', 'ksh'],
  ['mksh', 'ksh'],
  ['fish', 'bash'],
]);

// Visits each simple command of `command` in execution order, carrying the folder, the
// assignments and whether stdout is filtered, into a nested `-c` script, a heredoc or
// here-string fed to a shell, function bodies (as written: a body runs when called), the
// commands that find -exec, xargs, ssh and docker run|exec start (see runs), and the text
// that eval, an alias, an array or env -S makes into a command.
// The walk stops at the first call `visit` returns a value for, or at the first script it
// cannot read (see UnwalkedScript). `onScript` gets each script as it is parsed, before
// its calls: the agent's command first, then each nested script in the order the walk
// reaches it, one with no call too. A $( ) is part of the script around it.
export function walkCommands<T>(
  command: string,
  variant: ShellVariant,
  cwd: string | null,
  visit: (call: Call) => T | undefined,
  onScript: (script: Script) => void = () => {},
): Walk<T> {
  try {
    return walkScript(command, variant, startScope(cwd, new Map()), {
      visit,
      onScript,
      depth: 0,
      filtered: false,
      machine: 'local',
      repeated: false,
      rereads: 0,
      loops: { walks: 0 },
    });
  } catch (error) {
    // The walk recurses once per nesting level, so a tree deep enough can overflow the
    // stack after it parsed: the command is then as unread as one that did not parse.
    if (!(error instanceof RangeError)) throw error;
    return unreadableCommand(command, variant, error);
  }
}

// How a script is walked: what visits it, how deep it stands, whether its stdout is
// filtered and on which machine it runs.
interface Start<T> {
  visit: (call: Call) => T | undefined;
  onScript: (script: Script) => void;
  depth: number;
  filtered: boolean;
  machine: Machine;
  repeated: boolean;
  rereads: number;
  loops: { walks: number };
}

function walkScript<T>(
  command: string,
  variant: ShellVariant,
  scope: Scope,
  {
    visit,
    onScript,
    depth,
    filtered,
    machine,
    repeated,
    rereads,
    loops,
  }: Start<T>,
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
    machine,
    repeated,
    rereads,
    loops,
    timed: new Set(),
    piped: new Map(),
    path: [],
    substitution: null,
  };
  const stmts = parsed.file.stmts;
  for (const [index, stmt] of stmts.entries()) {
    const previous = stmts[index - 1];
    if (
      previous !== undefined &&
      parsed.source.subarray(previous.end, stmt.start).includes('\n')
    )
      adoptAliases(scope);
    framed(walker, { kind: 'list', list: stmts, index }, () =>
      statement(walker, stmt, scope, filtered),
    );
  }
  return walker.stop ?? { kind: 'finished' };
}

// A new line, or an eval's text, is read after the line before it ran: its aliases apply.
function adoptAliases(scope: Scope): void {
  for (const [name, value] of scope.lineAliases) scope.aliases.set(name, value);
  scope.lineAliases.clear();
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
        // Each side of a pipe runs in a subshell; the left side's stdout feeds the right,
        // as a script the walk does not know unless the left side writes literal text.
        if (cmd.x && cmd.y)
          walker.piped.set(
            cmd.y,
            literalOutput(walker, cmd.x, scope) ??
              unknownText(sourceOf(walker.source, cmd.x)),
          );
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
      forLoop(walker, cmd, scope, filtered);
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
      if (cmd.stmt) walker.timed.add(cmd.stmt);
      statement(walker, cmd.stmt, scope, filtered);
      return;
    case 'CoprocClause':
      statement(walker, cmd.stmt, scope, filtered);
      return;
    case 'FuncDecl':
      if (changesFolder(walker, cmd.body, scope))
        for (const name of [cmd.name, ...cmd.names])
          if (name) scope.movers.add(name.value);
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

// The loop bodies the walk of one agent command may walk once per item, all its loops
// together: past it a loop's body is walked once with its variable unknown.
const LOOP_WALKS = 64;

// A word of a for loop's list that bash does not split, glob or brace-expand.
const literalItem = (word: Word) =>
  word.parts.every(
    (part) =>
      part.type === 'SglQuoted' ||
      part.type === 'DblQuoted' ||
      (part.type === 'Lit' && !/[*?[{]/.test(part.value)),
  );

// `for name in word…` gives the variable each word in turn: when every word is literal
// text the walk knows, the body is walked once per word with the variable set. Otherwise
// (an expansion, a glob, the positional parameters of `for name; do`, a C-style loop, a
// `select` the user answers) the body is walked once with the variable unknown. After the
// loop the variable is unknown: a `break` can end it at any word.
function forLoop<T>(
  walker: Walker<T>,
  cmd: ForClause,
  scope: Scope,
  filtered: boolean,
): void {
  const loop = cmd.loop;
  const names =
    loop?.type === 'WordIter'
      ? [loop.name, ...loop.names].flatMap((name) => (name ? [name.value] : []))
      : [];
  const setAll = (value: string | null) => {
    for (const name of names) {
      scope.vars.set(name, value);
      scope.arrays.delete(name);
    }
  };
  const values =
    loop?.type === 'WordIter' &&
    !cmd.select &&
    names.length === 1 &&
    loop.items.length > 0 &&
    loop.items.every(literalItem)
      ? loop.items.map((item) => wordValue(walker.source, item, scope))
      : [null];
  const unrolled =
    values.every((value) => value !== null) &&
    walker.loops.walks + values.length <= LOOP_WALKS;
  if (unrolled) walker.loops.walks += values.length;
  for (const value of unrolled ? values : [null]) {
    if (walker.stop) break;
    setAll(value);
    mayRun(scope, () => statements(walker, cmd.do, scope, filtered));
  }
  setAll(null);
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
    array: ArrayExpr | null;
  },
  scope: Scope,
): void {
  if (assign.name === null) return;
  const name = assign.name.value;
  scope.arrays.delete(name);
  if (assign.array === null) {
    scope.vars.set(
      name,
      assign.value ? wordValue(walker.source, assign.value, scope) : '',
    );
    return;
  }
  scope.vars.set(name, null);
  // `a=(git reset --hard)`: an array with an index (`[2]=x`) or an element the walk does
  // not know is not kept.
  const elements = assign.array.elems.map((element) =>
    element.index === null && element.value
      ? wordValue(walker.source, element.value, scope)
      : null,
  );
  if (elements.every((element) => element !== null))
    scope.arrays.set(name, elements);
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
// the precommands that keep a builtin in this shell (command, builtin, noglob, time), with
// the folder that env -C or sudo -D gives it. `timed` says a `time` keyword holds the
// statement, whose words begin with time's options. env -S gives the script that env reads
// once its string is split. A wrapper option the table does not hold, or an env -S string
// the walk does not know, leaves the command (as written) unwalked.
type Program =
  | { kind: 'words'; words: CallWord[]; cwd: string | null }
  | { kind: 'split'; script: string }
  | UnwalkedScript;

function program(
  source: Buffer,
  args: readonly Word[],
  scope: Known,
  wrappers: ReadonlyMap<string, Wrapper> = WRAPPERS,
  timed = false,
): Program {
  const words = args.map((node) => {
    const value = wordValue(source, node, scope);
    return { node, value, text: value ?? sourceOf(source, node) };
  });
  const written = (i: number) => sourceOf(source, args[i]!);
  let cwd = scope.cwd;
  let next = timed ? unwrap(TIME, words, 0, written) : null;
  let at = 0;
  for (;;) {
    if (next?.kind === 'unknown')
      return unknownOption(args.map((_, i) => written(i)).join(' '));
    if (next?.kind === 'split') {
      const { options, string, at: after } = next;
      if (string === null)
        return {
          kind: 'unwalked',
          reason: 'unknown-text',
          script: args.map((_, i) => written(i)).join(' '),
        };
      return {
        kind: 'split',
        script: [
          'env',
          ...options,
          string,
          ...args.slice(after).map((_, i) => written(after + i)),
        ].join(' '),
      };
    }
    if (next) {
      cwd = moved(cwd, next.folders);
      at = next.at;
    }
    next =
      at < words.length ? afterWrapper(words, at, wrappers, written) : null;
    if (next === null) break;
  }
  return {
    kind: 'words',
    words: words.slice(at).map(({ node, text }) => ({ node, text })),
    cwd,
  };
}

// The folder a command starts in once its wrapper's options (env -C, sudo -D, pnpm -C)
// went to `folders` in turn; null when the walk does not know one.
function moved(
  cwd: string | null,
  folders: readonly (string | null)[],
): string | null {
  let at = cwd;
  for (const folder of folders) {
    if (folder === null) at = null;
    else if (isAbsolute(folder)) at = resolve(folder);
    else if (at !== null) at = resolve(at, folder);
  }
  return at;
}

const programWords = (found: Program): CallWord[] =>
  found.kind === 'words' ? found.words : [];

// What a call runs on top of the command itself: a shell's script, the command of find
// -exec or xargs, a remote shell's script, or a docker container's shell.
interface Place {
  cwd: string | null;
  environment: ReadonlyMap<string, string | null>;
  machine: Machine;
  // Whether the shell runs its script again and again (`watch`).
  repeated: boolean;
}

function call<T>(
  walker: Walker<T>,
  stmt: Stmt,
  args: readonly Word[],
  scope: Scope,
  filtered: boolean,
): void {
  const array = arrayCommand(walker.source, args, scope);
  if (array !== null) {
    reread(walker, array, scope, filtered);
    return;
  }
  const alias = aliasCommand(walker.source, args, scope);
  if (alias === null) {
    programCall(walker, stmt, args, scope, filtered);
    return;
  }
  if (alias.kind === 'unwalked') {
    walker.stop = alias;
    return;
  }
  // Whether the session's shell expands aliases the guard cannot know (bash -c and a script
  // do not, unless `shopt -s expand_aliases` ran), so the call is walked as written and
  // with the alias in its place; a folder the two leave apart is unknown. bash does not
  // expand an alias again inside its own text.
  const before = scope.cwd;
  programCall(walker, stmt, args, scope, filtered);
  if (walker.stop) return;
  const written = scope.cwd;
  scope.cwd = before;
  for (const name of alias.expanded.keys()) scope.aliases.delete(name);
  reread(walker, alias.command, scope, filtered);
  for (const [name, value] of alias.expanded) scope.aliases.set(name, value);
  if (scope.cwd !== written) scope.cwd = null;
}

// A call of the program its words name, past the wrappers in front of it.
function programCall<T>(
  walker: Walker<T>,
  stmt: Stmt,
  args: readonly Word[],
  scope: Scope,
  filtered: boolean,
): void {
  const timed = walker.timed.has(stmt);
  const found = program(walker.source, args, scope, WRAPPERS, timed);
  if (found.kind === 'unwalked') {
    walker.stop = found;
    return;
  }
  if (found.kind === 'split') {
    reread(walker, found.script, inner(scope), filtered);
    return;
  }
  const cmd = stmt.cmd;
  const expanded = expandedProgram(
    walker,
    [
      ...(timed ? ['time'] : []),
      ...(cmd?.type === 'CallExpr' ? cmd.assigns : []).map((assign) =>
        sourceOf(walker.source, assign),
      ),
      ...args
        .slice(0, args.length - found.words.length)
        .map((word) => sourceOf(walker.source, word)),
    ],
    found.words,
    scope,
  );
  if (typeof expanded === 'string') {
    reread(walker, expanded, scope, filtered);
    return;
  }
  if (expanded !== null) {
    walker.stop = expanded;
    return;
  }
  if (!visited(walker, stmt, found.words, found.cwd, scope, filtered)) return;
  // A program such as nohup or timeout runs a builtin in a child process: this shell
  // stays in its folder.
  const builtin = programWords(
    program(walker.source, args, scope, SHELL_PRECOMMANDS, timed),
  );
  const name = builtin[0]?.text ?? '';
  if (name === 'cd') changeFolder(walker, builtin, scope);
  // `unset NAME` ends what an export gave the commands after it; -f names a function.
  else if (name === 'unset' && !builtin.some(({ text }) => /^-\w*f/.test(text)))
    for (const { text } of builtin.slice(1)) scope.exported.delete(text);
  // pushd and popd go where the stack says, and a function that changes the folder
  // leaves the caller in it.
  else if (FOLDER_STACK.has(name) || scope.movers.has(name)) scope.cwd = null;
  else if (name === 'alias') defineAliases(walker, builtin, scope);
  else if (name === 'trap') {
    trapAction(walker, builtin, scope, filtered);
    return;
  } else if (name === 'eval') {
    // eval joins its arguments and runs them as a script of this shell.
    const script = joinedScript(
      walker.source,
      builtin.slice(builtin[1]?.text === '--' ? 2 : 1),
      scope,
    );
    if (typeof script === 'string') {
      adoptAliases(scope);
      reread(walker, script, scope, filtered);
    } else walker.stop = script;
    return;
  }
  runs(walker, stmt, found.words, found.cwd, scope, filtered, true);
}

// `trap action signal…` runs the action as a script of this shell when the signal comes,
// so it is read as eval's text, in a scope of its own: when it runs is not known. -l and
// -p print, and an action of '' or `-`, or a lone operand, sets no script; POSIX reads a
// first operand of digits as a signal whose trap is reset.
function trapAction<T>(
  walker: Walker<T>,
  words: readonly CallWord[],
  scope: Scope,
  filtered: boolean,
): void {
  const operands = words.slice(words[1]?.text === '--' ? 2 : 1);
  const [action] = operands;
  if (action === undefined || operands.length < 2) return;
  if (/^-[lpP]$/.test(action.text)) return;
  const script = joinedScript(walker.source, [action], scope);
  if (typeof script !== 'string') walker.stop = script;
  else if (script !== '' && script !== '-' && !/^\d+$/.test(script))
    reread(walker, script, inner(scope), filtered);
}

// Visits a call; false when the visitor stopped the walk.
function visited<T>(
  walker: Walker<T>,
  stmt: Stmt,
  words: CallWord[],
  cwd: string | null,
  scope: Scope,
  filtered: boolean,
): boolean {
  const value = walker.visit({
    words,
    cwd,
    vars: scope.vars,
    environment: exportedEnvironment(scope),
    filtered,
    variant: walker.variant,
    depth: walker.depth,
    machine: walker.machine,
    repeated: walker.repeated,
    stmt,
    path: [...walker.path],
    substitution: walker.substitution,
    source: walker.source,
  });
  if (value === undefined) return true;
  walker.stop = { kind: 'stopped', value };
  return false;
}

// `alias name=value …` defines aliases for the commands after it.
function defineAliases<T>(
  walker: Walker<T>,
  words: readonly CallWord[],
  scope: Scope,
): void {
  for (const { node } of words.slice(1)) {
    const definition = /^([^=\s/$`'"]+)=(.*)$/s.exec(
      wordValue(walker.source, node, scope) ?? '',
    );
    if (definition) scope.lineAliases.set(definition[1]!, definition[2]!);
  }
}

// The command an alias in the program's place spells out: `g reset` after `alias g=git`
// on an earlier line, with the aliases it expanded. Null for any other program. An alias
// is a plain word: a quoted one, or one with an expansion, runs the program. An alias whose
// value ends in a blank makes bash expand the next word as an alias too (`alias sudo='sudo
// '`), and so on; bash's rule for an alias the line already expands there (`sudo sudo` with
// that alias) the walk does not model, so it stops there.
function aliasCommand(
  source: Buffer,
  args: readonly Word[],
  scope: Scope,
):
  | { kind: 'alias'; expanded: Map<string, string>; command: string }
  | UnwalkedScript
  | null {
  const name = (word: Word | undefined) => {
    const [part, ...others] = word?.parts ?? [];
    return part?.type === 'Lit' && others.length === 0 ? part.value : undefined;
  };
  const expanded = new Map<string, string>();
  let at = 0;
  for (;;) {
    const word = name(args[at]);
    const value = word === undefined ? undefined : scope.aliases.get(word);
    if (word === undefined || value === undefined) break;
    if (expanded.has(word))
      return unknownText(args.map((arg) => sourceOf(source, arg)).join(' '));
    expanded.set(word, value);
    at += 1;
    if (!/[ \t]$/.test(value)) break;
  }
  if (expanded.size === 0) return null;
  return {
    kind: 'alias',
    expanded,
    command: [
      ...expanded.values(),
      ...args.slice(at).map((word) => sourceOf(source, word)),
    ].join(' '),
  };
}

// The command a known array in the program's place spells out: `"${a[@]}"` after
// `a=(git reset --hard)`. Null for any other program.
function arrayCommand(
  source: Buffer,
  args: readonly Word[],
  scope: Scope,
): string | null {
  const [first, ...rest] = args;
  if (first === undefined) return null;
  const words = rest.map((word) => sourceOf(source, word));
  const [part, ...others] = first.parts;
  const expansion =
    part?.type === 'DblQuoted' && part.parts.length === 1
      ? part.parts[0]
      : part;
  if (others.length > 0 || expansion?.type !== 'ParamExp') return null;
  const index = expansion.index;
  if (
    index?.type !== 'Word' ||
    sourceOf(source, index) !== '@' ||
    expansion.excl ||
    expansion.length ||
    expansion.slice !== null ||
    expansion.repl !== null ||
    expansion.exp !== null
  )
    return null;
  const elements = scope.arrays.get(expansion.param?.value ?? '');
  if (elements === undefined) return null;
  return [...elements.map(singleQuoted), ...words].join(' ');
}

// A word that bash reads as the literal text.
const singleQuoted = (text: string) =>
  `'${text.replaceAll("'", String.raw`'\''`)}'`;

// A glob outside a backslash escape: `*`, `?` or a bracket class (a lone `[` is the test
// command).
const GLOB = /[*?]|\[.*\]/;
// A brace expansion: a list or a sequence in braces.
const BRACE_EXPANSION = /\{[^{}]*(?:,|\.\.)[^{}]*\}/;
const BLANKS = /[ \t\n]+/;

// The fields a program word gives once bash, sh or ksh splits its unquoted known values at
// blanks (`x="rm -rf"; $x /` runs rm), or `pattern` when brace expansion or a glob could
// change it, which only the file system could tell, or a split by an IFS the command sets.
// Null when the word stands as written, or holds a value the walk does not know. zsh splits
// and globs no value, and sh has no brace expansion.
function programFields(
  source: Buffer,
  word: Word,
  scope: Known,
  variant: ShellVariant,
): string[] | 'pattern' | null {
  const fields: string[] = [];
  let field = '';
  let open = false;
  let split = false;
  for (const [i, part] of word.parts.entries()) {
    if (part.type === 'Lit') {
      const bare = part.value.replaceAll(/\\./gs, '');
      if (GLOB.test(bare) || (variant !== 'sh' && BRACE_EXPANSION.test(bare)))
        return 'pattern';
      const value =
        i === 0
          ? wordValue(source, { parts: [part] }, scope)
          : unescape(part.value);
      if (value === null) return null;
      field += value;
      open = true;
    } else if (part.type === 'ExtGlob') return 'pattern';
    else if (part.type === 'SglQuoted' || part.type === 'DblQuoted') {
      const value = wordValue(source, { parts: [part] }, scope);
      if (value === null) return null;
      field += value;
      open = true;
    } else if (
      variant !== 'zsh' &&
      (part.type === 'ParamExp' || part.type === 'ArithmExp')
    ) {
      const value = wordValue(source, { parts: [part] }, scope);
      if (value === null) return null;
      if (scope.vars.has('IFS') || GLOB.test(value)) return 'pattern';
      const [first = '', ...rest] = value.split(BLANKS);
      split ||= rest.length > 0 || value === '';
      field += first;
      open ||= first !== '';
      for (const piece of rest) {
        if (open) fields.push(field);
        field = piece;
        open = piece !== '';
      }
    } else return null;
  }
  if (open) fields.push(field);
  return split ? fields : null;
}

// The command again with its program word split into fields (see programFields), to be
// reread; an unwalked script when the program is a pattern; null when the word stands as
// written. `before` are the words in front of the program, as written.
function expandedProgram<T>(
  walker: Walker<T>,
  before: readonly string[],
  words: readonly CallWord[],
  scope: Known,
): string | UnwalkedScript | null {
  const [program, ...rest] = words;
  if (program === undefined) return null;
  const fields = programFields(
    walker.source,
    program.node,
    scope,
    walker.variant,
  );
  if (fields === null) return null;
  const operands = rest.map(({ node }) => sourceOf(walker.source, node));
  return fields === 'pattern'
    ? unknownProgram(
        [...before, sourceOf(walker.source, program.node), ...operands].join(
          ' ',
        ),
      )
    : [...before, ...fields.map(singleQuoted), ...operands].join(' ');
}

// Walks the text that eval, an alias, an array or env -S makes into a command, in `scope`:
// the same shell, at the same depth.
function reread<T>(
  walker: Walker<T>,
  script: string,
  scope: Scope,
  filtered: boolean,
): void {
  if (walker.rereads >= NESTED_DEPTH) {
    walker.stop = { kind: 'unwalked', reason: 'depth', script };
    return;
  }
  const result = walkScript(script, walker.variant, scope, {
    visit: walker.visit,
    onScript: walker.onScript,
    depth: walker.depth,
    filtered,
    machine: walker.machine,
    repeated: walker.repeated,
    rereads: walker.rereads + 1,
    loops: walker.loops,
  });
  if (result.kind !== 'finished') walker.stop = result;
}

// Walks the script that a shell started by a call runs, from `place`; a script whose text
// the walk does not know stops it.
function nested<T>(
  walker: Walker<T>,
  script: string | UnwalkedScript,
  variant: ShellVariant,
  place: Place,
  filtered: boolean,
): void {
  if (typeof script !== 'string') {
    walker.stop = script;
    return;
  }
  if (walker.depth >= NESTED_DEPTH) {
    walker.stop = { kind: 'unwalked', reason: 'depth', script };
    return;
  }
  const result = walkScript(
    script,
    variant,
    startScope(place.cwd, place.environment),
    {
      visit: walker.visit,
      onScript: walker.onScript,
      depth: walker.depth + 1,
      filtered,
      machine: place.machine,
      repeated: walker.repeated || place.repeated,
      rereads: 0,
      loops: walker.loops,
    },
  );
  if (result.kind !== 'finished') walker.stop = result;
}

// Another machine's shell starts with nothing of this one: no folder the walk knows and
// none of its variables.
const elsewhere: Place = {
  cwd: null,
  environment: new Map(),
  machine: 'other',
  repeated: false,
};

// The commands a call starts beside its own: a shell's script; the command of find -exec,
// -execdir, -ok or -okdir, up to `;` or `+`; xargs' command; the script ssh's host runs (its
// words, or else its stdin), read as bash; the script watch runs through sh -c, again and
// again; and the shell that docker run or exec starts in a container. `stdin` says whether
// the call reads the statement's stdin: a command that xargs runs reads none.
function runs<T>(
  walker: Walker<T>,
  stmt: Stmt,
  words: readonly CallWord[],
  cwd: string | null,
  scope: Scope,
  filtered: boolean,
  stdin: boolean,
): void {
  const name = words[0]?.text.split('/').at(-1) ?? '';
  const shell = SHELL_LANGUAGES.get(name);
  if (shell !== undefined) {
    // The nested shell gets the exported variables, as the assignments and the env
    // wrapper in front of it leave them.
    const environment = processEnvironment(
      exportedEnvironment(scope),
      prefixWords(walker.source, stmt, words[0]?.node, scope),
    );
    nestedShell(
      walker,
      stmt,
      words,
      shell,
      { cwd, environment, machine: walker.machine, repeated: false },
      scope,
      filtered,
      stdin,
    );
    return;
  }
  const texts = words.map(({ node, text }) => ({
    text,
    value: wordValue(walker.source, node, scope),
  }));
  const written = (i: number) => sourceOf(walker.source, words[i]!.node);
  if (name === 'find') {
    for (let i = 1; i < words.length; i += 1) {
      const where = FIND_RUNS.get(words[i]!.text);
      if (where === undefined) continue;
      const end = words.findIndex(
        ({ text }, j) => j > i && (text === ';' || text === '+'),
      );
      const command = words.slice(i + 1, end === -1 ? words.length : end);
      started(
        walker,
        stmt,
        command,
        where === 'here' ? cwd : null,
        scope,
        filtered,
        stdin,
      );
      if (walker.stop || end === -1) return;
      i = end;
    }
  } else if (name === 'xargs') {
    const after = unwrap(XARGS, texts, 1, written);
    if (after?.kind === 'unknown')
      walker.stop = unknownOption(words.map((_, i) => written(i)).join(' '));
    else if (after?.kind === 'next')
      // xargs gives its command /dev/null for stdin.
      started(walker, stmt, words.slice(after.at), cwd, scope, filtered, false);
  } else if (name === 'ssh') {
    const after = unwrap(SSH, texts, 1, written);
    if (after?.kind === 'unknown')
      walker.stop = unknownOption(words.map((_, i) => written(i)).join(' '));
    if (after?.kind !== 'next') return;
    const command = words.slice(after.at);
    const script =
      command.length > 0
        ? joinedScript(walker.source, command, scope)
        : stdin
          ? (shellStdin(walker.source, stmt, scope) ??
            walker.piped.get(stmt) ??
            null)
          : null;
    if (script !== null) nested(walker, script, 'bash', elsewhere, filtered);
  } else if (name === 'watch') {
    // watch joins its words and runs them through `sh -c`, again and again.
    const after = unwrap(WATCH, texts, 1, written);
    if (after?.kind === 'unknown')
      walker.stop = unknownOption(words.map((_, i) => written(i)).join(' '));
    if (after?.kind !== 'next' || after.at >= words.length) return;
    nested(
      walker,
      joinedScript(walker.source, words.slice(after.at), scope),
      'sh',
      {
        cwd,
        environment: exportedEnvironment(scope),
        machine: walker.machine,
        repeated: true,
      },
      filtered,
    );
  } else if (RUNNERS.has(name)) {
    if (!words.slice(1).some(({ text }) => SHELL_MODE_WORD.test(text))) return;
    const script = runnerScript(
      walker,
      words,
      texts,
      RUNNERS.get(name)!,
      cwd,
      scope,
    );
    if (script.kind === 'unwalked') walker.stop = script;
    else if (script.kind === 'script')
      nested(
        walker,
        script.script,
        'sh',
        {
          cwd: script.cwd,
          environment: exportedEnvironment(scope),
          machine: walker.machine,
          repeated: false,
        },
        filtered,
      );
  } else if (name === 'docker') {
    const after = dockerCommand(texts, written);
    if (after?.kind === 'unknown') {
      walker.stop = unknownOption(words.map((_, i) => written(i)).join(' '));
      return;
    }
    if (after?.kind !== 'next' || after.at >= words.length) return;
    const command = words.slice(after.at);
    const found = program(
      walker.source,
      command.map(({ node }) => node),
      scope,
    );
    if (found.kind === 'unwalked') {
      walker.stop = found;
      return;
    }
    const shell =
      found.kind === 'words'
        ? SHELL_LANGUAGES.get(found.words[0]?.text.split('/').at(-1) ?? '')
        : undefined;
    if (found.kind === 'words' && shell !== undefined)
      nestedShell(
        walker,
        stmt,
        found.words,
        shell,
        elsewhere,
        scope,
        filtered,
        stdin,
      );
    else contained(walker, stmt, command, scope, filtered, stdin);
  }
}

// The script a runner in shell mode hands sh, with the folder it starts in (pnpm -C), or
// none when the runner is not in shell mode.
function runnerScript<T>(
  walker: Walker<T>,
  words: readonly CallWord[],
  texts: readonly WordText[],
  [options, subcommand, exec]:
    readonly [Wrapper] | readonly [Wrapper, string, Wrapper],
  cwd: string | null,
  scope: Known,
):
  | { kind: 'script'; script: string | UnwalkedScript; cwd: string | null }
  | { kind: 'none' }
  | UnwalkedScript {
  const written = (i: number) => sourceOf(walker.source, words[i]!.node);
  const command = () => words.map((_, i) => written(i)).join(' ');
  let after = unwrap(options, texts, 1, written);
  if (after?.kind === 'unknown') return unknownOption(command());
  if (after?.kind !== 'next') return { kind: 'none' };
  let folders = after.folders;
  if (subcommand !== undefined && exec !== undefined) {
    if (texts[after.at]?.text !== subcommand) return { kind: 'none' };
    after = unwrap(exec, texts, after.at + 1, written);
    if (after?.kind === 'unknown') return unknownOption(command());
    if (after?.kind !== 'next') return { kind: 'none' };
    folders = [...folders, ...after.folders];
  }
  const { shellMode, at } = after;
  const start = moved(cwd, folders);
  if (shellMode.kind === 'call')
    return {
      kind: 'script',
      script: shellMode.script ?? unknownText(command()),
      cwd: start,
    };
  if (shellMode.kind === 'off' || at >= words.length) return { kind: 'none' };
  return {
    kind: 'script',
    script: joinedScript(walker.source, words.slice(at), scope),
    cwd: start,
  };
}

// The command docker run or exec starts in a container that is no shell: a call on the
// other machine, one level deeper, as ssh's command is. This shell fills in its words.
function contained<T>(
  walker: Walker<T>,
  stmt: Stmt,
  words: readonly CallWord[],
  scope: Scope,
  filtered: boolean,
  stdin: boolean,
): void {
  const { depth, machine } = walker;
  walker.depth = depth + 1;
  walker.machine = 'other';
  started(
    walker,
    stmt,
    words,
    null,
    { ...inner(scope), exported: new Set() },
    filtered,
    stdin,
  );
  walker.depth = depth;
  walker.machine = machine;
}

// A command that find or xargs runs: a call of its own, in a child process, past the
// wrappers in front of it.
function started<T>(
  walker: Walker<T>,
  stmt: Stmt,
  words: readonly CallWord[],
  cwd: string | null,
  scope: Scope,
  filtered: boolean,
  stdin: boolean,
): void {
  const child = { ...inner(scope), cwd };
  const found = program(
    walker.source,
    words.map(({ node }) => node),
    child,
  );
  if (found.kind === 'unwalked') {
    walker.stop = found;
    return;
  }
  if (found.kind === 'split') {
    reread(walker, found.script, child, filtered);
    return;
  }
  if (found.words.length === 0) return;
  const expanded = expandedProgram(
    walker,
    words
      .slice(0, words.length - found.words.length)
      .map(({ node }) => sourceOf(walker.source, node)),
    found.words,
    child,
  );
  if (typeof expanded === 'string') {
    reread(walker, expanded, child, filtered);
    return;
  }
  if (expanded !== null) {
    walker.stop = expanded;
    return;
  }
  if (!visited(walker, stmt, found.words, found.cwd, child, filtered)) return;
  runs(walker, stmt, found.words, found.cwd, child, filtered, stdin);
}

const FOLDER_STACK = new Set(['pushd', 'popd']);

// Whether a function body runs a cd, pushd or popd, or calls a function that does.
function changesFolder<T>(
  walker: Walker<T>,
  body: Stmt | null,
  scope: Scope,
): boolean {
  let changes = false;
  walk(body, (child: Node) => {
    if (changes) return false;
    if (child.type !== 'CallExpr') return;
    const name =
      programWords(
        program(walker.source, child.args, { cwd: null, vars: new Map() }),
      )[0]?.text ?? '';
    changes = name === 'cd' || FOLDER_STACK.has(name) || scope.movers.has(name);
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
): string | UnwalkedScript | null {
  if (stmt?.cmd?.type !== 'CallExpr') return null;
  const [name, ...operands] = programWords(
    program(walker.source, stmt.cmd.args, scope),
  );
  if (name?.text === 'cat')
    return operands.length === 0
      ? shellStdin(walker.source, stmt, scope)
      : null;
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

const STDIN_REDIRECTS = new Set<number>([
  RedirOperator.RdrIn,
  RedirOperator.RdrInOut,
  RedirOperator.DplIn,
  RedirOperator.Hdoc,
  RedirOperator.DashHdoc,
  RedirOperator.WordHdoc,
]);

// The redirect that gives `stmt` its stdin: bash applies redirects in order, so the last
// one on fd 0 wins (`bash <<'A' <<'B'` reads B).
const stdinRedirect = (stmt: Stmt): Redirect | undefined =>
  stmt.redirs.findLast(
    (redirect) =>
      STDIN_REDIRECTS.has(redirect.op) &&
      (redirect.n === null || redirect.n.value === '0'),
  );

// The script a heredoc or here-string on `stmt` feeds to its stdin, or null (a file or
// another descriptor does).
export function stdinScript(source: Buffer, stmt: Stmt): string | null {
  const redirect = stdinRedirect(stmt);
  if (
    (redirect?.op === RedirOperator.Hdoc ||
      redirect?.op === RedirOperator.DashHdoc) &&
    redirect.hdoc
  )
    return heredocBody(source, redirect.hdoc);
  if (redirect?.op === RedirOperator.WordHdoc && redirect.word)
    return scriptText(source, redirect.word);
  return null;
}

// The script that the stdin redirect on `stmt` hands to a shell, or null when it has none:
// a heredoc or here-string once this shell fills in its expansions (a heredoc with a quoted
// delimiter stays as written). One that holds an expansion whose value the walk does not
// know, and a file or a descriptor, whose text the walk does not read, are unwalked.
function shellStdin(
  source: Buffer,
  stmt: Stmt,
  scope: Known,
): string | UnwalkedScript | null {
  const redirect = stdinRedirect(stmt);
  if (redirect === undefined) return null;
  if (
    (redirect.op === RedirOperator.Hdoc ||
      redirect.op === RedirOperator.DashHdoc) &&
    redirect.hdoc
  ) {
    const body = heredocBody(source, redirect.hdoc);
    const quoted = redirect.word?.parts.some(
      (part) => part.type !== 'Lit' || part.value.includes('\\'),
    );
    return quoted
      ? body
      : (heredocValue(source, redirect.hdoc, scope) ??
          unknownText(body.trimEnd()));
  }
  if (redirect.op === RedirOperator.WordHdoc && redirect.word)
    return (
      wordValue(source, redirect.word, scope) ??
      unknownText(sourceOf(source, redirect.word))
    );
  return unknownText(sourceOf(source, redirect));
}

// The body of a heredoc with an unquoted delimiter, its expansions filled in, or null when
// the walk does not know one. A backslash there quotes only $ ` \ and a newline.
function heredocValue(source: Buffer, word: Word, scope: Known): string | null {
  let out = '';
  for (const part of word.parts) {
    const value =
      part.type === 'Lit'
        ? part.value.replaceAll(/\\([$`\\\n])/g, (_, ch: string) =>
            ch === '\n' ? '' : ch,
          )
        : part.type === 'ParamExp'
          ? paramValue(source, part, scope)
          : arithmExpansion(source, part, scope);
    if (value === null) return null;
    out += value;
  }
  return out;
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
// script of their own: it is parsed in that shell's language and walked from `place`.
function nestedShell<T>(
  walker: Walker<T>,
  stmt: Stmt,
  words: readonly CallWord[],
  variant: ShellVariant,
  place: Place,
  scope: Known,
  filtered: boolean,
  stdin: boolean,
): void {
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
    // This shell fills in the string's expansions before the nested shell reads it. The
    // option sets pipefail before the string runs, as a first `set` line does.
    const script = wordValue(walker.source, operand.node, scope);
    nested(
      walker,
      script === null
        ? unknownText(sourceOf(walker.source, operand.node))
        : pipefail
          ? `set -o pipefail\n${script}`
          : script,
      variant,
      place,
      filtered,
    );
    return;
  }
  // Without -c or -s the first operand is a script file: stdin is its data. With -s the
  // operands are positional parameters and stdin is the script.
  if ((operand !== undefined && !readsStdin) || !stdin) return;
  // A redirect of stdin on the shell replaces the pipe as its stdin.
  const script =
    shellStdin(walker.source, stmt, scope) ?? walker.piped.get(stmt) ?? null;
  if (script !== null) nested(walker, script, variant, place, filtered);
}
