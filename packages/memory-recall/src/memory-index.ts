/**
 * memory-index.ts — the dense index of every memory, kept by elt.
 *
 * An elt pipeline copies a snapshot of the memories into one SQLite file (index-files.ts), and a
 * vectorizer keeps each memory's passages, their vectors and their keywords there (the recipe of
 * packages/google-tasks-cache/src/search/task-search.ts). A refresh sends the model only the texts
 * that the vector cache lacks (vector-cache.ts), and the processes that refresh one index at once
 * share one refresh.
 */
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import type { EmbeddingModelV4 } from '@ai-sdk/provider';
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
  rawTable,
  readDerivedStatus,
  warehouse,
} from '@eltjs/elt-sqlite';
import {
  type ChunkingOptions,
  type SqliteContract,
  Vectorizer,
} from '@eltjs/vectorizer/sqlite';
import { SemaphoreSlim } from '@zukhruf/async';
import { SingleFlight } from '@zukhruf/single-flight';
import {
  FlightFailedError,
  FlightInterruptedError,
  SocketStore,
} from '@zukhruf/single-flight/socket';
import { quoteIdentifier } from '@zukhruf/sql/sqlite';
import { open } from '@zukhruf/sqlite-open';
import { wrapEmbeddingModel } from 'ai';
import z from 'zod';

import { IndexFiles } from './index-files.ts';
import type { SearchableMemory } from './searchable-memory.ts';
import type { DenseSettings, IndexedText } from './settings.ts';
import {
  TransformersEmbeddingModel,
  passageEmbeddingModel,
} from './transformers-embedding-model.ts';
import { openVectorCache } from './vector-cache.ts';

export interface MemoryIndexOptions {
  /** The folder of the index files of one corpus: each declaration of the index has its own there. */
  readonly directory: string;
  /** The SQLite file of the vectors, which every index can share. */
  readonly vectors: string;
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

const SOURCE = 'memory-curator';

const VECTORIZER = 'memories';

// elt reserves id, source, seq, start, end and text, so the text of a memory is its content.
const loadingColumns = {
  full: ['content'],
  'name-description': ['name', 'description'],
  description: ['description'],
} as const satisfies Record<IndexedText, readonly [string, ...string[]]>;

const copied = {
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
        description: 'Its type, name, description and body as one text.',
      },
    },
    required: ['path', 'project', 'type', 'name', 'description', 'content'],
  },
  primaryKey: ['path'],
} as const;

const refreshCodec = z.object({ embedded: z.number() });

export class MemoryIndex {
  readonly path: string;
  readonly contract: SqliteContract;
  /** The model of every stored vector; a query is embedded by it too. */
  readonly model: TransformersEmbeddingModel;
  readonly #options: MemoryIndexOptions;
  readonly #files: IndexFiles;
  readonly #declared: Pick<
    ConstructorParameters<typeof Vectorizer>[0],
    'name' | 'description' | 'key' | 'loading' | 'metadata'
  >;
  readonly #chunking: ChunkingOptions;
  readonly #dimensions: number;

