import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, constants as osConstants } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { TemporaryFiles, isErrno } from '@zukhruf/fs';
import { suite, test } from '@zukhruf/parameterized-test';
import { waitFor } from '@zukhruf/testing/async';

import { staleFiles } from '@agent-plugin/coding-bundle';

import { options } from '../build.mjs';

// The tests run the source, so a mutation proof of it reaches the processes
// they start; the last two tests guard the committed bundle the skill ships.
const mutateScript = fileURLToPath(
  new URL('./src/mutate.mjs', import.meta.url),
);
const evidenceReporter = fileURLToPath(
  new URL('./node-evidence.mjs', import.meta.url),
);
const vitestRunner = fileURLToPath(
  new URL('./vitest-run.mjs', import.meta.url),
);

function nodeTests(args, reporter = 'spec') {
  return [
    process.execPath,
    '--test',
    `--test-reporter=${reporter}`,
    `--test-reporter=${evidenceReporter}`,
    '--test-reporter-destination=stdout',
    '--test-reporter-destination=stdout',
    ...args,
  ];
}

// No user git config, and no NODE_TEST_CONTEXT from this runner leaking into
// the `node --test` that mutate spawns. A mutation proof of this suite carries
// its mutant in NODE_OPTIONS; it passes through, so the mutant reaches the
// mutate.mjs and type-check.mjs that each test starts.
function cleanEnv(root) {
  const proof =
    process.env.NODE_OPTIONS === undefined
      ? {}
      : { NODE_OPTIONS: process.env.NODE_OPTIONS };
  return {
    PATH: process.env.PATH,
    HOME: root,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    ...proof,
  };
}

// Kills the process whose pid a test wrote to `pidFile`, if it wrote one and
// the process still runs.
function killPidOf(pidFile) {
  try {
    process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL');
  } catch (error) {
    if (!isErrno(error, 'ENOENT') && !isErrno(error, 'ESRCH')) throw error;
  }
}

// A plain directory of files: an in-memory run needs no git repo.
function treeOf(root, files) {
  const tree = join(root, 'tree');
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(tree, path)), { recursive: true });
    writeFileSync(join(tree, path), content);
  }
  return tree;
}

// Async on purpose: a hung mutate must not block this runner's own timeout.
// The spec goes in on stdin, as a prover pipes it; `cwd` is wherever the
// prover's shell happens to be. Only a test about Docker lists the engine
// (listsDocker): the real one is shared, and each listing waits for it.
async function mutate(
  signal,
  root,
  spec,
  { cwd = root, env = {}, script = mutateScript, listsDocker = false } = {},
) {
  const child = spawn(process.execPath, [script], {
    cwd,
    env: { ...cleanEnv(root), ...env },
    signal,
    killSignal: 'SIGKILL',
  });
  child.stdin.end(
    JSON.stringify(listsDocker ? spec : { docker: false, ...spec }),
  );
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => (stdout += chunk));
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const [status] = await once(child, 'close');
  const lines = stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return {
    status,
    stderr,
    lines,
    of: (id) => lines.find((line) => line.id === id),
  };
}

const clampSource =
  'export function clamp(n) {\n  return Math.min(n, 10);\n}\n';
const clampTest = [
  "import test from 'node:test';",
  "import assert from 'node:assert/strict';",
  "import { appendFileSync } from 'node:fs';",
  "import { clamp } from './clamp.mjs';",
  'if (process.env.RUNS_FILE) appendFileSync(process.env.RUNS_FILE, "run\\n");',
  "test('clamps to ten', async () => {",
  '  assert.equal(clamp(42), 10);',
  '});',
  '',
].join('\n');

test('a run started inside the original tree, with the spec on stdin, reports on stdout and leaves no file in that tree', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tree = treeOf(root, {
    'apps/cli/src/clamp.mjs': clampSource,
    'apps/cli/src/clamp.test.mjs': clampTest,
  });
  const before = readdirSync(tree, { recursive: true }).sort();

  // Where a prover's shell is left when its `cd` to its scratch area fails.
  const { status, of } = await mutate(
    t.signal,
    root,
    {
      cwd: tree,
      command: nodeTests(['apps/cli/src/']),
      timeoutSeconds: 60,
      mutations: [
        {
          id: 'M1',
          claim: 'clamp caps at ten',
          edits: [
            { file: 'apps/cli/src/clamp.mjs', find: '10', replace: '11' },
          ],
        },
      ],
    },
    { cwd: join(tree, 'apps/cli/src') },
  );

  assert.equal(status, 0);
  assert.equal(of('M1').verdict, 'CAUGHT');
  assert.deepEqual(readdirSync(tree, { recursive: true }).sort(), before);
});

test('a spec file named as an argument is refused at once, without waiting on stdin', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
  });
  const specPath = join(root, 'spec.json');
  writeFileSync(
    specPath,
    JSON.stringify({
      cwd: tree,
      command: nodeTests(['src/']),
      docker: false,
      mutations: [],
    }),
  );

  // stdin stays open, like a terminal's: a mutate that read it would wait until killed.
  const child = spawn(process.execPath, [mutateScript, specPath], {
    cwd: root,
    env: cleanEnv(root),
    signal: t.signal,
    killSignal: 'SIGKILL',
  });
  await using cleanup = new AsyncDisposableStack();
  cleanup.defer(() => {
    child.kill('SIGKILL');
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => (stdout += chunk));
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const [status] = await once(child, 'close');

  assert.equal(status, 1);
  assert.match(
    stderr,
    /takes no arguments: pipe the spec to it as JSON on stdin/,
  );
  assert.equal(stdout, '');
});

test('a command that fails without any mutation is reported INVALID-BASELINE, and its mutations are skipped', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const needsEnv = [
    "import test from 'node:test';",
    "import { readFileSync } from 'node:fs';",
    "test('reads the token', async () => { readFileSync('.env', 'utf8'); });",
    '',
  ].join('\n');
  // No .env in the tree, so the test fails before any mutation.
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/token.test.mjs': needsEnv,
  });

  const { status, lines, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'M1',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  const baseline = lines.find((line) => line.kind === 'baseline');
  assert.equal(status, 0);
  assert.equal(baseline.verdict, 'INVALID-BASELINE');
  assert.equal(of('M1').verdict, 'SKIPPED');
  assert.equal(readFileSync(join(tree, 'src/clamp.mjs'), 'utf8'), clampSource);
});

test('a per-mutation command gets its own baseline, identical commands share one, and only the failing command skips its mutations', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const alreadyBroken =
    "import test from 'node:test';\ntest('was red before', async () => { throw new Error('red'); });\n";
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
    'src/broken.test.mjs': alreadyBroken,
  });
  const runs = join(root, 'runs.log');
  const clampOnly = nodeTests(['src/clamp.test.mjs']);
  const brokenOnly = nodeTests(['src/broken.test.mjs']);
  const lift = { file: 'src/clamp.mjs', find: '10', replace: '11' };

  const { lines, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: clampOnly,
    env: { RUNS_FILE: runs },
    timeoutSeconds: 60,
    mutations: [
      { id: 'top', claim: 'clamp caps at ten', edits: [lift] },
      {
        id: 'narrowed-red',
        claim: 'clamp caps at ten',
        edits: [lift],
        command: brokenOnly,
      },
      {
        id: 'same-as-top',
        claim: 'clamp caps at ten',
        edits: [lift],
        command: clampOnly,
      },
    ],
  });

  const baselines = lines.filter((line) => line.kind === 'baseline');
  assert.deepEqual(
    baselines.map((line) => [line.command.at(-1), line.verdict]),
    [
      ['src/clamp.test.mjs', 'PASS'],
      ['src/broken.test.mjs', 'INVALID-BASELINE'],
    ],
  );
  assert.equal(of('top').verdict, 'CAUGHT');
  assert.equal(of('narrowed-red').verdict, 'SKIPPED');
  assert.equal(of('same-as-top').verdict, 'CAUGHT');
  assert.equal(
    readFileSync(runs, 'utf8'),
    'run\nrun\nrun\n',
    'one baseline plus two mutation runs',
  );
  assert.deepEqual(lines.at(-1), {
    kind: 'summary',
    counts: { CAUGHT: 2, SKIPPED: 1 },
    invalidByOutside: 0,
    confirmingRuns: 0,
  });
});

test('a mutation that makes the test hang is reported TIMEOUT and its whole process group is killed, even a grandchild that ignores SIGTERM', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const pidFile = join(root, 'grandchild.pid');
  await using cleanup = new AsyncDisposableStack();
  cleanup.defer(() => killPidOf(pidFile));
  const hangTest = [
    "import test from 'node:test';",
    "import { spawn } from 'node:child_process';",
    "import { writeFileSync } from 'node:fs';",
    "import { hang } from './flag.mjs';",
    "test('finishes', async () => {",
    '  if (!hang) return;',
    "  const stubborn = spawn(process.execPath, ['-e', \"process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)\"], { stdio: 'ignore' });",
    `  writeFileSync(${JSON.stringify(pidFile)}, String(stubborn.pid));`,
    '  await new Promise(() => {});',
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/flag.mjs': 'export const hang = false;\n',
    'src/hang.test.mjs': hangTest,
  });
  const { of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    timeoutSeconds: 3,
    mutations: [
      {
        id: 'H1',
        claim: 'the test finishes',
        edits: [{ file: 'src/flag.mjs', find: 'false', replace: 'true' }],
      },
    ],
  });

  const grandchild = Number(readFileSync(pidFile, 'utf8'));
  assert.equal(of('H1').verdict, 'TIMEOUT');
  assert.ok(
    of('H1').killedPids.includes(grandchild),
    `killed ${of('H1').killedPids}, grandchild ${grandchild}`,
  );
  // A killed process stays a zombie until it is reaped, so the kill takes effect a moment later.
  await waitFor(
    () => assert.throws(() => process.kill(grandchild, 0), { code: 'ESRCH' }),
    { signal: t.signal },
  );
  assert.equal(
    readFileSync(join(tree, 'src/flag.mjs'), 'utf8'),
    'export const hang = false;\n',
  );
});

// macOS answers EPERM to kill(-pgid) when every member of the group is a zombie
// that nobody has reaped. Mutate reads the group with a synchronous ps at the
// timeout, so a leader that exits during that read is such a zombie. The slow ps
// holds this window open; the race itself is real and only rarely this wide.
test('a test run that exits just as its timeout fires is reported TIMEOUT, and mutate leaves the file unchanged instead of crashing', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const slowPs = join(bin, 'ps');
  // The real ps, found on the parent's PATH, which does not hold this fake.
  writeFileSync(
    slowPs,
    `#!/bin/sh\nsleep 3\nPATH=${JSON.stringify(process.env.PATH)} exec ps "$@"\n`,
    { mode: 0o755 },
  );
  const lateTest = [
    "import test from 'node:test';",
    "import { setTimeout as wait } from 'node:timers/promises';",
    "import { delay } from './flag.mjs';",
    "test('finishes', async () => {",
    '  await wait(delay);',
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/flag.mjs': 'export const delay = 0;\n',
    'src/late.test.mjs': lateTest,
  });

  const { status, stderr, of } = await mutate(
    t.signal,
    root,
    {
      cwd: tree,
      command: nodeTests(['src/']),
      timeoutSeconds: 3,
      mutations: [
        {
          id: 'L1',
          claim: 'the test finishes at once',
          edits: [
            {
              file: 'src/flag.mjs',
              find: 'delay = 0',
              replace: 'delay = 3500',
            },
          ],
        },
      ],
    },
    { env: { PATH: `${bin}:${process.env.PATH}` } },
  );

  assert.doesNotMatch(stderr, /EPERM/);
  assert.equal(status, 0, stderr);
  assert.equal(of('L1')?.verdict, 'TIMEOUT');
  assert.equal(
    readFileSync(join(tree, 'src/flag.mjs'), 'utf8'),
    'export const delay = 0;\n',
  );
});

test('a mutation that breaks the import, or fails the run with no failing test, is reported INVALID rather than CAUGHT', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const check =
    "import { strict } from './src/flag.mjs';\nif (strict) process.exit(2);\n";
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
    'src/flag.mjs': 'export const strict = false;\n',
    'check.mjs': check,
  });

  const { of } = await mutate(t.signal, root, {
    cwd: tree,
    // Tests, then a second step, the way an nx target chains a build or lint.
    command: [
      'sh',
      '-c',
      `${nodeTests(['src/'])
        .map((arg) => `'${arg.replaceAll("'", "'\\''")}'`)
        .join(' ')} && "${process.execPath}" check.mjs`,
    ],
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'syntax',
        claim: 'clamp caps at ten',
        edits: [
          {
            file: 'src/clamp.mjs',
            find: 'Math.min(n, 10);',
            replace: 'Math.min(n, 10;',
          },
        ],
      },
      {
        id: 'no-failing-test',
        claim: 'the check passes',
        edits: [{ file: 'src/flag.mjs', find: 'false', replace: 'true' }],
      },
    ],
  });

  assert.equal(of('syntax').verdict, 'INVALID');
  assert.match(of('syntax').reason, /SyntaxError/);
  assert.equal(of('no-failing-test').verdict, 'INVALID');
  assert.equal(of('no-failing-test').tests.fail, 0);
  assert.match(of('no-failing-test').reason, /no test failed/);
});

test('a failing run with no test summary in its output is reported UNPARSED with an excerpt, not guessed', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // Like a target whose only reporter writes junit to a file: nothing on stdout.
  const quietRunner = [
    "import { strict } from './src/flag.mjs';",
    "import { spawnSync } from 'node:child_process';",
    "if (strict) { console.error('strict check refused the input'); process.exit(1); }",
    `process.exitCode = spawnSync(process.execPath, ${JSON.stringify(nodeTests(['src/clamp.test.mjs']).slice(1))}, { stdio: 'inherit' }).status;`,
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/flag.mjs': 'export const strict = false;\n',
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
    'run.mjs': quietRunner,
  });

  const { of } = await mutate(t.signal, root, {
    cwd: tree,
    command: [process.execPath, 'run.mjs'],
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'Q1',
        claim: 'the check passes',
        edits: [{ file: 'src/flag.mjs', find: 'false', replace: 'true' }],
      },
    ],
  });

  assert.equal(of('Q1').verdict, 'UNPARSED');
  assert.equal(of('Q1').tests, null);
  assert.match(of('Q1').excerpt, /strict check refused the input/);
});

