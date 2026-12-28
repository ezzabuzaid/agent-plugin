import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { Connection, Copy, IterableSource, Pipeline } from '@eltjs/elt';
import {
  SQLiteDestination,
  SQLiteSyncHistory,
  type SQLiteTable,
  warehouse,
} from '@eltjs/elt-sqlite';
import { Vectorizer } from '@eltjs/vectorizer/sqlite';
import { SemaphoreSlim } from '@zukhruf/async';
import {
  FusionRetriever,
  type RankedPassage,
  type StoredPassage,
} from '@zukhruf/retrieval';
import {
  AndMatch,
  MemoryExactSearch,
  OrMatch,
  SqliteBM25Retriever,
  SqliteEmbeddingRetriever,
  SqliteKeywordIndex,
  SqlitePassageStore,
  SqlitePassageVectors,
} from '@zukhruf/retrieval/sqlite';
import { MissingError, open } from '@zukhruf/sqlite-open';
import { APICallError, RetryError, wrapEmbeddingModel } from 'ai';

import type { TasksDatabase } from '../tasks-database.ts';
import { KeywordsOnlyWarning } from './keywords-only-warning.ts';

/** The vector length of every task and query: Qwen3-Embedding at 1024 (MRL). */
export const EMBEDDING_DIMENSIONS = 1024;

/** The most tasks that `search` lists. */
export const SEARCH_LIMIT = 50;

const VECTORIZER = 'tasks';

const QUERY_INSTRUCTION =
  'Instruct: Given a task search query, retrieve tasks that describe the same work\nQuery:';

/** A model that the query side can wrap with QUERY_INSTRUCTION. */
type WrappableModel = Parameters<typeof wrapEmbeddingModel>[0]['model'];

/** What `similar` found, and how. */
export type SimilarTasks =
  | { readonly found: 'by meaning and words'; readonly ids: string[] }
  | {
      readonly found: 'by words';
      readonly ids: string[];
      readonly warning: KeywordsOnlyWarning;
    };

/** No `sync` has made the search index yet. */
export class SearchIndexMissingError extends Error {
  override readonly name = 'SearchIndexMissingError';

  constructor(path: string, options: ErrorOptions) {
    super(`No search index at ${path}. Run "sync" first.`, options);
  }
}

/**
 * The search index of the tasks: an elt pipeline copies every task of
 * `tasks.db` into `search.sqlite`, and a vectorizer keeps one passage, its
 * vector and its keywords for each task. `sync`, the only writer of
 * `tasks.db`, refreshes it at its end, so a search reads it as it is.
 */
export class TaskSearch {
  readonly #pipeline: Pipeline<SQLiteTable>;
  readonly #path: string;
  readonly #contract: Vectorizer['contract'];
  readonly #model: WrappableModel;

