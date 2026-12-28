import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';

import {
  findWorkspace,
  gitEnv,
  listen,
  repoWith,
  runInventory,
  scan as runScan,
  script,
  write,
} from './testing/inventory.mjs';
import { RELEASE, nodeMirror } from './testing/node-mirror.mjs';

// Captured from https://unpkg.com/module-replacements@3.4.0/manifests/ and
// trimmed to the entries these tests read (`engines` and `webFeatureId` left
// out). In 3.4.0 no package appears in two manifests and micro-utilities has
// no native replacement.
const E18E = {
  native: {
    mappings: {
      'array.prototype.at': {
        type: 'module',
        moduleName: 'array.prototype.at',
        replacements: ['Array.prototype.at'],
      },
      'has-symbols': {
        type: 'module',
        moduleName: 'has-symbols',
        replacements: ['has-symbols'],
      },
      'safe-buffer': {
        type: 'module',
        moduleName: 'safe-buffer',
        replacements: ['safe-buffer'],
      },
      inherits: {
        type: 'module',
        moduleName: 'inherits',
        replacements: ['extends', 'util.inherits'],
      },
    },
    replacements: {
      'Array.prototype.at': {
        id: 'Array.prototype.at',
        type: 'native',
        url: {
          type: 'mdn',
          id: 'Web/JavaScript/Reference/Global_Objects/Array/at',
        },
      },
      'has-symbols': {
        id: 'has-symbols',
        type: 'removal',
        description:
          'Every modern environment has support for `Symbol`. You can just remove the check.',
        url: {
          type: 'mdn',
          id: 'Web/JavaScript/Reference/Global_Objects/Symbol',
        },
      },
      extends: {
        id: 'extends',
        type: 'native',
        description: 'ES6 classes `extends` syntax for prototype inheritance',
        url: { type: 'mdn', id: 'Web/JavaScript/Reference/Classes/extends' },
      },
      'util.inherits': {
        id: 'util.inherits',
        type: 'native',
        nodeFeatureId: { moduleName: 'node:util', exportName: 'inherits' },
        url: {
          type: 'node',
          id: 'api/util.html#utilinheritsconstructor-superconstructor',
        },
      },
      'safe-buffer': {
        id: 'safe-buffer',
        type: 'removal',
        description:
          'All modern versions of Node have `Buffer.from` for safely creating buffers from arbitrary types.',
        url: { type: 'node', id: 'api/buffer.html' },
      },
    },
  },
  'micro-utilities': { mappings: {}, replacements: {} },
  preferred: {
    mappings: {
      chalk: {
        type: 'module',
        moduleName: 'chalk',
        replacements: ['util.styleText', 'picocolors', 'ansis'],
      },
      execa: {
        type: 'module',
        moduleName: 'execa',
        replacements: ['tinyexec', 'nanoexec', 'Bun.Shell'],
      },
      rimraf: {
        type: 'module',
        moduleName: 'rimraf',
        replacements: ['fs.promises.rm', 'fs.promises.rmdir', 'premove'],
      },
      clipboardy: {
        type: 'module',
        moduleName: 'clipboardy',
        replacements: ['tinyclip', 'ClipboardAPI'],
      },
      dotenv: {
        type: 'module',
        moduleName: 'dotenv',
        replacements: ['process.loadEnvFile', '--env-file'],
      },
      'lodash-es': {
        type: 'module',
        moduleName: 'lodash-es',
        replacements: ['lodash-underscore', 'es-toolkit'],
      },
      jquery: {
        type: 'module',
        moduleName: 'jquery',
        replacements: ['jquery'],
      },
    },
    replacements: {
      'lodash-underscore': {
        id: 'lodash-underscore',
        type: 'removal',
        url: { type: 'e18e', id: 'lodash-underscore' },
        description:
          'lodash and Underscore can be replaced with native JavaScript APIs',
      },
      'es-toolkit': {
        id: 'es-toolkit',
        type: 'documented',
        replacementModule: 'es-toolkit',
      },
      jquery: {
        id: 'jquery',
        type: 'removal',
        url: { type: 'e18e', id: 'jquery' },
        description: 'jQuery can be replaced with native DOM and Web APIs',
      },
      'util.styleText': {
        id: 'util.styleText',
        type: 'native',
        nodeFeatureId: { moduleName: 'node:util', exportName: 'styleText' },
        url: {
          type: 'node',
          id: 'api/util.html#utilstyletextformat-text-options',
        },
      },
      picocolors: {
        id: 'picocolors',
        type: 'documented',
        replacementModule: 'picocolors',
      },
      ansis: { id: 'ansis', type: 'documented', replacementModule: 'ansis' },
      tinyexec: {
        id: 'tinyexec',
        type: 'documented',
        replacementModule: 'tinyexec',
      },
      nanoexec: {
        id: 'nanoexec',
        type: 'documented',
        replacementModule: 'nanoexec',
      },
      'Bun.Shell': {
        id: 'Bun.Shell',
        type: 'native',
        url: 'https://bun.com/docs/runtime/shell',
      },
      'fs.promises.rm': {
        id: 'fs.promises.rm',
        type: 'native',
        nodeFeatureId: { moduleName: 'node:fs/promises', exportName: 'rm' },
        url: { type: 'node', id: 'api/fs.html#fspromisesrmpath-options' },
      },
      'fs.promises.rmdir': {
        id: 'fs.promises.rmdir',
        type: 'native',
        nodeFeatureId: { moduleName: 'node:fs/promises', exportName: 'rmdir' },
        url: { type: 'node', id: 'api/fs.html#fspromisesrmdirpath-options' },
      },
      premove: {
        id: 'premove',
        type: 'documented',
        replacementModule: 'premove',
      },
      tinyclip: {
        id: 'tinyclip',
        type: 'documented',
        replacementModule: 'tinyclip',
      },
      ClipboardAPI: {
        id: 'ClipboardAPI',
        type: 'native',
        url: { type: 'mdn', id: 'Web/API/Clipboard_API' },
      },
      'process.loadEnvFile': {
        id: 'process.loadEnvFile',
        type: 'native',
        url: { type: 'node', id: 'api/process.html#processloadenvfilepath' },
      },
      '--env-file': {
        id: '--env-file',
        type: 'native',
        url: { type: 'node', id: 'api/cli.html#--env-filefile' },
      },
    },
  },
};

// A run whose e18e is the manifests above, unless a test gives others.
const scan = (signal, dir, repo, options = {}) =>
  runScan(signal, dir, repo, { manifests: E18E, ...options });

test('a target that is not a git work tree is refused instead of reporting nothing to replace', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  await write(
    join(dir.path, 'plain', 'package.json'),
    '{ "dependencies": { "chalk": "5.6.0" } }',
  );

  const { status, stderr, json } = await scan(
    t.signal,
    dir.path,
    join(dir.path, 'plain'),
  );

  assert.equal(status, 2);
  assert.ok(
    stderr.includes(`${join(dir.path, 'plain')} is not a git work tree`),
    stderr,
  );
  assert.equal(json, null);
});

