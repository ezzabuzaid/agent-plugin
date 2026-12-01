import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';
import { open } from '@zukhruf/sqlite-open';
import { Msw } from '@zukhruf/testing/msw';
import { HttpResponse, http } from 'msw';

import { BacklogRepository } from '../database/backlog-repository.ts';
import { BacklogSearch } from './backlog-search.ts';
import { openRouterEmbeddingModel } from './openrouter-embedding-model.ts';

const repository = {
  name: 'text2sql',
  gitCommonDirectory: '/tmp/text2sql/.git',
};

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
  await using folder = await new TemporaryFiles().directory('backlog-search-');
  await using server = new Msw().intercept(openRouterEmbeddings());
  const backlog = new BacklogRepository(folder.path);
  try {
    const item = backlog.create(repository, {
      title: 'session ends after token expiry',
      kind: 'defect',
      workType: 'unplanned',
    });
    const search = new BacklogSearch({
      directory: folder.path,
      repository: backlog,
      model: openRouterEmbeddingModel('test-key'),
      clock: globalThis,
    });

    const found = await search.similar(
      'user is signed out unexpectedly',
      {},
      10,
    );

    assert.deepEqual(found, { found: 'by meaning and words', ids: [item.id] });
    const bodies = await Promise.all(
      server.requests.map(async (request) => JSON.parse(await request.text())),
    );
    // One call embeds the item in the pass, one embeds the query.
    assert.equal(bodies.length, 2);
    for (const body of bodies) {
      assert.equal(body.model, 'qwen/qwen3-embedding-8b');
      assert.equal(body.dimensions, 1024);
      assert.deepEqual(body.provider, {
        order: ['deepinfra'],
        allow_fallbacks: false,
      });
    }
  } finally {
    backlog.close();
  }
});

test('the stored vectors name the provider that made them', async () => {
  await using folder = await new TemporaryFiles().directory('backlog-search-');
  await using _server = new Msw().intercept(openRouterEmbeddings());
  const backlog = new BacklogRepository(folder.path);
  try {
    backlog.create(repository, {
      title: 'session ends after token expiry',
      kind: 'defect',
      workType: 'unplanned',
    });
    const search = new BacklogSearch({
      directory: folder.path,
      repository: backlog,
      model: openRouterEmbeddingModel('test-key'),
      clock: globalThis,
    });

    await search.similar('user is signed out unexpectedly', {}, 10);

    // The model column of the passage vectors is the model identity of the
    // vectorizer's contract; a new identity makes every vector again, so a
    // change of provider never mixes two providers' vectors.
    using database = open(join(folder.path, 'search.sqlite'), {
      readOnly: true,
    });
    assert.deepEqual(
      database
        .prepare('SELECT DISTINCT model FROM backlog_passage_vectors')
        .all()
        .map((row) => row.model),
      ['openrouter/qwen/qwen3-embedding-8b:deepinfra (1024 dimensions)'],
    );
  } finally {
    backlog.close();
  }
});

