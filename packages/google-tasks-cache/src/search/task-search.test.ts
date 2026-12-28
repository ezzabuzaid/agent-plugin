import assert from 'node:assert/strict';
import {
  copyFile,
  mkdir,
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
import { APICallError } from 'ai';
import { MockEmbeddingModelV4 } from 'ai/test';

import { type Task, TasksDatabase } from '../tasks-database.ts';
import { IndexLock } from './index-lock.ts';
import { openRouterEmbeddingModel } from './openrouter-embedding-model.ts';
import { SearchIndexMissingError, TaskSearch } from './task-search.ts';

// The tasks of a test arrive the way `sync` stores them: TasksDatabase
// keeps each list with the tasks that the Google Tasks API gave for it, and
// `sync` then refreshes the search index. The fetch from Google needs
// gcloud, so a test gives the API's task objects itself.
const inbox = {
  id: 'list-inbox',
  title: 'Inbox',
  updated: '2026-11-25T08:00:00.000Z',
  etag: '"inbox"',
};

function googleTask(id: string, title: string, notes?: string): Task {
  return {
    id,
    title,
    ...(notes === undefined ? {} : { notes }),
    status: 'needsAction',
    position: id,
    updated: '2026-11-25T08:00:00.000Z',
    etag: `"${id}"`,
  };
}

// A stand-in for the embedding model: OpenRouter is the network, and a test
// takes no network. Its vector of a text says which concept the text holds,
// so a query and a task that share no word can still be near. A query
// reaches it only with Qwen3's instruction before it; any other text, it
// refuses, so that row of the index fails.
function conceptModel() {
  return new MockEmbeddingModelV4({
    provider: 'openrouter.embedding',
    modelId: 'qwen/qwen3-embedding-8b',
    doEmbed: async ({ values }) => ({
      embeddings: values.map((text) => {
        const concept = conceptOf(text);
        return Array.from({ length: 1024 }, (_, index) => concept[index] ?? 0);
      }),
      warnings: [],
    }),
  });
}

function conceptOf(text: string): readonly number[] {
  const query = /^Instruct: .+\nQuery:(.*)$/s.exec(text)?.[1];
  if (query === 'buy food this week') return [1, 0, 0];
  if (text.includes('groceries')) return [1, 0, 0];
  if (text.includes('plan the week')) return [0.1, 0, 1];
  if (text.includes('dentist')) return [0, 1, 0];
  throw new Error(`No concept for ${JSON.stringify(text)}`);
}

test('a search before any sync says to run sync', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });

  await assert.rejects(search.keywords('dentist'), SearchIndexMissingError);
  await assert.rejects(search.similar('dentist', 10), /Run "sync" first\./);
});

test('a task that a sync no longer gets from Google is no longer found', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });
  tasks.replaceList(inbox, 0, [
    googleTask('t1', 'book the dentist'),
    googleTask('t2', 'call the dentist back'),
  ]);
  await search.refresh();
  assert.deepEqual((await search.keywords('dentist')).sort(), ['t1', 't2']);

  // The task was deleted in Google Tasks.
  tasks.replaceList(inbox, 0, [googleTask('t1', 'book the dentist')]);
  await search.refresh();

  assert.deepEqual(await search.keywords('dentist'), ['t1']);
});

test('a sync of some lists keeps the tasks of the other lists findable', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });
  const work = { ...inbox, id: 'list-work', title: 'Work', etag: '"work"' };
  tasks.replaceList(inbox, 0, [googleTask('t1', 'book the dentist')]);
  tasks.replaceList(work, 1, [googleTask('t2', 'dentist invoice')]);
  await search.refresh();

  // `sync Work` replaces only that list.
  tasks.replaceList(work, 1, [googleTask('t2', 'dentist invoice paid')]);
  await search.refresh();

  assert.deepEqual((await search.keywords('dentist')).sort(), ['t1', 't2']);
});

test('a task moved to another list is found in its new list', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });
  const work = { ...inbox, id: 'list-work', title: 'Work', etag: '"work"' };
  tasks.replaceList(inbox, 0, [googleTask('t1', 'book the dentist')]);
  await search.refresh();

  // The task moved from Inbox to Work in Google Tasks, and the sync reads
  // Work before Inbox.
  tasks.replaceList(work, 1, [googleTask('t1', 'book the dentist')]);
  tasks.replaceList(inbox, 0, []);
  await search.refresh();

  const found = tasks.found(await search.keywords('dentist'));
  assert.deepEqual(
    found.map(({ id, list_title }) => ({ id, list_title })),
    [{ id: 't1', list_title: 'Work' }],
  );
});

