import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { TemporaryFiles } from '@zukhruf/fs';
import { open } from '@zukhruf/sqlite-open';

const CLI = fileURLToPath(new URL('../cli.ts', import.meta.url));

// HOME points the CLI at a backlog database inside the test's own folder.
// The CLI runs as the Claude Code session of `session`, or outside Claude Code
// without it, never as the session that runs the tests.
function agentBacklog(
  home: string,
  cwd: string,
  args: string[],
  session?: string,
) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => name !== 'CLAUDE_CODE_SESSION_ID',
    ),
  );
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ['--no-warnings', CLI, ...args],
    {
      cwd,
      env: {
        ...env,
        HOME: home,
        ...(session === undefined ? {} : { CLAUDE_CODE_SESSION_ID: session }),
      },
      encoding: 'utf8',
    },
  );
  return { status, stdout, stderr };
}

async function gitRepository(root: string, name: string) {
  const directory = join(root, name);
  await mkdir(directory);
  execFileSync('git', ['init', '--quiet'], { cwd: directory });
  return directory;
}

test('add --repo with an unknown repository fails and files nothing', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-cli-',
  );
  const root = folder.path;
  const beta = await gitRepository(root, 'beta');

  const added = agentBacklog(root, beta, [
    'add',
    'meant for alpha',
    '--repo',
    'alpha',
    '--kind',
    'defect',
    '--work-type',
    'unplanned',
    '--json',
  ]);

  assert.deepEqual(added, {
    status: 1,
    stdout: '',
    stderr: 'Repository "alpha" was not found.\n',
  });
  const items = agentBacklog(root, beta, ['list', '--all-repos', '--json']);
  assert.deepEqual(JSON.parse(items.stdout), []);
});

test('add --repo files the item under the named repository, not the working directory', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-cli-',
  );
  const root = folder.path;
  const alpha = await gitRepository(root, 'alpha');
  const beta = await gitRepository(root, 'beta');
  agentBacklog(root, alpha, ['list', '--json']);

  const added = agentBacklog(root, beta, [
    'add',
    'meant for alpha',
    '--repo',
    'alpha',
    '--kind',
    'defect',
    '--work-type',
    'unplanned',
    '--json',
  ]);

  assert.equal(added.status, 0);
  assert.equal(JSON.parse(added.stdout).repositoryName, 'alpha');
  const items = agentBacklog(root, beta, ['list', '--all-repos', '--json']);
  assert.deepEqual(
    JSON.parse(items.stdout).map(
      (item: { repositoryName: string; title: string }) => [
        item.repositoryName,
        item.title,
      ],
    ),
    [['alpha', 'meant for alpha']],
  );
});

test('add without --repo files the item under the working directory repository', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-cli-',
  );
  const root = folder.path;
  const beta = await gitRepository(root, 'beta');

  const added = agentBacklog(root, beta, [
    'add',
    'found in beta',
    '--kind',
    'debt',
    '--work-type',
    'internal',
    '--json',
  ]);

  assert.equal(added.status, 0);
  assert.equal(JSON.parse(added.stdout).repositoryName, 'beta');
});

const writes = (stdout: string) =>
  JSON.parse(stdout).map(
    (item: { id: number; sessionEvents: { action: string }[] }) => [
      item.id,
      item.sessionEvents.map((event) => event.action),
    ],
  );

test('add in a Claude Code session records an add event, and list --session lists the item with it', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-cli-',
  );
  const root = folder.path;
  const beta = await gitRepository(root, 'beta');

  const added = agentBacklog(
    root,
    beta,
    ['add', 'found by session A', '-k', 'debt', '-w', 'internal', '--json'],
    'session-a',
  );

  assert.equal(added.status, 0);
  const listed = agentBacklog(
    root,
    beta,
    ['list', '--session', 'session-a', '--all-repos', '--json'],
    'session-a',
  );
  assert.equal(listed.status, 0);
  const [item] = JSON.parse(listed.stdout);
  assert.equal(item.title, 'found by session A');
  assert.deepEqual(writes(listed.stdout), [
    [JSON.parse(added.stdout).id, ['add']],
  ]);
  assert.equal(typeof item.sessionEvents[0].atMs, 'number');
});

