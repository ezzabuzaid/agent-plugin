/**
 * vector-cache.ts — every vector that the model gave, in one SQLite file that every version shares.
 *
 * A vector depends only on the model and the text, so it never goes bad, and it is the one part of
 * an index that costs money to make again. Nothing removes an entry, so each vector is checked
 * before it goes in.
 *
 * Copied from packages/memory-recall/src/vector-cache.ts: see docs/copied-from-memory-recall.md.
 */
import { SqliteDatabase } from '@zukhruf/database/sqlite';
import {
  ModelCacheStore,
  embeddingCacheMiddleware,
  embeddingNormalizationMiddleware,
  embeddingValidationMiddleware,
} from '@zukhruf/model-middleware';
import { open } from '@zukhruf/sqlite-open';
import type { EmbeddingModelMiddleware } from 'ai';

/** How long a write waits for the write of another process. */
const BUSY_TIMEOUT_MS = 10_000;

export class VectorCacheError extends Error {
  override readonly name = 'VectorCacheError';

  constructor(path: string, cause: unknown) {
    super(
      `The vector cache ${path} cannot be used: ${Error.isError(cause) ? cause.message : String(cause)}. When the file is damaged, delete it: the index keeps the vectors that it holds, and only the others are paid for again.`,
      { cause },
    );
  }
}

/** Gives each of its errors the name of the file, and keeps them. */
class NamedCacheStore extends ModelCacheStore {
  readonly #path: string;
  readonly #failures: VectorCacheError[] = [];

  constructor(
    path: string,
    ...args: ConstructorParameters<typeof ModelCacheStore>
  ) {
    super(...args);
    this.#path = path;
  }

  override async get(...args: Parameters<ModelCacheStore['get']>) {
    return await this.#named(super.get(...args), args[1]?.signal);
  }

  override async set(...args: Parameters<ModelCacheStore['set']>) {
    await this.#named(super.set(...args), args[1]?.signal);
  }

  throwIfFailed(): void {
    const [first] = this.#failures;
    if (first !== undefined) throw first;
  }

  async #named<T>(
    operation: Promise<T>,
    signal: AbortSignal | undefined,
  ): Promise<T> {
    try {
      return await operation;
    } catch (error) {
      if (signal?.aborted) throw error;
      const failure = new VectorCacheError(this.#path, error);
      this.#failures.push(failure);
      throw failure;
    }
  }
}

export function vectorChecks(dimensions: number): EmbeddingModelMiddleware[] {
  return [
    {
      specificationVersion: 'v4',
      // The validation reads the width from the call. The dimensions are in the key of the
      // cache, so they go in below it.
      transformParams: async ({ params }) => ({ ...params, dimensions }),
    },
    // Refuses a vector of zeros.
    embeddingNormalizationMiddleware(),
    embeddingValidationMiddleware(),
  ];
}

export type VectorCache = Disposable & {
  readonly middleware: EmbeddingModelMiddleware[];
  /** To call after a refresh, which gives an error of the cache only as the error of a row. */
  readonly throwIfFailed: () => void;
};

export async function openVectorCache(
  path: string,
  dimensions: number,
): Promise<VectorCache> {
  using scope = new DisposableStack();
  const store = new NamedCacheStore(path, databaseAt(path, scope), {
    // The model id does not name the dimensions, so the table does.
    table: `model_cache_${dimensions}`,
  });
  // A file that is no database fails here, before any work.
  await store.get([]);
  const opened = scope.move();
  return {
    middleware: [
      embeddingCacheMiddleware({ store }),
      ...vectorChecks(dimensions),
    ],
    throwIfFailed: () => {
      store.throwIfFailed();
    },
    [Symbol.dispose]: () => {
      opened.dispose();
    },
  };
}

function databaseAt(path: string, scope: DisposableStack): SqliteDatabase {
  try {
    return new SqliteDatabase(
      scope.use(open(path, { timeout: BUSY_TIMEOUT_MS })),
    );
  } catch (error) {
    throw new VectorCacheError(path, error);
  }
}