test('an edited task is found by its new words, not its old ones', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });
  tasks.replaceList(inbox, 0, [googleTask('t1', 'book the dentist')]);
  await search.refresh();

  tasks.replaceList(inbox, 0, [googleTask('t1', 'renew the dentist plan')]);
  await search.refresh();

  assert.deepEqual(await search.keywords('book'), []);
  assert.deepEqual(await search.keywords('renew'), ['t1']);
});

// The tasks of the punctuation and operator tests: the queries that FTS5
// syntax broke before each word became a phrase.
function punctuationTasks(): Task[] {
  return [
    googleTask('t1', 'follow-up with the dentist'),
    googleTask('t2', 'desktop-backend:typecheck after the week'),
    googleTask('t3', 'stale lease', 'do not reuse a stale week lease'),
    googleTask('t4', 'stale token'),
  ];
}

test('punctuation in a search term is literal, not FTS5 syntax', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });
  tasks.replaceList(inbox, 0, punctuationTasks());
  await search.refresh();

  // FTS5 read `follow-up` as `follow` plus the negated column filter `-up`
  // and failed with "no such column: up".
  assert.deepEqual(await search.keywords('follow-up'), ['t1']);
  assert.deepEqual(await search.keywords('desktop-backend:typecheck'), ['t2']);
  assert.deepEqual((await search.keywords('"stale"')).sort(), ['t3', 't4']);
});

test('the operator words of FTS5 are plain words of a search', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });
  tasks.replaceList(inbox, 0, punctuationTasks());
  await search.refresh();

  // OR would widen the search to every stale task, NOT would drop them.
  assert.deepEqual(await search.keywords('stale OR token'), []);
  assert.deepEqual(await search.keywords('NOT stale'), ['t3']);
  assert.deepEqual((await search.keywords('stale*')).sort(), ['t3', 't4']);
});

test('every word of a search must match, in the title, the notes or the list', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });
  const reading = {
    ...inbox,
    id: 'list-reading',
    title: 'Agent architecture',
    etag: '"reading"',
  };
  tasks.replaceList(inbox, 0, [
    googleTask('t1', 'agent memory paper', 'its architecture section'),
    googleTask('t2', 'agent memory paper'),
  ]);
  tasks.replaceList(reading, 1, [googleTask('t3', 'read the paper')]);
  await search.refresh();

  assert.deepEqual((await search.keywords('agent architecture')).sort(), [
    't1',
    't3',
  ]);
  assert.deepEqual(await search.keywords('memory architecture paper'), ['t1']);
});

test('a search lists at most 50 tasks', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });
  tasks.replaceList(
    inbox,
    0,
    Array.from({ length: 51 }, (_, index) =>
      googleTask(`t${index}`, `dentist visit ${index}`),
    ),
  );
  await search.refresh();

  assert.equal((await search.keywords('dentist')).length, 50);
});

test('similar lists first a task of the same meaning that shares no word', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });
  tasks.replaceList(inbox, 0, [
    googleTask('dentist', 'book the dentist'),
    googleTask('groceries', 'groceries', 'milk, eggs, rice'),
  ]);
  assert.deepEqual(await search.refresh(), { withoutVectors: 0 });

  const found = await search.similar('buy food this week', 10);

  assert.deepEqual(found, {
    found: 'by meaning and words',
    ids: ['groceries', 'dentist'],
  });
});

test('similar also ranks the tasks that hold a word of the text', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });
  tasks.replaceList(inbox, 0, [
    googleTask('dentist', 'book the dentist'),
    googleTask('groceries', 'groceries', 'milk, eggs, rice'),
    googleTask('plan', 'plan the week'),
  ]);
  await search.refresh();

  const found = await search.similar('buy food this week', 10);

  // Reciprocal rank fusion, k 60: the plan task is second by meaning and
  // first by words, 1/62 + 1/61, above the groceries task's 1/61.
  assert.deepEqual(found, {
    found: 'by meaning and words',
    ids: ['plan', 'groceries', 'dentist'],
  });
});