test('a character split across two chunks of output stays whole in the excerpt', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // A euro sign is three bytes, and a pipe can end a chunk inside it.
  const splitRunner = [
    "import { strict } from './src/flag.mjs';",
    "import { spawnSync } from 'node:child_process';",
    "import { setTimeout as delay } from 'node:timers/promises';",
    'if (strict) {',
    '  process.stderr.write(Buffer.from([0xe2]));',
    '  await delay(200);',
    '  process.stderr.write(Buffer.from([0x82, 0xac]));',
    '  process.exit(1);',
    '}',
    `process.exitCode = spawnSync(process.execPath, ${JSON.stringify(nodeTests(['src/clamp.test.mjs']).slice(1))}, { stdio: 'inherit' }).status;`,
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/flag.mjs': 'export const strict = false;\n',
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
    'run.mjs': splitRunner,
  });

  const { of } = await mutate(t.signal, root, {
    cwd: tree,
    command: [process.execPath, 'run.mjs'],
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'S1',
        claim: 'the check passes',
        edits: [{ file: 'src/flag.mjs', find: 'false', replace: 'true' }],
      },
    ],
  });

  assert.match(of('S1').excerpt, /€/);
});

void test.each(/** @type {const} */ (['SIGTERM', 'SIGINT']), (signal) =>
  test(`${signal} to mutate in the middle of a run leaves the mutated file unchanged on disk`, async (t) => {
    await using dir = await new TemporaryFiles().directory('wt-mutate-');
    const root = dir.path;
    const pidFile = join(root, 'hung.pid');
    const hangTest = [
      "import test from 'node:test';",
      "import { writeFileSync } from 'node:fs';",
      "import { hang } from './flag.mjs';",
      "test('finishes', async () => {",
      '  if (!hang) return;',
      `  writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));`,
      '  await new Promise(() => {});',
      '});',
      '',
    ].join('\n');
    const tree = treeOf(root, {
      'src/flag.mjs': 'export const hang = false;\n',
      'src/hang.test.mjs': hangTest,
    });
    const child = spawn(process.execPath, [mutateScript], {
      cwd: root,
      env: cleanEnv(root),
      stdio: ['pipe', 'ignore', 'ignore'],
    });
    await using cleanup = new AsyncDisposableStack();
    cleanup.defer(() => {
      child.kill('SIGKILL');
    });
    child.stdin.end(
      JSON.stringify({
        cwd: tree,
        command: nodeTests(['src/']),
        docker: false,
        timeoutSeconds: 60,
        mutations: [
          {
            id: 'S1',
            claim: 'the test finishes',
            edits: [{ file: 'src/flag.mjs', find: 'false', replace: 'true' }],
          },
        ],
      }),
    );
    await waitFor(
      () => assert.ok(existsSync(pidFile), 'the mutated test never started'),
      { signal: t.signal },
    );

    child.kill(signal);
    const [code] = await once(child, 'close');

    // 128 + the signal's number is what the handler exits with once it has killed the running group.
    assert.equal(code, 128 + osConstants.signals[signal]);
    assert.equal(
      readFileSync(join(tree, 'src/flag.mjs'), 'utf8'),
      'export const hang = false;\n',
    );
    // A killed process stays a zombie until it is reaped, so the kill takes effect a moment later.
    await waitFor(
      () =>
        assert.throws(
          () => process.kill(Number(readFileSync(pidFile, 'utf8')), 0),
          { code: 'ESRCH' },
        ),
      { signal: t.signal },
    );
  }),
);

test('a command that forces colored output is still parsed, and a caught mutation is reported CAUGHT', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
  });

  const { of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    env: { FORCE_COLOR: '1' },
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'C1',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(of('C1').verdict, 'CAUGHT');
  assert.deepEqual(of('C1').tests, {
    run: 1,
    pass: 0,
    fail: 1,
    cancelled: 0,
    asserted: 1,
  });
});

test('a mutation the tests catch is reported CAUGHT with the failing assertion, from the spec cwd and env, and the file on disk keeps its original text', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tree = treeOf(root, {
    'packages/lib/src/clamp.mjs': clampSource,
    'packages/lib/src/clamp.test.mjs': clampTest,
  });
  const runs = join(root, 'runs.log');

  const { status, of } = await mutate(t.signal, root, {
    cwd: join(tree, 'packages/lib'),
    command: nodeTests(['src/']),
    env: { RUNS_FILE: runs },
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'M1',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('M1').verdict, 'CAUGHT');
  assert.equal(of('M1').claim, 'clamp caps at ten');
  assert.match(of('M1').excerpt, /11 !== 10/);
  assert.equal(
    readFileSync(runs, 'utf8'),
    'run\nrun\n',
    'the spec env reached the tests',
  );
  assert.equal(
    readFileSync(join(tree, 'packages/lib/src/clamp.mjs'), 'utf8'),
    clampSource,
  );
});

test('TAP reporter output gives the same verdict and counts as the spec reporter', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
  });

  const { of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/'], 'tap'),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'T1',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(of('T1').verdict, 'CAUGHT');
  assert.deepEqual(of('T1').tests, {
    run: 1,
    pass: 0,
    fail: 1,
    cancelled: 0,
    asserted: 1,
  });
});

test('the baseline reports how many tests the command ran, so a filter the target ignored shows up', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const other =
    "import test from 'node:test';\ntest('unrelated one', () => {});\ntest('unrelated two', () => {});\n";
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
    'src/other.test.mjs': other,
  });

  const { lines } = await mutate(t.signal, root, {
    cwd: tree,
    // The prover meant one test; a target that drops the filter runs all three.
    command: nodeTests(['src/']),
    timeoutSeconds: 60,
    mutations: [],
  });

  const baseline = lines.find((line) => line.kind === 'baseline');
  assert.equal(baseline.verdict, 'PASS');
  assert.deepEqual(baseline.tests, {
    run: 3,
    pass: 3,
    fail: 0,
    cancelled: 0,
    asserted: 0,
  });
});

test("a mutation that makes a test outlast node:test's own --test-timeout is CAUGHT, though node counts it cancelled, not failed", async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const hangTest = [
    "import test from 'node:test';",
    "import { hang } from './flag.mjs';",
    "test('finishes', async () => { if (hang) await new Promise(() => {}); });",
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/flag.mjs': 'export const hang = false;\n',
    'src/hang.test.mjs': hangTest,
  });

  const { of } = await mutate(t.signal, root, {
    cwd: tree,
    // The target's own per-test timeout fires long before mutate's.
    command: nodeTests(['--test-timeout=1000', 'src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'X1',
        claim: 'the test finishes',
        edits: [{ file: 'src/flag.mjs', find: 'false', replace: 'true' }],
      },
    ],
  });

  assert.equal(of('X1').verdict, 'CAUGHT');
  assert.deepEqual(of('X1').tests, {
    run: 1,
    pass: 0,
    fail: 0,
    cancelled: 1,
    asserted: 0,
  });
});

test('a command that itself ignores SIGTERM is still killed after the grace period and reported TIMEOUT', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const pidFile = join(root, 'leader.pid');
  await using cleanup = new AsyncDisposableStack();
  cleanup.defer(() => killPidOf(pidFile));
  // Like a runner that traps SIGTERM for a shutdown that never finishes.
  const stubbornRunner = [
    "import { writeFileSync } from 'node:fs';",
    "import { hang } from './src/flag.mjs';",
    "import { spawnSync } from 'node:child_process';",
    `if (!hang) process.exit(spawnSync(process.execPath, ${JSON.stringify(nodeTests(['src/clamp.test.mjs']).slice(1))}, { stdio: 'inherit' }).status);`,
    'if (hang) {',
    "  process.on('SIGTERM', () => {});",
    `  writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));`,
    '  setInterval(() => {}, 1000);',
    '}',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/flag.mjs': 'export const hang = false;\n',
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
    'run.mjs': stubbornRunner,
  });

  const { of } = await mutate(t.signal, root, {
    cwd: tree,
    command: [process.execPath, 'run.mjs'],
    timeoutSeconds: 2,
    mutations: [
      {
        id: 'K1',
        claim: 'the run finishes',
        edits: [{ file: 'src/flag.mjs', find: 'false', replace: 'true' }],
      },
    ],
  });

  const leader = Number(readFileSync(pidFile, 'utf8'));
  assert.equal(of('K1').verdict, 'TIMEOUT');
  assert.ok(
    of('K1').killedPids.includes(leader),
    `killed ${of('K1').killedPids}, leader ${leader}`,
  );
  // A killed process stays a zombie until it is reaped, so the kill takes effect a moment later.
  await waitFor(
    () => assert.throws(() => process.kill(leader, 0), { code: 'ESRCH' }),
    { signal: t.signal },
  );
});

// A real APFS volume of a few MB, so a full disk is the volume's own, not faked.
function mountTinyVolume(root, megabytes) {
  const image = join(root, 'tiny.dmg');
  const mountpoint = join(root, 'tiny');
  execFileSync('hdiutil', [
    'create',
    '-size',
    `${megabytes}m`,
    '-fs',
    'APFS',
    '-volname',
    'wt',
    image,
    '-quiet',
  ]);
  execFileSync('hdiutil', [
    'attach',
    image,
    '-nobrowse',
    '-mountpoint',
    mountpoint,
    '-quiet',
  ]);
  return {
    mountpoint,
    [Symbol.dispose]: () =>
      execFileSync('hdiutil', ['detach', mountpoint, '-force', '-quiet']),
  };
}

test('a test that fails because a module is missing is INVALID, not CAUGHT', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
  });

  const { of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'missing-module',
        claim: 'clamp caps at ten',
        edits: [
          {
            file: 'src/clamp.mjs',
            find: 'export function',
            replace: "import './gone.mjs';\nexport function",
          },
        ],
      },
    ],
  });

  assert.equal(of('missing-module').verdict, 'INVALID');
  assert.match(
    of('missing-module').reason,
    /ERR_MODULE_NOT_FOUND|Cannot find module/,
  );
});

// A real full disk needs a volume of its own, and only macOS's hdiutil mounts one with no root.
test(
  'a test that fails because the disk is full is INVALID, not CAUGHT',
  {
    skip:
      process.platform !== 'darwin' &&
      'mounting a tiny volume needs root off macOS',
  },
  async (t) => {
    await using dir = await new TemporaryFiles().directory('wt-mutate-');
    const root = dir.path;
    using volume = mountTinyVolume(root, 8);
    const writesToDisk = [
      "import test from 'node:test';",
      "import { writeFileSync } from 'node:fs';",
      "import { size } from './size.mjs';",
      `test('saves the export', () => { writeFileSync(${JSON.stringify(join(volume.mountpoint, 'export.bin'))}, Buffer.alloc(size)); });`,
      '',
    ].join('\n');
    const tree = treeOf(root, {
      'src/size.mjs': 'export const size = 1024;\n',
      'src/export.test.mjs': writesToDisk,
    });

    const { of } = await mutate(t.signal, root, {
      cwd: tree,
      command: nodeTests(['src/']),
      timeoutSeconds: 60,
      mutations: [
        {
          id: 'disk-full',
          claim: 'the export is saved',
          edits: [
            { file: 'src/size.mjs', find: '1024', replace: '64 * 1024 * 1024' },
          ],
        },
      ],
    });

    assert.equal(of('disk-full').verdict, 'INVALID');
    assert.match(of('disk-full').reason, /ENOSPC/);
  },
);

test('an assertion that fails with ERR_MODULE_NOT_FOUND in its diff is CAUGHT, while a test that throws that error, or a file that cannot load beside a failing todo test, is INVALID', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // As a client test expects a lost connection whose cause is a module that
  // cannot load: the expected cause is printed in every failing diff.
  const loadsWorker = [
    'export async function load(path) {',
    '  try {',
    '    await import(path);',
    '    return { lost: false };',
    '  } catch (error) {',
    '    return { lost: true, cause: error.code };',
    '  }',
    '}',
    '',
  ].join('\n');
  const loadsWorkerTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { load } from './load.mjs';",
    "test('a worker that cannot load a module is lost', async () => {",
    "  assert.deepEqual(await load('./gone.mjs'), { lost: true, cause: 'ERR_MODULE_NOT_FOUND' });",
    '});',
    '',
  ].join('\n');
  // A todo test's failing assertion fails no run, so it says nothing about a mutant.
  const todoTest =
    "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('retries the load', { todo: true }, () => assert.fail('not yet'));\n";
  const tree = treeOf(root, {
    'src/load.mjs': loadsWorker,
    'src/load.test.mjs': loadsWorkerTest,
    'src/retry.test.mjs': todoTest,
  });

  const { of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'assertion',
        claim: 'a lost load is reported',
        edits: [
          {
            file: 'src/load.mjs',
            find: 'lost: true',
            replace: 'lost: false',
          },
        ],
      },
      {
        id: 'thrown',
        claim: 'a lost load is reported',
        edits: [
          {
            file: 'src/load.mjs',
            find: '  } catch (error) {\n',
            replace: '  } catch (error) {\n    throw error;\n',
          },
        ],
      },
      {
        id: 'unloadable',
        claim: 'a lost load is reported',
        edits: [
          {
            file: 'src/load.mjs',
            find: 'export async',
            replace: "import './gone.mjs';\nexport async",
          },
        ],
      },
    ],
  });

  assert.equal(of('assertion').verdict, 'CAUGHT');
  assert.match(of('assertion').excerpt, /ERR_MODULE_NOT_FOUND/);
  assert.equal(of('thrown').verdict, 'INVALID');
  assert.match(of('thrown').reason, /ERR_MODULE_NOT_FOUND/);
  assert.equal(of('unloadable').verdict, 'INVALID');
  assert.match(of('unloadable').reason, /ERR_MODULE_NOT_FOUND/);
});

test('a todo test that fails before any assertion on a missing module fails no run, so a mutation the passing test ignores is SURVIVED and one it catches is CAUGHT', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // As a known red test waits for its fix: node:test prints its failure and
  // counts nothing. A skipped test that would throw the same never runs.
  const withKnownRed = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { clamp } from './clamp.mjs';",
    "test('clamps to ten', () => assert.equal(clamp(42), 10));",
    "test('loads the plugin', { todo: '#4555' }, async () => { await import('./gone.mjs'); });",
    "test('loads the other plugin', { skip: 'not on this platform' }, async () => { await import('./gone.mjs'); });",
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/clamp.mjs': `// Caps a count.\n${clampSource}`,
    'src/clamp.test.mjs': withKnownRed,
  });

  const { lines, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'no-effect',
        claim: 'clamp caps at ten',
        edits: [
          {
            file: 'src/clamp.mjs',
            find: '// Caps a count.',
            replace: '// Caps a count, always.',
          },
        ],
      },
      {
        id: 'caught',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(lines.find((line) => line.kind === 'baseline').verdict, 'PASS');
  assert.equal(of('no-effect').verdict, 'SURVIVED', of('no-effect').reason);
  assert.match(of('no-effect').excerpt, /Cannot find module/);
  assert.equal(of('caught').verdict, 'CAUGHT', of('caught').reason);
});

