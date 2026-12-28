import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { hash } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createServer as createSocketServer } from 'node:net';
import { dirname, join } from 'node:path';
import { text as consumeText } from 'node:stream/consumers';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

import { RELEASE, nodeMirror } from './testing/node-mirror.mjs';

const script = fileURLToPath(new URL('./src/probe.mjs', import.meta.url));

// Every run names a surface snapshot; `node` is the Node it claims to be built
// on, the running one unless a test says otherwise.
async function probe(
  signal,
  dir,
  args,
  { env = {}, node = process.version, entry = script } = {},
) {
  const surface = join(dir, 'surface.json');
  await writeFile(surface, JSON.stringify({ node, apis: {} }));
  const child = spawn(
    process.execPath,
    [entry, '--surface', surface, ...args],
    {
      env: { PATH: process.env.PATH, ...env },
      signal,
      killSignal: 'SIGKILL',
    },
  );
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => (stdout += chunk));
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const [status] = await once(child, 'close');
  return { status, stderr, json: stdout ? JSON.parse(stdout) : null };
}

async function write(path, content) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

// A workspace the way a user's repo looks to Node: a package installed in its
// node_modules, found by the normal resolution.
async function workspaceWithGreeter(dir) {
  await write(join(dir, 'package.json'), '{ "private": true }\n');
  await write(
    join(dir, 'node_modules', 'greeter', 'package.json'),
    JSON.stringify({
      name: 'greeter',
      version: '1.0.0',
      type: 'module',
      exports: './index.js',
    }),
  );
  await write(
    join(dir, 'node_modules', 'greeter', 'index.js'),
    'export const greet = (name) => `Hello, ${name}!`;\n',
  );
}

async function site(dir, source) {
  await workspaceWithGreeter(join(dir, 'workspace'));
  await write(join(dir, 'site.mjs'), source);
  return ['--site', join(dir, 'site.mjs'), '--from', join(dir, 'workspace')];
}

// npm with no user config or cache of the developer's, a registry that is
// whatever the test says, and a TMPDIR the test can inspect.
const isolatedNpm = (dir, registry) => ({
  HOME: dir,
  npm_config_cache: join(dir, 'npm-cache'),
  npm_config_registry: registry,
  npm_config_fetch_retries: '0',
  npm_config_update_notifier: 'false',
  TMPDIR: join(dir, 'tmp'),
});

const leftoverScratch = async (dir) =>
  (await readdir(join(dir, 'tmp'))).filter((name) =>
    name.startsWith('node-native-probe-'),
  );

test('a run on a Node other than the one the surface was built on probes nothing itself and runs again on that Node, with its arguments and exit code', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await using mirror = await nodeMirror({ ends: 'process.exitCode = 7;' });
  const args = await site(
    dir.path,
    `export default { replaces: { greeter: { greet: { native: () => 'Hello, Ada!', package: (greeter) => greeter.greet('Ada') } } } };\n`,
  );

  const { status, stderr, json } = await probe(
    t.signal,
    dir.path,
    [...args, '--node-mirror', mirror.url],
    { node: RELEASE, env: { HOME: dir.path } },
  );

  assert.equal(status, 7, stderr);
  assert.deepEqual(json, [
    script,
    '--surface',
    join(dir.path, 'surface.json'),
    ...args,
    '--node-mirror',
    mirror.url,
  ]);
});

test('a mapping whose native side differs from the package, or throws, is reported broken', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const args = await site(
    dir.path,
    `export default { replaces: { greeter: {
      differs: { native: () => 'Hello, Ada.', package: (greeter) => greeter.greet('Ada') },
      throws: { native: () => { throw new RangeError('no greeting'); }, package: (greeter) => greeter.greet('Ada') },
      throwsWhereThePackageReturnsNothing: { native: () => { throw new RangeError('no removal'); }, package: () => undefined },
    } } };\n`,
  );

  const { status, json } = await probe(t.signal, dir.path, args);

  assert.equal(status, 1);
  assert.deepEqual(
    json.rows.map(({ entry, group, member, claim, verdict }) => ({
      entry,
      group,
      member,
      claim,
      verdict,
    })),
    [
      {
        entry: 'site',
        group: 'greeter',
        member: 'differs',
        claim: 'equal',
        verdict: 'broken',
      },
      {
        entry: 'site',
        group: 'greeter',
        member: 'throws',
        claim: 'equal',
        verdict: 'broken',
      },
      {
        entry: 'site',
        group: 'greeter',
        member: 'throwsWhereThePackageReturnsNothing',
        claim: 'equal',
        verdict: 'broken',
      },
    ],
  );
  assert.ok(json.rows[0].native.includes('Hello, Ada.'));
  assert.ok(json.rows[0].other.includes('Hello, Ada!'));
  assert.ok(json.rows[1].native.includes('RangeError'));
});

test('a gap whose native side now matches the package is reported gap-closed', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const args = await site(
    dir.path,
    `export default { replaces: { greeter: { greet: {
      gap: 'no native greeting',
      native: () => 'Hello, Ada!',
      package: (greeter) => greeter.greet('Ada'),
    } } } };\n`,
  );

  const { status, json } = await probe(t.signal, dir.path, args);

  assert.equal(status, 1);
  assert.deepEqual(
    json.rows.map(({ member, claim, verdict }) => ({ member, claim, verdict })),
    [{ member: 'greet', claim: 'differs', verdict: 'gap-closed' }],
  );
});

test('a row where Node does better holds while the two differ, and is reported improvement-lost once they are equal', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const args = await site(
    dir.path,
    `export default { replaces: { greeter: {
      'greet: punctuation': {
        improves: 'Node ends the greeting with a full stop',
        native: () => 'Hello, Ada.',
        package: (greeter) => greeter.greet('Ada'),
      },
      'greet: unchanged': {
        improves: 'Node greets differently',
        native: () => 'Hello, Ada!',
        package: (greeter) => greeter.greet('Ada'),
      },
      'greet: empty name': {
        improves: 'Node refuses an empty name where the package greets nobody',
        native: () => { throw new RangeError('empty name'); },
        package: (greeter) => greeter.greet(''),
      },
    } } };\n`,
  );

  const { status, json } = await probe(t.signal, dir.path, args);

  assert.equal(status, 1);
  assert.deepEqual(
    json.rows.map(({ member, claim, verdict }) => ({ member, claim, verdict })),
    [
      { member: 'greet: punctuation', claim: 'differs', verdict: 'holds' },
      {
        member: 'greet: unchanged',
        claim: 'differs',
        verdict: 'improvement-lost',
      },
      { member: 'greet: empty name', claim: 'differs', verdict: 'holds' },
    ],
  );
});

test('a row whose package side throws, or that lacks a function to run, proves nothing and is reported probe-error', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const args = await site(
    dir.path,
    `export default { replaces: { greeter: {
      mapped: { native: () => 'Hello, Ada!', package: (greeter) => greeter.wave('Ada') },
      gapped: { gap: 'no native wave', native: () => { throw new Error('no wave'); }, package: (greeter) => greeter.wave('Ada') },
      gapWithoutNative: { gap: 'no native greeting', package: (greeter) => greeter.greet('Ada') },
      mappingWithoutPackage: { native: () => 'Hello, Ada!' },
    } } };\n`,
  );

  const { status, json } = await probe(t.signal, dir.path, args);

  assert.equal(status, 1);
  assert.deepEqual(
    json.rows.map(({ member, verdict, other }) => ({ member, verdict, other })),
    [
      { member: 'mapped', verdict: 'probe-error', other: 'threw TypeError' },
      { member: 'gapped', verdict: 'probe-error', other: 'threw TypeError' },
      {
        member: 'gapWithoutNative',
        verdict: 'probe-error',
        other: 'the row has no native()',
      },
      {
        member: 'mappingWithoutPackage',
        verdict: 'probe-error',
        other: 'the row has no package()',
      },
    ],
  );
});

