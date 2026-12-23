import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { ClaudeCodeStore } from '@deepagents/trajectory';
import { Connection, Copy, IterableSource, Pipeline } from '@eltjs/elt';
import {
  SQLiteDestination,
  SQLiteSyncHistory,
  warehouse,
} from '@eltjs/elt-sqlite';
import { Vectorizer } from '@eltjs/vectorizer/sqlite';
import { env } from '@huggingface/transformers';
import { SemaphoreSlim } from '@zukhruf/async';
import { TemporaryFiles } from '@zukhruf/fs';
import { open } from '@zukhruf/sqlite-open';
import { MockEmbeddingModelV4 } from 'ai/test';

import { MODEL_CACHE_DIR } from '../model-cache.ts';
import { loadProjects } from '../projects.ts';
import { BGE_SMALL_EN_V15 } from './embedder.ts';
import { MemoryIndex } from './memory-index.ts';
import { RecallSearch } from './recall-search.ts';
import { type Chunking, type DenseSettings, MINILM_L6 } from './settings.ts';

// Memories as Claude Code writes them, read back through the store that recall reads.
async function memoriesIn(
  root: string,
  memories: { name: string; description: string; body: string }[],
) {
  const folder = join(root, '.claude', 'projects', '-work-app', 'memory');
  await mkdir(folder, { recursive: true });
  for (const { name, description, body } of memories)
    await writeFile(
      join(folder, `${name}.md`),
      `---\nname: ${name}\ndescription: ${description}\ntype: reference\n---\n${body}\n`,
    );
  const projects = await loadProjects(
    new ClaudeCodeStore({ root: join(root, '.claude') }),
    undefined,
  );
  return projects.flatMap((project) => project.memories);
}

const bge = (chunking: Chunking): DenseSettings => ({
  embedder: BGE_SMALL_EN_V15,
  chunking,
});

const names = (ranked: readonly { item: { name: string } }[]) =>
  ranked.map(({ item }) => item.name);

test('a BM25-only search loads no model and ranks first the memory that holds the query words', async () => {
  await using root = await new TemporaryFiles().directory('memory-search-');
  const memories = await memoriesIn(root.path, [
    {
      name: 'soup',
      description: 'a recipe',
      body: 'Pumpkin soup with ginger.',
    },
    {
      name: 'sqlite',
      description: 'a database note',
      body: 'Set busy_timeout before WAL.',
    },
  ]);
  const search = RecallSearch.over({
    settings: {
      text: 'full',
      search: { kind: 'bm25', bm25: { k1: 1.2, b: 0.75 } },
      reranker: { kind: 'off' },
    },
    memories,
    // An empty model folder with downloads off: any model load would throw.
    models: join(root.path, 'models'),
  });
  const allowRemoteModels = env.allowRemoteModels;
  env.allowRemoteModels = false;

  try {
    const { ranked } = await search.search('busy_timeout WAL', 2);

    assert.equal(
      ranked[0]?.item,
      memories.find(({ name }) => name === 'sqlite'),
    );
  } finally {
    env.allowRemoteModels = allowRemoteModels;
  }
});

test('a dense-only search embeds the corpus and finds a memory that shares no word with the query', async () => {
  await using root = await new TemporaryFiles().directory('memory-search-');
  const memories = await memoriesIn(root.path, [
    {
      name: 'soup',
      description: 'a recipe',
      body: 'Pumpkin soup with ginger and cream.',
    },
    {
      name: 'sqlite',
      description: 'a database note',
      body: 'Set busy_timeout before journal_mode WAL.',
    },
    {
      name: 'git',
      description: 'a version control note',
      body: 'Never stash in a shared checkout.',
    },
  ]);
  const index = await MemoryIndex.create({
    path: join(root.path, 'index', 'recall.sqlite'),
    memories,
    text: 'full',
    dense: bge({ kind: 'off' }),
    models: MODEL_CACHE_DIR,
  });

  const { embedded } = await index.refresh();
  const { ranked } = await RecallSearch.over({
    settings: {
      text: 'full',
      search: { kind: 'dense', dense: bge({ kind: 'off' }) },
      reranker: { kind: 'off' },
    },
    memories,
    models: MODEL_CACHE_DIR,
    index,
  }).search('what to cook for dinner with squash', 3);

  assert.equal(embedded, 3);
  assert.equal(names(ranked)[0], 'soup');
});

