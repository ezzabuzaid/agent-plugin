import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';

import { gitEnv, repoWith, scan } from './testing/inventory.mjs';

const flagEntry = (fields) => ({ kind: 'flag', ...fields });
const APIS = {
  'cli:--require': flagEntry({ value: true, aliases: ['-r'] }),
  'cli:--import': flagEntry({ value: true }),
  'cli:--experimental-loader': flagEntry({
    value: true,
    aliases: ['--loader'],
  }),
  'cli:--eval': flagEntry({ value: true, aliases: ['-e'] }),
  'cli:--print': flagEntry({ value: true, aliases: ['-p'] }),
  'cli:--run': flagEntry({ value: true }),
  'cli:--test': flagEntry({}),
  'cli:--watch': flagEntry({}),
  'cli:--version': flagEntry({}),
  'cli:--no-warnings': flagEntry({}),
  'cli:--no-strip-types': flagEntry({
    aliases: ['--experimental-strip-types'],
  }),
  'cli:--inspect': flagEntry({ value: 'optional' }),
  'cli:--stack-trace-limit': flagEntry({ value: 'unknown' }),
  'cli:--interactive': flagEntry({ aliases: ['-i'] }),
  'cli:--build-sea': flagEntry({ value: true }),
  'cli:--prof-process': flagEntry({}),
  'cli:NODE_OPTIONS': { kind: 'env' },
  'cli:NODE_NO_WARNINGS': { kind: 'env' },
};

/**
 * The starts that the inventory lists for a repository that holds `files` (path → text) and
 * `links` (path → target), and tracks the paths of `missing` too, which are not on the disk, and
 * those of `submodules`, each a folder.
 *
 * @param {AbortSignal} signal
 * @param {Record<string, string>} files
 * @param {{ links?: Record<string, string>, missing?: string[], submodules?: string[] }} [also]
 */
async function readRows(
  signal,
  files,
  { links = {}, missing = [], submodules = [] } = {},
) {
  await using dir = await new TemporaryFiles().directory('starts-');
  const repo = join(dir.path, 'repo');
  const gone = Object.fromEntries(missing.map((path) => [path, '']));
  await repoWith(repo, { ...files, ...gone });
  for (const [path, target] of Object.entries(links))
    await symlink(target, join(repo, path));
  for (const path of missing) {
    await promisify(execFile)('git', ['-C', repo, 'add', '--', path], {
      env: gitEnv(dir.path),
    });
    await rm(join(repo, path));
  }
  for (const path of submodules) {
    await mkdir(join(repo, path), { recursive: true });
    await promisify(execFile)(
      'git',
      [
        '-C',
        repo,
        'update-index',
        '--add',
        '--cacheinfo',
        `160000,${'1'.repeat(40)},${path}`,
      ],
      { env: gitEnv(dir.path) },
    );
  }
  const { status, stderr, json } = await scan(signal, dir.path, repo, {
    apis: APIS,
  });
  assert.equal(status, 0, stderr);
  return [json, ...json.workspaces]
    .flatMap(({ starts }) => starts)
    .sort((a, b) => Number(a.file > b.file) - Number(a.file < b.file));
}

// The files of a repository whose root declares and has installed `tools`, which brings `bins`:
// the inventory lists a program only when a dependency brings it.
const withTools = (bins, files) => ({
  ...files,
  '.gitignore': 'node_modules\n',
  'package.json': '{ "devDependencies": { "tools": "1.0.0" } }',
  'node_modules/tools/package.json': JSON.stringify({
    name: 'tools',
    bin: Object.fromEntries(bins.map((bin) => [bin, `./${bin}.js`])),
  }),
});

const start = {
  cwd: null,
  wrappers: [],
  env: [],
  envFiles: [],
  arguments: [],
  unknown: [],
};
const node = (fields) => ({
  kind: 'node',
  ...start,
  flags: [],
  spellings: [],
  uses: [],
  ...fields,
});
const program = (fields) => ({
  kind: 'program',
  package: 'tools',
  ...start,
  ...fields,
});
const unread = (fields) => ({ kind: 'unread', ...fields });

// The rows of the scripts of a package.json at the root, one script a line from line 3 on.
const scripts = (all) => ({
  'package.json': JSON.stringify({ scripts: all }, null, 2),
});
const script = (name, line, command) => ({
  file: 'package.json',
  form: 'package-script',
  name,
  line,
  command,
  cwd: '.',
});
const flag = (spelling, id, value, from = 'command') => ({
  flag: spelling,
  id,
  ...(value !== undefined && { value }),
  from,
});
const negated = (spelling, id) => ({ ...flag(spelling, id), negated: true });

test('a shebang gives the file itself as the entry, or as the argument of another program', async (t) => {
  const rows = await readRows(
    t.signal,
    withTools(['tsx'], {
      'bin/a.js': '#!/usr/bin/env node\nconsole.log(1);\n',
      'bin/b.ts': '#!/usr/bin/env tsx\n',
      'src/lib.rs': '#![allow(dead_code)]\n',
      'src/plain.js': 'node();\n',
    }),
  );

  const env = { name: 'env', words: [] };
  assert.deepEqual(rows, [
    node({
      file: 'bin/a.js',
      form: 'shebang',
      line: 1,
      command: '#!/usr/bin/env node',
      wrappers: [env],
      entry: 'bin/a.js',
    }),
    program({
      file: 'bin/b.ts',
      form: 'shebang',
      line: 1,
      command: '#!/usr/bin/env tsx',
      wrappers: [env],
      program: 'tsx',
      arguments: ['bin/b.ts'],
    }),
  ]);
});

test('a flag with a value takes it from `=` or from the next word, so the entry is not its value', async (t) => {
  const rows = await readRows(
    t.signal,
    scripts({
      equals: 'node --import=./a.mjs --watch x.js --port 1',
      next: 'node -r ./a.cjs x.js',
      none: 'node --import --watch x.js',
    }),
  );

  assert.deepEqual(rows, [
    node({
      ...script('equals', 3, 'node --import=./a.mjs --watch x.js --port 1'),
      flags: [
        flag('--import', 'cli:--import', './a.mjs'),
        flag('--watch', 'cli:--watch'),
      ],
      entry: 'x.js',
      arguments: ['--port', '1'],
    }),
    node({
      ...script('next', 4, 'node -r ./a.cjs x.js'),
      flags: [flag('-r', 'cli:--require', './a.cjs')],
      entry: 'x.js',
    }),
    node({
      ...script('none', 5, 'node --import --watch x.js'),
      flags: [
        flag('--import', 'cli:--import', null),
        flag('--watch', 'cli:--watch'),
      ],
      entry: 'x.js',
    }),
  ]);
});

test('`--` ends the options, so a word after it is the entry even with a dash', async (t) => {
  const rows = await readRows(
    t.signal,
    scripts({ a: 'node --watch -- -x.js --test' }),
  );

  assert.deepEqual(rows, [
    node({
      ...script('a', 3, 'node --watch -- -x.js --test'),
      flags: [flag('--watch', 'cli:--watch')],
      entry: '-x.js',
      arguments: ['--test'],
    }),
  ]);
});

test('a flag that Node does not have keeps its spelling, with a null id', async (t) => {
  const rows = await readRows(
    t.signal,
    scripts({ a: 'node --experimental-gone --odd=1 x.js' }),
  );

  assert.deepEqual(rows, [
    node({
      ...script('a', 3, 'node --experimental-gone --odd=1 x.js'),
      flags: [flag('--experimental-gone', null), flag('--odd', null, '1')],
      entry: 'x.js',
    }),
  ]);
});

// Breaks when the code, the test file or the script name of such a start is given as its entry.
void test.each(
  [
    {
      command: "node -e 'f()' a",
      flags: [flag('-e', 'cli:--eval', 'f()')],
      mode: 'eval',
      arguments: ['a'],
    },
    {
      command: 'node -p 1+1',
      flags: [flag('-p', 'cli:--print', '1+1')],
      mode: 'print',
    },
    {
      command: 'node -pe 1+1 a',
      flags: [flag('-pe', 'cli:--print'), flag('-pe', 'cli:--eval', '1+1')],
      mode: 'print',
      arguments: ['a'],
    },
    {
      command: 'node --test a.test.js',
      flags: [flag('--test', 'cli:--test')],
      mode: 'test',
      arguments: ['a.test.js'],
    },
    {
      command: 'node --run build',
      flags: [flag('--run', 'cli:--run', 'build')],
      mode: 'run',
    },
    {
      command: 'node --version',
      flags: [flag('--version', 'cli:--version')],
      mode: 'info',
    },
    { command: 'node - a', mode: 'stdin', arguments: ['a'] },
    { command: 'node < x.js', mode: 'stdin' },
    { command: 'node', mode: 'repl' },
    {
      command: 'node -i',
      flags: [flag('-i', 'cli:--interactive')],
      mode: 'repl',
    },
    {
      command: 'node --interactive < x.js',
      flags: [flag('--interactive', 'cli:--interactive')],
      mode: 'repl',
    },
    {
      command: 'node --build-sea sea.json',
      flags: [flag('--build-sea', 'cli:--build-sea', 'sea.json')],
      mode: 'sea',
    },
    {
      command: 'node --prof-process --watch isolate.log',
      flags: [flag('--prof-process', 'cli:--prof-process')],
      mode: 'info',
      arguments: ['--watch', 'isolate.log'],
    },
    {
      command: 'node inspect localhost:9229',
      mode: 'inspect',
      arguments: ['localhost:9229'],
    },
    {
      command: 'node inspect -p 42',
      mode: 'inspect',
      arguments: ['-p', '42'],
    },
    {
      command: 'node inspect --probe x.js:1 --expr a x.js',
      mode: 'inspect',
      arguments: ['--probe', 'x.js:1', '--expr', 'a', 'x.js'],
    },
    { command: 'node inspect', mode: 'inspect' },
    {
      command: 'node --run inspect inspect x.js',
      flags: [flag('--run', 'cli:--run', 'inspect')],
      mode: 'run',
      arguments: ['inspect', 'x.js'],
    },
  ],
  ({ command, ...fields }) =>
    test(`\`${command}\` has no entry file, and the mode ${fields.mode}`, async (t) => {
      const rows = await readRows(t.signal, scripts({ a: command }));

      assert.deepEqual(rows, [node({ ...script('a', 3, command), ...fields })]);
    }),
);