test('a site probe for a package the workspace does not have reports that it cannot load it', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const args = await site(
    dir.path,
    `export default { replaces: { farewell: { wave: { native: () => 'Bye', package: (farewell) => farewell.wave() } } } };\n`,
  );

  const { status, json } = await probe(t.signal, dir.path, args);

  assert.equal(status, 1);
  assert.deepEqual(
    json.rows.map(({ group, member, claim, verdict }) => ({
      group,
      member,
      claim,
      verdict,
    })),
    [
      {
        group: 'farewell',
        member: '*',
        claim: 'loads',
        verdict: 'probe-error',
      },
    ],
  );
  assert.ok(
    json.rows[0].other.includes('ERR_MODULE_NOT_FOUND'),
    json.rows[0].other,
  );
});

test('a probe process that dies stops the run and names the entry', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await write(
    join(dir.path, 'catalog', 'exits.mjs'),
    `export default { apis: [], idioms: { exits: { native: () => process.exit(3), idiom: () => 0 } } };\n`,
  );

  const { status, stderr, json } = await probe(t.signal, dir.path, [
    '--catalog',
    join(dir.path, 'catalog'),
  ]);

  assert.equal(status, 2);
  assert.ok(stderr.includes('the probes of exits exited 3'), stderr);
  assert.equal(json, null);
});

test('two entries that probe two versions of one package are refused before anything installs', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  await write(
    join(dir.path, 'catalog', 'old.mjs'),
    `export default { apis: [], replaces: { 'greeter@1.0.0': {} } };\n`,
  );
  await write(
    join(dir.path, 'catalog', 'new.mjs'),
    `export default { apis: [], replaces: { 'greeter@2.0.0': {} } };\n`,
  );

  const { status, stderr, json } = await probe(
    t.signal,
    dir.path,
    ['--catalog', join(dir.path, 'catalog')],
    {
      env: isolatedNpm(dir.path, 'http://127.0.0.1:9/'),
    },
  );

  assert.equal(status, 2);
  assert.ok(
    stderr.includes('the catalog probes two versions of one package'),
    stderr,
  );
  assert.ok(stderr.includes('greeter@1.0.0'), stderr);
  assert.ok(stderr.includes('greeter@2.0.0'), stderr);
  assert.ok(!stderr.includes('npm install'), stderr);
  assert.equal(json, null);
});

test('an install that fails stops the run, names what it tried to install and leaves no scratch behind', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  await write(
    join(dir.path, 'catalog', 'greeting.mjs'),
    `export default { apis: [], replaces: {
      'greeter@1.0.0': { greet: { native: () => 'Hello, Ada!', package: (greeter) => greeter.greet('Ada') } },
      'farewell@2.0.0': { wave: { native: () => 'Bye', package: (farewell) => farewell.wave() } },
    } };\n`,
  );

  const { status, stderr, json } = await probe(
    t.signal,
    dir.path,
    ['--catalog', join(dir.path, 'catalog')],
    {
      env: isolatedNpm(dir.path, 'http://127.0.0.1:9/'),
    },
  );

  assert.equal(status, 2);
  assert.ok(
    stderr.includes('npm install greeter@1.0.0 farewell@2.0.0 failed'),
    stderr,
  );
  assert.equal(json, null);
  assert.deepEqual(await leftoverScratch(dir.path), []);
});

test('an --entry the catalog does not have is refused instead of probing nothing', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await write(
    join(dir.path, 'catalog', 'greeting.mjs'),
    `export default { apis: [] };\n`,
  );

  const { status, stderr, json } = await probe(t.signal, dir.path, [
    '--catalog',
    join(dir.path, 'catalog'),
    '--entry',
    'greting',
  ]);

  assert.equal(status, 2);
  assert.ok(
    stderr.includes(
      `no catalog entry named greting in ${join(dir.path, 'catalog')}`,
    ),
    stderr,
  );
  assert.equal(json, null);
});

test('a catalog with no entries is refused instead of reporting that every row holds', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'catalog'));

  const empty = await probe(t.signal, dir.path, [
    '--catalog',
    join(dir.path, 'catalog'),
  ]);
  const missing = await probe(t.signal, dir.path, [
    '--catalog',
    join(dir.path, 'catalgo'),
  ]);

  assert.deepEqual([empty.status, empty.json], [2, null]);
  assert.ok(
    empty.stderr.includes(`no catalog entries in ${join(dir.path, 'catalog')}`),
    empty.stderr,
  );
  assert.deepEqual([missing.status, missing.json], [2, null]);
  assert.ok(
    missing.stderr.includes(
      `no catalog entries in ${join(dir.path, 'catalgo')}`,
    ),
    missing.stderr,
  );
});

test('in a catalog run an open gap holds and a closed gap is reported gap-closed', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await write(
    join(dir.path, 'catalog', 'clone.mjs'),
    `export default { apis: [], idioms: {
      jsonDropsDates: {
        gap: 'a JSON round trip turns a Date into a string',
        native: () => structuredClone({ at: new Date(0) }),
        idiom: () => JSON.parse(JSON.stringify({ at: new Date(0) })),
      },
      nativeRefusesFunctions: {
        gap: 'structuredClone refuses functions',
        native: () => structuredClone({ run() {} }),
        idiom: () => ({ ...{ run() {} } }),
      },
      plainObjectsMatch: {
        gap: 'claimed open, but both sides copy a plain object the same way',
        native: () => structuredClone({ a: 1 }),
        idiom: () => JSON.parse(JSON.stringify({ a: 1 })),
      },
    } };\n`,
  );

  const { status, json } = await probe(t.signal, dir.path, [
    '--catalog',
    join(dir.path, 'catalog'),
  ]);

  assert.equal(status, 1);
  assert.deepEqual(
    json.rows.map(({ member, verdict }) => ({ member, verdict })),
    [
      { member: 'jsonDropsDates', verdict: 'holds' },
      { member: 'nativeRefusesFunctions', verdict: 'holds' },
      { member: 'plainObjectsMatch', verdict: 'gap-closed' },
    ],
  );
});

test('an entry flag reaches the probe and is carried on its rows', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const row = `{ native: () => typeof gc, idiom: () => 'function' }`;
  await write(
    join(dir.path, 'catalog', 'collect.mjs'),
    `export default { apis: [], flags: ['--expose-gc'], idioms: { gc: ${row} } };\n`,
  );
  await write(
    join(dir.path, 'catalog', 'collect-unflagged.mjs'),
    `export default { apis: [], idioms: { gc: ${row} } };\n`,
  );

  const { status, json } = await probe(t.signal, dir.path, [
    '--catalog',
    join(dir.path, 'catalog'),
  ]);

  assert.equal(status, 1);
  assert.deepEqual(
    json.rows.map(({ entry, flags, verdict }) => ({ entry, flags, verdict })),
    [
      { entry: 'collect-unflagged', flags: undefined, verdict: 'broken' },
      { entry: 'collect', flags: ['--expose-gc'], verdict: 'holds' },
    ],
  );
});

test('an entry’s env reaches the probe and is carried on its rows', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const row = `{ native: () => process.env.NODE_NATIVE_PROBE, idiom: () => 'on' }`;
  await write(
    join(dir.path, 'catalog', 'debug-log.mjs'),
    `export default { apis: [], env: { NODE_NATIVE_PROBE: 'on' }, idioms: { enabled: ${row} } };\n`,
  );
  await write(
    join(dir.path, 'catalog', 'debug-log-unset.mjs'),
    `export default { apis: [], idioms: { enabled: ${row} } };\n`,
  );

  const { status, json } = await probe(t.signal, dir.path, [
    '--catalog',
    join(dir.path, 'catalog'),
  ]);

  assert.equal(status, 1);
  assert.deepEqual(
    json.rows.map(({ entry, env, verdict }) => ({ entry, env, verdict })),
    [
      { entry: 'debug-log-unset', env: undefined, verdict: 'broken' },
      {
        entry: 'debug-log',
        env: { NODE_NATIVE_PROBE: 'on' },
        verdict: 'holds',
      },
    ],
  );
});