test('a run on a Node other than the surface snapshot’s runs again on the snapshot’s, with its arguments and exit code', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  await using mirror = await nodeMirror({ ends: 'process.exitCode = 7;' });
  const repo = join(dir.path, 'repo');
  await repoWith(repo, { 'package.json': '{}' });
  const surface = join(dir.path, 'surface.json');
  await write(surface, JSON.stringify({ node: RELEASE, apis: {} }));
  const args = ['--surface', surface, '--node-mirror', mirror.url];

  const { status, stderr, json } = await runInventory(
    t.signal,
    repo,
    args,
    dir.path,
  );

  assert.equal(status, 7, stderr);
  assert.deepEqual(json, [script, repo, ...args]);
});

test('e18e manifests that cannot be fetched stop the run and name the URL, whether the server errs or nothing answers', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  await repoWith(join(dir.path, 'repo'), { 'package.json': '{}' });
  await write(
    join(dir.path, 'surface.json'),
    JSON.stringify({ node: process.version, apis: {} }),
  );
  const args = (e18e) => [
    '--surface',
    join(dir.path, 'surface.json'),
    '--catalog',
    join(dir.path, 'catalog'),
    '--e18e',
    e18e,
  ];
  const closed = await listen(() => {});
  const closedPort = /** @type {import('node:net').AddressInfo} */ (
    closed.address()
  ).port;
  closed.close();
  const erring = await listen((_request, response) =>
    response.writeHead(404).end(),
  );
  try {
    const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (erring.address()).port}/manifests`;

    const errs = await runInventory(
      t.signal,
      join(dir.path, 'repo'),
      args(base),
      dir.path,
    );
    const silent = await runInventory(
      t.signal,
      join(dir.path, 'repo'),
      args(`http://127.0.0.1:${closedPort}/manifests`),
      dir.path,
    );

    assert.deepEqual([errs.status, errs.json], [2, null]);
    assert.ok(
      errs.stderr.includes(`${base}/native.json answered 404`),
      errs.stderr,
    );
    assert.deepEqual([silent.status, silent.json], [2, null]);
    assert.ok(
      silent.stderr.includes(
        `http://127.0.0.1:${closedPort}/manifests/native.json could not be fetched`,
      ),
      silent.stderr,
    );
  } finally {
    erring.close();
  }
});

const styleTextEntry = `export default { apis: ['util:util.styleText'], reviewedAt: '${process.version}', replaces: { 'chalk@5.6.0': {
  red: { native: () => 0, package: () => 0 },
  green: { native: () => 0, package: () => 0 },
} } };\n`;

test('a nested workspace dependency is listed with every import site and the names each one uses', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  await repoWith(join(dir.path, 'repo'), {
    'package.json': '{ "private": true }',
    'packages/x/package.json': '{ "dependencies": { "chalk": "5.6.0" } }',
    'packages/x/src/default.ts':
      "import chalk from 'chalk';\nconsole.log(chalk.red('a'), chalk.bold.blue('b'));\n",
    'packages/x/src/named.ts': "import { Chalk } from 'chalk';\nnew Chalk();\n",
    'packages/x/src/both.ts':
      "import chalk, { Chalk } from 'chalk';\nnew Chalk(chalk.level);\n",
    'packages/x/src/namespace.ts':
      "import * as colors from 'chalk';\ncolors.default.red('x');\n",
    'packages/x/src/reexport.ts': "export { red } from 'chalk';\n",
    'packages/x/src/side-effect.ts': "import 'chalk';\n",
    'packages/x/src/dynamic.mjs':
      "export async function paint() {\n  const { default: chalk } = await import('chalk');\n  return chalk.green('x');\n}\n",
    'packages/x/src/required.cjs':
      "const { supportsColor } = require('chalk');\nmodule.exports = supportsColor;\n",
    'packages/x/src/types.ts':
      "import type { ChalkInstance } from 'chalk';\nexport type Paint = ChalkInstance;\n",
  });

  const { status, json } = await scan(
    t.signal,
    dir.path,
    join(dir.path, 'repo'),
    { entries: { 'style-text': styleTextEntry } },
  );

  assert.equal(status, 0);
  assert.deepEqual(findWorkspace(json, '.').dependencies, []);
  const [chalk] = findWorkspace(json, 'packages/x').dependencies;
  assert.deepEqual(
    { package: chalk.package, entries: chalk.entries, e18e: chalk.e18e },
    { package: 'chalk', entries: ['style-text'], e18e: ['util.styleText'] },
  );
  assert.deepEqual(
    chalk.sites.map(({ file, line, typeOnly, imports, members }) => ({
      file,
      line,
      typeOnly,
      imports,
      members,
    })),
    [
      {
        file: 'packages/x/src/both.ts',
        line: 1,
        typeOnly: false,
        imports: ['default', 'Chalk'],
        members: ['level'],
      },
      {
        file: 'packages/x/src/default.ts',
        line: 1,
        typeOnly: false,
        imports: ['default'],
        members: ['blue', 'bold', 'red'],
      },
      {
        file: 'packages/x/src/dynamic.mjs',
        line: 2,
        typeOnly: false,
        imports: ['default'],
        members: ['green'],
      },
      {
        file: 'packages/x/src/named.ts',
        line: 1,
        typeOnly: false,
        imports: ['Chalk'],
        members: [],
      },
      {
        file: 'packages/x/src/namespace.ts',
        line: 1,
        typeOnly: false,
        imports: ['default'],
        members: ['default', 'red'],
      },
      {
        file: 'packages/x/src/reexport.ts',
        line: 1,
        typeOnly: false,
        imports: ['red'],
        members: [],
      },
      {
        file: 'packages/x/src/required.cjs',
        line: 1,
        typeOnly: false,
        imports: ['supportsColor'],
        members: [],
      },
      {
        file: 'packages/x/src/side-effect.ts',
        line: 1,
        typeOnly: false,
        imports: [],
        members: [],
      },
      {
        file: 'packages/x/src/types.ts',
        line: 1,
        typeOnly: true,
        imports: ['ChalkInstance'],
        members: [],
      },
    ],
  );
});

test('only dependencies a workspace declares are listed, devDependencies included, never a transitive one', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  await repoWith(join(dir.path, 'repo'), {
    '.gitignore': 'node_modules/\n',
    'package.json': '{ "devDependencies": { "chalk": "5.6.0" } }',
    'node_modules/rimraf/package.json':
      '{ "name": "rimraf", "version": "6.0.0" }',
    'src/clean.ts':
      "import chalk from 'chalk';\nimport { rimraf } from 'rimraf';\nawait rimraf(chalk.red('dist'));\n",
  });

  const { status, json } = await scan(
    t.signal,
    dir.path,
    join(dir.path, 'repo'),
  );

  assert.equal(status, 0);
  assert.deepEqual(
    findWorkspace(json, '.').dependencies.map(
      (dependency) => dependency.package,
    ),
    ['chalk'],
  );
});