// Breaks when a spelling that Node takes looks like a flag that Node does not have, when a negated
// flag reads as the flag itself, or when the entry is taken for the value of a flag.
void test.each(
  [
    {
      command: 'node --stack_trace_limit=5 x.js',
      flags: [flag('--stack_trace_limit', 'cli:--stack-trace-limit', '5')],
    },
    {
      command: 'node --loader ./l.mjs x.js',
      flags: [flag('--loader', 'cli:--experimental-loader', './l.mjs')],
    },
    {
      command: 'node --no-watch x.js',
      flags: [negated('--no-watch', 'cli:--watch')],
    },
    {
      command: 'node --no_test x.js',
      flags: [negated('--no_test', 'cli:--test')],
    },
    {
      command: 'node --no-warnings x.js',
      flags: [flag('--no-warnings', 'cli:--no-warnings')],
    },
    {
      command: 'node --warnings x.js',
      flags: [negated('--warnings', 'cli:--no-warnings')],
    },
    {
      command: 'node --experimental-strip-types x.js',
      flags: [negated('--experimental-strip-types', 'cli:--no-strip-types')],
    },
    {
      command: 'node --no-experimental-strip-types x.js',
      flags: [flag('--no-experimental-strip-types', 'cli:--no-strip-types')],
    },
    {
      command: 'node --no-require x.js',
      flags: [flag('--no-require', null)],
    },
    {
      command: 'node --no-no-warnings x.js',
      flags: [flag('--no-no-warnings', null)],
    },
    {
      command: 'node -ep x.js',
      flags: [flag('-ep', null)],
    },
    {
      command: 'node --inspect x.js',
      flags: [flag('--inspect', 'cli:--inspect')],
    },
    {
      command: 'node --inspect=0 x.js',
      flags: [flag('--inspect', 'cli:--inspect', '0')],
    },
    {
      command: 'node -i x.js',
      flags: [flag('-i', 'cli:--interactive')],
    },
    {
      command: 'node --stack-trace-limit --watch x.js',
      flags: [
        flag('--stack-trace-limit', 'cli:--stack-trace-limit'),
        flag('--watch', 'cli:--watch'),
      ],
    },
  ],
  ({ command, flags }) =>
    test(`\`${command}\` is read by the rules of Node for its flags`, async (t) => {
      const rows = await readRows(t.signal, scripts({ a: command }));

      assert.deepEqual(rows, [
        node({ ...script('a', 3, command), flags, entry: 'x.js' }),
      ]);
    }),
);

// Breaks when the word `inspect` is given as the file that Node runs.
void test.each(
  [
    { command: 'node inspect x.js a', arguments: ['a'] },
    { command: 'node inspect --port=9230 x.js' },
    {
      command: 'node --watch inspect --import=./a.mjs x.js',
      flags: [
        flag('--watch', 'cli:--watch'),
        flag('--import', 'cli:--import', './a.mjs'),
      ],
    },
    {
      command: 'node --test inspect x.js',
      flags: [flag('--test', 'cli:--test')],
    },
  ],
  ({ command, ...fields }) =>
    test(`\`${command}\` debugs the entry x.js, in the mode inspect`, async (t) => {
      const rows = await readRows(t.signal, scripts({ a: command }));

      assert.deepEqual(rows, [
        node({
          ...script('a', 3, command),
          mode: 'inspect',
          entry: 'x.js',
          ...fields,
        }),
      ]);
    }),
);

test('a file with the path `./inspect` is an entry like any other', async (t) => {
  const command = 'node ./inspect x.js';
  const rows = await readRows(t.signal, scripts({ a: command }));

  assert.deepEqual(rows, [
    node({
      ...script('a', 3, command),
      entry: './inspect',
      arguments: ['x.js'],
    }),
  ]);
});

test('a word after a flag that may take a value is unknown, since it may be the entry or the value', async (t) => {
  const command = 'node --stack-trace-limit 5 x.js';
  const rows = await readRows(t.signal, scripts({ a: command }));

  assert.deepEqual(rows, [
    node({
      ...script('a', 3, command),
      flags: [flag('--stack-trace-limit', 'cli:--stack-trace-limit')],
      entry: '5',
      arguments: ['x.js'],
      unknown: ['5'],
    }),
  ]);
});

test('a pipe into node makes it read its program from stdin, not start a REPL', async (t) => {
  const rows = await readRows(t.signal, scripts({ a: 'cat x.js | node' }));

  assert.deepEqual(rows, [node({ ...script('a', 3, 'node'), mode: 'stdin' })]);
});

test("NODE_OPTIONS is split by Node's rules, with its quotes, into flags of their own", async (t) => {
  const command = `NODE_OPTIONS='--import "./a b.mjs" --watch' node x.js`;
  const rows = await readRows(t.signal, scripts({ a: command }));

  assert.deepEqual(rows, [
    node({
      ...script('a', 3, command),
      flags: [
        flag('--import', 'cli:--import', './a b.mjs', 'NODE_OPTIONS'),
        flag('--watch', 'cli:--watch', undefined, 'NODE_OPTIONS'),
      ],
      env: [
        {
          name: 'NODE_OPTIONS',
          value: '--import "./a b.mjs" --watch',
          from: 'command',
          node: true,
        },
      ],
      entry: 'x.js',
    }),
  ]);
});

test('a NODE_OPTIONS that Node refuses is an unread row beside the start, not lost', async (t) => {
  const command = `NODE_OPTIONS='--import "a' node x.js`;
  const rows = await readRows(t.signal, scripts({ a: command }));

  assert.deepEqual(rows, [
    node({
      ...script('a', 3, command),
      env: [
        {
          name: 'NODE_OPTIONS',
          value: '--import "a',
          from: 'command',
          node: true,
        },
      ],
      entry: 'x.js',
    }),
    unread({
      file: 'package.json',
      form: 'package-script',
      name: 'a',
      line: 3,
      command,
      reason: 'NODE_OPTIONS has a quote that does not end',
    }),
  ]);
});

// Breaks when a flag beside an expansion is lost, or when an expansion is dropped with no trace.
void test.each(
  [
    {
      command: 'NODE_OPTIONS="$NODE_OPTIONS --import=x" node x.js',
      flags: [flag('--import', 'cli:--import', 'x', 'NODE_OPTIONS')],
      unknown: ['$NODE_OPTIONS'],
    },
    {
      command: `NODE_OPTIONS="--import \\"a b\\" $A"' --watch' node x.js`,
      flags: [
        flag('--import', 'cli:--import', 'a b', 'NODE_OPTIONS'),
        flag('--watch', 'cli:--watch', undefined, 'NODE_OPTIONS'),
      ],
      unknown: ['$A'],
    },
    {
      command: 'NODE_OPTIONS="--watch --import=$A/b" node x.js',
      flags: [flag('--watch', 'cli:--watch', undefined, 'NODE_OPTIONS')],
      unknown: ['--import=$A/b'],
    },
    {
      command: 'NODE_OPTIONS="$A b --watch" node x.js',
      flags: [flag('--watch', 'cli:--watch', undefined, 'NODE_OPTIONS')],
      unknown: ['$A', 'b'],
    },
    {
      command: 'NODE_OPTIONS=$A node x.js $B',
      arguments: ['$B'],
      unknown: ['$B', '$A'],
    },
    {
      command: 'env NODE_OPTIONS="$NODE_OPTIONS --watch" node x.js',
      wrappers: [
        { name: 'env', words: ['NODE_OPTIONS=$NODE_OPTIONS --watch'] },
      ],
      flags: [flag('--watch', 'cli:--watch', undefined, 'NODE_OPTIONS')],
      unknown: ['NODE_OPTIONS=$NODE_OPTIONS --watch', '$NODE_OPTIONS'],
    },
  ],
  ({ command, ...fields }) =>
    test(`\`${command}\` keeps the flags that the text gives, and its expansion is unknown`, async (t) => {
      const rows = await readRows(t.signal, scripts({ a: command }));

      assert.deepEqual(rows, [
        node({
          ...script('a', 3, command),
          env: [
            { name: 'NODE_OPTIONS', value: null, from: 'command', node: true },
          ],
          entry: 'x.js',
          ...fields,
        }),
      ]);
    }),
);

