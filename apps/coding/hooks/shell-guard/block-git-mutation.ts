#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  readFileSync,
  realpathSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { stdin } from 'node:process';
import { text } from 'node:stream/consumers';

import { claudeCodeRoot } from '@deepagents/trajectory/root';
import type {
  Environment,
  EnvironmentValue,
  ProgramCommand,
  Reached,
  Script,
  ShellVariant,
  UnknownProgramCommand,
  UnwalkedScript,
} from '@zukhruf/shell';
import type { BinaryCmd } from 'sh-syntax/sync';

interface HookInput {
  tool: 'Bash' | 'Monitor';
  command: string;
  cwd: string | null;
}

const CLAUDE = claudeCodeRoot({ ...process.env, HOME: homedir() });
const LOG_PATH = join(CLAUDE, 'hooks', 'block-git-mutation.log');

// Node has the WebAssembly global, but neither @types/node nor the ESNext lib declare its
// functions (the DOM lib does), so the one this file calls is declared here.
declare global {
  namespace WebAssembly {
    function compile(bytes: Uint8Array): Promise<Module>;
  }
}

// The hook's one parser, from the main.wasm that sh-wasm.ts reads (the copy beside the
// bundle, in the bundle). After a failure that breaks its Go runtime it starts a new one
// from this module, so it never looks for the package sh-syntax.
//
// The Bash tool's shell starts from the environment the hook gets, so the walk starts from
// it too, and a name it does not hold is unset. PWD is the hook's own folder, and bash
// sets PWD to the folder it starts in, so it is left out: the walk gives $PWD from the
// command's folder and each cd. HOME is the user's home, which `~` reads.
async function loadWalk() {
  const [{ ShellWalk, ...reader }, { ShellParser }, { wasm }] =
    await Promise.all([
      import('@agent-plugin/shell-traps/walk'),
      import('@zukhruf/shell'),
      import('./sh-wasm.ts'),
    ]);
  const environment: Environment = {
    variables: new Map([
      ...Object.entries(process.env).flatMap(([name, value]) =>
        value === undefined || name === 'PWD'
          ? []
          : [[name, { kind: 'set', value }] as const],
      ),
      ['HOME', { kind: 'set', value: homedir() }],
    ]),
    rest: 'unset',
  };
  const parser = new ShellParser(await WebAssembly.compile(wasm()));
  return { ...reader, walk: new ShellWalk(parser, environment) };
}

// The guard cannot read a command without the walk. A failed static import
// exits 1, which lets the command run; only exit 2 blocks a PreToolUse call.
const [
  { FOLDER_MOVES, commandCwd, statementText, texts, untestedCd, walk },
  { BinCmdOperator },
] = await Promise.all([loadWalk(), import('sh-syntax/sync')]).catch(
  (err: unknown) => {
    logError('shell-walk', err);
    process.stderr.write(
      'Blocked: the git guard hook could not load shell-walk.ts, so it cannot check this command.\n',
    );
    process.exit(2);
  },
);

const READ_ONLY_COMMANDS = new Set([
  'add',
  'apply',
  'blame',
  'cat-file',
  'check-ignore',
  'commit',
  'count-objects',
  'describe',
  'diff',
  'diff-index',
  'diff-tree',
  'clone',
  'fetch',
  'for-each-ref',
  'format-rev',
  // Checks the object store; --lost-found writes only under .git/lost-found.
  'fsck',
  'grep',
  'hash-object',
  'help',
  'init',
  'last-modified',
  'log',
  'ls-files',
  'ls-remote',
  'ls-tree',
  'merge-base',
  'merge-tree',
  'mv',
  'name-rev',
  'patch-id',
  'pull',
  'push',
  'remote',
  'repo',
  'rev-list',
  'rev-parse',
  'rm',
  'shortlog',
  'show',
  'status',
  'stripspace',
  'update-index',
  'url-parse',
  'version',
  'whatchanged',
  // Writes a tree object of the index and moves no ref, as hash-object writes a blob.
  'write-tree',
]);

const READ_ONLY_BRANCH_FLAGS = new Set([
  '-a',
  '-r',
  '-v',
  '-vv',
  '--all',
  '--contains',
  '--list',
  '--merged',
  '--no-contains',
  '--no-merged',
  '--points-at',
  '--remotes',
  '--show-current',
  '--verbose',
]);

const VALUE_TAKING_BRANCH_FLAGS = new Set([
  '--contains',
  '--no-contains',
  '--merged',
  '--no-merged',
  '--points-at',
  '--format',
  '--sort',
]);

// A command whose first word picks a reading or a writing form: `git stash list`
// reads and `git stash pop` writes. `git hook run` runs hooks, which may stage
// files.
const READ_ONLY_SUBCOMMANDS: ReadonlyMap<string, ReadonlySet<string>> = new Map(
  [
    ['stash', new Set(['list', 'show'])],
    ['refs', new Set(['list', 'exists'])],
    ['hook', new Set(['list'])],
    ['worktree', new Set(['list'])],
  ],
);
const READ_ONLY_REFLOG_SUBCOMMANDS = new Set(['show', 'exists']);

const READ_ONLY_CONFIG_FLAGS = new Set([
  '--get',
  '--get-all',
  '--get-regexp',
  '--get-urlmatch',
  '--get-color',
  '--get-colorbool',
  '--list',
  '-l',
]);
const WRITE_CONFIG_FLAGS = new Set([
  '--add',
  '--unset',
  '--unset-all',
  '--replace-all',
  '--rename-section',
  '--remove-section',
  '--edit',
  '-e',
]);

// A declaration, hoisted: logError runs before this line when shell-walk.ts fails to load.
function errorText(err: unknown) {
  return Error.isError(err) ? err.message : String(err);
}

function logError(stage: string, err: unknown) {
  const message = errorText(err);
  try {
    appendFileSync(
      LOG_PATH,
      `${new Date().toISOString()} stage=${stage} error=${message}\n`,
    );
  } catch (logFailure) {
    // A log the hook cannot write must never break the hook, so the failure
    // goes to stderr, beside the error it was to record.
    process.stderr.write(
      `block-git-mutation: cannot write ${LOG_PATH} (${Error.isError(logFailure) ? logFailure.message : String(logFailure)}); stage=${stage} error=${message}\n`,
    );
  }
}

// True when the call pipes into a filter and the next `&&` or `||` after that
// pipeline is `&&`: the pipeline's exit status is the filter's, so the `&&` runs even
// when the call failed. `set -o pipefail` (or zsh's `setopt pipefail`) earlier in the
// same script fixes it.
function pipeHidesFailure(call: ProgramCommand): boolean {
  const pipe = (op: number) =>
    op === BinCmdOperator.Pipe || op === BinCmdOperator.PipeAll;
  let at = call.path.length - 1;
  let piped = false;
  for (; at >= 0; at -= 1) {
    const frame = call.path[at];
    if (frame?.kind !== 'binary' || !pipe(frame.cmd.op)) break;
    piped ||= frame.side === 'x';
  }
  if (!piped) return false;
  // The pipeline is the last part of each `&&` or `||` whose right side holds it.
  for (; at >= 0; at -= 1) {
    const frame = call.path[at];
    if (frame?.kind !== 'binary' || pipe(frame.cmd.op)) return false;
    if (frame.side === 'x') return frame.cmd.op === BinCmdOperator.AndStmt;
  }
  return false;
}

const setsPipefail = (words: readonly string[]) =>
  (words[0] === 'set' || words[0] === 'setopt') &&
  words.some((word) => /pipe_?fail/i.test(word));

// The words before `--`: the ones after it are pathspecs.
function beforeDashes(args: string[]): string[] {
  const at = args.indexOf('--');
  return at === -1 ? args : args.slice(0, at);
}

function skipGitGlobalOptions(tokens: string[], index: number): number {
  let i = index;
  for (let token = tokens[i]; token !== undefined; token = tokens[i]) {
    if (token === '-C' || token === '-c') {
      i += 2;
      continue;
    }

    if (
      token === '--config-env' ||
      token === '--git-dir' ||
      token === '--work-tree' ||
      token === '--namespace' ||
      token === '--exec-path' ||
      token === '--super-prefix'
    ) {
      i += 2;
      continue;
    }

    if (
      token.startsWith('--git-dir=') ||
      token.startsWith('--work-tree=') ||
      token.startsWith('--namespace=') ||
      token.startsWith('--exec-path=') ||
      token.startsWith('--super-prefix=') ||
      token.startsWith('-c')
    ) {
      i += 1;
      continue;
    }

    if (token.startsWith('-')) {
      i += 1;
      continue;
    }

    return i;
  }

  return i;
}