test('a site splits the names it uses into those the catalog maps and those that keep the package', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const entry = (apis, spec, member) =>
    `export default { apis: ${JSON.stringify(apis)}, reviewedAt: '${process.version}', replaces: { '${spec}': {
      ${member}: { native: () => 0, package: () => 0 },
    } } };\n`;
  await repoWith(join(dir.path, 'repo'), {
    'package.json':
      '{ "dependencies": { "lodash-es": "4.17.21", "@scope/colors": "1.0.0" } }',
    'src/named.ts':
      "import { groupBy, flatten, debounce } from 'lodash-es';\nexport { groupBy, flatten, debounce };\n",
    'src/namespace.ts':
      "import * as _ from 'lodash-es';\n_.groupBy([], String);\n_.chunk([], 2);\n",
    'src/scoped.ts':
      "import { paint, fade } from '@scope/colors';\npaint(fade);\n",
  });

  const { status, json } = await scan(
    t.signal,
    dir.path,
    join(dir.path, 'repo'),
    {
      entries: {
        'group-by': entry(
          ['js:Object.groupBy'],
          'lodash-es@4.17.21',
          'groupBy',
        ),
        flat: entry(
          ['js:Array.prototype.flat'],
          'lodash-es@4.17.21',
          'flatten',
        ),
        paint: entry(['util:util.styleText'], '@scope/colors@1.0.0', 'paint'),
      },
    },
  );

  assert.equal(status, 0);
  assert.deepEqual(
    findWorkspace(json, '.').dependencies.map(
      ({ package: name, entries, sites }) => ({
        name,
        entries,
        sites: sites.map(({ file, mapped, unmapped }) => ({
          file,
          mapped,
          unmapped,
        })),
      }),
    ),
    [
      {
        name: '@scope/colors',
        entries: ['paint'],
        sites: [
          { file: 'src/scoped.ts', mapped: ['paint'], unmapped: ['fade'] },
        ],
      },
      {
        name: 'lodash-es',
        entries: ['flat', 'group-by'],
        sites: [
          {
            file: 'src/named.ts',
            mapped: ['flatten', 'groupBy'],
            unmapped: ['debounce'],
          },
          {
            file: 'src/namespace.ts',
            mapped: ['groupBy'],
            unmapped: ['chunk'],
          },
        ],
      },
    ],
  );
});

test('a name counts as mapped only through a mapping row, carries the gaps proven for it, and a subpath site names its specifier', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  await repoWith(join(dir.path, 'repo'), {
    'package.json':
      '{ "dependencies": { "chalk": "6.0.1", "dayjs": "1.11.13", "dequal": "2.0.3" } }',
    'src/paint.ts':
      "import chalk from 'chalk';\nchalk.red('a');\nchalk.ansi256(208)('b');\nchalk.hex('#fff')('c');\n",
    'src/when.ts':
      "import dayjs from 'dayjs';\nexport const now = () => dayjs().valueOf();\n",
    'src/same.ts':
      "import { dequal } from 'dequal/lite';\nexport const same = dequal;\n",
  });

  const { status, json } = await scan(
    t.signal,
    dir.path,
    join(dir.path, 'repo'),
    {
      entries: {
        'style-text': `export default { apis: ['util:util.styleText'], reviewedAt: '${process.version}', replaces: { 'chalk@6.0.1': {
        red: { native: () => 0, package: () => 0 },
        hex: { native: () => 0, package: () => 0 },
        'hex: background': { gap: 'no background hex', native: () => 0, package: () => 1 },
        ansi256: { gap: 'no 256-colour palette', native: () => 0, package: () => 1 },
      } } };\n`,
        temporal: `export default { apis: ['js:Temporal'], reviewedAt: '${process.version}', replaces: { 'dayjs@1.11.13': {
        default: { native: () => 0, package: () => 0 },
      } } };\n`,
        'deep-equal': `export default { apis: ['util:util.isDeepStrictEqual'], reviewedAt: '${process.version}', replaces: { 'dequal@2.0.3/lite': {
        dequal: { native: () => 0, package: () => 0 },
      } } };\n`,
      },
    },
  );

  assert.equal(status, 0);
  assert.deepEqual(
    findWorkspace(json, '.').dependencies.map(({ package: name, sites }) => ({
      name,
      sites: sites.map(({ specifier, mapped, unmapped, gaps }) => ({
        specifier,
        mapped,
        unmapped,
        gaps,
      })),
    })),
    [
      {
        name: 'chalk',
        sites: [
          {
            specifier: 'chalk',
            mapped: ['hex', 'red'],
            unmapped: ['ansi256'],
            gaps: {
              ansi256: ['no 256-colour palette'],
              hex: ['no background hex'],
            },
          },
        ],
      },
      {
        name: 'dayjs',
        sites: [
          { specifier: 'dayjs', mapped: ['default'], unmapped: [], gaps: {} },
        ],
      },
      {
        name: 'dequal',
        sites: [
          {
            specifier: 'dequal/lite',
            mapped: ['dequal'],
            unmapped: [],
            gaps: {},
          },
        ],
      },
    ],
  );
});

test('every name in a member chain counts as used, so a gap or an unmapped name behind a chained name still reaches the site', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  await repoWith(join(dir.path, 'repo'), {
    'package.json': '{ "dependencies": { "chalk": "6.0.1" } }',
    'src/banner.ts':
      "import chalk from 'chalk';\nconsole.log(chalk.bgBlue.white.bold(' title '));\nconsole.log(chalk.red.ansi256(208)('warn'));\nconsole.log(chalk\n  .green\n  .underline('done'));\nconsole.log(chalk?.magenta?.dim('maybe'));\n",
  });

  const { status, json } = await scan(
    t.signal,
    dir.path,
    join(dir.path, 'repo'),
    {
      entries: {
        'style-text': `export default { apis: ['util:util.styleText'], reviewedAt: '${process.version}', replaces: { 'chalk@6.0.1': {
        bgBlue: { native: () => 0, package: () => 0 },
        white: { native: () => 0, package: () => 0 },
        bold: { native: () => 0, package: () => 0 },
        red: { native: () => 0, package: () => 0 },
        green: { native: () => 0, package: () => 0 },
        magenta: { native: () => 0, package: () => 0 },
        ansi256: { gap: 'no 256-colour palette', native: () => 0, package: () => 1 },
      } } };\n`,
      },
    },
  );

  assert.equal(status, 0);
  const [site] = findWorkspace(json, '.').dependencies[0].sites;
  assert.deepEqual(
    {
      members: site.members,
      mapped: site.mapped,
      unmapped: site.unmapped,
      gaps: site.gaps,
    },
    {
      members: [
        'ansi256',
        'bgBlue',
        'bold',
        'dim',
        'green',
        'magenta',
        'red',
        'underline',
        'white',
      ],
      mapped: ['bgBlue', 'bold', 'green', 'magenta', 'red', 'white'],
      unmapped: ['ansi256', 'dim', 'underline'],
      gaps: { ansi256: ['no 256-colour palette'] },
    },
  );
});

