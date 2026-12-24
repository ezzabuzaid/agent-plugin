// The checks of coding:implementer's contract that code can do exactly (#7087;
// study research/implementer-agent-contract.md, approved 2026-12-05): it only
// reads git, and the main session commits. The judgment rules (library first,
// design approval, no workaround) stay in apps/coding/agents/implementer.md.
import { realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import {
  basename,
  dirname,
  isAbsolute,
  join,
  matchesGlob,
  resolve,
  sep,
} from 'node:path';

import type {
  ClaudeHookInput,
  GuardRule,
  ReminderRule,
} from '@deepagents/experimental/coding-agent-reminders';
import { type Step, claudeCodeRoot } from '@deepagents/trajectory';

import { codeOf, expandHome } from '../files.ts';
import { git } from '../git.ts';
import { handbackRules } from '../handback-rules.ts';
import { handbackReport } from '../handback.ts';
import { readableBash } from '../readable.ts';
import { gitSubcommand, programName, simpleCommands } from '../shell.ts';
import { subagentSteps } from '../transcript.ts';
import { WRITES, committable, isFolder } from '../writes.ts';
import {
  changed,
  checkoutRoot,
  implementerProblems,
  reportRepo,
} from './report.ts';

export const AGENT = 'coding:implementer';

// The git subcommands that only read, in every form. Every other subcommand,
// an alias included, is refused unless READ_FORMS names its read forms.
const GIT_READS = new Set([
  'status',
  'diff',
  'log',
  'show',
  'blame',
  'grep',
  'shortlog',
  'describe',
  'rev-parse',
  'rev-list',
  'ls-files',
  'ls-tree',
  'cat-file',
  'show-ref',
  'for-each-ref',
  'merge-base',
  'name-rev',
  'check-ignore',
  'check-attr',
  'count-objects',
  'var',
  'version',
  'help',
  'ls-remote',
  'range-diff',
  'cherry',
  'show-branch',
  'whatchanged',
  'diff-tree',
  'diff-index',
  'diff-files',
  'annotate',
  'verify-commit',
]);

// The option's name: `--sort=x` is --sort, `-n5` is -n.
const optionName = (arg: string) =>
  /^-n\d+$/.test(arg) ? '-n' : (arg.split('=')[0] ?? arg);

// A list form of branch or tag: each option is one of `reads`, and a word that
// is no option (a name to create) comes only with one of `listing`, which
// makes it a pattern or a commit.
function listForm(args: string[], reads: string[], listing: string[]) {
  const options = args.filter((arg) => arg.startsWith('-')).map(optionName);
  return (
    options.every((option) => reads.includes(option)) &&
    (options.length === args.length ||
      options.some((option) => listing.includes(option)))
  );
}
const FILTERS = [
  '--contains',
  '--no-contains',
  '--merged',
  '--no-merged',
  '--points-at',
];
const SHARED_READS = [
  ...FILTERS,
  '--format',
  '--sort',
  '--column',
  '--no-column',
  '--color',
  '--no-color',
  '-i',
  '--ignore-case',
  '--omit-empty',
];
const BRANCH_LISTING = ['-l', '--list', ...FILTERS];
const BRANCH_READS = [
  ...BRANCH_LISTING,
  ...SHARED_READS,
  '-a',
  '--all',
  '-r',
  '--remotes',
  '-v',
  '-vv',
  '--verbose',
  '--show-current',
  '--abbrev',
  '--no-abbrev',
];
const TAG_LISTING = ['-l', '--list', '-n', ...FILTERS];
const TAG_READS = [...TAG_LISTING, ...SHARED_READS];

const CONFIG_READS = [
  '--get',
  '--get-all',
  '--get-regexp',
  '--get-urlmatch',
  '--get-color',
  '--get-colorbool',
  '--list',
  '-l',
];

// config's options that change a file, and the valued options of its reads.
const CONFIG_WRITES = [
  '--add',
  '--unset',
  '--unset-all',
  '--replace-all',
  '--rename-section',
  '--remove-section',
  '-e',
  '--edit',
];
const CONFIG_VALUED = new Set([
  '-f',
  '--file',
  '--blob',
  '--type',
  '--default',
]);

// The first word that is no option, skipping the value of each `valued` option.
const firstOperand = (args: string[], valued = new Set<string>()) =>
  operands(args, valued)[0];

// Each subcommand that reads in some forms only, and whether `args` is one.
const READ_FORMS: Record<string, (args: string[]) => boolean> = {
  branch: (args) => listForm(args, BRANCH_READS, BRANCH_LISTING),
  tag: (args) => listForm(args, TAG_READS, TAG_LISTING),
  stash: (args) => args[0] === 'list' || args[0] === 'show',
  worktree: (args) => args[0] === 'list',
  // `git notes` with no subcommand lists; --ref names the notes ref.
  notes: (args) => {
    const sub = firstOperand(args, new Set(['--ref']));
    return sub === undefined || sub === 'list' || sub === 'show';
  },
  // `git reflog [show|list] [<ref>]` reads; expire, delete and drop change
  // it, in any place git reads them as the subcommand.
  reflog: (args) =>
    !args.some((arg) => ['expire', 'delete', 'drop'].includes(arg)),
  remote: (args) => {
    const sub = args.find((arg) => !arg.startsWith('-'));
    return sub === undefined
      ? args.every((arg) => arg === '-v' || arg === '--verbose')
      : sub === 'show' || sub === 'get-url';
  },
  // A read flag (--show-origin and --show-scope only with one), the
  // `git config get` and `git config list` forms, or the legacy get form
  // `git config <key>`: one operand and no writing option.
  config: (args) =>
    !args.some((arg) => CONFIG_WRITES.includes(optionName(arg))) &&
    (args.some((arg) => CONFIG_READS.includes(optionName(arg))) ||
      args[0] === 'get' ||
      args[0] === 'list' ||
      operands(args, CONFIG_VALUED).length === 1),
  // A fetch updates remote-tracking refs only, unless a refspec names a local
  // ref to write (`main:main`, `+a:b`) or --refmap maps them.
  fetch: (args) =>
    !args.some(
      (arg) =>
        (!arg.startsWith('-') && arg.includes(':')) ||
        optionName(arg) === '--refmap',
    ),
  // A plain apply changes only the work tree: the contract's patch route.
  // These options change the index too.
  apply: (args) =>
    !args.some((arg) =>
      ['--index', '--cached', '-3', '--3way', '-N', '--intent-to-add'].includes(
        arg,
      ),
    ),
};

// git's global options that set remote.* config, which a fetch reads as its
// refspec: `-c remote.origin.fetch=+refs/heads/*:refs/heads/*`.
function setsRemote(globals: string[]): boolean {
  return globals.some((arg, i) => {
    let value: string | undefined;
    if (arg === '-c' || arg === '--config-env') value = globals[i + 1];
    else if (arg.startsWith('--config-env='))
      value = arg.slice('--config-env='.length);
    else if (arg.startsWith('-c')) value = arg.slice(2);
    return value?.toLowerCase().startsWith('remote.') ?? false;
  });
}

// `--output=<file>` (diff, log, show) writes a file no path guard sees.
const gitReads = (name: string, args: string[]) =>
  !args.some((arg) => optionName(arg) === '--output') &&
  (GIT_READS.has(name) || (READ_FORMS[name]?.(args) ?? false));

// The first git call the Bash input runs that is not a read, as `git <words>`.
export function gitWrite(input: ClaudeHookInput): string | undefined {
  const command = input.tool_input?.command;
  if (input.tool_name !== 'Bash' || typeof command !== 'string')
    return undefined;
  for (const { words } of simpleCommands(command, input.cwd ?? '/')) {
    const [program = '', ...rest] = words;
    const name = programName(program);
    // `git-<verb>` (git's own helper binaries, such as git-commit) runs `git <verb>`.
    const verb = name.startsWith('git-')
      ? name.slice('git-'.length)
      : undefined;
    if (name !== 'git' && verb === undefined) continue;
    const sub =
      verb === undefined ? gitSubcommand(rest) : { name: verb, args: rest };
    const globals =
      sub === undefined ? rest : rest.slice(0, rest.length - sub.args.length);
    if (
      !setsRemote(globals) &&
      (sub === undefined || gitReads(sub.name, sub.args))
    )
      continue;
    return ['git', ...rest].join(' ').slice(0, 80);
  }
  return undefined;
}

// A command's operands: the words that are not options, skipping the value of
// each `valued` option; every word after `--` is one.
function operands(args: string[], valued: Set<string> = new Set()): string[] {
  const found: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '--') return [...found, ...args.slice(i + 1)];
    if (valued.has(arg)) i++;
    else if (!arg.startsWith('-') || arg === '-') found.push(arg);
  }
  return found;
}

