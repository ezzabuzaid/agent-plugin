import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { TemporaryFiles } from '@zukhruf/fs';

const script = fileURLToPath(new URL('../check-catalog.mjs', import.meta.url));

// Runs the check on a catalog of the given entries: the source of each entry's
// groups, by id. Every entry names an API the surface has and a review of it.
async function check(signal, dir, entries) {
  const catalog = join(dir, 'catalog');
  await mkdir(join(catalog, 'support'), { recursive: true });
  await writeFile(
    join(catalog, 'support', 'lint-configs.mjs'),
    'export default {};\n',
  );
  for (const [id, groups] of Object.entries(entries))
    await writeFile(
      join(catalog, `${id}.mjs`),
      `export default { apis: ['cli:--permission'], reviewedAt: 'v26.15.1', ${groups} };\n`,
    );
  const surface = join(dir, 'surface.json');
  await writeFile(
    surface,
    JSON.stringify({
      node: 'v26.15.1',
      apis: {
        'cli:--permission': { stability: 2 },
        'cli:NODE_COMPILE_CACHE': { stability: 2 },
      },
    }),
  );
  const child = spawn(
    process.execPath,
    [script, '--catalog', catalog, '--surface', surface],
    { stdio: ['ignore', 'ignore', 'pipe'], signal, killSignal: 'SIGKILL' },
  );
  const [stderr, [status]] = await Promise.all([
    text(child.stderr),
    once(child, 'close'),
  ]);
  return { status, stderr };
}

// What the check prints: each failed check, with its problems indented under it.
const report = (title, ...problems) => `${[title, ...problems].join('\n  ')}\n`;

const SIDES =
  'every replaced member, idiom, command and spelling carries both sides of its probe, every gap says what is missing, every improvement what Node does better, and no row is both';
const FEATURE =
  'every feature carries on() and off(), says its effect, and is neither a gap nor an improvement';
const native = 'native: () => 1';

test('an entry whose only row is in commands, spellings or features passes', async (t) => {
  await using dir = await new TemporaryFiles().directory('check-catalog-');

  const result = await check(t.signal, dir.path, {
    command: `commands: { 'waver@1.0.0': { 'wave: twice': { gap: 'no wave', ${native}, package: () => 2 } } }`,
    spelling: `spellings: { '--removed-from-node': { now: null, improves: 'refused', ${native}, old: () => 2 } }`,
    flag: `features: { '--permission: reads': { effect: 'refuses reads', on: () => 1, off: () => 2 } }`,
    variable: `features: { NODE_COMPILE_CACHE: { effect: 'keeps compiled code', on: () => 1, off: () => 2 } }`,
  });

  assert.deepEqual(result, { status: 0, stderr: '' });
});

test('an entry whose groups hold no row is refused, a package key with no program too', async (t) => {
  await using dir = await new TemporaryFiles().directory('check-catalog-');

  const result = await check(t.signal, dir.path, {
    empty: `commands: { 'waver@1.0.0': {} }, spellings: {}, features: {}`,
  });

  assert.deepEqual(result, {
    status: 1,
    stderr: report(
      'every entry claims at least one replacement a probe can check',
      'empty',
    ),
  });
});

test('a commands key with no version, a version range or a subpath is refused', async (t) => {
  await using dir = await new TemporaryFiles().directory('check-catalog-');
  const row = `{ wave: { ${native}, package: () => 1 } }`;

  const result = await check(t.signal, dir.path, {
    start: `commands: { waver: ${row}, 'ranged@^1.0.0': ${row}, 'deep@1.0.0/cli.js': ${row}, '@tools/fine@1.0.0': ${row} }`,
  });

  assert.deepEqual(result, {
    status: 1,
    stderr: report(
      'every commands key is <package>@<version>',
      'start commands waver',
      'start commands ranged@^1.0.0',
      'start commands deep@1.0.0/cli.js',
    ),
  });
});

test('a commands or spellings row without both functions, with both claims or with a claim that says nothing is refused', async (t) => {
  await using dir = await new TemporaryFiles().directory('check-catalog-');

  const result = await check(t.signal, dir.path, {
    start: `commands: { 'waver@1.0.0': {
        wave: {},
        'wave: both': { gap: 'a', improves: 'b', ${native}, package: () => 2 },
      } },
      spellings: {
        '--old': { now: '--new' },
        '--old: both': { now: '--new', gap: 'a', improves: 'b', ${native}, old: () => 2 },
        '--old: silent': { now: '--new', improves: ' ', ${native}, old: () => 2 },
      }`,
  });

  assert.deepEqual(result, {
    status: 1,
    stderr: report(
      SIDES,
      'start commands waver@1.0.0 wave: no native()',
      'start commands waver@1.0.0 wave: no package()',
      'start commands waver@1.0.0 wave: both: is a gap and an improvement; it is one or the other',
      'start spellings --old: no native()',
      'start spellings --old: no old()',
      'start spellings --old: both: is a gap and an improvement; it is one or the other',
      'start spellings --old: silent: improves does not say what Node does better',
    ),
  });
});