function readOnlyBranch(tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  // With --list (-l), every other word is a pattern to match, not a branch to make.
  const listing = tokens.some((token) => ['--list', '-l'].includes(token));

  const words = tokens.values();
  for (const token of words) {
    if (READ_ONLY_BRANCH_FLAGS.has(token)) {
      if (VALUE_TAKING_BRANCH_FLAGS.has(token)) words.next();
      continue;
    }
    if (token.startsWith('--format=')) continue;
    if (token.startsWith('--sort=')) continue;
    if (token.startsWith('--contains=')) continue;
    if (token.startsWith('--no-contains=')) continue;
    if (token.startsWith('--merged=')) continue;
    if (token.startsWith('--no-merged=')) continue;
    if (token.startsWith('--points-at=')) continue;
    if (listing && (token === '-l' || !token.startsWith('-'))) continue;
    return false;
  }

  return true;
}

// `git branch -u <upstream> [<branch>]`, `--set-upstream-to[=]<upstream>` and
// `--unset-upstream` only change which remote branch a local branch tracks.
// Another flag after it, such as -D or -m, is not an upstream change.
function upstreamBranch(tokens: string[]): boolean {
  const [first, ...rest] = tokens;
  if (first === undefined) return false;
  const upstream =
    first === '-u' ||
    first === '--set-upstream-to' ||
    first === '--unset-upstream' ||
    first.startsWith('--set-upstream-to=');
  return upstream && rest.every((token) => !token.startsWith('-'));
}

// `git <command> --help` and `-h` print the command's help and run nothing.
function helpRequest(tokens: string[]): boolean {
  const first = tokens[0];
  return first !== undefined && ['--help', '-h'].includes(first);
}

// `git commit --amend` replaces the last commit, so it rewrites history. Git
// accepts unique long-option prefixes, so `--am` and `--amen` amend too. Tokens
// after `--` are pathspecs.
function readOnlyCommit(tokens: string[]): boolean {
  for (const token of tokens) {
    if (token === '--') return true;
    if (token.length >= 4 && '--amend'.startsWith(token)) return false;
  }
  return true;
}

// `--no-verify` skips the repo's pre-commit/commit-msg/pre-push hooks, the
// checks the user wants on every commit. On commit `-n` means the same; in a
// short-option cluster an option that takes a value (`-m`, `-F`, `-c`, `-C`,
// `-t`) consumes the rest, so `-mn` is the message "n". On push, `-n` is a dry
// run and stays allowed, and `git commit --dry-run` runs no hook, so it has none
// to skip. Git accepts unique long-option prefixes.
function skipsHooks(subcommand: string, args: string[]): boolean {
  const options = beforeDashes(args);
  if (subcommand === 'commit' && isDryRun(args)) return false;
  for (const token of options) {
    if (token.length >= '--no-v'.length && '--no-verify'.startsWith(token))
      return true;
    if (subcommand !== 'commit' || !/^-[a-z]+$/i.test(token)) continue;
    for (const letter of token.slice(1)) {
      if ('mFcCt'.includes(letter)) break;
      if (letter === 'n') return true;
    }
  }
  return false;
}

// Config set for one command can turn off a hook that a commit or push runs:
// core.hooksPath points git at another hook folder, hook.<name>.enabled and
// hook.<event>.enabled switch hooks off (git 2.54 and 2.98), and
// hook.<name>.command or hook.<name>.event replaces or clears a configured hook,
// such as the push-guard hook of ~/.gitconfig. Git takes that config from -c,
// --config-env, GIT_CONFIG_PARAMETERS and GIT_CONFIG_KEY_<n> (git-config(1)).
// Two forms stay open: a hook under a new name, which adds a hook (agents probe
// hooks in scratch repos this way), and `-c core.hooksPath=<folder>` for a
// folder of the repo that holds the command's hook, as agents turned on a repo's
// hook folder before its prepare script had set it (deepagents, blackboard).
const HOOK_SWITCH = /^hook\..+\.enabled$/i;
const HOOK_DEFINITION = /^hook\.(.+)\.(?:command|event)$/i;
const COMMAND_HOOKS: Readonly<Record<string, readonly string[]>> = {
  commit: ['pre-commit', 'commit-msg'],
  push: ['pre-push'],
};

function changesHooks(
  environment: Environment,
  subcommand: string,
  options: string[],
  cwd: string,
  folder: string | null,
): boolean {
  // A value the hook cannot read (`GIT_CONFIG_PARAMETERS=$P`) may set either; an unset
  // name sets neither.
  if (
    environment.variables
      .entries()
      .some(
        ([name, value]) =>
          /^GIT_CONFIG_(?:KEY_\d+|PARAMETERS)$/.test(name) &&
          value.kind !== 'unset' &&
          (value.kind !== 'set' ||
            /core\.hookspath|\bhook\./i.test(value.value)),
      )
  )
    return true;
  let configured: Set<string> | undefined;
  const words = options.values();
  for (const option of words) {
    const fromEnvironment = option.startsWith('--config-env');
    let setting: string | undefined;
    if (option === '-c' || option === '--config-env') {
      setting = words.next().value;
    } else if (option.startsWith('--config-env=')) {
      setting = option.slice('--config-env='.length);
    } else if (option.startsWith('-c')) {
      setting = option.slice(2);
    }
    if (setting === undefined) continue;
    const [key = '', ...value] = setting.split('=');
    if (HOOK_SWITCH.test(key)) return true;
    const defined = HOOK_DEFINITION.exec(key)?.[1];
    if (defined !== undefined) {
      configured ??= configuredHooks(options, cwd);
      if (configured === undefined || configured.has(defined)) return true;
      continue;
    }
    if (key.toLowerCase() !== 'core.hookspath') continue;
    if (
      fromEnvironment ||
      !repoHookFolder(
        COMMAND_HOOKS[subcommand] ?? [],
        options,
        folder,
        value.join('='),
      )
    )
      return true;
  }
  return false;
}

// The command's own -C, --git-dir and --work-tree, with ~ expanded after -C, and
// without its -c and --config-env settings, so git reads the config that the
// repo and the user's files hold.
function gitLocation(globalOptions: string[]): string[] {
  const location: string[] = [];
  const words = globalOptions.entries();
  for (const [i, option] of words) {
    if (option === '-c' || option === '--config-env') words.next();
    else if (option.startsWith('-c') || option.startsWith('--config-env='))
      continue;
    else if (globalOptions[i - 1] === '-C')
      location.push(option.replace(/^~(?=\/|$)/, homedir()));
    else location.push(option);
  }
  return location;
}

// The names of the hooks that config defines for the command's repo, global
// ones included. undefined when git cannot read that config. A cd in the command
// is not followed: the global hooks are the same in every repo, and no repo of
// the user defines hooks in its own config.
function configuredHooks(
  globalOptions: string[],
  cwd: string,
): Set<string> | undefined {
  const { status, stdout } = spawnSync(
    'git',
    [
      ...gitLocation(globalOptions),
      'config',
      '--name-only',
      '--get-regexp',
      '^hook\\.',
    ],
    { cwd, encoding: 'utf8' },
  );
  // git config exits 1 when no key matches.
  if (status !== 0 && status !== 1) return undefined;
  return new Set(
    stdout
      .split('\n')
      .flatMap((name) => /^hook\.(.+)\.[^.]+$/.exec(name)?.[1] ?? []),
  );
}