test('similar lists at most the limit', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });
  tasks.replaceList(
    inbox,
    0,
    [1, 2, 3, 4, 5].map((index) =>
      googleTask(`t${index}`, `groceries ${index}`),
    ),
  );
  await search.refresh();

  const found = await search.similar('buy food this week', 3);

  assert.equal(found.ids.length, 3);
});

test('similar lists the tasks that hold a word, with a warning, when the model refuses', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const model = conceptModel();
  const search = new TaskSearch({ directory: folder.path, tasks, model });
  tasks.replaceList(inbox, 0, [
    googleTask('groceries', 'groceries', 'milk, eggs, rice'),
    googleTask('plan', 'plan the week'),
  ]);
  await search.refresh();
  // The key is revoked: OpenRouter answers each call with its 401 body.
  model.doEmbed = async () => {
    throw new APICallError({
      message: 'User not found.',
      url: 'https://openrouter.ai/api/v1/embeddings',
      requestBodyValues: {},
      statusCode: 401,
      responseBody: '{"error":{"message":"User not found.","code":401}}',
      isRetryable: false,
    });
  };

  const found = await search.similar('buy food this week', 10);

  assert.equal(found.found, 'by words');
  assert.deepEqual(found.ids, ['plan']);
  assert.equal(found.warning.code, 'GOOGLE_TASKS_SIMILAR_BY_WORDS_ONLY');
  assert.match(found.warning.message, /User not found\./);
});

test('similar lists the tasks that hold a word, with a warning, when the answer of the model is not JSON', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const model = conceptModel();
  const search = new TaskSearch({ directory: folder.path, tasks, model });
  tasks.replaceList(inbox, 0, [
    googleTask('groceries', 'groceries', 'milk, eggs, rice'),
    googleTask('plan', 'plan the week'),
  ]);
  await search.refresh();
  // A gateway answers 200 with a page: the AI SDK gives an APICallError that
  // holds the status 200.
  model.doEmbed = async () => {
    throw new APICallError({
      message: 'Invalid JSON response',
      url: 'https://openrouter.ai/api/v1/embeddings',
      requestBodyValues: {},
      statusCode: 200,
      responseBody: '<html></html>',
      isRetryable: false,
    });
  };

  const found = await search.similar('buy food this week', 10);

  assert.equal(found.found, 'by words');
  assert.deepEqual(found.ids, ['plan']);
  assert.match(found.warning.message, /Invalid JSON response/);
});

test('a sync whose model fails keeps the keyword search current, and similar says that tasks have no vector', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const model = conceptModel();
  const search = new TaskSearch({ directory: folder.path, tasks, model });
  tasks.replaceList(inbox, 0, [googleTask('plan', 'plan the week')]);
  await search.refresh();
  // OpenRouter is out of reach for the next sync: the AI SDK gives a failed
  // fetch as a retryable APICallError, retries it twice, then a RetryError.
  model.doEmbed = async () => {
    throw new APICallError({
      message: 'Cannot connect to API: fetch failed',
      url: 'https://openrouter.ai/api/v1/embeddings',
      requestBodyValues: {},
      isRetryable: true,
    });
  };
  tasks.replaceList(inbox, 0, [
    googleTask('plan', 'plan the week'),
    googleTask('groceries', 'groceries for the week'),
  ]);

  assert.deepEqual(await search.refresh(), { withoutVectors: 1 });
  assert.deepEqual(await search.keywords('groceries'), ['groceries']);
  const found = await search.similar('week', 10);
  assert.deepEqual(
    { found: found.found, ids: found.ids.toSorted() },
    { found: 'by words', ids: ['groceries', 'plan'] },
  );
  assert.match(
    String(found.found === 'by words' && found.warning.message),
    /^1 tasks have no vector yet/,
  );
});

test('with no OpenRouter key, a sync still makes the keyword search, and similar finds by words', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: openRouterEmbeddingModel(undefined),
  });
  tasks.replaceList(inbox, 0, [googleTask('plan', 'plan the week')]);

  assert.deepEqual(await search.refresh(), { withoutVectors: 1 });
  assert.deepEqual(await search.keywords('week'), ['plan']);
  const found = await search.similar('week', 10);
  assert.deepEqual(found.ids, ['plan']);
  assert.equal(
    found.found === 'by words' && found.warning.code,
    'GOOGLE_TASKS_SIMILAR_BY_WORDS_ONLY',
  );
});

