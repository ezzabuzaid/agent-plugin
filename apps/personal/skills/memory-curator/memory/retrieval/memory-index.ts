/**
 * memory-index.ts — the dense index of every memory, kept by elt.
 *
 * An elt pipeline copies a snapshot of the memories into one SQLite file, and a vectorizer keeps
 * each memory's passages, their vectors and their keywords there (the recipe of
 * apps/personal/cli/google-tasks/src/search/task-search.ts). A refresh embeds only the passages whose text or
 * model changed, and the processes that refresh one index at once share one refresh.
 */
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { Connection, Copy, IterableSource, Pipeline } from '@eltjs/elt';
import {
  SQLiteDestination,
  SQLiteSyncHistory,
  type SQLiteTable,
  rawTable,
  warehouse,
} from '@eltjs/elt-sqlite';
import { type SqliteContract, Vectorizer } from '@eltjs/vectorizer/sqlite';
import { SemaphoreSlim } from '@zukhruf/async';
import { SingleFlight } from '@zukhruf/single-flight';
import { SocketStore } from '@zukhruf/single-flight/socket';
import { quoteIdentifier } from '@zukhruf/sql/sqlite';
import { open } from '@zukhruf/sqlite-open';
import { wrapEmbeddingModel } from 'ai';
import z from 'zod';

import type { Memory } from '../domain.ts';
import type { DenseSettings, IndexedText } from './settings.ts';
import {
  TransformersEmbeddingModel,
  passageEmbeddingModel,
} from './transformers-embedding-model.ts';

export interface MemoryIndexOptions {
  /** The SQLite file of the index. */
  readonly path: string;
  /** Every memory: a refresh removes from the index each memory left out. */
  readonly memories: readonly Memory[];
  readonly text: IndexedText;
  readonly dense: DenseSettings;
  /** The folder of the transformers.js models. */
  readonly models: string;
}

export type Refresh = { readonly embedded: number };

/** The columns of a memory that each of its passages carries, which a filter names. */
export type MemoryMetadata = {
  readonly project: string;
  readonly type: string;
};

const VECTORIZER = 'memories';

// elt reserves id, source, seq, start, end and text, so the text of a memory is its content.
const loadingColumns = {
  full: ['content'],
  'name-description': ['name', 'description'],
  description: ['description'],
} as const satisfies Record<IndexedText, readonly [string, ...string[]]>;

const refreshCodec = z.object({ embedded: z.number() });

const status = z.object({
  failed_sources: z.number(),
  failed_vectors: z.number(),
});

export class MemoryIndex {
  readonly path: string;
  readonly contract: SqliteContract;
  /** The model of every stored vector; a query is embedded by it too. */
  readonly model: TransformersEmbeddingModel;
  readonly #pipeline: Pipeline<SQLiteTable>;
  readonly #embedded: { count: number };