test('a refresh throws the count and the error of a memory that the model cannot embed', async () => {
  await using root = await new TemporaryFiles().directory('memory-search-');
  const memories = await memoriesIn(root.path, [
    {
      name: 'long',
      description: 'a long note',
      body: 'pumpkin '.repeat(700),
    },
  ]);
  const index = await MemoryIndex.create({
    path: join(root.path, 'index', 'recall.sqlite'),
    memories,
    text: 'full',
    // The model has 512 positions, so a text that this cap lets through fails inside it.
    dense: {
      embedder: { ...BGE_SMALL_EN_V15, maxTokens: 4096 },
      chunking: { kind: 'off' },
    },
    models: MODEL_CACHE_DIR,
  });

  await assert.rejects(index.refresh(), {
    message: /failed 0 memories and 1 vectors: .*512 by \d+/s,
  });
});

test('a dataset with failed rows that the index no longer declares does not stop a refresh', async () => {
  await using root = await new TemporaryFiles().directory('memory-search-');
  const path = join(root.path, 'index', 'recall.sqlite');
  await mkdir(join(root.path, 'index'));
  {
    using database = open(path);
    warehouse.apply(database, { rows: 'keep' });
  }
  const destination = new SQLiteDestination({ path });
  const notes = destination.table('earlier_notes');
  const source = new IterableSource({
    identity: 'earlier-version',
    streams: {
      notes: {
        description: 'The notes of an earlier version of the index.',
        jsonSchema: {
          type: 'object',
          description: 'A note.',
          properties: {
            path: { type: 'string', description: 'The path of the note.' },
            content: { type: 'string', description: 'The text of the note.' },
          },
          required: ['path', 'content'],
        },
        primaryKey: ['path'],
        snapshot: () => [{ path: 'soup.md', content: 'Pumpkin soup.' }],
      },
    },
  });
  await new Pipeline({
    clock: globalThis,
    history: new SQLiteSyncHistory(),
    connections: [
      new Connection({
        name: 'earlier',
        source,
        destination,
        steps: [
          new Copy(source.streams.notes, notes, {
            syncMode: 'full_refresh',
            destinationSyncMode: 'overwrite_dedup',
          }),
        ],
      }),
    ],
    derived: [
      new Vectorizer({
        into: destination,
        from: notes,
        name: 'earlier',
        description: 'The passages of the earlier version.',
        key: 'path',
        loading: { columns: ['content'] },
        chunking: 'none',
        embedding: {
          model: new MockEmbeddingModelV4({
            doEmbed: async () => {
              throw new Error('the earlier model is gone');
            },
          }),
          dimensions: 3,
          clock: globalThis,
        },
      }),
    ],
    admission: new SemaphoreSlim(1),
  }).run();
  const index = await MemoryIndex.create({
    path,
    memories: await memoriesIn(root.path, [
      { name: 'git', description: 'a note', body: 'Never stash.' },
    ]),
    text: 'full',
    dense: bge({ kind: 'off' }),
    models: MODEL_CACHE_DIR,
  });

  const { embedded } = await index.refresh();

  assert.equal(embedded, 1);
  using database = index.open();
  const leftover = database
    .prepare(
      `SELECT "failed" FROM "derived_status" WHERE "dataset" = 'earlier_embeddings'`,
    )
    .get();
  assert.equal(leftover?.failed, 1);
});

