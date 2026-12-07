import assert from 'node:assert/strict';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

import type { Embedder, TokenCounter } from './embedder.ts';
import { type CachedDocument, VectorCache } from './vector-cache.ts';

// An embedder whose vector is a fixed value followed by the passage length, which records the
// passages it embedded and counts one token for each word.
class CountingEmbedder implements Embedder {
  readonly id: string;
  readonly #value: number;
  readonly passages: string[] = [];

  constructor(id: string, value: number) {
    this.id = id;
    this.#value = value;
  }

  async embedPassages(texts: string[]): Promise<number[][]> {
    this.passages.push(...texts);
    return texts.map((text) => [this.#value, text.trim().length]);
  }

  async embedQuery(): Promise<number[]> {
    return [this.#value];
  }

  async tokenizer(): Promise<TokenCounter> {
    return {
      name: 'words',
      count: (text) => text.split(/\s+/).filter(Boolean).length,
    };
  }
}

async function documentsIn(
  dir: string,
  texts: Record<string, string>,
): Promise<CachedDocument[]> {
  return Promise.all(
    Object.entries(texts).map(async ([name, text]) => {
      const path = join(dir, `${name}.md`);
      await writeFile(path, text);
      return { path, text };
    }),
  );
}

const savedKeys = async (path: string) =>
  (await readFile(path, 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const entry: unknown = JSON.parse(line);
      assert.ok(
        typeof entry === 'object' &&
          entry !== null &&
          'path' in entry &&
          'key' in entry &&
          typeof entry.path === 'string' &&
          typeof entry.key === 'string',
      );
      return { path: entry.path, key: entry.key };
    });

test('a cache embeds every memory again when the model changes, and keeps no vector of the old model', async () => {
  await using dir = await new TemporaryFiles().directory('memory-vectors-');
  const path = join(dir.path, 'vectors.ndjson');
  const [first, second, notLoaded] = await documentsIn(dir.path, {
    first: 'first',
    second: 'second',
    'not-loaded': 'not loaded',
  });
  await new VectorCache({
    path,
    embedder: new CountingEmbedder('old', 1),
    chunking: { kind: 'off' },
  }).embed([first!, second!, notLoaded!]);

  const { vectors, embedded } = await new VectorCache({
    path,
    embedder: new CountingEmbedder('new', 2),
    chunking: { kind: 'off' },
  }).embed([first!, second!]);

  assert.equal(embedded, 2);
  assert.deepEqual(vectors, [[[2, 5]], [[2, 6]]]);
  const saved = await savedKeys(path);
  assert.deepEqual(
    saved.map((entry) => entry.path),
    [first!.path, second!.path],
  );
  assert.ok(saved.every((entry) => entry.key.includes('"new"')));
});

test('a cache drops the vector of a memory whose file is gone', async () => {
  await using dir = await new TemporaryFiles().directory('memory-vectors-');
  const path = join(dir.path, 'vectors.ndjson');
  const [kept, deleted] = await documentsIn(dir.path, {
    kept: 'kept',
    deleted: 'deleted',
  });
  const embedder = new CountingEmbedder('model', 1);
  await new VectorCache({ path, embedder, chunking: { kind: 'off' } }).embed([
    kept!,
    deleted!,
  ]);
  await rm(deleted!.path);
  const [added] = await documentsIn(dir.path, { added: 'added' });

  await new VectorCache({ path, embedder, chunking: { kind: 'off' } }).embed([
    kept!,
    added!,
  ]);

  const saved = (await savedKeys(path)).map((entry) => entry.path);
  assert.deepEqual(saved.sort(), [added!.path, kept!.path].sort());
});

test('with chunking on, a cache keeps one vector for each chunk that @eltjs/chunking cuts in the embedder tokens, each chunk starting with the overlap of the one before', async () => {
  await using dir = await new TemporaryFiles().directory('memory-vectors-');
  const embedder = new CountingEmbedder('model', 3);
  const [long, short] = await documentsIn(dir.path, {
    long: 'one two three four five six seven eight nine ten',
    short: 'tiny',
  });

  const { vectors } = await new VectorCache({
    path: join(dir.path, 'vectors.ndjson'),
    embedder,
    chunking: { kind: 'on', tokens: 4, overlap: 1 },
  }).embed([long!, short!]);

  // Each memory gets the vectors of its own chunks, in order: their lengths are 18, 19, 20 and 4.
  assert.deepEqual(vectors, [
    [
      [3, 18],
      [3, 19],
      [3, 20],
    ],
    [[3, 4]],
  ]);
  assert.deepEqual(
    embedder.passages.map((passage) => passage.trim()),
    [
      'one two three four',
      'four five six seven',
      'seven eight nine ten',
      'tiny',
    ],
  );
});

test('a change of chunking embeds every memory again', async () => {
  await using dir = await new TemporaryFiles().directory('memory-vectors-');
  const path = join(dir.path, 'vectors.ndjson');
  const embedder = new CountingEmbedder('model', 1);
  const documents = await documentsIn(dir.path, {
    first: 'one two three four five',
    second: 'six seven',
  });
  await new VectorCache({ path, embedder, chunking: { kind: 'off' } }).embed(
    documents,
  );

  const { embedded } = await new VectorCache({
    path,
    embedder,
    chunking: { kind: 'on', tokens: 2, overlap: 0 },
  }).embed(documents);

  assert.equal(embedded, 2);
});
