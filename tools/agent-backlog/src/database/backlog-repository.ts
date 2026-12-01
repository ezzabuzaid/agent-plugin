import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';

import { open } from '@zukhruf/sqlite-open';
import { transaction } from '@zukhruf/sqlite-transaction';

import {
  type BacklogFilters,
  type BacklogItem,
  type BacklogKind,
  type BacklogStats,
  type BacklogStatus,
  type CreateBacklogItem,
  type GitRepository,
  type RepositorySummary,
  type UpdateBacklogItem,
  type WorkType,
  isBacklogKind,
  isBacklogStatus,
  isWorkType,
} from '../domain/backlog-item.ts';
import type { ConditionInput } from '../domain/condition.ts';
import {
  type ItemEvent,
  type SessionWrite,
  isItemAction,
} from '../domain/item-event.ts';
import { ConditionRepository } from './condition-repository.ts';
import {
  AmbiguousRepositoryError,
  BacklogItemNotFoundError,
  BlockingItemRemovalError,
  RepositoryNotFoundError,
} from './errors.ts';
import {
  readNullableNumber,
  readNullableString,
  readNumber,
  readString,
} from './rows.ts';
import { SCHEMA_SQL, SCHEMA_UPGRADES, SCHEMA_VERSION } from './schema.ts';

const DATABASE_FILENAME = 'backlog.sqlite';
const SQLITE_CONSTRAINT_FOREIGNKEY = 787;

export interface DatabaseDiagnostics {
  databasePath: string;
  foreignKeyViolationCount: number;
  integrityMessages: string[];
  schemaVersion: number;
  sqliteVersion: string;
}

/** An item as the search index reads it, with the version of its last write. */
export interface BacklogIndexRow {
  readonly id: number;
  readonly repository_id: number;
  readonly title: string;
  readonly description: string;
  readonly source: string | null;
  readonly kind: BacklogKind;
  readonly work_type: WorkType;
  readonly status: BacklogStatus;
  readonly version: number;
}

/** An item that was deleted, at the version of its delete. */
export interface BacklogTombstone {
  readonly deleted: { readonly id: number };
  readonly version: number;
}

export type BacklogChange = BacklogIndexRow | BacklogTombstone;

interface BacklogRepositoryOptions {
  readOnly?: boolean;
}

export class BacklogRepository {
  readonly databasePath: string;
  readonly conditions: ConditionRepository;
  readonly #database: DatabaseSync;

