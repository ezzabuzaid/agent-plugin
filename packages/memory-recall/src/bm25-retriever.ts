/**
 * bm25-retriever.ts — recall's BM25 behind the Retriever port of @zukhruf/retrieval.
 *
 * Host retriever for a parked package gap (#7499): recall keeps its own BM25 (lexical-index.ts),
 * whose IDF counts only the memories it searches, until the package's keyword search ranks as it
 * does. Each memory is one head collapsed on its path, as the embedding retriever's FieldCollapse
 * on `source` gives, so a fusion merges the two lists by memory.
 */
import type {
  FieldCollapse,
  ItemOf,
  QueryType,
  RetrievalResult,
  RetrieveOptions,
  Retriever,
  StoredPassage,
} from '@zukhruf/retrieval';

import { Bm25Index } from './lexical-index.ts';
import type { MemoryMetadata } from './memory-index.ts';
import type { SearchableMemory } from './searchable-memory.ts';
import {
  type Bm25Settings,
  type IndexedText,
  indexedText,
} from './settings.ts';

export type MemoryPassage = StoredPassage<MemoryMetadata>;

/** A memory as a head of its passages, grouped on their source, the memory's path. */
export type MemoryHead = ItemOf<MemoryPassage, FieldCollapse<'source'>>;

export interface Bm25RetrieverOptions {
  /** The memories it searches; its IDF counts only these. */
  readonly memories: readonly SearchableMemory[];
  readonly text: IndexedText;
  readonly bm25: Bm25Settings;
}

/** The most passages a call gives when it names no topK, as every retriever of the package. */
const defaultTopK = 10;

export class Bm25Retriever implements Retriever<
  QueryType,
  MemoryPassage,
  MemoryHead
> {
  /** It reads only memory, so no error of it means that it did not answer. */
  readonly unavailable = [];
  readonly #heads: readonly MemoryHead[];
  readonly #index: Bm25Index;

  constructor(options: Bm25RetrieverOptions) {
    const texts = options.memories.map((memory) =>
      indexedText(memory, options.text),
    );
    this.#index = new Bm25Index(texts, options.bm25);
    this.#heads = options.memories.map((memory, index) => {
      const text = texts[index] ?? '';
      return {
        passage: {
          id: `${memory.path}:0`,
          text,
          metadata: { project: memory.project, type: memory.type },
          source: memory.path,
          seq: 0,
          start: 0,
          end: text.length,
        },
        score: 0,
        collapse: {
          field: 'source',
          nullPolicy: 'collapse',
          values: [memory.path],
        },
      };
    });
  }

  /** Every memory by descending BM25 score, those that hold no query word included. */
  retrieve = async (
    query: QueryType,
    options?: RetrieveOptions<MemoryPassage>,
  ): Promise<RetrievalResult<MemoryPassage, MemoryHead>> => {
    options?.signal?.throwIfAborted();
    if (options?.filter !== undefined)
      throw new RangeError(
        'the BM25 retriever searches the memories it was given; filter them before you build it',
      );
    const words =
      typeof query === 'string'
        ? query
        : (query.keywords?.join(' ') ?? query.query);
    const passages = this.#index
      .rank(words)
      .slice(0, options?.topK ?? defaultTopK)
      .map(({ index, score }) => {
        const head = this.#heads[index];
        if (head === undefined)
          throw new RangeError(
            `BM25 ranked index ${index} of ${this.#heads.length} memories`,
          );
        return { ...head, score };
      });
    return { passages, failures: new Map() };
  };
}
