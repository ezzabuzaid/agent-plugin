import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';
import { open } from '@zukhruf/sqlite-open';
import { waitFor } from '@zukhruf/testing/async';
import { Msw } from '@zukhruf/testing/msw';
import { HttpResponse, http } from 'msw';

import { type Task, TasksDatabase } from '../tasks-database.ts';
import {
  OpenRouterKeyMissingError,
  openRouterApiKey,
  openRouterEmbeddingModel,
} from './openrouter-embedding-model.ts';
import { TaskSearch } from './task-search.ts';

const inbox = {
  id: 'list-inbox',
  title: 'Inbox',
  updated: '2026-11-25T08:00:00.000Z',
  etag: '"inbox"',
};

function googleTask(id: string, title: string): Task {
  return {
    id,
    title,
    status: 'needsAction',
    position: id,
    updated: '2026-11-25T08:00:00.000Z',
    etag: `"${id}"`,
  };
}

// OpenRouter's embeddings endpoint, answered in the shape that it sent to
// the live probe of 2026-11-25 (m5/c2/route/probe.mjs): one unit vector of
// the asked dimensions for each input, the provider that served it, usage.
function openRouterEmbeddings() {
  return http.post<never, { input: string[]; dimensions: number }>(
    'https://openrouter.ai/api/v1/embeddings',
    async ({ request }) => {
      const body = await request.json();
      return HttpResponse.json({
        object: 'list',
        data: body.input.map((_, index) => ({
          object: 'embedding',
          index,
          embedding: Array.from({ length: body.dimensions }, (_, at) =>
            at === 0 ? 1 : 0,
          ),
        })),
        model: 'Qwen/Qwen3-Embedding-8B',
        provider: 'DeepInfra',
        usage: { prompt_tokens: 41, total_tokens: 41, cost: 4.1e-7 },
      });
    },
  );
}

test('every OpenRouter call of the index asks DeepInfra alone, at 1024 dimensions', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  await using server = new Msw().intercept(openRouterEmbeddings());
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: openRouterEmbeddingModel('test-key'),
  });
  tasks.replaceList(inbox, 0, [googleTask('groceries', 'buy groceries')]);

  assert.deepEqual(await search.refresh(), { withoutVectors: 0 });
  const found = await search.similar('buy food this week', 10);

  assert.deepEqual(found, {
    found: 'by meaning and words',
    ids: ['groceries'],
  });
  // One call embeds the task in the sync, one embeds the query.
  assert.deepEqual(
    await Promise.all(server.requests.map((request) => request.text())),
    [
      '{"model":"qwen/qwen3-embedding-8b","input":["buy groceries\\nInbox"],"provider":{"only":["deepinfra"],"zdr":true},"dimensions":1024}',
      '{"model":"qwen/qwen3-embedding-8b","input":["Instruct: Given a task search query, retrieve tasks that describe the same work\\nQuery:buy food this week"],"provider":{"only":["deepinfra"],"zdr":true},"dimensions":1024}',
    ],
  );
});

test('the stored vectors name the provider that made them', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  await using _server = new Msw().intercept(openRouterEmbeddings());
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: openRouterEmbeddingModel('test-key'),
  });
  tasks.replaceList(inbox, 0, [googleTask('groceries', 'buy groceries')]);

  await search.refresh();

  // The model column of the passage vectors is the model identity of the
  // vectorizer's contract; a new identity makes every vector again, so a
  // change of provider never mixes two providers' vectors.
  using index = open(join(folder.path, 'search.sqlite'), {
    readOnly: true,
  });
  assert.deepEqual(
    index
      .prepare('SELECT DISTINCT model FROM tasks_passage_vectors')
      .all()
      .map((row) => row.model),
    ['openrouter/qwen/qwen3-embedding-8b:deepinfra (1024 dimensions)'],
  );
});