test('a hybrid search gives a memory that both lists hold once, with the reciprocal ranks of both', async () => {
  await using root = await new TemporaryFiles().directory('memory-search-');
  const memories = await memoriesIn(root.path, [
    {
      name: 'soup',
      description: 'a recipe',
      body: 'Pumpkin soup with ginger and cream.',
    },
    {
      name: 'sqlite',
      description: 'a sqlite database note',
      body: 'Set busy_timeout before journal_mode WAL in sqlite.',
    },
  ]);
  const dense = bge({ kind: 'off' });
  const index = await MemoryIndex.create({
    path: join(root.path, 'index', 'recall.sqlite'),
    memories,
    text: 'full',
    dense,
    models: MODEL_CACHE_DIR,
  });
  await index.refresh();

  const { ranked } = await RecallSearch.over({
    settings: {
      text: 'full',
      search: { kind: 'hybrid', dense, bm25: { k1: 1.2, b: 0.75 }, rrfK: 60 },
      reranker: { kind: 'off' },
    },
    memories,
    models: MODEL_CACHE_DIR,
    index,
  }).search('sqlite database busy_timeout', 8);

  assert.deepEqual(
    ranked.map(({ item, score }) => [item.name, score]),
    [
      ['sqlite', 2 / 61],
      ['soup', 2 / 62],
    ],
  );
});

test('with description text, words found only in a body do not count', async () => {
  await using root = await new TemporaryFiles().directory('memory-search-');
  const memories = await memoriesIn(root.path, [
    {
      name: 'in-body',
      description: 'a database note',
      body: 'Pumpkin soup appears only here.',
    },
    {
      name: 'in-description',
      description: 'pumpkin soup recipe',
      body: 'Cook it slowly.',
    },
  ]);
  const rank = (text: 'description' | 'full') =>
    RecallSearch.over({
      settings: {
        text,
        search: { kind: 'bm25', bm25: { k1: 1.2, b: 0.75 } },
        reranker: { kind: 'off' },
      },
      memories,
      models: MODEL_CACHE_DIR,
    }).search('pumpkin soup', 2);
  const bodyScore = (result: Awaited<ReturnType<typeof rank>>) =>
    result.ranked.find(({ item }) => item.name === 'in-body')?.score;

  const description = await rank('description');
  const full = await rank('full');

  assert.equal(names(description.ranked)[0], 'in-description');
  assert.equal(bodyScore(description), 0);
  assert.ok((bodyScore(full) ?? 0) > 0);
});

test('the reranker reads only the depth candidates, so the result holds at most depth memories', async () => {
  await using root = await new TemporaryFiles().directory('memory-search-');
  const memories = await memoriesIn(root.path, [
    { name: 'a', description: 'triage a bug', body: 'Reproduce first.' },
    {
      name: 'b',
      description: 'tests without hooks',
      body: 'Arrange, act, assert.',
    },
    { name: 'c', description: 'a soup recipe', body: 'Pumpkin soup.' },
    { name: 'd', description: 'sqlite locks', body: 'busy_timeout first.' },
  ]);
  const search = RecallSearch.over({
    settings: {
      text: 'full',
      search: { kind: 'bm25', bm25: { k1: 1.2, b: 0.75 } },
      reranker: { kind: 'on', model: MINILM_L6, depth: 2, textChars: 1500 },
    },
    memories,
    models: MODEL_CACHE_DIR,
  });

  const { ranked } = await search.search('how to triage a bug', 8);

  assert.equal(ranked.length, 2);
});

test('with chunking on, a memory whose match lies past the model input cap scores higher than with chunking off', async () => {
  await using root = await new TemporaryFiles().directory('memory-search-');
  // About 800 tokens of unrelated text, then the match: past bge-small's 512.
  const filler =
    'The quarterly logistics report lists warehouse shelving inventory counts. '.repeat(
      80,
    );
  const memories = await memoriesIn(root.path, [
    {
      name: 'long',
      description: 'a long note',
      body: `${filler}\n\nPumpkin soup with ginger is the family recipe.`,
    },
    {
      name: 'short',
      description: 'a short note',
      body: 'Never stash in a shared checkout.',
    },
  ]);
  const score = async (chunking: Chunking) => {
    const dense = bge(chunking);
    const index = await MemoryIndex.create({
      path: join(root.path, 'index', `${chunking.kind}.sqlite`),
      memories,
      text: 'full',
      dense,
      models: MODEL_CACHE_DIR,
    });
    await index.refresh();
    const { ranked } = await RecallSearch.over({
      settings: {
        text: 'full',
        search: { kind: 'dense', dense },
        reranker: { kind: 'off' },
      },
      memories,
      models: MODEL_CACHE_DIR,
      index,
    }).search('pumpkin soup recipe', 2);
    return ranked.find(({ item }) => item.name === 'long')?.score ?? Number.NaN;
  };

  const whole = await score({ kind: 'off' });
  const chunked = await score({ kind: 'on', tokens: 256, overlap: 0 });

  assert.ok(chunked > whole + 0.1, `chunked ${chunked} against whole ${whole}`);
});

