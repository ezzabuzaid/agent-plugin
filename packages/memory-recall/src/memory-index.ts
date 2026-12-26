/**
 * memory-index.ts — the dense index of every memory, kept by elt.
 *
 * An elt pipeline copies a snapshot of the memories into one SQLite file, and a vectorizer keeps
 * each memory's passages, their vectors and their keywords there (the recipe of
 * packages/google-tasks-cache/src/search/task-search.ts). A refresh embeds only the passages whose text or
 * model changed, and the processes that refresh one index at once share one refresh.
 */
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import {
  Connection,
  Copy,
  type DerivedDatasetStatus,
  IterableSource,
  Pipeline,
} from '@eltjs/elt';
import {
  SQLiteDestination,
  SQLiteSyncHistory,
  type SQLiteTable,
  rawTable,
  readDerivedStatus,
  warehouse,
} from '@eltjs/elt-sqlite';
import { type SqliteContract, Vectorizer } from '@eltjs/vectorizer/sqlite';
import { SemaphoreSlim } from '@zukhruf/async';
import { SingleFlight } from '@zukhruf/single-flight';
import { FlightFailedError, SocketStore } from '@zukhruf/single-flight/socket';
import { quoteIdentifier } from '@zukhruf/sql/sqlite';
import { open } from '@zukhruf/sqlite-open';
import { wrapEmbeddingModel } from 'ai';
import z from 'zod';

import type { SearchableMemory } from './searchable-memory.ts';
import type { DenseSettings, IndexedText } from './settings.ts';
import {
  TransformersEmbeddingModel,
  passageEmbeddingModel,
} from './transformers-embedding-model.ts';

export interface MemoryIndexOptions {
  /** The SQLite file of the index. */
  readonly path: string;
  /** Every memory: a refresh removes from the index each memory left out. */
  readonly memories: readonly SearchableMemory[];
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

export class MemoryIndex {
  readonly path: string;
  readonly contract: SqliteContract;
  /** The model of every stored vector; a query is embedded by it too. */
  readonly model: TransformersEmbeddingModel;
  readonly #pipeline: Pipeline<SQLiteTable>;
  readonly #datasets: readonly string[];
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
    this.#datasets = vectorizer.members.map(({ name }) => name);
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
    try {
      const { value } = await new SingleFlight<Refresh>(store).run(
        this.path,
        () => this.#refresh(),
      );
      return value;
    } catch (error) {
      // The error of a joiner names only the flight; its cause is the error of the refresh.
      throw error instanceof FlightFailedError ? error.cause : error;
    }
  }

  /** A read-only connection to the index. */
  open(): DatabaseSync {
    return open(this.path, { readOnly: true });
  }

  async #refresh(): Promise<Refresh> {
    // elt's load checks only the fixed objects of its file, so they are applied first, which
    // also makes the file. The rows stay: every memory loaded again would be embedded again.
    {
      using database = open(this.path);
      warehouse.apply(database, { rows: 'keep' });
    }
    this.#embedded.count = 0;
    await this.#pipeline.run();
    this.#throwOnIncomplete();
    return { embedded: this.#embedded.count };
  }

  // elt keeps a row that failed, with its error, and does not throw: a search would miss it.
  // The file can also hold datasets of an earlier version, whose status never changes again, so
  // only the datasets of the vectorizer count.
  #throwOnIncomplete(): void {
    const statuses = new Map(
      readDerivedStatus(this.path).datasets.map((status) => [
        status.dataset,
        status,
      ]),
    );
    const chunks = `${VECTORIZER}_chunks`;
    const embeddings = `${VECTORIZER}_embeddings`;
    const failedMemories = failedRows(statuses.get(chunks));
    const failedVectors = failedRows(statuses.get(embeddings));
    if (failedMemories > 0 || failedVectors > 0) {
      using database = this.open();
      const errors = [chunks, embeddings].flatMap((dataset) =>
        database
          .prepare(
            `SELECT DISTINCT "error" FROM ${quoteIdentifier(rawTable(dataset))} WHERE "status" = 'failed' AND "error" IS NOT NULL LIMIT 3`,
          )
          .all()
          .map((row) => String(row.error)),
      );
      throw new Error(
        `The index ${this.path} failed ${failedMemories} memories and ${failedVectors} vectors: ${errors.join('; ')}`,
      );
    }
    const incomplete = this.#datasets.flatMap((dataset) => {
      const status = statuses.get(dataset);
      if (status === undefined) return [`${dataset} has no status`];
      if (status.complete) return [];
      const rows =
        'pending' in status
          ? ` with ${status.failed} failed and ${status.pending} pending rows`
          : '';
      const reason = status.error === null ? '' : `: ${status.error}`;
      return [`${dataset} is ${status.state}${rows}${reason}`];
    });
    if (incomplete.length > 0)
      throw new Error(
        `The index ${this.path} is not complete: ${incomplete.join('; ')}`,
      );
  }
}

function failedRows(status: DerivedDatasetStatus | undefined): number {
  return status !== undefined && 'failed' in status ? status.failed : 0;
}
