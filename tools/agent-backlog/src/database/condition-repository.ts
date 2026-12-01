import type { DatabaseSync, SQLInputValue } from 'node:sqlite';

import { transaction } from '@zukhruf/sqlite-transaction';

import type {
  CheckedCondition,
  ConditionCheck,
  ConditionInput,
  ConditionState,
  OpenDecision,
  StoredCondition,
} from '../domain/condition.ts';
import { BacklogItemNotFoundError } from './errors.ts';
import {
  readNullableNumber,
  readNullableString,
  readNumber,
  readString,
} from './rows.ts';

const SQLITE_CONSTRAINT_FOREIGNKEY = 787;
const SQLITE_CONSTRAINT_PRIMARYKEY = 1555;

export class BlockedByCycleError extends Error {
  constructor(itemId: number, blockingItemId: number) {
    super(
      `#${itemId} cannot be blocked by #${blockingItemId}: #${blockingItemId} already waits on #${itemId}.`,
    );
    this.name = 'BlockedByCycleError';
  }
}

export class ConditionNotFoundError extends Error {
  constructor(kind: string, id: number) {
    super(`No ${kind} condition #${id} was found.`);
    this.name = 'ConditionNotFoundError';
  }
}

export class ConditionAlreadyMetError extends Error {
  constructor(id: number) {
    super(`Until condition #${id} is already met.`);
    this.name = 'ConditionAlreadyMetError';
  }
}

export class OpenDecisionExistsError extends Error {
  constructor(itemId: number, question: string) {
    super(
      `#${itemId} already waits on the question "${question}". Record its answer with decide first.`,
    );
    this.name = 'OpenDecisionExistsError';
  }
}

export class NoOpenDecisionError extends Error {
  constructor(itemId: number) {
    super(`#${itemId} has no decision that waits for an answer.`);
    this.name = 'NoOpenDecisionError';
  }
}

/** The condition rows of the backlog database. */
export class ConditionRepository {
  readonly #database: DatabaseSync;

  constructor(database: DatabaseSync) {
    this.#database = database;
  }

  add(itemId: number, inputs: readonly ConditionInput[]): void {
    transaction(
      this.#database,
      () => {
        for (const input of inputs) this.#insert(itemId, input);
      },
      { mode: 'immediate' },
    );
  }