// Git reads a relative core.hooksPath from the top of the work tree
// (githooks(5)), so the hook asks git for that top from the folder git runs in, with
// the command's own -C, --git-dir and --work-tree. `folder` is null when the hook does
// not know that folder (a cd to an unknown path, pushd, popd, a function that moves) or
// GIT_DIR or GIT_WORK_TREE moves git to another repo.
function repoHookFolder(
  hooks: readonly string[],
  globalOptions: string[],
  folder: string | null,
  hooksPath: string,
): boolean {
  if (folder === null) return false;
  if (!hooksPath || isAbsolute(hooksPath) || /^~|[$`]/.test(hooksPath))
    return false;
  const top = spawnSync(
    'git',
    [...gitLocation(globalOptions), 'rev-parse', '--show-toplevel'],
    { cwd: folder, encoding: 'utf8' },
  );
  if (top.status !== 0) return false;
  try {
    const root = realpathSync(top.stdout.trim());
    const hookFolder = realpathSync(resolve(root, hooksPath));
    const inside = relative(root, hookFolder);
    if (inside.startsWith('..') || isAbsolute(inside)) return false;
    return hooks.some((hook) => existsSync(join(hookFolder, hook)));
  } catch (error) {
    // A folder that does not exist, or that the hook cannot read, holds no hook
    // that git runs.
    if (UNREADABLE_FILE.has(errorCode(error))) return false;
    throw error;
  }
}

// The user's repos carry no attribution trailer: ~/.claude/settings.json sets
// attribution.commit to "", and once in history a trailer can only be removed by
// rewriting it. The message comes inline (-m), from a heredoc on `-F -` (both
// in the command text), or from a file named by -F/--file. A relative file is
// read from the session's working directory; a `cd` earlier in the same command
// is not followed.
const TRAILER = /\b(?:co-authored-by|claude-session)\s*:/i;
const UNREADABLE_FILE: ReadonlySet<unknown> = new Set([
  'ENOENT',
  'ENOTDIR',
  'EISDIR',
  'EACCES',
  'EPERM',
]);

function errorCode(error: unknown): unknown {
  return Error.isError(error) && 'code' in error ? error.code : undefined;
}

function carriesTrailer(command: string, args: string[], cwd: string): boolean {
  if (TRAILER.test(command)) return true;
  for (const [i, token] of args.entries()) {
    const file =
      token === '-F' || token === '--file'
        ? args[i + 1]
        : token.startsWith('--file=')
          ? token.slice('--file='.length)
          : token.startsWith('-F') && token.length > 2
            ? token.slice(2)
            : undefined;
    if (file === undefined || file === '' || file === '-') continue;
    try {
      if (TRAILER.test(readFileSync(resolve(cwd, file), 'utf8'))) return true;
    } catch (error) {
      // A file the hook cannot read is git's to report.
      if (!UNREADABLE_FILE.has(errorCode(error))) throw error;
    }
  }
  return false;
}

// The index a git command uses: GIT_INDEX_FILE in the environment git starts with (an
// earlier export, then its own assignments and env wrapper), undefined for none. It is
// private unless it is the checkout's own .git/index, which every session shares. A value
// the hook cannot read (`GIT_INDEX_FILE=$I`, null) counts as private.
function isPrivateIndex(index: string): boolean {
  const path = index.replace(/\/+$/, '');
  return path !== '' && !path.endsWith('.git/index');
}

// What a command's environment gives a variable: a name it does not hold is its rest, set or
// not where the rest is unknown.
const variable = (environment: Environment, name: string): EnvironmentValue =>
  environment.variables.get(name) ??
  (environment.rest === 'unset' ? { kind: 'unset' } : { kind: 'maybe-unset' });

// Whether git uses an index of its own. A value the hook cannot read (`GIT_INDEX_FILE=$I`)
// counts as private, as agents name their own index that way; a name that may be unset may
// leave git on the shared .git/index, and an unset one does (`env -u GIT_INDEX_FILE`).
function usesPrivateIndex(environment: Environment): boolean {
  const index = variable(environment, 'GIT_INDEX_FILE');
  if (index.kind === 'set') return isPrivateIndex(index.value);
  return index.kind === 'unknown';
}

// Whether GIT_DIR or GIT_WORK_TREE may move git to a repo other than the one of its folder:
// each that is not surely unset may.
const movesRepository = (environment: Environment) =>
  ['GIT_DIR', 'GIT_WORK_TREE'].some(
    (name) => variable(environment, name).kind !== 'unset',
  );

// `GIT_INDEX_FILE=<private> git read-tree <tree>` fills an index that the shared
// checkout does not use: that is how a session commits only its own hunks of a
// file a peer also edits. The shared index and -u, which also rewrites the
// working tree, stay blocked.
function privateIndexReadTree(isPrivate: boolean, args: string[]): boolean {
  return (
    isPrivate && !args.some((token) => /^-[A-Za-tv-z]*u[A-Za-z]*$/.test(token))
  );
}

// The paths a command names: bare words and every word after `--`. Options and
// option values are not paths.
function namedPaths(args: string[], valueOptions: Set<string>): string[] {
  const paths: string[] = [];
  let afterDashes = false;
  const words = args.values();
  for (const token of words) {
    if (afterDashes) {
      paths.push(token);
      continue;
    }
    if (token === '--') {
      afterDashes = true;
      continue;
    }
    if (valueOptions.has(token)) {
      words.next();
      continue;
    }
    if (/^-[a-z]+$/i.test(token)) {
      const letters = token.slice(1);
      const valueAt = letters
        .split('')
        .findIndex((letter) => valueOptions.has(`-${letter}`));
      if (valueAt === letters.length - 1) words.next();
      continue;
    }
    if (token.startsWith('-')) continue;
    paths.push(token);
  }
  return paths;
}

// A commit with paths makes git build a temporary index from HEAD plus those
// paths (`--only` is the default with paths), so whatever else is staged stays
// out. A commit with no paths, or with -a/--all or -i/--include, takes what the
// index holds, another session's entries too.
const COMMIT_VALUE_OPTIONS = new Set([
  '-m',
  '-F',
  '-c',
  '-C',
  '-t',
  '--message',
  '--file',
  '--reuse-message',
  '--reedit-message',
  '--template',
  '--author',
  '--date',
  '--cleanup',
  '--fixup',
  '--squash',
  '--trailer',
]);

function commitScope(args: string[]): { wholeIndex: boolean; paths: string[] } {
  const options = beforeDashes(args);
  const pathspecFile = options.some((token) =>
    token.startsWith('--pathspec-from-file'),
  );
  const all = options.some(
    (token) =>
      token === '--all' ||
      (/^-[a-z]+$/i.test(token) && /^-[^mFcCt]*a/.test(token)),
  );
  const include = options.some(
    (token) =>
      (token.length >= '--inc'.length && '--include'.startsWith(token)) ||
      (/^-[a-z]+$/i.test(token) && /^-[^mFcCt]*i/.test(token)),
  );
  const paths = namedPaths(
    args.filter((token) => !token.startsWith('--pathspec-from-file')),
    COMMIT_VALUE_OPTIONS,
  );
  return {
    wholeIndex: all || include || (paths.length === 0 && !pathspecFile),
    paths,
  };
}

function isDryRun(args: string[]): boolean {
  const options = beforeDashes(args);
  return options.some(
    (token) => token.length >= '--dr'.length && '--dry-run'.startsWith(token),
  );
}

// The file that `--output` names, before `--`: a diff or log writes its text there, a
// ref or the index included.
function outputFile(args: string[]): string | undefined {
  const options = beforeDashes(args);
  const at = options.indexOf('--output');
  if (at >= 0) return options[at + 1] ?? '';
  return options
    .find((arg) => arg.startsWith('--output='))
    ?.slice('--output='.length);
}

// Whether a path is inside a .git folder, where the refs, the index and the hooks are.
function insideGitFolder(path: string, cwd: string): boolean {
  return resolve(cwd, path.replace(/^~(?=\/|$)/, homedir()))
    .split('/')
    .includes('.git');
}

// A path is committed when a commit names it or a folder that holds it.
function covers(commitPaths: string[], path: string): boolean {
  return commitPaths.some(
    (commitPath) =>
      commitPath === path ||
      commitPath === '.' ||
      path.startsWith(`${commitPath.replace(/\/+$/, '')}/`),
  );
}

// `git diff --cached -R -- <paths> | git apply --cached` sets those entries of
// the shared index back to HEAD after a private-index commit, the resync that
// AGENTS.md prescribes; `env -u GIT_INDEX_FILE` in front of the apply names the shared
// index after an export. Each such diff is the left side of the pipe it feeds.
function resyncDiff(subcommand: string, args: string[]): boolean {
  const options = beforeDashes(args);
  return (
    subcommand === 'diff' &&
    options.some((arg) => arg === '--cached' || arg === '--staged') &&
    options.includes('-R')
  );
}

// The pipe whose right side holds the call, or undefined.
function pipeInto(
  call: ProgramCommand,
  side: 'x' | 'y',
): BinaryCmd | undefined {
  const frame = call.path.at(-1);
  return frame?.kind === 'binary' &&
    frame.side === side &&
    (frame.cmd.op === BinCmdOperator.Pipe ||
      frame.cmd.op === BinCmdOperator.PipeAll)
    ? frame.cmd
    : undefined;
}

// `git clone <source>` copies a checkout when the source is a local folder that
// holds a working tree (a `.git` folder) or a URL of the repository that a remote
// of the session's checkout names, and when --reference or --reference-if-able
// borrows the objects of a checkout. A bare repository is not a checkout, and a
// variable names nothing the hook can read. The session's checkout is the one at
// its cwd: a `cd` earlier in the same command is not followed, and a checkout
// elsewhere on the machine is not looked for, because that would scan the disk
// on every clone.
const CLONE_VALUE_OPTIONS = new Set([
  '-b',
  '--branch',
  '-o',
  '--origin',
  '-c',
  '--config',
  '--depth',
  '--reference',
  '--reference-if-able',
  '--separate-git-dir',
  '-u',
  '--upload-pack',
  '-j',
  '--jobs',
  '--filter',
  '--template',
  '--shallow-since',
  '--shallow-exclude',
  '--server-option',
  '--bundle-uri',
]);

function clonesCheckout(args: string[], cwd: string): boolean {
  const [source] = namedPaths(args, CLONE_VALUE_OPTIONS);
  const repository = source === undefined ? undefined : repositoryOf(source);
  if (repository !== undefined && remoteRepositories(cwd).has(repository))
    return true;
  const folders = args.flatMap((token, at) => {
    const reference = /^--reference(?:-if-able)?(?:=(.*))?$/.exec(token);
    if (reference === null) return [];
    const folder = reference[1] ?? args[at + 1];
    return folder === undefined || folder === '' ? [] : [folder];
  });
  if (source !== undefined && source !== '' && repository === undefined)
    folders.push(source.replace(/^file:\/\//, ''));
  return folders.some((folder) =>
    existsSync(
      join(resolve(cwd, folder.replace(/^~(?=\/|$)/, homedir())), '.git'),
    ),
  );
}

// cp -r/-R/-a, rsync, ditto and tar -c copy a whole tree. A copy whose source is
// a checkout (a folder that holds `.git`) is another copy of the repo, which
// CLAUDE.md forbids as it forbids a clone (#7216). A file, a subfolder, a copy
// between other folders and an extract stay open. tar resolves its sources
// against the last -C folder, and the operand after its f flag names the archive.
const TREE_COPIERS = new Set(['cp', 'rsync', 'ditto', 'tar']);

function isCheckout(folder: string): boolean {
  return existsSync(join(folder.replace(/\/+$/, ''), '.git'));
}

// `git archive` of a commit is a read-only snapshot (Ezz 2026-12-04, #7216):
// it may go to a pipe or a scratch file, never into a checkout. The archive's
// file is its -o/--output value; with none it goes to stdout.
function archivesIntoCheckout(args: string[], cwd: string): boolean {
  const at = args.findIndex((arg) => arg === '-o' || arg === '--output');
  const output =
    at >= 0
      ? args[at + 1]
      : args
          .find((arg) => arg.startsWith('--output='))
          ?.slice('--output='.length);
  if (output === undefined) return false;
  let folder = dirname(resolve(cwd, output.replace(/^~(?=\/|$)/, homedir())));
  for (;;) {
    if (isCheckout(folder)) return true;
    const parent = dirname(folder);
    if (parent === folder) return false;
    folder = parent;
  }
}

function copiesCheckout(tokens: string[], cwd: string): string | undefined {
  const name = tokens[0]?.split('/').at(-1);
  if (name === undefined || !TREE_COPIERS.has(name)) return undefined;
  const args = tokens.slice(1);
  const at = (path: string, base: string) =>
    resolve(base, path.replace(/^~(?=\/|$)/, homedir()));
  if (name === 'tar') {
    const bundles = args.filter(
      (arg) => /^-?[a-z]+$/i.test(arg) && !arg.startsWith('--'),
    );
    const creates =
      args.includes('--create') ||
      bundles.some(
        (arg, i) => (i === 0 || arg.startsWith('-')) && arg.includes('c'),
      );
    if (!creates) return undefined;
    let base = cwd;
    const sources: string[] = [];
    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i] ?? '';
      if (arg === '-C' || arg === '--directory')
        base = at(args[(i += 1)] ?? '', cwd);
      else if (/^-?[A-Za-eg-z]*f[A-Za-z]*$/.test(arg) && !arg.startsWith('--'))
        i += 1;
      else if (!arg.startsWith('-')) sources.push(at(arg, base));
    }
    return sources.some(isCheckout) ? name : undefined;
  }
  // rsync --files-from copies only the files it lists, not the tree.
  if (name === 'rsync' && args.some((arg) => arg.startsWith('--files-from')))
    return undefined;
  if (name === 'cp' && !args.some((arg) => /^-[A-Za-z]*[rRa]/.test(arg)))
    return undefined;
  const operands = args.filter((arg) => !arg.startsWith('-'));
  return operands.slice(0, -1).some((source) => isCheckout(at(source, cwd)))
    ? name
    : undefined;
}

// The repository that a clone URL names, as `host/path` in lower case, so that
// `https://github.com/O/R.git`, `ssh://git@github.com/O/R` and `git@github.com:O/R`
// compare equal. Git reads a source with `://` as a URL, one with a colon before
// any slash as scp-like `[user@]host:path`, and any other as a local path; a
// file:// URL names a local folder, not a host.
function repositoryOf(source: string): string | undefined {
  let host: string | undefined;
  let path: string | undefined;
  if (source.includes('://')) {
    if (!URL.canParse(source)) return undefined;
    const url = new URL(source);
    if (url.protocol === 'file:') return undefined;
    [host, path] = [url.hostname, url.pathname];
  } else {
    [, host, path] = /^(?:[^@/:]*@)?([^/:]+):(.*)$/.exec(source) ?? [];
  }
  const repository = path
    ?.replace(/\/+$/, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+/, '');
  if (host === undefined || host === '') return undefined;
  if (repository === undefined || repository === '') return undefined;
  return `${host}/${repository}`.toLowerCase();
}

// What git prints for a question, or null when git cannot start: @types/node leaves that
// null out of the type of `stdout`.
function gitAnswer(args: string[]): string | null {
  return spawnSync('git', args, { encoding: 'utf8' }).stdout;
}

// The repositories that the remotes of the checkout at `cwd` name. Outside a
// repository `git remote -v` exits 128 and prints nothing on stdout.
function remoteRepositories(cwd: string): Set<string> {
  return new Set(
    (gitAnswer(['-C', cwd, 'remote', '-v']) ?? '')
      .split('\n')
      .flatMap((line) => repositoryOf(line.split(/\s+/)[1] ?? '') ?? []),
  );
}

// A tag in a real repo publishes a release, so `git tag` stays refused there. Ezz
// allowed it on 2026-11-20 in a throwaway `git init` repo under a session
// scratchpad (/tmp/claude-<uid>/<project>/<session>/scratchpad) or ~/.claude/scratch,
// when every remote is a bare repo in such a folder: a test that arranges a tag then
// runs locally. The repo is the one at the folder git runs in (after each cd the
// hook can follow), or the one -C names from there. An unknown folder (null: a cd to
// an unknown path, pushd, popd, GIT_DIR or GIT_WORK_TREE), --git-dir, --work-tree or a
// variable in -C can move git to a repo the hook does not read, so each one keeps the
// tag refused.
function inThrowawayFolder(path: string): boolean {
  // Windows has no user id, and no /tmp.
  const uid = process.getuid?.();
  if (uid === undefined) return false;
  try {
    const real = realpathSync(path);
    const inside = (root: string, rest: RegExp) => {
      const rel = relative(realpathSync(root), real);
      return !rel.startsWith('..') && !isAbsolute(rel) && rest.test(rel);
    };
    return (
      inside(
        join('/tmp', `claude-${uid}`),
        /^[^/]+\/[^/]+\/scratchpad(?:\/|$)/,
      ) || inside(join(CLAUDE, 'scratch'), /^[^/]/)
    );
  } catch {
    return false;
  }
}

function isBareRepository(path: string): boolean {
  const answer = gitAnswer(['-C', path, 'rev-parse', '--is-bare-repository']);
  return answer?.trim() === 'true';
}

function throwawayRepository(
  globalOptions: string[],
  start: string | null,
): boolean {
  if (start === null) return false;
  let folder = start;
  for (let i = 0; i < globalOptions.length; i += 1) {
    const option = globalOptions[i] ?? '';
    if (/^--(?:git-dir|work-tree)(?:=|$)/.test(option)) return false;
    if (option !== '-C') continue;
    const target = globalOptions[i + 1] ?? '';
    if (/[$`]/.test(target)) return false;
    folder = resolve(folder, target.replace(/^~(?=\/|$)/, homedir()));
    i += 1;
  }
  const toplevel = spawnSync(
    'git',
    ['-C', folder, 'rev-parse', '--show-toplevel'],
    { encoding: 'utf8' },
  );
  if (toplevel.status !== 0 || !inThrowawayFolder(toplevel.stdout.trim()))
    return false;
  const { stdout, status } = spawnSync('git', ['-C', folder, 'remote', '-v'], {
    encoding: 'utf8',
  });
  if (status !== 0) return false;
  return stdout
    .split('\n')
    .filter(Boolean)
    .every((line) => {
      const url = line.split(/\s+/)[1] ?? '';
      if (repositoryOf(url) !== undefined) return false;
      const remote = resolve(folder, url.replace(/^file:\/\//, ''));
      return inThrowawayFolder(remote) && isBareRepository(remote);
    });
}

// `git symbolic-ref [-q] [--short] <name>` prints the ref that <name> points to. A
// second operand points it elsewhere, and -d or --delete deletes it.
function readOnlySymbolicRef(args: string[]): boolean {
  const [name, ...more] = args.filter(
    (arg) =>
      !['-q', '--quiet', '--short', '--no-recurse', '--recurse'].includes(arg),
  );
  return name !== undefined && more.length === 0 && !name.startsWith('-');
}

// `git tag` lists tags when it has no operand (bare, or with only `--sort`, `--format`,
// `-n`, `--column`…), and in list mode: `-l`, `--list`, and the filters `--contains`,
// `--no-contains`, `--points-at`, `--merged` and `--no-merged`, where an operand is a
// pattern. An operand without a list option makes a tag, and any other option (-d, -a,
// -s, -f, -m, -F…) writes.
const TAG_LIST_OPTIONS = new Set([
  '-l',
  '--list',
  '--contains',
  '--no-contains',
  '--points-at',
  '--merged',
  '--no-merged',
]);
const TAG_LIST_MODIFIERS = new Set([
  '--sort',
  '--format',
  '-i',
  '--ignore-case',
  '--column',
  '--no-column',
  '--color',
  '--no-color',
]);

function readOnlyTag(args: string[]): boolean {
  const option = (arg: string) => arg.replace(/=.*/s, '');
  // -n<N> prints N lines of each annotation and implies --list (git-tag(1)).
  const lists = (arg: string) =>
    TAG_LIST_OPTIONS.has(option(arg)) || /^-n\d*$/.test(arg);
  const modifies = (arg: string) => TAG_LIST_MODIFIERS.has(option(arg));
  if (!args.every((arg) => !arg.startsWith('-') || lists(arg) || modifies(arg)))
    return false;
  return args.some(lists) || args.every((arg) => arg.startsWith('-'));
}

function readOnlyReflog(tokens: string[]): boolean {
  const first = tokens[0];
  if (first === undefined) return true;
  if (first.startsWith('-')) return true;
  return READ_ONLY_REFLOG_SUBCOMMANDS.has(first);
}

// `git interpret-trailers --parse` only reads a message (stdin or files) and
// prints its trailers. `--in-place` writes the files back, and a form without
// `--parse` adds trailers, so only the reading form is inspection.
function readOnlyInterpretTrailers(args: string[]): boolean {
  return args.includes('--parse') && !args.includes('--in-place');
}

// `git config` reads (--get*/--list/-l, or `git config <key>` with no value) are
// inspection; only writes (`git config <key> <value>`, --add/--unset/--edit/...)
// mutate state.
function readOnlyConfig(args: string[]): boolean {
  for (const tok of args) {
    if (WRITE_CONFIG_FLAGS.has(tok)) return false;
  }
  for (const tok of args) {
    if (READ_ONLY_CONFIG_FLAGS.has(tok) || tok.startsWith('--get')) return true;
  }
  const positional = args.filter((tok) => !tok.startsWith('-'));
  return positional.length <= 1;
}

// `git config [<scope>] core.hooksPath <folder>` tells git where the hooks are, as a
// prepare script does: allowed when the folder is inside the repo git runs in and holds
// a hook that a commit or push runs, the test `-c core.hooksPath=` gets. `--unset core.hooksPath` is
// allowed. A scope is --local, --global, --system, --worktree or --file <file>.
const CONFIG_SCOPES = new Set([
  '--local',
  '--global',
  '--system',
  '--worktree',
]);

function hooksPathConfig(
  tokens: string[],
  globalOptions: string[],
  folder: string | null,
): boolean {
  const fileOption = (token: string | undefined) =>
    token === '--file' || token === '-f';
  const args = tokens.filter(
    (token, i) =>
      !CONFIG_SCOPES.has(token) &&
      !token.startsWith('--file=') &&
      !fileOption(token) &&
      !fileOption(tokens[i - 1]),
  );
  const unset = args[0] === '--unset';
  const [key, ...values] = unset ? args.slice(1) : args;
  if (key?.toLowerCase() !== 'core.hookspath') return false;
  if (values.some((token) => token.startsWith('-'))) return false;
  if (unset) return values.length === 0;
  // --global, --system and --file set it beyond this repo, for repos whose hooks the
  // test never reads, so only a repo-local set may pass it.
  const beyondRepo = tokens.some(
    (token) =>
      token === '--global' ||
      token === '--system' ||
      token.startsWith('--file=') ||
      fileOption(token),
  );
  const [hooksPath, ...more] = values;
  return (
    !beyondRepo &&
    hooksPath !== undefined &&
    more.length === 0 &&
    repoHookFolder(
      Object.values(COMMAND_HOOKS).flat(),
      globalOptions,
      folder,
      hooksPath,
    )
  );
}

// A node or python script hands git to a process call, so the Bash command shows
// only the script's source. These are the flags that run a script given inline.
// A Map, so that a word such as `constructor` names no flags.
const SCRIPT_FLAGS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['node', new Set(['-e', '--eval', '-p', '--print'])],
  ['bun', new Set(['-e', '--eval', '-p', '--print'])],
  ['deno', new Set(['eval'])],
  ['python', new Set(['-c'])],
  ['python3', new Set(['-c'])],
]);

// The inline scripts of a command: `node -e '<script>'`, `python3 -c '<script>'`.
function inlineScripts(words: string[]): string[] {
  const scripts: string[] = [];
  for (const [i, word] of words.entries()) {
    const flags = SCRIPT_FLAGS.get(word.split('/').pop() ?? '');
    if (!flags) continue;
    const after = words.slice(i + 1);
    const at = after.findIndex(
      (option) => flags.has(option) || !option.startsWith('-'),
    );
    const flag = after[at];
    const script = after[at + 1];
    if (flag !== undefined && flags.has(flag) && script !== undefined)
      scripts.push(script);
  }
  return scripts;
}

// The interpreters whose script a heredoc can feed on stdin: `node <<'EOF' … EOF`.
const STDIN_INTERPRETERS = new Set([
  'node',
  'bun',
  'deno',
  'tsx',
  'python',
  'python3',
]);

// A list item the hook cannot read: a variable, an f-string, a call.
const UNREAD = '<expr>';

// The items of an argument list, in order. An unread item keeps its place, so
// `['git', '-C', root, 'show', …]` is `git -C <expr> show …`.
function listItems(text: string): string[] {
  const item =
    /(?:\s*([a-z]{0,2})(['"`])((?:\\.|(?!\2)[^\\])*)\2\s*|(?:[^,(]|\([^)]*\))+)(?:,|$)/gi;
  return [...text.matchAll(item)]
    .filter((match) => match[0].trim() !== '')
    .map(([, prefix, , body]) =>
      prefix !== undefined && body !== undefined && !/f/i.test(prefix)
        ? body
        : UNREAD,
    );
}

// Which characters of a script are inside a string literal: '…', "…", `…`, and
// Python's '''…''' and """…""". A one-line quote ends at the line's end, so an
// apostrophe in a comment ("don't") cannot hide the code after it.
function stringMask(script: string): boolean[] {
  const inside = new Array<boolean>(script.length).fill(false);
  let i = 0;
  while (i < script.length) {
    const quote = script[i];
    if (quote !== "'" && quote !== '"' && quote !== '`') {
      i += 1;
      continue;
    }
    const close =
      quote !== '`' && script.startsWith(quote.repeat(3), i)
        ? quote.repeat(3)
        : quote;
    const multiline = close.length === 3 || quote === '`';
    let j = i + close.length;
    while (j < script.length && !script.startsWith(close, j)) {
      if (!multiline && script[j] === '\n') break;
      j += script[j] === '\\' ? 2 : 1;
    }
    const end = Math.min(
      j + (script.startsWith(close, j) ? close.length : 0),
      script.length,
    );
    inside.fill(true, i, end);
    i = Math.max(end, i + 1);
  }
  return inside;
}

// A git command that a script runs: a string, which a shell reads, or the words of
// an argument list, which go to git as they are.
type ScriptCommand =
  { kind: 'shell'; text: string } | { kind: 'words'; words: string[] };

// The command a string literal of a script hands to the shell: its escapes decoded, and
// each ${…} of a JavaScript template literal a value the hook cannot read.
function shellText(quote: string, body: string): string {
  const text = quote === '`' ? body.replaceAll(/\$\{[^}]*\}/g, '$expr') : body;
  return text.replaceAll(/\\(.)/gs, (_, ch: string) => {
    if (ch === 'n') return '\n';
    if (ch === 't') return '\t';
    return ch;
  });
}

// The git commands a script runs: the string or argument list it passes to a
// process call (execSync, execFileSync, spawnSync, os.system, subprocess.run…).
// A string that only mentions git (a log line) is not passed to one, and a call
// inside a string literal (a Python script that writes JS source) is text the
// script does not run, so neither is a command.
function scriptGitCommands(script: string): ScriptCommand[] {
  const commands: ScriptCommand[] = [];
  const inside = stringMask(script);
  const call =
    /\b(?:execSync|exec|execFileSync|execFile|spawnSync|spawn|system|run|call|check_call|check_output|getoutput|Popen)\s*\(\s*/g;
  for (const match of script.matchAll(call)) {
    if (inside[match.index]) continue;
    const rest = script.slice(match.index + match[0].length);
    const [string, quote, body] =
      rest.match(/^(['"`])((?:\\.|(?!\1)[^\\])*)\1/) ?? [];
    if (string !== undefined && quote !== undefined && body !== undefined) {
      if (body === 'git') {
        const list = rest.slice(string.length).match(/^\s*,\s*\[([^\]]*)\]/);
        commands.push({
          kind: 'words',
          words: ['git', ...listItems(list?.[1] ?? '')],
        });
      } else if (/^git\s/.test(body)) {
        commands.push({ kind: 'shell', text: shellText(quote, body) });
      }
      continue;
    }
    const list = rest.match(/^\[([^\]]*)\]/)?.[1];
    if (list !== undefined) {
      const items = listItems(list);
      if (items[0] === 'git') commands.push({ kind: 'words', words: items });
    }
  }
  return commands;
}

// Why a git command is blocked; each reason has its own explanation.
type Reason =
  | 'guard'
  | 'shared-index'
  | 'whole-index'
  | 'checkout-clone'
  | 'checkout-copy'
  | 'piped-commit'
  // A shell command that a node or python script runs holds an item the walk did not
  // read (D5); the subcommand is the command that holds it.
  | `unwalked-${UnwalkedScript['reason'] | 'unknown-program'}`;

interface Blocked {
  subcommand: string;
  reason: Reason;
  // The `cd X || exit` the refusal asks for, when the git command would pass in the folder
  // of an untested `cd X` before it.
  hint?: string;
}

interface GitCall {
  globalOptions: string[];
  subcommand: string;
  args: string[];
}

// `git` is a git command only when it is the command word: the walk's program, past the
// wrappers it takes off. If the command is something else (type git, which git, echo "use
// git", man git), `git` is just an argument and must NOT be treated as a mutation.
function gitCall(tokens: string[]): GitCall | null {
  const program = tokens[0];
  if (program !== 'git' && !program?.endsWith('/git')) return null;
  const subcommandIndex = skipGitGlobalOptions(tokens, 1);
  const subcommand = tokens[subcommandIndex];
  if (subcommand === undefined || subcommand === UNREAD) return null;
  return {
    globalOptions: tokens.slice(1, subcommandIndex),
    subcommand,
    args: tokens.slice(subcommandIndex + 1),
  };
}

// A git command with what its judgement reads beyond its words: whether it uses a
// private index, whether a pipe hides its exit status, the text of the script it
// stands in (the Bash command, a nested shell's script or a process call's string), and
// its folder.
interface GitRun extends GitCall {
  isPrivate: boolean;
  piped: boolean;
  // The environment git starts with.
  environment: Environment;
  // Whether a `git diff --cached -R` pipes into it.
  resync: boolean;
  script: string;
  // The folder git runs in, or null when the hook does not know it: a cd to an unknown
  // path, pushd, popd, a `cd X;` that may fail, or GIT_DIR or GIT_WORK_TREE in its
  // environment.
  folder: string | null;
  // When the folder is unknown only because a `cd X;` before git may fail: X, and the
  // `cd X || exit` a refusal that would pass in X asks for.
  untestedCd: { folder: string; hint: string } | null;
}

// What the walk found at a call, in the order the calls run: a git command, judged
// once the walk has seen the commands after it, or what is blocked already.
type Found = GitRun | Blocked[];

const STAGING_COMMANDS = new Set(['add', 'rm', 'mv']);

// `git add -n`, `git rm -n` and `git mv -n` (--dry-run) only list what they
// would stage.
function stagesNothing(args: string[]): boolean {
  const options = beforeDashes(args);
  return options.some(
    (token) => token === '--dry-run' || /^-[A-Za-mo-z]*n[A-Za-z]*$/.test(token),
  );
}

// The environment of a git command that a process call starts with its words: the hook
// reads none of it.
const NO_ENVIRONMENT: Environment = { variables: new Map(), rest: 'unset' };

// A shell on another machine: the line does not say its environment.
const REMOTE_ENVIRONMENT: Environment = {
  variables: new Map(),
  rest: 'unknown',
};

// The git commands of the scripts a call runs in another language: a node or python
// script given inline or on a heredoc. The walk reads every shell script.
async function interpreterBlocks(
  call: ProgramCommand,
  words: string[],
  cwd: string,
  depth: number,
): Promise<Blocked[]> {
  const commands: { command: ScriptCommand; script: string }[] = [];
  for (const script of inlineScripts(words))
    for (const command of scriptGitCommands(script))
      commands.push({ command, script });
  if (
    call.stdin !== null &&
    words.some((word) => STDIN_INTERPRETERS.has(word.split('/').at(-1) ?? ''))
  )
    for (const command of scriptGitCommands(call.stdin))
      commands.push({ command, script: call.stdin });
  const blocked: Blocked[] = [];
  for (const { command, script } of commands) {
    // A process call runs git in the shell's folder, unless the script gives it a cwd of
    // its own (`execSync('git …', { cwd })`), a folder the hook does not read.
    const folder = /\bcwd\b/.test(script) ? null : commandCwd(call);
    if (command.kind === 'shell') {
      blocked.push(
        ...(await blockedGitCommands(
          command.text,
          'bash',
          cwd,
          folder,
          depth + 1,
        )),
      );
      continue;
    }
    const git = gitCall(command.words);
    if (git)
      blocked.push(
        ...judge(
          [
            {
              ...git,
              isPrivate: false,
              piped: false,
              environment: NO_ENVIRONMENT,
              resync: false,
              script: command.words.join(' '),
              folder,
              untestedCd: null,
            },
          ],
          cwd,
        ),
      );
  }
  return blocked;
}

// What the guard found in a script: the git commands the rules block; the first item the
// walk did not read, which may run any git command (D5); or the parser's failure.
type GitWalk =
  | { kind: 'read'; blocked: Blocked[] }
  | { kind: 'unread'; item: UnwalkedScript | UnknownProgramCommand }
  | { kind: 'unreadable'; error: unknown };

// The command that holds an item the walk did not read.
const unreadCommand = (item: UnwalkedScript | UnknownProgramCommand) =>
  item.kind === 'unknown-program'
    ? statementText(item.script, item.stmt)
    : statementText(item.by.script, item.by.stmt);

// The git commands of a process call's string (a script in `variant`) that the rules
// block. A script past two levels of nesting is not read. A string the parser cannot read
// is one that the shell that would run it cannot read either, so it runs no git.
async function blockedGitCommands(
  command: string,
  variant: ShellVariant,
  cwd: string,
  start: string | null,
  depth: number,
): Promise<Blocked[]> {
  const walked = await walkGit(command, variant, cwd, start, depth);
  if (walked.kind === 'unreadable') return [];
  if (walked.kind === 'unread')
    return [
      {
        subcommand: unreadCommand(walked.item),
        reason: `unwalked-${walked.item.kind === 'unknown-program' ? 'unknown-program' : walked.item.reason}`,
      },
    ];
  return walked.blocked;
}

// `cwd` is the session's folder, which the rules that read a path use; `start` is the
// folder the walk starts in. The walk reads each script the line runs, a function's body at
// each call with its arguments, and the program behind each wrapper.
async function walkGit(
  command: string,
  variant: ShellVariant,
  cwd: string,
  start: string | null,
  depth: number,
): Promise<GitWalk> {
  const items: Reached[] = [];
  try {
    for await (const item of walk.line(command, variant, start))
      items.push(item);
  } catch (error) {
    // A text the parser cannot read, or a parser whose Go runtime broke on a deep tree.
    return { kind: 'unreadable', error };
  }
  const found: Found[] = [];
  const pipefail = new Set<Script>();
  const resyncs = new Set<BinaryCmd>();
  // The commands of each script that moved its folder, in the order the walk met them.
  const moves = new Map<Script, ProgramCommand[]>();
  for (const item of items) {
    if (item.kind === 'unwalked' || item.kind === 'unknown-program')
      return { kind: 'unread', item };
    if (item.kind !== 'program') continue;
    const words = texts(item);
    if (setsPipefail(words)) pipefail.add(item.script);
    if (depth < 2) found.push(await interpreterBlocks(item, words, cwd, depth));
    const git = gitCall(words);
    if (git === null) {
      const copier = copiesCheckout(words, cwd);
      if (copier !== undefined)
        found.push([{ subcommand: copier, reason: 'checkout-copy' }]);
    } else {
      const environment =
        item.place.kind === 'local'
          ? item.place.environment
          : REMOTE_ENVIRONMENT;
      if (resyncDiff(git.subcommand, git.args)) {
        const pipe = pipeInto(item, 'x');
        if (pipe) resyncs.add(pipe);
      }
      const into = pipeInto(item, 'y');
      const moved = movesRepository(environment);
      const cd = moved ? null : untestedCd(item, moves.get(item.script) ?? []);
      found.push({
        ...git,
        isPrivate: usesPrivateIndex(environment),
        piped: !pipefail.has(item.script) && pipeHidesFailure(item),
        environment,
        resync: into !== undefined && resyncs.has(into),
        script: item.script.text,
        folder: moved ? null : commandCwd(item),
        untestedCd: cd,
      });
    }
    if (FOLDER_MOVES.has(item.name))
      moves.set(item.script, [...(moves.get(item.script) ?? []), item]);
  }
  return { kind: 'read', blocked: judge(found, cwd) };
}

function judge(found: Found[], cwd: string): Blocked[] {
  const blocked: Blocked[] = [];
  const guard = (subcommand: string, hint?: string) =>
    blocked.push({
      subcommand,
      reason: 'guard',
      ...(hint !== undefined && { hint }),
    });
  for (const [at, call] of found.entries()) {
    if (Array.isArray(call)) {
      blocked.push(...call);
      continue;
    }
    // A check that reads the folder git runs in refuses an unknown one. When that folder is
    // unknown only because a `cd X;` before git may fail, and the check passes in X, the
    // refusal asks for `cd X || exit`.
    const hintIn = (passes: (folder: string) => boolean) =>
      call.untestedCd !== null && passes(call.untestedCd.folder)
        ? call.untestedCd.hint
        : undefined;
    const later = found
      .slice(at + 1)
      .filter((item): item is GitRun => !Array.isArray(item));
    const { subcommand, args, isPrivate, globalOptions, script } = call;
    if (helpRequest(args)) continue;

    const output = outputFile(args);
    if (
      output !== undefined &&
      (subcommand === 'diff-tree' ||
        subcommand === 'diff-index' ||
        insideGitFolder(output, cwd))
    ) {
      guard(subcommand);
      continue;
    }

    if (subcommand === 'branch') {
      if (!readOnlyBranch(args) && !upstreamBranch(args)) guard(subcommand);
      continue;
    }

    if (subcommand === 'commit' || subcommand === 'push') {
      const hooks = (folder: string | null) =>
        changesHooks(call.environment, subcommand, globalOptions, cwd, folder);
      const refused =
        skipsHooks(subcommand, args) ||
        (subcommand === 'commit' &&
          (!readOnlyCommit(args) || carriesTrailer(script, args, cwd)));
      if (refused || hooks(call.folder))
        guard(
          subcommand,
          refused ? undefined : hintIn((folder) => !hooks(folder)),
        );
      else if (
        subcommand === 'commit' &&
        !isPrivate &&
        !isDryRun(args) &&
        commitScope(args).wholeIndex
      )
        blocked.push({ subcommand, reason: 'whole-index' });
      else if (subcommand === 'commit' && !isDryRun(args) && call.piped)
        blocked.push({ subcommand, reason: 'piped-commit' });
      continue;
    }

    // Staging in the shared index is safe only when the same Bash command
    // then commits every path it staged, before another session can commit.
    if (STAGING_COMMANDS.has(subcommand)) {
      if (isPrivate || stagesNothing(args)) continue;
      const staged = namedPaths(
        args.filter((token) => !token.startsWith('--pathspec-from-file')),
        new Set(),
      );
      const committed = later
        .filter(
          (run) =>
            run.subcommand === 'commit' &&
            !run.isPrivate &&
            !isDryRun(run.args),
        )
        .flatMap((run) => commitScope(run.args).paths);
      if (
        staged.length === 0 ||
        !staged.every((path) => covers(committed, path))
      )
        blocked.push({ subcommand, reason: 'shared-index' });
      continue;
    }

    if (subcommand === 'apply') {
      // --3way implies --index unless --cached is given (git-apply(1)).
      const toIndex = args.some((token) =>
        ['--cached', '--index', '--3way', '-3'].includes(token),
      );
      const resync = call.resync && namedPaths(args, new Set()).length === 0;
      if (toIndex && !isPrivate && !args.includes('--check') && !resync)
        blocked.push({ subcommand, reason: 'shared-index' });
      continue;
    }

    if (subcommand === 'update-index') {
      const refreshOnly = args.every((token) =>
        [
          '-q',
          '--refresh',
          '--really-refresh',
          '--ignore-missing',
          '--unmerged',
        ].includes(token),
      );
      if (!isPrivate && !refreshOnly)
        blocked.push({ subcommand, reason: 'shared-index' });
      continue;
    }

    if (subcommand === 'archive') {
      if (archivesIntoCheckout(args, cwd))
        blocked.push({ subcommand: 'git archive', reason: 'checkout-copy' });
      continue;
    }

    if (subcommand === 'clone') {
      if (clonesCheckout(args, cwd))
        blocked.push({ subcommand, reason: 'checkout-clone' });
      continue;
    }

    if (subcommand === 'tag') {
      if (
        !readOnlyTag(args) &&
        !throwawayRepository(globalOptions, call.folder)
      )
        guard(
          subcommand,
          hintIn((folder) => throwawayRepository(globalOptions, folder)),
        );
      continue;
    }

    if (subcommand === 'symbolic-ref') {
      if (!readOnlySymbolicRef(args)) guard(subcommand);
      continue;
    }

    const readingForms = READ_ONLY_SUBCOMMANDS.get(subcommand);
    if (readingForms) {
      if (!readingForms.has(args[0] ?? '')) guard(subcommand);
      continue;
    }

    if (subcommand === 'read-tree') {
      if (!privateIndexReadTree(isPrivate, args)) guard(subcommand);
      continue;
    }

    if (subcommand === 'reflog') {
      if (!readOnlyReflog(args)) guard(subcommand);
      continue;
    }

    if (subcommand === 'config') {
      if (
        !readOnlyConfig(args) &&
        !hooksPathConfig(args, globalOptions, call.folder)
      )
        guard(
          subcommand,
          hintIn((folder) => hooksPathConfig(args, globalOptions, folder)),
        );
      continue;
    }

    if (subcommand === 'interpret-trailers') {
      if (!readOnlyInterpretTrailers(args)) guard(subcommand);
      continue;
    }

    if (!READ_ONLY_COMMANDS.has(subcommand)) guard(subcommand);
  }

  return blocked;
}

function deny(reason: string) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason,
      },
    }),
  );
}

