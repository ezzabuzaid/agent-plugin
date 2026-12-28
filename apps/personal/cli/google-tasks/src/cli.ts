#!/usr/bin/env node
import './startup.ts';

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';

import { open } from '@zukhruf/sqlite-open';
import z from 'zod';

import {
  type FoundTask,
  type Task,
  TaskSearch,
  TasksDatabase,
  type WhileBusy,
  openRouterApiKey,
  openRouterEmbeddingModel,
} from '@agent-plugin/google-tasks-cache';

import { getGoogleTasksDirectory } from './config/google-tasks-directory.ts';
import { serve } from './explorer-server.ts';
import { fetchApi, taskListsResponse, tasksResponse } from './google-api.ts';

const USAGE = `google-tasks — Google Tasks in a local SQLite cache

Usage:
  google-tasks sync [list names...]   Sync tasks from Google (all or specific lists)
  google-tasks search <query>         Tasks that hold every word (at most 50)
  google-tasks similar <text>         Tasks most like the text (meaning and words)
  google-tasks tasklists              List all task lists
  google-tasks task <taskId>          Get task details with subtasks
  google-tasks serve                  Start the web explorer with ADC and print its URL

Storage:
  In ~/.google-tasks: the tasks in tasks.db, the search indexes in search-*.sqlite
  (made again when deleted), the vectors that the model gave in vectors.sqlite (paid
  for: delete it only when an error says that it is damaged), the OAuth client in
  credentials.json

Search by meaning (similar):
  An OpenRouter API key in OPENROUTER_API_KEY, or in the OS keyring:
    keyring set openrouter agent-backlog
`;

// Nullable as the tables of TasksDatabase declare them. That includes `id`:
// SQLite allows NULL in a primary key of type TEXT.
const listRow = z.object({
  id: z.string().nullable(),
  title: z.string(),
  updated: z.string().nullable(),
  task_count: z.number(),
  pending_count: z.number(),
});

const taskRow = z.object({
  title: z.string(),
  list_title: z.string(),
  status: z.string().nullable(),
  due: z.string().nullable(),
  notes: z.string().nullable(),
  web_view_link: z.string().nullable(),
});

const subtaskRow = z.object({
  title: z.string(),
  status: z.string().nullable(),
  notes: z.string().nullable(),
});

/** The task cache of the google-tasks directory and its search index. */
type Context = {
  readonly directory: string;
  readonly database: DatabaseSync;
  readonly tasks: TasksDatabase;
};

const whileBusy: Record<WhileBusy, string> = {
  waits:
    'Another google-tasks process works on the search index. Waiting for it.',
  'reads the index as it is':
    'Another google-tasks process, such as a sync, works on the search index. The newest tasks can be missing.',
};

function taskSearch(context: Context, apiKey: string | undefined): TaskSearch {
  return new TaskSearch({
    directory: context.directory,
    tasks: context.tasks,
    model: openRouterEmbeddingModel(apiKey),
    onBusy: (does) => {
      console.error(whileBusy[does]);
    },
  });
}

async function sync(context: Context, listNames: string[]): Promise<void> {
  console.log('Fetching task lists...');
  const listsResponse = await fetchApi(
    context.directory,
    '/users/@me/lists',
    taskListsResponse,
  );
  const allLists = listsResponse.items ?? [];

  let lists = allLists;
  if (listNames.length > 0) {
    const lowerNames = new Set(listNames.map((n) => n.toLowerCase()));
    lists = allLists.filter((l) => lowerNames.has(l.title.toLowerCase()));
    console.log(`Filtering to ${lists.length} lists: ${listNames.join(', ')}`);
  }

  let totalTasks = 0;

  for (const list of lists) {
    const listPosition = allLists.indexOf(list);
    console.log(`Syncing "${list.title}"...`);

    // Fetch all tasks (with pagination)
    let pageToken: string | undefined;
    const listTasks: Task[] = [];

    do {
      const query = new URLSearchParams({
        showCompleted: 'true',
        showHidden: 'true',
        maxResults: '100',
        ...(pageToken !== undefined && pageToken !== '' ? { pageToken } : {}),
      });
      const endpoint = `/lists/${encodeURIComponent(list.id)}/tasks?${query.toString()}`;
      const page = await fetchApi(context.directory, endpoint, tasksResponse);
      listTasks.push(...(page.items ?? []));

      pageToken = page.nextPageToken;
    } while (pageToken !== undefined && pageToken !== '');

    context.tasks.replaceList(list, listPosition, listTasks);
    console.log(`  - ${listTasks.length} tasks`);
    totalTasks += listTasks.length;
  }

  console.log(`\nSync complete: ${lists.length} lists, ${totalTasks} tasks`);
  const apiKey = await openRouterApiKey(process.env);
  const { withoutVectors } = await taskSearch(context, apiKey).refresh();
  console.log(
    withoutVectors === 0
      ? 'Search index current'
      : `Search index current; ${withoutVectors} tasks have no vector yet, so similar finds by words until a sync embeds them`,
  );
}

async function search(context: Context, query: string): Promise<void> {
  const results = context.tasks.found(
    await taskSearch(context, undefined).keywords(query),
  );

  if (results.length === 0) {
    console.log('No tasks found matching:', query);
    return;
  }

  console.log(`Found ${results.length} tasks:\n`);
  printTasks(results);
}