// The files `sed -i` edits: its operands after the script, which is the first
// operand unless -e or -f gave it. BSD's `-i ''` is an empty backup suffix.
function sedInPlace(args: string[]): string[] {
  if (
    !args.some(
      (arg) => /^-[a-zA-Z]*i/.test(arg) || arg.startsWith('--in-place'),
    )
  )
    return [];
  const scripted = args.some(
    (arg) =>
      arg === '-e' ||
      arg === '-f' ||
      arg.startsWith('--expression') ||
      arg.startsWith('--file'),
  );
  const files = operands(
    args.filter((arg, i) => !(arg === '' && args[i - 1] === '-i')),
    new Set(['-e', '-f', '-l']),
  );
  return scripted ? files : files.slice(1);
}

// The files `prettier --write` rewrites: its operands, skipping the value of
// each option that takes one.
const prettierWrites = (args: string[]) =>
  args.includes('--write') || args.includes('-w')
    ? operands(
        args,
        new Set([
          '--config',
          '--ignore-path',
          '--plugin',
          '--parser',
          '--log-level',
          '--cache-location',
          '--cache-strategy',
          '--stdin-filepath',
          '--config-precedence',
        ]),
      )
    : [];

// The files cp or mv writes: the destination, or each source's name inside it
// when it is a folder. mv also removes its sources.
async function copied(args: string[], cwd: string) {
  const words = operands(
    args,
    new Set(['-t', '--target-directory', '-S', '--suffix']),
  );
  const flag = args.findIndex(
    (arg) => arg === '-t' || arg === '--target-directory',
  );
  const attached = args
    .find((arg) => arg.startsWith('--target-directory='))
    ?.slice('--target-directory='.length);
  const folder = flag === -1 ? attached : args[flag + 1];
  const sources = folder === undefined ? words.slice(0, -1) : words;
  const destination = folder ?? words.at(-1);
  if (destination === undefined) return { written: [], sources };
  const into =
    folder !== undefined ||
    destination.endsWith('/') ||
    (await isFolder(resolve(cwd, expandHome(destination))));
  const written = into
    ? sources.map((source) => join(destination, basename(source)))
    : [destination];
  return { written, sources };
}