const REASONS: Record<Reason, string> = {
  guard:
    "User guardrail: agents may inspect git state and may init, commit, fetch, pull, push, and set up remotes and upstream branches, and point core.hooksPath at the repo's hook folder, but must not reset, checkout, switch, restore, merge, rebase, tag (allowed only in a throwaway repo under a session scratchpad or ~/.claude/scratch whose every remote is a bare repo there; name that repo with `git -C <repo> tag`, not with cd), or otherwise rewrite history, refs, or the working tree unless the user changes this hook. Also blocked on a commit or push: --no-verify, -c core.hooksPath set to anything but a folder of the repo that holds the command's hook (name the repo with -C, not cd), a hook.*.enabled key, a hook.<name>.command or .event key for a hook that config already defines, and these keys set through --config-env, GIT_CONFIG_PARAMETERS or GIT_CONFIG_KEY_<n> (fix what the repo hook reports, or ask the user) and an attribution trailer in a commit message (Co-Authored-By:, Claude-Session:). The same rules apply to git that a node or python script runs.",
  'shared-index':
    'Every session in a checkout shares .git/index, and a commit without paths takes everything staged there. Stage only in the Bash command that commits those paths: `git add -- <paths> && git commit --only -m <msg> -- <paths>` (delete or move a file with plain rm or mv, then name the old and new paths).',
  'whole-index':
    'A commit without paths, or with -a or -i, takes everything staged in the shared .git/index, including files another session staged. Name the paths: `git commit -m <msg> -- <paths>`.',
  'piped-commit':
    "A pipe after git commit hides its exit status: the pipeline returns the last filter's status, so a later `&&` step runs even when the pre-commit hook refuses the commit. Drop the pipe (read the full commit output), or put `set -o pipefail;` first.",
  'checkout-clone':
    'Every session shares one checkout, and AGENTS.md forbids a clone, worktree or other copy of it, by its folder or its URL: a copy proves the copy, not what ships. Build and test in the checkout; the pre-push Build proves an exact commit in a snapshot. Read an old file with `git show <rev>:<path>`.',
  'checkout-copy':
    'Every session shares one checkout, and CLAUDE.md forbids a clone, worktree or other copy of it, made with git or with cp, rsync, ditto or tar: a copy proves the copy, not what ships. Build and test in the checkout; copy a single file or a subfolder if you need one. Read an old file with `git show <rev>:<path>`.',
  'unwalked-depth':
    'A shell command that a node or python script of this command runs nests a script more than 4 shells deep, which the guard does not read, so it may run any git command. Write the command out.',
  'unwalked-unknown-text':
    "A shell command that a node or python script of this command runs runs a script (an eval or trap action, a shell's -c string, heredoc or piped stdin, or the command of ssh, watch or a runner's -c) whose text depends on a value the guard cannot know, so it may run any git command. Write the command out.",
  'unwalked-unknown-option':
    'A shell command that a node or python script of this command runs has a wrapper (env, nice, sudo, timeout…) with an option the guard does not know, or a value that is not quoted or may be an option, so the guard cannot tell which command it runs: it may be git. Drop the option; quote the value (env A="$x" ls), with -- before it where the wrapper still reads options (timeout -- "$T" ls); or write the command out.',
  'unwalked-npm-environment':
    "A shell command that a node or python script of this command runs starts npx or npm exec, whose environment may set a config key of the package runner (npm's script-shell or node-options, pnpm's node-options), so the guard cannot tell which command it runs: it may be git. Run it in a command of its own.",
  'unwalked-unread-shell':
    'A shell command that a node or python script of this command runs starts a shell whose language the guard does not read (csh, tcsh, nu, pwsh…) with a script, so it may run any git command. Write the command out.',
  'unwalked-unknown-program':
    'A shell command that a node or python script of this command runs names its program with a value the guard cannot know (a variable, brace expansion, a glob or a split by an IFS the command sets), so the guard cannot tell which program it is: it may be git. Write the program name out.',
};

