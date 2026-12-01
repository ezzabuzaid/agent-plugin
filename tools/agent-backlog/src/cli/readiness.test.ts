import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import {
  type IncomingMessage,
  type ServerResponse,
  createServer,
} from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { TemporaryFiles } from '@zukhruf/fs';
import { open } from '@zukhruf/sqlite-open';

const CLI = fileURLToPath(new URL('../cli.ts', import.meta.url));

interface Registry {
  url: string;
  requests: string[];
  close(): Promise<void>;
}

// HOME points the CLI at a backlog database inside the test's own folder, and
// npm, which the CLI starts, at the test's fake registry.
async function agentBacklog(
  home: string,
  cwd: string,
  args: string[],
  registry?: Registry,
) {
  const env = {
    ...process.env,
    HOME: home,
    npm_config_fetch_retries: '0',
    npm_config_update_notifier: 'false',
    ...(registry ? { npm_config_registry: registry.url } : {}),
  };
  // The callback runs after the child closes, so its exit code is set; a
  // failing command is a result here, not an error.
  const { promise, resolve } = Promise.withResolvers<string>();
  const child = execFile(
    process.execPath,
    ['--no-warnings', CLI, ...args, '--json'],
    { cwd, env, encoding: 'utf8' },
    (_error, stdout) => {
      resolve(stdout);
    },
  );
  const stdout = await promise;
  return { status: child.exitCode, stdout, json: () => JSON.parse(stdout) };
}

async function gitRepository(root: string, name: string) {
  const directory = join(root, name);
  await mkdir(directory);
  execFileSync('git', ['init', '--quiet'], {
    cwd: directory,
    env: { ...process.env, HOME: root },
  });
  return directory;
}

// HOME keeps the user's global Git config, such as commit signing, out of the
// test repository.
function commitAll(root: string, directory: string) {
  const env = { ...process.env, HOME: root };
  execFileSync('git', ['add', '--all'], { cwd: directory, env });
  execFileSync(
    'git',
    [
      '-c',
      'user.name=test',
      '-c',
      'user.email=test@example.com',
      'commit',
      '--quiet',
      '--message',
      'commit',
    ],
    { cwd: directory, env },
  );
}

/**
 * A registry that knows the given packages and their versions. Any other
 * package is 404, and a package mapped to 500 fails as a broken registry does.
 */
async function fakeRegistry(
  packages: Record<string, string[] | 500>,
): Promise<Registry> {
  const requests: string[] = [];
  const server = createServer(
    (request: IncomingMessage, response: ServerResponse) => {
      const name = decodeURIComponent((request.url ?? '/').slice(1));
      requests.push(name);
      const versions = packages[name];
      if (versions === 500) {
        response.writeHead(500).end('registry failure');
        return;
      }
      if (versions === undefined) {
        response
          .writeHead(404, { 'content-type': 'application/json' })
          .end('{"error":"Not found"}');
        return;
      }
      response.writeHead(200, { 'content-type': 'application/json' }).end(
        JSON.stringify({
          name,
          'dist-tags': { latest: versions.at(-1) },
          versions: Object.fromEntries(
            versions.map((version) => [version, { name, version }]),
          ),
        }),
      );
    },
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address !== null && typeof address === 'object');
  const { port } = address;
  return {
    url: `http://127.0.0.1:${port}/`,
    requests,
    close: async () => {
      server.close();
      await once(server, 'close');
    },
  };
}

function add(title: string, ...flags: string[]) {
  return ['add', title, '--kind', 'debt', '--work-type', 'internal', ...flags];
}

function readyIds(entries: { id: number; readiness: string }[]) {
  return entries
    .filter((entry) => entry.readiness === 'ready')
    .map((entry) => entry.id);
}

test('an item with no conditions is ready, and an item blocked by an open item waits until that item is done', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-ready-',
  );
  const root = folder.path;
  const repo = await gitRepository(root, 'repo');
  const blocker = (await agentBacklog(root, repo, add('blocker'))).json();
  const blocked = (
    await agentBacklog(
      root,
      repo,
      add('blocked', '--after', String(blocker.id)),
    )
  ).json();

  const before = (await agentBacklog(root, repo, ['ready'])).json();
  await agentBacklog(root, repo, ['done', String(blocker.id)]);
  const after = (await agentBacklog(root, repo, ['ready'])).json();

  assert.equal(blocked.readiness, 'waiting');
  assert.deepEqual(
    before.map((entry: { id: number }) => entry.id),
    [blocker.id],
  );
  assert.deepEqual(readyIds(after), [blocked.id]);
});