// Breaks when a NODE_OPTIONS whose text is not beside the command disappears from the row.
test('a NODE_OPTIONS that is set elsewhere to a value the text does not give is unknown by its name', async (t) => {
  const rows = await readRows(t.signal, {
    'a.sh': 'export NODE_OPTIONS="$NODE_OPTIONS --watch"; node x.js\n',
    'compose.yml': `services:
  api:
    command: node x.js
    environment: [NODE_OPTIONS]
`,
    Dockerfile:
      'FROM node:26\nENV NODE_OPTIONS="$X --watch"\nCMD ["node", "x.js"]\n',
    '.github/workflows/ci.yml': `jobs:
  a:
    steps:
      - run: NODE_OPTIONS="\${{ env.A }} --watch" node x.js
`,
  });

  assert.deepEqual(
    rows.map(({ file, flags, unknown }) => ({ file, flags, unknown })),
    ['.github/workflows/ci.yml', 'Dockerfile', 'a.sh', 'compose.yml'].map(
      (file) => ({ file, flags: [], unknown: ['NODE_OPTIONS'] }),
    ),
  );
});

// Breaks when a start is merged into another one of the same words, or when a loop repeats it.
test('two statements of the same words are two starts, and a statement that a loop or a function runs again is one', async (t) => {
  const rows = await readRows(
    t.signal,
    scripts({
      folders: 'cd a && node b.js && cd ../b && node b.js',
      env: 'export M=1; node b.js; M=2 node b.js; node b.js',
      nested: "sh -c 'node b.js'; sh -c 'node b.js'",
      loop: `for i in 1 2; do node b.js; sh -c 'node c.js'; eval 'node "d.js"'; done`,
      function: 'f() { node b.js; }; f; f',
      unread: 'eval "$A"; eval "$A"; for i in 1 2; do eval "$B"; done',
    }),
  );

  assert.deepEqual(
    rows.map(({ name, kind, entry }) => [name, kind, entry]),
    [
      ['folders', 'node', 'b.js'],
      ['folders', 'node', 'b.js'],
      ['env', 'node', 'b.js'],
      ['env', 'node', 'b.js'],
      ['env', 'node', 'b.js'],
      ['nested', 'node', 'b.js'],
      ['nested', 'node', 'b.js'],
      ['loop', 'node', 'b.js'],
      ['loop', 'node', 'c.js'],
      ['loop', 'node', 'd.js'],
      ['function', 'node', 'b.js'],
      ['unread', 'unread', undefined],
      ['unread', 'unread', undefined],
      ['unread', 'unread', undefined],
    ],
  );
});

test('a start in a folder outside the repository has the absolute path of that folder', async (t) => {
  const rows = await readRows(t.signal, {
    'project.json': `{
  "targets": { "a": { "command": "node x.js", "options": { "cwd": "/srv/app" } } }
}
`,
  });

  assert.deepEqual(
    rows.map(({ cwd, entry }) => ({ cwd, entry })),
    [{ cwd: '/srv/app', entry: 'x.js' }],
  );
});

test('each simple command of a script has a row, wrappers come off, and cross-env stays a program', async (t) => {
  const rows = await readRows(
    t.signal,
    withTools(['npm', 'cross-env', 'sh'], {
      'packages/x/package.json': JSON.stringify(
        {
          scripts: {
            a: 'npm run build && timeout 5 node "$ENTRY"',
            b: 'cross-env A=1 node x',
            c: "sh -c 'node y.js'",
          },
        },
        null,
        2,
      ),
    }),
  );

  const at = (name, line, command) => ({
    ...script(name, line, command),
    file: 'packages/x/package.json',
    cwd: 'packages/x',
  });
  assert.deepEqual(rows, [
    program({
      ...at('a', 3, 'npm run build'),
      program: 'npm',
      arguments: ['run', 'build'],
    }),
    node({
      ...at('a', 3, 'timeout 5 node "$ENTRY"'),
      cwd: null,
      wrappers: [{ name: 'timeout', words: ['5'] }],
      entry: '$ENTRY',
      unknown: ['$ENTRY'],
    }),
    program({
      ...at('b', 4, 'cross-env A=1 node x'),
      program: 'cross-env',
      arguments: ['A=1', 'node', 'x'],
    }),
    program({
      ...at('c', 5, "sh -c 'node y.js'"),
      program: 'sh',
      arguments: ['-c', 'node y.js'],
    }),
    node({ ...at('c', 5, 'node y.js'), entry: 'y.js' }),
  ]);
});

test('a program or a script that the text does not give is an unread row, not a guess', async (t) => {
  const rows = await readRows(
    t.signal,
    scripts({ a: '"$TOOL" x', b: 'eval "$CODE"', c: 'if x; then' }),
  );

  const at = (name, line, command, reason) =>
    unread({
      file: 'package.json',
      form: 'package-script',
      name,
      line,
      command,
      reason,
    });
  assert.deepEqual(rows, [
    at(
      'a',
      3,
      '"$TOOL" x',
      'the program is a word whose value the text does not give',
    ),
    at(
      'b',
      4,
      'eval "$CODE"',
      'what eval runs is not in the text (unknown-text)',
    ),
    at(
      'c',
      5,
      'if x; then',
      'not in the language of the shell: `then` must be followed by a statement list (posix)',
    ),
  ]);
});

test('Nx targets give each command of each shape, with the env, env file and folder of the target', async (t) => {
  const rows = await readRows(t.signal, {
    'apps/x/project.json': `{
  "targets": {
    "short": { "command": "node a.js" },
    "one": {
      "options": {
        "command": "node b.js {args.port}",
        "cwd": "{projectRoot}/src",
        "envFile": ".env.x",
        "env": { "NODE_NO_WARNINGS": 1, "ROOT": "{projectRoot}" }
      }
    },
    "many": {
      "options": {
        "commands": [
          "node c.js",
          { "command": "node d.js" }
        ]
      }
    },
    "none": { "executor": "@nx/js:tsc" }
  }
}
`,
    'nx.json': `{
  "targetDefaults": {
    "test": { "options": { "command": "node e.js", "cwd": "{projectRoot}" } },
    "lint": [
      { "filter": {}, "options": { "command": "node f.js" } }
    ]
  }
}
`,
  });

  const at = (name, line, command) => ({
    file: 'apps/x/project.json',
    form: 'nx-target',
    name,
    line,
    command,
    cwd: '.',
  });
  assert.deepEqual(rows, [
    node({ ...at('short', 3, 'node a.js'), entry: 'a.js' }),
    node({
      ...at('one', 6, 'node b.js {args.port}'),
      cwd: 'apps/x/src',
      env: [
        { name: 'NODE_NO_WARNINGS', value: '1', from: 'target', node: true },
        { name: 'ROOT', value: null, from: 'target', node: false },
      ],
      envFiles: ['.env.x'],
      entry: 'b.js',
      arguments: ['{args.port}'],
      unknown: ['{args.port}'],
    }),
    node({ ...at('many', 15, 'node c.js'), entry: 'c.js' }),
    node({ ...at('many', 16, 'node d.js'), entry: 'd.js' }),
    node({
      ...at('test', 3, 'node e.js'),
      file: 'nx.json',
      cwd: null,
      entry: 'e.js',
    }),
    node({ ...at('lint', 5, 'node f.js'), file: 'nx.json', entry: 'f.js' }),
  ]);
});

test('the `args` of an Nx target end its command, or take the place of `{args}`, or stay out, as nx:run-commands does it', async (t) => {
  const rows = await readRows(t.signal, {
    'project.json': `{
  "targets": {
    "text": { "command": "node a.js", "options": { "args": "--port 1" } },
    "list": {
      "options": {
        "commands": [
          "node b.js",
          { "command": "node c.js", "forwardAllArgs": false },
          "node {args} d.js",
          "node e.js {args.port}"
        ],
        "args": ["--watch", "--port=1"]
      }
    },
    "plugin": { "options": { "args": ["--env-file=.env"] } },
    "other": { "executor": "@nx/js:node", "options": { "args": ["x"] } },
    "bad": { "command": "node f.js", "options": { "args": 1 } }
  }
}
`,
  });

  const at = (name, line, command) => ({
    file: 'project.json',
    form: 'nx-target',
    name,
    line,
    command,
  });
  assert.deepEqual(rows, [
    node({
      ...at('text', 3, 'node a.js --port 1'),
      cwd: '.',
      entry: 'a.js',
      arguments: ['--port', '1'],
    }),
    node({
      ...at('list', 7, 'node b.js --watch --port=1'),
      cwd: '.',
      entry: 'b.js',
      arguments: ['--watch', '--port=1'],
    }),
    node({ ...at('list', 8, 'node c.js'), cwd: '.', entry: 'c.js' }),
    node({
      ...at('list', 9, 'node --watch --port=1 d.js'),
      cwd: '.',
      flags: [flag('--watch', 'cli:--watch'), flag('--port', null, '1')],
      entry: 'd.js',
    }),
    node({
      ...at('list', 10, 'node e.js {args.port}'),
      cwd: '.',
      entry: 'e.js',
      arguments: ['{args.port}'],
      unknown: ['{args.port}'],
    }),
    unread({
      ...at('plugin', 15, '["--env-file=.env"]'),
      reason: 'the command that gets the `args` is not in this file',
    }),
    unread({
      ...at('bad', 17, '1'),
      reason: '`args` is not a string or a list of strings',
    }),
    node({ ...at('bad', 17, 'node f.js'), cwd: '.', entry: 'f.js' }),
  ]);
});