// eslint's options whose value is the next word.
const ESLINT_VALUED = new Set([
  '-c',
  '--config',
  '--ext',
  '--ignore-path',
  '--ignore-pattern',
  '--rulesdir',
  '--parser',
  '--parser-options',
  '--plugin',
  '--rule',
  '--env',
  '--global',
  '-f',
  '--format',
  '-o',
  '--output-file',
  '--resolve-plugins-relative-to',
  '--max-warnings',
  '--cache-location',
  '--cache-strategy',
  '--fix-type',
  '--stdin-filename',
]);

// What `eslint --fix` rewrites: its paths, or the folder it runs in.
function eslintWrites(args: string[]): string[] {
  // --fix-dry-run alone writes nothing.
  if (!args.includes('--fix')) return [];
  const paths = operands(args, ESLINT_VALUED);
  return paths.length === 0 ? ['.'] : paths;
}

// What `nx format` / `nx format:write` rewrites, relative to the workspace
// root: the --files it names, or the whole workspace (with no --files it
// formats every changed file, peers' included).
function nxFormatWrites(args: string[]): string[] {
  const [target = '', ...rest] = args;
  if (target !== 'format' && target !== 'format:write') return [];
  const files: string[] = [];
  let whole = false;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] ?? '';
    const [name = arg, value] = arg.split(/=(.*)/s);
    if (name === '--files') {
      const listed = value ?? rest[++i] ?? '';
      files.push(...listed.split(',').filter(Boolean));
    } else if (
      [
        '--projects',
        '--all',
        '--base',
        '--head',
        '--uncommitted',
        '--untracked',
      ].includes(name)
    )
      whole = true;
  }
  return whole || files.length === 0 ? ['.'] : files;
}

// git apply's options whose value is the next word.
const APPLY_VALUED = new Set([
  '--exclude',
  '--include',
  '--directory',
  '--whitespace',
  '--build-fake-ancestor',
]);
const APPLY_READS = ['--check', '--stat', '--numstat', '--summary'];

// Whether a git apply only reports: --check, --stat, --numstat or --summary
// without --apply.
const applyReports = (args: string[]) =>
  args.some((arg) => APPLY_READS.includes(arg)) && !args.includes('--apply');

// Whether a git apply reads its patch from stdin: no patch file, or `-`.
export const applyReadsStdin = (args: string[]) => {
  const patches = operands(args, APPLY_VALUED);
  return patches.length === 0 || patches.includes('-');
};

// The old side of a --summary rename line: `src/{a.ts => b.ts}` or `a => b`.
// A name may hold a brace too, so the last `{… => …}` is the rename.
function renamedFrom(names: string): string {
  const close = names.lastIndexOf('}');
  const arrow = names.slice(0, Math.max(close, 0)).lastIndexOf(' => ');
  const open = names.slice(0, Math.max(arrow, 0)).lastIndexOf('{');
  if (open === -1) return names.split(' => ')[0] ?? names;
  return `${names.slice(0, open)}${names.slice(open + 1, arrow)}${names.slice(close + 1)}`.replaceAll(
    '//',
    '/',
  );
}

// The files a git apply changes, as git itself reads the patch: a dry run of
// the same call with --numstat -z --summary (both sides of a rename, binary
// patches, -p and --directory included), relative to the top of the checkout
// it runs in. A patch git cannot read is not applied either: no paths.
async function patched(
  globals: string[],
  args: string[],
  cwd: string,
): Promise<string[]> {
  if (applyReports(args) || applyReadsStdin(args)) return [];
  let stdout: string;
  try {
    stdout = await git(
      [
        ...globals,
        'apply',
        '--numstat',
        '-z',
        '--summary',
        ...args.filter((arg) => arg !== '--apply'),
      ],
      cwd,
    );
  } catch (error) {
    if (typeof codeOf(error) === 'number') return [];
    throw error;
  }
  let folder = cwd;
  for (let i = 0; i < globals.length; i++)
    if (globals[i] === '-C') folder = resolve(folder, globals[++i] ?? '');
  const root = (await checkoutRoot(folder)) ?? folder;
  const pieces = stdout.split('\0');
  const summary = pieces.pop() ?? '';
  const paths = pieces.flatMap(
    (piece) => /^(?:\d+|-)\t(?:\d+|-)\t(.*)$/s.exec(piece)?.[1] ?? [],
  );
  for (const line of summary.split('\n')) {
    const rename = /^ (?:rename|copy) (.*) \(\d+%\)$/.exec(line);
    if (rename?.[1] !== undefined) paths.push(renamedFrom(rename[1]));
  }
  return paths.map((path) => resolve(root, path));
}

