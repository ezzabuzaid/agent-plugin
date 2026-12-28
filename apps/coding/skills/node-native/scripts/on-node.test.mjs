import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { TemporaryFiles } from '@zukhruf/fs';

import { findWorkspace, repoWith, scan } from './testing/inventory.mjs';
import { RELEASE, nodeMirror } from './testing/node-mirror.mjs';

const inventory = fileURLToPath(
  new URL('./src/inventory.mjs', import.meta.url),
);

// Runs Node with a cache folder inside `home`.
async function run(signal, home, args) {
  const child = spawn(process.execPath, args, {
    env: { PATH: process.env.PATH, HOME: home },
    signal,
    killSignal: 'SIGKILL',
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => (stdout += chunk));
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const [status, endedBy] = await once(child, 'close');
  return { status, endedBy, stdout, stderr };
}

async function writeSurface(dir, node) {
  const path = join(dir, 'surface.json');
  await writeFile(path, JSON.stringify({ node, apis: {} }));
  return path;
}

test('a mirror that serves a binary of another version stops the run and says which version it is', async (t) => {
  await using dir = await new TemporaryFiles().directory('on-node-');
  await using mirror = await nodeMirror({
    says: 'v1.2.3',
    ends: 'process.exitCode = 7;',
  });
  const surface = await writeSurface(dir.path, RELEASE);

  const { status, stdout, stderr } = await run(t.signal, dir.path, [
    inventory,
    dir.path,
    '--surface',
    surface,
    '--node-mirror',
    mirror.url,
  ]);

  assert.equal(status, 2);
  assert.match(stderr, /^inventory: .* is Node v1\.2\.3, not v0\.12\.0\n$/);
  assert.equal(stdout, '');
});

test('a mirror that refuses the connection stops the run and is named with the version it had to serve', async (t) => {
  await using dir = await new TemporaryFiles().directory('on-node-');
  const surface = await writeSurface(dir.path, RELEASE);
  const closed = createServer().listen(0, '127.0.0.1');
  await once(closed, 'listening');
  const { port } = /** @type {import('node:net').AddressInfo} */ (
    closed.address()
  );
  closed.close();
  await once(closed, 'close');
  const mirror = `http://127.0.0.1:${port}`;

  const { status, stdout, stderr } = await run(t.signal, dir.path, [
    inventory,
    dir.path,
    '--surface',
    surface,
    '--node-mirror',
    mirror,
  ]);

  assert.equal(status, 2);
  assert.ok(
    stderr.startsWith(
      `inventory: Node ${RELEASE} could not be fetched from ${mirror}: `,
    ),
    stderr,
  );
  assert.match(stderr, /ECONNREFUSED/);
  assert.equal(stdout, '');
});

test('a run whose other Node is ended by a signal ends by that signal', async (t) => {
  await using dir = await new TemporaryFiles().directory('on-node-');
  await using mirror = await nodeMirror({
    ends: "process.kill(process.pid, 'SIGTERM');",
  });
  const surface = await writeSurface(dir.path, RELEASE);

  const { status, endedBy, stderr } = await run(t.signal, dir.path, [
    inventory,
    dir.path,
    '--surface',
    surface,
    '--node-mirror',
    mirror.url,
  ]);

  assert.deepEqual({ status, endedBy }, { status: null, endedBy: 'SIGTERM' });
  assert.equal(stderr, '');
});

// Breaks when a stopped script leaves the Node it started running.
test('a SIGTERM sent to the script reaches the other Node, and the script ends the way that Node ends', async (t) => {
  await using dir = await new TemporaryFiles().directory('on-node-');
  // The stand-in ends by itself after 20 s, so a failing run leaves no process for long.
  await using mirror = await nodeMirror({
    ends: "process.on('SIGTERM', () => { console.log('stopped'); process.exit(9); }); console.log('ready'); setTimeout(() => process.exit(3), 20_000);",
  });
  const surface = await writeSurface(dir.path, RELEASE);
  const child = spawn(
    process.execPath,
    [inventory, dir.path, '--surface', surface, '--node-mirror', mirror.url],
    {
      env: { PATH: process.env.PATH, HOME: dir.path },
      signal: t.signal,
      killSignal: 'SIGKILL',
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );
  let stdout = '';
  const running = Promise.withResolvers();
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdout += chunk;
    // The stand-in prints ready once its handler is there; a signal before that would end it.
    if (stdout.includes('ready\n')) running.resolve(undefined);
  });
  const closed = once(child, 'close');

  await Promise.race([running.promise, closed]);
  child.kill('SIGTERM');
  const [status, endedBy] = await closed;

  assert.deepEqual({ status, endedBy }, { status: 9, endedBy: null });
  assert.ok(stdout.endsWith('ready\nstopped\n'), stdout);
});

// scripts/dist with no node_modules anywhere above it, the way the plugin cache holds it, so a
// dependency the bundle missed fails here.
test('each shipped script that needs the other Node fetches it with no node_modules, and keeps the Node flags of its caller', async (t) => {
  await using dir = await new TemporaryFiles().directory('on-node-');
  await using mirror = await nodeMirror({ ends: 'process.exitCode = 7;' });
  const surface = await writeSurface(dir.path, RELEASE);
  const index = join(dir.path, 'index.json');
  await writeFile(
    index,
    JSON.stringify([{ version: RELEASE, lts: 'Fixture' }]),
  );
  const alone = join(dir.path, 'plugin');
  await cp(fileURLToPath(new URL('./dist', import.meta.url)), alone, {
    recursive: true,
  });

  const commands = [
    { name: 'inventory.mjs', args: [dir.path, '--surface', surface] },
    { name: 'probe.mjs', args: ['--surface', surface] },
    { name: 'surface.mjs', args: ['--index', index, '--surface', surface] },
  ].map(({ name, args }) => [
    '--no-warnings',
    join(alone, name),
    ...args,
    '--node-mirror',
    mirror.url,
  ]);

  const runs = [];
  for (const command of commands)
    runs.push(await run(t.signal, dir.path, command));

  assert.deepEqual(
    runs,
    commands.map((command) => ({
      status: 7,
      endedBy: null,
      stdout: `${JSON.stringify(command)}\n`,
      stderr: '',
    })),
  );
});

// Breaks when the bundle misses the shell parser's main.wasm, or reads it from the folder it was
// built in.
test('the shipped inventory reads a start command with no node_modules', async (t) => {
  await using dir = await new TemporaryFiles().directory('on-node-');
  const alone = join(dir.path, 'plugin');
  await cp(fileURLToPath(new URL('./dist', import.meta.url)), alone, {
    recursive: true,
  });
  const repo = join(dir.path, 'repo');
  await repoWith(repo, {
    'package.json': '{ "scripts": { "start": "cd src && node --watch a.js" } }',
  });

  const { status, stderr, json } = await scan(t.signal, dir.path, repo, {
    apis: { 'cli:--watch': { kind: 'flag' } },
    inventory: join(alone, 'inventory.mjs'),
  });

  assert.equal(status, 0, stderr);
  assert.deepEqual(findWorkspace(json, '.').starts, [
    {
      file: 'package.json',
      form: 'package-script',
      name: 'start',
      line: 1,
      command: 'node --watch a.js',
      cwd: null,
      wrappers: [],
      env: [],
      envFiles: [],
      unknown: [],
      kind: 'node',
      flags: [{ flag: '--watch', id: 'cli:--watch', from: 'command' }],
      entry: 'a.js',
      arguments: [],
      spellings: [],
      uses: [],
    },
  ]);
});