test('a blocked-by condition that closes a cycle is refused and stores nothing', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-ready-',
  );
  const root = folder.path;
  const repo = await gitRepository(root, 'repo');
  const first = (await agentBacklog(root, repo, add('first'))).json();
  const second = (
    await agentBacklog(root, repo, add('second', '--after', String(first.id)))
  ).json();
  const third = (
    await agentBacklog(root, repo, add('third', '--after', String(second.id)))
  ).json();

  const refused = await agentBacklog(root, repo, [
    'wait',
    String(first.id),
    '--after',
    String(third.id),
  ]);

  assert.equal(refused.status, 1);
  assert.match(refused.stdout, /already waits on/);
  const shown = (
    await agentBacklog(root, repo, ['show', String(first.id)])
  ).json();
  assert.deepEqual(shown.conditions, []);
  assert.equal(shown.readiness, 'ready');
});

test('a published condition is met when npm has a version in the range, and not met when it has none or no such package', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-ready-',
  );
  const root = folder.path;
  const registry = await fakeRegistry({ '@fake/pkg': ['1.0.0', '1.2.0'] });
  try {
    const repo = await gitRepository(root, 'repo');

    const inRange = (
      await agentBacklog(
        root,
        repo,
        add('in range', '--published', '@fake/pkg@>=1.1.0'),
        registry,
      )
    ).json();
    const aboveRange = (
      await agentBacklog(
        root,
        repo,
        add('above range', '--published', '@fake/pkg@>=2.0.0'),
        registry,
      )
    ).json();
    const missing = (
      await agentBacklog(
        root,
        repo,
        add('missing', '--published', '@fake/missing@1'),
        registry,
      )
    ).json();

    assert.equal(inRange.readiness, 'ready');
    assert.equal(inRange.conditions[0].state, 'met');
    assert.match(inRange.conditions[0].check.detail, /1\.2\.0/);
    assert.equal(aboveRange.readiness, 'waiting');
    assert.equal(aboveRange.conditions[0].state, 'not-met');
    assert.equal(missing.readiness, 'waiting');
    assert.equal(missing.conditions[0].state, 'not-met');
    const entries = (
      await agentBacklog(root, repo, ['ready'], registry)
    ).json();
    assert.deepEqual(
      entries.map((entry: { id: number }) => entry.id),
      [inRange.id],
    );
  } finally {
    await registry.close();
  }
});

test('a published check that npm cannot answer is unknown, ready shows it apart, and ready reuses the stored answer within its window', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-ready-',
  );
  const root = folder.path;
  const registry = await fakeRegistry({ '@fake/broken': 500 });
  try {
    const repo = await gitRepository(root, 'repo');
    const item = (
      await agentBacklog(
        root,
        repo,
        add('broken registry', '--published', '@fake/broken@1'),
        registry,
      )
    ).json();
    const requestsAfterAdd = registry.requests.filter(
      (name) => name === '@fake/broken',
    ).length;

    const entries = (
      await agentBacklog(root, repo, ['ready'], registry)
    ).json();

    assert.equal(item.readiness, 'unknown');
    assert.equal(item.conditions[0].state, 'unknown');
    assert.deepEqual(
      entries.map((entry: { id: number; readiness: string }) => [
        entry.id,
        entry.readiness,
      ]),
      [[item.id, 'unknown']],
    );
    assert.equal(entries[0].unknownConditions[0].packageName, '@fake/broken');
    assert.equal(requestsAfterAdd, 1);
    assert.equal(
      registry.requests.filter((name) => name === '@fake/broken').length,
      1,
    );
  } finally {
    await registry.close();
  }
});