  /** The conditions of the given items, or of every open item. */
  list(itemIds?: readonly number[]): StoredCondition[] {
    const scope =
      itemIds === undefined
        ? `item_id IN (SELECT id FROM backlog_items WHERE status = 'open')`
        : `item_id IN (SELECT value FROM json_each(?))`;
    const parameters: SQLInputValue[] =
      itemIds === undefined ? [] : [JSON.stringify(itemIds)];

    return [
      ...this.#all(
        `SELECT conditions.*, blocking.status AS blocking_status
         FROM blocked_by_conditions AS conditions
         JOIN backlog_items AS blocking
           ON blocking.id = conditions.blocking_item_id
         WHERE ${scope}`,
        parameters,
      ).map(toBlockedBy),
      ...this.#all(
        `SELECT conditions.*, checks.state, checks.detail, checks.checked_at_ms
         FROM published_conditions AS conditions
         LEFT JOIN published_checks AS checks
           ON checks.condition_id = conditions.id
         WHERE ${scope}`,
        parameters,
      ).map(toPublished),
      ...this.#all(
        `SELECT conditions.*, checks.state, checks.detail, checks.checked_at_ms,
           repositories.name AS repository_name,
           repositories.git_common_directory
         FROM clean_conditions AS conditions
         JOIN repositories ON repositories.id = conditions.repository_id
         LEFT JOIN clean_checks AS checks
           ON checks.condition_id = conditions.id
         WHERE ${scope}`,
        parameters,
      ).map(toClean),
      ...this.#all(
        `SELECT conditions.*, until_met.note, until_met.met_at_ms
         FROM until_conditions AS conditions
         LEFT JOIN until_met ON until_met.condition_id = conditions.id
         WHERE ${scope}`,
        parameters,
      ).map(toUntil),
      ...this.#all(
        `SELECT conditions.*, decision_answers.answer,
           decision_answers.answered_at_ms
         FROM decision_conditions AS conditions
         LEFT JOIN decision_answers
           ON decision_answers.condition_id = conditions.id
         WHERE ${scope}`,
        parameters,
      ).map(toDecision),
    ].sort((first, second) => first.createdAtMs - second.createdAtMs);
  }

  saveCheck(
    condition: CheckedCondition,
    result: { state: ConditionState; detail: string },
  ): ConditionCheck {
    const table =
      condition.kind === 'published' ? 'published_checks' : 'clean_checks';
    const row = this.#database
      .prepare(
        `INSERT INTO ${table} (condition_id, state, detail) VALUES (?, ?, ?)
         ON CONFLICT (condition_id) DO UPDATE SET
           state = excluded.state,
           detail = excluded.detail,
           checked_at_ms = excluded.checked_at_ms
         RETURNING state, detail, checked_at_ms`,
      )
      .get(condition.id, result.state, result.detail);

    if (!row) throw new Error('Saving the check returned no row.');
    return toCheck(row);
  }

  /** Marks an until condition met and returns the id of its item. */
  markMet(conditionId: number, note: string): number {
    const row = this.#database
      .prepare('SELECT item_id FROM until_conditions WHERE id = ?')
      .get(conditionId);
    if (!row) throw new ConditionNotFoundError('until', conditionId);
    try {
      this.#database
        .prepare('INSERT INTO until_met (condition_id, note) VALUES (?, ?)')
        .run(conditionId, note);
    } catch (error) {
      if (hasErrorCode(error, SQLITE_CONSTRAINT_PRIMARYKEY)) {
        throw new ConditionAlreadyMetError(conditionId);
      }
      throw error;
    }
    return readNumber(row, 'item_id');
  }

  /** The decisions of an item that wait for an answer, oldest first. */
  openDecisionsOf(itemId: number): OpenDecision[] {
    return this.#openDecisions('decisions.item_id = ?', [itemId]);
  }

  /** The decisions that wait for an answer, in one repository or in all. */
  openDecisions(repositoryId: number | undefined): OpenDecision[] {
    return repositoryId === undefined
      ? this.#openDecisions('true', [])
      : this.#openDecisions('backlog.repository_id = ?', [repositoryId]);
  }

  #openDecisions(clause: string, parameters: SQLInputValue[]): OpenDecision[] {
    return this.#all(
      `SELECT decisions.id AS condition_id, decisions.item_id,
         decisions.question, decisions.created_at_ms,
         backlog.title AS item_title, backlog.repository_name
       FROM decision_conditions AS decisions
       JOIN backlog ON backlog.id = decisions.item_id
       WHERE backlog.status = 'open'
         AND NOT EXISTS (
           SELECT 1 FROM decision_answers
           WHERE decision_answers.condition_id = decisions.id
         )
         AND ${clause}
       ORDER BY decisions.created_at_ms, decisions.id`,
      parameters,
    ).map((row) => ({
      conditionId: readNumber(row, 'condition_id'),
      itemId: readNumber(row, 'item_id'),
      itemTitle: readString(row, 'item_title'),
      repositoryName: readString(row, 'repository_name'),
      question: readString(row, 'question'),
      createdAtMs: readNumber(row, 'created_at_ms'),
    }));
  }

  /** Records the answer to the question that the item waits on. */
  answer(itemId: number, answer: string): void {
    transaction(
      this.#database,
      () => {
        const [open] = this.openDecisionsOf(itemId);
        if (!open) throw new NoOpenDecisionError(itemId);
        this.#run(
          'INSERT INTO decision_answers (condition_id, answer) VALUES (?, ?)',
          [open.conditionId, answer],
        );
      },
      { mode: 'immediate' },
    );
  }

  /**
   * Records which items of the scope are ready now, and returns the ones that
   * were not ready at the last record.
   */
  markReady(
    scopeItemIds: readonly number[],
    readyItemIds: readonly number[],
  ): Set<number> {
    return transaction(
      this.#database,
      () => {
        const ready = JSON.stringify(readyItemIds);
        const newlyReady = this.#all(
          `SELECT value AS item_id FROM json_each(?)
           WHERE value NOT IN (SELECT item_id FROM ready_marks)`,
          [ready],
        ).map((row) => readNumber(row, 'item_id'));
        this.#database
          .prepare(
            `DELETE FROM ready_marks
             WHERE item_id IN (SELECT value FROM json_each(?))
               AND item_id NOT IN (SELECT value FROM json_each(?))`,
          )
          .run(JSON.stringify(scopeItemIds), ready);
        this.#database
          .prepare(
            `INSERT INTO ready_marks (item_id)
             SELECT value FROM json_each(?) WHERE true
             ON CONFLICT (item_id) DO NOTHING`,
          )
          .run(ready);
        return new Set(newlyReady);
      },
      { mode: 'immediate' },
    );
  }

  /** Open items whose description names a trigger in prose only. */
  listTriggerProseWithoutConditions(): number[] {
    return this.#all(
      `SELECT id FROM backlog_items AS items
       WHERE status = 'open'
         AND instr(description, 'Trigger:') > 0
         AND NOT EXISTS (SELECT 1 FROM blocked_by_conditions WHERE item_id = items.id)
         AND NOT EXISTS (SELECT 1 FROM published_conditions WHERE item_id = items.id)
         AND NOT EXISTS (SELECT 1 FROM clean_conditions WHERE item_id = items.id)
         AND NOT EXISTS (SELECT 1 FROM until_conditions WHERE item_id = items.id)
         AND NOT EXISTS (SELECT 1 FROM decision_conditions WHERE item_id = items.id)
       ORDER BY id`,
      [],
    ).map((row) => readNumber(row, 'id'));
  }

  /** The time of the database clock, the clock of every stored timestamp. */
  nowMs(): number {
    const row = this.#database
      .prepare(`SELECT CAST(unixepoch('subsec') * 1000 AS INTEGER) AS now_ms`)
      .get();
    if (!row) throw new Error('Could not read the database clock.');
    return readNumber(row, 'now_ms');
  }

  #insert(itemId: number, input: ConditionInput): void {
    switch (input.kind) {
      case 'blocked-by':
        this.#insertBlockedBy(itemId, input.blockingItemId);
        return;
      case 'published':
        this.#run(
          `INSERT INTO published_conditions (item_id, package_name, version_range)
           VALUES (?, ?, ?) ON CONFLICT DO NOTHING`,
          [itemId, input.packageName, input.range],
        );
        return;
      case 'clean':
        this.#run(
          `INSERT INTO clean_conditions (item_id, repository_id, glob)
           VALUES (?, ?, ?) ON CONFLICT DO NOTHING`,
          [itemId, input.repositoryId, input.glob],
        );
        return;
      case 'until':
        this.#run(
          'INSERT INTO until_conditions (item_id, text) VALUES (?, ?)',
          [itemId, input.text],
        );
        return;
      case 'decision':
        this.#refuseSecondOpenDecision(itemId);
        this.#run(
          'INSERT INTO decision_conditions (item_id, question) VALUES (?, ?)',
          [itemId, input.question],
        );
    }
  }

  /** `decide` names an item, so an item waits on one question at a time. */
  #refuseSecondOpenDecision(itemId: number): void {
    const [open] = this.openDecisionsOf(itemId);
    if (open) throw new OpenDecisionExistsError(itemId, open.question);
  }

  #insertBlockedBy(itemId: number, blockingItemId: number): void {
    const cycle = this.#database
      .prepare(
        `WITH RECURSIVE reached (id) AS (
           SELECT ?
           UNION
           SELECT conditions.blocking_item_id
           FROM blocked_by_conditions AS conditions
           JOIN reached ON conditions.item_id = reached.id
         )
         SELECT 1 FROM reached WHERE id = ?`,
      )
      .get(blockingItemId, itemId);
    if (cycle) throw new BlockedByCycleError(itemId, blockingItemId);

    try {
      this.#run(
        `INSERT INTO blocked_by_conditions (item_id, blocking_item_id)
         VALUES (?, ?) ON CONFLICT DO NOTHING`,
        [itemId, blockingItemId],
      );
    } catch (error) {
      if (hasErrorCode(error, SQLITE_CONSTRAINT_FOREIGNKEY)) {
        throw new BacklogItemNotFoundError(blockingItemId);
      }
      throw error;
    }
  }

  #run(sql: string, parameters: SQLInputValue[]): void {
    this.#database.prepare(sql).run(...parameters);
  }

  #all(sql: string, parameters: SQLInputValue[]): Record<string, unknown>[] {
    return this.#database.prepare(sql).all(...parameters);
  }
}

