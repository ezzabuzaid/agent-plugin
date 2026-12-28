import assert from 'node:assert/strict';
import {
  copyFile,
  open as openFile,
  readFile,
  readdir,
  rm,
  stat,
  truncate,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';
import { open } from '@zukhruf/sqlite-open';

import { BGE_SMALL_EN_V15 } from './embedder.ts';
import { IndexFiles } from './index-files.ts';
import { MemoryIndex } from './memory-index.ts';
import { RecallSearch } from './recall-search.ts';
import type { SearchableMemory } from './searchable-memory.ts';
import type { IndexedText } from './settings.ts';
import { MODEL_CACHE_DIR } from './testing/model-cache.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

const note = (name: string, body: string): SearchableMemory => ({
  path: `/projects/-work-app/memory/${name}.md`,
  project: '-work-app',
  type: 'reference',
  name,
  description: `a note about ${name}`,
  text: () => body,
});

const soup = note('soup', 'Pumpkin soup with ginger.');
const git = note('git', 'Never stash in a shared checkout.');

const dense = {
  embedder: BGE_SMALL_EN_V15,
  chunking: { kind: 'off' },
} as const;

const makeIndex = (options: {
  readonly root: string;
  readonly memories: readonly SearchableMemory[];
  readonly text?: IndexedText;
}) =>
  MemoryIndex.create({
    directory: join(options.root, 'index'),
    vectors: join(options.root, 'vectors.sqlite'),
    memories: options.memories,
    text: options.text ?? 'full',
    dense,
    models: MODEL_CACHE_DIR,
  });

const found = async (
  index: MemoryIndex,
  memories: readonly SearchableMemory[],
) => {
  const { ranked } = await RecallSearch.over({
    settings: {
      text: 'full',
      search: { kind: 'dense', dense },
      reranker: { kind: 'off' },
    },
    memories,
    models: MODEL_CACHE_DIR,
    index,
  }).search('what to cook for dinner with squash', 1);
  return ranked.map(({ item }) => item.name);
};

async function setAge(
  directory: string,
  names: readonly string[],
  days: number,
): Promise<void> {
  const used = new Date(Date.now() - days * DAY_MS);
  for (const name of names) await utimes(join(directory, name), used, used);
}

test('the same declaration gives the same file, and a changed one gives another', async () => {
  await using root = await new TemporaryFiles().directory('memory-index-');

  const first = await makeIndex({ root: root.path, memories: [soup] });
  const same = await makeIndex({ root: root.path, memories: [git] });
  const changed = await makeIndex({
    root: root.path,
    memories: [soup],
    text: 'description',
  });

  assert.equal(same.path, first.path);
  assert.notEqual(changed.path, first.path);
});

test('a refresh sends the model only the memory that changed', async () => {
  await using root = await new TemporaryFiles().directory('memory-index-');
  await (await makeIndex({ root: root.path, memories: [soup, git] })).refresh();
  const index = await makeIndex({
    root: root.path,
    memories: [soup, note('git', 'Never reset a shared checkout.')],
  });

  const { embedded } = await index.refresh();

  assert.equal(embedded, 1);
});

test('a changed declaration sends the model only the texts that no other version sent', async () => {
  await using root = await new TemporaryFiles().directory('memory-index-');
  const same = 'Pumpkin soup with ginger.';
  const memories = [{ ...note('soup', same), description: same }, git];
  await (await makeIndex({ root: root.path, memories })).refresh();
  const index = await makeIndex({
    root: root.path,
    memories,
    text: 'description',
  });

  const { embedded } = await index.refresh();

  assert.equal(embedded, 1);
});

/** What a file of this version's name can hold that this version did not put there. */
const damages: Record<string, (path: string) => Promise<void> | void> = {
  "a table of elt's that this version lacks": (path) => {
    using database = open(path);
    database.exec(`
      CREATE TABLE _elt_added_later (id INTEGER PRIMARY KEY) STRICT;
      INSERT INTO _elt_added_later VALUES (1);
      INSERT INTO zukhruf_schema_drift (name, kind, owner)
        VALUES ('_elt_added_later', 'table', '@eltjs/elt-sqlite/warehouse');
    `);
  },
  'a checkpoint table that this version lacks': (path) => {
    using database = open(path);
    database.exec(`
      CREATE TABLE zukhruf_checkpoint_added (id INTEGER PRIMARY KEY) STRICT;
      INSERT INTO zukhruf_checkpoint_added VALUES (1);
      INSERT INTO zukhruf_schema_drift (name, kind, owner)
        VALUES ('zukhruf_checkpoint_added', 'table', '@zukhruf/checkpoint/sqlite');
    `);
  },
  'another shape of the computed tables': (path) => {
    using database = open(path);
    database.exec(`
      ALTER TABLE raw_memories_chunks ADD COLUMN extra TEXT;
      ALTER TABLE raw_memories_embeddings ADD COLUMN extra TEXT;
      DELETE FROM zukhruf_checkpoints;
    `);
  },
  'half of its pages': async (path) => {
    await truncate(path, Math.floor((await stat(path)).size / 2));
  },
  'no database': async (path) => {
    await writeFile(path, 'this is no database, '.repeat(500));
  },
};

void test.each(Object.entries(damages), ([held, damage]) =>
  test(`an index that holds ${held} is built again and the model gets no text, at each of two turns`, async () => {
    await using root = await new TemporaryFiles().directory('memory-index-');
    const memories = [soup, git];
    const index = await makeIndex({ root: root.path, memories });
    await index.refresh();
    const turns = [];

    for (let turn = 0; turn < 2; turn++) {
      await damage(index.path);
      const { embedded } = await index.refresh();
      turns.push({ embedded, found: await found(index, memories) });
    }

    assert.deepEqual(turns, [
      { embedded: 0, found: ['soup'] },
      { embedded: 0, found: ['soup'] },
    ]);
  }),
);

test('a search builds the index again when the file fails only as the search reads it', async () => {
  await using root = await new TemporaryFiles().directory('memory-index-');
  const memories = [soup, git];
  const index = await makeIndex({ root: root.path, memories });
  await index.refresh();
  {
    using database = open(index.path);
    database.exec('DROP VIEW memories_passage_vectors');
  }

  assert.deepEqual(await found(index, memories), ['soup']);
});

test('a memory that cannot be read gives its own error, and the index stays', async () => {
  await using root = await new TemporaryFiles().directory('memory-index-');
  const index = await makeIndex({ root: root.path, memories: [soup] });
  await index.refresh();
  const before = await stat(index.path);
  const unreadable = {
    ...git,
    text: () => {
      throw new Error('the memory cannot be read');
    },
  };
  const next = await makeIndex({
    root: root.path,
    memories: [soup, unreadable],
  });

  await assert.rejects(next.refresh(), {
    message: 'the memory cannot be read',
  });

  assert.equal((await stat(index.path)).ino, before.ino);
  assert.deepEqual(await found(index, [soup]), ['soup']);
});

test('an index that fails again after it was built anew names its file', async () => {
  await using root = await new TemporaryFiles().directory('memory-index-');
  const files = new IndexFiles(root.path, 'a declaration');
  let builds = 0;

  await assert.rejects(
    files.build(async () => {
      builds += 1;
      await writeFile(files.path, 'no database');
      throw new Error('the file is damaged');
    }),
    (error: Error) => {
      assert.ok(error.message.includes(files.path), error.message);
      assert.match(error.message, /the file is damaged/);
      return true;
    },
  );

  assert.equal(builds, 2);
});

test('a damaged vector cache stops a refresh with its name, and stays as it is', async () => {
  await using root = await new TemporaryFiles().directory('memory-index-');
  const vectors = join(root.path, 'vectors.sqlite');
  await writeFile(vectors, 'this is no database, '.repeat(500));
  const before = await readFile(vectors);
  const index = await makeIndex({ root: root.path, memories: [soup] });

  await assert.rejects(index.refresh(), (error: Error) =>
    error.message.includes(vectors),
  );

  assert.ok(before.equals(await readFile(vectors)));
});

test('a refresh removes the index that no process used for 14 days, and keeps one that was used and the vectors', async () => {
  await using root = await new TemporaryFiles().directory('memory-index-');
  const directory = join(root.path, 'index');
  const memories = [soup];
  const first = await makeIndex({
    root: root.path,
    memories,
    text: 'description',
  });
  await first.refresh();
  // What a process that was stopped leaves beside the file.
  for (const suffix of ['-wal', '-shm', '-journal'])
    await copyFile(first.path, `${first.path}${suffix}`);
  const unused = await readdir(directory);
  const second = await makeIndex({
    root: root.path,
    memories,
    text: 'name-description',
  });
  await second.refresh();
  const used = (await readdir(directory)).filter(
    (name) => !unused.includes(name),
  );
  const index = await makeIndex({ root: root.path, memories });
  await index.refresh();
  await setAge(directory, unused, 15);
  await setAge(directory, used, 13);
  await setAge(root.path, ['vectors.sqlite'], 400);

  await index.refresh();

  const left = await readdir(directory);
  assert.deepEqual(
    unused.filter((name) => left.includes(name)),
    [],
  );
  assert.deepEqual(
    used.filter((name) => !left.includes(name)),
    [],
  );
  await rm(index.path);
  assert.deepEqual(await index.refresh(), { embedded: 0 });
});

/** Which file the path holds: one that was built again has another birth. */
async function fileIdentity(path: string): Promise<string> {
  const { ino, birthtimeMs } = await stat(path);
  return `${ino} ${birthtimeMs}`;
}

const badAnswers: Record<string, number[][]> = {
  'a vector of another width': [Array<number>(1024).fill(0.1)],
  'a vector with NaN': [Array<number>(384).fill(Number.NaN)],
  'a vector of zeros': [Array<number>(384).fill(0)],
  'an empty vector': [[]],
  'fewer vectors than texts': [],
};

void test.each(Object.entries(badAnswers), ([held, embeddings]) =>
  test(`an answer of the model with ${held} is not kept, leaves the index, and heals at the next good answer`, async (t) => {
    await using root = await new TemporaryFiles().directory('memory-index-');
    const kept = await makeIndex({ root: root.path, memories: [git] });
    await kept.refresh();
    const before = await fileIdentity(kept.path);
    const memories = [git, soup];
    const index = await makeIndex({ root: root.path, memories });
    const model = t.mock.method(index.model, 'doEmbed', async () => ({
      embeddings,
      warnings: [],
    }));

    await assert.rejects(index.refresh(), /1 vectors: The model gave/);
    model.mock.restore();

    assert.equal(await fileIdentity(index.path), before);
    assert.deepEqual(await index.refresh(), { embedded: 1 });
    assert.deepEqual(await found(index, memories), ['soup']);
  }),
);

/** Damages the pages of the vectors, which no opening of the file reads. */
async function damageVectors(path: string): Promise<void> {
  const layout = () => {
    using database = open(path, { readOnly: true });
    return {
      size: Number(database.prepare('PRAGMA page_size').get()?.page_size),
      pages: database
        .prepare(
          "SELECT rootpage FROM sqlite_schema WHERE tbl_name LIKE 'model_cache%'",
        )
        .all()
        .map(({ rootpage }) => Number(rootpage)),
    };
  };
  const { size, pages } = layout();
  await using file = await openFile(path, 'r+');
  for (const page of pages)
    await file.write(Buffer.alloc(size, 'damaged'), 0, size, (page - 1) * size);
}

test('a vector cache with damaged pages is named and the index stays, so that without the cache only the new text is computed', async () => {
  await using root = await new TemporaryFiles().directory('memory-index-');
  const vectors = join(root.path, 'vectors.sqlite');
  await (await makeIndex({ root: root.path, memories: [git] })).refresh();
  await damageVectors(vectors);
  const memories = [git, soup];
  const index = await makeIndex({ root: root.path, memories });
  const before = await fileIdentity(index.path);

  await assert.rejects(index.refresh(), (error: Error) => {
    assert.ok(error.message.includes(vectors), error.message);
    assert.ok(!error.message.includes(index.path), error.message);
    assert.match(error.message, /delete it/);
    return true;
  });

  assert.equal(await fileIdentity(index.path), before);
  await rm(vectors);
  assert.deepEqual(await index.refresh(), { embedded: 1 });
  assert.deepEqual(await found(index, memories), ['soup']);
});