  constructor(directory: string, options: BacklogRepositoryOptions = {}) {
    if (!options.readOnly) mkdirSync(directory, { recursive: true });
    this.databasePath = join(directory, DATABASE_FILENAME);
    if (options.readOnly) {
      this.#database = open(this.databasePath, { readOnly: true });
    } else {
      this.#database = open(this.databasePath);
      this.#migrate();
    }
    this.conditions = new ConditionRepository(this.#database);
  }

  close(): void {
    this.#database.close();
  }

  registerRepository(repository: GitRepository): RepositorySummary {
    const row = this.#database
      .prepare(
        `INSERT INTO repositories (name, git_common_directory)
         VALUES (?, ?)
         ON CONFLICT (git_common_directory) DO UPDATE SET
           name = excluded.name,
           last_seen_at_ms = CAST(unixepoch('subsec') * 1000 AS INTEGER)
         RETURNING id`,
      )
      .get(repository.name, repository.gitCommonDirectory);

    if (!row) throw new Error('Repository registration returned no row.');
    return this.getRepository(String(readNumber(row, 'id')));
  }

  create(
    repository: GitRepository,
    input: CreateBacklogItem,
    conditions: readonly ConditionInput[] = [],
  ): BacklogItem {
    return transaction(
      this.#database,
      () => {
        const item = this.#insert(repository, input);
        this.conditions.add(item.id, conditions);
        return item;
      },
      { mode: 'immediate' },
    );
  }

  /**
   * Runs one write of an item and, when a session makes it, records the write
   * as an event of that session in the same transaction, so no write lands
   * without its event.
   */
  write<T extends { readonly id: number }>(
    by: SessionWrite | undefined,
    // A write is synchronous, as node:sqlite is, so the transaction holds it.
    change: () => T extends PromiseLike<unknown> ? never : T,
  ): T {
    return transaction(
      this.#database,
      () => {
        const written = change();
        if (by !== undefined) {
          this.#database
            .prepare(
              'INSERT INTO item_events (item_id, session, action) VALUES (?, ?, ?)',
            )
            .run(written.id, by.session, by.action);
        }
        return written;
      },
      { mode: 'immediate' },
    );
  }

  /** The items that the session wrote, in the order of list, within the filters. */
  listWrittenBy(session: string, filters: BacklogFilters = {}): BacklogItem[] {
    return this.#list(filters, session);
  }

  /** The writes of the session to each of the items, oldest first. */
  eventsOf(
    session: string,
    itemIds: readonly number[],
  ): Map<number, ItemEvent[]> {
    const rows = this.#database
      .prepare(
        `SELECT item_id, action, at_ms FROM item_events
         WHERE session = ? AND item_id IN (SELECT value FROM json_each(?))
         ORDER BY rowid`,
      )
      .all(session, JSON.stringify(itemIds));
    const events = new Map<number, ItemEvent[]>();
    for (const row of rows) {
      const itemId = readNumber(row, 'item_id');
      const action = readString(row, 'action');
      if (!isItemAction(action)) {
        throw new Error(`Unexpected item event action: ${action}`);
      }
      const itemEvents = events.get(itemId) ?? [];
      itemEvents.push({ action, atMs: readNumber(row, 'at_ms') });
      events.set(itemId, itemEvents);
    }
    return events;
  }

  #insert(repository: GitRepository, input: CreateBacklogItem): BacklogItem {
    const registered = this.registerRepository(repository);
    const row = this.#database
      .prepare(
        `INSERT INTO backlog_items (
          repository_id,
          title,
          description,
          kind,
          work_type,
          source
        ) VALUES (?, ?, ?, ?, ?, ?)
        RETURNING id`,
      )
      .get(
        registered.id,
        input.title,
        input.description ?? '',
        input.kind,
        input.workType,
        input.source ?? null,
      );

    if (!row) throw new Error('Backlog insertion returned no row.');
    return this.get(readNumber(row, 'id'));
  }

  get(id: number): BacklogItem {
    const row = this.#database
      .prepare('SELECT * FROM backlog WHERE id = ?')
      .get(id);

    if (!row) throw new BacklogItemNotFoundError(id);
    return toBacklogItem(row);
  }

  list(filters: BacklogFilters = {}): BacklogItem[] {
    return this.#list(filters);
  }

  #list(filters: BacklogFilters, writtenBy?: string): BacklogItem[] {
    const clauses: string[] = [];
    const parameters: SQLInputValue[] = [];

    if (writtenBy !== undefined) {
      clauses.push(
        `EXISTS (
           SELECT 1 FROM item_events
           WHERE item_events.item_id = backlog.id AND item_events.session = ?
         )`,
      );
      parameters.push(writtenBy);
    }

    if (filters.repositoryId !== undefined) {
      clauses.push('backlog.repository_id = ?');
      parameters.push(filters.repositoryId);
    }

    if (filters.kind) {
      clauses.push('backlog.kind = ?');
      parameters.push(filters.kind);
    }

    if (filters.workType) {
      clauses.push('backlog.work_type = ?');
      parameters.push(filters.workType);
    }

    if (filters.status) {
      clauses.push('backlog.status = ?');
      parameters.push(filters.status);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.#database
      .prepare(
        `SELECT backlog.*
         FROM backlog
         ${where}
         ORDER BY backlog.status = 'done', backlog.updated_at_ms DESC, backlog.id DESC`,
      )
      .all(...parameters);

    return rows.map(toBacklogItem);
  }