test('with no key, a sync sends no request to OpenRouter and a keyword search works', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  // No handler: the interception fails any request and records it.
  await using server = new Msw().intercept();
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: openRouterEmbeddingModel(undefined),
  });
  tasks.replaceList(inbox, 0, [googleTask('plan', 'plan the week')]);

  await search.refresh();

  assert.deepEqual(await search.keywords('week'), ['plan']);
  assert.deepEqual(server.requests, []);
  using index = open(join(folder.path, 'search.sqlite'), {
    readOnly: true,
  });
  assert.deepEqual(
    index
      .prepare('SELECT status, error FROM tasks_embeddings')
      .all()
      .map((row) => [row.status, row.error]),
    [['failed', new OpenRouterKeyMissingError().message]],
  );
});

// OpenRouter's embeddings endpoint with a provider of a bounded context, and
// the input of every request it got: it sums the input of the whole request
// and, past the limit, answers what OpenRouter answers when its context-length
// filter drops every provider (HTTP 404, the body of the probe in
// m5/openrouter.md).
function boundedEmbeddings(limitBytes: number) {
  const inputs: string[][] = [];
  const handler = http.post<never, { input: string[]; dimensions: number }>(
    'https://openrouter.ai/api/v1/embeddings',
    async ({ request }) => {
      const body = await request.json();
      inputs.push(body.input);
      if (Buffer.byteLength(body.input.join('')) > limitBytes) {
        return HttpResponse.json(
          {
            error: {
              message: 'No endpoints found for qwen/qwen3-embedding-8b.',
              code: 404,
            },
            user_id: 'user_test',
          },
          { status: 404 },
        );
      }
      return HttpResponse.json({
        object: 'list',
        // The vector of a text is one-hot at its length, so each stored
        // vector tells which text it was made from.
        data: body.input.map((text, index) => ({
          object: 'embedding',
          index,
          embedding: Array.from({ length: body.dimensions }, (_, at) =>
            at === text.length % body.dimensions ? 1 : 0,
          ),
        })),
        model: 'Qwen/Qwen3-Embedding-8B',
        provider: 'DeepInfra',
        usage: { prompt_tokens: 41, total_tokens: 41, cost: 4.1e-7 },
      });
    },
  );
  return { handler, inputs };
}

// Each passage with the position of the one in its stored vector, and the
// position that the length of its text gives.
function storedVectors(directory: string) {
  using database = open(join(directory, 'search.sqlite'), {
    readOnly: true,
  });
  return database
    .prepare(
      `SELECT p.id, length(p.text) AS length, v.vector
       FROM tasks_passages AS p
       LEFT JOIN tasks_passage_vectors AS v ON v.id = p.id
       ORDER BY p.id`,
    )
    .all()
    .map((row) => {
      const vector =
        row.vector instanceof Uint8Array
          ? new Float32Array(
              row.vector.buffer.slice(
                row.vector.byteOffset,
                row.vector.byteOffset + row.vector.byteLength,
              ),
            )
          : undefined;
      return {
        id: row.id,
        expected: Number(row.length) % 1024,
        actual: vector?.findIndex((value) => value > 0.5),
      };
    });
}

// The AI SDK fails a batch at its first refused request and leaves the others
// in flight. One that is late gets the answer of the next handler, or leaves
// for the real network once its interception is closed.
async function everyTextAsked(
  t: TestContext,
  inputs: readonly string[][],
  texts: number,
) {
  await waitFor(() => assert.equal(inputs.flat().length, texts), {
    signal: t.signal,
  });
}