test('a mutant that makes the counted test throw a TypeError is CAUGHT, though a todo test beside it fails on a missing module, and a mutation the test ignores is SURVIVED', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // The mutant breaks the test before its assertion; the known red test
  // prints 'Cannot find module' in the same run and fails nothing.
  const withKnownRed = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { clamp } from './clamp.mjs';",
    "test('clamps to ten', () => assert.equal(clamp(42), 10));",
    "test('loads the plugin', { todo: '#4555' }, async () => { await import('./gone.mjs'); });",
    '',
  ].join('\n');
  const limitedClamp =
    '// Caps a count.\nexport function clamp(n) {\n  const limits = { max: 10 };\n  return Math.min(n, limits.max);\n}\n';
  const tree = treeOf(root, {
    'src/clamp.mjs': limitedClamp,
    'src/clamp.test.mjs': withKnownRed,
  });

  const { of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'throws',
        claim: 'clamp caps at ten',
        edits: [
          {
            file: 'src/clamp.mjs',
            find: 'limits.max',
            replace: 'limits.cap.max',
          },
        ],
      },
      {
        id: 'no-effect',
        claim: 'clamp caps at ten',
        edits: [
          {
            file: 'src/clamp.mjs',
            find: '// Caps a count.',
            replace: '// Caps a count, always.',
          },
        ],
      },
    ],
  });

  assert.equal(of('throws').verdict, 'CAUGHT', of('throws').reason);
  assert.equal(of('throws').tests.asserted, 0);
  assert.match(of('throws').excerpt, /TypeError/);
  assert.match(of('throws').excerpt, /Cannot find module/);
  assert.equal(of('no-effect').verdict, 'SURVIVED', of('no-effect').reason);
});

test('an empty filtered Node run is rejected before any mutation is applied', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
    'src/unregistered.test.mjs':
      "import test from 'node:test'; if (false) test('not registered', () => {});\n",
    'src/skipped.test.mjs':
      "import test from 'node:test'; test.skip('not executed', () => {});\n",
    'src/todo.test.mjs':
      "import test from 'node:test'; test.todo('not implemented');\n",
  });
  const commands = [
    [
      process.execPath,
      '--test',
      '--test-name-pattern=does not match',
      'src/clamp.test.mjs',
    ],
    ...['spec', 'tap'].flatMap((reporter) => [
      nodeTests(
        ['--test-name-pattern=does not match', 'src/clamp.test.mjs'],
        reporter,
      ),
      nodeTests(['src/unregistered.test.mjs'], reporter),
      nodeTests(['src/skipped.test.mjs'], reporter),
      nodeTests(['src/todo.test.mjs'], reporter),
    ]),
  ];
  for (const command of commands) {
    const { status, lines, of } = await mutate(t.signal, root, {
      cwd: tree,
      command,
      mutations: [
        {
          id: 'empty',
          claim: 'clamp caps at ten',
          edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
        },
      ],
    });
    assert.equal(status, 0);
    const baseline = lines.find((line) => line.kind === 'baseline');
    assert.equal(baseline.verdict, 'INVALID-BASELINE');
    assert.match(baseline.reason, /test evidence|no named tests/i);
    if (command.includes(`--test-reporter=${evidenceReporter}`))
      assert.equal(baseline.tests.pass, 0);
    assert.equal(of('empty').verdict, 'SKIPPED');
    assert.equal(
      readFileSync(join(tree, 'src/clamp.mjs'), 'utf8'),
      clampSource,
    );
  }
});

void test.each(['spec', 'tap'], (reporter) =>
  test(`a mutation that removes the selected tests is INVALID and leaves its source unchanged on disk, with the ${reporter} reporter`, async (t) => {
    await using dir = await new TemporaryFiles().directory('wt-mutate-');
    const root = dir.path;
    const flag = 'export const enabled = true;\n';
    const selected = [
      "import test from 'node:test';",
      "import assert from 'node:assert/strict';",
      "import { enabled } from './flag.mjs';",
      "import { clamp } from './clamp.mjs';",
      "if (enabled) test('clamps to ten', () => assert.equal(clamp(42), 10));",
      '',
    ].join('\n');
    const tree = treeOf(root, {
      'src/flag.mjs': flag,
      'src/clamp.mjs': clampSource,
      'src/clamp.test.mjs': selected,
    });
    const { status, lines, of } = await mutate(t.signal, root, {
      cwd: tree,
      command: nodeTests(
        ['--test-name-pattern=^clamps to ten$', 'src/clamp.test.mjs'],
        reporter,
      ),
      mutations: [
        {
          id: 'disappeared',
          claim: 'the selected assertion must execute',
          edits: [{ file: 'src/flag.mjs', find: 'true', replace: 'false' }],
        },
      ],
    });
    assert.equal(status, 0);
    assert.equal(
      lines.find((line) => line.kind === 'baseline').verdict,
      'PASS',
    );
    assert.equal(of('disappeared').verdict, 'INVALID');
    assert.match(of('disappeared').reason, /no named tests executed/);
    assert.deepEqual(of('disappeared').tests, {
      run: 0,
      pass: 0,
      fail: 0,
      cancelled: 0,
      asserted: 0,
    });
    assert.equal(readFileSync(join(tree, 'src/flag.mjs'), 'utf8'), flag);
  }),
);

test('real named tests survive a project wrapper and file-like names without counting empty files', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const floored =
    'export function clamp(n) {\n  return Math.max(Math.min(n, 10), 0);\n}\n';
  const wrapper =
    "import { spawnSync } from 'node:child_process';\nprocess.exitCode = spawnSync(process.execPath, process.argv.slice(2), { stdio: 'inherit' }).status;\n";
  const tree = treeOf(root, {
    'run.mjs': wrapper,
    'src/clamp.mjs': floored,
    'src/clamp.test.mjs': clampTest.replace(
      "'clamps to ten'",
      "'src/clamp.test.mjs'",
    ),
    'src/other.test.mjs':
      "import test from 'node:test'; test('not selected', () => {});\n",
  });
  const { status, lines, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: [
      process.execPath,
      'run.mjs',
      ...nodeTests(['--test-name-pattern=^src/clamp', 'src/']).slice(1),
    ],
    mutations: [
      {
        id: 'caught',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.mjs', find: 'n, 10', replace: 'n, 11' }],
      },
      {
        id: 'survived',
        claim: 'clamp never goes below zero',
        edits: [{ file: 'src/clamp.mjs', find: ', 0)', replace: ', -5)' }],
      },
    ],
  });
  assert.equal(status, 0);
  const baseline = lines.find((line) => line.kind === 'baseline');
  assert.equal(baseline.verdict, 'PASS');
  assert.deepEqual(baseline.tests, {
    run: 1,
    pass: 1,
    fail: 0,
    cancelled: 0,
    asserted: 0,
  });
  assert.equal(of('caught').verdict, 'CAUGHT');
  assert.deepEqual(of('caught').tests, {
    run: 1,
    pass: 0,
    fail: 1,
    cancelled: 0,
    asserted: 1,
  });
  assert.match(of('caught').excerpt, /11 !== 10/);
  assert.equal(of('survived').verdict, 'SURVIVED');
  assert.deepEqual(of('survived').tests, {
    run: 1,
    pass: 1,
    fail: 0,
    cancelled: 0,
    asserted: 0,
  });
  assert.equal(readFileSync(join(tree, 'src/clamp.mjs'), 'utf8'), floored);
});

// Like Nx's --output-style=stream, Turborepo or `pnpm -r`: every line the tests
// print reaches mutate behind the project's name.
test('a runner that prefixes every output line with the project name still yields the evidence, and a caught mutation is CAUGHT', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const prefixing = [
    "import { spawn } from 'node:child_process';",
    "import { createInterface } from 'node:readline';",
    "const child = spawn(process.execPath, process.argv.slice(2), { stdio: ['ignore', 'pipe', 'pipe'] });",
    "for (const stream of [child.stdout, child.stderr]) createInterface({ input: stream }).on('line', (line) => console.log(`proj: ${line}`));",
    "child.on('close', (status) => (process.exitCode = status));",
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'run.mjs': prefixing,
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
  });

  const { status, lines, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: [process.execPath, 'run.mjs', ...nodeTests(['src/']).slice(1)],
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'P1',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  const baseline = lines.find((line) => line.kind === 'baseline');
  assert.equal(baseline.verdict, 'PASS');
  assert.deepEqual(baseline.tests, {
    run: 1,
    pass: 1,
    fail: 0,
    cancelled: 0,
    asserted: 0,
  });
  assert.equal(of('P1').verdict, 'CAUGHT');
  assert.deepEqual(of('P1').tests, {
    run: 1,
    pass: 0,
    fail: 1,
    cancelled: 0,
    asserted: 1,
  });
});

// --test-force-exit exits once the first reporter on a shared destination ends,
// so the evidence reporter must write its line before then.
test('a Node run with --test-force-exit still yields structured evidence beside the human reporter', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
  });

  const { status, lines, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['--test-force-exit', 'src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'F1',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  const baseline = lines.find((line) => line.kind === 'baseline');
  assert.equal(baseline.verdict, 'PASS');
  assert.deepEqual(baseline.tests, {
    run: 1,
    pass: 1,
    fail: 0,
    cancelled: 0,
    asserted: 0,
  });
  assert.equal(of('F1').verdict, 'CAUGHT');
  assert.deepEqual(of('F1').tests, {
    run: 1,
    pass: 0,
    fail: 1,
    cancelled: 0,
    asserted: 1,
  });
});

test('an in-memory mutation of a file that no test process loads is INVALID, not SURVIVED', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
    'src/unused.mjs': 'export const limit = 10;\n',
  });

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'U1',
        claim: 'the limit is ten',
        edits: [{ file: 'src/unused.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('U1').verdict, 'INVALID');
  assert.match(of('U1').reason, /never loaded/);
});

// Node's test runner process loads its --test-reporter modules and never runs
// an --import preload (Node 26.13.1, #6633, #6805), so no in-memory mutant
// reaches a reporter.
test('an in-memory mutation of a --test-reporter module of the command is INVALID, and its reason names the reporter and a route that reaches it', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
    'tools/marks.mjs':
      'export default async function* marks(source) {\n  for await (const event of source) if (event.type === "test:pass") yield "+";\n}\n',
  });

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: [
      ...nodeTests(['src/']).slice(0, 2),
      '--test-reporter=./tools/marks.mjs',
      '--test-reporter-destination=stdout',
      ...nodeTests(['src/']).slice(2),
    ],
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'R1',
        claim: 'a pass prints a mark',
        edits: [{ file: 'tools/marks.mjs', find: '"+"', replace: '"-"' }],
      },
      {
        id: 'R2',
        claim: 'a pass prints a mark',
        edits: [{ file: 'tools/marks.mjs', find: '"+"', replace: '"-"' }],
        command: [
          ...nodeTests(['src/']).slice(0, 2),
          '--test-reporter',
          './tools/marks.mjs',
          '--test-reporter-destination=stdout',
          ...nodeTests(['src/']).slice(2),
        ],
      },
    ],
  });

  assert.equal(status, 0);
  for (const id of ['R1', 'R2']) {
    assert.equal(of(id).verdict, 'INVALID');
    assert.match(
      of(id).reason,
      /tools\/marks\.mjs is a --test-reporter module of the command: Node's test runner process loads its reporters itself and never runs an --import preload, so no in-memory mutant reaches it there; prove it through a test that only imports it/,
    );
  }
});

// A test that runs a nested node --test, as mutate.test.mjs runs mutate.mjs with
// node-evidence.mjs as a reporter (#6805): the nested runner process loads its
// reporters without the preload, so a reporter ran the original there though
// the test's own import ran the mutant.
test('an in-memory mutation of a module that a nested test runner loads as a --test-reporter is INVALID naming the reporter, never SURVIVED, while a module the test only imports keeps its verdict', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const runsTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { execFile, execSync } from 'node:child_process';",
    "import { promisify } from 'node:util';",
    "import marks from './marks.mjs';",
    "import { label } from './label.mjs';",
    'const env = { ...process.env, NODE_TEST_CONTEXT: undefined };',
    "test('a nested run prints a mark per pass', async () => {",
    "  assert.equal(typeof marks, 'function');",
    "  assert.equal(typeof label, 'string');",
    "  const { stdout } = await promisify(execFile)(process.execPath, ['--test', '--test-reporter=./marks.mjs', '--test-reporter-destination=stdout', 'inner/one.mjs'], { cwd: 'src', env });",
    "  assert.equal(stdout, '+\\n');",
    '  const dotted = execSync(`"${process.execPath}" --test --test-reporter=./src/dots.mjs --test-reporter-destination=stdout src/inner/one.mjs`, { encoding: "utf8", env });',
    "  assert.equal(dotted, '.\\n');",
    '});',
    '',
  ].join('\n');
  const reporter = (mark) =>
    `export default async function* reporter(source) {\n  for await (const event of source) if (event.type === 'test:pass') yield '${mark}\\n';\n}\n`;
  const tree = treeOf(root, {
    'src/marks.mjs': reporter('+'),
    'src/dots.mjs': reporter('.'),
    'src/label.mjs': "export const label = 'inner';\n",
    'src/inner/one.mjs':
      "import test from 'node:test';\ntest('inner', () => {});\n",
    'src/runs.test.mjs': runsTest,
  });

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/runs.test.mjs']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'N1',
        claim: 'a nested pass prints a mark',
        edits: [{ file: 'src/marks.mjs', find: "'+", replace: "'-" }],
      },
      {
        id: 'N2',
        claim: 'a nested pass prints a dot',
        edits: [{ file: 'src/dots.mjs', find: "'.", replace: "'-" }],
      },
      {
        id: 'N3',
        claim: 'the label is inner',
        edits: [{ file: 'src/label.mjs', find: 'inner', replace: 'outer' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('N1').verdict, 'INVALID');
  assert.equal(of('N1').loadedBy, 1, "the test's import ran the mutant");
  assert.match(
    of('N1').reason,
    /^the tests passed, but src\/marks\.mjs is a --test-reporter module of a test runner that process \d+ \(thread 0\) started: Node's test runner process loads its reporters itself and never runs an --import preload/,
  );
  assert.equal(of('N2').verdict, 'INVALID');
  assert.match(
    of('N2').reason,
    /^mutant never loaded: src\/dots\.mjs is a --test-reporter module of a test runner that process \d+ \(thread 0\) started/,
  );
  assert.equal(of('N3').verdict, 'SURVIVED');
});

test('an in-memory mutation whose second edit does not match exactly once is APPLY-FAILED and its command never runs', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
    'src/limit.mjs': 'export const limit = 10;\nexport const floor = 10;\n',
  });
  const runs = join(root, 'runs.log');

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    env: { RUNS_FILE: runs },
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'A1',
        claim: 'clamp caps at the limit',
        edits: [
          { file: 'src/clamp.mjs', find: '10', replace: '11' },
          { file: 'src/limit.mjs', find: '10', replace: '11' },
        ],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('A1').verdict, 'APPLY-FAILED');
  assert.match(
    of('A1').reason,
    /edit 2 \(src\/limit\.mjs\): find matched 2 times/,
  );
  assert.equal(
    readFileSync(runs, 'utf8'),
    'run\n',
    'only the baseline ran, never the half-applied mutant',
  );
});