  /**
   * The items of the ids, in the order of the ids: a search gives them best
   * first. An id that is gone is left out, as a delete can land between the
   * search and this read.
   */
  items(ids: readonly number[]): BacklogItem[] {
    const rows = this.#database
      .prepare(
        `SELECT backlog.*
         FROM json_each(?) AS wanted
         JOIN backlog ON backlog.id = wanted.value
         ORDER BY wanted.key`,
      )
      .all(JSON.stringify(ids));

    return rows.map(toBacklogItem);
  }

  listRepositories(): RepositorySummary[] {
    return this.#database
      .prepare(
        `SELECT *
         FROM repository_backlog_summary
         ORDER BY last_item_update_ms DESC, last_seen_at_ms DESC, name`,
      )
      .all()
      .map(toRepositorySummary);
  }

  findRepositoryByGitCommonDirectory(
    gitCommonDirectory: string,
  ): RepositorySummary | null {
    const row = this.#database
      .prepare(
        `SELECT * FROM repository_backlog_summary
         WHERE git_common_directory = ?`,
      )
      .get(gitCommonDirectory);

    return row ? toRepositorySummary(row) : null;
  }

  diagnose(): DatabaseDiagnostics {
    const sqliteVersionRow = this.#database
      .prepare('SELECT sqlite_version() AS sqlite_version')
      .get();
    const schemaVersionRow = this.#database
      .prepare('PRAGMA user_version')
      .get();
    const integrityMessages = this.#database
      .prepare('PRAGMA integrity_check')
      .all()
      .map((row) => readString(row, 'integrity_check'));
    const foreignKeyViolationCount = this.#database
      .prepare('PRAGMA foreign_key_check')
      .all().length;

    if (!sqliteVersionRow || !schemaVersionRow) {
      throw new Error('Could not read SQLite diagnostic information.');
    }

    return {
      databasePath: this.databasePath,
      foreignKeyViolationCount,
      integrityMessages,
      schemaVersion: readNumber(schemaVersionRow, 'user_version'),
      sqliteVersion: readString(sqliteVersionRow, 'sqlite_version'),
    };
  }

  getRepository(selector: string): RepositorySummary {
    const id = Number(selector);
    const rows =
      Number.isSafeInteger(id) && id > 0
        ? this.#database
            .prepare('SELECT * FROM repository_backlog_summary WHERE id = ?')
            .all(id)
        : this.#database
            .prepare(
              `SELECT * FROM repository_backlog_summary
             WHERE name = ? COLLATE NOCASE`,
            )
            .all(selector);

    const [row, ...others] = rows;
    if (!row) throw new RepositoryNotFoundError(selector);
    if (others.length > 0) throw new AmbiguousRepositoryError(selector);
    return toRepositorySummary(row);
  }

  update(id: number, input: UpdateBacklogItem): BacklogItem {
    this.get(id);
    const assignments: string[] = [];
    const parameters: SQLInputValue[] = [];

    if (input.title !== undefined) {
      assignments.push('title = ?');
      parameters.push(input.title);
    }

    if (input.description !== undefined) {
      assignments.push('description = ?');
      parameters.push(input.description);
    }

    if (input.kind !== undefined) {
      assignments.push('kind = ?');
      parameters.push(input.kind);
    }

    if (input.workType !== undefined) {
      assignments.push('work_type = ?');
      parameters.push(input.workType);
    }

    if (input.source !== undefined) {
      assignments.push('source = ?');
      parameters.push(input.source);
    }

    if (assignments.length === 0) return this.get(id);

    parameters.push(id);
    this.#database
      .prepare(
        `UPDATE backlog_items SET ${assignments.join(', ')} WHERE id = ?`,
      )
      .run(...parameters);

    return this.get(id);
  }