test('a name whose rows say Node does better counts as mapped, and its site lists those improvements apart from its gaps', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  await repoWith(join(dir.path, 'repo'), {
    'package.json':
      '{ "dependencies": { "continuation-local-storage": "3.2.1" } }',
    'src/context.ts':
      "import { createNamespace, getNamespace } from 'continuation-local-storage';\nexport const requests = createNamespace('requests');\nexport const current = () => getNamespace('requests');\n",
  });

  const { status, json } = await scan(
    t.signal,
    dir.path,
    join(dir.path, 'repo'),
    {
      entries: {
        'async-local-storage': `export default { apis: ['async_hooks:AsyncLocalStorage'], reviewedAt: '${process.version}', replaces: { 'continuation-local-storage@3.2.1': {
        'createNamespace: await': { improves: 'AsyncLocalStorage keeps the context across await', native: () => 1, package: () => 0 },
        'createNamespace: bind emitter': { gap: 'no bindEmitter', native: () => 0, package: () => 1 },
        'getNamespace: after await': { improves: 'the store is still there after await', native: () => 1, package: () => 0 },
      } } };\n`,
      },
    },
  );

  assert.equal(status, 0);
  assert.deepEqual(
    findWorkspace(json, '.').dependencies.map(({ package: name, sites }) => ({
      name,
      sites: sites.map(({ mapped, unmapped, gaps, improvements }) => ({
        mapped,
        unmapped,
        gaps,
        improvements,
      })),
    })),
    [
      {
        name: 'continuation-local-storage',
        sites: [
          {
            mapped: ['createNamespace', 'getNamespace'],
            unmapped: [],
            gaps: { createNamespace: ['no bindEmitter'] },
            improvements: {
              createNamespace: [
                'AsyncLocalStorage keeps the context across await',
              ],
              getNamespace: ['the store is still there after await'],
            },
          },
        ],
      },
    ],
  );
});

test('a workspace whose package.json is deleted from the working tree but still tracked is skipped, not fatal', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const repo = join(dir.path, 'repo');
  await repoWith(repo, {
    'package.json': '{ "dependencies": { "chalk": "6.0.1" } }',
    'tools/gone/package.json': '{ "dependencies": { "chalk": "6.0.1" } }',
    'tools/gone/index.ts':
      "import chalk from 'chalk';\nchalk.red('left behind');\n",
  });
  const git = (...args) =>
    promisify(execFile)(
      'git',
      ['-C', repo, '-c', 'user.email=t@t', '-c', 'user.name=t', ...args],
      { env: gitEnv(dir.path) },
    );
  await git(
    'add',
    '--',
    'package.json',
    'tools/gone/package.json',
    'tools/gone/index.ts',
  );
  await git(
    'commit',
    '-q',
    '--only',
    '-m',
    'init',
    '--',
    'package.json',
    'tools/gone/package.json',
    'tools/gone/index.ts',
  );
  await rm(join(repo, 'tools', 'gone', 'package.json'));

  const { status, stderr, json } = await scan(t.signal, dir.path, repo, {
    entries: { 'style-text': styleTextEntry },
  });

  assert.equal(status, 0, stderr);
  assert.deepEqual(
    json.workspaces.map((item) => item.path),
    ['.'],
  );
  assert.deepEqual(
    findWorkspace(json, '.').dependencies[0].sites.map((site) => site.file),
    ['tools/gone/index.ts'],
  );
});

test('a deleted but tracked tsconfig is skipped while the workspace keeps the signals of the ones present', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const repo = join(dir.path, 'repo');
  await repoWith(repo, {
    'package.json': '{}',
    'packages/y/package.json': '{}',
    'packages/y/tsconfig.json': '{ "compilerOptions": { "types": ["node"] } }',
    'packages/y/tsconfig.app.json':
      '{ "compilerOptions": { "lib": ["DOM", "ESNext"] } }',
  });
  const git = (...args) =>
    promisify(execFile)(
      'git',
      ['-C', repo, '-c', 'user.email=t@t', '-c', 'user.name=t', ...args],
      { env: gitEnv(dir.path) },
    );
  const tracked = [
    'package.json',
    'packages/y/package.json',
    'packages/y/tsconfig.json',
    'packages/y/tsconfig.app.json',
  ];
  await git('add', '--', ...tracked);
  await git('commit', '-q', '--only', '-m', 'init', '--', ...tracked);
  await rm(join(repo, 'packages', 'y', 'tsconfig.json'));

  const { status, stderr, json } = await scan(t.signal, dir.path, repo);

  assert.equal(status, 0, stderr);
  assert.deepEqual(
    {
      runtime: findWorkspace(json, 'packages/y').runtime,
      signals: findWorkspace(json, 'packages/y').signals,
    },
    { runtime: 'browser', signals: ['tsconfig.app.json lib has DOM'] },
  );
});

test('a package.json that exists but cannot be read stops the scan and names the file', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const repo = join(dir.path, 'repo');
  await repoWith(repo, {
    'package.json': '{}',
    'packages/broken/package.json': '{ "dependencies": ',
  });

  const { status, stderr, json } = await scan(t.signal, dir.path, repo);

  assert.equal(status, 2);
  assert.ok(
    stderr.includes(
      `${join(repo, 'packages', 'broken', 'package.json')} is not valid JSON`,
    ),
    stderr,
  );
  assert.equal(json, null);
});

test('files git ignores are not scanned, and a new file git would track is', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  await repoWith(join(dir.path, 'repo'), {
    '.gitignore': 'node_modules/\ndist/\n',
    'package.json': '{ "dependencies": { "chalk": "5.6.0" } }',
    'node_modules/chalk/index.js':
      "import chalk from 'chalk';\nchalk.red('vendored');\n",
    'dist/index.js': "import chalk from 'chalk';\nchalk.red('built');\n",
    'src/new.ts': "import chalk from 'chalk';\nchalk.red('new');\n",
  });

  const { status, json } = await scan(
    t.signal,
    dir.path,
    join(dir.path, 'repo'),
    { entries: { 'style-text': styleTextEntry } },
  );

  assert.equal(status, 0);
  assert.deepEqual(
    findWorkspace(json, '.').dependencies[0].sites.map((site) => site.file),
    ['src/new.ts'],
  );
});

test('calls to APIs Node deprecated or made legacy are found through the file’s own import of the module', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const urlGuidance = ['Deprecated: Use the WHATWG URL API instead.'];
  await repoWith(join(dir.path, 'repo'), {
    'package.json': '{}',
    'src/named.ts':
      "import { parse, format } from 'node:url';\nconst a = parse(x);\nconst b = JSON.parse(y);\nformat(a);\n",
    'src/aliased.ts':
      "import { parse as parseUrl } from 'url';\nparseUrl(x);\n",
    'src/namespace.ts': "import * as url from 'node:url';\nurl.parse(x);\n",
    'src/required.cjs': "const url = require('url');\nurl.parse(x);\n",
    'src/legacy-assert.ts':
      "import assert from 'node:assert';\nassert.equal(1, 1);\n",
    'src/strict-assert.ts':
      "import assert from 'node:assert/strict';\nassert.equal(1, 1);\n",
    'src/buffer.ts': 'const b = new Buffer(10);\n',
  });

  const { status, json } = await scan(
    t.signal,
    dir.path,
    join(dir.path, 'repo'),
    {
      apis: {
        'url:url.parse': {
          kind: 'method',
          stability: 0,
          guidance: urlGuidance,
        },
        'assert:assert.equal': {
          kind: 'method',
          stability: 3,
          guidance: ['Legacy: Use `assert.strictEqual()` instead.'],
        },
        'buffer:new Buffer': {
          kind: 'ctor',
          stability: 0,
          guidance: ['Deprecated: Use `Buffer.from(array)` instead.'],
        },
        'url:url.format': { kind: 'method', stability: 2 },
      },
    },
  );

  assert.equal(status, 0);
  assert.deepEqual(
    findWorkspace(json, '.')
      .deprecated.map(({ file, line, api }) => `${file}:${line} ${api}`)
      .sort(),
    [
      'src/aliased.ts:2 url:url.parse',
      'src/buffer.ts:1 buffer:new Buffer',
      'src/legacy-assert.ts:2 assert:assert.equal',
      'src/named.ts:2 url:url.parse',
      'src/namespace.ts:2 url:url.parse',
      'src/required.cjs:2 url:url.parse',
    ],
  );
  assert.deepEqual(
    findWorkspace(json, '.').deprecated.find(
      (hit) => hit.file === 'src/named.ts',
    ).guidance,
    urlGuidance,
  );
});