test('a mutated file that someone else edits during an in-memory run gets its verdict marked as drifted', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // Another session edits the file on disk while this run's tests are going.
  const peerEditsTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { appendFileSync } from 'node:fs';",
    "import { clamp } from './clamp.mjs';",
    "appendFileSync(new URL('./clamp.mjs', import.meta.url), '// edited by a peer\\n');",
    "test('clamps to ten', () => {",
    '  assert.equal(clamp(42), 10);',
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': peerEditsTest,
  });

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'D1',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('D1').verdict, 'CAUGHT', 'the verdict is still delivered');
  assert.equal(of('D1').drift, true);
});

test('an in-memory spec with a relative cwd is refused before any command runs', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
  });
  const runs = join(root, 'runs.log');

  // From a shell left in the tree, "src" would name a directory of the tree.
  const { status, stderr, lines } = await mutate(
    t.signal,
    root,
    {
      cwd: 'src',
      command: nodeTests(['.']),
      env: { RUNS_FILE: runs },
      timeoutSeconds: 60,
      mutations: [
        {
          id: 'R1',
          claim: 'clamp caps at ten',
          edits: [{ file: 'clamp.mjs', find: '10', replace: '11' }],
        },
      ],
    },
    { cwd: tree },
  );

  assert.equal(status, 1);
  assert.match(stderr, /"cwd" must be the absolute directory/);
  assert.deepEqual(lines, []);
  assert.equal(existsSync(runs), false, 'no baseline or mutation ran');
});

test('an in-memory mutation the tests catch is CAUGHT, while the file on disk, and a process outside the run, keep the original', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // While the run goes, record what another session sees: the file's text on
  // disk, and what a Node process started without this run's environment loads.
  const peerTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { execFileSync } from 'node:child_process';",
    "import { appendFileSync, readFileSync } from 'node:fs';",
    "import { clamp } from './clamp.mjs';",
    "const onDisk = readFileSync(new URL('./clamp.mjs', import.meta.url), 'utf8');",
    "const peer = execFileSync(process.execPath, ['--input-type=module', '-e', \"import('./clamp.mjs').then((m) => console.log(m.clamp(42)))\"],",
    "  { cwd: import.meta.dirname, env: { PATH: process.env.PATH }, encoding: 'utf8' }).trim();",
    "appendFileSync(process.env.SEEN_FILE, JSON.stringify({ onDisk, peer }) + '\\n');",
    "test('clamps to ten', () => {",
    '  assert.equal(clamp(42), 10);',
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': peerTest,
  });
  const seen = join(root, 'seen.log');

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    env: { SEEN_FILE: seen },
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'M1',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('M1').verdict, 'CAUGHT');
  assert.match(of('M1').excerpt, /11 !== 10/);
  assert.equal(of('M1').drift, false);
  assert.deepEqual(
    of('M1').outside.map(({ command }) => command),
    [
      `${process.execPath} --input-type=module -e import('./clamp.mjs').then((m) => console.log(m.clamp(42)))`,
    ],
    'the peer started without the carrier is listed, and the run stays CAUGHT',
  );
  const sightings = readFileSync(seen, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.equal(
    sightings.length,
    2,
    'the baseline and the mutant run each recorded what a peer sees',
  );
  for (const { onDisk, peer } of sightings) {
    assert.equal(onDisk, clampSource);
    assert.equal(peer, '10');
  }
  assert.equal(readFileSync(join(tree, 'src/clamp.mjs'), 'utf8'), clampSource);
});

test('an in-memory mutation the tests load but miss is SURVIVED', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // The test only checks a value above the cap, so lowering the floor goes unseen.
  const floored =
    'export function clamp(n) {\n  return Math.max(Math.min(n, 10), 0);\n}\n';
  const tree = treeOf(root, {
    'src/clamp.mjs': floored,
    'src/clamp.test.mjs': clampTest,
  });

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'F1',
        claim: 'clamp never goes below zero',
        edits: [{ file: 'src/clamp.mjs', find: ', 0)', replace: ', -5)' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('F1').verdict, 'SURVIVED');
  assert.equal(
    of('F1').loadedBy,
    1,
    'the mutant ran in the test process, so the survival is real',
  );
  assert.equal(readFileSync(join(tree, 'src/clamp.mjs'), 'utf8'), floored);
});

// The Docker engine of this test's environment (on Ezz's Mac: DOCKER_CONTEXT=devbox).
// The fixture's HOME is a temp folder, so the CLI's config folder is named.
const dockerEnv = {
  ...Object.fromEntries(
    ['DOCKER_CONTEXT', 'DOCKER_HOST']
      .filter((name) => process.env[name] !== undefined)
      .map((name) => [name, process.env[name]]),
  ),
  // The Docker CLI's own default config folder (docs.docker.com/reference/cli/docker/#environment-variables).
  DOCKER_CONFIG: process.env.DOCKER_CONFIG ?? join(homedir(), '.docker'),
};

// Other clients may use the same engine during the run (other sessions' suites
// on devbox), so each check reads only the objects this test made.
test("a mutant that breaks a test's Docker cleanup is reported with the container, volume and network it left on the run's engine, a clean baseline with none of them, and an object made before the run never", async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const label = `write-test-mutate=${randomUUID()}`;
  const docker = (...args) =>
    execFileSync('docker', args, {
      env: { ...process.env, ...dockerEnv },
      encoding: 'utf8',
    }).trim();
  // The only test that needs a Docker engine: pushes run every test (Ezz, 2026-12-04), and a
  // Mac often has Docker off. Asking the engine is the check; a stopped engine (non-zero exit)
  // or no docker CLI (ENOENT) skips, any other error fails.
  try {
    docker('version', '--format', '{{.Server.Version}}');
  } catch (error) {
    if (error.code !== 'ENOENT' && error.status === undefined) throw error;
    t.skip('no Docker engine answers');
    return;
  }
  try {
    const box = [
      "import { execFileSync } from 'node:child_process';",
      "import { appendFileSync } from 'node:fs';",
      "const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();",
      'export function withBox(fn) {',
      "  const container = docker('container', 'create', '--label', process.env.BOX_LABEL, 'alpine:3', 'true');",
      "  const volume = docker('volume', 'create', '--label', process.env.BOX_LABEL);",
      "  const network = docker('network', 'create', '--label', process.env.BOX_LABEL, `wt-${container.slice(0, 12)}`);",
      '  appendFileSync(process.env.BOX_IDS, `${JSON.stringify({ container, volume, network })}\\n`);',
      '  try {',
      '    return fn(container);',
      '  } finally {',
      "    docker('container', 'rm', '--force', container); docker('volume', 'rm', volume); docker('network', 'rm', network);",
      '  }',
      '}',
      '',
    ].join('\n');
    const boxTest = [
      "import test from 'node:test';",
      "import assert from 'node:assert/strict';",
      "import { withBox } from './box.mjs';",
      "test('withBox hands over the container id', () => {",
      '  assert.match(withBox((id) => id), /^[0-9a-f]{64}$/);',
      '});',
      '',
    ].join('\n');
    const tree = treeOf(root, {
      'src/box.mjs': box,
      'src/box.test.mjs': boxTest,
    });
    const ids = join(root, 'ids.jsonl');
    const earlier = docker('volume', 'create', '--label', label);

    const { status, lines, of } = await mutate(
      t.signal,
      root,
      {
        cwd: tree,
        command: nodeTests(['src/']),
        env: { BOX_LABEL: label, BOX_IDS: ids },
        timeoutSeconds: 120,
        mutations: [
          {
            id: 'D1',
            claim: 'withBox removes what it created',
            edits: [
              {
                file: 'src/box.mjs',
                find: "docker('container', 'rm', '--force', container); docker('volume', 'rm', volume); docker('network', 'rm', network);",
                replace: '',
              },
            ],
          },
        ],
      },
      { env: dockerEnv, listsDocker: true },
    );

    assert.equal(status, 0);
    const made = readFileSync(ids, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    const [, left] = made;
    const ours = new Set([earlier, ...made.flatMap(Object.values)]);
    const mine = ({ engine, leftovers }) => ({
      engine,
      leftovers: leftovers.filter((entry) => ours.has(entry.id ?? entry.name)),
    });
    const engine = docker(
      'context',
      'inspect',
      '--format',
      '{{.Endpoints.docker.Host}}',
    );
    const baseline = lines.find((line) => line.kind === 'baseline');
    assert.equal(baseline.verdict, 'PASS');
    assert.deepEqual(mine(baseline.docker), { engine, leftovers: [] });
    assert.equal(of('D1').verdict, 'SURVIVED');
    assert.deepEqual(mine(of('D1').docker), {
      engine,
      leftovers: [
        {
          type: 'container',
          id: left.container,
          name: docker(
            'container',
            'inspect',
            '--format',
            '{{.Name}}',
            left.container,
          ).slice(1),
          image: 'alpine:3',
        },
        { type: 'volume', name: left.volume },
        {
          type: 'network',
          id: left.network,
          name: `wt-${left.container.slice(0, 12)}`,
        },
      ],
    });
  } finally {
    const filter = `label=${label}`;
    const containers = docker(
      'container',
      'ls',
      '--all',
      '--quiet',
      '--filter',
      filter,
    )
      .split('\n')
      .filter(Boolean);
    if (containers.length) docker('container', 'rm', '--force', ...containers);
    const volumes = docker('volume', 'ls', '--quiet', '--filter', filter)
      .split('\n')
      .filter(Boolean);
    if (volumes.length) docker('volume', 'rm', ...volumes);
    const networks = docker('network', 'ls', '--quiet', '--filter', filter)
      .split('\n')
      .filter(Boolean);
    if (networks.length) docker('network', 'rm', ...networks);
  }
});

test("a Docker engine that does not answer within the spec's timeout is no engine: the run goes on, and its line has no docker report", async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
  });

  const { status, lines } = await mutate(
    t.signal,
    root,
    {
      cwd: tree,
      command: nodeTests(['src/']),
      // A TEST-NET-1 address: nothing there answers, so a connect waits.
      env: { DOCKER_HOST: 'tcp://192.0.2.1:2375' },
      timeoutSeconds: 3,
      mutations: [],
    },
    { listsDocker: true },
  );

  assert.equal(status, 0);
  const baseline = lines.find((line) => line.kind === 'baseline');
  assert.equal(baseline.verdict, 'PASS');
  assert.equal(Object.hasOwn(baseline, 'docker'), false);
});

test('a Docker call that ends by the signal of the timeout is no engine too: the run goes on, and its line has no docker report', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const bin = join(root, 'bin');
  mkdirSync(bin);
  // sleep catches no signal, so it ends with no exit code, as the Docker CLI does before it
  // installs its handlers.
  writeFileSync(join(bin, 'docker'), '#!/bin/sh\nexec sleep 60\n', {
    mode: 0o755,
  });
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
  });

  const { status, stderr, lines } = await mutate(
    t.signal,
    root,
    {
      cwd: tree,
      command: nodeTests(['src/']),
      timeoutSeconds: 3,
      mutations: [],
    },
    { env: { PATH: `${bin}:${process.env.PATH}` }, listsDocker: true },
  );

  assert.equal(status, 0, stderr);
  const baseline = lines.find((line) => line.kind === 'baseline');
  assert.equal(baseline.verdict, 'PASS');
  assert.equal(Object.hasOwn(baseline, 'docker'), false);
});

// #6887: a busy shared engine (sessions' reapers and test containers) lists
// over 1 MiB of containers, past execFile's default maxBuffer, and the run
// aborted before its baseline.
// #7124: on a busy engine each listing takes 1-6 s, twice per run, for tests
// that never touch Docker. A spec says "docker": false to skip it.
test('a spec with "docker": false never lists the engine, and one without it does', async (t) => {
  await test.each(
    /** @type {const} */ ([
      ['docker false', { docker: false }, false],
      ['docker absent', {}, true],
    ]),
    ([name, extra, listed]) =>
      t.test(name, async () => {
        await using dir = await new TemporaryFiles().directory('wt-mutate-');
        const root = dir.path;
        const bin = join(root, 'bin');
        mkdirSync(bin);
        const calls = join(root, 'docker-calls.log');
        writeFileSync(
          join(bin, 'docker'),
          `#!/bin/sh\necho "$@" >> '${calls}'\n[ "$1" = context ] && echo unix:///fake-engine.sock\nexit 0\n`,
          { mode: 0o755 },
        );
        const tree = treeOf(root, {
          'src/clamp.mjs': clampSource,
          'src/clamp.test.mjs': clampTest,
        });

        const { status, stderr, lines } = await mutate(
          t.signal,
          root,
          { cwd: tree, command: nodeTests(['src/']), mutations: [], ...extra },
          { env: { PATH: `${bin}:${process.env.PATH}` }, listsDocker: true },
        );

        assert.equal(status, 0, stderr);
        const baseline = lines.find((line) => line.kind === 'baseline');
        assert.equal(baseline.verdict, 'PASS');
        assert.equal(existsSync(calls), listed);
        assert.equal(Object.hasOwn(baseline, 'docker'), listed);
      }),
  );
});

test('a spec with "docker": true is a bad spec, exit 1', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');

  const { status, stderr } = await mutate(t.signal, dir.path, {
    cwd: dir.path,
    command: ['true'],
    mutations: [],
    docker: true,
  });

  assert.equal(status, 1);
  assert.match(stderr, /"docker" is false to skip/);
});

test('an engine that lists over 1 MiB of containers is read whole: the run goes on and reports no leftovers', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const containers = `for (let i = 0; i < 30000; i++) console.log(JSON.stringify({ ID: 'c' + i, Names: 'box-' + i, Image: 'alpine:3' }))`;
  writeFileSync(
    join(bin, 'docker'),
    [
      '#!/bin/sh',
      'case "$1" in',
      '  context) echo unix:///fake-engine.sock ;;',
      `  container) exec '${process.execPath}' -e ${JSON.stringify(containers)} ;;`,
      'esac',
      '',
    ].join('\n'),
    { mode: 0o755 },
  );
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
  });

  const { status, stderr, lines } = await mutate(
    t.signal,
    root,
    { cwd: tree, command: nodeTests(['src/']), mutations: [] },
    { env: { PATH: `${bin}:${process.env.PATH}` }, listsDocker: true },
  );

  assert.equal(status, 0, stderr);
  const baseline = lines.find((line) => line.kind === 'baseline');
  assert.equal(baseline.verdict, 'PASS');
  assert.deepEqual(baseline.docker, {
    engine: 'unix:///fake-engine.sock',
    leftovers: [],
  });
});

test('an in-memory mutation reaches a Node process the test spawns, as a CLI or server test does', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // Only the child loads clamp.mjs; the test process never imports it.
  const cliTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { execFileSync } from 'node:child_process';",
    "test('the cli clamps to ten', () => {",
    "  const out = execFileSync(process.execPath, ['--input-type=module', '-e', \"import('./clamp.mjs').then((m) => console.log(m.clamp(42)))\"],",
    "    { cwd: import.meta.dirname, encoding: 'utf8' });",
    "  assert.equal(out.trim(), '10');",
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/cli.test.mjs': cliTest,
  });

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'C1',
        claim: 'the cli clamps to ten',
        edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('C1').verdict, 'CAUGHT');
  assert.match(of('C1').excerpt, /'11' !== '10'/);
  assert.equal(of('C1').loadedBy, 1, 'the child loaded the mutant');
});