/** The texts that the model got since the last count. */
function countTexts(model: MockEmbeddingModelV4): number {
  const texts = model.doEmbedCalls.flatMap(({ values }) => values).length;
  model.doEmbedCalls.length = 0;
  return texts;
}

test('a search finds a task synced since the index was made, with no key and no text to the model', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const model = conceptModel();
  const dentist = googleTask('t1', 'book the dentist');
  tasks.replaceList(inbox, 0, [dentist]);
  await new TaskSearch({ directory: folder.path, tasks, model }).refresh();
  countTexts(model);
  // What the sync of another version leaves: the task in tasks.db, and no change to this index.
  tasks.replaceList(inbox, 0, [dentist, googleTask('t2', 'buy groceries')]);

  const withoutKey = new TaskSearch({
    directory: folder.path,
    tasks,
    model: openRouterEmbeddingModel(undefined),
  });
  const withModel = new TaskSearch({ directory: folder.path, tasks, model });

  assert.deepEqual(await withoutKey.keywords('groceries'), ['t2']);
  assert.deepEqual(await withModel.keywords('groceries'), ['t2']);
  assert.equal(countTexts(model), 0);
});

test('similar finds by meaning a task synced since the index was made, and sends its text once', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const model = conceptModel();
  const search = new TaskSearch({ directory: folder.path, tasks, model });
  const dentist = googleTask('t1', 'book the dentist');
  tasks.replaceList(inbox, 0, [dentist]);
  await search.refresh();
  countTexts(model);
  tasks.replaceList(inbox, 0, [dentist, googleTask('t2', 'groceries')]);

  const { found, ids } = await search.similar('buy food this week', 1);

  assert.deepEqual(
    { found, ids },
    { found: 'by meaning and words', ids: ['t2'] },
  );
  // The task and the query; the next search sends only its query.
  assert.equal(countTexts(model), 2);
  await search.similar('buy food this week', 1);
  assert.equal(countTexts(model), 1);
});

test('an index that was deleted is made again from the vectors that the model gave before', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const model = conceptModel();
  const search = new TaskSearch({ directory: folder.path, tasks, model });
  tasks.replaceList(inbox, 0, [googleTask('t1', 'book the dentist')]);
  await search.refresh();
  countTexts(model);
  await rm(search.path);

  const words = await search.keywords('dentist');
  const refreshed = await search.refresh();

  assert.deepEqual(words, ['t1']);
  assert.deepEqual(refreshed, { withoutVectors: 0 });
  assert.equal(countTexts(model), 0);
});

