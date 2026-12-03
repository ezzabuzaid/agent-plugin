import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import {
  Connection,
  Copy,
  IterableSource,
  Pipeline,
  type PipelineClock,
} from '@eltjs/elt';
import {
  SQLiteDestination,
  SQLiteSyncHistory,
  type SQLiteTable,
  openDestination,
  warehouse,
} from '@eltjs/elt-sqlite';
import { Vectorizer } from '@eltjs/vectorizer/sqlite';
import { Mutex } from '@zukhruf/mutex';
import { SqliteStore } from '@zukhruf/mutex/sqlite';
import {
  type Filter,
  FusionRetriever,
  type RankedPassage,
  type StoredPassage,
} from '@zukhruf/retrieval';
import {
  AndMatch,
  OrMatch,
  SqliteBM25Retriever,
  SqliteEmbeddingRetriever,
  SqliteKeywordIndex,
  SqlitePassageStore,
} from '@zukhruf/retrieval/sqlite';
import {
  MissingError,
  SQLITE_ERROR,
  open,
  sqliteResultCode,
} from '@zukhruf/sqlite-open';
import { install } from '@zukhruf/vectors/sqlite';
import { APICallError, RetryError, wrapEmbeddingModel } from 'ai';

import type { BacklogRepository } from '../database/backlog-repository.ts';
import { readNumber } from '../database/rows.ts';
import type { BacklogFilters } from '../domain/backlog-item.ts';
import { KeywordsOnlyWarning } from './keywords-only-warning.ts';
import { SearchIndexBusyError } from './search-index-busy-error.ts';

/** The vector length of every item and query: Qwen3-Embedding at 1024 (MRL). */
export const EMBEDDING_DIMENSIONS = 1024;

/**
 * How long a keyword search waits for its pass: the copy, the passages and
 * the keyword index of one new item took 157-170 ms at the live size (4,755
 * items, load 14, 2026-11-25), about a tenth of this. The vectors refresh
 * after the keyword index, so a pass that the budget stops leaves the keyword
 * index current and its vectors for the next pass.
 */
export const KEYWORD_BUDGET_MS = 1_500;

/**
 * How long a search waits for the pass of another session: a batch of 64
 * items took 3.1-6.5 s on OpenRouter (2026-11-25), so a pass that embeds the
 * items of a day ends well inside it, and a backfill of every item does not.
 */
export const LOCK_LIMIT_MS = 120_000;

const VECTORIZER = 'backlog';

const QUERY_INSTRUCTION =
  'Instruct: Given a backlog search query, retrieve backlog items that describe the same work\nQuery:';

/** A model that the query side can wrap with QUERY_INSTRUCTION. */
type WrappableModel = Parameters<typeof wrapEmbeddingModel>[0]['model'];

/** What `similar` found, and how. */
export type SimilarItems =
  | { readonly found: 'by meaning and words'; readonly ids: number[] }
  | {
      readonly found: 'by words';
      readonly ids: number[];
      readonly warning: KeywordsOnlyWarning;
    };

/**
 * The search index of the backlog: an elt pipeline copies the changes of the
 * backlog into `search.sqlite`, and a vectorizer keeps one passage, its vector
 * and its keywords for each item. A search sees every write made before it:
 * a keyword search runs a pass when the keyword index misses a write, and
 * `similar` runs a pass each time.
 */
export class BacklogSearch {
  readonly #pipeline: Pipeline<SQLiteTable>;
  readonly #path: string;
  readonly #contract: Vectorizer['contract'];
  readonly #lock: Mutex;
  readonly #model: WrappableModel;
  readonly #repository: BacklogRepository;
  readonly #clock: Pick<PipelineClock, 'setTimeout' | 'clearTimeout'>;