// Breaks when a token of Nx, or the filler that stands for a GitHub expression, is given as the
// value.
test('a variable that a command sets has no value when Nx or GitHub fills in a part of it, also on another host', async (t) => {
  const command =
    'FOO={args.x} NODE_OPTIONS="--watch --import={args.y}" node x.js';
  const rows = await readRows(t.signal, {
    '.github/workflows/ci.yml': `jobs:
  a:
    steps:
      - run: ssh host FOO=\${{ env.A }} node x.js
`,
    'project.json': JSON.stringify({ targets: { a: { command } } }),
  });

  const foo = { name: 'FOO', value: null, from: 'command', node: false };
  assert.deepEqual(
    rows.map(({ env, flags, unknown }) => ({ env, flags, unknown })),
    [
      { env: [foo], flags: [], unknown: [] },
      {
        env: [
          foo,
          { name: 'NODE_OPTIONS', value: null, from: 'command', node: true },
        ],
        flags: [flag('--watch', 'cli:--watch', undefined, 'NODE_OPTIONS')],
        unknown: ['--import={args.y}'],
      },
    ],
  );
});

test('a configuration of an Nx target is a start of its own over the options of the target, and one that changes no start is none', async (t) => {
  const rows = await readRows(t.signal, {
    'project.json': `{
  "targets": {
    "serve": {
      "options": {
        "command": "node a.js",
        "cwd": "src",
        "env": { "A": "1" }
      },
      "configurations": {
        "args": { "args": "--port 1" },
        "env": { "env": { "NODE_NO_WARNINGS": "1" } },
        "command": { "command": "node --watch a.js" },
        "same": { "parallel": false },
        "bad": 1
      }
    },
    "many": {
      "configurations": { "ci": { "commands": ["node b.js"] } }
    }
  }
}
`,
  });

  const at = (name, line, command) => ({
    file: 'project.json',
    form: 'nx-target',
    name,
    line,
    command,
  });
  const env = [{ name: 'A', value: '1', from: 'target', node: false }];
  assert.deepEqual(rows, [
    node({ ...at('serve', 5, 'node a.js'), cwd: 'src', env, entry: 'a.js' }),
    node({
      ...at('serve:args', 5, 'node a.js --port 1'),
      cwd: 'src',
      env,
      entry: 'a.js',
      arguments: ['--port', '1'],
    }),
    node({
      ...at('serve:env', 5, 'node a.js'),
      cwd: 'src',
      env: [
        { name: 'NODE_NO_WARNINGS', value: '1', from: 'target', node: true },
      ],
      entry: 'a.js',
    }),
    node({
      ...at('serve:command', 12, 'node --watch a.js'),
      cwd: 'src',
      env,
      flags: [flag('--watch', 'cli:--watch')],
      entry: 'a.js',
    }),
    unread({
      ...at('serve:bad', 14, '1'),
      reason: 'the configuration is not an object',
    }),
    node({ ...at('many:ci', 18, 'node b.js'), cwd: '.', entry: 'b.js' }),
  ]);
});

test('the Nx targets of a package.json are read from the root of the workspace', async (t) => {
  const rows = await readRows(t.signal, {
    'libs/y/package.json': `{
  "nx": {
    "targets": {
      "gen": { "command": "node gen.js" }
    }
  }
}
`,
  });

  assert.deepEqual(rows, [
    node({
      file: 'libs/y/package.json',
      form: 'package-nx-target',
      name: 'gen',
      line: 4,
      command: 'node gen.js',
      cwd: '.',
      entry: 'gen.js',
    }),
  ]);
});

test('a workflow step has the line of its command, the nearest env, and each expression as an unknown word', async (t) => {
  const rows = await readRows(t.signal, {
    '.github/workflows/ci.yml': `env:
  LEVEL: workflow
  ONLY: w
jobs:
  build:
    runs-on: ubuntu-latest
    env:
      LEVEL: job
      SECRET: \${{ secrets.X }}
    steps:
      - uses: actions/checkout@v5
      - name: Build
        working-directory: apps/x
        env:
          LEVEL: step
        run: |
          # first
          node --import=\${{ inputs.a }} "é_\${{ matrix.f }}.js"
      - run: node b.js
        shell: bash -e {0}
`,
  });

  const env = (level, from) => [
    { name: 'LEVEL', value: level, from, node: false },
    { name: 'ONLY', value: 'w', from: 'workflow', node: false },
    { name: 'SECRET', value: null, from: 'job', node: false },
  ];
  const at = { file: '.github/workflows/ci.yml', form: 'workflow-step' };
  assert.deepEqual(rows, [
    node({
      ...at,
      name: 'Build',
      line: 18,
      command: 'node --import=${{ inputs.a }} "é_${{ matrix.f }}.js"',
      cwd: 'apps/x',
      flags: [flag('--import', 'cli:--import', '${{ inputs.a }}')],
      env: env('step', 'step'),
      entry: 'é_${{ matrix.f }}.js',
      unknown: ['--import=${{ inputs.a }}', 'é_${{ matrix.f }}.js'],
    }),
    node({
      ...at,
      name: 'build[2]',
      line: 19,
      command: 'node b.js',
      cwd: '.',
      env: env('job', 'job'),
      entry: 'b.js',
    }),
  ]);
});

test('a step in a shell other than bash or sh is unread and names the shell, also when the runner chooses it', async (t) => {
  const rows = await readRows(t.signal, {
    '.github/workflows/win.yml': `jobs:
  a:
    runs-on: windows-latest
    steps:
      - run: node a.js
      - run: node b.js
        shell: bash
`,
    'action.yml': `runs:
  using: composite
  steps:
    - run: node c.js
      shell: pwsh
`,
  });

  assert.deepEqual(rows, [
    unread({
      file: '.github/workflows/win.yml',
      form: 'workflow-step',
      name: 'a[0]',
      line: 5,
      command: 'node a.js',
      reason: 'the shell is pwsh, not bash or sh',
    }),
    node({
      file: '.github/workflows/win.yml',
      form: 'workflow-step',
      name: 'a[1]',
      line: 6,
      command: 'node b.js',
      cwd: '.',
      entry: 'b.js',
    }),
    unread({
      file: 'action.yml',
      form: 'workflow-step',
      name: 'runs[0]',
      line: 4,
      command: 'node c.js',
      reason: 'the shell is pwsh, not bash or sh',
    }),
  ]);
});

test('the `defaults.run` of a workflow and of a job give the shell and the folder of a step, the nearest first', async (t) => {
  const rows = await readRows(t.signal, {
    '.github/workflows/ci.yml': `defaults:
  run:
    shell: pwsh
    working-directory: all
jobs:
  own:
    defaults:
      run:
        shell: bash
    steps:
      - run: node a.js
      - run: node b.js
        working-directory: step
  none:
    steps:
      - run: node c.js
`,
  });

  assert.deepEqual(
    rows.map(({ name, cwd, entry, reason }) => ({ name, cwd, entry, reason })),
    [
      { name: 'own[0]', cwd: 'all', entry: 'a.js', reason: undefined },
      { name: 'own[1]', cwd: 'step', entry: 'b.js', reason: undefined },
      {
        name: 'none[0]',
        cwd: undefined,
        entry: undefined,
        reason: 'the shell is pwsh, not bash or sh',
      },
    ],
  );
});

// Breaks when a value of a wrong type is used as text or ignored with no row.
test('a `name`, `working-directory` or `defaults` of a wrong type in a workflow is unread, and the start is still there', async (t) => {
  const rows = await readRows(t.signal, {
    '.github/workflows/ci.yml': `defaults: 3
jobs:
  a:
    defaults:
      run: [bash]
    steps:
      - name: { a: 1 }
        id: build
        run: node a.js
      - run: node b.js
        working-directory: { a: 1 }
  b:
    defaults:
      run:
        working-directory: [x]
    steps:
      - name: 7
        run: node c.js
`,
  });

  const at = { file: '.github/workflows/ci.yml', form: 'workflow-step' };
  assert.deepEqual(rows, [
    unread({
      ...at,
      line: 1,
      command: '3',
      reason: 'the `defaults` of the workflow is not a map',
    }),
    unread({
      ...at,
      name: 'a',
      line: 5,
      command: '[bash]',
      reason: 'the `defaults.run` of the job is not a map',
    }),
    unread({
      ...at,
      name: 'build',
      line: 7,
      command: '{ a: 1 }',
      reason: '`name` is not a string',
    }),
    node({
      ...at,
      name: 'build',
      line: 9,
      command: 'node a.js',
      cwd: '.',
      entry: 'a.js',
    }),
    node({
      ...at,
      name: 'a[1]',
      line: 10,
      command: 'node b.js',
      entry: 'b.js',
    }),
    unread({
      ...at,
      name: 'a[1]',
      line: 11,
      command: '{ a: 1 }',
      reason: '`working-directory` is not a string',
    }),
    unread({
      ...at,
      name: 'b',
      line: 15,
      command: '[x]',
      reason: '`working-directory` is not a string',
    }),
    node({
      ...at,
      name: '7',
      line: 18,
      command: 'node c.js',
      entry: 'c.js',
    }),
  ]);
});

