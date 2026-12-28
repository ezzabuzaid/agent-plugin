import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';
import { open } from '@zukhruf/sqlite-open';
import { APICallError } from 'ai';
import { MockEmbeddingModelV4 } from 'ai/test';

import { type Task, TasksDatabase } from '../tasks-database.ts';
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