function block(command: string, blocked: Blocked[]) {
  const gitText = [
    ...new Set(
      blocked.map(({ subcommand, reason }) => {
        if (reason === 'checkout-copy') return subcommand;
        if (reason.startsWith('unwalked-'))
          return `a script the guard cannot read (${subcommand})`;
        return `git ${subcommand}`;
      }),
    ),
  ].join(', ');
  const reasons = [
    ...new Set(blocked.map(({ reason }) => reason))
      .values()
      .map((reason) => REASONS[reason]),
    ...new Set(blocked.flatMap(({ hint }) => hint ?? [])),
  ];
  const reason = `Blocked ${gitText}. ${reasons.join(' ')} Routes that stay open: discard your own edit to a file with \`git show HEAD:<path> > <path>\`; list tags with \`git for-each-ref refs/tags\`; work on the current branch and fix forward (no new branch, no revert); commit only your hunks of a shared file through a private index (\`GIT_INDEX_FILE=<scratch>/index git read-tree HEAD\`, stage and commit with the same variable, then \`git diff --cached -R --binary -- <paths> | git apply --cached\`). For anything else, give the user the exact command to run with \`!\`, and never reach it another way. Command: ${command}`;
  deny(reason);
}

// The call of the Bash or Monitor tool that the input describes, or null for another tool.
function shellCall(input: unknown): HookInput | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input))
    throw new TypeError('the input is not an object');
  const tool = 'tool_name' in input ? input.tool_name : null;
  if (tool !== 'Bash' && tool !== 'Monitor') return null;

  const args = 'tool_input' in input ? input.tool_input : null;
  let command: unknown = '';
  if (typeof args === 'object' && args !== null) {
    if ('command' in args) command = args.command;
    else if ('cmd' in args) command = args.cmd;
  }
  if (typeof command !== 'string')
    throw new TypeError('the command is not text');

  const cwd = 'cwd' in input ? input.cwd : null;
  if (cwd !== null && typeof cwd !== 'string')
    throw new TypeError('the cwd is not text');
  return { tool, command, cwd };
}