// A path a tool call changes: written, removed (rm, mv's sources), or
// changed by a patch git apply applies. A folder is everything under it.
type Target = { path: string; kind: 'write' | 'remove' | 'patch' };

// The paths a tool call changes: an Edit, Write or NotebookEdit's file, or
// what a Bash command redirects into, tees, edits with sed -i, prettier
// --write, eslint --fix or nx format, copies or moves onto, removes, or
// patches with git apply. Each command's paths are read from the folder its
// `cd`s moved it to.
async function writeTargets(input: ClaudeHookInput): Promise<Target[]> {
  const start = input.cwd ?? '/';
  if (WRITES.has(input.tool_name ?? '')) {
    const target =
      input.tool_input?.file_path ?? input.tool_input?.notebook_path;
    return typeof target === 'string' && target !== ''
      ? [{ path: resolve(start, expandHome(target)), kind: 'write' }]
      : [];
  }
  const command = input.tool_input?.command;
  if (input.tool_name !== 'Bash' || typeof command !== 'string') return [];
  const targets: Target[] = [];
  for (const { words, redirects, cwd } of simpleCommands(command, start)) {
    const add = (kind: Target['kind'], paths: string[], from = cwd) =>
      targets.push(
        ...paths.map((path) => ({
          path: resolve(from, expandHome(path)),
          kind,
        })),
      );
    const [program = '', ...args] = words;
    const name = programName(program);
    add('write', redirects);
    if (name === 'tee') add('write', operands(args));
    if (name === 'rm') add('remove', operands(args));
    if (name === 'sed') add('write', sedInPlace(args));
    if (name === 'prettier') add('write', prettierWrites(args));
    if (name === 'eslint') add('write', eslintWrites(args));
    if (name === 'nx')
      add('write', nxFormatWrites(args), (await checkoutRoot(cwd)) ?? cwd);
    if (name === 'cp' || name === 'mv') {
      const { written, sources } = await copied(args, cwd);
      add('write', written);
      if (name === 'mv') add('remove', sources);
    }
    const sub = name === 'git' ? gitSubcommand(args) : undefined;
    if (sub?.name === 'apply')
      add(
        'patch',
        await patched(
          args.slice(0, args.length - sub.args.length - 1),
          sub.args,
          cwd,
        ),
      );
  }
  return targets;
}

const inside = (path: string, folder: string) =>
  path === folder ||
  path.startsWith(folder.endsWith(sep) ? folder : `${folder}${sep}`);

// `path` with the symlinks of its longest existing part resolved: a write
// through a link lands where the link points.
async function canonical(path: string): Promise<string> {
  const rest: string[] = [];
  let current = path;
  for (;;) {
    try {
      return join(await realpath(current), ...rest);
    } catch (error) {
      const code = codeOf(error);
      if (code !== 'ENOENT' && code !== 'ENOTDIR') throw error;
      if (dirname(current) === current) return path;
      rest.unshift(basename(current));
      current = dirname(current);
    }
  }
}