// Breaks when a shell that is not text is read as the text "[object Object]".
test('a `shell` of a wrong type in a workflow is unread by its own name, a step with one gives no start, and a default with one falls back', async (t) => {
  const rows = await readRows(t.signal, {
    '.github/workflows/ci.yml': `jobs:
  a:
    steps:
      - name: build
        shell: { a: 1 }
        run: node a.js
  b:
    defaults:
      run:
        shell: [pwsh]
    steps:
      - name: check
        run: node b.js
`,
  });

  const at = { file: '.github/workflows/ci.yml', form: 'workflow-step' };
  assert.deepEqual(rows, [
    unread({
      ...at,
      name: 'build',
      line: 5,
      command: '{ a: 1 }',
      reason: '`shell` is not a string',
    }),
    unread({
      ...at,
      name: 'b',
      line: 10,
      command: '[pwsh]',
      reason: '`shell` is not a string',
    }),
    node({
      ...at,
      name: 'check',
      line: 13,
      command: 'node b.js',
      cwd: '.',
      entry: 'b.js',
    }),
  ]);
});

// Pins a limit, so that it is seen when it ends: the start is on line 4. Breaks when the row of
// such a command gets another line or goes missing.
test('a command whose words come from a variable has the line where the words are written, since the walk names no statement for it (zukhruf #11813)', async (t) => {
  const rows = await readRows(t.signal, {
    'a.sh': 'x="node a.js"\n\n\n$x z\n',
  });

  assert.deepEqual(rows, [
    node({
      file: 'a.sh',
      form: 'shell-script',
      name: 'a.sh',
      line: 1,
      command: "'node' 'a.js' z",
      entry: 'a.js',
      arguments: ['z'],
    }),
  ]);
});

test('a shell script has a row per command on its own line, and a shebang decides which files are scripts', async (t) => {
  const rows = await readRows(t.signal, {
    'a.sh': 'set -e\n\nnode a.js\n',
    hook: '#!/bin/sh\nfor f in 1 2; do\n  node same.js\ndone\n',
  });

  const at = { file: 'a.sh', form: 'shell-script', name: 'a.sh' };
  assert.deepEqual(rows, [
    node({ ...at, line: 3, command: 'node a.js', entry: 'a.js' }),
    node({
      ...at,
      file: 'hook',
      name: 'hook',
      line: 3,
      command: 'node same.js',
      entry: 'same.js',
    }),
  ]);
});

test('each Dockerfile stage joins its ENTRYPOINT and CMD, and keeps the env of the lines above in that stage only', async (t) => {
  const rows = await readRows(t.signal, {
    Dockerfile: `FROM node:26 AS build
ENV NODE_OPTIONS=--watch MODE="$X"
RUN npm ci && \\
  # why
  node build.js

RUN ["node", "$literal"]
FROM node:26
ENTRYPOINT ["node", "--import", "./a.mjs"]
CMD ["x.js"]
FROM node:26 AS shell
CMD node y.js
`,
  });

  const env = [
    { name: 'NODE_OPTIONS', value: '--watch', from: 'dockerfile', node: true },
    { name: 'MODE', value: null, from: 'dockerfile', node: false },
  ];
  const inherited = flag('--watch', 'cli:--watch', undefined, 'NODE_OPTIONS');
  const run = { file: 'Dockerfile', form: 'dockerfile-run', name: 'build' };
  assert.deepEqual(rows, [
    node({
      ...run,
      line: 5,
      command: 'node build.js',
      env,
      flags: [inherited],
      entry: 'build.js',
    }),
    node({
      ...run,
      line: 7,
      command: 'RUN ["node", "$literal"]',
      env,
      flags: [inherited],
      entry: '$literal',
    }),
    node({
      file: 'Dockerfile',
      form: 'dockerfile',
      name: '1',
      line: 9,
      command: 'ENTRYPOINT ["node", "--import", "./a.mjs"]\nCMD ["x.js"]',
      flags: [flag('--import', 'cli:--import', './a.mjs')],
      entry: 'x.js',
    }),
    node({
      file: 'Dockerfile',
      form: 'dockerfile',
      name: 'shell',
      line: 12,
      command: 'node y.js',
      entry: 'y.js',
    }),
  ]);
});

// Breaks when a stage loses what the stage it is made from has set, or keeps what Docker resets.
test('a stage made from an earlier one starts with its ENTRYPOINT, CMD, SHELL and ENV, and a new ENTRYPOINT drops the CMD of the earlier one', async (t) => {
  const rows = await readRows(t.signal, {
    Containerfile: `FROM node:26 AS Base
SHELL ["/bin/bash", "-c"]
ENV A=1
ENTRYPOINT ["node"]
CMD ["base.js"]
FROM base AS cmd
CMD ["cmd.js"]
FROM base AS entrypoint
ENTRYPOINT ["node", "own.js"]
FROM base AS both
CMD ["kept.js"]
ENTRYPOINT ["node", "--watch"]
FROM base AS shell
RUN [[ -f x ]] && node bash.js
FROM base-not AS other
CMD ["node", "other.js"]
`,
  });

  assert.deepEqual(
    rows.map(({ name, line, entry, env, arguments: words }) => ({
      name,
      line,
      entry,
      words,
      env: env.map((variable) => variable.name),
    })),
    [
      { name: 'Base', line: 4, entry: 'base.js', words: [], env: ['A'] },
      { name: 'cmd', line: 4, entry: 'cmd.js', words: [], env: ['A'] },
      { name: 'shell', line: 4, entry: 'base.js', words: [], env: ['A'] },
      { name: 'entrypoint', line: 9, entry: 'own.js', words: [], env: ['A'] },
      { name: 'both', line: 12, entry: 'kept.js', words: [], env: ['A'] },
      { name: 'shell', line: 14, entry: 'bash.js', words: [], env: ['A'] },
      { name: 'other', line: 16, entry: 'other.js', words: [], env: [] },
    ],
  );
});

// Breaks when an instruction is read in the shell of a later SHELL, which Docker does not do.
test('a CMD runs in the SHELL that is set above it, not in one below it', async (t) => {
  const rows = await readRows(t.signal, {
    Dockerfile: `FROM node:26 AS a
SHELL ["pwsh", "-Command"]
CMD node a.js
SHELL ["/bin/sh", "-c"]
RUN node b.js
FROM a
SHELL ["/bin/bash", "-c"]
`,
  });

  const at = {
    file: 'Dockerfile',
    form: 'dockerfile',
    line: 3,
    command: 'CMD node a.js',
    reason: 'the shell is pwsh, which no parser here reads',
  };
  assert.deepEqual(rows, [
    unread({ ...at, name: 'a' }),
    unread({ ...at, name: '1' }),
    node({
      file: 'Dockerfile',
      form: 'dockerfile-run',
      name: 'a',
      line: 5,
      command: 'node b.js',
      entry: 'b.js',
    }),
  ]);
});

// Breaks when brackets alone make an exec form, or when a JSON escape loses its meaning.
test('only a JSON list of strings is the exec form of an instruction, also over several lines, and any other text is a shell line', async (t) => {
  const rows = await readRows(t.signal, {
    Dockerfile: `FROM node:26
RUN --mount=type=cache,target=/x ["node", "-e", "a\\nfoo\\u0026"]
RUN ["node", \\
  # why
  "b.js"]
RUN [ "node", "c.js" ] && node d.js
RUN ["node", 1] || node e.js
`,
  });

  assert.deepEqual(
    rows.map(({ line, entry, flags }) => ({
      line,
      entry,
      code: flags[0]?.value,
    })),
    [
      { line: 2, entry: undefined, code: 'a\nfoo&' },
      { line: 3, entry: 'b.js', code: undefined },
      { line: 6, entry: 'd.js', code: undefined },
      { line: 7, entry: 'e.js', code: undefined },
    ],
  );
});

test('a RUN here-document is the script itself, not a command with no program', async (t) => {
  const rows = await readRows(t.signal, {
    'api.Dockerfile': 'FROM node:26\nRUN <<EOF\nnode a.js\nEOF\n',
  });

  assert.deepEqual(rows, [
    node({
      file: 'api.Dockerfile',
      form: 'dockerfile-run',
      name: '0',
      line: 3,
      command: 'node a.js',
      entry: 'a.js',
    }),
  ]);
});

test('the last HEALTHCHECK of a stage is a start in both forms, NONE takes it back, and one with no CMD is unread', async (t) => {
  const rows = await readRows(t.signal, {
    Dockerfile: `FROM node:26 AS exec
HEALTHCHECK CMD node old.js
HEALTHCHECK --interval=5s CMD ["node", "h.js"]
ENV NODE_NO_WARNINGS=1
FROM node:26 AS shell
HEALTHCHECK --interval=5s \\
  # why
  CMD node a.js \\
  || node b.js
FROM node:26 AS none
HEALTHCHECK CMD node c.js
HEALTHCHECK NONE
FROM node:26 AS bad
HEALTHCHECK node d.js
`,
  });

  const at = (name, line, command) => ({
    file: 'Dockerfile',
    form: 'dockerfile-healthcheck',
    name,
    line,
    command,
  });
  assert.deepEqual(rows, [
    node({
      ...at('exec', 3, 'CMD ["node", "h.js"]'),
      env: [
        {
          name: 'NODE_NO_WARNINGS',
          value: '1',
          from: 'dockerfile',
          node: true,
        },
      ],
      entry: 'h.js',
    }),
    node({ ...at('shell', 8, 'node a.js'), entry: 'a.js' }),
    node({ ...at('shell', 9, 'node b.js'), entry: 'b.js' }),
    unread({
      ...at('bad', 14, 'HEALTHCHECK node d.js'),
      reason: 'the HEALTHCHECK has no CMD',
    }),
  ]);
});