async function readInput() {
  try {
    return shellCall(JSON.parse(await text(stdin)));
  } catch (err) {
    logError('parse-stdin', err);
    // Exit 2 blocks a PreToolUse call: input the guard cannot read must not run.
    process.stderr.write(
      'Blocked: the git guard hook could not read its input, so it cannot check this command.\n',
    );
    process.exit(2);
  }
}

const input = await readInput();
if (input === null) process.exit(0);

// The Bash tool and the Monitor tool both run their `command` in bash: the shared settings set
// CLAUDE_CODE_SHELL=bash on every machine (Ezz 2026-12-07), so the checks read bash.
const { tool, command } = input;
const cwd = input.cwd ?? process.cwd();

// The shell checks fail closed (#9843, Ezz 2026-12-24): a shell-traps.ts that cannot load
// or throws while it reads the command denies the call with its error, as a logged failure
// switched every check off unseen. It is imported here and not at the top of the file,
// where a failed import would exit 1, which lets the command run.
const shellTraps = await import('@agent-plugin/shell-traps').catch(
  (err: unknown) => {
    logError('shell-traps', err);
    deny(
      `Blocked: the shell guard could not load shell-traps.ts (${errorText(err)}), so it cannot check this command. Fix or rebuild the hook's bundle, or ask the user. Command: ${command}`,
    );
    process.exit(0);
  },
);
try {
  const trap = await shellTraps.shellTrap(walk, {
    command,
    tool,
    cwd,
    dialect: 'bash',
  });
  if (trap !== null) {
    deny(`${trap} Command: ${command}`);
    process.exit(0);
  }
} catch (err) {
  logError('shell-traps', err);
  deny(
    `Blocked: the shell guard failed while it checked this command (${errorText(err)}), so it cannot check it. Ask the user, or report the error with the command. Command: ${command}`,
  );
  process.exit(0);
}