test('a catalog idiom’s seed lists where to look, by file and line', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  await repoWith(join(dir.path, 'repo'), {
    'package.json': '{}',
    'src/deferred.ts':
      'export function deferred() {\n  let settle;\n  const promise = new Promise((resolve, reject) => {\n    settle = { resolve, reject };\n  });\n  return { promise, ...settle };\n}\n',
  });

  const { status, json } = await scan(
    t.signal,
    dir.path,
    join(dir.path, 'repo'),
    {
      entries: {
        'with-resolvers': `export default { apis: ['js:Promise.withResolvers'], reviewedAt: '${process.version}', idioms: {
        deferred: { seed: 'new Promise\\\\(\\\\(resolve, reject\\\\) =>', native: () => 0, idiom: () => 0 },
      } };\n`,
      },
    },
  );

  assert.equal(status, 0);
  assert.deepEqual(findWorkspace(json, '.').seeds, [
    {
      file: 'src/deferred.ts',
      line: 3,
      entry: 'with-resolvers',
      idiom: 'deferred',
    },
  ]);
});

test('an e18e replacement counts only when Node ships it', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  await repoWith(join(dir.path, 'repo'), {
    'package.json': JSON.stringify({
      dependencies: Object.fromEntries(
        [
          'array.prototype.at',
          'chalk',
          'clipboardy',
          'dotenv',
          'execa',
          'rimraf',
          'future-colors',
          'has-symbols',
          'safe-buffer',
          'jquery',
          'lodash-es',
          'inherits',
        ].map((name) => [name, '1.0.0']),
      ),
    }),
  });
  // Every nodeFeatureId in 3.4.0 loads on the LTS; this one names an export
  // Node does not have, as a replacement newer than the LTS would.
  const manifests = structuredClone(E18E);
  manifests.preferred.mappings['future-colors'] = {
    type: 'module',
    moduleName: 'future-colors',
    replacements: ['util.paintText'],
  };
  manifests.preferred.replacements['util.paintText'] = {
    id: 'util.paintText',
    type: 'native',
    nodeFeatureId: { moduleName: 'node:util', exportName: 'paintText' },
  };

  const { status, json } = await scan(
    t.signal,
    dir.path,
    join(dir.path, 'repo'),
    {
      apis: {
        'cli:--env-file': { kind: 'flag' },
        'process:process.loadEnvFile': { kind: 'method' },
        'util:util.inherits': {
          kind: 'method',
          stability: 3,
          guidance: [
            'Legacy: Use ES2015 class syntax and `extends` keyword instead.',
          ],
        },
      },
      manifests,
    },
  );

  assert.equal(status, 0);
  assert.deepEqual(
    findWorkspace(json, '.').dependencies.map(
      ({ package: name, e18e, removal }) => ({
        name,
        e18e,
        ...(removal && { removal }),
      }),
    ),
    [
      { name: 'array.prototype.at', e18e: ['Array.prototype.at'] },
      { name: 'chalk', e18e: ['util.styleText'] },
      { name: 'dotenv', e18e: ['--env-file', 'process.loadEnvFile'] },
      {
        name: 'has-symbols',
        e18e: [],
        removal:
          'Every modern environment has support for `Symbol`. You can just remove the check.',
      },
      { name: 'inherits', e18e: ['extends'] },
      { name: 'rimraf', e18e: ['fs.promises.rm', 'fs.promises.rmdir'] },
      {
        name: 'safe-buffer',
        e18e: [],
        removal:
          'All modern versions of Node have `Buffer.from` for safely creating buffers from arbitrary types.',
      },
    ],
  );
});

test('a workspace is browser when it says so, and node when it also carries node types', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  await repoWith(join(dir.path, 'repo'), {
    'package.json': '{}',
    'packages/field/package.json': '{ "browser": "./browser.js" }',
    'packages/dom/package.json': '{}',
    'packages/dom/tsconfig.app.json':
      '{ "compilerOptions": { "lib": ["DOM", "ESNext"] } }',
    'packages/mixed/package.json': '{}',
    'packages/mixed/tsconfig.app.json':
      '{ "compilerOptions": { "lib": ["DOM", "ESNext"] } }',
    'packages/mixed/tsconfig.node.json':
      '{ "compilerOptions": { "types": ["node"] } }',
  });

  const { status, json } = await scan(
    t.signal,
    dir.path,
    join(dir.path, 'repo'),
  );

  assert.equal(status, 0);
  assert.deepEqual(
    Object.fromEntries(
      json.workspaces.map(({ path, runtime }) => [path, runtime]),
    ),
    {
      '.': 'node',
      'packages/dom': 'browser',
      'packages/field': 'browser',
      'packages/mixed': 'node',
    },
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

test('a scan writes nothing into the repository, lists files in path order, and gives the same answer twice', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const repo = join(dir.path, 'repo');
  await repoWith(repo, {
    'package.json': '{ "dependencies": { "chalk": "5.6.0" } }',
    'src/a.ts': "import chalk from 'chalk';\nchalk.red('committed');\n",
    'src/b.ts': "import chalk from 'chalk';\nchalk.green('untracked');\n",
  });
  // git lists untracked files before committed ones, so a committed a.ts and
  // an untracked b.ts come out of git as b, a.
  const git = (...args) =>
    promisify(execFile)(
      'git',
      ['-C', repo, '-c', 'user.email=t@t', '-c', 'user.name=t', ...args],
      { env: gitEnv(dir.path) },
    );
  await git('add', '--', 'package.json', 'src/a.ts');
  await git(
    'commit',
    '-q',
    '--only',
    '-m',
    'init',
    '--',
    'package.json',
    'src/a.ts',
  );
  const before = await contents(repo);

  const first = await scan(t.signal, dir.path, repo, {
    entries: { 'style-text': styleTextEntry },
  });
  const second = await scan(t.signal, dir.path, repo, {
    entries: { 'style-text': styleTextEntry },
  });

  assert.equal(first.status, 0);
  assert.deepEqual(
    findWorkspace(first.json, '.').dependencies[0].sites.map(
      (site) => site.file,
    ),
    ['src/a.ts', 'src/b.ts'],
  );
  assert.deepEqual(second.json.workspaces, first.json.workspaces);
  assert.deepEqual(await contents(repo), before);
});

const NODE_FLAGS = {
  'cli:--require': { kind: 'flag', value: true, aliases: ['-r'] },
  'cli:--import': { kind: 'flag', value: true },
  'cli:--experimental-loader': {
    kind: 'flag',
    value: true,
    aliases: ['--loader'],
  },
  'cli:NODE_OPTIONS': { kind: 'env' },
};

// Breaks when a start is lost because no workspace holds its file, when it goes to the outer of two
// workspaces, or when a program that no dependency brings is listed.
test('each start is in the deepest workspace that holds its file, and a program is there only when a dependency brings it', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const repo = join(dir.path, 'repo');
  await repoWith(repo, {
    '.gitignore': 'node_modules\n',
    'run.sh': 'node top.js\nrimraf dist\n',
    'apps/x/package.json': JSON.stringify({
      scripts: { a: 'node a.js && rimraf dist && make', b: '"$TOOL" x' },
      devDependencies: { rimraf: '6.0.0' },
    }),
    'apps/x/node_modules/rimraf/package.json':
      '{ "name": "rimraf", "bin": "./bin.js" }',
    'apps/x/lib/package.json': '{ "scripts": { "c": "node c.js" } }',
  });

  const { status, stderr, json } = await scan(t.signal, dir.path, repo);

  assert.equal(status, 0, stderr);
  const summary = ({ starts }) =>
    starts.map((row) => [
      row.kind,
      row.command,
      row.package ?? row.entry ?? row.reason,
    ]);
  assert.deepEqual(summary(json), [['node', 'node top.js', 'top.js']]);
  assert.deepEqual(summary(findWorkspace(json, 'apps/x')), [
    ['node', 'node a.js', 'a.js'],
    ['program', 'rimraf dist', 'rimraf'],
    [
      'unread',
      '"$TOOL" x',
      'the program is a word whose value the text does not give',
    ],
  ]);
  assert.deepEqual(summary(findWorkspace(json, 'apps/x/lib')), [
    ['node', 'node c.js', 'c.js'],
  ]);
});