  constructor(options: {
    readonly directory: string;
    readonly tasks: TasksDatabase;
    readonly model: WrappableModel;
  }) {
    const { directory, tasks, model } = options;
    const destination = new SQLiteDestination({
      path: join(directory, 'search.sqlite'),
    });
    const indexed = destination.table('tasks');
    const source = new IterableSource({
      identity: 'google-tasks',
      streams: {
        tasks: {
          description:
            'Every task of tasks.db. Each pass reads them all and replaces the copy, so a task that a sync removed is gone.',
          jsonSchema: {
            type: 'object',
            description: 'A task.',
            properties: {
              id: { type: 'string', description: 'The Google task id.' },
              title: { type: 'string', description: 'The title.' },
              notes: {
                type: ['string', 'null'],
                description: 'The notes.',
              },
              list_title: {
                type: 'string',
                description: 'The title of its task list.',
              },
            },
            required: ['id', 'title', 'notes', 'list_title'],
          },
          primaryKey: ['id'],
          snapshot: () => tasks.indexed(),
        },
      },
    });
    const vectorizer = new Vectorizer({
      into: destination,
      from: indexed,
      name: VECTORIZER,
      description: 'Tasks as passages, their vectors and keywords.',
      key: 'id',
      loading: { columns: ['title', 'notes', 'list_title'] },
      chunking: 'none',
      embedding: { model, dimensions: EMBEDDING_DIMENSIONS, clock: globalThis },
    });
    this.#pipeline = new Pipeline({
      clock: globalThis,
      history: new SQLiteSyncHistory(),
      connections: [
        new Connection({
          name: 'tasks',
          source,
          destination,
          steps: [
            new Copy(source.streams.tasks, indexed, {
              syncMode: 'full_refresh',
              destinationSyncMode: 'overwrite_dedup',
            }),
          ],
        }),
      ],
      derived: [vectorizer],
      admission: new SemaphoreSlim(1),
    });
    this.#model = model;
    this.#path = destination.path;
    this.#contract = vectorizer.contract;
  }

  /**
   * Brings the index in step with `tasks.db`. The keyword index refreshes
   * before the vectors, so a task whose vector the model failed is found by
   * its words at once and gets its vector at a later refresh. Gives the
   * count of the tasks with no vector.
   */
  async refresh(): Promise<{ readonly withoutVectors: number }> {
    // elt's load only checks the fixed objects of its file, so the refresh
    // applies them first, which also makes the file: until then a search
    // finds no index. The rows are kept: the tasks rebuild the file, but
    // every task it loaded again would be embedded again.
    {
      using database = open(this.#path);
      warehouse.apply(database, { rows: 'keep' });
    }
    await this.#pipeline.run();
    using database = this.#open();
    return { withoutVectors: this.#withoutVectors(database) };
  }

  /** The ids of the tasks that hold every word, best match first. */
  async keywords(words: string): Promise<string[]> {
    using database = this.#open();
    const store = new SqlitePassageStore({
      database,
      passages: this.#contract.passages,
      // Every other column, as the filter names them; no code reads them.
      metadata: (columns) => columns,
    });
    const found = await new SqliteBM25Retriever({
      matching: new AndMatch(
        new SqliteKeywordIndex({ store, table: this.#contract.index }),
      ),
    }).retrieve(words, { topK: SEARCH_LIMIT });
    return idsOf(found.passages);
  }

  /**
   * The ids of the tasks most like the text, by meaning and by words, best
   * first. When the model cannot embed the text, or a task has no vector,
   * the tasks that hold any of its words, with the warning that says so.
   */
  async similar(text: string, limit: number): Promise<SimilarTasks> {
    using database = this.#open();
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
      search: new MemoryExactSearch(
        new SqlitePassageVectors({ store, table: this.#contract.vectors }),
      ),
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
    const options = { topK: limit };
    const missing = this.#withoutVectors(database);
    if (missing > 0) {
      const found = await anyWord.retrieve(text, options);
      return {
        found: 'by words',
        ids: idsOf(found.passages),
        warning: new KeywordsOnlyWarning(
          `${missing} tasks have no vector yet, so these tasks hold a word of the text and none was found by meaning. A sync with an OpenRouter key embeds them.`,
        ),
      };
    }
    let failed: Error;
    try {
      const { passages, failures } = await new FusionRetriever({
        retrievers: {
          meaning: { retriever: meaning },
          words: { retriever: anyWord },
        },
      }).retrieve(text, options);
      const unavailable = failures.get('meaning');
      if (unavailable === undefined) {
        return { found: 'by meaning and words', ids: idsOf(passages) };
      }
      failed = unavailable;
    } catch (error) {
      // The fusion still rejects with the AI SDK's own error for an answer
      // that the SDK cannot read, such as a 200 whose body is not JSON
      // (zukhruf #11527).
      if (!APICallError.isInstance(error) && !RetryError.isInstance(error)) {
        throw error;
      }
      failed = error;
    }
    const { passages } = await anyWord.retrieve(text, options);
    return {
      found: 'by words',
      ids: idsOf(passages),
      warning: new KeywordsOnlyWarning(
        `The embedding model did not answer, so these tasks hold a word of the text and none was found by meaning: ${failed.message}`,
        { cause: failed },
      ),
    };
  }

  #open(): DatabaseSync {
    try {
      // SqliteKeywordIndex loads @zukhruf/retrieval's native scoring into this
      // connection, so it must allow extensions.
      return open(this.#path, { readOnly: true, allowExtension: true });
    } catch (error) {
      if (error instanceof MissingError) {
        throw new SearchIndexMissingError(this.#path, { cause: error });
      }
      throw error;
    }
  }

  /** The passages that no vector of the current model answers for. */
  #withoutVectors(database: DatabaseSync): number {
    const row = database
      .prepare(
        `SELECT count(*) AS missing FROM "${this.#contract.passages}" AS p
         WHERE NOT EXISTS (
           SELECT 1 FROM "${this.#contract.vectors}" AS v WHERE v.id = p.id
         )`,
      )
      .get();
    const missing = row?.missing;
    if (typeof missing !== 'number') {
      throw new TypeError('Could not count the passages without vectors.');
    }
    return missing;
  }
}

/** The task ids of the passages: one passage per task, keyed by its id. */
function idsOf(found: readonly RankedPassage<StoredPassage>[]): string[] {
  return found.map(({ passage }) => passage.source);
}