// Breaks when a row can leave the reader of a hit with nothing, or with two answers, to write.
test('a spellings row that does not say what to write now, or says something else than another row of its spelling, is refused', async (t) => {
  await using dir = await new TemporaryFiles().directory('check-catalog-');
  const sides = `${native}, old: () => 1`;

  const result = await check(t.signal, dir.path, {
    start: `spellings: {
      '--absent': { ${sides} },
      '--blank': { now: ' ', ${sides} },
      '--flag': { now: false, ${sides} },
      '--split': { now: '--new', ${sides} },
      '--split: case': { now: null, ${sides} },
      '--fine': { now: '--new', ${sides} },
      '--fine: case': { now: '--new', ${sides} },
    }`,
  });

  assert.deepEqual(result, {
    status: 1,
    stderr: report(
      'every spelling says what to write now, in words or null when nothing takes its place, and the same in each of its rows',
      'start spellings --absent: now is not a text or null',
      'start spellings --blank: now is not a text or null',
      'start spellings --flag: now is not a text or null',
      'start spellings --split: its rows say different things in now',
    ),
  });
});

// Breaks when one old spelling is reported twice, with two proofs that can drift apart.
test('one spelling in two entries is refused, also as a case, and the same flag with two values is not', async (t) => {
  await using dir = await new TemporaryFiles().directory('check-catalog-');
  const row = `{ now: null, ${native}, old: () => 1 }`;

  const result = await check(t.signal, dir.path, {
    a: `spellings: { '--old': ${row}, '--old: again': ${row}, '--mode=a': ${row} }`,
    b: `spellings: { '--old: case': ${row}, '--mode=b': ${row} }`,
  });

  assert.deepEqual(result, {
    status: 1,
    stderr: report('every spelling is in one entry', '--old: a, b'),
  });
});

test('a features row without both functions, without an effect in words, or with a gap or an improvement is refused', async (t) => {
  await using dir = await new TemporaryFiles().directory('check-catalog-');
  const sides = 'on: () => 1, off: () => 2';

  const result = await check(t.signal, dir.path, {
    guard: `features: {
      '--permission: no sides': { effect: 'a' },
      '--permission: no effect': { ${sides} },
      '--permission: blank effect': { effect: ' ', ${sides} },
      '--permission: gap': { effect: 'a', gap: 'b', ${sides} },
      '--permission: improves': { effect: 'a', improves: 'b', ${sides} },
    }`,
  });

  assert.deepEqual(result, {
    status: 1,
    stderr: report(
      FEATURE,
      'guard features --permission: no sides: no on()',
      'guard features --permission: no sides: no off()',
      'guard features --permission: no effect: effect does not say what the feature changes',
      'guard features --permission: blank effect: effect does not say what the feature changes',
      'guard features --permission: gap: a feature has no gap',
      'guard features --permission: improves: a feature has no improves',
    ),
  });
});

test('a features key whose flag or variable the surface does not have is refused', async (t) => {
  await using dir = await new TemporaryFiles().directory('check-catalog-');
  const row = `{ effect: 'a', on: () => 1, off: () => 2 }`;

  const result = await check(t.signal, dir.path, {
    guard: `features: { '--permision: reads': ${row}, NODE_CACHE: ${row}, '--permission': ${row} }`,
  });

  assert.deepEqual(result, {
    status: 1,
    stderr: report(
      'every feature is a flag or variable the surface has',
      'guard features --permision: reads: cli:--permision is not in surface.json',
      'guard features NODE_CACHE: cli:NODE_CACHE is not in surface.json',
    ),
  });
});

test('two versions of one package are refused across replaces, commands and lint rows, and one version in several places is not', async (t) => {
  await using dir = await new TemporaryFiles().directory('check-catalog-');
  const row = (side) => `{ x: { ${native}, ${side}: () => 1 } }`;
  const lint = (eslint, plugin) =>
    `lint: { x: { eslint: '${eslint}', plugin: '${plugin}', rule: 'p/r', code: 'c', off: 'noise', dependency: 'waver' } }`;

  const result = await check(t.signal, dir.path, {
    a: `replaces: { 'waver@1.0.0': ${row('package')}, 'waver@1.0.0/sub': ${row('package')}, 'same@1.0.0': ${row('package')} }, ${lint('9.0.0', 'plugged@1.0.0/x')}`,
    b: `replaces: { 'waver@1.0.0/other': ${row('package')} }, commands: { 'waver@2.0.0': ${row('package')}, 'plugged@2.0.0': ${row('package')}, 'same@1.0.0': ${row('package')} }, ${lint('10.0.0', 'same@1.0.0')}`,
  });

  assert.deepEqual(result, {
    status: 1,
    stderr: report(
      'the catalog names one version of each package',
      'waver: 1.0.0 in a, 1.0.0 in b, 2.0.0 in b',
      'eslint: 9.0.0 in a, 10.0.0 in b',
      'plugged: 1.0.0 in a, 2.0.0 in b',
    ),
  });
});

