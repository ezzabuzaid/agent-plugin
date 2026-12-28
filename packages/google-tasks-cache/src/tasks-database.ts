import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';

import { transaction } from '@zukhruf/sqlite-transaction';

/** A task list as the Google Tasks API gives it. */
export type TaskList = {
  id: string;
  title: string;
  updated: string;
  etag: string;
};

/** A task as the Google Tasks API gives it. */
export type Task = {
  id: string;
  title: string;
  notes?: string;
  status: string;
  due?: string;
  parent?: string;
  position: string;
  updated: string;
  etag: string;
  webViewLink?: string;
};

/** The text of a task that the search index reads, keyed by the task id. */
export type IndexedTask = {
  readonly id: string;
  readonly title: string;
  readonly notes: string | null;
  readonly list_title: string;
};

/** A task as a search lists it. */
export type FoundTask = IndexedTask & {
  readonly status: string;
  readonly due: string | null;
};

/**
 * `tasks.db`: the task lists and tasks of the last `sync`. A cache of Google
 * Tasks, so `sync` refills it whole.
 */
export class TasksDatabase {
  readonly #database: DatabaseSync;

  constructor(database: DatabaseSync) {
    this.#database = database;
    database.exec(`
      CREATE TABLE IF NOT EXISTS task_lists (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        updated TEXT,
        etag TEXT,
        position INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        list_id TEXT NOT NULL,
        list_title TEXT NOT NULL,
        title TEXT NOT NULL,
        notes TEXT,
        status TEXT,
        due TEXT,
        parent_id TEXT,
        position TEXT,
        updated TEXT,
        etag TEXT,
        web_view_link TEXT
      );
    `);
  }

  /**
   * Keeps the list and exactly the tasks that Google gave for it, in one
   * transaction: a task that Google no longer gives is gone.
   */
  replaceList(list: TaskList, position: number, tasks: readonly Task[]): void {
    const upsertList = this.#database.prepare(`
      INSERT OR REPLACE INTO task_lists (id, title, updated, etag, position)
      VALUES (?, ?, ?, ?, ?)
    `);
    const deleteTasks = this.#database.prepare(
      `DELETE FROM tasks WHERE list_id = ?`,
    );
    const insertTask = this.#database.prepare(`
      INSERT OR REPLACE INTO tasks (id, list_id, list_title, title, notes, status, due, parent_id, position, updated, etag, web_view_link)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    transaction(
      this.#database,
      () => {
        upsertList.run(list.id, list.title, list.updated, list.etag, position);
        deleteTasks.run(list.id);
        for (const task of tasks) {
          insertTask.run(
            task.id,
            list.id,
            list.title,
            task.title,
            task.notes ?? null,
            task.status,
            task.due ?? null,
            task.parent ?? null,
            task.position,
            task.updated,
            task.etag,
            task.webViewLink ?? null,
          );
        }
      },
      { mode: 'immediate' },
    );
  }

  /** Whether a `sync` has stored a list yet. */
  isSynced(): boolean {
    return (
      this.#database.prepare('SELECT 1 FROM task_lists LIMIT 1').get() !==
      undefined
    );
  }

  /** Every task, with the text that the search index reads. */
  *indexed(): Generator<IndexedTask> {
    for (const row of this.#database
      .prepare(`SELECT id, title, notes, list_title FROM tasks`)
      .iterate()) {
      yield {
        id: text(row, 'id'),
        title: text(row, 'title'),
        notes: nullableText(row, 'notes'),
        list_title: text(row, 'list_title'),
      };
    }
  }

  /** The tasks with these ids, in the order of the ids. */
  found(ids: readonly string[]): FoundTask[] {
    const select = this.#database.prepare(
      `SELECT id, title, notes, list_title, status, due FROM tasks WHERE id = ?`,
    );
    return ids.flatMap((id) => {
      const row = select.get(id);
      return row === undefined
        ? []
        : [
            {
              id: text(row, 'id'),
              title: text(row, 'title'),
              notes: nullableText(row, 'notes'),
              list_title: text(row, 'list_title'),
              status: text(row, 'status'),
              due: nullableText(row, 'due'),
            },
          ];
    });
  }
}

function text(row: Record<string, SQLOutputValue>, column: string): string {
  const value = row[column];
  if (typeof value !== 'string') {
    throw new TypeError(`tasks.${column} is not text: ${String(value)}`);
  }
  return value;
}

function nullableText(
  row: Record<string, SQLOutputValue>,
  column: string,
): string | null {
  return row[column] === null ? null : text(row, column);
}