  stats(repositoryId: number | undefined, sinceMs: number): BacklogStats {
    const result: BacklogStats = {
      openByKind: { feature: 0, defect: 0, risk: 0, debt: 0 },
      openByWorkType: { business: 0, internal: 0, change: 0, unplanned: 0 },
      doneSinceByKind: { feature: 0, defect: 0, risk: 0, debt: 0 },
      doneSinceByWorkType: {
        business: 0,
        internal: 0,
        change: 0,
        unplanned: 0,
      },
      openTotal: 0,
      doneSinceTotal: 0,
      sinceMs,
    };

    const scope = repositoryId === undefined ? '' : 'AND repository_id = ?';
    const scopeParameters: SQLInputValue[] =
      repositoryId === undefined ? [] : [repositoryId];
    const openRows = this.#database
      .prepare(
        `SELECT kind, work_type, COUNT(*) AS item_count
         FROM backlog
         WHERE status = 'open' ${scope}
         GROUP BY kind, work_type`,
      )
      .all(...scopeParameters);
    const doneRows = this.#database
      .prepare(
        `SELECT kind, work_type, COUNT(*) AS item_count
         FROM backlog
         WHERE status = 'done' AND completed_at_ms >= ? ${scope}
         GROUP BY kind, work_type`,
      )
      .all(sinceMs, ...scopeParameters);

    for (const row of openRows) {
      const { kind, workType, itemCount } = readStatsRow(row);
      result.openByKind[kind] += itemCount;
      result.openByWorkType[workType] += itemCount;
      result.openTotal += itemCount;
    }

    for (const row of doneRows) {
      const { kind, workType, itemCount } = readStatsRow(row);
      result.doneSinceByKind[kind] += itemCount;
      result.doneSinceByWorkType[workType] += itemCount;
      result.doneSinceTotal += itemCount;
    }

    return result;
  }

  setStatus(id: number, status: BacklogStatus): BacklogItem {
    this.get(id);
    this.#database
      .prepare(
        `UPDATE backlog_items
         SET completed_at_ms = CASE
           WHEN ? = 'done'
             THEN CAST(unixepoch('subsec') * 1000 AS INTEGER)
           ELSE NULL
         END
         WHERE id = ?`,
      )
      .run(status, id);

    return this.get(id);
  }

  remove(id: number): BacklogItem {
    const item = this.get(id);
    try {
      this.#database.prepare('DELETE FROM backlog_items WHERE id = ?').run(id);
    } catch (error) {
      if (
        Error.isError(error) &&
        'errcode' in error &&
        error.errcode === SQLITE_CONSTRAINT_FOREIGNKEY
      ) {
        throw new BlockingItemRemovalError(id);
      }
      throw error;
    }
    return item;
  }

  /**
   * The items written after version `since` and the items deleted after it,
   * in version order; every item and every tombstone when `since` is null.
   * The changes stream of the search index reads it (elt IterableSource,
   * "Changes since a version").
   */
  *changes(since: number | null): Generator<BacklogChange> {
    const rows = this.#database
      .prepare(
        `SELECT id, repository_id, title, description, source, kind,
           work_type, status, version, 0 AS deleted
         FROM backlog_items
         WHERE version > ?
         UNION ALL
         SELECT item_id, NULL, NULL, NULL, NULL, NULL, NULL, NULL, version,
           1 AS deleted
         FROM backlog_item_tombstones
         WHERE version > ?
         ORDER BY version`,
      )
      // Every version is at least 1, so 0 reads every change.
      .iterate(since ?? 0, since ?? 0);

    for (const row of rows) {
      yield readNumber(row, 'deleted') === 1
        ? {
            deleted: { id: readNumber(row, 'id') },
            version: readNumber(row, 'version'),
          }
        : toIndexRow(row);
    }
  }

  /** The version of the last item write, 0 for an empty backlog. */
  latestVersion(): number {
    const row = this.#database
      .prepare('SELECT coalesce(max(version), 0) AS version FROM backlog_items')
      .get();
    if (!row) throw new Error('Could not read the latest backlog version.');
    return readNumber(row, 'version');
  }