test('a clean condition waits while a matching file is changed or new, ignores files outside its glob, and a new condition is met once they are committed', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-ready-',
  );
  const root = folder.path;
  const held = await gitRepository(root, 'held');
  const repo = await gitRepository(root, 'repo');
  await agentBacklog(root, held, ['list']);
  await mkdir(join(held, 'docs'));
  await mkdir(join(held, 'notes'));
  await writeFile(join(held, 'docs', 'guide.md'), 'first');
  commitAll(root, held);
  await writeFile(join(held, 'docs', 'guide.md'), 'changed');
  await writeFile(join(held, 'notes', 'new.md'), 'new');

  const changed = (
    await agentBacklog(root, repo, add('changed', '--clean', 'held:docs/**'))
  ).json();
  const untracked = (
    await agentBacklog(root, repo, add('new', '--clean', 'held:notes/**'))
  ).json();
  const unrelated = (
    await agentBacklog(root, repo, add('unrelated', '--clean', 'held:src/**'))
  ).json();
  commitAll(root, held);
  // A stored answer is kept for a minute, so the test reads the committed
  // repository through a new condition.
  const afterCommit = (
    await agentBacklog(
      root,
      repo,
      add('after commit', '--clean', 'held:docs/**'),
    )
  ).json();

  assert.equal(changed.readiness, 'waiting');
  assert.equal(changed.conditions[0].state, 'not-met');
  assert.equal(untracked.readiness, 'waiting');
  assert.equal(unrelated.readiness, 'ready');
  assert.equal(afterCommit.readiness, 'ready');
});

test('a clean condition on a repository whose checkout is gone is unknown, not met', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-ready-',
  );
  const root = folder.path;
  const gone = await gitRepository(root, 'gone');
  const repo = await gitRepository(root, 'repo');
  await agentBacklog(root, gone, ['list']);
  await rm(gone, { recursive: true, force: true });

  const item = (
    await agentBacklog(root, repo, add('needs gone', '--clean', 'gone:src/**'))
  ).json();

  assert.equal(item.readiness, 'unknown');
  assert.equal(item.conditions[0].state, 'unknown');
});

test('an until condition waits until someone marks it met, and keeps the note', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-ready-',
  );
  const root = folder.path;
  const repo = await gitRepository(root, 'repo');
  const item = (
    await agentBacklog(
      root,
      repo,
      add('extract', '--until', 'a third copy appears'),
    )
  ).json();

  const met = (
    await agentBacklog(root, repo, [
      'met',
      String(item.conditions[0].id),
      '--note',
      'packages/x is the third copy',
    ])
  ).json();

  assert.equal(item.readiness, 'waiting');
  assert.equal(met.readiness, 'ready');
  assert.equal(met.conditions[0].met.note, 'packages/x is the third copy');
});

test('a decision waits in decisions until the user answers, and the answer is kept word for word', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-ready-',
  );
  const root = folder.path;
  const repo = await gitRepository(root, 'repo');
  const item = (await agentBacklog(root, repo, add('clock'))).json();
  const answer = '  Backlog, "not now" — after #12  ';

  const asked = (
    await agentBacklog(root, repo, [
      'ask',
      String(item.id),
      'Make ContextEngine take a clock now?',
    ])
  ).json();
  const queue = (await agentBacklog(root, repo, ['decisions'])).json();
  const decided = (
    await agentBacklog(root, repo, ['decide', String(item.id), answer])
  ).json();
  const queueAfter = (await agentBacklog(root, repo, ['decisions'])).json();

  assert.equal(asked.readiness, 'waiting');
  assert.deepEqual(
    queue.map((decision: { itemId: number; question: string }) => [
      decision.itemId,
      decision.question,
    ]),
    [[item.id, 'Make ContextEngine take a clock now?']],
  );
  assert.equal(decided.readiness, 'ready');
  assert.equal(decided.conditions[0].answer.text, answer);
  assert.deepEqual(queueAfter, []);
});

test('ready marks the items that became ready since the last ready', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-ready-',
  );
  const root = folder.path;
  const repo = await gitRepository(root, 'repo');
  const free = (await agentBacklog(root, repo, add('free'))).json();
  const held = (
    await agentBacklog(root, repo, add('held', '--until', 'the release ships'))
  ).json();
  const newly = (entries: { id: number; newlyReady: boolean }[]) =>
    entries.filter((entry) => entry.newlyReady).map((entry) => entry.id);

  const first = (await agentBacklog(root, repo, ['ready'])).json();
  const second = (await agentBacklog(root, repo, ['ready'])).json();
  await agentBacklog(root, repo, [
    'met',
    String(held.conditions[0].id),
    '--note',
    'shipped',
  ]);
  const third = (await agentBacklog(root, repo, ['ready'])).json();

  assert.deepEqual(newly(first), [free.id]);
  assert.deepEqual(newly(second), []);
  assert.deepEqual(newly(third), [held.id]);
  assert.deepEqual(readyIds(third).sort(), [free.id, held.id].sort());
});

