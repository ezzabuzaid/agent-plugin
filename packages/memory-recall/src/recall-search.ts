/**
 * recall-search.ts — recall's search, composed from one RecallSettings with @zukhruf/retrieval.
 *
 * The dense side reads the MemoryIndex (a memory scores as its best passage, MaxP), the lexical
 * side is recall's own BM25, a hybrid fuses both by reciprocal rank, and the cross-encoder reranks
 * the top `depth` of them. Each path is chosen by the settings' type, never by a flag. The index
 * holds every memory; a RecallFilter narrows only what a search reads.
 */
import type { DatabaseSync } from 'node:sqlite';

import {
  FieldCollapse,
  type Filter,
  FusionRetriever,
  type QueryType,
  RankFusion,
  RerankRetriever,
  type Retriever,
  type ScoredPassage,
  reciprocalRank,
} from '@zukhruf/retrieval';
import {
  MemoryExactSearch,
  SqliteEmbeddingRetriever,
  SqlitePassageStore,
  SqlitePassageVectors,
} from '@zukhruf/retrieval/sqlite';
import z from 'zod';

import {
  Bm25Retriever,
  type MemoryHead,
  type MemoryPassage,
} from './bm25-retriever.ts';
import { CrossEncoderRerankingModel } from './cross-encoder-reranking-model.ts';
import type { MemoryIndex } from './memory-index.ts';
import type { SearchableMemory } from './searchable-memory.ts';
import type {
  Bm25Settings,
  IndexedText,
  RerankerSettings,
  SearchSettings,
} from './settings.ts';
import { queryEmbeddingModel } from './transformers-embedding-model.ts';

/** Which memories a search reads; an absent field reads every value. */
export type RecallFilter = {
  readonly type?: string;
  /** The ids of the projects whose memories it reads. */
  readonly projects?: readonly string[];
};

/** `item` is the memory object the search was given. */
export type Scored<M extends SearchableMemory> = {
  readonly item: M;
  readonly score: number;
};

export type Recall<M extends SearchableMemory> = {
  readonly ranked: readonly Scored<M>[];
};

/** Whether the filter reads the memory. */
export function matches(
  memory: SearchableMemory,
  filter: RecallFilter,
): boolean {
  return (
    (filter.type === undefined || memory.type === filter.type) &&
    (filter.projects === undefined || filter.projects.includes(memory.project))
  );
}

type Options<S extends SearchSettings, M extends SearchableMemory> = {
  readonly settings: {
    readonly text: IndexedText;
    readonly search: S;
    readonly reranker: RerankerSettings;
  };
  /** Every memory of the index. */
  readonly memories: readonly M[];
  readonly filter?: RecallFilter;
  /** The folder of the transformers.js models. */
  readonly models: string;
};

/** A search with a dense side reads its index; a BM25-only search has none. */
export type RecallSearchOptions<
  S extends SearchSettings,
  M extends SearchableMemory,
> = Options<S, M> &
  ([S] extends [{ readonly kind: 'bm25' }]
    ? { readonly index?: never }
    : { readonly index: MemoryIndex });

type Plan =
  | { readonly kind: 'dense'; readonly index: MemoryIndex }
  | { readonly kind: 'bm25'; readonly bm25: Bm25Retriever }
  | {
      readonly kind: 'hybrid';
      readonly index: MemoryIndex;
      readonly bm25: Bm25Retriever;
      readonly rrfK: number;
    };

type ScoredRetriever = Retriever<
  QueryType,
  MemoryPassage,
  ScoredPassage<MemoryPassage>
>;

const metadata = z.object({ project: z.string(), type: z.string() });

// The second stage: off, or a cross-encoder with the depth it reads, so 'on' always has its model.
type Reranking =
  | { readonly kind: 'off' }
  | {
      readonly kind: 'on';
      readonly depth: number;
      readonly model: CrossEncoderRerankingModel;
    };

export class RecallSearch<M extends SearchableMemory> {
  readonly #plan: Plan;
  readonly #reranking: Reranking;
  readonly #byPath: ReadonlyMap<string, M>;
  readonly #filter: Filter<MemoryPassage> | undefined;

  static over<S extends SearchSettings, M extends SearchableMemory>(
    options: RecallSearchOptions<S, M>,
  ): RecallSearch<M> {
    return new RecallSearch(options);
  }