test('BM25 applies its k1 and b: b weighs document length, k1 how much a repeated word counts', async () => {
  await using root = await new TemporaryFiles().directory('memory-search-');
  const padding = 'unrelated words about other topics entirely '.repeat(10);
  const memories = await memoriesIn(root.path, [
    { name: 'short', description: 'note', body: 'pumpkin' },
    { name: 'long', description: 'note', body: `pumpkin ${padding}` },
    { name: 'repeated', description: 'note', body: 'pumpkin pumpkin pumpkin' },
  ]);
  const scores = async (k1: number, b: number) => {
    const { ranked } = await RecallSearch.over({
      settings: {
        text: 'full',
        search: { kind: 'bm25', bm25: { k1, b } },
        reranker: { kind: 'off' },
      },
      memories,
      models: MODEL_CACHE_DIR,
    }).search('pumpkin', 3);
    return Object.fromEntries(
      ranked.map(({ item, score }) => [item.name, score]),
    );
  };

  const noLength = await scores(1.2, 0);
  const fullLength = await scores(1.2, 1);
  const saturated = await scores(0.01, 0);
  const linear = await scores(100, 0);

  assert.ok(Math.abs((noLength.short ?? 0) - (noLength.long ?? 1)) < 1e-9);
  assert.ok((fullLength.short ?? 0) > 1.5 * (fullLength.long ?? 0));
  assert.ok((saturated.repeated ?? 0) < 1.05 * (saturated.short ?? 0));
  assert.ok((linear.repeated ?? 0) > 2 * (linear.short ?? 0));
});

test('a filter narrows both sides of a hybrid search to the memories it reads', async () => {
  await using root = await new TemporaryFiles().directory('memory-search-');
  const folder = join(root.path, '.claude', 'projects');
  const write = async (project: string, name: string, type: string) => {
    await mkdir(join(folder, project, 'memory'), { recursive: true });
    await writeFile(
      join(folder, project, 'memory', `${name}.md`),
      `---\nname: ${name}\ndescription: sqlite busy_timeout note\ntype: ${type}\n---\nSet busy_timeout before WAL.\n`,
    );
  };
  await write('-work-app', 'app-feedback', 'feedback');
  await write('-work-app', 'app-reference', 'reference');
  await write('-work-other', 'other-feedback', 'feedback');
  const memories = (
    await loadProjects(
      new ClaudeCodeStore({ root: join(root.path, '.claude') }),
      undefined,
    )
  ).flatMap((project) => project.memories);
  const dense = bge({ kind: 'off' });
  const index = await MemoryIndex.create({
    path: join(root.path, 'index', 'recall.sqlite'),
    memories,
    text: 'full',
    dense,
    models: MODEL_CACHE_DIR,
  });
  await index.refresh();

  const { ranked } = await RecallSearch.over({
    settings: {
      text: 'full',
      search: { kind: 'hybrid', dense, bm25: { k1: 1.2, b: 0.75 }, rrfK: 60 },
      reranker: { kind: 'off' },
    },
    memories,
    filter: { type: 'feedback', projects: ['-work-app'] },
    models: MODEL_CACHE_DIR,
    index,
  }).search('sqlite busy_timeout', 8);

  assert.deepEqual(names(ranked), ['app-feedback']);
});