test('a HEALTHCHECK in a Dockerfile with another escape character is read over its lines', async (t) => {
  const rows = await readRows(t.signal, {
    Dockerfile: '# escape=`\nFROM node:26\nHEALTHCHECK CMD node `\n  a.js\n',
  });

  assert.deepEqual(
    rows.map(({ line, entry }) => ({ line, entry })),
    [{ line: 3, entry: 'a.js' }],
  );
});

test('an instruction behind ONBUILD is a start of its own, with the env and the ENTRYPOINT that its stage ends with', async (t) => {
  const rows = await readRows(t.signal, {
    Dockerfile: `FROM node:26
ONBUILD ENV NODE_NO_WARNINGS=1
ONBUILD RUN node build.js
ONBUILD CMD ["child.js"]
ENTRYPOINT ["node", "--watch"]
CMD ["own.js"]
ONBUILD HEALTHCHECK CMD node h.js
`,
  });

  const at = { file: 'Dockerfile', name: '0' };
  const env = [
    { name: 'NODE_NO_WARNINGS', value: '1', from: 'dockerfile', node: true },
  ];
  const flags = [flag('--watch', 'cli:--watch')];
  assert.deepEqual(rows, [
    node({
      ...at,
      form: 'dockerfile-run',
      line: 3,
      command: 'node build.js',
      env,
      entry: 'build.js',
    }),
    node({
      ...at,
      form: 'dockerfile',
      line: 5,
      command: 'ENTRYPOINT ["node", "--watch"]\nCMD ["own.js"]',
      flags,
      entry: 'own.js',
    }),
    node({
      ...at,
      form: 'dockerfile',
      line: 5,
      command: 'ENTRYPOINT ["node", "--watch"]\nCMD ["child.js"]',
      env,
      flags,
      entry: 'child.js',
    }),
    node({
      ...at,
      form: 'dockerfile-healthcheck',
      line: 7,
      command: 'node h.js',
      env,
      entry: 'h.js',
    }),
  ]);
});

test('a compose command is words and not a shell line, in both forms, with the environment of its service', async (t) => {
  const rows = await readRows(t.signal, {
    'compose.dev.yml': `services:
  api:
    entrypoint: node --watch
    command: ["x.js", "$$HOME", "\${PORT}"]
    environment:
      NODE_NO_WARNINGS: 1
      TOKEN:
    env_file:
      - .env
      - path: .env.local
  web:
    command: node 'a b.js'
    environment:
      - MODE=dev
      - TOKEN
    env_file: web.env
  bad:
    command: node a.js && node b.js
  image:
    image: redis
`,
  });

  const at = { file: 'compose.dev.yml', form: 'compose' };
  assert.deepEqual(rows, [
    node({
      ...at,
      name: 'api',
      line: 3,
      command: 'node --watch\n["x.js", "$$HOME", "${PORT}"]',
      flags: [flag('--watch', 'cli:--watch')],
      env: [
        { name: 'NODE_NO_WARNINGS', value: '1', from: 'service', node: true },
        { name: 'TOKEN', value: null, from: 'service', node: false },
      ],
      envFiles: ['.env', '.env.local'],
      entry: 'x.js',
      arguments: ['$HOME', '${PORT}'],
      unknown: ['${PORT}'],
    }),
    node({
      ...at,
      name: 'web',
      line: 12,
      command: "node 'a b.js'",
      env: [
        { name: 'MODE', value: 'dev', from: 'service', node: false },
        { name: 'TOKEN', value: null, from: 'service', node: false },
      ],
      envFiles: ['web.env'],
      entry: 'a b.js',
    }),
    unread({
      ...at,
      name: 'bad',
      line: 18,
      command: 'node a.js && node b.js',
      reason: '`command` is more than words, and Compose runs no shell',
    }),
  ]);
});

// Breaks when a value that Compose fills in counts as known inside a nested script, where single
// quotes hide it from the shell, or when an escaped dollar sign counts as such a value.
test('a value that Compose fills in is unknown in the script of a shell too, and an escaped dollar sign is not one', async (t) => {
  const rows = await readRows(t.signal, {
    'compose.yml': `services:
  api:
    command: [sh, -c, "node '\${X}/x.js' '$$Y' '$$XY' '\${X:-1}'"]
`,
  });

  assert.deepEqual(rows, [
    node({
      file: 'compose.yml',
      form: 'compose',
      name: 'api',
      line: 3,
      command: "node '${X}/x.js' '$Y' '$XY' '${X:-1}'",
      entry: '${X}/x.js',
      arguments: ['$Y', '$XY', '${X:-1}'],
      unknown: ['${X}/x.js', '${X:-1}'],
    }),
  ]);
});

test('a variable that a compose command sets has no value when Compose fills in a part of it', async (t) => {
  const rows = await readRows(t.signal, {
    'compose.yml': `services:
  api:
    command: [env, "FOO=\${X}", "BAR=$$X", node, y.js]
`,
  });

  assert.deepEqual(rows, [
    node({
      file: 'compose.yml',
      form: 'compose',
      name: 'api',
      line: 3,
      command: '[env, "FOO=${X}", "BAR=$$X", node, y.js]',
      wrappers: [{ name: 'env', words: ['FOO=${X}', 'BAR=$X'] }],
      env: [
        { name: 'FOO', value: null, from: 'command', node: false },
        { name: 'BAR', value: '$X', from: 'command', node: false },
      ],
      entry: 'y.js',
      unknown: ['FOO=${X}'],
    }),
  ]);
});

test('a compose command that a merge key brings in is at the place of its own text, not of the service', async (t) => {
  const rows = await readRows(t.signal, {
    'compose.yml': `x-node: &node
  command: ["sh", "-c", "exec node $$ENTRY"]
services:
  api:
    <<: *node
`,
  });

  const at = { file: 'compose.yml', form: 'compose', name: 'api', line: 2 };
  assert.deepEqual(rows, [
    node({
      ...at,
      command: 'exec node $ENTRY',
      wrappers: [{ name: 'exec', words: [] }],
      entry: '$ENTRY',
      unknown: ['$ENTRY'],
    }),
  ]);
});

const claudeHook = { file: 'hooks/hooks.json', form: 'claude-hook' };

test('a hook of a Claude Code plugin is a shell line: two hooks of one event are two starts, and a variable of the shell is unknown', async (t) => {
  const rows = await readRows(t.signal, {
    'hooks/hooks.json': `{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          { "type": "command", "command": "node --watch \\"\${CLAUDE_PLUGIN_ROOT}/a.mjs\\" \\"$CLAUDE_PROJECT_DIR\\"" },
          { "type": "command", "command": "NODE_NO_WARNINGS=1 timeout 5 node b.js", "shell": "bash" }
        ]
      }
    ],
    "Stop": [
      { "matcher": "", "hooks": [{ "type": "command", "command": "cd x && node c.js" }] }
    ]
  }
}
`,
  });

  assert.deepEqual(rows, [
    node({
      ...claudeHook,
      name: 'PreToolUse:Edit|Write',
      line: 7,
      command:
        'node --watch "${CLAUDE_PLUGIN_ROOT}/a.mjs" "$CLAUDE_PROJECT_DIR"',
      flags: [flag('--watch', 'cli:--watch')],
      entry: '${CLAUDE_PLUGIN_ROOT}/a.mjs',
      arguments: ['$CLAUDE_PROJECT_DIR'],
      unknown: ['${CLAUDE_PLUGIN_ROOT}/a.mjs', '$CLAUDE_PROJECT_DIR'],
    }),
    node({
      ...claudeHook,
      name: 'PreToolUse:Edit|Write',
      line: 8,
      command: 'NODE_NO_WARNINGS=1 timeout 5 node b.js',
      wrappers: [{ name: 'timeout', words: ['5'] }],
      env: [
        { name: 'NODE_NO_WARNINGS', value: '1', from: 'command', node: true },
      ],
      entry: 'b.js',
    }),
    node({
      ...claudeHook,
      name: 'Stop',
      line: 13,
      command: 'node c.js',
      entry: 'c.js',
    }),
  ]);
});

// Breaks when the words of a hook with `args` go through a shell, or when a name that Claude Code
// leaves as it is counts as one that it fills in.
test('a hook with `args` runs in no shell: each word is one argument, and only the names that Claude Code fills in are unknown', async (t) => {
  const args = [
    '${CLAUDE_PLUGIN_ROOT}/a.mjs',
    '--dir=${CLAUDE_PROJECT_DIR}',
    'x; node y.js',
    '$CLAUDE_PROJECT_DIR',
    '~/*',
  ];
  const text = JSON.stringify({
    hooks: { Stop: [{ hooks: [{ type: 'command', command: 'node', args }] }] },
  });
  const rows = await readRows(t.signal, {
    '.claude/settings.json': text,
    'hooks/hooks.json': text,
  });

  const [entry, ...words] = args;
  const hook = {
    ...claudeHook,
    name: 'Stop',
    line: 1,
    command: `node\n${JSON.stringify(args)}`,
    entry,
    arguments: words,
  };
  assert.deepEqual(rows, [
    // Only a plugin has a root.
    node({ ...hook, file: '.claude/settings.json', unknown: [words[0]] }),
    node({ ...hook, unknown: [entry, words[0]] }),
  ]);
});

