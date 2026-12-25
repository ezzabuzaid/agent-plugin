// Git hooks: registers the personal plugin's git hooks (../push-guard, ../session-ledger) as
// user-level git 2.54 config hooks (hook.<name>.event and hook.<name>.command in the global
// config, which GIT_CONFIG_GLOBAL can name), run from a copy in the plugin's data folder.
//   node install.ts <data dir> <claude config dir>    SessionStart
// hooks.json passes Claude Code's config folder as "${CLAUDE_CONFIG_DIR:-$HOME/.claude}" (a copy
// of @deepagents/trajectory's claudeCodeRoot, docs/copied-code.md C20), so this reads no environment.
// Claude Code deletes old versions of a plugin's cache, and git aborts every commit and fetch
// whose reference-transaction hook names a missing file, so the config names a copy in the data
// folder, which outlives versions. The order is the safety: a copy exists whole before the config
// moves to it, a copy the global config names is never removed, and a copy goes only KEEP_MS
// after the config moved away from it, so a git that started before the move still finds it.
// Layout under <data dir>/git-hooks/:
//   <hash>/                 the copy of the files whose sha256 starts with <hash>; it appears
//                           whole, by a rename. Its mtime is the last time a run used it or
//                           moved the config away from it.
//   <hash>.<pid>.staging/   a copy in progress, by process <pid>
// It writes <claude config dir>/ledger/installed-at (README of ../session-ledger) when the
// ledger's hooks were not registered before, or the marker holds no time; a move of the config
// keeps it.
// It imports only Node built-ins and Node strips its types, so the plugin cache runs this
// source as is.
import { execFileSync } from 'node:child_process';
import { hash } from 'node:crypto';
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

const SOURCE = new URL('../', import.meta.url);
const HASH_LENGTH = 16;
const KEEP_MS = 10 * 60 * 1000;
// The files the hooks run, by their path under SOURCE and under a copy. The package.json makes
// Node load ledger.ts as a module whatever package.json is above the data folder.
const RUNTIME = [
  'push-guard/hook.sh',
  'session-ledger/hook.sh',
  'session-ledger/ledger.ts',
];
const PACKAGE_JSON = '{ "type": "module" }\n';
const HOOKS = [
  {
    name: 'session-ledger-commit',
    hookEvent: 'post-commit',
    script: 'session-ledger/hook.sh',
    argument: ' post-commit',
  },
  {
    name: 'session-ledger-ref',
    hookEvent: 'reference-transaction',
    script: 'session-ledger/hook.sh',
    argument: ' reference-transaction',
  },
  {
    name: 'push-guard',
    hookEvent: 'pre-push',
    script: 'push-guard/hook.sh',
    argument: '',
  },
];
const LEDGER_HOOKS = ['session-ledger-commit', 'session-ledger-ref'];
const COPY_NAME = new RegExp(`^[0-9a-f]{${HASH_LENGTH}}$`);

const { positionals } = parseArgs({ allowPositionals: true, strict: true });
const [data, claudeConfig] = positionals;
if (
  data === undefined ||
  data === '' ||
  claudeConfig === undefined ||
  claudeConfig === '' ||
  positionals.length !== 2
) {
  process.stderr.write(
    'usage: node install.ts <data dir> <claude config dir>\n',
  );
  process.exit(1);
}
const MARKER = join(claudeConfig, 'ledger', 'installed-at');

const files = new Map<string, Buffer>();
for (const path of RUNTIME)
  files.set(path, await readFile(new URL(path, SOURCE)));
files.set('package.json', Buffer.from(PACKAGE_JSON));
const copyId = hash(
  'sha256',
  Buffer.concat(
    [...files].flatMap(([path, content]) => [
      Buffer.from(`${path}\0${content.length}\0`),
      content,
    ]),
  ),
  'hex',
).slice(0, HASH_LENGTH);
const root = join(data, 'git-hooks');
const copy = join(root, copyId);

if (!(await used(copy))) await place();
const before = globalHookConfig();
const changed: string[] = [];
for (const { name, hookEvent, script, argument } of HOOKS) {
  // The command before the event: a hook with an event and no command is an error for a git
  // that reads the config in between; a command with no event runs nowhere.
  const command = `sh ${shellQuote(join(copy, script))}${argument}`;
  if (setGlobal(before, `hook.${name}.command`, command)) changed.push(name);
  setGlobal(before, `hook.${name}.event`, hookEvent);
}
await retire(before);
const ledgerRegistered = LEDGER_HOOKS.every((name) =>
  before.has(`hook.${name}.command`),
);
if (!ledgerRegistered || !(await markerHoldsTime())) await writeMarker();
if (changed.length > 0)
  process.stderr.write(
    `git-hooks: ${changed.join(', ')} now run from ${copy}\n`,
  );