// Breaks when a parser is not a pin of the catalog, so the probe is the first to
// meet its two versions.
test('two versions of one parser are refused, between two lint rows and against a replaces key', async (t) => {
  await using dir = await new TemporaryFiles().directory('check-catalog-');
  const row = `{ x: { ${native}, package: () => 1 } }`;
  const lint = (parser) =>
    `lint: { x: { eslint: '9.0.0', plugin: 'plugged@1.0.0', parser: '${parser}', rule: 'p/r', code: 'c', off: 'noise', dependency: 'waver' } }`;

  const result = await check(t.signal, dir.path, {
    a: `replaces: { 'waver@1.0.0': ${row} }, ${lint('read@1.0.0/json')}`,
    b: `replaces: { 'waver@1.0.0': ${row} }, ${lint('read@2.0.0')}`,
    c: `replaces: { 'waver@1.0.0': ${row} }, ${lint('waver@3.0.0')}`,
  });

  assert.deepEqual(result, {
    status: 1,
    stderr: report(
      'the catalog names one version of each package',
      'waver: 1.0.0 in a, 1.0.0 in b, 1.0.0 in c, 3.0.0 in c',
      'read: 1.0.0 in a, 2.0.0 in b',
    ),
  });
});

// Breaks when a field that the probe reads can be there and say nothing.
test('a lint row whose file or export is blank or no string, or whose parser is no pinned package, is refused, and a row with all three passes', async (t) => {
  await using dir = await new TemporaryFiles().directory('check-catalog-');
  const row = (fields) =>
    `{ eslint: '9.0.0', plugin: 'plugged@1.0.0', rule: 'p/r', code: 'c', off: 'noise', dependency: 'waver', ${fields} }`;

  const result = await check(t.signal, dir.path, {
    a: `replaces: { 'waver@1.0.0': { x: { ${native}, package: () => 1 } } }, lint: {
      fine: ${row(`file: 'package.json', parser: '@scope/read@1.0.0/json', export: 'manifest'`)},
      blank: ${row(`file: ' ', parser: '', export: ''`)},
      typed: ${row(`file: 1, parser: ['read@1.0.0'], export: null`)},
      unset: ${row('file: undefined, parser: undefined, export: undefined')},
      bare: ${row(`parser: 'read'`)},
      ranged: ${row(`parser: 'read@^1.0.0'`)},
    }`,
  });

  assert.deepEqual(result, {
    status: 1,
    stderr: [
      report(
        'the file of a lint row is a name',
        'a lint blank: file is empty or no string',
        'a lint typed: file is empty or no string',
        'a lint unset: file is empty or no string',
      ),
      report(
        'the parser of a lint row is <package>@<version>[/<subpath>]',
        'a lint blank: parser is not <package>@<version>[/<subpath>]',
        'a lint typed: parser is not <package>@<version>[/<subpath>]',
        'a lint unset: parser is not <package>@<version>[/<subpath>]',
        'a lint bare: parser is not <package>@<version>[/<subpath>]',
        'a lint ranged: parser is not <package>@<version>[/<subpath>]',
      ),
      report(
        'the export of a lint row is a name',
        'a lint blank: export is empty or no string',
        'a lint typed: export is empty or no string',
        'a lint unset: export is empty or no string',
      ),
    ].join(''),
  });
});

// Breaks when a rule about a program of a start, such as nodemon, cannot be recorded in the catalog.
test('a lint row may name a package that its entry runs as a command, and a package the entry does not have is refused', async (t) => {
  await using dir = await new TemporaryFiles().directory('check-catalog-');
  const row = (dependency) =>
    `{ eslint: '9.0.0', plugin: 'plugged@1.0.0', rule: 'p/r', code: 'c', off: 'noise', dependency: '${dependency}' }`;

  const result = await check(t.signal, dir.path, {
    a: `commands: { 'runner@1.0.0': { runner: { ${native}, package: () => 1 } } }, lint: {
      command: ${row('runner')},
      ghost: ${row('ghost')},
    }`,
  });

  assert.deepEqual(result, {
    status: 1,
    stderr: report(
      'every lint row names one subject: an idiom of its entry, a package its entry replaces or runs as a command, or a deprecated or legacy API',
      'a lint ghost: dependency ghost is not one',
    ),
  });
});
