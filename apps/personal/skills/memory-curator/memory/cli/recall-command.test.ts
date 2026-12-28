import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { once } from 'node:events';
import {
  mkdir,
  readFile,
  readdir,
  rename,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { Socket } from 'node:net';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';
import { SingleFlight } from '@zukhruf/single-flight';
import { SocketStore } from '@zukhruf/single-flight/socket';
import { open } from '@zukhruf/sqlite-open';
import z from 'zod';

import { linkSharedModels } from '../testing/link-shared-models.ts';
import { sealedEnv } from '../testing/sealed-env.ts';

const cli = join(import.meta.dirname, '..', 'cli.ts');

const recalled = z.array(z.object({ file: z.string() }));

/** What Node publishes when a server of this process accepts a connection. */
const accepted = z.object({ socket: z.instanceof(Socket) });

const recall = async (env: NodeJS.ProcessEnv, args: string[]) => {
  const child = spawn(process.execPath, [cli, 'recall', '--json', ...args], {
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const closed: Promise<unknown[]> = once(child, 'close');
  const stdout = await text(child.stdout);
  const [code] = await closed;
  return { code, stdout };
};

/** The index files of a HOME: one for each declaration of the index. */
const indexFiles = async (home: string) =>
  (await readdir(join(home, '.cache', 'memory-curator', 'index'))).filter(
    (name) => name.endsWith('.sqlite'),
  );

// The environment of a recall under a temporary HOME: its cache, and so its index, is the
// HOME's own, and its model folder links to the shared models, so none is downloaded again.
async function recallEnvironment(home: string): Promise<NodeJS.ProcessEnv> {
  await linkSharedModels(home);
  const environment = sealedEnv(home);
  delete environment.XDG_CACHE_HOME;
  return environment;
}

test('recall with the reranker prints its results as JSON and exits 0', async () => {
  await using home = await new TemporaryFiles().directory('memory-recall-');
  const memoryDir = join(
    home.path,
    '.claude',
    'projects',
    '-Users-someone-Desktop-app',
    'memory',
  );
  await mkdir(memoryDir, { recursive: true });
  await writeFile(
    join(memoryDir, 'feedback_triage_before_fix.md'),
    '---\nname: triage-before-fix\ndescription: triage a bug before fixing it\ntype: feedback\n---\nReproduce and measure impact before you fix.\n',
  );
  await writeFile(
    join(memoryDir, 'reference_soup.md'),
    '---\nname: pumpkin-soup\ndescription: a soup recipe\ntype: reference\n---\nPumpkin soup with ginger.\n',
  );

  const { code, stdout } = await recall(await recallEnvironment(home.path), [
    'triage a bug before fixing it',
  ]);

  assert.equal(code, 0);
  const [first] = recalled.parse(JSON.parse(stdout));
  assert.equal(first?.file, 'feedback_triage_before_fix.md');
});

// Golden order captured 2026-12-07 from recall before its settings became a typed RecallSettings
// (agent-plugin #7435): the default settings must keep ranking this corpus exactly so.
const goldenCorpus = [
  [
    'feedback_triage_before_fix',
    'triage-before-fix',
    'triage a bug before fixing it',
    'feedback',
    'Reproduce the failure, measure its impact, then fix, defer with a condition, or close.',
  ],
  [
    'feedback_tests_aaa',
    'tests-aaa',
    'tests are arrange act assert with no lifecycle hooks',
    'feedback',
    'Write self-contained tests; teardown in try/finally or await using.',
  ],
  [
    'project_notification_router',
    'notification-router',
    'the notification router wakes a waiting session',
    'project',
    'A Stop hook waits; a macOS notification wakes the session that waits for it.',
  ],
  [
    'reference_claude_pool',
    'claude-pool',
    'plain claude routes through one pool on devbox',
    'reference',
    'The pool moves a session to a working subscription on a weekly limit.',
  ],
  [
    'feedback_no_backward_compat',
    'no-backward-compat',
    'no backward compatibility, force consumers into the package design',
    'feedback',
    'Break the API, migrate the data, no shims or aliases.',
  ],
  [
    'project_sqlite_wal',
    'sqlite-wal',
    'sqlite database is locked on first open with WAL',
    'project',
    'Set busy_timeout before journal_mode=WAL; concurrent first opens race.',
  ],
  [
    'feedback_bug_report_reproduce',
    'bug-report-reproduce',
    'when given a bug report reproduce it first',
    'feedback',
    'Point at logs and failing tests, then resolve them without hand-holding.',
  ],
  [
    'reference_soup',
    'pumpkin-soup',
    'a soup recipe',
    'reference',
    'Pumpkin soup with ginger.',
  ],
] as const;

// Without the reranker the order follows the dense and BM25 ranks alone (agent-plugin #7537). The
// q8 embedder's scores move by up to 0.015 with the CPU kernels and the batch a memory is embedded
// in, so in the golden corpus two memories 0.0001 apart ranked differently on a Mac and devbox; in
// this corpus no two dense scores are closer than 0.019 with the CPU kernels batched as recall
// batches, one memory per batch, or the CoreML kernels. Every memory holds a query word and no two
// BM25 scores are equal, so no rank comes from the load order (#7443). Two pairs tie exactly in the
// fusion (dense 3 and BM25 6 against dense 6 and BM25 3; 5 and 8 against 8 and 5), and the better
// dense rank goes first. The order changes when the indexed text, the pooling, the query prefix,
// the RRF k (1) or the fusion's tie rule changes, or when recall drops either search.
const separatedCorpus = [
  goldenCorpus[3],
  [
    'feedback_issue_steps',
    'issue-steps',
    'file each defect with the steps to reproduce it',
    'feedback',
    'An issue names what you did, what you expected and what happened.',
  ],
  [
    'reference_coffee',
    'pour-over',
    'a pour-over coffee ratio',
    'reference',
    'Fifteen grams of coffee to two hundred and fifty grams of water.',
  ],
  [
    'feedback_report_cause',
    'report-cause',
    'a report names the cause with its evidence',
    'feedback',
    'State a cause only after a probe or a measurement.',
  ],
  [
    'reference_release_notes',
    'release-notes',
    'how to write the release notes',
    'reference',
    'List each change a user sees, newest first.',
  ],
  [
    'project_backup',
    'nightly-backup',
    'the database is copied to a bucket each night',
    'project',
    'Restores are tested once a month.',
  ],
  [
    'reference_keyboard',
    'keyboard-shortcuts',
    'a list of editor shortcuts',
    'reference',
    'Cmd-P opens a file; Cmd-Shift-F searches the project.',
  ],
  [
    'project_oncall',
    'on-call',
    'who to page when production is down',
    'project',
    'The on-call engineer gets a page from the incident tool.',
  ],
] as const;

const recallGolden = async (
  corpus: readonly (readonly [string, string, string, string, string])[],
  flags: string[],
) => {
  await using home = await new TemporaryFiles().directory('memory-recall-');
  const memoryDir = join(
    home.path,
    '.claude',
    'projects',
    '-Users-someone-Desktop-app',
    'memory',
  );
  await mkdir(memoryDir, { recursive: true });
  // recall loads a folder's memories newest first, and some of these share no word with the
  // query, so their order follows the load order: each file gets its own mtime, one second
  // apart in writing order, as files that Claude Code wrote over time have.
  for (const [
    position,
    [file, name, description, type, body],
  ] of corpus.entries()) {
    const path = join(memoryDir, `${file}.md`);
    await writeFile(
      path,
      `---\nname: ${name}\ndescription: ${description}\ntype: ${type}\n---\n${body}\n`,
    );
    const written = new Date(Date.UTC(2026, 11, 7, 12, 0, position));
    await utimes(path, written, written);
  }
  const { code, stdout } = await recall(await recallEnvironment(home.path), [
    ...flags,
    'how to handle a bug report',
  ]);
  assert.equal(code, 0);
  return recalled.parse(JSON.parse(stdout)).map(({ file }) => file);
};

test('recall with the default settings ranks the golden corpus as it did before the settings refactor', async () => {
  assert.deepEqual(await recallGolden(goldenCorpus, []), [
    'feedback_bug_report_reproduce.md',
    'feedback_triage_before_fix.md',
    'project_notification_router.md',
    'feedback_tests_aaa.md',
    'feedback_no_backward_compat.md',
    'reference_soup.md',
    'reference_claude_pool.md',
    'project_sqlite_wal.md',
  ]);
});

test('recall without the reranker ranks the separated corpus as the shipped settings do', async () => {
  assert.deepEqual(await recallGolden(separatedCorpus, ['--no-rerank']), [
    'feedback_report_cause.md',
    'reference_release_notes.md',
    'feedback_issue_steps.md',
    'project_oncall.md',
    'project_backup.md',
    'reference_claude_pool.md',
    'reference_keyboard.md',
    'reference_coffee.md',
  ]);
});

test('a recall that joins a failed refresh prints why the refresh failed and exits 1', async () => {
  await using home = await new TemporaryFiles().directory('memory-recall-');
  const memoryDir = join(
    home.path,
    '.claude',
    'projects',
    '-Users-someone-Desktop-app',
    'memory',
  );
  await mkdir(memoryDir, { recursive: true });
  await writeFile(
    join(memoryDir, 'reference_soup.md'),
    '---\nname: pumpkin-soup\ndescription: a soup recipe\ntype: reference\n---\nPumpkin soup with ginger.\n',
  );
  const env = await recallEnvironment(home.path);
  const cache = join(home.path, '.cache', 'memory-curator', 'index');
  // A first recall makes the index, whose name and flights hold the hash of its declaration.
  await recall(env, ['--no-rerank', 'a soup recipe']);
  const [file = ''] = await indexFiles(home.path);
  const index = join(cache, file);
  const flights = file.replace('recall', 'flights').replace('.sqlite', '');
  await using store = new SocketStore<unknown>(join(cache, flights), {
    codec: { encode: JSON.stringify, decode: JSON.parse },
    clock: globalThis,
  });
  // This process leads the refresh, so the recall asks it, over a socket, for the refresh of the
  // index. The refresh fails only after that, so the recall joined it.
  const started = Promise.withResolvers<undefined>();
  const asked = Promise.withResolvers<undefined>();
  const failed = assert.rejects(
    new SingleFlight<unknown>(store).run(index, async () => {
      started.resolve(undefined);
      await asked.promise;
      throw new Error('the disk is full');
    }),
    { message: 'the disk is full' },
  );
  await started.promise;
  const onConnection = (message: unknown) => {
    accepted.parse(message).socket.on('data', (chunk) => {
      if (chunk.includes(index)) asked.resolve(undefined);
    });
  };
  subscribe('net.server.socket', onConnection);
  try {
    const child = spawn(
      process.execPath,
      [cli, 'recall', '--json', '--no-rerank', 'a soup recipe'],
      { env, stdio: ['ignore', 'ignore', 'pipe'] },
    );
    const closed: Promise<unknown[]> = once(child, 'close');
    const stderr = await text(child.stderr);
    const [code] = await closed;

    assert.equal(stderr, 'the disk is full\n');
    assert.equal(code, 1);
  } finally {
    unsubscribe('net.server.socket', onConnection);
    asked.resolve(undefined);
    await failed;
  }
});

test('an index that a newer version made does not stop recall, and stays as it is', async () => {
  await using home = await new TemporaryFiles().directory('memory-recall-');
  const memoryDir = join(
    home.path,
    '.claude',
    'projects',
    '-Users-someone-Desktop-app',
    'memory',
  );
  await mkdir(memoryDir, { recursive: true });
  await writeFile(
    join(memoryDir, 'reference_soup.md'),
    '---\nname: pumpkin-soup\ndescription: a soup recipe\ntype: reference\n---\nPumpkin soup with ginger.\n',
  );
  const env = await recallEnvironment(home.path);
  const args = ['--no-rerank', 'a soup recipe'];
  await recall(env, args);
  const [made = ''] = await indexFiles(home.path);
  const cache = join(home.path, '.cache', 'memory-curator', 'index');
  const newer = join(cache, 'recall.sqlite');
  await rename(join(cache, made), newer);
  {
    // What an elt release that adds a table leaves in the file.
    using database = open(newer);
    database.exec(`
      CREATE TABLE _elt_added_later (id INTEGER PRIMARY KEY) STRICT;
      INSERT INTO _elt_added_later VALUES (1);
      INSERT INTO zukhruf_schema_drift (name, kind, owner)
        VALUES ('_elt_added_later', 'table', '@eltjs/elt-sqlite/warehouse');
    `);
  }
  const before = await readFile(newer);

  const { code, stdout } = await recall(env, args);

  assert.equal(code, 0);
  assert.deepEqual(
    recalled.parse(JSON.parse(stdout)).map(({ file }) => file),
    ['reference_soup.md'],
  );
  assert.ok(before.equals(await readFile(newer)));
});

test('a first recall says how far it is, also with --json, and one that was killed leaves its vectors to the next', async () => {
  await using home = await new TemporaryFiles().directory('memory-recall-');
  const memoryDir = join(
    home.path,
    '.claude',
    'projects',
    '-Users-someone-Desktop-app',
    'memory',
  );
  await mkdir(memoryDir, { recursive: true });
  for (let number = 0; number < 130; number++)
    await writeFile(
      join(memoryDir, `reference_soup_${number}.md`),
      `---\nname: soup-${number}\ndescription: soup number ${number}\ntype: reference\n---\nSoup ${number} with ginger.\n`,
    );
  const env = await recallEnvironment(home.path);
  const first = spawn(
    process.execPath,
    [cli, 'recall', '--json', '--no-rerank', 'a soup recipe'],
    { env, stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const closed: Promise<unknown[]> = once(first, 'close');
  let said = '';
  first.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    said += chunk;
    // The second batch goes to the model once the vectors of the first are kept.
    if (said.includes('Computing vectors: 128 of at most 130'))
      first.kill('SIGKILL');
  });
  const [, signal] = await closed;

  const next = spawn(
    process.execPath,
    [cli, 'recall', '--no-rerank', 'a soup recipe'],
    { env, stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const nextClosed: Promise<unknown[]> = once(next, 'close');
  const stderr = await text(next.stderr);
  const [code] = await nextClosed;

  assert.equal(signal, 'SIGKILL');
  assert.match(said, /^Computing vectors: 64 of at most 130 memories\./);
  assert.equal(code, 0);
  const embedded = Number(/^Embedded (\d+) /m.exec(stderr)?.[1]);
  assert.ok(embedded <= 66, stderr);
});

test('a recall that joined two recalls that were killed, one after the other, runs the refresh itself', async () => {
  await using home = await new TemporaryFiles().directory('memory-recall-');
  const memoryDir = join(
    home.path,
    '.claude',
    'projects',
    '-Users-someone-Desktop-app',
    'memory',
  );
  await mkdir(memoryDir, { recursive: true });
  const writeSoup = async (number: number) => {
    await writeFile(
      join(memoryDir, `reference_soup_${number}.md`),
      `---\nname: soup-${number}\ndescription: soup number ${number}\ntype: reference\n---\nSoup ${number} with ginger.\n`,
    );
  };
  await writeSoup(0);
  const env = await recallEnvironment(home.path);
  const args = ['--no-rerank', 'a soup recipe'];
  // Makes the index, whose name and flights hold the hash of its declaration.
  await recall(env, args);
  const [file = ''] = await indexFiles(home.path);
  const cache = join(home.path, '.cache', 'memory-curator', 'index');
  const index = join(cache, file);
  for (let number = 1; number < 100; number++) await writeSoup(number);
  // This process leads a flight of another key, so every recall asks it for the refresh of the
  // index, and it sees when each one did.
  await using store = new SocketStore<null>(
    join(cache, file.replace('recall', 'flights').replace('.sqlite', '')),
    {
      codec: { encode: JSON.stringify, decode: () => null },
      clock: globalThis,
    },
  );
  const led = Promise.withResolvers<undefined>();
  const end = Promise.withResolvers<null>();
  const other = new SingleFlight<null>(store).run('another key', async () => {
    led.resolve(undefined);
    return await end.promise;
  });
  await led.promise;
  let onAsk: (socket: Socket) => void = () => {};
  /** Resolves when two recalls asked for the refresh since the call. */
  const twoAsked = async () => {
    const asking = new Set<Socket>();
    const both = Promise.withResolvers<undefined>();
    onAsk = (socket) => {
      asking.add(socket);
      if (asking.size === 2) both.resolve(undefined);
    };
    await both.promise;
  };
  const onConnection = (message: unknown) => {
    const { socket } = accepted.parse(message);
    socket.on('data', (chunk) => {
      if (chunk.includes(index)) onAsk(socket);
    });
  };
  subscribe('net.server.socket', onConnection);
  const start = () =>
    spawn(process.execPath, [cli, 'recall', '--json', ...args], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  const first = start();
  const started: (typeof first)[] = [first];
  // The one that leads reports its first batch. Stopped, it cannot end before the others joined.
  const leading = async (recalls: readonly (typeof first)[]) => {
    const leader = await Promise.race(
      recalls.map(async (child) => {
        await once(child.stderr, 'data');
        return child;
      }),
    );
    leader.kill('SIGSTOP');
    return leader;
  };
  try {
    await leading([first]);
    const joined = twoAsked();
    const others = [start(), start()];
    started.push(...others);
    await joined;
    const joinedAgain = twoAsked();
    first.kill('SIGKILL');
    const second = await leading(others);
    await joinedAgain;
    second.kill('SIGKILL');

    const [last] = others.filter((child) => child !== second);
    assert.ok(last);
    const closed: Promise<unknown[]> = once(last, 'close');
    const stdout = await text(last.stdout);

    assert.deepEqual(await closed, [0, null]);
    assert.equal(recalled.parse(JSON.parse(stdout)).length, 8);
    assert.deepEqual(
      [first, second].map((child) => child.signalCode),
      ['SIGKILL', 'SIGKILL'],
    );
  } finally {
    unsubscribe('net.server.socket', onConnection);
    for (const child of started) child.kill('SIGKILL');
    end.resolve(null);
    await other;
  }
});

test('two recall processes started at once over a new index both exit 0 with results from one file', async () => {
  await using home = await new TemporaryFiles().directory('memory-recall-');
  const memoryDir = join(
    home.path,
    '.claude',
    'projects',
    '-Users-someone-Desktop-app',
    'memory',
  );
  await mkdir(memoryDir, { recursive: true });
  for (const [file, name, description, type, body] of goldenCorpus)
    await writeFile(
      join(memoryDir, `${file}.md`),
      `---\nname: ${name}\ndescription: ${description}\ntype: ${type}\n---\n${body}\n`,
    );
  const env = await recallEnvironment(home.path);
  const args = ['--no-rerank', 'how to handle a bug report'];

  const outputs = await Promise.all([recall(env, args), recall(env, args)]);

  assert.deepEqual(
    outputs.map(({ code }) => code),
    [0, 0],
  );
  assert.deepEqual(
    outputs.map(({ stdout }) => recalled.parse(JSON.parse(stdout)).length),
    [8, 8],
  );
  assert.equal((await indexFiles(home.path)).length, 1);
});