test('each write command in a session records its event, in the order they ran', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-cli-',
  );
  const root = folder.path;
  const beta = await gitRepository(root, 'beta');
  const run = (args: string[]) => agentBacklog(root, beta, args, 'session-a');
  const { id } = JSON.parse(
    run([
      'add',
      'worked on by session A',
      '-k',
      'debt',
      '-w',
      'internal',
      '--json',
    ]).stdout,
  );
  const item = String(id);

  const updated = run(['update', item, '--title', 'renamed', '--json']);
  const waited = run(['wait', item, '--until', 'a third consumer', '--json']);
  const [until] = JSON.parse(waited.stdout).conditions;
  const met = run(['met', String(until.id), '--note', 'it came', '--json']);
  const asked = run(['ask', item, 'Now or later?', '--json']);
  const decided = run(['decide', item, 'Now', '--json']);
  const done = run(['done', item, '--json']);
  const reopened = run(['reopen', item, '--json']);

  assert.deepEqual(
    [updated, waited, met, asked, decided, done, reopened].map(
      (result) => result.status,
    ),
    [0, 0, 0, 0, 0, 0, 0],
  );
  const listed = run(['list', '--session', 'session-a', '--json']);
  assert.deepEqual(writes(listed.stdout), [
    [id, ['add', 'update', 'wait', 'met', 'ask', 'decide', 'done', 'reopen']],
  ]);
});

test('remove in a session removes an item that has events, and list --session no longer lists it', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-cli-',
  );
  const root = folder.path;
  const beta = await gitRepository(root, 'beta');
  const run = (args: string[]) => agentBacklog(root, beta, args, 'session-a');
  const { id: removed } = JSON.parse(
    run(['add', 'filed by mistake', '-k', 'debt', '-w', 'internal', '--json'])
      .stdout,
  );
  const { id: kept } = JSON.parse(
    run(['add', 'still wanted', '-k', 'debt', '-w', 'internal', '--json'])
      .stdout,
  );

  const result = run(['remove', String(removed), '--yes', '--json']);

  assert.equal(result.status, 0, result.stdout);
  const listed = run(['list', '--session', 'session-a', '--json']);
  assert.deepEqual(writes(listed.stdout), [[kept, ['add']]]);
});

test('writes outside a Claude Code session record no event, and list --session lists nothing', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-cli-',
  );
  const root = folder.path;
  const beta = await gitRepository(root, 'beta');

  const added = agentBacklog(root, beta, [
    'add',
    'filed by a person',
    '-k',
    'debt',
    '-w',
    'internal',
    '--json',
  ]);
  const { id } = JSON.parse(added.stdout);
  agentBacklog(root, beta, ['update', String(id), '--title', 'x', '--json']);
  agentBacklog(root, beta, ['done', String(id), '--json']);

  const listed = agentBacklog(root, beta, [
    'list',
    '--session',
    'session-a',
    '--all-repos',
    '--json',
  ]);
  assert.equal(listed.status, 0);
  assert.deepEqual(JSON.parse(listed.stdout), []);
  // No command lists the events of every session, so the test reads the
  // table: a write without the variable must leave no event under any name.
  using database = open(join(root, '.agent-backlog', 'backlog.sqlite'), {
    readOnly: true,
  });
  assert.deepEqual(
    {
      ...database.prepare('SELECT count(*) AS events FROM item_events').get(),
    },
    { events: 0 },
  );
});

test("an item that two sessions write is listed for each, with only that session's events", async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-cli-',
  );
  const root = folder.path;
  const beta = await gitRepository(root, 'beta');
  const { id: shared } = JSON.parse(
    agentBacklog(
      root,
      beta,
      ['add', 'shared item', '-k', 'debt', '-w', 'internal', '--json'],
      'session-a',
    ).stdout,
  );
  const { id: own } = JSON.parse(
    agentBacklog(
      root,
      beta,
      ['add', 'only session A', '-k', 'debt', '-w', 'internal', '--json'],
      'session-a',
    ).stdout,
  );

  agentBacklog(root, beta, ['done', String(shared), '--json'], 'session-b');

  const listOf = (session: string) =>
    writes(
      agentBacklog(
        root,
        beta,
        ['list', '--session', session, '--json'],
        session,
      ).stdout,
    ).sort(([a]: [number], [b]: [number]) => a - b);
  assert.deepEqual(listOf('session-a'), [
    [shared, ['add']],
    [own, ['add']],
  ]);
  assert.deepEqual(listOf('session-b'), [[shared, ['done']]]);
});

test('a failed command with --json writes its error as one plain line on stderr and nothing on stdout', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-cli-',
  );
  const root = folder.path;
  const alpha = await gitRepository(root, 'alpha');

  const shown = agentBacklog(root, alpha, ['show', '424242', '--json']);

  assert.deepEqual(shown, {
    status: 1,
    stdout: '',
    stderr: 'Backlog item #424242 was not found.\n',
  });
});