// A launcher that wraps its program in a long `sh -c` script, as
// @zukhruf/process's keeper does: the script runs the program after it.
const wrapperScript = `: ${'x'.repeat(200)}; exec "$@"`;

// A child that asks clamp.mjs for clamp(42), as the test writes it: async
// spawn, spawnSync, execFileSync or execSync with the env given, a spawn of
// it through wrapperScript, or a worker from a file with the options given.
const askChild = {
  wrapped: (env) => [
    "import { spawn } from 'node:child_process';",
    "import { once } from 'node:events';",
    'const ask = async () => {',
    `  const child = spawn('/bin/sh', ['-c', ${JSON.stringify(wrapperScript)}, 'wrapper', process.execPath, '--input-type=module', '-e', "import('./clamp.mjs').then((m) => console.log(m.clamp(42)))"],`,
    `    { cwd: import.meta.dirname, env: ${env} });`,
    "  let out = '';",
    "  child.stdout.setEncoding('utf8');",
    "  child.stdout.on('data', (chunk) => (out += chunk));",
    "  await once(child, 'close');",
    '  return out.trim();',
    '};',
  ],
  spawn: (env) => [
    "import { spawn } from 'node:child_process';",
    "import { once } from 'node:events';",
    'const ask = async () => {',
    "  const child = spawn(process.execPath, ['--input-type=module', '-e', \"import('./clamp.mjs').then((m) => console.log(m.clamp(42)))\"],",
    `    { cwd: import.meta.dirname, env: ${env} });`,
    "  let out = '';",
    "  child.stdout.setEncoding('utf8');",
    "  child.stdout.on('data', (chunk) => (out += chunk));",
    "  await once(child, 'close');",
    '  return out.trim();',
    '};',
  ],
  spawnSync: (env) => [
    "import { spawnSync } from 'node:child_process';",
    "const ask = async () => spawnSync(process.execPath, ['--input-type=module', '-e', \"import('./clamp.mjs').then((m) => console.log(m.clamp(42)))\"],",
    `  { cwd: import.meta.dirname, env: ${env}, encoding: 'utf8' }).stdout.trim();`,
  ],
  execFileSync: (env) => [
    "import { execFileSync } from 'node:child_process';",
    "const ask = async () => execFileSync(process.execPath, ['--input-type=module', '-e', \"import('./clamp.mjs').then((m) => console.log(m.clamp(42)))\"],",
    `  { cwd: import.meta.dirname, env: ${env}, encoding: 'utf8' }).trim();`,
  ],
  execSync: (env) => [
    "import { execSync } from 'node:child_process';",
    'const command = `"${process.execPath}" --input-type=module -e "import(\'./clamp.mjs\').then((m) => console.log(m.clamp(42)))"`;',
    `const ask = async () => execSync(command, { cwd: import.meta.dirname, env: ${env}, encoding: 'utf8' }).trim();`,
  ],
  worker: (options) => [
    "import { once } from 'node:events';",
    "import { Worker } from 'node:worker_threads';",
    `const ask = async () => String((await once(new Worker(new URL('./worker.mjs', import.meta.url), ${options}), 'message'))[0]);`,
  ],
};
const workerSource =
  "import { parentPort } from 'node:worker_threads';\nimport { clamp } from './clamp.mjs';\nparentPort.postMessage(clamp(42));\n";

// A test file whose test asserts only the child's answer; `alsoImports` loads
// clamp.mjs in the test process too, which then runs the mutant as well.
function childTest(launch, options, { alsoImports }) {
  return [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    ...(alsoImports ? ["import { clamp } from './clamp.mjs';"] : []),
    ...askChild[launch](options),
    "test('the child clamps to ten', async () => {",
    ...(alsoImports ? ['  assert.equal(clamp(3), 3);'] : []),
    "  assert.equal(await ask(), '10');",
    '});',
    '',
  ].join('\n');
}

// node --test hands each test file's process its --import flags in execArgv,
// and a worker inherits execArgv, so a worker with `env: {}` still runs the
// mutant (Node 26.13.1).
test('a child process or worker started with an env that keeps only NODE_OPTIONS runs the mutant, CAUGHT whether or not the test process loads the file too, and so does a worker that drops its env but inherits execArgv', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const keep = '{ NODE_OPTIONS: process.env.NODE_OPTIONS }';
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/worker.mjs': workerSource,
    'src/child-only.test.mjs': childTest('spawn', keep, {
      alsoImports: false,
    }),
    'src/both.test.mjs': childTest('spawn', keep, { alsoImports: true }),
    'src/spawn-sync.test.mjs': childTest('spawnSync', keep, {
      alsoImports: false,
    }),
    'src/worker.test.mjs': childTest('worker', `{ env: ${keep} }`, {
      alsoImports: false,
    }),
    'src/worker-exec-argv.test.mjs': childTest('worker', '{ env: {} }', {
      alsoImports: false,
    }),
  });
  const lift = { file: 'src/clamp.mjs', find: '10', replace: '11' };

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/child-only.test.mjs']),
    timeoutSeconds: 60,
    mutations: [
      { id: 'child-only', claim: 'the child clamps to ten', edits: [lift] },
      {
        id: 'both',
        claim: 'the child clamps to ten',
        edits: [lift],
        command: nodeTests(['src/both.test.mjs']),
      },
      {
        id: 'spawnSync',
        claim: 'the child clamps to ten',
        edits: [lift],
        command: nodeTests(['src/spawn-sync.test.mjs']),
      },
      {
        id: 'worker',
        claim: 'the worker clamps to ten',
        edits: [lift],
        command: nodeTests(['src/worker.test.mjs']),
      },
      {
        id: 'worker-exec-argv',
        claim: 'the worker clamps to ten',
        edits: [lift],
        command: nodeTests(['src/worker-exec-argv.test.mjs']),
      },
    ],
  });

  assert.equal(status, 0);
  for (const [id, loadedBy] of [
    ['child-only', 1],
    ['both', 2],
    ['spawnSync', 1],
    ['worker', 1],
    ['worker-exec-argv', 1],
  ]) {
    assert.equal(of(id).verdict, 'CAUGHT', JSON.stringify(of(id)));
    assert.match(of(id).excerpt, /'11' !== '10'/);
    assert.equal(
      of(id).loadedBy,
      loadedBy,
      `${id}: the threads that ran the mutant`,
    );
    assert.equal(
      of(id).outside,
      undefined,
      `${id}: the launcher kept the carrier`,
    );
  }
});

// A test whose child, started with an env of PATH alone, runs `code`, which
// never loads clamp.mjs, and must print `expected`; then the test process
// asks clamp(3), which no change of the cap alters.
function curatedChildTest(code, expected) {
  return [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { spawn } from 'node:child_process';",
    "import { once } from 'node:events';",
    "import { clamp } from './clamp.mjs';",
    "test('the child answers, and clamp leaves a value below the cap', async () => {",
    `  const child = spawn(process.execPath, ['-e', ${JSON.stringify(code)}], { env: { PATH: process.env.PATH } });`,
    "  let out = '';",
    "  child.stdout.setEncoding('utf8');",
    "  child.stdout.on('data', (chunk) => (out += chunk));",
    "  await once(child, 'close');",
    `  assert.equal(out.trim(), ${JSON.stringify(expected)});`,
    '  assert.equal(clamp(3), 3);',
    '});',
    '',
  ].join('\n');
}

test('a passing run with an outside launch is SURVIVED when its confirming run, which gives the launch the carrier, still passes; INVALID naming the confirming run when that run fails or times out; a failing run is never confirmed; and the summary counts the confirming runs', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const harmless = 'console.log(1)';
  const exactEnv =
    "console.log(process.env.NODE_OPTIONS === undefined ? 'none' : 'carrier')";
  const hangs =
    "if (process.env.NODE_OPTIONS) setInterval(() => {}, 1000); else console.log('none')";
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/harmless.test.mjs': curatedChildTest(harmless, '1'),
    'src/exact-env.test.mjs': curatedChildTest(exactEnv, 'none'),
    'src/hangs.test.mjs': curatedChildTest(hangs, 'none'),
  });
  const lift = { file: 'src/clamp.mjs', find: '10', replace: '11' };

  const { status, of, lines } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/harmless.test.mjs']),
    timeoutSeconds: 10,
    mutations: [
      { id: 'harmless', claim: 'clamp caps at ten', edits: [lift] },
      {
        id: 'caught',
        claim: 'clamp leaves a value below the cap',
        edits: [
          {
            file: 'src/clamp.mjs',
            find: 'Math.min(n, 10)',
            replace: 'Math.min(n, 1)',
          },
        ],
      },
      {
        id: 'exact-env',
        claim: 'clamp caps at ten',
        edits: [lift],
        command: nodeTests(['src/exact-env.test.mjs']),
      },
      {
        id: 'hangs',
        claim: 'clamp caps at ten',
        edits: [lift],
        command: nodeTests(['src/hangs.test.mjs']),
      },
    ],
  });

  assert.equal(status, 0);
  const launch = (code) => [`${process.execPath} -e ${code}`];
  assert.equal(
    of('harmless').verdict,
    'SURVIVED',
    JSON.stringify(of('harmless')),
  );
  assert.deepEqual(
    of('harmless').outside.map(({ command }) => command),
    launch(harmless),
  );
  assert.equal(
    of('harmless').confirming.verdict,
    'SURVIVED',
    'the confirming run proved the outside launch did not matter',
  );
  assert.equal(of('harmless').confirming.injected, 1);
  assert.equal(of('caught').verdict, 'CAUGHT', JSON.stringify(of('caught')));
  assert.deepEqual(
    of('caught').outside.map(({ command }) => command),
    launch(harmless),
  );
  assert.equal(
    of('caught').confirming,
    undefined,
    'a failing run is not confirmed',
  );
  // The child printed 'none' in the main run, so the main run never gave it the carrier.
  assert.equal(
    of('exact-env').verdict,
    'INVALID',
    JSON.stringify(of('exact-env')),
  );
  assert.match(
    of('exact-env').reason,
    /the confirming run, which gave those launches the carrier, failed/,
  );
  assert.equal(of('exact-env').confirming.verdict, 'CAUGHT');
  assert.match(of('exact-env').confirming.excerpt, /'carrier' !== 'none'/);
  assert.deepEqual(
    of('exact-env').outside.map(({ command }) => command),
    launch(exactEnv),
  );
  assert.equal(of('hangs').verdict, 'INVALID', JSON.stringify(of('hangs')));
  assert.match(
    of('hangs').reason,
    /the confirming run, which gave those launches the carrier, was TIMEOUT/,
  );
  assert.equal(of('hangs').confirming.verdict, 'TIMEOUT');
  assert.deepEqual(lines.at(-1), {
    kind: 'summary',
    counts: { SURVIVED: 1, CAUGHT: 1, INVALID: 2 },
    invalidByOutside: 1,
    confirmingRuns: 3,
  });
});

test('a passing run whose child process or worker started with an env that drops NODE_OPTIONS is INVALID when its confirming run, which gives that launch the carrier, catches the mutant, listing the launch under outside, and the summary counts only those runs', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const drop = '{ PATH: process.env.PATH }';
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/unused.mjs': clampSource,
    'src/worker.mjs': workerSource,
    'src/spawn.test.mjs': childTest('spawn', drop, { alsoImports: true }),
    'src/spawn-sync.test.mjs': childTest('spawnSync', drop, {
      alsoImports: true,
    }),
    'src/exec-file-sync.test.mjs': childTest('execFileSync', drop, {
      alsoImports: true,
    }),
    'src/exec-sync.test.mjs': childTest('execSync', drop, {
      alsoImports: true,
    }),
    'src/wrapped.test.mjs': childTest('wrapped', drop, { alsoImports: true }),
    'src/joined.test.mjs': childTest(
      'spawn',
      "{ PATH: process.env.PATH, NODE_OPTIONS: '--no-warnings' }",
      { alsoImports: true },
    ),
    'src/worker.test.mjs': childTest('worker', '{ env: {}, execArgv: [] }', {
      alsoImports: true,
    }),
    'src/clamp.test.mjs': clampTest,
  });
  const lift = { file: 'src/clamp.mjs', find: '10', replace: '11' };

  const { status, of, lines } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/spawn.test.mjs']),
    timeoutSeconds: 60,
    mutations: [
      { id: 'spawn', claim: 'the child clamps to ten', edits: [lift] },
      {
        id: 'spawnSync',
        claim: 'the child clamps to ten',
        edits: [lift],
        command: nodeTests(['src/spawn-sync.test.mjs']),
      },
      {
        id: 'execFileSync',
        claim: 'the child clamps to ten',
        edits: [lift],
        command: nodeTests(['src/exec-file-sync.test.mjs']),
      },
      {
        id: 'execSync',
        claim: 'the child clamps to ten',
        edits: [lift],
        command: nodeTests(['src/exec-sync.test.mjs']),
      },
      {
        id: 'wrapped',
        claim: 'the child clamps to ten',
        edits: [lift],
        command: nodeTests(['src/wrapped.test.mjs']),
      },
      // A launcher that keeps NODE_OPTIONS of its own, without the carrier.
      {
        id: 'joined',
        claim: 'the child clamps to ten',
        edits: [lift],
        command: nodeTests(['src/joined.test.mjs']),
      },
      {
        id: 'worker',
        claim: 'the worker clamps to ten',
        edits: [lift],
        command: nodeTests(['src/worker.test.mjs']),
      },
      // INVALID for another reason, in a run with no outside launch.
      {
        id: 'unloaded',
        claim: 'a file no test loads',
        edits: [{ file: 'src/unused.mjs', find: '10', replace: '11' }],
        command: nodeTests(['src/clamp.test.mjs']),
      },
    ],
  });

  assert.equal(status, 0);
  const child = `${process.execPath} --input-type=module -e import('./clamp.mjs').then((m) => console.log(m.clamp(42)))`;
  const shell = `"${process.execPath}" --input-type=module -e "import('./clamp.mjs').then((m) => console.log(m.clamp(42)))"`;
  const worker = `new Worker(${pathToFileURL(join(tree, 'src/worker.mjs')).href})`;
  // The long script is cut in its middle, so the program after it shows.
  const wrapped = `/bin/sh -c ${wrapperScript.slice(0, 100)}…${wrapperScript.slice(-80)} wrapper ${child}`;
  for (const [id, command] of [
    ['spawn', child],
    ['spawnSync', child],
    ['execFileSync', child],
    ['execSync', shell],
    ['wrapped', wrapped],
    ['joined', child],
    ['worker', worker],
  ]) {
    assert.equal(of(id).verdict, 'INVALID', JSON.stringify(of(id)));
    assert.equal(
      of(id).loadedBy,
      1,
      `${id}: the test process ran the mutant, and the child did not`,
    );
    assert.deepEqual(
      of(id).outside.map((launch) => launch.command),
      [command],
    );
    assert.match(of(id).reason, /drops NODE_OPTIONS/);
    assert.match(
      of(id).reason,
      /the confirming run, which gave those launches the carrier, failed/,
    );
    assert.equal(
      of(id).confirming.verdict,
      'CAUGHT',
      `${id}: ${JSON.stringify(of(id).confirming)}`,
    );
    assert.equal(
      of(id).confirming.injected,
      1,
      `${id}: the confirming run gave the one outside launch the carrier`,
    );
    assert.equal(
      of(id).confirming.loadedBy,
      2,
      `${id}: in the confirming run the child ran the mutant too`,
    );
  }
  assert.equal(
    of('unloaded').verdict,
    'INVALID',
    JSON.stringify(of('unloaded')),
  );
  assert.match(of('unloaded').reason, /never loaded/);
  assert.equal(of('unloaded').outside, undefined);
  assert.equal(of('unloaded').confirming, undefined);
  assert.equal(
    lines.at(-1).invalidByOutside,
    7,
    'the summary counts the runs that only outside launches made INVALID, not the unloaded one',
  );
  assert.equal(
    lines.at(-1).confirmingRuns,
    7,
    'a confirming run for each passing run with an outside launch',
  );
});