  private constructor(
    options: MemoryIndexOptions & {
      readonly model: TransformersEmbeddingModel;
      readonly tokenized: ChunkingOptions;
      readonly dimensions: number;
    },
  ) {
    const { directory, text, dense, model, tokenized, dimensions } = options;
    this.#options = options;
    this.#chunking = tokenized;
    this.#dimensions = dimensions;
    this.#declared = {
      name: VECTORIZER,
      description: 'Memories as passages, their vectors and keywords.',
      key: 'path',
      loading: { columns: loadingColumns[text] },
      metadata: ['project', 'type'],
    };
    this.#files = new IndexFiles(directory, {
      source: SOURCE,
      copied,
      declared: this.#declared,
      chunking: dense.chunking,
      model: [model.provider, model.modelId],
      dimensions,
    });
    this.path = this.#files.path;
    this.model = model;
    this.contract = this.#indexed(
      passageEmbeddingModel(model),
    ).vectorizer.contract;
  }

  static async create(options: MemoryIndexOptions): Promise<MemoryIndex> {
    const { dense, models } = options;
    const model = new TransformersEmbeddingModel({
      cacheDir: models,
      spec: dense.embedder,
    });
    return new MemoryIndex({
      ...options,
      model,
      dimensions: await model.dimensions(),
      tokenized:
        dense.chunking.kind === 'off'
          ? 'none'
          : {
              tokenizer: await model.tokenizer(),
              maxTokens: dense.chunking.tokens,
              overlapTokens: dense.chunking.overlap,
            },
    });
  }

  /**
   * Brings the index in step with the memories and gives how many texts the model got.
   * `onEmbedding` gets that count before each call of the model. A process that asks while another
   * refreshes the same index gets that refresh's outcome.
   */
  async refresh(onEmbedding?: (texts: number) => void): Promise<Refresh> {
    await using store = new SocketStore<Refresh>(this.#files.flights, {
      codec: {
        encode: (refresh) => JSON.stringify(refresh),
        decode: (text) => refreshCodec.parse(JSON.parse(text)),
      },
      clock: globalThis,
    });
    const flights = new SingleFlight<Refresh>(store);
    for (;;) {
      try {
        const { value } = await flights.run(this.path, () =>
          this.#refresh(onEmbedding),
        );
        return value;
      } catch (error) {
        // The process that refreshed was stopped, and its vectors are in the cache.
        if (error instanceof FlightInterruptedError) continue;
        // The error of a joiner names only the flight; its cause is the error of the refresh.
        throw error instanceof FlightFailedError ? error.cause : error;
      }
    }
  }

  /** A read-only connection to the index. */
  open(): DatabaseSync {
    return this.#files.open();
  }

  /** Runs `work` on a connection to the index, once more when the file had to be built again. */
  async read<T>(work: (database: DatabaseSync) => Promise<T>): Promise<T> {
    return await this.#files.read(work, () => this.refresh());
  }

  #indexed(model: EmbeddingModelV4) {
    const into = new SQLiteDestination({ path: this.path });
    const from = into.table('memories');
    const vectorizer = new Vectorizer({
      ...this.#declared,
      into,
      from,
      chunking: this.#chunking,
      embedding: { model, dimensions: this.#dimensions, clock: globalThis },
    });
    return { into, from, vectorizer };
  }

  async #refresh(onEmbedding?: (texts: number) => void): Promise<Refresh> {
    const { directory, vectors, memories } = this.#options;
    await mkdir(directory, { recursive: true });
    await mkdir(dirname(vectors), { recursive: true });
    using cache = await openVectorCache(vectors, this.#dimensions);
    let embedded = 0;
    const { into, from, vectorizer } = this.#indexed(
      wrapEmbeddingModel({
        model: passageEmbeddingModel(this.model),
        middleware: [
          ...cache.middleware,
          {
            specificationVersion: 'v4',
            wrapEmbed: async ({ doEmbed, params }) => {
              embedded += params.values.length;
              onEmbedding?.(embedded);
              return doEmbed();
            },
          },
        ],
      }),
    );
    // Read before the build, which takes an error for one of the index.
    const rows = memories.map((memory) => ({
      path: memory.path,
      project: memory.project,
      type: memory.type,
      name: memory.name,
      description: memory.description,
      content: memory.text(),
    }));
    const source = new IterableSource({
      identity: SOURCE,
      streams: {
        memories: {
          ...copied,
          snapshot: () => rows,
        },
      },
    });
    const pipeline = new Pipeline({
      clock: globalThis,
      history: new SQLiteSyncHistory(),
      connections: [
        new Connection({
          name: 'memories',
          source,
          destination: into,
          steps: [
            new Copy(source.streams.memories, from, {
              syncMode: 'full_refresh',
              destinationSyncMode: 'overwrite_dedup',
            }),
          ],
        }),
      ],
      derived: [vectorizer],
      admission: new SemaphoreSlim(1),
    });
    const datasets = vectorizer.members.map(({ name }) => name);
    await this.#files.build(async () => {
      // elt's load checks only the fixed objects of its file, so they are applied first, which
      // also makes the file.
      {
        using database = open(this.path);
        warehouse.apply(database, { rows: 'keep' });
      }
      await pipeline.run();
      this.#throwOnUnfinished(datasets);
    });
    cache.throwIfFailed();
    this.#throwOnFailedRows();
    return { embedded };
  }

  // The file can also hold datasets of an earlier version, whose status never changes again, so
  // only the datasets of the vectorizer count.
  #throwOnUnfinished(datasets: readonly string[]): void {
    const statuses = this.#statuses();
    const unfinished = datasets.flatMap((dataset) => {
      const status = statuses.get(dataset);
      if (status === undefined) return [`${dataset} has no status`];
      const pending = 'pending' in status ? status.pending : 0;
      if (status.state === 'current' && pending === 0) return [];
      const reason = status.error === null ? '' : `: ${status.error}`;
      return [
        `${dataset} is ${status.state} with ${pending} pending rows${reason}`,
      ];
    });
    if (unfinished.length > 0)
      throw new Error(`it is not complete: ${unfinished.join('; ')}`);
  }

  // elt keeps a row that failed, with its error, and does not throw: a search would miss it.
  #throwOnFailedRows(): void {
    const statuses = this.#statuses();
    const chunks = `${VECTORIZER}_chunks`;
    const embeddings = `${VECTORIZER}_embeddings`;
    const failedMemories = failedRows(statuses.get(chunks));
    const failedVectors = failedRows(statuses.get(embeddings));
    if (failedMemories === 0 && failedVectors === 0) return;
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
      `The refresh failed ${failedMemories} memories and ${failedVectors} vectors: ${errors.join('; ')}`,
    );
  }

  #statuses(): ReadonlyMap<string, DerivedDatasetStatus> {
    return new Map(
      readDerivedStatus(this.path).datasets.map((status) => [
        status.dataset,
        status,
      ]),
    );
  }
}

function failedRows(status: DerivedDatasetStatus | undefined): number {
  return status !== undefined && 'failed' in status ? status.failed : 0;
}