  #migrate(): void {
    if (this.#schemaVersion() === SCHEMA_VERSION) return;
    // Another process can open the same file at the same time, so each step
    // reads the version again inside its own write transaction.
    while (
      transaction(this.#database, () => this.#upgrade(), { mode: 'immediate' })
    ) {
      // One step done; the next transaction reads the version again.
    }
  }

  /** Takes the file one step toward SCHEMA_VERSION; false when it is there. */
  #upgrade(): boolean {
    const version = this.#schemaVersion();
    if (version === SCHEMA_VERSION) return false;
    const upgrade = version === 0 ? SCHEMA_SQL : SCHEMA_UPGRADES.get(version);
    if (upgrade === undefined) {
      throw new Error(
        `Unsupported database schema ${version}; this build expects schema ${SCHEMA_VERSION}.`,
      );
    }
    this.#database.exec(upgrade);
    this.#database.exec(
      `PRAGMA user_version = ${version === 0 ? SCHEMA_VERSION : version + 1}`,
    );
    return true;
  }

  #schemaVersion(): number {
    const row = this.#database.prepare('PRAGMA user_version').get();
    if (!row) throw new Error('Could not read the SQLite schema version.');
    return readNumber(row, 'user_version');
  }
}

function toIndexRow(row: Record<string, unknown>): BacklogIndexRow {
  return {
    id: readNumber(row, 'id'),
    repository_id: readNumber(row, 'repository_id'),
    title: readString(row, 'title'),
    description: readString(row, 'description'),
    source: readNullableString(row, 'source'),
    kind: readKind(row),
    work_type: readWorkType(row),
    status: readStatus(row),
    version: readNumber(row, 'version'),
  };
}

function toBacklogItem(row: Record<string, unknown>): BacklogItem {
  return {
    id: readNumber(row, 'id'),
    repositoryId: readNumber(row, 'repository_id'),
    repositoryName: readString(row, 'repository_name'),
    gitCommonDirectory: readString(row, 'git_common_directory'),
    title: readString(row, 'title'),
    description: readString(row, 'description'),
    kind: readKind(row),
    workType: readWorkType(row),
    status: readStatus(row),
    source: readNullableString(row, 'source'),
    createdAtMs: readNumber(row, 'created_at_ms'),
    updatedAtMs: readNumber(row, 'updated_at_ms'),
    completedAtMs: readNullableNumber(row, 'completed_at_ms'),
  };
}

function toRepositorySummary(row: Record<string, unknown>): RepositorySummary {
  return {
    id: readNumber(row, 'id'),
    name: readString(row, 'name'),
    gitCommonDirectory: readString(row, 'git_common_directory'),
    createdAtMs: readNumber(row, 'created_at_ms'),
    lastSeenAtMs: readNumber(row, 'last_seen_at_ms'),
    totalCount: readNumber(row, 'total_count'),
    openCount: readNumber(row, 'open_count'),
    doneCount: readNumber(row, 'done_count'),
    openDefectCount: readNumber(row, 'open_defect_count'),
    lastItemUpdateMs: readNullableNumber(row, 'last_item_update_ms'),
  };
}

function readStatsRow(row: Record<string, unknown>): {
  kind: BacklogKind;
  workType: WorkType;
  itemCount: number;
} {
  return {
    kind: readKind(row),
    workType: readWorkType(row),
    itemCount: readNumber(row, 'item_count'),
  };
}

function readKind(row: Record<string, unknown>): BacklogKind {
  const kind = readString(row, 'kind');
  if (!isBacklogKind(kind)) {
    throw new Error(`Unexpected backlog kind: ${kind}`);
  }
  return kind;
}

function readWorkType(row: Record<string, unknown>): WorkType {
  const workType = readString(row, 'work_type');
  if (!isWorkType(workType)) {
    throw new Error(`Unexpected backlog work type: ${workType}`);
  }
  return workType;
}

function readStatus(row: Record<string, unknown>): BacklogStatus {
  const status = readString(row, 'status');
  if (!isBacklogStatus(status)) {
    throw new Error(`Unexpected backlog status: ${status}`);
  }
  return status;
}