// Breaks when a bin is taken from the name of the package, from another workspace's version, or
// from a package that is not installed.
test('the bins of a dependency come from the package that its workspace resolves, and one that is not installed is named once', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const repo = join(dir.path, 'repo');
  const uses = (dependencies) =>
    JSON.stringify({
      scripts: {
        a: 'old x',
        b: 'new x',
        c: './node_modules/.bin/tool x',
        d: 'gone x',
        e: 'plain x',
      },
      dependencies,
    });
  await repoWith(repo, {
    '.gitignore': 'node_modules\n',
    'package.json': JSON.stringify({
      devDependencies: { '@scope/tool': '1.0.0', gone: '1.0.0' },
    }),
    'a/package.json': uses({ multi: '1.0.0', gone: '1.0.0', plain: '1.0.0' }),
    'b/package.json': uses({ multi: '2.0.0' }),
    'node_modules/@scope/tool/package.json':
      '{ "name": "@scope/tool", "bin": "./t.js", "exports": {} }',
    'node_modules/plain/package.json': '{ "name": "plain" }',
    'node_modules/multi/package.json':
      '{ "name": "multi", "bin": { "old": "./o.js" } }',
    'b/node_modules/multi/package.json':
      '{ "name": "multi", "bin": { "new": "./n.js" } }',
  });

  const { status, stderr, json } = await scan(t.signal, dir.path, repo);

  assert.equal(status, 0, stderr);
  const programs = (path) =>
    findWorkspace(json, path).starts.map((row) => [row.program, row.package]);
  assert.deepEqual(programs('a'), [
    ['old', 'multi'],
    ['./node_modules/.bin/tool', '@scope/tool'],
  ]);
  assert.deepEqual(programs('b'), [
    ['new', 'multi'],
    ['./node_modules/.bin/tool', '@scope/tool'],
  ]);
  assert.deepEqual(json.notInstalled, ['gone']);
});

// Breaks when an installed manifest that has no meaning is read as one that brings no program.
void test.each(
  [
    { shape: 'a number', manifest: { name: 'odd', bin: 1 } },
    { shape: 'a list', manifest: { name: 'odd', bin: ['./a.js'] } },
    {
      shape: 'a map to something else than paths',
      manifest: { name: 'odd', bin: { odd: null } },
    },
    { shape: 'a path with no name', manifest: { bin: './a.js' } },
  ],
  ({ shape, manifest }) =>
    test(`a \`bin\` that is ${shape} stops the run and names the file`, async (t) => {
      await using dir = await new TemporaryFiles().directory('inventory-');
      const repo = join(dir.path, 'repo');
      await repoWith(repo, {
        '.gitignore': 'node_modules\n',
        'package.json': '{ "dependencies": { "odd": "1.0.0" } }',
        'node_modules/odd/package.json': JSON.stringify(manifest),
      });

      const { status, stderr, json } = await scan(t.signal, dir.path, repo);

      assert.deepEqual(
        { status, stderr, json },
        {
          status: 2,
          stderr: `inventory: ${join(repo, 'node_modules/odd/package.json')}: \`bin\` is not a path, with a \`name\` beside it, or a map of names to paths\n`,
          json: null,
        },
      );
    }),
);

// Breaks when a dependency that only a command uses looks unused, when a path, a URL or a built-in
// is taken for a package, or when a start changes which dependencies are listed.
test('a covered dependency has the starts that run its program or load its module as sites, in the workspace that declares it', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const repo = join(dir.path, 'repo');
  await repoWith(repo, {
    '.gitignore': 'node_modules\n',
    'package.json': `{
  "scripts": {
    "clean": "rimraf dist",
    "start": "node -r dotenv/config --import=./dotenv.mjs --import node:dotenv a.js",
    "other": "uncovered"
  },
  "devDependencies": { "dotenv": "1.0.0", "rimraf": "1.0.0", "uncovered": "1.0.0" }
}
`,
    'a.js': "import 'dotenv/config';\n",
    'lib/package.json': `{
  "scripts": {
    "clean": "rimraf out",
    "start": "NODE_OPTIONS='--loader dotenv' node b.js"
  }
}
`,
    'node_modules/rimraf/package.json':
      '{ "name": "rimraf", "bin": "./bin.js" }',
    'node_modules/dotenv/package.json': '{ "name": "dotenv" }',
    'node_modules/uncovered/package.json':
      '{ "name": "uncovered", "bin": "./bin.js" }',
  });

  const { status, stderr, json } = await scan(t.signal, dir.path, repo, {
    apis: NODE_FLAGS,
  });

  assert.equal(status, 0, stderr);
  assert.deepEqual(
    findWorkspace(json, '.').dependencies.map(({ package: name, sites }) => ({
      name,
      sites,
    })),
    [
      {
        name: 'dotenv',
        sites: [
          {
            file: 'a.js',
            line: 1,
            specifier: 'dotenv/config',
            typeOnly: false,
            imports: [],
            members: [],
          },
          {
            file: 'lib/package.json',
            line: 4,
            start: true,
            specifier: 'dotenv',
            flag: '--loader',
          },
          {
            file: 'package.json',
            line: 4,
            start: true,
            specifier: 'dotenv/config',
            flag: '-r',
          },
        ],
      },
      {
        name: 'rimraf',
        sites: [
          {
            file: 'lib/package.json',
            line: 3,
            start: true,
            command: 'rimraf out',
            program: 'rimraf',
          },
          {
            file: 'package.json',
            line: 3,
            start: true,
            command: 'rimraf dist',
            program: 'rimraf',
          },
        ],
      },
    ],
  );
  assert.deepEqual(findWorkspace(json, 'lib').dependencies, []);
});

// An entry of the catalog with the source of its groups.
const writeEntry = (groups) =>
  `export default { apis: ['cli:--import'], reviewedAt: '${process.version}', ${groups} };\n`;