test('list shows the readiness of every item and hides none, done items included', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-ready-',
  );
  const root = folder.path;
  const repo = await gitRepository(root, 'repo');
  const done = (await agentBacklog(root, repo, add('done'))).json();
  const waiting = (
    await agentBacklog(root, repo, add('waiting', '--until', 'later'))
  ).json();
  const ready = (await agentBacklog(root, repo, add('ready'))).json();
  await agentBacklog(root, repo, ['done', String(done.id)]);

  const items = (await agentBacklog(root, repo, ['list'])).json();

  assert.deepEqual(
    items
      .map((item: { id: number; readiness: string }) => [
        item.id,
        item.readiness,
      ])
      .sort(
        ([first]: [number, string], [second]: [number, string]) =>
          first - second,
      ),
    [
      [done.id, 'done'],
      [waiting.id, 'waiting'],
      [ready.id, 'ready'],
    ],
  );
});

test('doctor reports a missing package, an unreadable checkout, a condition not met after 30 days, and trigger prose without a condition', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-ready-',
  );
  const root = folder.path;
  const registry = await fakeRegistry({ '@fake/pkg': ['1.0.0'] });
  try {
    const repo = await gitRepository(root, 'repo');
    const gone = await gitRepository(root, 'gone');
    await agentBacklog(root, gone, ['list']);
    const missing = (
      await agentBacklog(
        root,
        repo,
        add('missing', '--published', '@fake/missing@1'),
        registry,
      )
    ).json();
    await agentBacklog(
      root,
      repo,
      add('present', '--published', '@fake/pkg@1'),
      registry,
    );
    const cleanGone = (
      await agentBacklog(
        root,
        repo,
        add('clean gone', '--clean', 'gone:src/**'),
      )
    ).json();
    await rm(gone, { recursive: true, force: true });
    const old = (
      await agentBacklog(root, repo, add('old', '--until', 'someday'))
    ).json();
    const prose = (
      await agentBacklog(
        root,
        repo,
        add('prose', '--description', 'Trigger: a third copy appears.'),
      )
    ).json();
    await agentBacklog(
      root,
      repo,
      add(
        'filed',
        '--description',
        'Trigger: a third copy appears.',
        '--until',
        'a third copy appears',
      ),
    );
    // No command sets the time a condition was added, so the test moves it
    // back 31 days in the database itself.
    {
      using database = open(join(root, '.agent-backlog', 'backlog.sqlite'));
      database
        .prepare(
          `UPDATE until_conditions
           SET created_at_ms = created_at_ms - 31 * 24 * 60 * 60 * 1000
           WHERE item_id = ?`,
        )
        .run(old.id);
    }

    const report = await agentBacklog(root, repo, ['doctor'], registry);

    const checks = Object.fromEntries(
      report
        .json()
        .checks.map(
          (check: { label: string; status: string; detail: string }) => [
            check.label,
            check,
          ],
        ),
    );
    assert.equal(checks['Published conditions'].status, 'warn');
    assert.match(
      checks['Published conditions'].detail,
      new RegExp(`@fake/missing.*#${missing.id}\\b`),
    );
    assert.doesNotMatch(checks['Published conditions'].detail, /@fake\/pkg/);
    assert.equal(checks['Clean conditions'].status, 'warn');
    assert.match(
      checks['Clean conditions'].detail,
      new RegExp(`#${cleanGone.id} names gone`),
    );
    assert.equal(checks['Long waits'].status, 'warn');
    assert.match(
      checks['Long waits'].detail,
      new RegExp(`#${old.id} \\(until\\)`),
    );
    assert.doesNotMatch(
      checks['Long waits'].detail,
      new RegExp(`#${missing.id}\\b`),
    );
    assert.equal(checks['Trigger prose'].status, 'warn');
    assert.match(
      checks['Trigger prose'].detail,
      new RegExp(`1 open item says .*: #${prose.id}$`),
    );
  } finally {
    await registry.close();
  }
});