test('an in-memory mutation of a TypeScript source is applied before Node strips its types, and CAUGHT', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const clampTs =
    'export function clamp(n: number): number {\n  return Math.min(n, 10);\n}\n';
  const clampTsTest = clampTest.replace("'./clamp.mjs'", "'./clamp.ts'");
  const tree = treeOf(root, {
    'src/clamp.ts': clampTs,
    'src/clamp.test.ts': clampTsTest,
  });

  // The find holds type annotations, which exist only before stripping.
  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/clamp.test.ts']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'T1',
        claim: 'clamp caps at ten',
        edits: [
          {
            file: 'src/clamp.ts',
            find: 'n: number): number {\n  return Math.min(n, 10)',
            replace: 'n: number): number {\n  return Math.min(n, 11)',
          },
        ],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('T1').verdict, 'CAUGHT');
  assert.match(of('T1').excerpt, /11 !== 10/);
  assert.equal(readFileSync(join(tree, 'src/clamp.ts'), 'utf8'), clampTs);
});

test("an in-memory run keeps the spec's own NODE_OPTIONS, and the mutant still loads", async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const flagTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { appendFileSync } from 'node:fs';",
    "import { clamp } from './clamp.mjs';",
    "appendFileSync(process.env.SEEN_FILE, Error.stackTraceLimit + '\\n');",
    "test('clamps to ten', () => {",
    '  assert.equal(clamp(42), 10);',
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': flagTest,
  });
  const seen = join(root, 'seen.log');

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    env: { NODE_OPTIONS: '--stack-trace-limit=7', SEEN_FILE: seen },
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'N1',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('N1').verdict, 'CAUGHT');
  assert.equal(
    readFileSync(seen, 'utf8'),
    '7\n7\n',
    'the baseline and the mutant run both kept --stack-trace-limit=7',
  );
});

test('an in-memory mutation of a CommonJS module loaded with require() is CAUGHT', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const clampCjs = 'exports.clamp = (n) => Math.min(n, 10);\n';
  const clampCjsTest = [
    "const test = require('node:test');",
    "const assert = require('node:assert/strict');",
    "const { clamp } = require('./clamp.cjs');",
    "test('clamps to ten', () => {",
    '  assert.equal(clamp(42), 10);',
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/clamp.cjs': clampCjs,
    'src/clamp.test.cjs': clampCjsTest,
  });

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/clamp.test.cjs']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'J1',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.cjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('J1').verdict, 'CAUGHT');
  assert.match(of('J1').excerpt, /11 !== 10/);
});

test("an in-memory edit named through a dependency's node_modules link is CAUGHT", async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const appTest = clampTest.replace("'./clamp.mjs'", "'lib'");
  const tree = treeOf(root, {
    'packages/lib/package.json':
      '{ "name": "lib", "type": "module", "exports": "./dist/clamp.mjs" }\n',
    'packages/lib/dist/clamp.mjs': clampSource,
    'app/src/clamp.test.mjs': appTest,
  });
  mkdirSync(join(tree, 'app/node_modules'));
  symlinkSync('../../packages/lib', join(tree, 'app/node_modules/lib'));

  // The edit names the dependency through its link; Node loads its real path.
  const { status, of } = await mutate(t.signal, root, {
    cwd: join(tree, 'app'),
    command: nodeTests(['src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'L1',
        claim: 'clamp caps at ten',
        edits: [
          {
            file: 'node_modules/lib/dist/clamp.mjs',
            find: '10',
            replace: '11',
          },
        ],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('L1').verdict, 'CAUGHT');
  assert.match(of('L1').excerpt, /11 !== 10/);
});

test('an in-memory run keeps the NODE_OPTIONS mutate itself was started with, and the mutant still loads', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const flagTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { appendFileSync } from 'node:fs';",
    "import { clamp } from './clamp.mjs';",
    "appendFileSync(process.env.SEEN_FILE, Error.stackTraceLimit + '\\n');",
    "test('clamps to ten', () => {",
    '  assert.equal(clamp(42), 10);',
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': flagTest,
  });
  const seen = join(root, 'seen.log');

  // The prover's own shell carries the flag; the spec does not name it.
  const { status, of } = await mutate(
    t.signal,
    root,
    {
      cwd: tree,
      command: nodeTests(['src/']),
      env: { SEEN_FILE: seen },
      timeoutSeconds: 60,
      mutations: [
        {
          id: 'P1',
          claim: 'clamp caps at ten',
          edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
        },
      ],
    },
    { env: { NODE_OPTIONS: '--stack-trace-limit=7' } },
  );

  assert.equal(status, 0);
  assert.equal(of('P1').verdict, 'CAUGHT');
  assert.equal(
    readFileSync(seen, 'utf8'),
    '7\n7\n',
    'the baseline and the mutant run both kept --stack-trace-limit=7',
  );
});

test('a file that is rewritten after the check but before Node loads it is INVALID, not SURVIVED', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // On the mutant's run (the second), another session rewrites the line the
  // mutant edits, before the child process loads the file.
  const rewriteTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { execFileSync } from 'node:child_process';",
    "import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';",
    "appendFileSync(process.env.RUNS_FILE, 'run\\n');",
    "if (readFileSync(process.env.RUNS_FILE, 'utf8').split('\\n').filter(Boolean).length === 2) {",
    "  writeFileSync(new URL('./clamp.mjs', import.meta.url), 'export function clamp(n) {\\n  return Math.min(n, 12);\\n}\\n');",
    '}',
    "test('the cli clamps', () => {",
    "  const out = execFileSync(process.execPath, ['--input-type=module', '-e', \"import('./clamp.mjs').then((m) => console.log(m.clamp(42)))\"],",
    "    { cwd: import.meta.dirname, encoding: 'utf8' });",
    '  assert.ok(Number(out) <= 12);',
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/cli.test.mjs': rewriteTest,
  });

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    env: { RUNS_FILE: join(root, 'runs.log') },
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'W1',
        claim: 'the cli clamps to ten',
        edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('W1').verdict, 'INVALID');
  assert.match(
    of('W1').reason,
    /does not match exactly once in the source Node loaded/,
  );
});

test('an in-memory mutation that makes the test hang is reported TIMEOUT and its process group is killed', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const hangTest = [
    "import test from 'node:test';",
    "import { hang } from './flag.mjs';",
    "test('finishes', async () => {",
    '  if (hang) await new Promise(() => {});',
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/flag.mjs': 'export const hang = false;\n',
    'src/hang.test.mjs': hangTest,
  });

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    timeoutSeconds: 3,
    mutations: [
      {
        id: 'H1',
        claim: 'the test finishes',
        edits: [{ file: 'src/flag.mjs', find: 'false', replace: 'true' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('H1').verdict, 'TIMEOUT');
  assert.ok(
    of('H1').killedPids.length > 0,
    'the hung run had processes to kill',
  );
});

// The tsx this skill's package.json pins (the root install of the workspaces
// places it), linked into a fixture's node_modules as a project has it.
const tsxPackage = dirname(
  fileURLToPath(import.meta.resolve('tsx/package.json')),
);

function linkTsx(tree) {
  mkdirSync(join(tree, 'node_modules'), { recursive: true });
  symlinkSync(tsxPackage, join(tree, 'node_modules/tsx'));
}

const clampTypeScript =
  'export function clamp(n: number): number {\n  return Math.min(n, 10);\n}\n';

test('a child that registers tsx and imports a TypeScript file of a folder with no "type", as promptfoo loads an extension, makes the mutation INVALID, never SURVIVED', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // promptfoo runs import('tsx') and then imports the extension; tsx reads the .ts itself.
  const extensionTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { execFileSync } from 'node:child_process';",
    "test('the extension clamps to ten', () => {",
    "  const out = execFileSync(process.execPath, ['--input-type=module', '-e', \"await import('tsx'); const m = await import('./extension/clamp.ts'); console.log(m.clamp(42));\"],",
    "    { cwd: import.meta.dirname, encoding: 'utf8' });",
    "  assert.equal(out.trim(), '10');",
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'extension/clamp.ts': clampTypeScript,
    'extension.test.mjs': extensionTest,
  });
  linkTsx(tree);

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['extension.test.mjs']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'X1',
        claim: 'the extension clamps to ten',
        edits: [{ file: 'extension/clamp.ts', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('X1').verdict, 'INVALID', JSON.stringify(of('X1')));
  assert.match(
    of('X1').reason,
    /the hook did not serve a load of .*\/extension\/clamp\.ts/,
  );
});

test("a mutated file that a child requires through tsx's CommonJS hook, which reads the file itself, makes the mutation INVALID, never SURVIVED", async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // The test process loads the mutant; the child's tsx/cjs compiles the file on disk.
  const requireTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { execFileSync } from 'node:child_process';",
    "import { clamp } from './clamp.ts';",
    "test('clamp leaves small values, and the cli clamps to ten', () => {",
    '  assert.equal(clamp(3), 3);',
    "  const out = execFileSync(process.execPath, ['-e', \"require('tsx/cjs'); console.log(require('./clamp.ts').clamp(42));\"],",
    "    { cwd: import.meta.dirname, encoding: 'utf8' });",
    "  assert.equal(out.trim(), '10');",
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'package.json': '{ "type": "module" }\n',
    'src/clamp.ts': clampTypeScript,
    'src/clamp.test.mjs': requireTest,
  });
  linkTsx(tree);

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'C1',
        claim: 'the cli clamps to ten',
        edits: [{ file: 'src/clamp.ts', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('C1').verdict, 'INVALID', JSON.stringify(of('C1')));
  assert.match(
    of('C1').reason,
    /the hook did not serve a load of .*\/src\/clamp\.ts/,
  );
});

test('a child whose tsx/esm loader reads a TypeScript file of a folder with no "type" again makes the mutation INVALID, though the hook applied the mutant first', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // tsx's module loader calls on to the hook, then discards its source for its own build of the file.
  const esmTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { execFileSync } from 'node:child_process';",
    "test('the cli clamps to ten', () => {",
    "  const out = execFileSync(process.execPath, ['--import=tsx/esm', '--input-type=module', '-e', \"const m = await import('./lib/clamp.ts'); console.log(m.clamp(42));\"],",
    "    { cwd: import.meta.dirname, encoding: 'utf8' });",
    "  assert.equal(out.trim(), '10');",
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'lib/clamp.ts': clampTypeScript,
    'cli.test.mjs': esmTest,
  });
  linkTsx(tree);

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['cli.test.mjs']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'R1',
        claim: 'the cli clamps to ten',
        edits: [{ file: 'lib/clamp.ts', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('R1').verdict, 'INVALID', JSON.stringify(of('R1')));
  assert.match(
    of('R1').reason,
    /the hook did not serve a load of .*\/lib\/clamp\.ts/,
  );
});

test("an in-memory mutation of a file loaded through tsx's tsImport(), whose URL carries a query, is CAUGHT", async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const tsImportTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { tsImport } from 'tsx/esm/api';",
    "test('clamps to ten', async () => {",
    "  const { clamp } = await tsImport('./clamp.ts', import.meta.url);",
    '  assert.equal(clamp(42), 10);',
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'package.json': '{ "type": "module" }\n',
    'src/clamp.ts': clampTypeScript,
    'src/clamp.test.mjs': tsImportTest,
  });
  linkTsx(tree);

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/clamp.test.mjs']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'Q1',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.ts', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('Q1').verdict, 'CAUGHT', JSON.stringify(of('Q1')));
  assert.match(of('Q1').excerpt, /11 !== 10/);
});

test('an in-memory mutation of a CommonJS module that a require hook transforms on its way to the compiler, as @babel/register does through pirates, is CAUGHT', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  // pirates' addHook: wrap the old handler, and transform the code it hands to _compile.
  const transformTest = [
    "const test = require('node:test');",
    "const assert = require('node:assert/strict');",
    "const Module = require('node:module');",
    "const old = Module._extensions['.js'];",
    "Module._extensions['.js'] = function (module, filename) {",
    '  const compile = module._compile;',
    "  module._compile = function (code) { module._compile = compile; return module._compile('/* transformed */ ' + code, filename); };",
    '  old(module, filename);',
    '};',
    "const { clamp } = require('./clamp.cjs');",
    "test('clamps to ten', () => {",
    '  assert.equal(clamp(42), 10);',
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/clamp.cjs': 'exports.clamp = (n) => Math.min(n, 10);\n',
    'src/clamp.test.cjs': transformTest,
  });

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/clamp.test.cjs']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'P1',
        claim: 'clamp caps at ten',
        edits: [{ file: 'src/clamp.cjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('P1').verdict, 'CAUGHT', JSON.stringify(of('P1')));
  assert.match(of('P1').excerpt, /11 !== 10/);
});

test('an in-memory mutation reaches a worker that runs a script with eval: true, and loadedBy counts each thread', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const workerTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { once } from 'node:events';",
    "import { Worker } from 'node:worker_threads';",
    "import { clamp } from './clamp.mjs';",
    "test('a worker clamps to ten', async () => {",
    '  assert.equal(clamp(3), 3);',
    "  const source = `const { parentPort } = require('node:worker_threads'); parentPort.postMessage(require(${JSON.stringify(new URL('./clamp.mjs', import.meta.url).pathname)}).clamp(42));`;",
    '  const worker = new Worker(source, { eval: true });',
    "  const [value] = await once(worker, 'message');",
    '  assert.equal(value, 10);',
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/worker.test.mjs': workerTest,
  });

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'E1',
        claim: 'a worker clamps to ten',
        edits: [{ file: 'src/clamp.mjs', find: '10', replace: '11' }],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('E1').verdict, 'CAUGHT', JSON.stringify(of('E1')));
  assert.match(of('E1').excerpt, /11 !== 10/);
  assert.equal(
    of('E1').loadedBy,
    2,
    'the test thread and the worker thread each ran the mutant',
  );
});