// Breaks when a name that Claude Code fills in counts as known inside a nested script, where single
// quotes hide it from the shell.
test('a name that Claude Code fills in is unknown in the script of a shell too', async (t) => {
  const args = ['-c', "node '${CLAUDE_PLUGIN_ROOT}/x.js' $A '$B'"];
  const rows = await readRows(t.signal, {
    'hooks/hooks.json': JSON.stringify({
      hooks: {
        Stop: [{ hooks: [{ type: 'command', command: 'bash', args }] }],
      },
    }),
  });

  assert.deepEqual(rows, [
    node({
      ...claudeHook,
      name: 'Stop',
      line: 1,
      command: args[1],
      entry: '${CLAUDE_PLUGIN_ROOT}/x.js',
      arguments: ['$A', '$B'],
      unknown: ['${CLAUDE_PLUGIN_ROOT}/x.js', '$A'],
    }),
  ]);
});

// Breaks when a flag that Claude Code fills in a part of is listed as given, or when the flags
// around it are lost with it.
test('a variable that a hook sets has no value when Claude Code fills in a part of it, and its NODE_OPTIONS keeps the flags that are given', async (t) => {
  const words = [
    'FOO=${CLAUDE_PROJECT_DIR}',
    'BAR=1',
    'NODE_OPTIONS=--watch "--require=${CLAUDE_PLUGIN_ROOT}/x y.js" --import=z',
  ];
  const args = [...words, 'node', 'y.js'];
  const rows = await readRows(t.signal, {
    'hooks/hooks.json': JSON.stringify({
      hooks: {
        Stop: [{ hooks: [{ type: 'command', command: 'env', args }] }],
      },
    }),
  });

  assert.deepEqual(rows, [
    node({
      ...claudeHook,
      name: 'Stop',
      line: 1,
      command: `env\n${JSON.stringify(args)}`,
      wrappers: [{ name: 'env', words }],
      env: [
        { name: 'FOO', value: null, from: 'command', node: false },
        { name: 'BAR', value: '1', from: 'command', node: false },
        { name: 'NODE_OPTIONS', value: null, from: 'command', node: true },
      ],
      flags: [
        flag('--watch', 'cli:--watch', undefined, 'NODE_OPTIONS'),
        flag('--import', 'cli:--import', 'z', 'NODE_OPTIONS'),
      ],
      entry: 'y.js',
      unknown: [words[0], words[2], '--require=${CLAUDE_PLUGIN_ROOT}/x y.js'],
    }),
  ]);
});

test('a hook with an empty `args` runs its whole `command` as the name of one program', async (t) => {
  const hook = (command) => ({ type: 'command', command, args: [] });
  const rows = await readRows(
    t.signal,
    withTools(['tsx'], {
      'hooks/hooks.json': JSON.stringify({
        hooks: { Stop: [{ hooks: [hook('tsx'), hook('node x.js')] }] },
      }),
    }),
  );

  assert.deepEqual(rows, [
    program({
      ...claudeHook,
      name: 'Stop',
      line: 1,
      command: 'tsx\n[]',
      program: 'tsx',
    }),
  ]);
});

test('a hook in PowerShell is unread and names the shell, and a hook of a type that starts no program gives no row', async (t) => {
  const rows = await readRows(t.signal, {
    'hooks/hooks.json': `{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          { "type": "command", "command": "node a.js", "shell": "powershell" },
          { "type": "prompt", "prompt": "node b.js" },
          { "type": "agent", "prompt": "node c.js" },
          { "type": "http", "url": "http://127.0.0.1/node" },
          { "type": "mcp_tool", "server": "node", "tool": "d.js" }
        ]
      }
    ]
  }
}
`,
  });

  assert.deepEqual(rows, [
    unread({
      ...claudeHook,
      name: 'Stop',
      line: 6,
      command: '"node a.js"',
      reason: 'the shell is powershell, not bash',
    }),
  ]);
});

test('each setting of Claude Code whose value is a command is a start with the name of its key, in the shared and in the local settings', async (t) => {
  const rows = await readRows(t.signal, {
    '.claude/settings.json': `{
  "statusLine": { "type": "command", "command": "node status.js | cat" },
  "fileSuggestion": { "type": "command", "command": "node files.js" },
  "model": "node model.js",
  "apiKeyHelper": "node key.js",
  "awsAuthRefresh": "node aws.js",
  "awsCredentialExport": "node export.js",
  "gcpAuthRefresh": "node gcp.js",
  "otelHeadersHelper": "node otel.js"
}
`,
    'web/.claude/settings.local.json':
      '{ "apiKeyHelper": "node --watch \\"$KEY\\"" }',
  });

  const setting = (name, line, entry) =>
    node({
      file: '.claude/settings.json',
      form: 'claude-setting',
      name,
      line,
      command: `node ${entry}`,
      entry,
    });
  assert.deepEqual(rows, [
    setting('statusLine', 2, 'status.js'),
    setting('fileSuggestion', 3, 'files.js'),
    setting('apiKeyHelper', 5, 'key.js'),
    setting('awsAuthRefresh', 6, 'aws.js'),
    setting('awsCredentialExport', 7, 'export.js'),
    setting('gcpAuthRefresh', 8, 'gcp.js'),
    setting('otelHeadersHelper', 9, 'otel.js'),
    node({
      file: 'web/.claude/settings.local.json',
      form: 'claude-setting',
      name: 'apiKeyHelper',
      line: 1,
      command: 'node --watch "$KEY"',
      flags: [flag('--watch', 'cli:--watch')],
      entry: '$KEY',
      unknown: ['$KEY'],
    }),
  ]);
});

test('the hooks that a plugin.json holds are starts at its own lines, also in a list, and a path in it gives no row', async (t) => {
  const rows = await readRows(t.signal, {
    'a/.claude-plugin/plugin.json': `{
  "hooks": {
    "Stop": [{ "hooks": [{ "type": "command", "command": "node a.js" }] }]
  }
}
`,
    'b/.claude-plugin/plugin.json': `{
  "hooks": [
    "./more.json",
    { "Stop": [{ "hooks": [{ "type": "command", "command": "node b.js" }] }] }
  ]
}
`,
    'c/.claude-plugin/plugin.json': '{ "hooks": "./more.json" }',
    'd/.claude-plugin/plugin.json': '{ "name": "d" }',
  });

  assert.deepEqual(rows, [
    node({
      ...claudeHook,
      file: 'a/.claude-plugin/plugin.json',
      name: 'Stop',
      line: 3,
      command: 'node a.js',
      entry: 'a.js',
    }),
    node({
      ...claudeHook,
      file: 'b/.claude-plugin/plugin.json',
      name: 'Stop',
      line: 4,
      command: 'node b.js',
      entry: 'b.js',
    }),
  ]);
});

test('a hooks.json with no `hooks`, or in a folder of another name, gives no row', async (t) => {
  const text = JSON.stringify({
    hooks: {
      Stop: [{ hooks: [{ type: 'command', command: 'node a.js' }] }],
    },
  });
  const rows = await readRows(t.signal, {
    '.agents/x/hooks/hooks.json': text,
    'mods/hooks/hooks.json': '{ "modules": ["./node.ts"] }',
    'src/hooks.json': text,
    'src/settings.json': text,
  });

  assert.deepEqual(
    rows.map(({ file, entry }) => ({ file, entry })),
    [{ file: '.agents/x/hooks/hooks.json', entry: 'a.js' }],
  );
});