/** What a file of this version's name can hold that this version did not put there. */
const damages: Record<string, (path: string) => Promise<void> | void> = {
  "a table of elt's that this version lacks": (path) => {
    using index = open(path);
    index.exec(`
      CREATE TABLE _elt_added_later (id INTEGER PRIMARY KEY) STRICT;
      INSERT INTO _elt_added_later VALUES (1);
      INSERT INTO zukhruf_schema_drift (name, kind, owner)
        VALUES ('_elt_added_later', 'table', '@eltjs/elt-sqlite/warehouse');
    `);
  },
  'a checkpoint table that this version lacks': (path) => {
    using index = open(path);
    index.exec(`
      CREATE TABLE zukhruf_checkpoint_added (id INTEGER PRIMARY KEY) STRICT;
      INSERT INTO zukhruf_checkpoint_added VALUES (1);
      INSERT INTO zukhruf_schema_drift (name, kind, owner)
        VALUES ('zukhruf_checkpoint_added', 'table', '@zukhruf/checkpoint/sqlite');
    `);
  },
  'another shape of the computed tables': (path) => {
    using index = open(path);
    index.exec(`
      ALTER TABLE raw_tasks_chunks ADD COLUMN extra TEXT;
      ALTER TABLE raw_tasks_embeddings ADD COLUMN extra TEXT;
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
  test(`an index that holds ${held} stops no search and no sync, and the model gets no text of a task again`, async () => {
    await using folder = await new TemporaryFiles().directory('google-tasks-');
    using database = open(join(folder.path, 'tasks.db'));
    const tasks = new TasksDatabase(database);
    const model = conceptModel();
    const search = new TaskSearch({ directory: folder.path, tasks, model });
    tasks.replaceList(inbox, 0, [
      googleTask('t1', 'book the dentist'),
      googleTask('t2', 'groceries'),
    ]);
    await search.refresh();
    countTexts(model);

    await damage(search.path);
    const words = await search.keywords('dentist');
    await damage(search.path);
    const refreshed = await search.refresh();
    const texts = countTexts(model);
    await damage(search.path);
    const { ids } = await search.similar('buy food this week', 1);

    assert.deepEqual(words, ['t1']);
    assert.deepEqual(refreshed, { withoutVectors: 0 });
    assert.equal(texts, 0);
    assert.deepEqual(ids, ['t2']);
    // Only the query.
    assert.equal(countTexts(model), 1);
  }),
);

test('a damaged vector cache stops a sync with its name and stays as it is, and a search by words works', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });
  tasks.replaceList(inbox, 0, [googleTask('t1', 'book the dentist')]);
  const vectors = join(folder.path, 'vectors.sqlite');
  await writeFile(vectors, 'this is no database, '.repeat(500));
  const before = await readFile(vectors);

  await assert.rejects(search.refresh(), (error: Error) =>
    error.message.includes(vectors),
  );
  const words = await search.keywords('dentist');

  assert.deepEqual(words, ['t1']);
  assert.ok(before.equals(await readFile(vectors)));
});

test('searches and a sync at once each give their answer', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const model = conceptModel();
  tasks.replaceList(inbox, 0, [
    googleTask('t1', 'book the dentist'),
    googleTask('t2', 'groceries'),
  ]);
  const makeSearch = () =>
    new TaskSearch({ directory: folder.path, tasks, model });

  const answers = await Promise.all([
    makeSearch().keywords('dentist'),
    makeSearch().refresh(),
    makeSearch().keywords('groceries'),
    makeSearch().similar('buy food this week', 1),
  ]);

  assert.deepEqual(answers, [
    ['t1'],
    { withoutVectors: 0 },
    ['t2'],
    { found: 'by meaning and words', ids: ['t2'] },
  ]);
  // Each task once, and the query.
  assert.equal(countTexts(model), 3);
});

test('a sync removes an index that no process used for 14 days, and keeps one that was used, the tasks and the vectors', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
  });
  tasks.replaceList(inbox, 0, [googleTask('t1', 'book the dentist')]);
  await search.refresh();
  const day = 24 * 60 * 60 * 1000;
  const old = `search-${'1'.repeat(16)}.sqlite`;
  const files = ['search.sqlite', old, `${old}-wal`, `${old}-journal`];
  // The lock of an index is a folder.
  const lock = `search-${'1'.repeat(16)}.lock`;
  await mkdir(join(folder.path, lock, 'locks'), { recursive: true });
  const unused = [...files, lock];
  const kept = [
    `search-${'0'.repeat(16)}.sqlite`,
    'tasks.db',
    'vectors.sqlite',
  ];
  const [used = ''] = kept;
  for (const name of [...files, used])
    await copyFile(search.path, join(folder.path, name));
  const setAge = async (name: string, days: number) => {
    const time = new Date(Date.now() - days * day);
    await utimes(join(folder.path, name), time, time);
  };
  for (const name of [...unused, 'tasks.db', 'vectors.sqlite'])
    await setAge(name, 15);
  await setAge(used, 13);

  await search.refresh();

  const left = await readdir(folder.path);
  assert.deepEqual(
    [...unused, ...kept].filter((name) => left.includes(name)),
    kept,
  );
});

/** Which file the path holds: one that was built again has another birth. */
async function fileIdentity(path: string): Promise<string> {
  const { ino, birthtimeMs } = await stat(path);
  return `${ino} ${birthtimeMs}`;
}

const badAnswers: Record<string, number[][]> = {
  'a vector of another width': [Array<number>(4096).fill(0.1)],
  'a vector with NaN': [Array<number>(1024).fill(Number.NaN)],
  'a vector of zeros': [Array<number>(1024).fill(0)],
  'an empty vector': [[]],
  'fewer vectors than texts': [],
};

void test.each(Object.entries(badAnswers), ([held, embeddings]) =>
  test(`an answer of the model with ${held} is not kept, leaves the index, and heals at the next good answer`, async () => {
    await using folder = await new TemporaryFiles().directory('google-tasks-');
    using database = open(join(folder.path, 'tasks.db'));
    const tasks = new TasksDatabase(database);
    const model = conceptModel();
    const search = new TaskSearch({ directory: folder.path, tasks, model });
    const dentist = googleTask('t1', 'book the dentist');
    tasks.replaceList(inbox, 0, [dentist]);
    await search.refresh();
    const before = await fileIdentity(search.path);
    tasks.replaceList(inbox, 0, [dentist, googleTask('t2', 'groceries')]);
    const { doEmbed } = conceptModel();
    model.doEmbed = async () => ({ embeddings, warnings: [] });

    const bad = await search.refresh();
    model.doEmbed = doEmbed;
    const good = await search.refresh();

    assert.deepEqual(bad, { withoutVectors: 1 });
    assert.deepEqual(good, { withoutVectors: 0 });
    assert.equal(await fileIdentity(search.path), before);
  }),
);

void test.each(Object.entries(badAnswers), ([held, embeddings]) =>
  test(`an answer to the query of similar with ${held} is asked for once, is the error, and leaves the index`, async () => {
    await using folder = await new TemporaryFiles().directory('google-tasks-');
    using database = open(join(folder.path, 'tasks.db'));
    const tasks = new TasksDatabase(database);
    const model = conceptModel();
    const search = new TaskSearch({ directory: folder.path, tasks, model });
    tasks.replaceList(inbox, 0, [googleTask('t1', 'book the dentist')]);
    await search.refresh();
    const before = await fileIdentity(search.path);
    let calls = 0;
    model.doEmbed = async () => {
      calls++;
      return { embeddings, warnings: [] };
    };

    await assert.rejects(
      search.similar('buy food this week', 1),
      (error: Error) => {
        assert.match(error.message, /The model gave|No embedding generated/);
        return true;
      },
    );

    assert.equal(calls, 1);
    assert.equal(await fileIdentity(search.path), before);
  }),
);

test('similar with a text of no word fails for the text, sends nothing and leaves the index', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const model = conceptModel();
  const search = new TaskSearch({ directory: folder.path, tasks, model });
  tasks.replaceList(inbox, 0, [googleTask('t1', 'book the dentist')]);
  await search.refresh();
  countTexts(model);
  const before = await fileIdentity(search.path);

  await assert.rejects(search.similar(' ', 1), /holds no word: got " "$/);

  assert.equal(countTexts(model), 0);
  assert.equal(await fileIdentity(search.path), before);
});

/** Damages the link from the one row of a vector to its last page, which only a read of the vector follows. */
async function cutVector(path: string): Promise<void> {
  const layout = () => {
    using database = open(path);
    database.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    const pageOf = (type: string) =>
      Number(
        database
          .prepare(
            "SELECT pageno FROM dbstat WHERE name = 'raw_tasks_embeddings' AND pagetype = ?",
          )
          .get(type)?.pageno,
      );
    return {
      size: Number(database.prepare('PRAGMA page_size').get()?.page_size),
      row: pageOf('leaf'),
      rest: pageOf('overflow'),
    };
  };
  const { size, row, rest } = layout();
  const link = Buffer.alloc(4);
  link.writeUInt32BE(rest);
  await using file = await openFile(path, 'r+');
  const page = Buffer.alloc(size);
  await file.read(page, 0, size, (row - 1) * size);
  const at = page.lastIndexOf(link);
  assert.notEqual(at, -1);
  await file.write(Buffer.alloc(4, 0xff), 0, 4, (row - 1) * size + at);
}

test('an index that fails once the query was embedded is built again, and the query is sent once', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const model = conceptModel();
  const search = new TaskSearch({ directory: folder.path, tasks, model });
  tasks.replaceList(inbox, 0, [googleTask('t1', 'groceries')]);
  await search.refresh();
  countTexts(model);
  await cutVector(search.path);

  const { found, ids } = await search.similar('buy food this week', 1);

  assert.deepEqual(
    { found, ids },
    { found: 'by meaning and words', ids: ['t1'] },
  );
  assert.equal(countTexts(model), 1);
});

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

test('a vector cache with damaged pages is named and the index stays, so that without the cache only the new text is sent', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const model = conceptModel();
  const search = new TaskSearch({ directory: folder.path, tasks, model });
  const dentist = googleTask('t1', 'book the dentist');
  tasks.replaceList(inbox, 0, [dentist]);
  await search.refresh();
  const before = await fileIdentity(search.path);
  const vectors = join(folder.path, 'vectors.sqlite');
  await damageVectors(vectors);
  tasks.replaceList(inbox, 0, [dentist, googleTask('t2', 'groceries')]);
  countTexts(model);

  for (const command of [
    search.refresh(),
    search.similar('buy food this week', 1),
  ])
    await assert.rejects(command, (error: Error) => {
      assert.ok(error.message.includes(vectors), error.message);
      assert.ok(!error.message.includes(search.path), error.message);
      assert.match(error.message, /delete it/);
      return true;
    });

  assert.equal(await fileIdentity(search.path), before);
  await rm(vectors);
  countTexts(model);
  assert.deepEqual(await search.refresh(), { withoutVectors: 0 });
  assert.equal(countTexts(model), 1);
});

/** The concept model, whose calls wait for `answer`. */
function slowModel() {
  const model = conceptModel();
  const { doEmbed } = conceptModel();
  const asked = Promise.withResolvers<undefined>();
  const answer = Promise.withResolvers<undefined>();
  model.doEmbed = async (options) => {
    asked.resolve(undefined);
    await answer.promise;
    return await doEmbed(options);
  };
  return {
    model,
    asked: asked.promise,
    answer: () => answer.resolve(undefined),
  };
}

test('a search by words during a sync that embeds answers at once from the index and says so', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const { model, asked, answer } = slowModel();
  tasks.replaceList(inbox, 0, [googleTask('t1', 'book the dentist')]);
  const sync = new TaskSearch({
    directory: folder.path,
    tasks,
    model,
  }).refresh();
  await asked;
  const said: string[] = [];
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
    onBusy: (does) => {
      said.push(does);
    },
  });

  try {
    const first = await Promise.race([search.keywords('dentist'), sync]);

    assert.deepEqual(first, ['t1']);
    assert.deepEqual(said, ['reads the index as it is']);
  } finally {
    answer();
    await sync;
  }
});

test('a search by words waits for another process and says so when there is no index yet', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  tasks.replaceList(inbox, 0, [googleTask('t1', 'book the dentist')]);
  const said: string[] = [];
  const waits = Promise.withResolvers<undefined>();
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: conceptModel(),
    onBusy: (does) => {
      said.push(does);
      waits.resolve(undefined);
    },
  });
  const lock = new IndexLock(search.path.replace(/\.sqlite$/, '.lock'));
  const locked = Promise.withResolvers<undefined>();
  const holder = lock.run(
    async () => {
      locked.resolve(undefined);
      await waits.promise;
    },
    () => assert.fail('the lock is free'),
  );
  await locked.promise;

  const found = await search.keywords('dentist');

  await holder;
  assert.deepEqual(found, ['t1']);
  assert.deepEqual(said, ['waits']);
});

test('similar waits for a sync that embeds and says so', async () => {
  await using folder = await new TemporaryFiles().directory('google-tasks-');
  using database = open(join(folder.path, 'tasks.db'));
  const tasks = new TasksDatabase(database);
  const { model, asked, answer } = slowModel();
  tasks.replaceList(inbox, 0, [googleTask('t1', 'groceries')]);
  const sync = new TaskSearch({
    directory: folder.path,
    tasks,
    model,
  }).refresh();
  await asked;
  const said: string[] = [];
  const queries = conceptModel();
  const search = new TaskSearch({
    directory: folder.path,
    tasks,
    model: queries,
    onBusy: (does) => {
      said.push(does);
      answer();
    },
  });

  const { ids } = await search.similar('buy food this week', 1);

  await sync;
  assert.deepEqual(ids, ['t1']);
  assert.deepEqual(said, ['waits']);
  // Only the query: the vector of the task comes from the sync.
  assert.equal(countTexts(queries), 1);
});