test('--entry reads only the entries it names, so a half-written sibling does not break the run', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await write(
    join(dir.path, 'catalog', 'ready.mjs'),
    `export default { apis: [], idioms: { same: { native: () => 1, idiom: () => 1 } } };\n`,
  );
  await write(
    join(dir.path, 'catalog', 'half-written.mjs'),
    'export default { apis: [], idioms: { same: { native: () =>\n',
  );

  const selected = await probe(t.signal, dir.path, [
    '--catalog',
    join(dir.path, 'catalog'),
    '--entry',
    'ready',
  ]);
  const everything = await probe(t.signal, dir.path, [
    '--catalog',
    join(dir.path, 'catalog'),
  ]);

  assert.equal(selected.status, 0, selected.stderr);
  assert.deepEqual(
    selected.json.rows.map(({ entry, verdict }) => ({ entry, verdict })),
    [{ entry: 'ready', verdict: 'holds' }],
  );
  assert.equal(everything.status, 2);
  assert.equal(everything.json, null);
});

test('a site probe can key a package subpath and gets that subpath’s export', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const workspace = join(dir.path, 'workspace');
  await write(join(workspace, 'package.json'), '{ "private": true }\n');
  await write(
    join(workspace, 'node_modules', 'greeter', 'package.json'),
    JSON.stringify({
      name: 'greeter',
      version: '1.0.0',
      type: 'module',
      exports: { '.': './index.js', './loud': './loud.js' },
    }),
  );
  await write(
    join(workspace, 'node_modules', 'greeter', 'index.js'),
    'export const greet = (name) => `Hello, ${name}!`;\n',
  );
  await write(
    join(workspace, 'node_modules', 'greeter', 'loud.js'),
    'export const shout = (name) => `HELLO, ${name}!`;\n',
  );
  await write(
    join(dir.path, 'site.mjs'),
    `export default { replaces: {
      greeter: { greet: { native: () => 'Hello, Ada!', package: (greeter) => greeter.greet('Ada') } },
      'greeter/loud': { shout: { native: () => 'HELLO, Ada!', package: (loud) => loud.shout('Ada') } },
    } };\n`,
  );

  const { status, json } = await probe(t.signal, dir.path, [
    '--site',
    join(dir.path, 'site.mjs'),
    '--from',
    workspace,
  ]);

  assert.equal(status, 0);
  assert.deepEqual(
    json.rows.map(({ group, member, verdict }) => ({ group, member, verdict })),
    [
      { group: 'greeter', member: 'greet', verdict: 'holds' },
      { group: 'greeter/loud', member: 'shout', verdict: 'holds' },
    ],
  );
});

test('the package side learns the URL its package or subpath loaded from, so it can run it in a child process', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const workspace = join(dir.path, 'workspace');
  await write(join(workspace, 'package.json'), '{ "private": true }\n');
  await write(
    join(workspace, 'node_modules', 'greeter', 'package.json'),
    JSON.stringify({
      name: 'greeter',
      version: '1.0.0',
      type: 'module',
      exports: { '.': './index.js', './loud': './loud.js' },
    }),
  );
  await write(
    join(workspace, 'node_modules', 'greeter', 'index.js'),
    'export const greet = (name) => `Hello, ${name}!`;\n',
  );
  await write(
    join(workspace, 'node_modules', 'greeter', 'loud.js'),
    'export const shout = (name) => `HELLO, ${name}!`;\n',
  );
  await write(
    join(dir.path, 'site.mjs'),
    `import { execFileSync } from 'node:child_process';
    const inChild = (url, call) => execFileSync(
      process.execPath,
      ['--input-type=module', '-e', \`const module = await import(\${JSON.stringify(url)}); process.stdout.write(module.\${call});\`],
      { encoding: 'utf8' },
    );
    export default { replaces: {
      greeter: { greet: { native: () => 'Hello, Ada!', package: (greeter, { url }) => inChild(url, "greet('Ada')") } },
      'greeter/loud': { shout: { native: () => 'HELLO, Ada!', package: (loud, { url }) => inChild(url, "shout('Ada')") } },
    } };\n`,
  );

  const { status, json } = await probe(t.signal, dir.path, [
    '--site',
    join(dir.path, 'site.mjs'),
    '--from',
    workspace,
  ]);

  assert.equal(status, 0, JSON.stringify(json));
  assert.deepEqual(
    json.rows.map(({ group, member, verdict }) => ({ group, member, verdict })),
    [
      { group: 'greeter', member: 'greet', verdict: 'holds' },
      { group: 'greeter/loud', member: 'shout', verdict: 'holds' },
    ],
  );
});

test('the package side can load another export of an installed package', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const workspace = join(dir.path, 'workspace');
  await write(join(workspace, 'package.json'), '{ "private": true }\n');
  await write(
    join(workspace, 'node_modules', 'greeter', 'package.json'),
    JSON.stringify({
      name: 'greeter',
      version: '1.0.0',
      type: 'module',
      exports: { '.': './index.js', './loud': './loud.js' },
    }),
  );
  await write(
    join(workspace, 'node_modules', 'greeter', 'index.js'),
    'export const greet = (name) => `Hello, ${name}!`;\n',
  );
  await write(
    join(workspace, 'node_modules', 'greeter', 'loud.js'),
    'export const shout = (text) => text.toUpperCase();\n',
  );
  await write(
    join(dir.path, 'site.mjs'),
    `export default { replaces: {
      greeter: { greet: {
        native: () => 'HELLO, ADA!',
        package: async (greeter, { load }) => (await load('greeter/loud')).shout(greeter.greet('Ada')),
      } },
      'greeter/loud': { shout: {
        native: () => 'HELLO, ADA!',
        package: async (loud, { load }) => loud.shout((await load('greeter')).greet('Ada')),
      } },
    } };\n`,
  );

  const { status, json } = await probe(t.signal, dir.path, [
    '--site',
    join(dir.path, 'site.mjs'),
    '--from',
    workspace,
  ]);

  assert.equal(status, 0, JSON.stringify(json));
  assert.deepEqual(
    json.rows.map(({ group, member, verdict, other }) => ({
      group,
      member,
      verdict,
      other,
    })),
    [
      {
        group: 'greeter',
        member: 'greet',
        verdict: 'holds',
        other: "'HELLO, ADA!'",
      },
      {
        group: 'greeter/loud',
        member: 'shout',
        verdict: 'holds',
        other: "'HELLO, ADA!'",
      },
    ],
  );
});

test('a key that resolves to a Node built-in is refused, and a file of the package is probed', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const workspace = join(dir.path, 'workspace');
  await write(join(workspace, 'package.json'), '{ "private": true }\n');
  await write(
    join(workspace, 'node_modules', 'string_decoder', 'package.json'),
    JSON.stringify({
      name: 'string_decoder',
      version: '1.3.0',
      main: 'lib/string_decoder.js',
    }),
  );
  await write(
    join(
      workspace,
      'node_modules',
      'string_decoder',
      'lib',
      'string_decoder.js',
    ),
    "exports.origin = 'npm';\n",
  );
  await write(
    join(workspace, 'node_modules', 'util', 'package.json'),
    JSON.stringify({ name: 'util', version: '0.12.5', main: 'util.js' }),
  );
  await write(
    join(workspace, 'node_modules', 'util', 'types.js'),
    "exports.origin = 'npm';\n",
  );
  const origin = `{ origin: { native: () => 'npm', package: (module) => module.origin } }`;
  await write(
    join(dir.path, 'site.mjs'),
    `export default { replaces: {
      string_decoder: ${origin},
      'string_decoder/lib/string_decoder.js': ${origin},
      'util/types': ${origin},
      'util/types.js': ${origin},
    } };\n`,
  );

  const { status, json } = await probe(t.signal, dir.path, [
    '--site',
    join(dir.path, 'site.mjs'),
    '--from',
    workspace,
  ]);

  assert.equal(status, 1);
  assert.deepEqual(
    json.rows.map(({ group, member, claim, verdict }) => ({
      group,
      member,
      claim,
      verdict,
    })),
    [
      {
        group: 'string_decoder',
        member: '*',
        claim: 'loads',
        verdict: 'probe-error',
      },
      {
        group: 'string_decoder/lib/string_decoder.js',
        member: 'origin',
        claim: 'equal',
        verdict: 'holds',
      },
      {
        group: 'util/types',
        member: '*',
        claim: 'loads',
        verdict: 'probe-error',
      },
      {
        group: 'util/types.js',
        member: 'origin',
        claim: 'equal',
        verdict: 'holds',
      },
    ],
  );
  assert.ok(
    json.rows[0].other.includes(
      'resolves to the Node built-in node:string_decoder',
    ),
    json.rows[0].other,
  );
  assert.ok(
    json.rows[2].other.includes(
      'resolves to the Node built-in node:util/types',
    ),
    json.rows[2].other,
  );
});