async function similar(context: Context, text: string): Promise<void> {
  const apiKey = await openRouterApiKey(process.env);
  const found = await taskSearch(context, apiKey).similar(text, 10);
  if (found.found === 'by words') {
    console.error(`warning ${found.warning.code}: ${found.warning.message}`);
  }
  const results = context.tasks.found(found.ids);

  if (results.length === 0) {
    console.log('No tasks found like:', text);
    return;
  }

  console.log(`Found ${results.length} tasks:\n`);
  printTasks(results);
}

function printTasks(results: readonly FoundTask[]): void {
  for (const row of results) {
    console.log(`[${row.list_title}] ${row.title}`);
    if (row.notes !== null && row.notes !== '') {
      const notes = row.notes.slice(0, 100);
      console.log(`  Notes: ${notes}${row.notes.length > 100 ? '...' : ''}`);
    }
    if (row.due !== null && row.due !== '') console.log(`  Due: ${row.due}`);
    console.log(`  Status: ${row.status}`);
    console.log(`  ID: ${row.id}`);
    console.log();
  }
}

function tasklists(context: Context): void {
  const lists = context.database
    .prepare(
      `
    SELECT tl.id, tl.title, tl.updated,
           COUNT(t.id) as task_count,
           SUM(CASE WHEN t.status = 'needsAction' THEN 1 ELSE 0 END) as pending_count
    FROM task_lists tl
    LEFT JOIN tasks t ON tl.id = t.list_id
    GROUP BY tl.id
    ORDER BY tl.position ASC
  `,
    )
    .all();

  if (lists.length === 0) {
    console.log('No task lists found. Run "sync" first.');
    return;
  }

  console.log('Task Lists:\n');
  for (const list of z.array(listRow).parse(lists)) {
    console.log(list.title);
    console.log(`  ID: ${list.id ?? 'null'}`);
    console.log(`  Tasks: ${list.task_count} (${list.pending_count} pending)`);
    console.log(`  Updated: ${list.updated ?? 'null'}`);
    console.log();
  }
}

function task(context: Context, taskId: string): void {
  const found = context.database
    .prepare(`SELECT * FROM tasks WHERE id = ?`)
    .get(taskId);

  if (!found) {
    console.log('Task not found:', taskId);
    return;
  }
  const row = taskRow.parse(found);

  console.log(`Task: ${row.title}`);
  console.log(`List: ${row.list_title}`);
  console.log(`Status: ${row.status ?? 'null'}`);
  if (row.due !== null && row.due !== '') console.log(`Due: ${row.due}`);
  if (row.notes !== null && row.notes !== '')
    console.log(`Notes:\n${row.notes}`);
  if (row.web_view_link !== null && row.web_view_link !== '')
    console.log(`Link: ${row.web_view_link}`);

  const subtasks = context.database
    .prepare(
      `
    SELECT id, title, status, notes
    FROM tasks
    WHERE parent_id = ?
    ORDER BY position
  `,
    )
    .all(taskId);

  if (subtasks.length > 0) {
    console.log(`\nSubtasks (${subtasks.length}):`);
    for (const sub of z.array(subtaskRow).parse(subtasks)) {
      const status = sub.status === 'completed' ? '[x]' : '[ ]';
      console.log(`  ${status} ${sub.title}`);
      if (sub.notes !== null && sub.notes !== '') {
        const notes = sub.notes.slice(0, 80);
        console.log(`      ${notes}${sub.notes.length > 80 ? '...' : ''}`);
      }
    }
  }
}

function explore(directory: string): void {
  serve({
    directory,
    port: Number(process.env.PORT) || 8347,
    onListening: (url) => {
      console.log(`Tasks Explorer running at ${url} (using ADC)`);
    },
  });
}

async function main(): Promise<void> {
  const {
    positionals: [command, ...args],
  } = parseArgs({ allowPositionals: true });
  const directory = getGoogleTasksDirectory();

  if (command === 'serve') {
    explore(directory);
    return;
  }
  if (
    command !== 'sync' &&
    command !== 'search' &&
    command !== 'similar' &&
    command !== 'tasklists' &&
    command !== 'task'
  ) {
    process.stdout.write(USAGE);
    return;
  }
  if (
    (command === 'search' || command === 'similar' || command === 'task') &&
    (args[0] === undefined || args[0] === '')
  ) {
    process.stderr.write(USAGE);
    process.exitCode = 1;
    return;
  }

  mkdirSync(directory, { recursive: true });
  using database = open(join(directory, 'tasks.db'));
  const context: Context = {
    directory,
    database,
    tasks: new TasksDatabase(database),
  };

  switch (command) {
    case 'sync': {
      await sync(context, args);
      break;
    }
    case 'search': {
      await search(context, args.join(' '));
      break;
    }
    case 'similar': {
      await similar(context, args.join(' '));
      break;
    }
    case 'tasklists': {
      tasklists(context);
      break;
    }
    case 'task': {
      task(context, args.join(' '));
      break;
    }
  }
}

try {
  await main();
} catch (error: unknown) {
  process.stderr.write(
    `${Error.isError(error) ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