// The part of a path before its first glob part: `/a/b*/c` is `/a`.
function fixedPrefix(path: string): string {
  const parts = path.split(sep);
  const glob = parts.findIndex((part) => /[*?[]/.test(part));
  return glob === -1 ? path : parts.slice(0, glob).join(sep) || sep;
}

// Where a target lands with its symlinks resolved. rm removes a link, not
// what it points to, so a removal resolves only its folder.
const targetPath = async ({ path, kind }: Target) =>
  kind === 'remove'
    ? join(await canonical(dirname(path)), basename(path))
    : canonical(path);

// Claude Code's own memories (~/.claude/projects) and user settings
// (~/.claude/settings*.json), compared without case as macOS file systems
// do; a removal also takes every folder above them.
function claudeOwnIn(path: string, claude: string, removes: boolean) {
  const [file, folder] = [path.toLowerCase(), claude.toLowerCase()];
  return (
    inside(file, join(folder, 'projects')) ||
    (dirname(file) === folder && /^settings.*\.json$/.test(basename(file))) ||
    (removes && inside(folder, file))
  );
}

// Whether a target is the main session's to change, as written and with its
// symlinks resolved (targetPath). A glob in a removal (`rm -rf ~/.claude/*`)
// is judged by its fixed prefix, the folder above its first glob part:
// everything under that may go.
async function claudeOwn({ path, kind }: Target): Promise<boolean> {
  if (kind === 'patch') return false;
  const claude = claudeCodeRoot({ ...process.env, HOME: homedir() });
  const removes = kind === 'remove';
  const judged = removes ? fixedPrefix(path) : path;
  const real = await targetPath({ path: judged, kind });
  return (
    claudeOwnIn(judged, claude, removes) ||
    claudeOwnIn(real, await canonical(claude), removes)
  );
}

// A brief's `Label: value` line, also as a markdown list item or in bold. The
// value is what follows on that line, maybe empty: a label never reads the
// lines below it, so a list under `Touch only:` is not taken for its value.
const briefLine = (brief: string, label: string) =>
  brief.match(
    new RegExp(
      `^[ \\t]*(?:[-*][ \\t]+)?(?:\\*\\*)?${label}:(?:\\*\\*)?[ \\t]*(.*?)[ \\t\\r]*$`,
      'm',
    ),
  )?.[1];

// The main session's message a Touch only line came from: its brief, or a
// later message that resumed the implementer.
type Source = 'the first brief' | 'a later message of the main session';

// A path of a Touch only line: as the brief wrote it, and as the guard
// compares it (absolute; a glob below the canonical Repo, else canonical).
type Entry = { written: string; path: string };

// Words of a Touch only line that name no path (`the files the bump breaks`):
// the guard reads no path from them, and says so instead of guessing one.
type Unread = { written: string; excludes: boolean };

// The paths of a listed scope: what the line allows, what it takes back
// (`*.md outside docs/adr`), and the entries it could not read.
type Listed = {
  kind: 'listed';
  line: string;
  source: Source;
  repo?: string;
  includes: Entry[];
  excludes: Entry[];
  unread: Unread[];
};

// Where the main session lets the implementer write: anywhere (no Touch only
// line), the line's paths, or nowhere it can tell (a Touch only line with no
// path on it or a list below it, relative paths and no Repo line, or a Repo
// that names no folder).
type Scope =
  | { kind: 'anywhere' }
  | { kind: 'not-one-line'; line: string; source: Source }
  | Listed
  | { kind: 'no-repo'; line: string; source: Source }
  | { kind: 'missing-repo'; repoLine: string };

// A parenthetical is a note on a brief value, not part of it:
// `docs (not notes.md)`, `~/repo (shared checkout, on main)`.
const withoutNotes = (value: string) => value.replace(/\([^)]*\)/g, '');

// The paths a brief value names, in order: each backticked span or bare word,
// with a sentence's trailing punctuation dropped and a leading ~ expanded, so
// prose after a path (`/abs/repo — note`, `src/a.ts.`) is not part of it.
const pathTokens = (value: string) =>
  value
    .matchAll(/`([^`]*)`|[^\s`]+/g)
    .map((match) => (match[1] ?? match[0]).trim())
    .map((token) => expandHome(token.replace(/(?<=[^.,;:])[.,;:]+$/, '')))
    .filter(Boolean)
    .toArray();

// The Repo folder with its symlinks resolved, or undefined when it names no
// folder: the trailing separator makes realpath fail on a file too.
async function repoFolder(repo: string): Promise<string | undefined> {
  try {
    return await realpath(`${repo}${sep}`);
  } catch (error) {
    const code = codeOf(error);
    if (code === 'ENOENT' || code === 'ENOTDIR') return undefined;
    throw error;
  }
}

// The main session's messages to the implementer, in order: its brief, then
// each message that resumed it. The trajectory reads a meta entry from the
// coordinator as a user step and any other meta entry (a hook's reminder) as
// a system step.
const mainSessionMessages = (steps: Step[]) =>
  steps.flatMap((step) =>
    step.source === 'user' && typeof step.message === 'string'
      ? [step.message]
      : [],
  );

// The value of a label's line in the latest message that has one: a later
// message replaces what the brief said.
function latestLine(messages: string[], label: string) {
  for (const [index, message] of messages.entries().toArray().toReversed()) {
    const value = briefLine(message, label);
    if (value !== undefined)
      return {
        value,
        source:
          index === 0
            ? 'the first brief'
            : 'a later message of the main session',
      } satisfies { value: string; source: Source };
  }
  return undefined;
}

// The words that turn the entries after them into exclusions, to the end of
// the line or the next `;`: `*.md outside docs/adr, packages/*/etc`,
// `src/** except src/gen`, `docs/**. Not docs/adr`, `a/**, but not a/b`.
const EXCLUDING = new Set(['outside', 'except', 'excluding', 'not']);