test('an in-memory mutation reaches an eval worker of ES module syntax and a worker started from a file', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const esmEvalTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { once } from 'node:events';",
    "import { Worker } from 'node:worker_threads';",
    "test('an ES module eval worker clamps to ten', async () => {",
    "  const source = `import { parentPort } from 'node:worker_threads'; import { clamp } from ${JSON.stringify(new URL('./clamp.mjs', import.meta.url).href)}; parentPort.postMessage(clamp(42));`;",
    '  const worker = new Worker(source, { eval: true });',
    "  const [value] = await once(worker, 'message');",
    '  assert.equal(value, 10);',
    '});',
    '',
  ].join('\n');
  const fileWorkerTest = [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { once } from 'node:events';",
    "import { Worker } from 'node:worker_threads';",
    "test('a file worker clamps to ten', async () => {",
    "  const worker = new Worker(new URL('./worker.mjs', import.meta.url));",
    "  const [value] = await once(worker, 'message');",
    '  assert.equal(value, 10);',
    '});',
    '',
  ].join('\n');
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/worker.mjs':
      "import { parentPort } from 'node:worker_threads';\nimport { clamp } from './clamp.mjs';\nparentPort.postMessage(clamp(42));\n",
    'src/esm-eval.test.mjs': esmEvalTest,
    'src/file-worker.test.mjs': fileWorkerTest,
  });
  const lift = { file: 'src/clamp.mjs', find: '10', replace: '11' };

  const { status, of } = await mutate(t.signal, root, {
    cwd: tree,
    command: nodeTests(['src/esm-eval.test.mjs']),
    timeoutSeconds: 60,
    mutations: [
      {
        id: 'esm-eval',
        claim: 'an ES module eval worker clamps to ten',
        edits: [lift],
      },
      {
        id: 'file-worker',
        claim: 'a file worker clamps to ten',
        edits: [lift],
        command: nodeTests(['src/file-worker.test.mjs']),
      },
    ],
  });

  assert.equal(status, 0);
  for (const id of ['esm-eval', 'file-worker']) {
    assert.equal(of(id).verdict, 'CAUGHT', JSON.stringify(of(id)));
    assert.match(of(id).excerpt, /11 !== 10/);
    assert.equal(
      of(id).loadedBy,
      1,
      `${id}: only the worker thread loads the file`,
    );
  }
});

// A TypeScript project the way a user's repo looks to the type mode: its own
// compilers installed in its node_modules, as npm install specs, and a
// tsconfig that would emit.
function typeProject(root, files, compilers) {
  const project = treeOf(root, {
    'package.json':
      '{ "name": "fixture", "private": true, "type": "module" }\n',
    'tsconfig.json': `${JSON.stringify(
      {
        compilerOptions: {
          target: 'ESNext',
          module: 'NodeNext',
          strict: true,
          types: [],
          skipLibCheck: true,
          allowImportingTsExtensions: true,
          rewriteRelativeImportExtensions: true,
          composite: true,
          outDir: 'dist',
          tsBuildInfoFile: 'dist/tsconfig.tsbuildinfo',
        },
        include: ['src/**/*.ts'],
      },
      null,
      2,
    )}\n`,
    ...files,
  });
  execFileSync(
    'npm',
    [
      'install',
      ...compilers,
      '--no-save',
      '--no-package-lock',
      '--prefer-offline',
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
    ],
    {
      cwd: project,
      // npm's error text goes into the thrown error, not to the test output (#6691).
      stdio: 'pipe',
    },
  );
  return project;
}

// Every file of the project outside node_modules, with its bytes.
function filesOf(project) {
  return Object.fromEntries(
    readdirSync(project, { recursive: true, encoding: 'utf8' })
      .filter((path) => !path.startsWith('node_modules'))
      .sort()
      .map((path) => [
        path,
        statSync(join(project, path)).isDirectory()
          ? 'directory'
          : readFileSync(join(project, path)),
      ]),
  );
}

const pathSource = [
  'export type AbsolutePath = `/${string}`;',
  '',
  'export function isAbsolutePath(path: string): path is AbsolutePath {',
  "  return path.startsWith('/');",
  '}',
  '',
  "export const label = 'absolute';",
  '',
].join('\n');
const pathTypeTest = [
  "import { type AbsolutePath, isAbsolutePath } from './path.ts';",
  '',
  'export const narrow = (resolved: string): AbsolutePath => {',
  '  // @ts-expect-error a string is not known to begin with `/`.',
  '  const unchecked: AbsolutePath = resolved;',
  '  if (!isAbsolutePath(resolved)) throw new Error(`${unchecked} is relative`);',
  '  return resolved;',
  '};',
  '',
].join('\n');
const narrowLines = { file: 'src/path.test.ts', lines: [3, 8] };

test('a type mutation that leaves the @ts-expect-error unused is CAUGHT as TS2578 after a clean baseline, and no file of the project changes', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const project = typeProject(
    root,
    { 'src/path.ts': pathSource, 'src/path.test.ts': pathTypeTest },
    ['typescript@6'],
  );
  const before = filesOf(project);

  const { status, lines, of } = await mutate(t.signal, root, {
    cwd: project,
    typecheck: 'tsconfig.json',
    mutations: [
      {
        id: 'T1',
        claim: 'a plain string is not an AbsolutePath',
        edits: [
          {
            file: 'src/path.ts',
            find: 'AbsolutePath = `/${string}`',
            replace: 'AbsolutePath = string',
          },
        ],
        assertion: narrowLines,
      },
    ],
  });

  assert.equal(status, 0);
  const baseline = lines.find((line) => line.kind === 'baseline');
  assert.equal(baseline.verdict, 'PASS');
  assert.deepEqual(baseline.diagnostics, []);
  assert.equal(of('T1').verdict, 'CAUGHT');
  assert.deepEqual(
    of('T1').diagnostics.map(({ file, line, code }) => ({
      file,
      line,
      code,
    })),
    [{ file: join(project, 'src/path.test.ts'), line: 4, code: 2578 }],
  );
  assert.equal(of('T1').drift, false);
  assert.deepEqual(filesOf(project), before);
});

