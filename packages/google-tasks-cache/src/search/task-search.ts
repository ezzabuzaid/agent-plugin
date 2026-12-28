import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { Connection, Copy, IterableSource, Pipeline } from '@eltjs/elt';
import {
  SQLiteDestination,
  SQLiteSyncHistory,
  readDerivedStatus,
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
import { open } from '@zukhruf/sqlite-open';
import { APICallError, RetryError, wrapEmbeddingModel } from 'ai';

import type { IndexedTask, TasksDatabase } from '../tasks-database.ts';
import { IndexFiles, isFileError } from './index-files.ts';
import { IndexLock } from './index-lock.ts';
import { KeywordsOnlyWarning } from './keywords-only-warning.ts';
import { openVectorCache, vectorChecks } from './vector-cache.ts';

/** The vector length of every task and query: Qwen3-Embedding at 1024 (MRL). */
export const EMBEDDING_DIMENSIONS = 1024;

/** The most tasks that `search` lists. */
export const SEARCH_LIMIT = 50;

const SOURCE = 'google-tasks';

const copied = {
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
} as const;

const declared = {
  name: 'tasks',
  description: 'Tasks as passages, their vectors and keywords.',
  key: 'id',
  loading: { columns: ['title', 'notes', 'list_title'] },
  chunking: 'none',
} as const;

const QUERY_INSTRUCTION =
  'Instruct: Given a task search query, retrieve tasks that describe the same work\nQuery:';

/** A model that the query side can wrap with QUERY_INSTRUCTION. */
type WrappableModel = Parameters<typeof wrapEmbeddingModel>[0]['model'];

type EmbeddingModel = ReturnType<typeof wrapEmbeddingModel>;

/** What `similar` found, and how. */
export type SimilarTasks =
  | { readonly found: 'by meaning and words'; readonly ids: string[] }
  | {
      readonly found: 'by words';
      readonly ids: string[];
      readonly warning: KeywordsOnlyWarning;
    };

/** What a command does while another process works on the index. */
export type WhileBusy = 'waits' | 'reads the index as it is';

/** No `sync` has stored a task to search yet. */
export class SearchIndexMissingError extends Error {
  override readonly name = 'SearchIndexMissingError';

  constructor() {
    super('There is no task to search yet. Run "sync" first.');
  }
}

/**
 * The search index of the tasks: an elt pipeline copies every task of
 * `tasks.db` into one SQLite file (index-files.ts), and a vectorizer keeps one passage, its
 * vector and its keywords for each task. Each search first brings the index in step with
 * `tasks.db`, since the `sync` of another version of the plugin fills only its own index.
 */
export class TaskSearch {
  /** The SQLite file of the index. */
  readonly path: string;
  readonly #files: IndexFiles;
  readonly #lock: IndexLock;
  readonly #onBusy: ((does: WhileBusy) => void) | undefined;
  readonly #vectors: string;
  readonly #tasks: TasksDatabase;
  readonly #contract: Vectorizer['contract'];
  readonly #model: WrappableModel;

  constructor(options: {
    readonly directory: string;
    readonly tasks: TasksDatabase;
    readonly model: WrappableModel;
    /** Runs when another process works on the index, before a wait. */
    readonly onBusy?: (does: WhileBusy) => void;
  }) {
    const { directory, tasks, model, onBusy } = options;
    this.#files = new IndexFiles(directory, {
      source: SOURCE,
      copied,
      declared,
      model: [model.provider, model.modelId],
      dimensions: EMBEDDING_DIMENSIONS,
    });
    this.#lock = new IndexLock(this.#files.lock);
    this.#onBusy = onBusy;
    this.path = this.#files.path;
    this.#vectors = join(directory, 'vectors.sqlite');
    this.#tasks = tasks;
    this.#model = model;
    this.#contract = this.#indexed(model).vectorizer.contract;
  }

  /**
   * Brings the index in step with `tasks.db`. The keyword index refreshes
   * before the vectors, so a task whose vector the model failed is found by
   * its words at once and gets its vector at a later refresh. Gives the
   * count of the tasks with no vector.
   */
  async refresh(): Promise<{ readonly withoutVectors: number }> {
    return await this.#withVectors(async (database) => ({
      withoutVectors: this.#withoutVectors(database),
    }));
  }

  /**
   * The ids of the tasks that hold every word, best match first. elt refreshes
   * the keywords before the vectors, so the pass stops at the first text that
   * it would embed, and no text leaves the machine. While another process works
   * on the index, it reads what the last refresh left; only when there is none,
   * it waits.
   */
  async keywords(words: string): Promise<string[]> {
    if (!this.#tasks.isSynced()) throw new SearchIndexMissingError();
    const read = (database: DatabaseSync) =>
      this.#holdingEvery(words, database);
    const work = () => this.#inStep(() => this.#refreshKeywords(), read);
    const tried = await this.#lock.tryRun(work);
    if (tried.acquired) return tried.value;
    const found = await this.#asItIs(read);
    if (found === undefined) return await this.#alone(work);
    this.#onBusy?.('reads the index as it is');
    return found;
  }

  /** Reads the index without its lock; undefined when no refresh has filled its keywords. */
  async #asItIs<T>(
    read: (database: DatabaseSync) => Promise<T>,
  ): Promise<T | undefined> {
    try {
      const filled = readDerivedStatus(this.path).datasets.some(
        ({ dataset, asOf }) =>
          dataset === this.#contract.passages && asOf !== null,
      );
      if (!filled) return undefined;
      using database = this.#files.open();
      return await read(database);
    } catch (error) {
      if (!isFileError(error)) throw error;
      return undefined;
    }
  }

  async #holdingEvery(
    words: string,
    database: DatabaseSync,
  ): Promise<string[]> {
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
    if (!this.#tasks.isSynced()) throw new SearchIndexMissingError();
    const query = this.#queryModel();
    return await this.#withVectors((database) =>
      this.#mostLike(text, limit, database, query),
    );
  }

  /**
   * Qwen3-Embedding embeds a query after an instruction and a document with
   * none (its model card), so only the query side wraps the model; the wrapper
   * keeps the provider and model id of the stored vectors. It serves one query:
   * the index can fail after the answer, and is then read again.
   */
  #queryModel(): WrappableModel {
    let answer: Awaited<ReturnType<EmbeddingModel['doEmbed']>> | undefined;
    return wrapEmbeddingModel({
      model: this.#model,
      middleware: [
        {
          specificationVersion: 'v4',
          transformParams: async ({ params }) => ({
            ...params,
            values: params.values.map(
              (value) => `${QUERY_INSTRUCTION}${value}`,
            ),
          }),
          wrapEmbed: async ({ doEmbed }) => (answer ??= await doEmbed()),
        },
        ...vectorChecks(EMBEDDING_DIMENSIONS),
      ],
    });
  }

  async #mostLike(
    text: string,
    limit: number,
    database: DatabaseSync,
    query: WrappableModel,
  ): Promise<SimilarTasks> {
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
      model: query,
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

  /** Reads the index in step with `tasks.db`, with the vector of each task that the model answers for. */
  async #withVectors<T>(
    read: (database: DatabaseSync) => Promise<T>,
  ): Promise<T> {
    using cache = await openVectorCache(this.#vectors, EMBEDDING_DIMENSIONS);
    const model = wrapEmbeddingModel({
      model: this.#model,
      middleware: cache.middleware,
    });
    const refresh = async () => {
      await this.#refreshIndex(() => model);
      cache.throwIfFailed();
    };
    return await this.#alone(() => this.#inStep(refresh, read));
  }

  /** Runs `work` when no other process works on the index. */
  async #alone<T>(work: () => Promise<T>): Promise<T> {
    return await this.#lock.run(work, () => this.#onBusy?.('waits'));
  }

  async #inStep<T>(
    refresh: () => Promise<void>,
    read: (database: DatabaseSync) => Promise<T>,
  ): Promise<T> {
    await refresh();
    return await this.#files.read(read, refresh);
  }

  async #refreshKeywords(): Promise<void> {
    await this.#refreshIndex((pass) =>
      wrapEmbeddingModel({
        model: this.#model,
        middleware: {
          specificationVersion: 'v4',
          wrapEmbed: async () => {
            pass.abort();
            throw pass.signal.reason;
          },
        },
      }),
    );
  }

  /** `modelOf` gives the model of one pass, which can stop that pass. */
  async #refreshIndex(
    modelOf: (pass: AbortController) => WrappableModel,
  ): Promise<void> {
    // Read before the build, which takes an error for one of the index.
    const tasks = [...this.#tasks.indexed()];
    await this.#files.build(() => this.#pass(modelOf, tasks));
  }

  async #pass(
    modelOf: (pass: AbortController) => WrappableModel,
    tasks: readonly IndexedTask[],
  ): Promise<void> {
    const pass = new AbortController();
    const { into, from, vectorizer } = this.#indexed(modelOf(pass));
    const source = new IterableSource({
      identity: SOURCE,
      streams: {
        tasks: { ...copied, snapshot: () => tasks },
      },
    });
    const pipeline = new Pipeline({
      clock: globalThis,
      history: new SQLiteSyncHistory(),
      connections: [
        new Connection({
          name: 'tasks',
          source,
          destination: into,
          steps: [
            new Copy(source.streams.tasks, from, {
              syncMode: 'full_refresh',
              destinationSyncMode: 'overwrite_dedup',
            }),
          ],
        }),
      ],
      derived: [vectorizer],
      admission: new SemaphoreSlim(1),
    });
    // elt's load only checks the fixed objects of its file, so they are
    // applied first, which also makes the file.
    {
      using database = open(this.path);
      warehouse.apply(database, { rows: 'keep' });
    }
    try {
      await pipeline.run({ signal: pass.signal });
    } catch (error) {
      if (error !== pass.signal.reason) throw error;
    }
  }

  #indexed(model: WrappableModel) {
    const into = new SQLiteDestination({ path: this.path });
    const from = into.table('tasks');
    const vectorizer = new Vectorizer({
      ...declared,
      into,
      from,
      embedding: { model, dimensions: EMBEDDING_DIMENSIONS, clock: globalThis },
    });
    return { into, from, vectorizer };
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