// Breaks when a package that only a command starts is not covered, when its program counts as
// mapped through a gap row, or when the names of its module and its programs are judged as one.
test('a dependency that a commands row names is covered with no import, and its starts are split by the rows of their program', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const repo = join(dir.path, 'repo');
  await repoWith(repo, {
    '.gitignore': 'node_modules\n',
    'package.json': `{
  "scripts": {
    "a": "wave x.js",
    "b": "./node_modules/.bin/wave-all",
    "c": "loader-cli x"
  },
  "devDependencies": { "waver": "1.0.0", "loader": "1.0.0" }
}
`,
    'a.js': "import { load } from 'loader';\nload();\n",
    'node_modules/waver/package.json':
      '{ "name": "waver", "bin": { "wave": "./w.js", "wave-all": "./a.js" } }',
    'node_modules/loader/package.json':
      '{ "name": "loader", "bin": { "loader-cli": "./l.js" } }',
  });
  const sides = 'native: () => 1, package: () => 1';

  const { status, stderr, json } = await scan(t.signal, dir.path, repo, {
    entries: {
      load: writeEntry(`replaces: { 'loader@1.0.0': { load: { ${sides} } } }`),
      start: writeEntry(`commands: {
        'waver@1.0.0': {
          wave: { ${sides} },
          'wave: twice': { gap: 'waves once', ${sides} },
          'wave: signal': { improves: 'ends the script', ${sides} },
          'wave-all: any': { gap: 'waves at one', ${sides} },
        },
        'loader@1.0.0': { 'loader-cli': { ${sides} } },
      }`),
    },
  });

  assert.equal(status, 0, stderr);
  assert.deepEqual(findWorkspace(json, '.').dependencies, [
    {
      package: 'loader',
      entries: ['load', 'start'],
      e18e: [],
      sites: [
        {
          file: 'a.js',
          line: 1,
          specifier: 'loader',
          typeOnly: false,
          imports: ['load'],
          members: [],
          mapped: ['load'],
          unmapped: [],
          gaps: {},
          improvements: {},
        },
        {
          file: 'package.json',
          line: 5,
          start: true,
          command: 'loader-cli x',
          program: 'loader-cli',
          mapped: ['loader-cli'],
          unmapped: [],
          gaps: {},
          improvements: {},
        },
      ],
    },
    {
      package: 'waver',
      entries: ['start'],
      e18e: [],
      sites: [
        {
          file: 'package.json',
          line: 3,
          start: true,
          command: 'wave x.js',
          program: 'wave',
          mapped: ['wave'],
          unmapped: [],
          gaps: { wave: ['waves once'] },
          improvements: { wave: ['ends the script'] },
        },
        {
          file: 'package.json',
          line: 4,
          start: true,
          command: './node_modules/.bin/wave-all',
          program: './node_modules/.bin/wave-all',
          mapped: [],
          unmapped: ['wave-all'],
          gaps: { 'wave-all': ['waves at one'] },
          improvements: {},
        },
      ],
    },
  ]);
});

// Breaks when a program that a runner names by its package is dropped, or is judged by another bin
// than the one that npm runs: its only one, else the one with the name of the package.
test('a start that npx or another runner names by its package is a site of that dependency, judged by the bin that npm runs', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const repo = join(dir.path, 'repo');
  await repoWith(repo, {
    '.gitignore': 'node_modules\n',
    'package.json': `{
  "scripts": {
    "a": "npx @scope/one check",
    "b": "npm exec -- @scope/one@1 check",
    "c": "pnpm dlx multi@^2 x",
    "d": "pnpx multi@latest",
    "e": "bunx unclear@1",
    "f": "npx only",
    "g": "npx gone@1",
    "h": "multi@1"
  },
  "devDependencies": { "@scope/one": "1.0.0", "multi": "1.0.0", "unclear": "1.0.0" }
}
`,
    'node_modules/@scope/one/package.json':
      '{ "name": "@scope/one", "bin": { "only": "./o.js", "alias": "./o.js" } }',
    'node_modules/multi/package.json':
      '{ "name": "multi", "bin": { "second": "./s.js", "multi": "./m.js" } }',
    'node_modules/unclear/package.json':
      '{ "name": "unclear", "bin": { "p": "./p.js", "q": "./q.js" } }',
  });
  const sides = 'native: () => 1, package: () => 1';

  const { status, stderr, json } = await scan(t.signal, dir.path, repo, {
    entries: {
      start: writeEntry(`commands: {
        '@scope/one@1.0.0': { only: { ${sides} } },
        'multi@1.0.0': { multi: { ${sides} } },
        'unclear@1.0.0': { p: { ${sides} } },
      }`),
    },
  });

  assert.equal(status, 0, stderr);
  const { starts, dependencies } = findWorkspace(json, '.');
  assert.deepEqual(
    starts.map((row) => [row.name, row.program, row.package]),
    [
      ['a', '@scope/one', '@scope/one'],
      ['b', '@scope/one@1', '@scope/one'],
      ['c', 'multi@^2', 'multi'],
      ['d', 'multi@latest', 'multi'],
      ['e', 'unclear@1', 'unclear'],
      ['f', 'only', '@scope/one'],
    ],
  );
  assert.deepEqual(
    dependencies.flatMap(({ package: name, sites }) =>
      sites.map(({ line, mapped, unmapped }) => ({
        name,
        line,
        mapped,
        unmapped,
      })),
    ),
    [
      { name: '@scope/one', line: 3, mapped: ['only'], unmapped: [] },
      { name: '@scope/one', line: 4, mapped: ['only'], unmapped: [] },
      { name: '@scope/one', line: 8, mapped: ['only'], unmapped: [] },
      { name: 'multi', line: 5, mapped: ['multi'], unmapped: [] },
      { name: 'multi', line: 6, mapped: ['multi'], unmapped: [] },
      { name: 'unclear', line: 7, mapped: [], unmapped: ['unclear@1'] },
    ],
  );
});

const START_FLAGS = {
  ...NODE_FLAGS,
  'cli:--mode': { kind: 'flag', value: true },
  'cli:--guard': { kind: 'flag', aliases: ['--experimental-guard'] },
  'cli:--no-addons': { kind: 'flag' },
  'cli:NODE_CACHE': { kind: 'env' },
};

// The one `node` start of a repository whose script is `command`, and the document it is in.
async function readStart(signal, command, entries) {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const repo = join(dir.path, 'repo');
  await repoWith(repo, {
    'package.json': JSON.stringify({ scripts: { a: command } }),
  });
  const { status, stderr, json } = await scan(signal, dir.path, repo, {
    apis: START_FLAGS,
    entries,
  });
  assert.equal(status, 0, stderr);
  const [start] = findWorkspace(json, '.').starts;
  return { start, json };
}

const SPELLINGS = writeEntry(`spellings: {
  '--old-guard': { now: '--guard', improves: 'refused', native: () => 1, old: () => 2 },
  '--old-guard: reads': { now: '--guard', gap: 'reads too', native: () => 1, old: () => 2 },
  '--mode=throw': { now: null, native: () => 1, old: () => 1 },
  NODE_OLD: { now: 'NODE_CACHE', native: () => 1, old: () => 1 },
}`);