// Breaks when a value of a wrong type ends the run, is dropped, or takes the hooks beside it along.
test('a file of Claude Code that does not parse, or a value of a wrong type in one, is an unread row, and the hooks beside it are still starts', async (t) => {
  const rows = await readRows(t.signal, {
    '.claude/settings.json': `{
  "hooks": "node a.js",
  "apiKeyHelper": ["node", "b.js"],
  "statusLine": "node c.js",
  "fileSuggestion": { "command": 5 }
}
`,
    '.claude/settings.local.json': '{ "hooks": ',
    'a/hooks/hooks.json': '[]',
    'hooks/hooks.json': `{
  "hooks": {
    "Setup": {},
    "Stop": [
      1,
      { "hooks": "node d.js" },
      {
        "matcher": 7,
        "hooks": [
          "node e.js",
          { "type": "command", "command": 3 },
          { "type": "shell", "command": "node f.js" },
          { "type": "command", "command": "node", "args": "g.js" },
          { "type": "command", "command": "node h.js", "shell": 1 },
          { "type": "command" },
          { "type": "command", "command": "node i.js" }
        ]
      }
    ]
  }
}
`,
  });

  const setting = { file: '.claude/settings.json', form: 'claude-setting' };
  const stop = { ...claudeHook, name: 'Stop' };
  assert.deepEqual(rows, [
    unread({
      ...claudeHook,
      file: '.claude/settings.json',
      line: 2,
      command: '"node a.js"',
      reason: '`hooks` is not an object',
    }),
    unread({
      ...setting,
      name: 'apiKeyHelper',
      line: 3,
      command: '["node", "b.js"]',
      reason: 'the command is not a string',
    }),
    unread({
      ...setting,
      name: 'statusLine',
      line: 4,
      command: '"node c.js"',
      reason: '`statusLine` is not an object',
    }),
    unread({
      ...setting,
      name: 'fileSuggestion',
      line: 5,
      command: '5',
      reason: 'the command is not a string',
    }),
    unread({
      ...setting,
      file: '.claude/settings.local.json',
      line: 1,
      reason: 'not JSON: Unexpected end of JSON input',
    }),
    unread({
      ...claudeHook,
      file: 'a/hooks/hooks.json',
      line: 1,
      reason: 'the file is not an object',
    }),
    unread({
      ...claudeHook,
      name: 'Setup',
      line: 3,
      command: '{}',
      reason: 'the value of the event is not a list',
    }),
    unread({
      ...stop,
      line: 5,
      command: '1',
      reason: 'the item of the event is not an object',
    }),
    unread({
      ...stop,
      line: 6,
      command: '"node d.js"',
      reason: '`hooks` is not a list',
    }),
    unread({
      ...stop,
      line: 8,
      command: '7',
      reason: '`matcher` is not a string',
    }),
    unread({
      ...stop,
      line: 10,
      command: '"node e.js"',
      reason: 'the hook is not an object',
    }),
    unread({
      ...stop,
      line: 11,
      command: '3',
      reason: 'the command is not a string',
    }),
    unread({
      ...stop,
      line: 12,
      command: '{ "type": "shell", "command": "node f.js" }',
      reason: 'the `type` of the hook is not known here',
    }),
    unread({
      ...stop,
      line: 13,
      command: '"g.js"',
      reason: '`args` is not a list of strings',
    }),
    unread({
      ...stop,
      line: 14,
      command: '1',
      reason: '`shell` is not a string',
    }),
    unread({
      ...stop,
      line: 15,
      command: '{ "type": "command" }',
      reason: 'the command is not a string',
    }),
    node({ ...stop, line: 16, command: 'node i.js', entry: 'i.js' }),
  ]);
});

test('a file that does not parse, or is not there, is an unread row and stops no other file', async (t) => {
  const rows = await readRows(
    t.signal,
    {
      'a/project.json': '{ "targets": ',
      'b.compose.yml': 'services:\n  a: [\n',
      'c/package.json': '{ "scripts": { "a": "node x.js", "b": 1 } }',
      'd/package.json': '{ "scripts": [] }',
    },
    { missing: ['gone.sh'] },
  );

  assert.deepEqual(rows, [
    unread({
      file: 'a/project.json',
      form: 'nx-target',
      line: 1,
      reason: 'not JSON: Unexpected end of JSON input',
    }),
    unread({
      file: 'b.compose.yml',
      form: 'compose',
      line: 3,
      reason:
        'not YAML: Flow sequence in block collection must be sufficiently indented and end with a ] at line 3, column 1:',
    }),
    node({
      ...script('a', 1, 'node x.js'),
      file: 'c/package.json',
      cwd: 'c',
      entry: 'x.js',
    }),
    unread({
      file: 'c/package.json',
      form: 'package-script',
      name: 'b',
      line: 1,
      command: '1',
      reason: 'the script is not a string',
    }),
    unread({
      file: 'd/package.json',
      form: 'package-script',
      line: 1,
      command: '[]',
      reason: '`scripts` is not an object',
    }),
    unread({
      file: 'gone.sh',
      form: 'shell-script',
      line: 1,
      reason: 'the file cannot be read: ENOENT',
    }),
  ]);
});

// Breaks when the YAML reader's own errors end the run in place of one row.
void test.each(
  [{ merged: 'foo' }, { merged: '5' }, { merged: '' }],
  ({ merged }) =>
    test(`a YAML file with the merge key \`<<: ${merged}\` is one unread row and stops no other file`, async (t) => {
      const rows = await readRows(t.signal, {
        '.github/workflows/ci.yml': `jobs:\n  a:\n    <<: ${merged}\n`,
        'a.sh': 'node a.js\n',
        'compose.yml': `services:\n  a:\n    <<: ${merged}\n`,
      });

      const reason = 'not YAML: Merge sources must be maps or map aliases';
      assert.deepEqual(rows, [
        unread({
          file: '.github/workflows/ci.yml',
          form: 'workflow-step',
          line: 1,
          reason,
        }),
        node({
          file: 'a.sh',
          form: 'shell-script',
          name: 'a.sh',
          line: 1,
          command: 'node a.js',
          entry: 'a.js',
        }),
        unread({ file: 'compose.yml', form: 'compose', line: 1, reason }),
      ]);
    }),
);

// Breaks when a text that the parser or the walk cannot hold ends the run, or takes other starts
// with it. The parser refuses more than 10,000 levels by itself; below that, the walk ends its
// stack (zukhruf #11783). Each size is far from the depth where that starts: near it, the same
// text passes in one run and fails in the next.
const TOO_DEEP =
  'not in the language of the shell: nesting is deeper than 10000 levels';
const STACK_ENDED =
  'too long or too deep for the walk of the shell text: Maximum call stack size exceeded';
void test.each(
  [
    {
      shape: 'a chain of 20,000 commands',
      text: Array(20_000).fill('node x.js').join(' && '),
      reasons: {
        script: `${TOO_DEEP} (bash)`,
        // Compose runs no shell, so it is refused before its depth is.
        compose: '`command` is more than words, and Compose runs no shell',
        manifest: `${TOO_DEEP} (posix)`,
      },
    },
    {
      shape: '8,000 nested parentheses',
      text: `${'('.repeat(8000)}node x.js${')'.repeat(8000)}`,
      reasons: {
        script: STACK_ENDED,
        compose: STACK_ENDED,
        manifest: STACK_ENDED,
      },
    },
  ],
  ({ shape, text, reasons }) =>
    test(`${shape} is one unread row that names the reason, and stops no other start`, async (t) => {
      const rows = await readRows(t.signal, {
        'a.sh': `node a.js\n${text}\n`,
        'compose.yml': `services:\n  a:\n    command: ${text}\n  b:\n    command: node b.js\n`,
        'package.json': JSON.stringify({
          scripts: { a: text, b: 'node c.js' },
        }),
      });

      assert.deepEqual(
        rows.map(({ file, name, entry, reason }) => [
          file,
          name,
          entry ?? reason,
        ]),
        [
          ['a.sh', 'a.sh', reasons.script],
          ['compose.yml', 'a', reasons.compose],
          ['compose.yml', 'b', 'b.js'],
          ['package.json', 'a', reasons.manifest],
          ['package.json', 'b', 'c.js'],
        ],
      );
    }),
);

test('a compose string that is not in the language of the shell is unread, not fatal', async (t) => {
  const rows = await readRows(t.signal, {
    'compose.yml': `services:\n  a:\n    command: node 'a\n`,
  });

  assert.deepEqual(rows, [
    unread({
      file: 'compose.yml',
      form: 'compose',
      name: 'a',
      line: 3,
      command: "node 'a",
      reason: '`command` is more than words, and Compose runs no shell',
    }),
  ]);
});

// Breaks when git's entry for a folder or a link is taken for a file that cannot be read.
test('a submodule and a link to itself hold no text, so they give no row and stop no other file', async (t) => {
  const rows = await readRows(
    t.signal,
    { 'a.sh': 'node a.js\n', 'package.json': '{}' },
    {
      links: { 'loop.sh': 'loop.sh', 'loop.js': 'loop.js' },
      submodules: ['vendor/lib', 'vendor/chart.js', 'tsconfig.json'],
    },
  );

  assert.deepEqual(
    rows.map(({ file, kind }) => [file, kind]),
    [['a.sh', 'node']],
  );
});

test('a tracked symbolic link is not followed, so no text outside the repository is read', async (t) => {
  const rows = await readRows(
    t.signal,
    { 'a.sh': 'node a.js\n' },
    { links: { 'link.sh': 'a.sh' } },
  );

  assert.deepEqual(
    rows.map(({ file }) => file),
    ['a.sh'],
  );
});

// Breaks when a flag of a shape that the reader does not know gives rows with a wrong entry.
void test.each(
  [
    {
      entry: { kind: 'flag', value: 'maybe' },
      says: 'has the value "maybe", not true, "optional" or "unknown"',
    },
    {
      entry: { kind: 'flag', aliases: '-x' },
      says: 'has aliases that are not a list of strings',
    },
    {
      entry: { kind: 'method' },
      says: 'has the kind "method", not flag or env',
    },
    { entry: null, says: 'is not an object' },
  ],
  ({ entry, says }) =>
    test(`a surface whose flag ${says} stops the run and names the flag`, async (t) => {
      await using dir = await new TemporaryFiles().directory('starts-');
      const repo = join(dir.path, 'repo');
      await repoWith(repo, scripts({ a: 'node x.js' }));

      const { status, stderr, json } = await scan(t.signal, dir.path, repo, {
        apis: { 'cli:--odd': entry },
      });

      assert.deepEqual(
        { status, stderr, json },
        {
          status: 2,
          stderr: `inventory: the surface entry cli:--odd ${says}\n`,
          json: null,
        },
      );
    }),
);