test('a type mutation that loosens a guard to boolean is CAUGHT by the error it causes on the asserting line', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const project = typeProject(
    root,
    { 'src/path.ts': pathSource, 'src/path.test.ts': pathTypeTest },
    ['typescript@6'],
  );

  const { status, of } = await mutate(t.signal, root, {
    cwd: project,
    typecheck: 'tsconfig.json',
    mutations: [
      {
        id: 'T2',
        claim: 'only isAbsolutePath narrows a string to an AbsolutePath',
        edits: [
          {
            file: 'src/path.ts',
            find: 'path is AbsolutePath',
            replace: 'boolean',
          },
        ],
        assertion: narrowLines,
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('T2').verdict, 'CAUGHT');
  assert.deepEqual(
    of('T2').diagnostics.map(({ line, code }) => ({ line, code })),
    [{ line: 7, code: 2322 }],
  );
});

test("a type mutation that breaks the mutated file's own syntax is INVALID, not CAUGHT", async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const project = typeProject(
    root,
    { 'src/path.ts': pathSource, 'src/path.test.ts': pathTypeTest },
    ['typescript@6'],
  );

  const { status, of } = await mutate(t.signal, root, {
    cwd: project,
    typecheck: 'tsconfig.json',
    mutations: [
      {
        id: 'T3',
        claim: 'only isAbsolutePath narrows a string to an AbsolutePath',
        edits: [
          {
            file: 'src/path.ts',
            find: "path.startsWith('/');",
            replace: "path.startsWith('/';",
          },
        ],
        assertion: narrowLines,
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('T3').verdict, 'INVALID');
  assert.match(
    of('T3').reason,
    /the mutant does not compile: src\/path\.ts:4 TS1005/,
  );
});

test('a type mutation the claimed lines do not see is SURVIVED', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const project = typeProject(
    root,
    { 'src/path.ts': pathSource, 'src/path.test.ts': pathTypeTest },
    ['typescript@6'],
  );

  const { status, of } = await mutate(t.signal, root, {
    cwd: project,
    typecheck: 'tsconfig.json',
    mutations: [
      {
        id: 'T4',
        claim: 'a plain string is not an AbsolutePath',
        edits: [
          {
            file: 'src/path.ts',
            find: "label = 'absolute'",
            replace: "label = 'relative'",
          },
        ],
        assertion: narrowLines,
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('T4').verdict, 'SURVIVED');
  assert.deepEqual(of('T4').diagnostics, []);
});

test('claimed lines that have a type error without any mutation are INVALID-BASELINE, and their mutations are SKIPPED', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const unusedDirective = pathTypeTest.replace(
    'const unchecked: AbsolutePath = resolved;',
    "const unchecked: AbsolutePath = '/a';",
  );
  const project = typeProject(
    root,
    { 'src/path.ts': pathSource, 'src/path.test.ts': unusedDirective },
    ['typescript@6'],
  );

  const { status, lines, of } = await mutate(t.signal, root, {
    cwd: project,
    typecheck: 'tsconfig.json',
    mutations: [
      {
        id: 'T5',
        claim: 'a plain string is not an AbsolutePath',
        edits: [
          {
            file: 'src/path.ts',
            find: 'AbsolutePath = `/${string}`',
            replace: 'AbsolutePath = string',
          },
        ],
        assertion: narrowLines,
      },
    ],
  });

  assert.equal(status, 0);
  const baseline = lines.find((line) => line.kind === 'baseline');
  assert.equal(baseline.verdict, 'INVALID-BASELINE');
  assert.deepEqual(
    baseline.diagnostics.map(({ line, code }) => ({ line, code })),
    [{ line: 4, code: 2578 }],
  );
  assert.equal(of('T5').verdict, 'SKIPPED');
});

test('a type mutation of a file outside the program of the tsconfig is INVALID, not SURVIVED', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const project = typeProject(
    root,
    {
      'src/path.ts': pathSource,
      'src/path.test.ts': pathTypeTest,
      'scripts/limit.ts': 'export const limit = 10;\n',
    },
    ['typescript@6'],
  );

  const { status, of } = await mutate(t.signal, root, {
    cwd: project,
    typecheck: 'tsconfig.json',
    mutations: [
      {
        id: 'T6',
        claim: 'a plain string is not an AbsolutePath',
        edits: [{ file: 'scripts/limit.ts', find: '10', replace: '11' }],
        assertion: narrowLines,
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('T6').verdict, 'INVALID');
  assert.match(
    of('T6').reason,
    /not in the program of .*tsconfig\.json: scripts\/limit\.ts/,
  );
});

// Each TypeScript 7 line the type mode checks with: TypeScript 7.1 moved the
// API from ./unstable/sync to ./sync and gave a snapshot a file layer (#6151).
const typescript7Lines = ['typescript@7.0', 'typescript@7.1.0-beta'];

// The setup of a repo whose typecheck runs TypeScript 7 while the package
// named `typescript` is TypeScript 6 for tools that need its compiler API:
// node_modules/.bin/tsc is TypeScript 7's.
const dualCompilers = (typescript7) => [
  'typescript@npm:@typescript/typescript6@6',
  `@typescript/native@npm:${typescript7}`,
];

// A class whose variance annotation on I matters to TypeScript 6 and not to
// TypeScript 7 (zukhruf's FusionRetriever, reduced): without `out` on I,
// TypeScript 6 still refuses a fusion of 2026 as a fusion of any year, and
// TypeScript 7 accepts it.
const fusionDeclarations = [
  'export type Metadata = Readonly<Record<string, unknown>>;',
  'export type Passage<M extends Metadata = Metadata> = { readonly id: string; readonly metadata: M };',
  'export type Ranked<P extends Passage = Passage> = { readonly passage: P };',
  "export type Rescored<I extends Ranked> = { [K in keyof I as Exclude<K, 'score'>]: I[K] } & { readonly score: number };",
  'export type Result<P extends Passage = Passage, I extends Ranked<P> = Ranked<P>> = { readonly passages: readonly I[] };',
  "type Fields<P extends Passage> = { readonly [F in keyof P & 'source']: P[F] } & { readonly [K in keyof P['metadata'] & string as `metadata.${K}`]: P['metadata'][K] };",
  'export type Filter<P extends Passage = Passage> = { [F in keyof Fields<P>]: { readonly field: F; readonly value: Fields<P>[F] } }[keyof Fields<P>];',
  'export type Options<P extends Passage = Passage> = { readonly filter?: Filter<P> };',
  'export interface Retriever<in Q = string, P extends Passage = Passage, out I extends Ranked<P> = Ranked<P>> {',
  '  readonly retrieve: (query: Q, options?: Options<P>) => Promise<Result<P, I>>;',
  '}',
  'export declare class Fusion<in Q = string, in out P extends Passage = Passage, out I extends Ranked<P> = Ranked<P>> implements Retriever<Q, P, Rescored<I>> {',
  '  #private;',
  '  retrieve(query: Q, options?: Options<P>): Promise<Result<P, Rescored<I>>>;',
  '}',
  '',
].join('\n');
const fusionTypeTest = [
  "import type { Fusion, Passage } from './fusion.d.ts';",
  'declare const narrow: Fusion<string, Passage<{ readonly year: 2026 }>>;',
  '// @ts-expect-error a fusion of 2026 is not a fusion of any year.',
  'export const wide: Fusion<string, Passage<{ readonly year: number }>> = narrow;',
  '',
].join('\n');

void suite.each(typescript7Lines, (typescript7) =>
  suite(typescript7, () => {
    test(`with typescript aliased to TypeScript 6 and tsc running ${typescript7}, the verdict is the one of TypeScript 7, the compiler that tsc runs`, async (t) => {
      await using dir = await new TemporaryFiles().directory('wt-mutate-');
      const root = dir.path;
      const project = typeProject(
        root,
        {
          'src/fusion.d.ts': fusionDeclarations,
          'src/fusion.test.ts': fusionTypeTest,
        },
        dualCompilers(typescript7),
      );

      const { status, lines, of } = await mutate(t.signal, root, {
        cwd: project,
        typecheck: 'tsconfig.json',
        mutations: [
          {
            id: 'D1',
            claim: 'a fusion of 2026 is not a fusion of any year',
            edits: [
              {
                file: 'src/fusion.d.ts',
                find: 'out I extends Ranked<P> = Ranked<P>> implements',
                replace: 'I extends Ranked<P> = Ranked<P>> implements',
              },
            ],
            assertion: { file: 'src/fusion.test.ts', lines: [3, 4] },
          },
        ],
      });

      assert.equal(status, 0);
      const baseline = lines.find((line) => line.kind === 'baseline');
      assert.equal(baseline.verdict, 'PASS');
      assert.match(baseline.compiler, /^typescript 7\./);
      assert.equal(of('D1').verdict, 'CAUGHT');
      assert.deepEqual(
        of('D1').diagnostics.map(({ line, code }) => ({ line, code })),
        [{ line: 3, code: 2578 }],
      );
    });

    test(`in a project of ${typescript7} alone, a type mutation that leaves the @ts-expect-error unused is CAUGHT as TS2578, and no file of the project changes`, async (t) => {
      await using dir = await new TemporaryFiles().directory('wt-mutate-');
      const root = dir.path;
      const project = typeProject(
        root,
        { 'src/path.ts': pathSource, 'src/path.test.ts': pathTypeTest },
        [typescript7],
      );
      const before = filesOf(project);

      const { status, lines, of } = await mutate(t.signal, root, {
        cwd: project,
        typecheck: 'tsconfig.json',
        mutations: [
          {
            id: 'S1',
            claim: 'a plain string is not an AbsolutePath',
            edits: [
              {
                file: 'src/path.ts',
                find: 'AbsolutePath = `/${string}`',
                replace: 'AbsolutePath = string',
              },
            ],
            assertion: narrowLines,
          },
        ],
      });

      assert.equal(status, 0);
      const baseline = lines.find((line) => line.kind === 'baseline');
      assert.equal(baseline.verdict, 'PASS');
      assert.match(baseline.compiler, /^typescript 7\./);
      assert.equal(of('S1').verdict, 'CAUGHT');
      assert.deepEqual(
        of('S1').diagnostics.map(({ file, line, code }) => ({
          file,
          line,
          code,
        })),
        [{ file: join(project, 'src/path.test.ts'), line: 4, code: 2578 }],
      );
      assert.equal(of('S1').drift, false);
      assert.deepEqual(filesOf(project), before);
    });

    test(`under ${typescript7}, a mutant that breaks its own syntax and a mutant outside the program are INVALID, the run exits, and no file of the project changes`, async (t) => {
      await using dir = await new TemporaryFiles().directory('wt-mutate-');
      const root = dir.path;
      const project = typeProject(
        root,
        {
          'src/path.ts': pathSource,
          'src/path.test.ts': pathTypeTest,
          'scripts/limit.ts': 'export const limit = 10;\n',
        },
        [typescript7],
      );
      const before = filesOf(project);

      const { status, of } = await mutate(t.signal, root, {
        cwd: project,
        typecheck: 'tsconfig.json',
        mutations: [
          {
            id: 'S2',
            claim: 'only isAbsolutePath narrows a string to an AbsolutePath',
            edits: [
              {
                file: 'src/path.ts',
                find: "path.startsWith('/');",
                replace: "path.startsWith('/';",
              },
            ],
            assertion: narrowLines,
          },
          {
            id: 'S3',
            claim: 'a plain string is not an AbsolutePath',
            edits: [{ file: 'scripts/limit.ts', find: '10', replace: '11' }],
            assertion: narrowLines,
          },
        ],
      });

      assert.equal(status, 0);
      assert.equal(of('S2').verdict, 'INVALID');
      assert.match(
        of('S2').reason,
        /the mutant does not compile: src\/path\.ts:4 TS1005/,
      );
      assert.equal(of('S3').verdict, 'INVALID');
      assert.match(
        of('S3').reason,
        /not in the program of .*tsconfig\.json: scripts\/limit\.ts/,
      );
      assert.deepEqual(filesOf(project), before);
    });

    test(`under ${typescript7}, a mutant in the source of a referenced project is checked, not the referenced project's built declarations`, async (t) => {
      await using dir = await new TemporaryFiles().directory('wt-mutate-');
      const root = dir.path;
      const project = typeProject(
        root,
        {
          'tsconfig.json': `${JSON.stringify(
            {
              compilerOptions: {
                target: 'ESNext',
                module: 'NodeNext',
                strict: true,
                types: [],
                noEmit: true,
                allowImportingTsExtensions: true,
              },
              include: ['src/**/*.ts'],
              references: [{ path: './limits' }],
            },
            null,
            2,
          )}\n`,
          'limits/tsconfig.json': `${JSON.stringify(
            {
              compilerOptions: {
                target: 'ESNext',
                module: 'NodeNext',
                strict: true,
                types: [],
                composite: true,
                rootDir: 'src',
                outDir: 'dist',
              },
              include: ['src/**/*.ts'],
            },
            null,
            2,
          )}\n`,
          'limits/src/limit.ts': 'export type Limit = 10;\n',
          // As the last build left it.
          'limits/dist/limit.d.ts': 'export type Limit = 10;\n',
          'src/limit.test.ts': [
            "import type { Limit } from '../limits/src/limit.ts';",
            '// @ts-expect-error eleven is over the limit.',
            'export const over: Limit = 11;',
            '',
          ].join('\n'),
        },
        [typescript7],
      );

      const { status, of } = await mutate(t.signal, root, {
        cwd: project,
        typecheck: 'tsconfig.json',
        mutations: [
          {
            id: 'R1',
            claim: 'eleven is over the limit',
            edits: [
              {
                file: 'limits/src/limit.ts',
                find: 'Limit = 10',
                replace: 'Limit = number',
              },
            ],
            assertion: { file: 'src/limit.test.ts', lines: [2, 3] },
          },
        ],
      });

      assert.equal(status, 0);
      assert.equal(of('R1').verdict, 'CAUGHT');
      assert.deepEqual(
        of('R1').diagnostics.map(({ line, code }) => ({ line, code })),
        [{ line: 2, code: 2578 }],
      );
    });
  }),
);

// A Vitest project whose own config does everything that writes into the tree:
// a junit reporter with an output file, coverage, the file-system module
// cache, and (in a test) a snapshot with no stored snapshot. Vitest's transform runs src, so no Node load hook sees it.
function vitestProject(root, files) {
  const project = treeOf(root, {
    'package.json':
      '{ "name": "fixture", "private": true, "type": "module" }\n',
    'vite.config.mjs': [
      "import { defineConfig } from 'vitest/config';",
      'export default defineConfig({',
      "  test: { reporters: ['default', 'junit'], outputFile: { junit: './test-results/junit.xml' }, coverage: { enabled: true, reportsDirectory: './test-results/coverage' }, experimental: { fsModuleCache: true } },",
      '});',
      '',
    ].join('\n'),
    'src/clamp.ts':
      'export function clamp(n: number): number {\n  return Math.max(Math.min(n, 10), 0);\n}\n',
    'src/unused.ts': 'export const unused = 1;\n',
    ...files,
  });
  execFileSync(
    'npm',
    [
      'install',
      'vitest@4',
      '--no-save',
      '--no-package-lock',
      '--prefer-offline',
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
    ],
    { cwd: project, stdio: 'pipe' },
  );
  return project;
}

test('in a Vitest project, a mutant the test catches is CAUGHT, one it misses is SURVIVED, one no test loads is INVALID, a test that passes only by writing its snapshot has no baseline, and no file of the project changes', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const project = vitestProject(root, {
    'src/clamp.test.ts': [
      "import { expect, test } from 'vitest';",
      "import { clamp } from './clamp.ts';",
      "test('clamp caps at ten', () => {",
      '  expect(clamp(99)).toBe(10);',
      '});',
      '',
    ].join('\n'),
    'src/snap.test.ts': [
      "import { expect, test } from 'vitest';",
      "import { clamp } from './clamp.ts';",
      "test('clamp keeps its shape', () => {",
      '  expect({ capped: clamp(99) }).toMatchSnapshot();',
      '});',
      '',
    ].join('\n'),
  });
  const before = filesOf(project);

  const { status, lines, of } = await mutate(t.signal, root, {
    cwd: project,
    command: [process.execPath, vitestRunner, 'run', 'src/clamp.test.ts'],
    timeoutSeconds: 120,
    mutations: [
      // The find holds TypeScript syntax, which Vite's own transform strips.
      {
        id: 'V1',
        claim: 'clamp caps at ten',
        edits: [
          {
            file: 'src/clamp.ts',
            find: 'clamp(n: number): number {\n  return Math.max(Math.min(n, 10)',
            replace:
              'clamp(n: number): number {\n  return Math.max(Math.min(n, 11)',
          },
        ],
      },
      {
        id: 'V2',
        claim: 'clamp never goes below zero',
        edits: [{ file: 'src/clamp.ts', find: ', 0)', replace: ', -5)' }],
      },
      {
        id: 'V3',
        claim: 'nothing',
        edits: [{ file: 'src/unused.ts', find: '= 1', replace: '= 2' }],
      },
      {
        id: 'V4',
        claim: 'clamp keeps its shape',
        edits: [
          {
            file: 'src/clamp.ts',
            find: 'Math.min(n, 10)',
            replace: 'Math.min(n, 11)',
          },
        ],
        command: [process.execPath, vitestRunner, 'run', 'src/snap.test.ts'],
      },
    ],
  });

  assert.equal(status, 0);
  const [baseline, snapshotBaseline] = lines.filter(
    (line) => line.kind === 'baseline',
  );
  assert.equal(baseline.verdict, 'PASS');
  assert.deepEqual(baseline.tests, {
    run: 1,
    pass: 1,
    fail: 0,
    cancelled: 0,
    asserted: 0,
  });
  assert.equal(snapshotBaseline.verdict, 'INVALID-BASELINE');
  assert.equal(of('V4').verdict, 'SKIPPED');
  assert.equal(of('V1').verdict, 'CAUGHT');
  assert.deepEqual(of('V1').tests, {
    run: 1,
    pass: 0,
    fail: 1,
    cancelled: 0,
    asserted: 1,
  });
  assert.equal(of('V1').loadedBy, 1);
  assert.equal(of('V2').verdict, 'SURVIVED');
  assert.equal(of('V2').loadedBy, 1);
  assert.equal(of('V3').verdict, 'INVALID');
  assert.match(
    of('V3').reason,
    /mutant never loaded: no process of the run loaded src\/unused\.ts/,
  );
  assert.deepEqual(filesOf(project), before);
  assert.equal(
    existsSync(join(project, 'node_modules/.vite/vitest')),
    false,
    "Vitest's results cache",
  );
  assert.equal(
    existsSync(join(project, 'node_modules/.experimental-vitest-cache')),
    false,
    "Vitest's file-system module cache",
  );
});

test('in a Vitest project, a test whose cleanup throws after its assertion failed reads CAUGHT, not INVALID', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const project = vitestProject(root, {
    'src/clamp.test.ts': [
      "import { afterEach, expect, test } from 'vitest';",
      "import { clamp } from './clamp.ts';",
      "let mock: string | undefined = '{}';",
      'afterEach(() => {',
      '  // A fetch mock whose restore parses what the test left: undefined after a failed assertion.',
      '  JSON.parse(mock as string);',
      '});',
      "test('clamp caps at ten', () => {",
      '  mock = undefined;',
      '  expect(clamp(99)).toBe(10);',
      "  mock = '{}';",
      '});',
      '',
    ].join('\n'),
  });

  const { status, of } = await mutate(t.signal, root, {
    cwd: project,
    command: [process.execPath, vitestRunner, 'run', 'src/clamp.test.ts'],
    timeoutSeconds: 120,
    mutations: [
      {
        id: 'C1',
        claim: 'clamp caps at ten',
        edits: [
          {
            file: 'src/clamp.ts',
            find: 'Math.min(n, 10)',
            replace: 'Math.min(n, 11)',
          },
        ],
      },
    ],
  });

  assert.equal(status, 0);
  assert.equal(of('C1').verdict, 'CAUGHT');
  assert.equal(of('C1').tests.asserted, 1);
});

test("in a Vitest project, a mutant that makes the test throw a TypeError is CAUGHT though a passing test beside it logs 'Cannot find module', and one that makes the test throw on a missing module is INVALID", async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const project = vitestProject(root, {
    'src/clamp.ts':
      'export function clamp(n: number): number {\n  const limits = { max: 10 };\n  return Math.max(Math.min(n, limits.max), 0);\n}\n',
    'src/clamp.test.ts': [
      "import { expect, test } from 'vitest';",
      "import { clamp } from './clamp.ts';",
      "test('clamp caps at ten', () => {",
      '  expect(clamp(99)).toBe(10);',
      '});',
      "test('an optional plugin is reported missing', () => {",
      '  console.error("Cannot find module \'optional-plugin\'");',
      '});',
      '',
    ].join('\n'),
  });

  const { of } = await mutate(t.signal, root, {
    cwd: project,
    command: [process.execPath, vitestRunner, 'run', 'src/clamp.test.ts'],
    timeoutSeconds: 120,
    mutations: [
      {
        id: 'M1',
        claim: 'clamp caps at ten',
        edits: [
          {
            file: 'src/clamp.ts',
            find: 'limits.max)',
            replace: 'limits.cap.max)',
          },
        ],
      },
      {
        id: 'M2',
        claim: 'clamp caps at ten',
        edits: [
          {
            file: 'src/clamp.ts',
            find: '  const limits',
            replace:
              "  process.getBuiltinModule('node:module').createRequire(import.meta.url)('./gone.cjs');\n  const limits",
          },
        ],
      },
    ],
  });

  assert.equal(of('M1').verdict, 'CAUGHT', of('M1').reason);
  assert.equal(of('M1').tests.asserted, 0);
  assert.equal(of('M2').verdict, 'INVALID');
  assert.match(
    of('M2').reason,
    /failed before any assertion: .*Cannot find module/,
  );
});

test('the committed bundle is what build.mjs makes of the source', async () => {
  assert.deepEqual(
    await staleFiles(options),
    [],
    'scripts/mutate.mjs is stale: run npm run build',
  );
});

test('the bundle proves a mutation alone, with no node_modules beside it, as the plugin installs it', async (t) => {
  await using dir = await new TemporaryFiles().directory('wt-mutate-');
  const root = dir.path;
  const skill = join(root, 'plugin/skills/write-test');
  mkdirSync(join(skill, 'scripts'), { recursive: true });
  for (const file of [
    'package.json',
    'scripts/mutate.mjs',
    'scripts/mutant-hook.mjs',
  ]) {
    writeFileSync(
      join(skill, file),
      readFileSync(new URL(`../${file}`, import.meta.url)),
    );
  }
  const tree = treeOf(root, {
    'src/clamp.mjs': clampSource,
    'src/clamp.test.mjs': clampTest,
  });

  const { status, stderr, of } = await mutate(
    t.signal,
    root,
    {
      cwd: tree,
      command: nodeTests(['src/']),
      mutations: [
        {
          id: 'M1',
          claim: 'clamps to ten',
          edits: [{ file: 'src/clamp.mjs', find: 'n, 10', replace: 'n, 11' }],
        },
      ],
    },
    { script: join(skill, 'scripts/mutate.mjs') },
  );

  assert.equal(status, 0, stderr);
  assert.equal(of('M1').verdict, 'CAUGHT', of('M1').reason);
});