// Breaks when an older spelling is missed for the way it is typed, is reported for a current flag or
// another value, or loses what the catalog proved for it.
void test.each(
  [
    { command: 'node --old-guard x.js', spellings: ['--old-guard'] },
    { command: 'node --old_guard=1 x.js', spellings: ['--old-guard'] },
    {
      command: "NODE_OPTIONS='--old-guard' node --old-guard x.js",
      spellings: ['--old-guard'],
    },
    { command: 'node --mode=throw x.js', spellings: ['--mode=throw'] },
    { command: 'node --mode throw x.js', spellings: ['--mode=throw'] },
    { command: 'node --mode=strict x.js', spellings: [] },
    { command: 'NODE_OLD=1 node x.js', spellings: ['NODE_OLD'] },
    { command: 'node --no-old-guard x.js --old-guard', spellings: [] },
  ],
  ({ command, spellings }) =>
    test(`\`${command}\` has the old spellings [${spellings}]`, async (t) => {
      const known = [
        {
          entry: 'old',
          spelling: '--old-guard',
          now: '--guard',
          gaps: ['reads too'],
          improvements: ['refused'],
        },
        {
          entry: 'old',
          spelling: '--mode=throw',
          now: null,
          gaps: [],
          improvements: [],
        },
        {
          entry: 'old',
          spelling: 'NODE_OLD',
          now: 'NODE_CACHE',
          gaps: [],
          improvements: [],
        },
      ];

      const { start } = await readStart(t.signal, command, { old: SPELLINGS });

      assert.deepEqual(
        start.spellings,
        known.filter(({ spelling }) => spellings.includes(spelling)),
      );
    }),
);

const FEATURES = writeEntry(`features: {
  '--guard': { effect: 'refuses reads', on: () => 1, off: () => 2 },
  '--guard: writes': { effect: 'refuses writes', on: () => 1, off: () => 2 },
  '--no-addons: load': { effect: 'refuses addons', on: () => 1, off: () => 2 },
  NODE_CACHE: { effect: 'keeps code', on: () => 1, off: () => 2 },
}`);

// Breaks when a start that has a feature is listed among those that do not use it, or the reverse.
void test.each(
  [
    { command: 'node x.js', uses: [] },
    { command: 'node --guard x.js', uses: ['--guard'] },
    { command: 'node --experimental-guard x.js', uses: ['--guard'] },
    { command: "NODE_OPTIONS='--guard' node x.js", uses: ['--guard'] },
    { command: 'node --no-guard x.js', uses: [] },
    { command: 'node --guard --no-guard x.js', uses: [] },
    { command: 'node --no-guard --guard x.js', uses: ['--guard'] },
    { command: 'node --no-addons x.js', uses: ['--no-addons'] },
    { command: 'node --addons x.js', uses: [] },
    { command: 'NODE_CACHE=.c node x.js', uses: ['NODE_CACHE'] },
    { command: 'node x.js --guard', uses: [] },
  ],
  ({ command, uses }) =>
    test(`\`${command}\` uses the features [${uses}]`, async (t) => {
      const { start } = await readStart(t.signal, command, { opt: FEATURES });

      assert.deepEqual(start.uses, uses);
    }),
);

// Breaks when a feature that no start uses is left out, so nobody can say that it is unused.
test('every feature of the catalog is listed once, with its effect and that of each case', async (t) => {
  const { json } = await readStart(t.signal, 'node x.js', { opt: FEATURES });

  assert.deepEqual(json.features, [
    {
      entry: 'opt',
      name: '--guard',
      effect: 'refuses reads',
      cases: [{ case: 'writes', effect: 'refuses writes' }],
    },
    {
      entry: 'opt',
      name: '--no-addons',
      cases: [{ case: 'load', effect: 'refuses addons' }],
    },
    { entry: 'opt', name: 'NODE_CACHE', effect: 'keeps code', cases: [] },
  ]);
});

// Breaks when the scheme is dropped, so an import of Node's own module keeps a package in use.
test('an import with the `node:` scheme is never a site of the package of that name', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const repo = join(dir.path, 'repo');
  await repoWith(repo, {
    'package.json': '{ "dependencies": { "sqlite": "5.1.1" } }',
    'a.ts':
      "import { DatabaseSync } from 'node:sqlite';\nimport { open } from 'sqlite';\n",
  });

  const { status, stderr, json } = await scan(t.signal, dir.path, repo, {
    entries: {
      sqlite: writeEntry(
        "replaces: { 'sqlite@5.1.1': { open: { native: () => 1, package: () => 1 } } }",
      ),
    },
  });

  assert.equal(status, 0, stderr);
  assert.deepEqual(
    findWorkspace(json, '.').dependencies.map(({ sites }) =>
      sites.map(({ line, specifier }) => ({ line, specifier })),
    ),
    [[{ line: 2, specifier: 'sqlite' }]],
  );
});

// Breaks when an import that does reach the package counts as one that loads the built-in, or when
// a package that Node ships only as `node:<name>` counts as shadowed.
test('a declared dependency named like a built-in module is shadowed, with the imports that load the built-in apart from those that reach the package', async (t) => {
  await using dir = await new TemporaryFiles().directory('inventory-');
  const repo = join(dir.path, 'repo');
  await repoWith(repo, {
    'package.json':
      '{ "dependencies": { "buffer": "6.0.3", "util": "0.12.5", "sqlite": "5.1.1", "chalk": "5.6.0" } }',
    'a.ts': `import { Buffer } from 'buffer';
import type { X } from 'buffer';
import { Buffer as Own } from 'buffer/';
import { Buffer as Core } from 'node:buffer';
import { open } from 'sqlite';
`,
    'b.cjs': "const types = require('util/types');\nrequire('util/util.js');\n",
  });

  const { status, stderr, json } = await scan(t.signal, dir.path, repo);

  assert.equal(status, 0, stderr);
  assert.deepEqual(findWorkspace(json, '.').shadowed, [
    {
      package: 'buffer',
      sites: [
        { file: 'a.ts', line: 1, specifier: 'buffer', typeOnly: false },
        { file: 'a.ts', line: 2, specifier: 'buffer', typeOnly: true },
      ],
      pathSites: [
        { file: 'a.ts', line: 3, specifier: 'buffer/', typeOnly: false },
      ],
    },
    {
      package: 'util',
      sites: [
        { file: 'b.cjs', line: 1, specifier: 'util/types', typeOnly: false },
      ],
      pathSites: [
        { file: 'b.cjs', line: 2, specifier: 'util/util.js', typeOnly: false },
      ],
    },
  ]);
});

// Breaks when a manifest of the repository that has no meaning is read as one with no dependency.
void test.each(
  [
    { text: '[]', says: 'is not an object' },
    {
      text: '{ "dependencies": "chalk" }',
      says: '`dependencies` is not an object',
    },
  ],
  ({ text, says }) =>
    test(`a package.json with the text ${text} stops the run and names the file`, async (t) => {
      await using dir = await new TemporaryFiles().directory('inventory-');
      const repo = join(dir.path, 'repo');
      await repoWith(repo, { 'package.json': text });

      const { status, stderr } = await scan(t.signal, dir.path, repo);

      assert.equal(status, 2);
      assert.ok(
        stderr.startsWith(`inventory: ${join(repo, 'package.json')}`),
        stderr,
      );
      assert.ok(stderr.endsWith(`${says}\n`), stderr);
    }),
);
