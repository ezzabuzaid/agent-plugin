// Native deps: installs the personal plugin's native packages (native/package.json,
// pinned by native/package-lock.json) into the plugin's persistent data folder.
//   node install.ts start <data dir>    SessionStart: starts a detached install when the set
//                                       is missing and none runs, and returns at once
//   node install.ts ensure <data dir>   prints the set's folder; waits for a running install,
//                                       or installs the set first
// A bundle carries every package but those that load native files from their own folder
// (native/package.json: memory-curator's and google-tasks' native packages). Claude Code's own install of a plugin's
// package.json runs again for each plugin version, and the version changes with every
// commit; the data folder outlives versions, so a set installs once per lockfile.
// Layout under <data dir>/native/:
//   <hash>/                 the set of the lockfile whose sha256 starts with <hash>; it
//                           appears whole, by a rename, so its presence means installed
//   <hash>.<pid>.staging/   an install in progress, by process <pid>
//   <hash>.log              the npm output of the last install of that set
// It imports only Node built-ins and Node strips its types, so the plugin cache runs this
// source as is.
import { spawn, spawnSync } from 'node:child_process';
import { hash } from 'node:crypto';
import { closeSync, openSync } from 'node:fs';
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  utimes,
} from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const SOURCE = new URL('native/', import.meta.url);
const HASH_LENGTH = 16;
// A set no process has used for this long goes when another set installs.
const UNUSED_SET_MS = 7 * 24 * 60 * 60 * 1000;
const WAIT_MS = 10 * 60 * 1000;
const POLL_MS = 500;

const { positionals } = parseArgs({ allowPositionals: true, strict: true });
const [mode, dataArgument] = positionals;
if ((mode !== 'start' && mode !== 'ensure') || dataArgument === undefined) {
  process.stderr.write('usage: node install.ts <start|ensure> <data dir>\n');
  process.exit(1);
}
const data = dataArgument;

const lockfile = await readFile(new URL('package-lock.json', SOURCE));
const setId = hash('sha256', lockfile, 'hex').slice(0, HASH_LENGTH);
const root = join(data, 'native');
const set = join(root, setId);
const log = join(root, `${setId}.log`);

if (mode === 'start') await start();
else await ensure();

// Returns at once: an install takes seconds to minutes, and a session must not wait for it.
async function start(): Promise<void> {
  if (await used()) return;
  if ((await installers()).length > 0) return;
  const installer = spawn(
    process.execPath,
    [import.meta.filename, 'ensure', data],
    { detached: true, stdio: 'ignore' },
  );
  installer.unref();
  // Its staging folder exists before this returns, so an `ensure` right after waits for
  // it instead of starting a second install. No pid: the process did not start.
  if (installer.pid !== undefined)
    await mkdir(join(root, `${setId}.${installer.pid}.staging`), {
      recursive: true,
    });
}

async function ensure(): Promise<void> {
  const deadline = Date.now() + WAIT_MS;
  let told = false;
  for (;;) {
    // Installers before the set: a staging folder goes only when its install renames it
    // to the set or fails, so no installer and no set after it means none finished.
    const running = await installers();
    if (await used()) break;
    if (running.length === 0) {
      await install();
      continue;
    }
    if (Date.now() > deadline) {
      process.stderr.write(
        `native-deps: the install by process ${running.join(', ')} into ${root} has not finished in ${WAIT_MS / 60_000} minutes; its npm output is in ${log}\n`,
      );
      process.exit(1);
    }
    if (!told) {
      process.stderr.write(
        `native-deps: waiting for the install by process ${running.join(', ')} into ${set}\n`,
      );
      told = true;
    }
    await sleep(POLL_MS);
  }
  process.stdout.write(`${set}\n`);
}

// Whether the set is installed; marks it used, so pruning keeps it. A predicting check:
// the act it predicts is an install, which is costly.
async function used(): Promise<boolean> {
  const now = new Date();
  try {
    await utimes(set, now, now);
    return true;
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return false;
    throw error;
  }
}

/** The ids of the live processes that are installing this set. */
async function installers(): Promise<number[]> {
  const live: number[] = [];
  for (const name of await entries()) {
    const staging = parseStagingName(name);
    if (staging === undefined || staging.setId !== setId) continue;
    // `start` makes the staging folder of the process it starts; that process is no other.
    if (staging.pid !== process.pid && alive(staging.pid))
      live.push(staging.pid);
  }
  return live;
}

async function install(): Promise<void> {
  const staging = join(root, `${setId}.${process.pid}.staging`);
  await mkdir(staging, { recursive: true });
  for (const file of ['package.json', 'package-lock.json'])
    await copyFile(new URL(file, SOURCE), join(staging, file));
  process.stderr.write(
    `native-deps: installing ${set}; npm output goes to ${log}\n`,
  );
  const output = openSync(log, 'w');
  const npm = spawnSync(
    'npm',
    ['ci', '--ignore-scripts', '--no-audit', '--no-fund'],
    { cwd: staging, stdio: ['ignore', output, output] },
  );
  closeSync(output);
  if (npm.error !== undefined || npm.status !== 0) {
    await rm(staging, { recursive: true, force: true });
    process.stderr.write(
      `native-deps: npm ci ${npm.error === undefined ? `exited with ${npm.status ?? npm.signal}` : `could not start: ${npm.error.message}`}; its output is in ${log}\n`,
    );
    process.exit(1);
  }
  try {
    await rename(staging, set);
  } catch (error) {
    // Another process installed the same set first.
    if (!hasCode(error, 'ENOTEMPTY') && !hasCode(error, 'EEXIST')) throw error;
    await rm(staging, { recursive: true, force: true });
  }
  await prune();
}

// Removes the sets no process has used for UNUSED_SET_MS, with their logs, and the
// staging folders of installs whose process is gone.
async function prune(): Promise<void> {
  const cutoff = Date.now() - UNUSED_SET_MS;
  for (const name of await entries()) {
    const path = join(root, name);
    const staging = parseStagingName(name);
    if (staging !== undefined) {
      if (!alive(staging.pid)) await rm(path, { recursive: true, force: true });
      continue;
    }
    if (!/^[0-9a-f]+$/.test(name) || name === setId) continue;
    const { mtimeMs } = await stat(path);
    if (mtimeMs >= cutoff) continue;
    await rm(path, { recursive: true, force: true });
    await rm(`${path}.log`, { force: true });
  }
}

function parseStagingName(
  name: string,
): { setId: string; pid: number } | undefined {
  const match = /^(?<setId>[0-9a-f]+)\.(?<pid>\d+)\.staging$/.exec(name);
  if (match?.groups === undefined) return undefined;
  const { setId, pid } = match.groups;
  return { setId: String(setId), pid: Number(pid) };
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