async function contents(directory) {
  const files = {};
  for (const entry of await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (entry.isFile())
      files[join(entry.parentPath, entry.name)] = await readFile(
        join(entry.parentPath, entry.name),
        'utf8',
      );
  }
  return files;
}

test('a site probe loads the package the workspace resolves and writes nothing into the workspace', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const workspace = join(dir.path, 'workspace');
  await workspaceWithGreeter(workspace);
  await write(
    join(dir.path, 'probes', 'node_modules', 'greeter', 'package.json'),
    JSON.stringify({
      name: 'greeter',
      version: '9.0.0',
      type: 'module',
      exports: './index.js',
    }),
  );
  await write(
    join(dir.path, 'probes', 'node_modules', 'greeter', 'index.js'),
    'export const greet = () => "wrong greeter";\n',
  );
  await write(
    join(dir.path, 'probes', 'site.mjs'),
    `export default { replaces: { greeter: { greet: {
      native: () => 'Hello, Ada!',
      package: (greeter) => greeter.greet('Ada'),
    } } } };\n`,
  );
  const before = await contents(workspace);

  const { status, json } = await probe(t.signal, dir.path, [
    '--site',
    join(dir.path, 'probes', 'site.mjs'),
    '--from',
    workspace,
  ]);

  assert.equal(status, 0);
  assert.deepEqual(
    json.rows.map(({ verdict, other }) => ({ verdict, other })),
    [{ verdict: 'holds', other: "'Hello, Ada!'" }],
  );
  assert.deepEqual(await contents(workspace), before);
});