test('with no key, a pass sends no request to OpenRouter and a keyword search works', async () => {
  await using folder = await new TemporaryFiles().directory('backlog-search-');
  // No handler: the interception fails any request and records it.
  await using server = new Msw().intercept();
  const backlog = new BacklogRepository(folder.path);
  try {
    const item = backlog.create(repository, {
      title: 'rename the user table',
      kind: 'debt',
      workType: 'internal',
    });
    const search = new BacklogSearch({
      directory: folder.path,
      repository: backlog,
      model: openRouterEmbeddingModel(undefined),
      clock: globalThis,
    });

    assert.deepEqual(await search.keywords('user', {}), [item.id]);
    assert.deepEqual(server.requests, []);
  } finally {
    backlog.close();
  }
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
       FROM backlog_passages AS p
       LEFT JOIN backlog_passage_vectors AS v ON v.id = p.id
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

// The characters of each request for passages: a search by meaning also
// embeds its query, after Qwen3's instruction, in a request of its own.
const requestChars = async (requests: readonly Request[]) =>
  (
    await Promise.all(
      requests.map(
        async (request): Promise<string[]> =>
          JSON.parse(await request.text()).input,
      ),
    )
  )
    .filter((input) => !input.every((text) => text.startsWith('Instruct:')))
    .map((input) => input.join('').length);

// Items whose passages are long: a title of a few letters and a description
// of `size` characters, each a different length.
function addLongItems(backlog: BacklogRepository, sizes: readonly number[]) {
  for (const [index, size] of sizes.entries()) {
    backlog.create(repository, {
      title: `long ${index}`,
      description: 'x'.repeat(size),
      kind: 'debt',
      workType: 'internal',
    });
  }
}

const revoked = () =>
  HttpResponse.json(
    { error: { message: 'User not found.', code: 401 } },
    { status: 401 },
  );

// The index of the items, built while OpenRouter refuses the key, so every
// item waits for its vector. The next pass, of a search by meaning (a keyword
// search runs none, since its index holds every write), then asks for all of
// them in one call: the copy commits nothing new, so no refresh of a commit
// splits them.
async function indexWaitingForVectors(
  directory: string,
  sizes: readonly number[],
) {
  const backlog = new BacklogRepository(directory);
  addLongItems(backlog, sizes);
  const server = new Msw().intercept(
    http.post('https://openrouter.ai/api/v1/embeddings', revoked),
  );
  const search = new BacklogSearch({
    directory,
    repository: backlog,
    model: openRouterEmbeddingModel('test-key'),
    clock: globalThis,
  });
  await search.keywords('long', {});
  return { backlog, server, search, before: server.requests.length };
}

test('a batch over the character budget goes as several requests, each under it, and every item gets its own vector', async () => {
  await using folder = await new TemporaryFiles().directory('backlog-search-');
  const { backlog, server, search, before } = await indexWaitingForVectors(
    folder.path,
    [30_000, 30_001, 30_002],
  );
  await using _server = server;
  try {
    server.server.use(boundedEmbeddings(1_000_000));

    await search.similar('long', {}, 10);

    const sizes = await requestChars(server.requests.slice(before));
    assert.ok(sizes.length >= 2, `one request of ${sizes.join(', ')} chars`);
    for (const size of sizes) assert.ok(size <= 72_000, `${size} chars`);
    const vectors = storedVectors(folder.path);
    assert.equal(vectors.length, 3);
    for (const { id, expected, actual } of vectors) {
      assert.equal(actual, expected, `the vector of passage ${id}`);
    }
  } finally {
    backlog.close();
  }
});

test('a batch that the provider still refuses for its length is halved until each half fits', async () => {
  await using folder = await new TemporaryFiles().directory('backlog-search-');
  // 60,000 characters: under the budget, over what the provider takes.
  const { backlog, server, search, before } = await indexWaitingForVectors(
    folder.path,
    [20_000, 20_001, 20_002],
  );
  await using _server = server;
  try {
    server.server.use(boundedEmbeddings(50_000));

    await search.similar('long', {}, 10);

    const sizes = await requestChars(server.requests.slice(before));
    assert.equal(sizes.length, 3, `requests of ${sizes.join(', ')} chars`);
    assert.ok((sizes[0] ?? 0) > 50_000);
    const vectors = storedVectors(folder.path);
    assert.equal(vectors.length, 3);
    for (const { id, expected, actual } of vectors) {
      assert.equal(actual, expected, `the vector of passage ${id}`);
    }
  } finally {
    backlog.close();
  }
});

test('one item longer than every provider takes fails alone, and its neighbours get their vectors', async () => {
  await using folder = await new TemporaryFiles().directory('backlog-search-');
  const { backlog, server, search, before } = await indexWaitingForVectors(
    folder.path,
    [20_000, 60_000, 20_001],
  );
  await using _server = server;
  try {
    server.server.use(boundedEmbeddings(50_000));

    await search.similar('long', {}, 10);

    const vectors = storedVectors(folder.path);
    assert.equal(vectors.length, 3);
    for (const { id, length, expected, actual } of vectors) {
      assert.equal(
        actual,
        length > 50_000 ? undefined : expected,
        `the vector of passage ${id}, ${length} characters`,
      );
    }
    {
      using database = open(join(folder.path, 'search.sqlite'), {
        readOnly: true,
      });
      assert.deepEqual(
        database
          .prepare(
            `SELECT length(t.text) AS length, v.status, v.error
             FROM backlog_chunk_vectors AS v
             JOIN backlog_chunk_texts AS t ON t.id = v.id
             WHERE v.status <> 'computed'`,
          )
          .all()
          .map((row) => [row.status, row.error, row.length]),
        [
          [
            'failed',
            `The input of ${vectors.find(({ length }) => length > 50_000)?.length} characters is longer than the context of every provider that serves qwen/qwen3-embedding-8b (DeepInfra: 32,768 tokens).`,
            vectors.find(({ length }) => length > 50_000)?.length,
          ],
        ],
      );
    }
    // The long value went alone, and never in a request with another.
    const inputs: string[][] = await Promise.all(
      server.requests
        .slice(before)
        .map(async (request) => JSON.parse(await request.text()).input),
    );
    for (const input of inputs) {
      const long = input.filter((text) => text.length > 50_000);
      assert.ok(long.length === 0 || input.length === 1, `${input.length}`);
    }
  } finally {
    backlog.close();
  }
});

test('a refusal that is not about length is not halved', async () => {
  await using folder = await new TemporaryFiles().directory('backlog-search-');
  const { backlog, server, search, before } = await indexWaitingForVectors(
    folder.path,
    [20_000, 20_001, 20_002],
  );
  await using _server = server;
  try {
    await search.similar('long', {}, 10);

    assert.equal(server.requests.length - before, 1);
    assert.deepEqual(
      storedVectors(folder.path).map(({ actual }) => actual),
      [undefined, undefined, undefined],
    );
  } finally {
    backlog.close();
  }
});