function hasErrorCode(error: unknown, code: number): boolean {
  return Error.isError(error) && 'errcode' in error && error.errcode === code;
}

function base(row: Record<string, unknown>) {
  return {
    id: readNumber(row, 'id'),
    itemId: readNumber(row, 'item_id'),
    createdAtMs: readNumber(row, 'created_at_ms'),
  };
}

function toBlockedBy(row: Record<string, unknown>): StoredCondition {
  return {
    kind: 'blocked-by',
    ...base(row),
    blockingItemId: readNumber(row, 'blocking_item_id'),
    blockingItemDone: readString(row, 'blocking_status') === 'done',
  };
}

function toPublished(row: Record<string, unknown>): StoredCondition {
  return {
    kind: 'published',
    ...base(row),
    packageName: readString(row, 'package_name'),
    range: readString(row, 'version_range'),
    check: toNullableCheck(row),
  };
}

function toClean(row: Record<string, unknown>): StoredCondition {
  return {
    kind: 'clean',
    ...base(row),
    repositoryId: readNumber(row, 'repository_id'),
    repositoryName: readString(row, 'repository_name'),
    gitCommonDirectory: readString(row, 'git_common_directory'),
    glob: readString(row, 'glob'),
    check: toNullableCheck(row),
  };
}

function toUntil(row: Record<string, unknown>): StoredCondition {
  const note = readNullableString(row, 'note');
  const metAtMs = readNullableNumber(row, 'met_at_ms');
  return {
    kind: 'until',
    ...base(row),
    text: readString(row, 'text'),
    met: note === null || metAtMs === null ? null : { note, metAtMs },
  };
}

function toDecision(row: Record<string, unknown>): StoredCondition {
  const text = readNullableString(row, 'answer');
  const answeredAtMs = readNullableNumber(row, 'answered_at_ms');
  return {
    kind: 'decision',
    ...base(row),
    question: readString(row, 'question'),
    answer:
      text === null || answeredAtMs === null ? null : { text, answeredAtMs },
  };
}

function toNullableCheck(row: Record<string, unknown>): ConditionCheck | null {
  return row.checked_at_ms === null ? null : toCheck(row);
}

function toCheck(row: Record<string, unknown>): ConditionCheck {
  const state = readString(row, 'state');
  if (state !== 'met' && state !== 'not-met' && state !== 'unknown') {
    throw new Error(`Unexpected check state: ${state}`);
  }
  return {
    state,
    detail: readString(row, 'detail'),
    checkedAtMs: readNumber(row, 'checked_at_ms'),
  };
}