  private constructor(
    options: MemoryIndexOptions & {
      readonly model: TransformersEmbeddingModel;
      readonly vectorizer: (
        into: SQLiteDestination,
        from: SQLiteTable,
      ) => Vectorizer;
      readonly embedded: { count: number };
    },
  ) {
    const { path, memories } = options;
    const destination = new SQLiteDestination({ path });
    const indexed = destination.table('memories');
    const source = new IterableSource({
      identity: 'memory-curator',
      streams: {
        memories: {
          description:
            'Every memory of every project. Each pass reads them all and replaces the copy, so a deleted memory is gone.',
          jsonSchema: {
            type: 'object',
            description: 'A memory file.',
            properties: {
              path: { type: 'string', description: 'The path of the file.' },
              project: {
                type: 'string',
                description: 'The id of its project.',
              },
              type: { type: 'string', description: 'The type it declares.' },
              name: { type: 'string', description: 'Its name.' },
              description: {
                type: 'string',
                description: 'Its description.',
              },
              content: {
                type: 'string',
                description:
                  'Its type, name, description and body as one text.',
              },
            },
            required: [
              'path',
              'project',
              'type',
              'name',
              'description',
              'content',
            ],
          },
          primaryKey: ['path'],
          snapshot: () =>
            memories.map((memory) => ({
              path: memory.path,
              project: memory.project,
              type: memory.type,
              name: memory.name,
              description: memory.description,
              content: memory.text(),
            })),
        },
      },
    });
    const vectorizer = options.vectorizer(destination, indexed);
    this.#pipeline = new Pipeline({
      clock: globalThis,
      history: new SQLiteSyncHistory(),
      connections: [
        new Connection({
          name: 'memories',
          source,
          destination,
          steps: [
            new Copy(source.streams.memories, indexed, {
              syncMode: 'full_refresh',
              destinationSyncMode: 'overwrite_dedup',
            }),
          ],
        }),
      ],
      derived: [vectorizer],
      admission: new SemaphoreSlim(1),
    });
    this.path = destination.path;
    this.contract = vectorizer.contract;
    this.model = options.model;
    this.#embedded = options.embedded;
  }

  static async create(options: MemoryIndexOptions): Promise<MemoryIndex> {
    const { text, dense, models } = options;
    const model = new TransformersEmbeddingModel({
      cacheDir: models,
      spec: dense.embedder,
    });
    const dimensions = await model.dimensions();
    const chunking =
      dense.chunking.kind === 'off'
        ? ('none' as const)
        : {
            tokenizer: await model.tokenizer(),
            maxTokens: dense.chunking.tokens,
            overlapTokens: dense.chunking.overlap,
          };
    // Counts what each refresh sends to the model; the wrapper keeps the model's identity.
    const embedded = { count: 0 };
    const counted = wrapEmbeddingModel({
      model: passageEmbeddingModel(model),
      middleware: {
        specificationVersion: 'v4',
        wrapEmbed: async ({ doEmbed, params }) => {
          embedded.count += params.values.length;
          return doEmbed();
        },
      },
    });
    await mkdir(dirname(options.path), { recursive: true });
    return new MemoryIndex({
      ...options,
      model,
      embedded,
      vectorizer: (into, from) =>
        new Vectorizer({
          into,
          from,
          name: VECTORIZER,
          description: 'Memories as passages, their vectors and keywords.',
          key: 'path',
          loading: { columns: loadingColumns[text] },
          metadata: ['project', 'type'],
          chunking,
          embedding: { model: counted, dimensions, clock: globalThis },
        }),
    });
  }

  /**
   * Brings the index in step with the memories and gives how many passages it embedded. A
   * process that asks while another refreshes the same index gets that refresh's outcome.
   */
  async refresh(): Promise<Refresh> {
    await using store = new SocketStore<Refresh>(
      join(dirname(this.path), 'flights'),
      {
        codec: {
          encode: (refresh) => JSON.stringify(refresh),
          decode: (text) => refreshCodec.parse(JSON.parse(text)),
        },
        clock: globalThis,
      },
    );
    const { value } = await new SingleFlight<Refresh>(store).run(
      this.path,
      () => this.#refresh(),
    );
    return value;
  }

  /** A read-only connection to the index. */
  open(): DatabaseSync {
    return open(this.path, { readOnly: true });
  }

  async #refresh(): Promise<Refresh> {
    // elt's load checks only the fixed objects of its file, so they are applied first, which
    // also makes the file. The rows stay: every memory loaded again would be embedded again.
    {
      using database = open(this.path, { timeout: 30_000 });
      warehouse.apply(database, { rows: 'keep' });
    }
    this.#embedded.count = 0;
    await this.#pipeline.run();
    using database = this.open();
    this.#throwOnFailedRows(database);
    return { embedded: this.#embedded.count };
  }

  // elt keeps a row that failed, with its error, and does not throw: a search would miss it.
  #throwOnFailedRows(database: DatabaseSync): void {
    const { failed_sources, failed_vectors } = status.parse(
      database
        .prepare(
          `SELECT "failed_sources", "failed_vectors" FROM ${quoteIdentifier(`${VECTORIZER}_status`)}`,
        )
        .get(),
    );
    if (failed_sources === 0 && failed_vectors === 0) return;
    const errors = [`${VECTORIZER}_chunks`, `${VECTORIZER}_embeddings`].flatMap(
      (dataset) =>
        database
          .prepare(
            `SELECT DISTINCT "error" FROM ${quoteIdentifier(rawTable(dataset))} WHERE "status" = 'failed' AND "error" IS NOT NULL LIMIT 3`,
          )
          .all()
          .map((row) => String(row.error)),
    );
    throw new Error(
      `The index ${this.path} failed ${failed_sources} memories and ${failed_vectors} vectors: ${errors.join('; ')}`,
    );
  }
}