await prune();

// Whether the copy exists; marks it used, so pruning keeps it. A predicting check: the act it
// predicts is a copy into a staging folder and a rename.
async function used(folder: string): Promise<boolean> {
  const now = new Date();
  try {
    await utimes(folder, now, now);
    return true;
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return false;
    throw error;
  }
}

async function place(): Promise<void> {
  const staging = join(root, `${copyId}.${process.pid}.staging`);
  for (const [path, content] of files) {
    await mkdir(dirname(join(staging, path)), { recursive: true });
    await writeFile(join(staging, path), content);
  }
  try {
    await rename(staging, copy);
  } catch (error) {
    // Another process placed the same copy first.
    if (!hasCode(error, 'ENOTEMPTY') && !hasCode(error, 'EEXIST')) throw error;
    await rm(staging, { recursive: true, force: true });
    await used(copy);
  }
}

/** Every hook.* key of the global config with its values. */
function globalHookConfig(): Map<string, string[]> {
  let output: string;
  try {
    output = execFileSync(
      'git',
      ['config', '--global', '--get-regexp', String.raw`^hook\.`],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
  } catch (error) {
    // git config: no key matches.
    if (Error.isError(error) && 'status' in error && error.status === 1)
      return new Map();
    throw error;
  }
  const config = new Map<string, string[]>();
  for (const line of output.split('\n')) {
    if (line === '') continue;
    const space = line.indexOf(' ');
    const key = space === -1 ? line : line.slice(0, space);
    const value = space === -1 ? '' : line.slice(space + 1);
    config.set(key, [...(config.get(key) ?? []), value]);
  }
  return config;
}

/** Sets a global key to the one value, unless it holds just that; whether it changed. */
function setGlobal(
  config: Map<string, string[]>,
  key: string,
  value: string,
): boolean {
  const values = config.get(key);
  if (values?.length === 1 && values[0] === value) return false;
  execFileSync('git', ['config', '--global', '--replace-all', key, value], {
    stdio: 'ignore',
  });
  return true;
}

// Marks each other copy that the config named before this run as left now, so pruning keeps it
// for KEEP_MS more.
async function retire(config: Map<string, string[]>): Promise<void> {
  const values = [...config.values()].flat();
  for (const name of await entries()) {
    if (name === copyId || !COPY_NAME.test(name)) continue;
    if (values.some((value) => value.includes(`${join(root, name)}/`)))
      await used(join(root, name));
  }
}

// Removes each other copy that the global config does not name and that no run used or left in
// KEEP_MS, and the staging folders of copies whose process is gone.
async function prune(): Promise<void> {
  const values = [...globalHookConfig().values()].flat();
  const cutoff = Date.now() - KEEP_MS;
  for (const name of await entries()) {
    const path = join(root, name);
    const stagingPid = parseStagingPid(name);
    if (stagingPid !== undefined) {
      if (!alive(stagingPid)) await rm(path, { recursive: true, force: true });
      continue;
    }
    if (name === copyId || !COPY_NAME.test(name)) continue;
    if (values.some((value) => value.includes(`${path}/`))) continue;
    if ((await stat(path)).mtimeMs >= cutoff) continue;
    await rm(path, { recursive: true, force: true });
  }
}

async function markerHoldsTime(): Promise<boolean> {
  try {
    return !Number.isNaN(Date.parse((await readFile(MARKER, 'utf8')).trim()));
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return false;
    throw error;
  }
}

async function writeMarker(): Promise<void> {
  await mkdir(dirname(MARKER), { recursive: true });
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  await writeFile(MARKER, `${now}\n`);
}

function shellQuote(text: string): string {
  return `'${text.replaceAll("'", String.raw`'\''`)}'`;
}

/** The process of a staging folder's name. */
function parseStagingPid(name: string): number | undefined {
  const pid = /^[0-9a-f]+\.(?<pid>\d+)\.staging$/.exec(name)?.groups?.['pid'];
  return pid === undefined ? undefined : Number(pid);
}

async function entries(): Promise<string[]> {
  try {
    return await readdir(root);
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return [];
    throw error;
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists and belongs to another user.
    if (hasCode(error, 'EPERM')) return true;
    if (hasCode(error, 'ESRCH')) return false;
    throw error;
  }
}

function hasCode(error: unknown, code: string): boolean {
  return Error.isError(error) && 'code' in error && error.code === code;
}
