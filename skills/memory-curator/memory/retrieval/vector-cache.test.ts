import assert from 'node:assert/strict';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

import type { Memory } from '../domain.ts';
import type { Embedder } from './embedder.ts';
import { VectorCache } from './vector-cache.ts';

class CountingEmbedder implements Embedder {
  readonly id: string;
  readonly #value: number;
  passages = 0;

  constructor(id: string, value: number) {
    this.id = id;
    this.#value = value;
  }

  async embedPassages(texts: string[]): Promise<number[][]> {
    this.passages += texts.length;
    return texts.map(() => [this.#value]);
  }

  async embedQuery(): Promise<number[]> {
    return [this.#value];
  }
}

async function memoriesIn(
  dir: string,
  names: string[],
): Promise<Pick<Memory, 'path' | 'text'>[]> {
  return Promise.all(
    names.map(async (name) => {
      const path = join(dir, `${name}.md`);
      await writeFile(path, name);
      return { path, text: () => name };
    }),
  );
}

test('a cache embeds every memory again when the model changes, and keeps no vector of the old model', async () => {
  await using dir = await new TemporaryFiles().directory('memory-vectors-');
  const path = join(dir.path, 'vectors.ndjson');
  const [first, second, notLoaded] = await memoriesIn(dir.path, [
    'first',
    'second',
    'not-loaded',
  ]);
  await new VectorCache({
    path,
    embedder: new CountingEmbedder('old', 1),
  }).embed([first!, second!, notLoaded!]);

  const { vectors, embedded } = await new VectorCache({
    path,
    embedder: new CountingEmbedder('new', 2),
  }).embed([first!, second!]);

  assert.equal(embedded, 2);
  assert.deepEqual(vectors, [[2], [2]]);
  const saved = await readFile(path, 'utf8');
  assert.doesNotMatch(saved, /not-loaded\.md/);
  assert.doesNotMatch(saved, /"model":"old"/);
});

test('a cache drops the vector of a memory whose file is gone', async () => {
  await using dir = await new TemporaryFiles().directory('memory-vectors-');
  const path = join(dir.path, 'vectors.ndjson');
  const [kept, deleted] = await memoriesIn(dir.path, ['kept', 'deleted']);
  const embedder = new CountingEmbedder('model', 1);
  await new VectorCache({ path, embedder }).embed([kept!, deleted!]);
  await rm(deleted!.path);
  const [added] = await memoriesIn(dir.path, ['added']);

  await new VectorCache({ path, embedder }).embed([kept!, added!]);

  const saved = await readFile(path, 'utf8');
  assert.match(saved, /kept\.md/);
  assert.doesNotMatch(saved, /deleted\.md/);
});