// A registry on 127.0.0.1 that serves each package from a tarball `npm pack`
// built, so the install is a real `npm install` with no network.
async function registryOf(dir, packages) {
  const tarballs = new Map();
  await mkdir(join(dir, 'tarballs'));
  for (const [name, files] of Object.entries(packages)) {
    for (const [file, content] of Object.entries(files))
      await write(join(dir, 'packages', name, file), content);
    const { stdout } = await promisify(execFile)(
      'npm',
      [
        'pack',
        join(dir, 'packages', name),
        '--pack-destination',
        join(dir, 'tarballs'),
        '--json',
      ],
      {
        env: {
          PATH: process.env.PATH,
          ...isolatedNpm(dir, 'http://127.0.0.1:9/'),
        },
      },
    );
    // npm 12 keys `npm pack --json` by package name; npm 7-11 print an array.
    // The git hooks run with another PATH than a shell, so either npm can answer.
    const packed = JSON.parse(stdout);
    const { filename } = Array.isArray(packed) ? packed[0] : packed[name];
    tarballs.set(name, await readFile(join(dir, 'tarballs', filename)));
  }
  const server = createServer((request, response) => {
    const url = request.url ?? '/';
    const name = decodeURIComponent(url.slice(1).split('/-/')[0] ?? '');
    const tarball = tarballs.get(name);
    if (!tarball) {
      response.writeHead(404).end();
      return;
    }
    if (url.includes('/-/')) {
      response.writeHead(200).end(tarball);
      return;
    }
    const manifest = JSON.parse(packages[name]['package.json']);
    const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`;
    response.writeHead(200, { 'content-type': 'application/json' }).end(
      JSON.stringify({
        name,
        'dist-tags': { latest: manifest.version },
        versions: {
          [manifest.version]: {
            ...manifest,
            dist: {
              tarball: `${base}/${name}/-/${name}-${manifest.version}.tgz`,
              integrity: `sha512-${hash('sha512', tarball, 'base64')}`,
              shasum: hash('sha1', tarball, 'hex'),
            },
          },
        },
      }),
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

test('the catalog run installs packages under their real names, so a package finds its peer, and leaves no install behind', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  const server = await registryOf(dir.path, {
    'host-lib': {
      'package.json': JSON.stringify({
        name: 'host-lib',
        version: '1.0.0',
        type: 'module',
        exports: { '.': './index.js', './extra': './extra.js' },
      }),
      'index.js': 'export const greet = (name) => `Hello, ${name}!`;\n',
      'extra.js': 'export const wave = () => "o/";\n',
    },
    'peer-lib': {
      'package.json': JSON.stringify({
        name: 'peer-lib',
        version: '1.0.0',
        type: 'module',
        exports: './index.js',
        peerDependencies: { 'host-lib': '1.0.0' },
      }),
      'index.js':
        "import { greet } from 'host-lib';\nexport const shout = (name) => greet(name).toUpperCase();\n",
    },
  });
  try {
    await write(
      join(dir.path, 'catalog', 'shout.mjs'),
      `export default { apis: [], replaces: {
        'host-lib@1.0.0': { greet: { native: () => 'Hello, Ada!', package: (lib) => lib.greet('Ada') } },
        'host-lib@1.0.0/extra': { wave: { native: () => 'o/', package: (extra) => extra.wave() } },
        'peer-lib@1.0.0': { shout: { native: () => 'HELLO, ADA!', package: (lib) => lib.shout('Ada') } },
      } };\n`,
    );

    // With legacy peer deps, npm installs no peer on its own, as for a user whose
    // .npmrc sets it: host-lib resolves for peer-lib only under its real name.
    const { status, stderr, json } = await probe(
      t.signal,
      dir.path,
      ['--catalog', join(dir.path, 'catalog')],
      {
        env: {
          ...isolatedNpm(
            dir.path,
            `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/`,
          ),
          npm_config_legacy_peer_deps: 'true',
        },
      },
    );

    assert.equal(status, 0, stderr);
    assert.deepEqual(
      json.rows.map(({ group, member, verdict }) => ({
        group,
        member,
        verdict,
      })),
      [
        { group: 'host-lib@1.0.0', member: 'greet', verdict: 'holds' },
        { group: 'host-lib@1.0.0/extra', member: 'wave', verdict: 'holds' },
        { group: 'peer-lib@1.0.0', member: 'shout', verdict: 'holds' },
      ],
    );
    assert.deepEqual(await leftoverScratch(dir.path), []);
  } finally {
    server.close();
  }
});

// Installs packages that are only programs: a bin and no module to import.
async function installPrograms(workspace, packages) {
  await write(join(workspace, 'package.json'), '{ "private": true }\n');
  for (const [name, { manifest, files }] of Object.entries(packages)) {
    const root = join(workspace, 'node_modules', name);
    await write(
      join(root, 'package.json'),
      JSON.stringify({ name, version: '1.0.0', ...manifest }),
    );
    for (const [file, content] of Object.entries(files))
      await write(join(root, file), content);
  }
}

// What a probe file needs to start a file with this Node, as catalog/support/child.mjs does.
const START = `import { execFileSync } from 'node:child_process';
const start = (...args) => execFileSync(process.execPath, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
`;

test('a commands row starts the program of a package that cannot be imported, and gets each verdict of a replaces row', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const workspace = join(dir.path, 'workspace');
  await installPrograms(workspace, {
    waver: {
      manifest: { bin: './cli.js' },
      files: { 'cli.js': "process.stdout.write('o/');\n" },
    },
  });
  await write(
    join(dir.path, 'site.mjs'),
    `${START}
    const wave = ({ bin }) => start(bin());
    export default { commands: { waver: {
      waver: { native: () => start('-e', "process.stdout.write('o/')"), package: wave },
      'waver: other hand': { native: () => '\\\\o', package: wave },
      'waver: open gap': { gap: 'no wave', native: () => { throw new RangeError('no wave'); }, package: wave },
      'waver: closed gap': { gap: 'no wave', native: () => 'o/', package: wave },
      'waver: better': { improves: 'both hands', native: () => '\\\\o/', package: wave },
      'waver: no better': { improves: 'both hands', native: () => 'o/', package: wave },
      'waver: exits 1': { native: () => 'o/', package: () => start('-e', 'process.exit(1)') },
      'waver: no package side': { native: () => 'o/' },
    } } };\n`,
  );

  const { status, stderr, json } = await probe(t.signal, dir.path, [
    '--site',
    join(dir.path, 'site.mjs'),
    '--from',
    workspace,
  ]);

  assert.equal(status, 1, stderr);
  assert.deepEqual(json.rows[0], {
    entry: 'site',
    group: 'commands',
    package: 'waver',
    member: 'waver',
    claim: 'equal',
    verdict: 'holds',
    native: "'o/'",
    other: "'o/'",
  });
  assert.deepEqual(
    json.rows.map(({ member, claim, verdict }) => [member, claim, verdict]),
    [
      ['waver', 'equal', 'holds'],
      ['waver: other hand', 'equal', 'broken'],
      ['waver: open gap', 'differs', 'holds'],
      ['waver: closed gap', 'differs', 'gap-closed'],
      ['waver: better', 'differs', 'holds'],
      ['waver: no better', 'differs', 'improvement-lost'],
      ['waver: exits 1', 'equal', 'probe-error'],
      ['waver: no package side', 'equal', 'probe-error'],
    ],
  );
  assert.equal(json.rows[7].other, 'the row has no package()');
});

test('bin finds the row’s own program or the one it is asked for, and names the package and the program it cannot find', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const workspace = join(dir.path, 'workspace');
  await installPrograms(workspace, {
    '@tools/single': { manifest: { bin: 'cli.js' }, files: {} },
    several: {
      manifest: {
        bin: { up: './bin/up.js', down: 'bin/down.js' },
        exports: {},
      },
      files: {},
    },
    programless: { manifest: {}, files: {} },
  });
  const row = (call) => `{ native: () => '', package: ({ bin }) => ${call} }`;
  await write(
    join(dir.path, 'site.mjs'),
    `export default { commands: {
      '@tools/single': { single: ${row('bin()')} },
      several: {
        up: ${row('bin()')},
        'up: with a case': ${row('bin()')},
        'up: another program': ${row("bin('down')")},
        toString: ${row('bin()')},
      },
      programless: { programless: ${row('bin()')} },
    } };\n`,
  );

  const { json } = await probe(t.signal, dir.path, [
    '--site',
    join(dir.path, 'site.mjs'),
    '--from',
    workspace,
  ]);

  const modules = join(workspace, 'node_modules');
  assert.deepEqual(
    json.rows.map(({ member, verdict, other }) => [member, verdict, other]),
    [
      ['single', 'broken', `'${join(modules, '@tools/single/cli.js')}'`],
      ['up', 'broken', `'${join(modules, 'several/bin/up.js')}'`],
      ['up: with a case', 'broken', `'${join(modules, 'several/bin/up.js')}'`],
      [
        'up: another program',
        'broken',
        `'${join(modules, 'several/bin/down.js')}'`,
      ],
      [
        'toString',
        'probe-error',
        'threw Error: several has no program toString in its bin; it has up, down',
      ],
      [
        'programless',
        'probe-error',
        'threw Error: programless has no program programless in its bin; it has none',
      ],
    ],
  );
});

test('a commands key the workspace does not have, or that names a subpath, is one loads probe-error, and the next package still runs', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const workspace = join(dir.path, 'workspace');
  await installPrograms(workspace, {
    waver: { manifest: { bin: 'cli.js' }, files: {} },
  });
  const row = `{ native: () => true, package: ({ bin }) => bin().endsWith('cli.js') }`;
  await write(
    join(dir.path, 'site.mjs'),
    `export default { commands: {
      absent: { one: ${row}, two: ${row} },
      'waver/cli.js': { waver: ${row} },
      waver: { waver: ${row} },
    } };\n`,
  );

  const { status, json } = await probe(t.signal, dir.path, [
    '--site',
    join(dir.path, 'site.mjs'),
    '--from',
    workspace,
  ]);

  assert.equal(status, 1);
  assert.deepEqual(
    json.rows.map((row) => [row.package, row.member, row.claim, row.verdict]),
    [
      ['absent', '*', 'loads', 'probe-error'],
      ['waver/cli.js', '*', 'loads', 'probe-error'],
      ['waver', 'waver', 'equal', 'holds'],
    ],
  );
  assert.ok(json.rows[0].other.includes('ERR_MODULE_NOT_FOUND'));
  assert.ok(json.rows[1].other.includes('waver/cli.js is not <package>'));
});

test('a spellings row compares native() with old(), and gets each verdict of an idiom row', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await write(
    join(dir.path, 'catalog', 'start.mjs'),
    `export default { apis: [], spellings: {
      '--old': { native: () => 'runs', old: () => 'runs' },
      '--old: other output': { native: () => 'runs', old: () => 'warns' },
      '--gone': { improves: 'Node refuses it', native: () => 'runs', old: () => 'refused' },
      '--back': { improves: 'Node refuses it', native: () => 'runs', old: () => 'runs' },
      '--closed': { gap: 'no new spelling', native: () => 'runs', old: () => 'runs' },
      '--throws': { native: () => 'runs', old: () => { throw new TypeError('no'); } },
      '--one-sided': { native: () => 'runs' },
    } };\n`,
  );

  const { status, stderr, json } = await probe(t.signal, dir.path, [
    '--catalog',
    join(dir.path, 'catalog'),
  ]);

  assert.equal(status, 1, stderr);
  assert.deepEqual(json.rows[0], {
    entry: 'start',
    group: 'spellings',
    member: '--old',
    claim: 'equal',
    verdict: 'holds',
    native: "'runs'",
    other: "'runs'",
  });
  assert.deepEqual(
    json.rows.map(({ member, claim, verdict }) => [member, claim, verdict]),
    [
      ['--old', 'equal', 'holds'],
      ['--old: other output', 'equal', 'broken'],
      ['--gone', 'differs', 'holds'],
      ['--back', 'differs', 'improvement-lost'],
      ['--closed', 'differs', 'gap-closed'],
      ['--throws', 'equal', 'probe-error'],
      ['--one-sided', 'equal', 'probe-error'],
    ],
  );
  assert.equal(json.rows[6].other, 'the row has no old()');
});

test('a features row holds while on() and off() differ, has no-effect once they are deep-equal, and proves nothing when a side throws or is missing', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await write(
    join(dir.path, 'catalog', 'guard.mjs'),
    `const refuse = () => { throw new RangeError('refused'); };
    export default { apis: [], flags: ['--expose-gc'], env: { GUARD: 'on' }, features: {
      '--guard': { effect: 'reads are refused', on: () => ({ read: false }), off: () => ({ read: true }) },
      '--guard: writes': { effect: 'writes are refused', on: () => ({ write: true }), off: () => ({ write: true }) },
      '--guard: on throws': { effect: 'x', on: refuse, off: () => 1 },
      '--guard: off throws': { effect: 'x', on: () => 1, off: refuse },
      '--guard: both throw': { effect: 'x', on: refuse, off: refuse },
      '--guard: no sides': { effect: 'x' },
    } };\n`,
  );

  const { status, stderr, json } = await probe(t.signal, dir.path, [
    '--catalog',
    join(dir.path, 'catalog'),
  ]);

  assert.equal(status, 1, stderr);
  assert.deepEqual(json.rows[0], {
    entry: 'guard',
    flags: ['--expose-gc'],
    env: { GUARD: 'on' },
    group: 'features',
    member: '--guard',
    claim: 'effect',
    verdict: 'holds',
    native: '{ read: false }',
    other: '{ read: true }',
  });
  assert.deepEqual(
    json.rows.map(({ member, claim, verdict }) => [member, claim, verdict]),
    [
      ['--guard', 'effect', 'holds'],
      ['--guard: writes', 'effect', 'no-effect'],
      ['--guard: on throws', 'effect', 'probe-error'],
      ['--guard: off throws', 'effect', 'probe-error'],
      ['--guard: both throw', 'effect', 'probe-error'],
      ['--guard: no sides', 'effect', 'probe-error'],
    ],
  );
  assert.ok(json.rows[2].native.includes('RangeError: refused'));
  assert.equal(json.rows[5].other, 'the row has no on() or off()');
});

test('a catalog run installs the package of a commands row and starts its program', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  const server = await registryOf(dir.path, {
    waver: {
      'package.json': JSON.stringify({
        name: 'waver',
        version: '1.0.0',
        bin: { wave: 'cli.js' },
      }),
      'cli.js': 'process.stdout.write(`o/ ${process.argv[2]}`);\n',
    },
  });
  try {
    await write(
      join(dir.path, 'catalog', 'wave.mjs'),
      `${START}
      export default { apis: [], commands: { 'waver@1.0.0': { wave: {
        native: () => 'o/ Ada',
        package: ({ bin }) => start(bin(), 'Ada'),
      } } } };\n`,
    );

    const { status, stderr, json } = await probe(
      t.signal,
      dir.path,
      ['--catalog', join(dir.path, 'catalog')],
      {
        env: isolatedNpm(
          dir.path,
          `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/`,
        ),
      },
    );

    assert.equal(status, 0, stderr);
    assert.deepEqual(json.rows, [
      {
        entry: 'wave',
        group: 'commands',
        package: 'waver@1.0.0',
        member: 'wave',
        claim: 'equal',
        verdict: 'holds',
        native: "'o/ Ada'",
        other: "'o/ Ada'",
      },
    ]);
  } finally {
    server.close();
  }
});

test('a commands key that pins another version than a replaces key, or no exact package version, is refused before anything installs', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  const refusal = async (id, entry) => {
    await write(
      join(dir.path, id, 'entry.mjs'),
      `export default { apis: [], ${entry} };\n`,
    );
    const { status, stderr } = await probe(
      t.signal,
      dir.path,
      ['--catalog', join(dir.path, id)],
      { env: isolatedNpm(dir.path, 'http://127.0.0.1:9/') },
    );
    return { status, stderr };
  };

  const versions = await refusal(
    'versions',
    `replaces: { 'waver@1.0.0': {} }, commands: { 'waver@2.0.0': {} }`,
  );
  const bare = await refusal('bare', `commands: { waver: {} }`);
  const subpath = await refusal('subpath', `commands: { 'waver@1.0.0/x': {} }`);

  assert.deepEqual([versions.status, bare.status, subpath.status], [2, 2, 2]);
  assert.ok(
    versions.stderr.includes(
      'two versions of one package: waver@1.0.0 and waver@2.0.0',
    ),
    versions.stderr,
  );
  assert.ok(bare.stderr.includes('waver is not <package>@<version>'));
  assert.ok(
    subpath.stderr.includes('waver@1.0.0/x is not <package>@<version>'),
  );
});

// Published packages for a lint row. The fake ESLint answers as the real one
// does: verify() runs the row's rule on what the parser made of the code, and
// refuses a .json file that no parser reads; calculateConfigForFile() merges the
// config blocks that apply to a file, with each severity as an array, and gives
// undefined when none does. preset
// imports optional-lib when it loads, so it loads only when the catalog's config
// table installs that peer. Rule no-bad reports; no-worse is on only in a
// TypeScript block, and no-other only as off.
const lintPackages = {
  eslint: {
    'package.json': JSON.stringify({
      name: 'eslint',
      version: '1.0.0',
      type: 'module',
      exports: './index.js',
    }),
    'index.js': `export class Linter {
      verify(code, [{ plugins, rules, languageOptions }], file) {
        if (file.endsWith('.json') && !languageOptions)
          return [{ ruleId: null, fatal: true, message: 'Parsing error: Unexpected token :' }];
        const source = languageOptions ? languageOptions.parser.parse(code) : code;
        const [ruleId] = Object.keys(rules);
        const [namespace, name] = ruleId.split('/');
        return plugins[namespace].rules[name](source) ? [{ ruleId, message: 'reported' }] : [];
      }
    }
    export class ESLint {
      constructor({ overrideConfig }) { this.blocks = overrideConfig; }
      async calculateConfigForFile(file) {
        const blocks = this.blocks.filter(({ files }) => !files || file.endsWith(files));
        if (blocks.length === 0) return undefined;
        return { rules: Object.assign({}, ...blocks.map(({ rules }) => rules)) };
      }
    }\n`,
  },
  'config-lib': {
    'package.json': JSON.stringify({
      name: 'config-lib',
      version: '1.0.0',
      type: 'module',
      exports: { './preset': './preset.js', './named': './named.js' },
      peerDependencies: { 'optional-lib': '1.0.0' },
      peerDependenciesMeta: { 'optional-lib': { optional: true } },
    }),
    'preset.js': `import { isBad } from 'optional-lib';
    export default {
      rules: { 'no-bad': isBad, 'no-worse': isBad, 'no-other': isBad, 'no-unset': isBad },
      configs: { recommended: [
        { rules: { 'plugin/no-bad': [2], 'plugin/no-other': [0] } },
        { files: '.ts', rules: { 'plugin/no-worse': [2] } },
      ] },
    };\n`,
    // As @zukhruf/eslint/nx: the default export is another plugin.
    'named.js': `export default { rules: {}, configs: {} };
    export const manifest = {
      rules: { 'no-runner': ({ devDependencies }) => 'tsx' in devDependencies },
      configs: { recommended: [{ files: 'package.json', rules: { 'manifest/no-runner': [2] } }] },
    };\n`,
  },
  'json-parser': {
    'package.json': JSON.stringify({
      name: 'json-parser',
      version: '1.0.0',
      type: 'module',
      exports: './index.js',
    }),
    'index.js': 'export const parse = (code) => JSON.parse(code);\n',
  },
  'optional-lib': {
    'package.json': JSON.stringify({
      name: 'optional-lib',
      version: '1.0.0',
      type: 'module',
      exports: './index.js',
    }),
    'index.js': "export const isBad = (code) => code.includes('bad');\n",
  },
};

const lintCatalog = async (dir, rows, configs = {}) => {
  await write(
    join(dir, 'catalog', 'support', 'lint-configs.mjs'),
    `export default ${JSON.stringify({
      'preset/recommended': {
        from: 'config-lib@1.0.0/preset',
        config: 'recommended',
        peers: ['optional-lib@1.0.0'],
      },
      ...configs,
    })};\n`,
  );
  await write(
    join(dir, 'catalog', 'no-bad.mjs'),
    `export default { apis: [], lint: ${JSON.stringify(
      Object.fromEntries(
        Object.entries(rows).map(([name, row]) => [
          name,
          {
            eslint: '1.0.0',
            plugin: 'config-lib@1.0.0/preset',
            code: 'bad();',
            ...row,
          },
        ]),
      ),
    )} };\n`,
  );
  return ['--catalog', join(dir, 'catalog')];
};

const verdicts = (json) =>
  json.rows.map(({ member, verdict }) => ({ member, verdict }));

test('a lint row loads its plugin from a subpath, with the peers the config table installs, and holds while the config agrees', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  const server = await registryOf(dir.path, lintPackages);
  try {
    const args = await lintCatalog(dir.path, {
      onEverywhere: { rule: 'plugin/no-bad', on: 'preset/recommended' },
      onInTypeScriptOnly: { rule: 'plugin/no-worse', on: 'preset/recommended' },
      failedAndOff: { rule: 'plugin/no-other', failed: 'it fails' },
      failedAndUnset: { rule: 'plugin/no-unset', failed: 'it fails' },
    });

    const { status, stderr, json } = await probe(t.signal, dir.path, args, {
      env: isolatedNpm(
        dir.path,
        `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/`,
      ),
    });

    assert.equal(status, 0, JSON.stringify(json) + stderr);
    assert.deepEqual(verdicts(json), [
      { member: 'onEverywhere', verdict: 'holds' },
      { member: 'onInTypeScriptOnly', verdict: 'holds' },
      { member: 'failedAndOff', verdict: 'holds' },
      { member: 'failedAndUnset', verdict: 'holds' },
    ]);
  } finally {
    server.close();
  }
});

test('a row that says on, whose rule the published config does not turn on, is a config-mismatch', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  const server = await registryOf(dir.path, lintPackages);
  try {
    const args = await lintCatalog(dir.path, {
      setToOff: { rule: 'plugin/no-other', on: 'preset/recommended' },
      absent: { rule: 'plugin/no-unset', on: 'preset/recommended' },
    });

    const { status, json } = await probe(t.signal, dir.path, args, {
      env: isolatedNpm(
        dir.path,
        `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/`,
      ),
    });

    assert.equal(status, 1);
    assert.deepEqual(verdicts(json), [
      { member: 'setToOff', verdict: 'config-mismatch' },
      { member: 'absent', verdict: 'config-mismatch' },
    ]);
    assert.ok(
      json.rows[0].other.includes(
        'plugin/no-other is not on in preset/recommended of config-lib@1.0.0/preset',
      ),
      json.rows[0].other,
    );
  } finally {
    server.close();
  }
});

test('a row that says failed, off or unmeasured, whose rule a published config turns on, is a config-mismatch', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  const server = await registryOf(dir.path, lintPackages);
  try {
    const args = await lintCatalog(dir.path, {
      failed: { rule: 'plugin/no-bad', failed: 'it fails' },
      off: { rule: 'plugin/no-bad', off: 'it is off' },
      unmeasured: { rule: 'plugin/no-worse', unmeasured: 'nothing judged it' },
    });

    const { status, json } = await probe(t.signal, dir.path, args, {
      env: isolatedNpm(
        dir.path,
        `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/`,
      ),
    });

    assert.equal(status, 1);
    assert.deepEqual(verdicts(json), [
      { member: 'failed', verdict: 'config-mismatch' },
      { member: 'off', verdict: 'config-mismatch' },
      { member: 'unmeasured', verdict: 'config-mismatch' },
    ]);
    assert.ok(
      json.rows[0].other.includes(
        'plugin/no-bad is on in preset/recommended of config-lib@1.0.0/preset',
      ),
      json.rows[0].other,
    );
  } finally {
    server.close();
  }
});

test('a row whose on names a config the table does not have proves nothing', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  const server = await registryOf(dir.path, lintPackages);
  try {
    const args = await lintCatalog(dir.path, {
      unknown: { rule: 'plugin/no-bad', on: 'preset/other' },
    });

    const { status, json } = await probe(t.signal, dir.path, args, {
      env: isolatedNpm(
        dir.path,
        `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/`,
      ),
    });

    assert.equal(status, 1);
    assert.deepEqual(verdicts(json), [
      { member: 'unknown', verdict: 'probe-error' },
    ]);
  } finally {
    server.close();
  }
});

// A row about a rule that reads a package.json, from a plugin that is not the
// default export of its module.
const manifestRow = {
  plugin: 'config-lib@1.0.0/named',
  export: 'manifest',
  rule: 'manifest/no-runner',
  file: 'package.json',
  parser: 'json-parser@1.0.0',
  code: '{ "devDependencies": { "tsx": "4.23.15" } }',
};
const manifestConfig = {
  from: 'config-lib@1.0.0/named',
  export: 'manifest',
  config: 'recommended',
  peers: [],
};

// Breaks when the row's code is linted as probe.mjs, its parser is not
// installed or not given to ESLint, the plugin is the default export (of the
// row or of the config), or a config is not resolved for the row's file.
test('a lint row lints its code as the file it names, with its parser and the named export of its plugin, and is judged by the configs of that file', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  const server = await registryOf(dir.path, lintPackages);
  try {
    const args = await lintCatalog(
      dir.path,
      {
        on: { ...manifestRow, on: 'manifest/recommended' },
        off: { ...manifestRow, off: 'it is off' },
        onForAnotherFile: {
          rule: 'plugin/no-bad',
          on: 'manifest/recommended',
        },
      },
      { 'manifest/recommended': manifestConfig },
    );

    const { status, stderr, json } = await probe(t.signal, dir.path, args, {
      env: isolatedNpm(
        dir.path,
        `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/`,
      ),
    });

    assert.equal(status, 1, stderr);
    assert.deepEqual(
      json.rows.map(({ member, verdict, other }) => [member, verdict, other]),
      [
        ['on', 'holds', 'reported'],
        [
          'off',
          'config-mismatch',
          'manifest/no-runner is on in manifest/recommended of config-lib@1.0.0/named, but the row says it is not on',
        ],
        [
          'onForAnotherFile',
          'config-mismatch',
          'plugin/no-bad is not on in manifest/recommended of config-lib@1.0.0/named',
        ],
      ],
    );
  } finally {
    server.close();
  }
});

// Breaks when code that ESLint cannot read counts as code the rule passed.
test('a lint row whose file needs a parser and names none proves nothing, and says that the file cannot be read', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  const server = await registryOf(dir.path, lintPackages);
  try {
    const { parser: _parser, ...unparsed } = manifestRow;
    const args = await lintCatalog(
      dir.path,
      { unparsed: { ...unparsed, on: 'manifest/recommended' } },
      { 'manifest/recommended': manifestConfig },
    );

    const { status, json } = await probe(t.signal, dir.path, args, {
      env: isolatedNpm(
        dir.path,
        `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/`,
      ),
    });

    assert.equal(status, 1);
    assert.deepEqual(verdicts(json), [
      { member: 'unparsed', verdict: 'probe-error' },
    ]);
    assert.ok(
      json.rows[0].other.includes(
        'package.json does not parse and the row names no parser: Parsing error: Unexpected token :',
      ),
      json.rows[0].other,
    );
  } finally {
    server.close();
  }
});

// Breaks when a missing export or config reads as a rule that nothing turns on.
test('a row or a config that names an export its module does not have, or a config its plugin does not have, proves nothing and names what is missing', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  const server = await registryOf(dir.path, lintPackages);
  try {
    const { export: _export, ...ofDefault } = manifestConfig;
    const args = await lintCatalog(
      dir.path,
      {
        rowExport: {
          ...manifestRow,
          export: 'manifests',
          on: 'manifest/recommended',
        },
        configExport: { ...manifestRow, on: 'typo/recommended' },
        configOfDefault: { ...manifestRow, on: 'default/recommended' },
      },
      {
        'manifest/recommended': manifestConfig,
        'typo/recommended': { ...manifestConfig, export: 'manifests' },
        'default/recommended': ofDefault,
      },
    );

    const { status, json } = await probe(t.signal, dir.path, args, {
      env: isolatedNpm(
        dir.path,
        `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/`,
      ),
    });

    assert.equal(status, 1);
    assert.deepEqual(
      json.rows.map(({ member, verdict, other }) => [member, verdict, other]),
      [
        [
          'rowExport',
          'probe-error',
          'threw config-lib@1.0.0/named has no export manifests',
        ],
        [
          'configExport',
          'probe-error',
          'threw config-lib@1.0.0/named has no export manifests',
        ],
        [
          'configOfDefault',
          'probe-error',
          'threw the export default of config-lib@1.0.0/named has no config recommended',
        ],
      ],
    );
  } finally {
    server.close();
  }
});

test('a lint row whose catalog has no config table stops the run', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await write(
    join(dir.path, 'catalog', 'no-bad.mjs'),
    `export default { apis: [], lint: { row: { eslint: '1.0.0', plugin: 'p@1.0.0', rule: 'p/r', on: 'x/y', code: 'c' } } };\n`,
  );

  const { status, stderr, json } = await probe(t.signal, dir.path, [
    '--catalog',
    join(dir.path, 'catalog'),
  ]);

  assert.equal(status, 2);
  assert.ok(stderr.includes('lint-configs.mjs'), stderr);
  assert.equal(json, null);
});

// Starts the probe, on the catalog in `dir` unless `args` say otherwise, and
// gives the process, for a test that stops it.
async function startProbe(
  dir,
  env,
  signal,
  args = ['--catalog', join(dir, 'catalog')],
) {
  const surface = join(dir, 'surface.json');
  await writeFile(surface, JSON.stringify({ node: process.version, apis: {} }));
  return spawn(process.execPath, [script, '--surface', surface, ...args], {
    env: { PATH: process.env.PATH, ...env },
    stdio: ['ignore', 'ignore', 'pipe'],
    signal,
    killSignal: 'SIGKILL',
  });
}

// The row and the program it starts share the stderr of the run, so 'close'
// comes only when both have ended. Each ends by itself after ten seconds, and
// says so. Breaks when a stop leaves the scratch folder, kills only the probe's
// own child, or ends the run with an exit code.
test('a run stopped by SIGTERM ends what its rows started, leaves no scratch folder and dies by SIGTERM', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  await write(
    join(dir.path, 'catalog', 'long.mjs'),
    `import { spawn } from 'node:child_process';
    import { setTimeout } from 'node:timers/promises';
    export default { apis: [], idioms: { long: { idiom: () => 1, native: async () => {
      spawn(process.execPath, ['-e', "console.error('running'); setTimeout(() => console.error('the program ended by itself'), 10_000)"], { stdio: 'inherit' });
      await setTimeout(10_000);
      console.error('the row ended by itself');
    } } } };\n`,
  );
  const run = await startProbe(
    dir.path,
    { TMPDIR: join(dir.path, 'tmp') },
    t.signal,
  );
  const ended = once(run, 'close');
  let stderr = '';
  const running = Promise.withResolvers();
  run.stderr.on('data', (chunk) => {
    stderr += chunk;
    if (stderr.includes('running')) running.resolve(undefined);
  });
  await Promise.race([running.promise, ended]);
  const during = await leftoverScratch(dir.path);

  run.kill('SIGTERM');
  const [code, signal] = await ended;

  assert.equal(during.length, 1, stderr);
  assert.deepEqual([code, signal], [null, 'SIGTERM'], stderr);
  assert.equal(stderr, 'running\n');
  assert.deepEqual(await leftoverScratch(dir.path), []);
});

// The row waits inside inScratch, and ends by itself after five seconds. Breaks
// when the row's folder is made beside the folder of the run, where the stop,
// which kills the row before it can remove its folder, leaves it; or when a site
// run writes into the workspace.
test('a catalog run and a site run stopped by SIGTERM in a row that sits inside inScratch leave nothing in the temp folder or the workspace', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  const inScratch = new URL('../catalog/support/scratch.mjs', import.meta.url);
  const workspace = join(dir.path, 'workspace');
  await workspaceWithGreeter(workspace);
  const before = await contents(workspace);
  const waiting = join(dir.path, 'catalog', 'waiting.mjs');
  await write(
    waiting,
    `import { setTimeout } from 'node:timers/promises';
    import { inScratch } from ${JSON.stringify(inScratch.href)};
    export default { apis: [], idioms: { waiting: { idiom: () => 1, native: () =>
      inScratch({ 'a.txt': 'a' }, async () => {
        console.error('running');
        await setTimeout(5_000);
        console.error('the row ended by itself');
      }) } } };\n`,
  );
  const stopped = async (temp, args) => {
    await mkdir(join(dir.path, temp));
    const run = await startProbe(
      dir.path,
      { TMPDIR: join(dir.path, temp) },
      t.signal,
      args,
    );
    const ended = once(run, 'close');
    let stderr = '';
    const running = Promise.withResolvers();
    run.stderr.on('data', (chunk) => {
      stderr += chunk;
      if (stderr.includes('running')) running.resolve(undefined);
    });
    await Promise.race([running.promise, ended]);
    run.kill('SIGTERM');
    const [, signal] = await ended;
    return { signal, stderr, left: await readdir(join(dir.path, temp)) };
  };

  const catalog = await stopped('tmp-catalog', [
    '--catalog',
    join(dir.path, 'catalog'),
  ]);
  const site = await stopped('tmp-site', [
    '--site',
    waiting,
    '--from',
    workspace,
  ]);

  const clean = { signal: 'SIGTERM', stderr: 'running\n', left: [] };
  assert.deepEqual({ catalog, site }, { catalog: clean, site: clean });
  assert.deepEqual(await contents(workspace), before);
});

// Breaks when the temp folder of the rows is inside the folder of the install.
test('a row’s files in inScratch do not find the packages that the run installed', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  const inScratch = new URL('../catalog/support/scratch.mjs', import.meta.url);
  const server = await registryOf(dir.path, {
    greeter: {
      'package.json': JSON.stringify({ name: 'greeter', version: '1.0.0' }),
      'index.js': "exports.greet = () => 'Hello';\n",
    },
  });
  try {
    await write(
      join(dir.path, 'catalog', 'alone.mjs'),
      `import { createRequire } from 'node:module';
      import { join } from 'node:path';
      import { inScratch } from ${JSON.stringify(inScratch.href)};
      export default { apis: [], replaces: { 'greeter@1.0.0': { greet: {
        native: () => 'Hello',
        package: ({ greet }) => greet(),
      } } }, idioms: { alone: {
        idiom: () => 'MODULE_NOT_FOUND',
        native: () => inScratch({ 'a.js': '' }, (cwd) => {
          try { return createRequire(join(cwd, 'a.js')).resolve('greeter'); } catch (error) { return error.code; }
        }),
      } } };\n`,
    );

    const { status, stderr, json } = await probe(
      t.signal,
      dir.path,
      ['--catalog', join(dir.path, 'catalog')],
      {
        env: isolatedNpm(
          dir.path,
          `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/`,
        ),
      },
    );

    assert.equal(status, 0, JSON.stringify(json) + stderr);
    assert.deepEqual(verdicts(json), [
      { member: 'greet', verdict: 'holds' },
      { member: 'alone', verdict: 'holds' },
    ]);
  } finally {
    server.close();
  }
});

// The npm of this run is a stand-in that writes files for the cleanup to remove,
// connects to the test and, after ten seconds, says that it ended by itself.
// SIGINT goes to the run until it ends, so one arrives during the cleanup, as
// the second one of a Ctrl-C can (see runOn). Breaks when a stop leaves npm
// running, or when a later signal ends the run before its cleanup.
test('a run that gets SIGINT again and again during its install ends npm, leaves no scratch folder and dies by SIGINT', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  await write(
    join(dir.path, 'catalog', 'greeting.mjs'),
    `export default { apis: [], replaces: { 'greeter@1.0.0': {} } };\n`,
  );
  const server = createSocketServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await mkdir(join(dir.path, 'bin'));
    await writeFile(
      join(dir.path, 'bin', 'npm'),
      `#!/usr/bin/env node
      for (let file = 0; file < 500; file += 1) require('node:fs').writeFileSync(String(file), '');
      const socket = require('node:net').connect(${/** @type {import('node:net').AddressInfo} */ (server.address()).port}, '127.0.0.1');
      setTimeout(() => socket.end('npm ended by itself'), 10_000);\n`,
      { mode: 0o755 },
    );
    const connected = once(server, 'connection', { signal: t.signal });
    const run = await startProbe(
      dir.path,
      {
        PATH: `${join(dir.path, 'bin')}:${process.env.PATH}`,
        TMPDIR: join(dir.path, 'tmp'),
      },
      t.signal,
    );
    const ended = once(run, 'exit');
    const [npm] = await connected;
    const said = consumeText(npm);

    while (run.exitCode === null && run.signalCode === null) {
      run.kill('SIGINT');
      await setImmediate();
    }
    const [code, signal] = await ended;

    assert.deepEqual([code, signal], [null, 'SIGINT']);
    assert.deepEqual(await leftoverScratch(dir.path), []);
    assert.equal(await said, '');
  } finally {
    server.close();
  }
});

// Runs a copy of scripts/dist with no node_modules anywhere above it, the way the plugin cache
// holds it, so a dependency the bundle missed fails here.
test('the bundle runs alone, with no node_modules, and probes a catalog in a scratch folder it removes', async (t) => {
  await using dir = await new TemporaryFiles().directory('probe-');
  await mkdir(join(dir.path, 'tmp'));
  const alone = join(dir.path, 'plugin');
  await cp(fileURLToPath(new URL('./dist', import.meta.url)), alone, {
    recursive: true,
  });
  await write(
    join(dir.path, 'catalog', 'ready.mjs'),
    `export default { apis: [], idioms: { same: { native: () => 1, idiom: () => 1 } } };\n`,
  );

  const { status, stderr, json } = await probe(
    t.signal,
    dir.path,
    ['--catalog', join(dir.path, 'catalog')],
    {
      entry: join(alone, 'probe.mjs'),
      env: { TMPDIR: join(dir.path, 'tmp') },
    },
  );

  assert.equal(status, 0, stderr);
  assert.deepEqual(
    json.rows.map(({ entry, verdict }) => ({ entry, verdict })),
    [{ entry: 'ready', verdict: 'holds' }],
  );
  assert.deepEqual(await leftoverScratch(dir.path), []);
});
