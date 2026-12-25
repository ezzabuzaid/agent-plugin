import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

const INSTALL = realpathSync(new URL('./install.ts', import.meta.url));
const PINNED = readFileSync(new URL('./native/package.json', import.meta.url));

// A machine whose `npm` is a script: it appends its arguments and folder to calls.log,
// waits `seconds`, and exits with `status`, after it makes node_modules when status is 0.
function machine(root: string, { seconds = 0, status = 0 } = {}) {
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const calls = join(root, 'calls.log');
  writeFileSync(
    join(bin, 'npm'),
    `#!/bin/sh\necho "$* in $PWD" >> '${calls}'\necho 'npm says hi'\nsleep ${seconds}\n[ ${status} -eq 0 ] && mkdir node_modules\nexit ${status}\n`,
  );
  chmodSync(join(bin, 'npm'), 0o755);
  const data = join(root, 'data');
  const env = {
    PATH: [bin, process.env['PATH']].join(':'),
  };
  const run = (mode: string) =>
    spawnSync(process.execPath, [INSTALL, mode, data], {
      env,
      encoding: 'utf8',
    });
  const npmCalls = () => {
    try {
      return readFileSync(calls, 'utf8').trim().split('\n');
    } catch {
      return [];
    }
  };
  return { data, run, npmCalls };
}

test('ensure installs the pinned set into the data folder once and prints its folder', async () => {
  await using root = await new TemporaryFiles().directory('native-deps-');
  const { data, run, npmCalls } = machine(root.path);

  const first = run('ensure');
  const second = run('ensure');

  assert.equal(first.status, 0, first.stderr);
  const set = first.stdout.trim();
  assert.match(set, new RegExp(`^${join(data, 'native')}/[0-9a-f]{16}$`));
  assert.deepEqual(readFileSync(join(set, 'package.json')), PINNED);
  assert.deepEqual(readdirSync(join(set, 'node_modules')), []);
  assert.equal(second.stdout.trim(), set);
  assert.equal(npmCalls().length, 1);
  assert.match(
    npmCalls()[0] ?? '',
    /^ci --ignore-scripts --no-audit --no-fund in .*\/native\/[0-9a-f]{16}\.\d+\.staging$/,
  );
});

test('start returns while the install runs, and ensure waits for that install', async () => {
  await using root = await new TemporaryFiles().directory('native-deps-');
  const { run, npmCalls } = machine(root.path, { seconds: 2 });

  const started = run('start');
  const ensured = run('ensure');

  assert.equal(started.status, 0, started.stderr);
  assert.equal(started.stdout, '');
  assert.equal(ensured.status, 0, ensured.stderr);
  assert.match(ensured.stderr, /waiting for the install by process \d+/);
  assert.equal(npmCalls().length, 1);
});

test('start leaves an installed set alone', async () => {
  await using root = await new TemporaryFiles().directory('native-deps-');
  const { run, npmCalls } = machine(root.path);
  run('ensure');

  const started = run('start');

  assert.equal(started.status, 0, started.stderr);
  assert.equal(npmCalls().length, 1);
});

test('a failed npm ci leaves no set, no staging folder, and its output in the log it names', async () => {
  await using root = await new TemporaryFiles().directory('native-deps-');
  const { data, run } = machine(root.path, { status: 3 });

  const ensured = run('ensure');

  assert.equal(ensured.status, 1);
  const log = /(?<=its output is in )\S+\.log$/m.exec(ensured.stderr);
  assert.ok(log, ensured.stderr);
  assert.match(readFileSync(log[0], 'utf8'), /npm says hi/);
  assert.deepEqual(
    readdirSync(join(data, 'native')).filter((name) => !name.endsWith('.log')),
    [],
  );
});

test('an install removes the sets unused for a week and the staging folders of dead installs', async () => {
  await using root = await new TemporaryFiles().directory('native-deps-');
  const { data, run } = machine(root.path);
  const native = join(data, 'native');
  const old = join(native, '0123456789abcdef');
  const recent = join(native, 'fedcba9876543210');
  const dead = join(native, '0123456789abcdef.999999999.staging');
  for (const folder of [old, recent, dead])
    mkdirSync(folder, { recursive: true });
  writeFileSync(`${old}.log`, '');
  const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
  utimesSync(old, eightDaysAgo, eightDaysAgo);

  const ensured = run('ensure');

  assert.equal(ensured.status, 0, ensured.stderr);
  const setName = ensured.stdout.trim().slice(native.length + 1);
  assert.deepEqual(
    readdirSync(native).toSorted(),
    [setName, `${setName}.log`, 'fedcba9876543210'].toSorted(),
  );
});