const isGlob = (entry: string) => /[*?[{]/.test(entry);

// A word that reads as a path: a glob, a path with a folder in it, a name with
// an extension or a home path. A bare word is a path only alone in its entry
// (`src`, `docs`): followed by more words it is prose (`the files it breaks`).
const pathLike = (word: string) => /[/*?[{~.]/.test(word);

// The tokens of a Touch only value: each `,` and `;`, each backticked span, and
// each word, which holds a `{a, b}` brace whole. A backtick with no partner is
// dropped.
function touchTokens(value: string): string[] {
  const tokens: string[] = [];
  let word = '';
  const endWord = () => {
    if (word !== '') tokens.push(word);
    word = '';
  };
  for (let i = 0; i < value.length; i++) {
    const char = value.charAt(i);
    if (char === '{') {
      const brace = /^\{[^}`]*\}/.exec(value.slice(i))?.[0] ?? char;
      word += brace;
      i += brace.length - 1;
    } else if (/[\s`,;]/.test(char)) {
      endWord();
      if (char === ',' || char === ';') tokens.push(char);
      const close = char === '`' ? value.indexOf('`', i + 1) : -1;
      if (close !== -1) {
        tokens.push(value.slice(i, close + 1));
        i = close;
      }
    } else word += char;
  }
  endWord();
  return tokens;
}

// The entries of a Touch only value. A comma or semicolon ends an entry, and
// so does a bare `and` right after an entry's path or at its start (`a and b`,
// `a, b and c`, `a, and b`),
// not one inside a note after it (`a — the parser and lexer`); an exclusion
// word ends one too. An entry is its first word when that is a path; the
// words after it are a note. A backticked span is one word, so a path in
// backticks may hold a space, `;` or `and`, and a `{a,b}` brace is one word.
function touchEntries(value: string) {
  const includes: string[] = [];
  const excludes: string[] = [];
  const unread: Unread[] = [];
  let excluding = false;
  let words: string[] = [];
  const end = () => {
    const [first, ...rest] = words;
    if (first !== undefined) {
      const path = pathTokens(first)[0]?.replace(/\{[^}]*\}/g, (brace) =>
        brace.replace(/,\s+/g, ','),
      );
      if (
        path !== undefined &&
        (first.startsWith('`') || pathLike(path) || rest.length === 0)
      )
        (excluding ? excludes : includes).push(path);
      else unread.push({ written: words.join(' '), excludes: excluding });
    }
    words = [];
  };
  const tokens = touchTokens(withoutNotes(value));
  for (const [index, token] of tokens.entries()) {
    const word = token.toLowerCase();
    if (token === ',') end();
    else if (token === ';') {
      end();
      excluding = false;
    } else if (EXCLUDING.has(word)) {
      end();
      excluding = true;
    } else if (
      (word === 'but' &&
        EXCLUDING.has(tokens[index + 1]?.toLowerCase() ?? '')) ||
      (token === 'and' && words.length <= 1)
    )
      end();
    else words.push(token);
  }
  end();
  return { includes, excludes, unread };
}

// An entry as the guard compares it. A glob with no folder in it matches at
// any depth, as in .gitignore (`*.md` is `**/*.md`); a glob lies below the
// canonical Repo, a file or folder is canonical as it is.
async function placeEntry(root: string, written: string): Promise<Entry> {
  if (!isGlob(written))
    return { written, path: await canonical(resolve(root, written)) };
  const rooted = written.includes('/') ? written : `**/${written}`;
  return { written, path: resolve(root, rooted) };
}

async function scopeOf(steps: Step[]): Promise<Scope> {
  const messages = mainSessionMessages(steps);
  const touch = latestLine(messages, 'Touch only');
  if (touch === undefined) return { kind: 'anywhere' };
  const { value, source } = touch;
  const line = `Touch only: ${value}`;
  if (value === '' || /^[-*]\s/.test(value))
    return { kind: 'not-one-line', line, source };
  const { includes, excludes, unread } = touchEntries(value);
  const repoValue = latestLine(messages, 'Repo')?.value ?? '';
  const repo = pathTokens(withoutNotes(repoValue)).find(isAbsolute) ?? '';
  if (
    [...includes, ...excludes].some((entry) => !isAbsolute(entry)) &&
    !isAbsolute(repo)
  )
    return { kind: 'no-repo', line, source };
  // Compared with each target's canonical path, so the entries are too.
  const root = isAbsolute(repo) ? await repoFolder(repo) : repo;
  if (root === undefined)
    return { kind: 'missing-repo', repoLine: `Repo: ${repoValue}` };
  return {
    kind: 'listed',
    line,
    source,
    repo: isAbsolute(repo) ? root : undefined,
    includes: await Promise.all(
      includes.map((entry) => placeEntry(root, entry)),
    ),
    excludes: await Promise.all(
      excludes.map((entry) => placeEntry(root, entry)),
    ),
    unread,
  };
}

// Why a write outside the main session's scope is refused, for each scope that
// holds one, naming the message the Touch only line came from.
function refusalOf(
  scope: Exclude<Scope, { kind: 'anywhere' }>,
  tool: string,
  path: string,
) {
  switch (scope.kind) {
    case 'not-one-line':
      return `${AGENT} cannot read the paths of \`${scope.line.trimEnd()}\` (from ${scope.source}): a Touch only line lists its paths on that one line, comma-separated (\`Touch only: a, b, c\`), not as a list below it. Report that in Open; the main session resends the brief.`;
    case 'no-repo':
      return `${AGENT} cannot place ${path} against \`${scope.line}\` (from ${scope.source}): its paths are relative and the main session sent no \`Repo:\` line. Report that in Open; the main session resends the brief.`;
    case 'missing-repo':
      return `${AGENT} cannot place ${path}: \`${scope.repoLine}\` names no folder. Report that in Open; the main session resends the brief.`;
    case 'listed':
      return `${AGENT} writes only the paths in \`${scope.line}\`, from ${scope.source} (refused: ${tool} ${path}). ${readAs(scope)} A change it needs elsewhere goes into Open.`;
  }
}

// What the guard read from a listed Touch only line, so a refusal or a report
// shows the agent where the line and the guard part.
function readAs({ includes, excludes, unread }: Listed) {
  const quoted = (entries: { written: string }[]) =>
    entries.map(({ written }) => `\`${written}\``).join(', ');
  return [
    `It reads the line as ${includes.length === 0 ? 'no path' : quoted(includes)}`,
    excludes.length === 0 ? '' : `, outside ${quoted(excludes)}`,
    unread.length === 0
      ? '.'
      : `; it reads no path from ${unread.map(({ written }) => `"${written}"`).join(', ')}.`,
  ].join('');
}

// A Touch only path is a glob when it has glob syntax, else a file or folder.
// A folder covers everything under it, for a glob too: `packages/*/docs/adr`
// matches the files under each docs/adr.
function touches(path: string, entry: string): boolean {
  if (!isGlob(entry)) return inside(path, entry);
  for (let at = path; ; at = dirname(at)) {
    if (matchesGlob(at, entry)) return true;
    if (dirname(at) === at) return false;
  }
}

// Whether a folder at `path` may hold what an entry names, so a write to the
// folder (`rm -rf docs`, `prettier --write .`) reaches it: each part of the
// path matches the glob's part at the same depth, up to a `**`.
function holds(path: string, entry: string): boolean {
  if (!isGlob(entry)) return inside(entry, path);
  const globs = entry.split(sep);
  return path.split(sep).every((part, index) => {
    const glob = globs[index];
    return (
      glob !== undefined &&
      (globs.slice(0, index).includes('**') || matchesGlob(part, glob))
    );
  });
}

// How a listed scope judges a canonical path: an exclusion wins over an
// include; a path no entry reaches is unchecked when the line holds words the
// guard reads no path from (they may allow it), else outside. A path the
// includes allow is unchecked too when an exclusion is unread.
type Verdict = 'inside' | 'excluded' | 'outside' | 'unchecked';

function judgePath(scope: Listed, path: string): Verdict {
  if (
    scope.excludes.some(
      (entry) => touches(path, entry.path) || holds(path, entry.path),
    )
  )
    return 'excluded';
  const included = scope.includes.some((entry) => touches(path, entry.path));
  const unread = scope.unread.some(({ excludes }) => excludes === included);
  return unread ? 'unchecked' : included ? 'inside' : 'outside';
}

// The Changed paths of a hand-back report held to the brief's Touch only line.
// The report lists every file the run changed, however it wrote it, so a
// write no tool guard sees (a script run by python, node or perl) is judged
// here, from what the agent itself reports.
async function changedOutsideScope(
  report: string,
  steps: Step[],
): Promise<string[]> {
  const scope = await scopeOf(steps);
  const list = changed(report);
  const repo = reportRepo(report);
  if (
    scope.kind !== 'listed' ||
    list?.kind !== 'list' ||
    repo === undefined ||
    !isAbsolute(repo)
  )
    return [];
  const outside: string[] = [];
  const unchecked: string[] = [];
  for (const { path } of list.items) {
    const verdict = judgePath(
      scope,
      await canonical(resolve(repo, expandHome(path))),
    );
    if (verdict === 'excluded' || verdict === 'outside') outside.push(path);
    if (verdict === 'unchecked') unchecked.push(path);
  }
  const line = `\`${scope.line}\` (from ${scope.source})`;
  return [
    ...(outside.length === 0
      ? []
      : [
          `These Changed paths are outside ${line}, whatever wrote them (a script, an interpreter or a tool): ${outside.join(' ')}. ${readAs(scope)} Name each in Open with why it changed; the main session keeps or restores it.`,
        ]),
    ...(unchecked.length === 0
      ? []
      : [
          `The guard could not check these Changed paths against ${line}: ${unchecked.join(' ')}. ${readAs(scope)} Say in Open which part of the line allows each.`,
        ]),
  ];
}

const handback = handbackRules({
  agent: AGENT,
  id: 'implementer',
  problems: async (message, steps) => {
    const { problems, report } = await handbackReport(message);
    return report === undefined
      ? problems
      : [
          ...problems,
          ...(await implementerProblems(report)),
          ...(await changedOutsideScope(report, steps)),
        ];
  },
});

// The writes the touch-only guard let through unchecked, for its reminder.
const unchecked = new WeakMap<
  ClaudeHookInput,
  { scope: Listed; tool: string; paths: string[] }
>();

// when() writes a guard's refusal and deny() returns it, for the same hook input.
const refused = new WeakMap<ClaudeHookInput, string>();
const refuse = (input: ClaudeHookInput, text: string) => {
  refused.set(input, text);
  return true;
};
const denial = (input: ClaudeHookInput) => {
  const text = refused.get(input);
  if (text === undefined)
    throw new Error('deny() runs only for an input its when() refused.');
  return text;
};

// A git apply whose patch comes from stdin: no path guard sees its paths.
function applyFromStdin(words: string[]): string | undefined {
  const [program = '', ...args] = words;
  const sub = programName(program) === 'git' ? gitSubcommand(args) : undefined;
  return sub?.name === 'apply' &&
    !applyReports(sub.args) &&
    applyReadsStdin(sub.args)
    ? `${AGENT}'s hooks cannot see the paths of a patch git apply reads from stdin. Save the patch to your scratch folder, then run \`git apply <file>\`.`
    : undefined;
}

export const implementerGuards: GuardRule[] = [
  readableBash({ agent: AGENT, id: 'implementer', unseen: applyFromStdin }),
  {
    // The sourcing's costliest failure: a worker's commit, stash or checkout
    // in a checkout other sessions build from. An allowlist of reads, so an
    // alias or a verb nobody listed is refused too.
    id: 'implementer-no-git-writes',
    when: (input: ClaudeHookInput) => {
      if (input.agent_type !== AGENT) return false;
      const write = gitWrite(input);
      return (
        write !== undefined &&
        refuse(
          input,
          [
            `${AGENT} only reads git (refused: ${write}): the main session reviews your change and commits it.`,
            'Allowed: status, diff, log, show, blame, grep, fetch and the other read verbs; branch, tag, stash, worktree, remote, config and notes in their list forms; and a plain `git apply <patch>`.',
            'Restore a file you edited with `git show HEAD:<path> > <path>`; keep work that does not compile yet as a patch: `git diff -- <paths> > <scratch>/wip.patch`.',
          ].join('\n'),
        )
      );
    },
    deny: denial,
  },
  {
    id: 'implementer-protected-paths',
    when: async (input: ClaudeHookInput) => {
      const { agent_type: agent, tool_name: tool } = input;
      if (agent !== AGENT || tool === undefined) return false;
      for (const target of await writeTargets(input))
        if (await claudeOwn(target))
          return refuse(
            input,
            `${AGENT} never writes Claude Code’s own memories and settings (refused: ${tool} ${target.path}). Name the change in Open; the main session makes it.`,
          );
      return false;
    },
    deny: denial,
  },
  {
    // Only a file git could commit: the report and probes go to scratch.
    // An unreadable brief or transcript lets the write through, as the shared
    // hand-back rules do: a hook that cannot read its input never traps the agent.
    id: 'implementer-touch-only',
    when: async (input: ClaudeHookInput) => {
      const { agent_type: agent, tool_name: tool } = input;
      if (agent !== AGENT || tool === undefined) return false;
      const targets = await writeTargets(input);
      if (targets.length === 0) return false;
      const scope = await scopeOf((await subagentSteps(input)) ?? []);
      if (scope.kind === 'anywhere') return false;
      // A folder holding a checkout is committable too: `rm -rf ..` from it.
      const checkouts = [
        scope.kind === 'listed' ? scope.repo : undefined,
        await checkoutRoot(input.cwd ?? '/'),
      ].filter((root) => root !== undefined);
      const letThrough: string[] = [];
      for (const target of targets) {
        const path = await targetPath(target);
        const verdict =
          scope.kind === 'listed' ? judgePath(scope, path) : undefined;
        if (verdict === 'inside') continue;
        if (
          !(await committable(path)) &&
          !checkouts.some((root) => inside(root, path))
        )
          continue;
        if (verdict === 'unchecked') {
          letThrough.push(path);
          continue;
        }
        return refuse(input, refusalOf(scope, tool, path));
      }
      if (scope.kind === 'listed' && letThrough.length > 0)
        unchecked.set(input, { scope, tool, paths: letThrough });
      return false;
    },
    deny: denial,
  },
  handback.guard,
];

export const implementerReminders: ReminderRule[] = [
  handback.reminder,
  {
    // A Touch only line in prose: the guard reads no path from some of its
    // words, so it lets a write they may allow through and says so, instead
    // of reading the words as paths and refusing a write the line allows.
    id: 'implementer-touch-only-unchecked',
    target: 'tool-result',
    events: ['PreToolUse'],
    when: (input: ClaudeHookInput) => unchecked.has(input),
    message: (input) => {
      const write = unchecked.get(input);
      if (write === undefined)
        throw new Error('message() runs only for an input its when() matched.');
      const { scope, tool, paths } = write;
      return `${AGENT}'s guard let ${tool} ${paths.join(' ')} through unchecked against \`${scope.line}\` (from ${scope.source}). ${readAs(scope)} If the line allows it, say in Open which part; if not, restore it and name the change in Open.`;
    },
  },
];