  constructor(options: {
    readonly directory: string;
    readonly repository: BacklogRepository;
    readonly model: WrappableModel;
    /** The clock of the budget and the lock limit: globalThis in the CLI. */
    readonly clock: Pick<PipelineClock, 'setTimeout' | 'clearTimeout'>;
  }) {
    const { directory, repository, model, clock } = options;
    const destination = new SQLiteDestination({
      path: join(directory, 'search.sqlite'),
    });
    // elt's load only checks the fixed objects of its file, so the search
    // applies them first. The rows are kept: the backlog rebuilds the file,
    // but every item it loaded again would be embedded again.
    {
      using database = openDestination(destination.path);
      warehouse.apply(database, { rows: 'keep' });
    }
    const items = destination.table('items');
    const source = new IterableSource({
      identity: 'agent-backlog',
      streams: {
        items: {
          description:
            'Every backlog item of every repository, with the version of its last write; deleted items as tombstones.',
          jsonSchema: {
            type: 'object',
            description: 'A backlog item.',
            properties: {
              id: { type: 'integer', description: 'The item id.' },
              repository_id: {
                type: 'integer',
                description: 'The id of the repository of the item.',
              },
              title: { type: 'string', description: 'The title.' },
              description: {
                type: 'string',
                description: 'The full context.',
              },
              source: {
                type: ['string', 'null'],
                description: 'The agent, task or session that filed it.',
              },
              kind: {
                type: 'string',
                description: 'feature, defect, risk or debt.',
              },
              work_type: {
                type: 'string',
                description: 'business, internal, change or unplanned.',
              },
              status: { type: 'string', description: 'open or done.' },
              version: {
                type: 'integer',
                description: 'The version of the last write of the item.',
              },
            },
            required: [
              'id',
              'repository_id',
              'title',
              'description',
              'source',
              'kind',
              'work_type',
              'status',
              'version',
            ],
          },
          primaryKey: ['id'],
          cursorField: 'version',
          ordered: true,
          changes: ({ since }) => repository.changes(since),
        },
      },
    });
    const vectorizer = new Vectorizer({
      into: destination,
      from: items,
      name: VECTORIZER,
      description: 'Backlog items as passages, their vectors and keywords.',
      key: 'id',
      loading: { columns: ['title', 'description', 'source'] },
      chunking: 'none',
      embedding: { model, dimensions: EMBEDDING_DIMENSIONS, clock: globalThis },
      metadata: ['repository_id', 'kind', 'work_type', 'status'],
    });
    this.#pipeline = new Pipeline({
      clock: globalThis,
      history: new SQLiteSyncHistory(),
      connections: [
        new Connection({
          name: 'backlog',
          source,
          destination,
          steps: [
            new Copy(source.streams.items, items, {
              id: 'items',
              syncMode: 'incremental',
              destinationSyncMode: 'append_dedup',
            }),
          ],
        }),
      ],
      derived: [vectorizer],
    });
    this.#model = model;
    this.#repository = repository;
    this.#clock = clock;
    this.#path = destination.path;
    this.#contract = vectorizer.contract;
    this.#lock = new Mutex(
      new SqliteStore(join(directory, 'search.locks'), { clock: globalThis }),
    );
  }

  /**
   * The ids of the items that hold every word, best match first. An item
   * removed since the last pass can still be among them, as the keyword index
   * waits for no delete: the caller's read of the items leaves it out.
   */
  async keywords(words: string, filters: BacklogFilters): Promise<number[]> {
    const version = this.#repository.latestVersion();
    // With no item there is nothing to find, and no index to read yet.
    if (version === 0) return [];
    await this.#keywordPass(version);
    using database = open(this.#path, { readOnly: true });
    const store = new SqlitePassageStore({
      database,
      passages: this.#contract.passages,
      // Every other column, as the filter names them; no code reads them.
      metadata: (columns) => columns,
    });
    // A keyword search lists every match, and each item is one passage, so
    // the passage count is the topK that leaves none out.
    const passages = database
      .prepare(`SELECT count(*) AS count FROM "${this.#contract.passages}"`)
      .get();
    if (!passages) throw new Error('Could not count the passages.');
    const found = await new SqliteBM25Retriever({
      matching: new AndMatch(
        new SqliteKeywordIndex({ store, table: this.#contract.index }),
      ),
    }).retrieve(words, {
      filter: filterOf(filters),
      topK: readNumber(passages, 'count'),
    });
    return idsOf(found.passages);
  }

  /**
   * The ids of the items most like the text, by meaning and by words, best
   * first. When the model cannot embed the text, the items that hold any of
   * its words, with the warning that says so.
   */
  async similar(
    text: string,
    filters: BacklogFilters,
    limit: number,
  ): Promise<SimilarItems> {
    await this.#fullPass();
    using database = open(this.#path, { readOnly: true });
    install(database);
    const store = new SqlitePassageStore({
      database,
      passages: this.#contract.passages,
      // Every other column, as the filter names them; no code reads them.
      metadata: (columns) => columns,
    });
    const anyWord = new SqliteBM25Retriever({
      matching: new OrMatch(
        new SqliteKeywordIndex({ store, table: this.#contract.index }),
      ),
    });
    const meaning = new SqliteEmbeddingRetriever({
      store,
      vectors: this.#contract.vectors,
      // Qwen3-Embedding embeds a query after an instruction and a document
      // with none (its model card), so only the query side wraps the model;
      // the wrapper keeps the provider and model id of the stored vectors.
      model: wrapEmbeddingModel({
        model: this.#model,
        middleware: {
          specificationVersion: 'v4',
          transformParams: async ({ params }) => ({
            ...params,
            values: params.values.map(
              (value) => `${QUERY_INSTRUCTION}${value}`,
            ),
          }),
        },
      }),
    });
    const options = { filter: filterOf(filters), topK: limit };
    const missing = this.#itemsWithoutVectors(database);
    if (missing > 0) {
      const found = await anyWord.retrieve(text, options);
      return {
        found: 'by words',
        ids: idsOf(found.passages),
        warning: new KeywordsOnlyWarning(
          `${missing} items have no vector yet, so these items hold a word of the text and none was found by meaning.`,
        ),
      };
    }
    try {
      const found = await new FusionRetriever({
        retrievers: {
          meaning: { retriever: meaning },
          words: { retriever: anyWord },
        },
      }).retrieve(text, options);
      return { found: 'by meaning and words', ids: idsOf(found.passages) };
    } catch (error) {
      if (!APICallError.isInstance(error) && !RetryError.isInstance(error)) {
        throw error;
      }
      const found = await anyWord.retrieve(text, options);
      return {
        found: 'by words',
        ids: idsOf(found.passages),
        warning: new KeywordsOnlyWarning(
          `The embedding model did not answer, so these items hold a word of the text and none was found by meaning: ${error.message}`,
          { cause: error },
        ),
      };
    }
  }

  /**
   * A pass for a keyword read, in slices of the budget: each slice waits for
   * the lock and runs a pass until the budget stops it. The keyword index
   * then holds the write of the caller when the copy holds its version and
   * the index refreshed after the last copy; else the next slice tries
   * again, until LOCK_LIMIT_MS. An index that already holds the version
   * needs no pass, so the read takes no lock: a pass would only refresh the
   * vectors, which a keyword read does not use.
   */
  async #keywordPass(version: number): Promise<void> {
    if (this.#keywordsHold(version)) return;
    using deadline = this.#timeout(LOCK_LIMIT_MS);
    for (;;) {
      using budget = this.#timeout(KEYWORD_BUDGET_MS);
      const signal = AbortSignal.any([budget.signal, deadline.signal]);
      try {
        await this.#lock.acquire('pass', () => this.#pipeline.run({ signal }), {
          signal,
        });
      } catch (error) {
        if (
          error !== budget.signal.reason &&
          error !== deadline.signal.reason
        ) {
          throw error;
        }
      }
      if (this.#keywordsHold(version)) return;
      if (deadline.signal.aborted) {
        throw new SearchIndexBusyError(LOCK_LIMIT_MS);
      }
    }
  }

  /** A whole pass, vectors too, after a lock wait of at most LOCK_LIMIT_MS. */
  async #fullPass(): Promise<void> {
    using deadline = this.#timeout(LOCK_LIMIT_MS);
    try {
      await this.#lock.acquire(
        'pass',
        // The signal of an acquire bounds only the wait for the lock.
        () => this.#pipeline.run(),
        { signal: deadline.signal },
      );
    } catch (error) {
      if (error === deadline.signal.reason) {
        throw new SearchIndexBusyError(LOCK_LIMIT_MS);
      }
      throw error;
    }
  }

  /**
   * Whether the keyword index holds every item write up to `version`: the
   * copy holds that version, and the keyword index last began to read after
   * the last commit of the copy (elt-sqlite: `committed_in` of each row,
   * `_elt_commits`, and `as_of` of `derived_status`). A delete needs no
   * check: an id that is gone leaves the listing when the caller reads the
   * items.
   */
  #keywordsHold(version: number): boolean {
    try {
      using database = open(this.#path, { readOnly: true });
      const row = database
        .prepare(
          `SELECT
             (SELECT coalesce(max(version), 0) FROM items) AS copied,
             (SELECT max(c.committed_at) FROM raw_items AS r
                JOIN _elt_commits AS c ON c.number = r.committed_in
             ) AS committed_at,
             k.state, k.as_of
           FROM derived_status AS k
           WHERE k.dataset = '${VECTORIZER}_keywords'`,
        )
        .get();
      return (
        row !== undefined &&
        readNumber(row, 'copied') >= version &&
        row.state === 'current' &&
        typeof row.as_of === 'string' &&
        typeof row.committed_at === 'string' &&
        row.as_of >= row.committed_at
      );
    } catch (error) {
      // Before the first pass makes the file and its tables, nothing holds.
      if (error instanceof MissingError) return false;
      if (
        sqliteResultCode(error)?.code === SQLITE_ERROR &&
        Error.isError(error) &&
        error.message.startsWith('no such table')
      ) {
        return false;
      }
      throw error;
    }
  }

  /** The passages that no vector of the current model answers for. */
  #itemsWithoutVectors(database: DatabaseSync): number {
    const row = database
      .prepare(
        `SELECT count(*) AS missing FROM "${this.#contract.passages}" AS p
         WHERE NOT EXISTS (
           SELECT 1 FROM "${this.#contract.vectors}" AS v WHERE v.id = p.id
         )`,
      )
      .get();
    if (!row) throw new Error('Could not count the passages without vectors.');
    return readNumber(row, 'missing');
  }

  /** An abort signal that the clock fires after `ms`, and its disposal. */
  #timeout(ms: number): { readonly signal: AbortSignal } & Disposable {
    const controller = new AbortController();
    const timer = this.#clock.setTimeout(
      () =>
        controller.abort(
          new DOMException(`The search waited ${ms} ms.`, 'TimeoutError'),
        ),
      ms,
    );
    return {
      signal: controller.signal,
      [Symbol.dispose]: () => this.#clock.clearTimeout(timer),
    };
  }
}

/** The item ids of the passages: one passage per item, keyed by its id. */
function idsOf(found: readonly RankedPassage<StoredPassage>[]): number[] {
  return found.map(({ passage }) => Number(passage.source));
}

/** The filters as a filter on the metadata that each passage carries. */
function filterOf(filters: BacklogFilters): Filter {
  const metadata = {
    repository_id: filters.repositoryId,
    kind: filters.kind,
    work_type: filters.workType,
    status: filters.status,
  };
  return {
    operator: 'AND',
    conditions: Object.entries(metadata).flatMap(([column, value]) =>
      value === undefined
        ? []
        : [{ field: `metadata.${column}`, operator: '==', value }],
    ),
  };
}