// git calls, and the tree copiers that copiesCheckout reads (#7216).
if (!/git|\b(?:cp|rsync|ditto|tar)\b/.test(command)) process.exit(0);

const walked = await walkGit(command, 'bash', cwd, cwd, 0);

if (walked.kind === 'unreadable') {
  // A backstop: shellTrap refuses a command the parser cannot read, and a failure of
  // shell-traps.ts denies before this point (#9843), so this runs only if that changes.
  const message = Error.isError(walked.error)
    ? `${walked.error.name}: ${walked.error.message}`
    : String(walked.error);
  logError('walk', message);
  process.stderr.write(
    `Blocked: the git guard hook could not read this command (${message}), so it cannot check it.\n`,
  );
  process.exit(2);
}
if (walked.kind === 'unread') {
  const UNWALKED_WHY: Record<
    UnwalkedScript['reason'] | 'unknown-program',
    string
  > = {
    depth: 'nested more than 4 shells deep',
    'unknown-text': 'its text depends on a value the guard cannot know',
    'unknown-option':
      'a wrapper option the guard does not know, or a value that is not quoted or may be an option',
    'npm-environment':
      'its environment may set a config key of the package runner',
    'unread-shell': 'a shell whose language the guard does not read',
    'unknown-program':
      'its program name comes from a value the guard cannot know, brace expansion, a glob or an IFS split',
  };
  const { item } = walked;
  const why = item.kind === 'unknown-program' ? item.kind : item.reason;
  const script = unreadCommand(item);
  // A backstop: shellTrap refuses a script the walk did not read, and a failure of
  // shell-traps.ts denies before this point (#9843); the guard refuses what it cannot check (D5).
  logError('walk', `unwalked script (${why}): ${script}`);
  process.stderr.write(
    `Blocked: the git guard hook could not read a script this command runs (${UNWALKED_WHY[why]}): ${script}; write the command out.\n`,
  );
  process.exit(2);
}
if (walked.blocked.length > 0) block(command, walked.blocked);
