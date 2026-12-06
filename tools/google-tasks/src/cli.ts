#!/usr/bin/env node
import './startup.ts';

import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { open } from '@zukhruf/sqlite-open';

import { getGoogleTasksDirectory } from './config/google-tasks-directory.ts';
import { serve } from './explorer-server.ts';
import { fetchApi, taskListsResponse, tasksResponse } from './google-api.ts';
import {
  openRouterApiKey,
  openRouterEmbeddingModel,
} from './search/openrouter-embedding-model.ts';
import { TaskSearch } from './search/task-search.ts';
import { type FoundTask, type Task, TasksDatabase } from './tasks-database.ts';

const USAGE = `google-tasks — Google Tasks in a local SQLite cache

Usage:
  google-tasks sync [list names...]   Sync tasks from Google (all or specific lists)
  google-tasks search <query>         Tasks that hold every word (at most 50)
  google-tasks similar <text>         Tasks most like the text (meaning and words)
  google-tasks tasklists              List all task lists
  google-tasks task <taskId>          Get task details with subtasks
  google-tasks serve                  Start the web explorer with ADC and print its URL

Storage:
  The tasks at ~/.google-tasks/tasks.db, the search index at
  ~/.google-tasks/search.sqlite, the OAuth client at ~/.google-tasks/credentials.json

Search by meaning (similar):
  An OpenRouter API key in OPENROUTER_API_KEY; or on macOS in the Keychain:
    security add-generic-password -s openrouter -a agent-backlog -w
  or on Linux as a systemd credential, the key on stdin:
    systemd-creds --user encrypt --name=openrouter.agent-backlog - \\
      ~/.config/credstore.encrypted/openrouter.agent-backlog
`;

/** The task cache of the google-tasks directory and its search index. */
type Context = {
  readonly directory: string;
  readonly database: DatabaseSync;
  readonly tasks: TasksDatabase;
};

async function taskSearch(context: Context): Promise<TaskSearch> {
  return new TaskSearch({
    directory: context.directory,
    tasks: context.tasks,
    model: openRouterEmbeddingModel(
      await openRouterApiKey(process.env, process.platform, homedir()),
    ),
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
        ...(pageToken ? { pageToken } : {}),
      });
      const endpoint = `/lists/${encodeURIComponent(list.id)}/tasks?${query}`;
      const page = await fetchApi(context.directory, endpoint, tasksResponse);
      listTasks.push(...(page.items ?? []));

      pageToken = page.nextPageToken;
    } while (pageToken);

    context.tasks.replaceList(list, listPosition, listTasks);
    console.log(`  - ${listTasks.length} tasks`);
    totalTasks += listTasks.length;
  }

  console.log(`\nSync complete: ${lists.length} lists, ${totalTasks} tasks`);
  const { withoutVectors } = await (await taskSearch(context)).refresh();
  console.log(
    withoutVectors === 0
      ? 'Search index current'
      : `Search index current; ${withoutVectors} tasks have no vector yet, so similar finds by words until a sync embeds them`,
  );
}

async function search(context: Context, query: string): Promise<void> {
  const results = context.tasks.found(
    await (await taskSearch(context)).keywords(query),
  );

  if (results.length === 0) {
    console.log('No tasks found matching:', query);
    return;
  }

  console.log(`Found ${results.length} tasks:\n`);
  printTasks(results);
}

async function similar(context: Context, text: string): Promise<void> {
  const found = await (await taskSearch(context)).similar(text, 10);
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
    if (row.notes) {
      const notes = row.notes.slice(0, 100);
      console.log(`  Notes: ${notes}${row.notes.length > 100 ? '...' : ''}`);
    }
    if (row.due) console.log(`  Due: ${row.due}`);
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
  for (const list of lists) {
    console.log(`${list.title}`);
    console.log(`  ID: ${list.id}`);
    console.log(`  Tasks: ${list.task_count} (${list.pending_count} pending)`);
    console.log(`  Updated: ${list.updated}`);
    console.log();
  }
}

function task(context: Context, taskId: string): void {
  const taskRow = context.database
    .prepare(`SELECT * FROM tasks WHERE id = ?`)
    .get(taskId);

  if (!taskRow) {
    console.log('Task not found:', taskId);
    return;
  }

  console.log(`Task: ${taskRow.title}`);
  console.log(`List: ${taskRow.list_title}`);
  console.log(`Status: ${taskRow.status}`);
  if (taskRow.due) console.log(`Due: ${taskRow.due}`);
  if (taskRow.notes) console.log(`Notes:\n${taskRow.notes}`);
  if (taskRow.web_view_link) console.log(`Link: ${taskRow.web_view_link}`);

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
    for (const sub of subtasks) {
      const status = sub.status === 'completed' ? '[x]' : '[ ]';
      console.log(`  ${status} ${sub.title}`);
      if (sub.notes) {
        const fullNotes = String(sub.notes);
        const notes = fullNotes.slice(0, 80);
        console.log(`      ${notes}${fullNotes.length > 80 ? '...' : ''}`);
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
  const [command, ...args] = process.argv.slice(2);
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
    !args[0]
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

main().catch((error: unknown) => {
  process.stderr.write(
    `${Error.isError(error) ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