  private constructor(
    options: Options<SearchSettings, M> & { readonly index?: MemoryIndex },
  ) {
    const { settings, filter = {}, models } = options;
    const memories = options.memories.filter((memory) =>
      matches(memory, filter),
    );
    this.#byPath = new Map(memories.map((memory) => [memory.path, memory]));
    this.#filter = denseFilter(filter);
    const { reranker } = settings;
    this.#reranking =
      reranker.kind === 'on'
        ? {
            kind: 'on',
            depth: reranker.depth,
            model: new CrossEncoderRerankingModel({
              cacheDir: models,
              spec: reranker.model,
              textChars: reranker.textChars,
            }),
          }
        : { kind: 'off' };
    const { search } = settings;
    const bm25 = (bm25Settings: Bm25Settings) =>
      new Bm25Retriever({ memories, text: settings.text, bm25: bm25Settings });
    const index = () => {
      // The options' type gives every search with a dense side its index.
      if (options.index === undefined)
        throw new TypeError(`a ${search.kind} search needs its MemoryIndex`);
      return options.index;
    };
    switch (search.kind) {
      case 'dense':
        this.#plan = { kind: 'dense', index: index() };
        break;
      case 'bm25':
        this.#plan = { kind: 'bm25', bm25: bm25(search.bm25) };
        break;
      case 'hybrid':
        this.#plan = {
          kind: 'hybrid',
          index: index(),
          bm25: bm25(search.bm25),
          rrfK: search.rrfK,
        };
        break;
    }
  }

  /** The best `k` memories for the query, with their scores, best first. */
  async search(query: string, k: number): Promise<Recall<M>> {
    const plan = this.#plan;
    if (plan.kind === 'bm25') return this.#ranked(plan.bm25, query, k);
    return await plan.index.read(async (database) => {
      const dense = this.#dense(plan.index, database);
      if (plan.kind === 'dense') return await this.#ranked(dense, query, k);
      // Fuses the whole of both lists, so a memory's fused score counts both of its ranks.
      const fusion = new FusionRetriever({
        retrievers: {
          dense: { retriever: dense },
          bm25: { retriever: plan.bm25 },
        },
        fusion: new RankFusion({
          normalizer: reciprocalRank({ k: plan.rrfK }),
        }),
        rankWindowSize: Math.max(this.#byPath.size, this.#topK(k)),
      });
      return await this.#ranked(fusion, query, k);
    });
  }

  /** How many passages the first stage gives: the reranker's depth, or `k`. */
  #topK(k: number): number {
    return this.#reranking.kind === 'on' ? this.#reranking.depth : k;
  }

  #dense(
    index: MemoryIndex,
    database: DatabaseSync,
  ): Retriever<QueryType, MemoryPassage, MemoryHead> {
    const store = new SqlitePassageStore({
      database,
      passages: index.contract.passages,
      metadata: (columns) => metadata.parse(columns),
    });
    const retriever = new SqliteEmbeddingRetriever({
      model: queryEmbeddingModel(index.model),
      search: new MemoryExactSearch(
        new SqlitePassageVectors({ store, table: index.contract.vectors }),
      ),
      grouping: new FieldCollapse({ field: 'source' }),
    });
    const filter = this.#filter;
    return {
      unavailable: retriever.unavailable,
      retrieve: (query, options) =>
        retriever.retrieve(query, {
          ...options,
          ...(filter === undefined ? {} : { filter }),
        }),
    };
  }

  async #ranked(
    first: ScoredRetriever,
    query: string,
    k: number,
  ): Promise<Recall<M>> {
    const reranking = this.#reranking;
    const { passages } =
      reranking.kind === 'on'
        ? await new RerankRetriever({
            retriever: first,
            model: reranking.model,
            rankWindowSize: reranking.depth,
            topN: k,
          }).retrieve(query, { topK: Math.min(k, reranking.depth) })
        : await first.retrieve(query, { topK: k });
    return {
      ranked: passages.map(({ passage, score }) => {
        const item = this.#byPath.get(passage.source);
        if (item === undefined)
          throw new RangeError(
            `the search gave ${passage.source}, which is not one of the ${this.#byPath.size} memories it reads`,
          );
        return { item, score };
      }),
    };
  }
}

/** The filter of the dense side: the same memories as the RecallFilter, as SQL on the index. */
function denseFilter(filter: RecallFilter): Filter<MemoryPassage> | undefined {
  const conditions: Filter<MemoryPassage>[] = [];
  if (filter.type !== undefined)
    conditions.push({
      field: 'metadata.type',
      operator: '==',
      value: filter.type,
    });
  if (filter.projects !== undefined)
    conditions.push({
      field: 'metadata.project',
      operator: 'in',
      value: filter.projects,
    });
  return conditions.length === 0 ? undefined : { operator: 'AND', conditions };
}
