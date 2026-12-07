import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';
import { open } from '@zukhruf/sqlite-open';
import { Msw } from '@zukhruf/testing/msw';
import { HttpResponse, http } from 'msw';

import { type Task, TasksDatabase } from '../tasks-database.ts';
import {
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
  const bodies = await Promise.all(
    server.requests.map(async (request) => JSON.parse(await request.text())),
  );
  // One call embeds the task in the sync, one embeds the query.
  assert.equal(bodies.length, 2);
  for (const body of bodies) {
    assert.equal(body.model, 'qwen/qwen3-embedding-8b');
    assert.equal(body.dimensions, 1024);
    assert.deepEqual(body.provider, {
      order: ['deepinfra'],
      allow_fallbacks: false,
    });
  }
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
});

// OpenRouter's embeddings endpoint with a provider of a bounded context: it
// sums the input of the whole request and, past the limit, answers what
// OpenRouter answers when its context-length filter drops every provider
// (HTTP 404, the body of the probe in m5/openrouter.md).
function boundedEmbeddings(limitChars: number) {
  return http.post<never, { input: string[]; dimensions: number }>(
    'https://openrouter.ai/api/v1/embeddings',
    async ({ request }) => {
      const body = await request.json();
      if (body.input.join('').length > limitChars) {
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
        length: Number(row.length),
        expected: Number(row.length) % 1024,
        actual: vector?.findIndex((value) => value > 0.5),
      };
    });
}

const requestChars = async (requests: readonly Request[]) =>
  Promise.all(
    requests.map(async (request) => {
      const body = JSON.parse(await request.text());
      return body.input.join('').length;
    }),
  );

const revoked = () =>
  HttpResponse.json(
    { error: { message: 'User not found.', code: 401 } },
    { status: 401 },
  );

// The index of long tasks, each a title of `size` characters of a different
// length, built while OpenRouter refuses the key, so every task waits for its
// vector. The next sync then asks for all of them in one call.
async function indexWaitingForVectors(
  directory: string,
  sizes: readonly number[],
) {
  const database = open(join(directory, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  tasks.replaceList(
    inbox,
    0,
    sizes.map((size, index) => googleTask(`long-${index}`, 'x'.repeat(size))),
  );
  const server = new Msw().intercept(
    http.post('https://openrouter.ai/api/v1/embeddings', revoked),
  );
  const search = new TaskSearch({
    directory,
    tasks,
    model: openRouterEmbeddingModel('test-key'),
  });
  await search.refresh();
  return { database, server, search, before: server.requests.length };
}

test('a batch over the character budget goes as several requests, each under it, and every task gets its own vector', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  const { database, server, search, before } = await indexWaitingForVectors(
    folder.path,
    [30_000, 30_001, 30_002],
  );
  using _database = database;
  await using _server = server;
  server.server.use(boundedEmbeddings(1_000_000));

  await search.refresh();

  const sizes = await requestChars(server.requests.slice(before));
  assert.ok(sizes.length >= 2, `one request of ${sizes.join(', ')} chars`);
  for (const size of sizes) assert.ok(size <= 72_000, `${size} chars`);
  const vectors = storedVectors(folder.path);
  assert.equal(vectors.length, 3);
  for (const { id, expected, actual } of vectors) {
    assert.equal(actual, expected, `the vector of passage ${id}`);
  }
});

test('a batch that the provider still refuses for its length is halved until each half fits', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  // 60,000 characters: under the budget, over what the provider takes.
  const { database, server, search, before } = await indexWaitingForVectors(
    folder.path,
    [20_000, 20_001, 20_002],
  );
  using _database = database;
  await using _server = server;
  server.server.use(boundedEmbeddings(50_000));

  await search.refresh();

  const sizes = await requestChars(server.requests.slice(before));
  assert.equal(sizes.length, 3, `requests of ${sizes.join(', ')} chars`);
  assert.ok(sizes[0] > 50_000);
  const vectors = storedVectors(folder.path);
  assert.equal(vectors.length, 3);
  for (const { id, expected, actual } of vectors) {
    assert.equal(actual, expected, `the vector of passage ${id}`);
  }
});

test('one task longer than every provider takes fails alone, and its neighbours get their vectors', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  const { database, server, search, before } = await indexWaitingForVectors(
    folder.path,
    [20_000, 60_000, 20_001],
  );
  using _database = database;
  await using _server = server;
  server.server.use(boundedEmbeddings(50_000));

  await search.refresh();

  const vectors = storedVectors(folder.path);
  assert.equal(vectors.length, 3);
  for (const { id, length, expected, actual } of vectors) {
    assert.equal(
      actual,
      length > 50_000 ? undefined : expected,
      `the vector of passage ${id}, ${length} characters`,
    );
  }
  const long = vectors.find(({ length }) => length > 50_000)?.length;
  using index = open(join(folder.path, 'search.sqlite'), {
    readOnly: true,
  });
  assert.deepEqual(
    index
      .prepare(
        `SELECT length(t.text) AS length, v.status, v.error
         FROM tasks_embeddings AS v
         JOIN tasks_passage_texts AS t ON t.id = v.id
         WHERE v.status <> 'computed'`,
      )
      .all()
      .map((row) => [row.status, row.error, row.length]),
    [
      [
        'failed',
        `The input of ${long} characters is longer than the context of every provider that serves qwen/qwen3-embedding-8b (DeepInfra: 32,768 tokens).`,
        long,
      ],
    ],
  );
  // The long value went alone, and never in a request with another.
  const inputs: string[][] = await Promise.all(
    server.requests
      .slice(before)
      .map(async (request) => JSON.parse(await request.text()).input),
  );
  for (const input of inputs) {
    const longer = input.filter((text) => text.length > 50_000);
    assert.ok(longer.length === 0 || input.length === 1, `${input.length}`);
  }
});

test('a refusal that is not about length is not halved', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  const { database, server, search, before } = await indexWaitingForVectors(
    folder.path,
    [20_000, 20_001, 20_002],
  );
  using _database = database;
  await using _server = server;

  await search.refresh();

  assert.equal(server.requests.length - before, 1);
  assert.deepEqual(
    storedVectors(folder.path).map(({ actual }) => actual),
    [undefined, undefined, undefined],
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
  async () => {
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

    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['--input-type=module', '--eval', script],
      {
        env: {
          ...process.env,
          DBUS_SESSION_BUS_ADDRESS: 'unix:path=/nonexistent',
        },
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