// The index of tasks with these titles, each of a different length, built
// while OpenRouter refuses the key, so every task waits for its vector. The
// next sync then embeds all of them in one batch.
async function indexWaitingForVectors(
  t: TestContext,
  directory: string,
  titles: readonly string[],
) {
  const database = open(join(directory, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  tasks.replaceList(
    inbox,
    0,
    titles.map((title, index) => googleTask(`long-${index}`, title)),
  );
  const refused: string[][] = [];
  const server = new Msw().intercept(
    http.post<never, { input: string[] }>(
      'https://openrouter.ai/api/v1/embeddings',
      async ({ request }) => {
        refused.push((await request.json()).input);
        return HttpResponse.json(
          { error: { message: 'User not found.', code: 401 } },
          { status: 401 },
        );
      },
    ),
  );
  const search = new TaskSearch({
    directory,
    tasks,
    model: openRouterEmbeddingModel('test-key'),
  });
  await search.refresh();
  await everyTextAsked(t, refused, titles.length);
  return { database, server, search };
}

test('a batch goes out in requests that each hold at most 32,000 bytes of text, and every task gets its own vector', async (t) => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  // Two bytes a character: the three together are under 32,000 characters and
  // over 32,000 bytes, and two of them fit in one request.
  const { database, server, search } = await indexWaitingForVectors(
    t,
    folder.path,
    [7_000, 7_001, 7_002].map((size) => 'é'.repeat(size)),
  );
  using _database = database;
  await using _server = server;
  const { handler, inputs } = boundedEmbeddings(1_000_000);
  server.server.use(handler);

  assert.deepEqual(await search.refresh(), { withoutVectors: 0 });

  assert.equal(inputs.flat().length, 3);
  const bytes = inputs.map((input) => Buffer.byteLength(input.join('')));
  assert.equal(bytes.length, 2, `requests of ${bytes.join(', ')} bytes`);
  assert.ok(
    bytes.every((size) => size <= 32_000),
    `requests of ${bytes.join(', ')} bytes`,
  );
  const vectors = storedVectors(folder.path);
  assert.deepEqual(
    vectors.map(({ id, actual }) => [id, actual]),
    vectors.map(({ id, expected }) => [id, expected]),
  );
});

test('one task longer than the context goes alone, and its refusal fails every task of its batch', async (t) => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  const { database, server, search } = await indexWaitingForVectors(
    t,
    folder.path,
    [100, 40_000, 101].map((size) => 'x'.repeat(size)),
  );
  using _database = database;
  await using _server = server;
  const { handler, inputs } = boundedEmbeddings(32_768);
  server.server.use(handler);

  assert.deepEqual(await search.refresh(), { withoutVectors: 3 });
  await everyTextAsked(t, inputs, 3);

  assert.deepEqual(
    inputs
      .filter((input) => input.some((text) => text.length >= 40_000))
      .map((input) => input.length),
    [1],
  );
  using index = open(join(folder.path, 'search.sqlite'), {
    readOnly: true,
  });
  assert.deepEqual(
    index
      .prepare('SELECT status, error FROM tasks_embeddings')
      .all()
      .map((row) => [row.status, row.error]),
    Array.from({ length: 3 }, () => [
      'failed',
      'No endpoints found for qwen/qwen3-embedding-8b.',
    ]),
  );
});

test('OPENROUTER_API_KEY of the environment is the key, before the keyring', async () => {
  const key = await openRouterApiKey({ OPENROUTER_API_KEY: 'from-env' });

  assert.equal(key, 'from-env');
});

test(
  'with no OPENROUTER_API_KEY, or an empty one, the key is read from the keyring item of service openrouter and account agent-backlog',
  {
    skip:
      process.platform === 'linux'
        ? false
        : 'only on Linux does an environment variable make the keyring unreachable',
  },
  () => {
    // The real item is a live secret, so the read goes to a session bus with nothing behind it: the error of the
    // keyring names the item the read asked for.
    const module = new URL('./openrouter-embedding-model.ts', import.meta.url)
      .href;
    const script = `
      import { openRouterApiKey } from ${JSON.stringify(module)};
      const read = async (env) => {
        try {
          return { key: await openRouterApiKey(env) };
        } catch (error) {
          return { error: error.name, service: error.service, account: error.account };
        }
      };
      console.log(JSON.stringify([await read({}), await read({ OPENROUTER_API_KEY: '' })]));
    `;

    const stdout = execFileSync(
      process.execPath,
      ['--input-type=module', '--eval', script],
      {
        env: {
          ...process.env,
          DBUS_SESSION_BUS_ADDRESS: 'unix:path=/nonexistent',
        },
        encoding: 'utf8',
      },
    );

    const unavailable = {
      error: 'KeyringUnavailableError',
      service: 'openrouter',
      account: 'agent-backlog',
    };
    assert.deepEqual(JSON.parse(stdout), [unavailable, unavailable]);
  },
);
