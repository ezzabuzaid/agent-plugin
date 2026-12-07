/**
 * retriever.ts — Retriever (Facade).
 *
 * Builds recall's pipeline from one RecallSettings and runs it behind one `retrieve()` call:
 * the dense side (cached vectors, a memory scores as its best chunk), BM25, or both fused by
 * RRF; then the cross-encoder over the top candidates, or the fused order as it stands. Each
 * path is chosen by the settings' type, never by a flag.
 */
import type { Memory } from '../domain.ts';
import { TransformersEmbedder } from './embedder.ts';
import { RrfFusion } from './fusion.ts';
import { Bm25Index } from './lexical-index.ts';
import { CrossEncoderReranker, type Scored } from './reranker.ts';
import {
  type Bm25Settings,
  type DenseSettings,
  type RecallSettings,
  indexedText,
} from './settings.ts';
import { VectorCache } from './vector-cache.ts';
import { dot } from './vector-math.ts';

export interface RetrievalRequest {
  query: string;
  k: number;
  rebuild: boolean;
}

export interface RetrievalResult {
  ranked: Scored<Memory>[];
  embedded: number;
  total: number;
}

export interface RetrieverOptions {
  memories: Memory[];
  settings: RecallSettings;
  /** The folder of the transformers.js models. */
  models: string;
  /** The NDJSON file of the cached vectors. */
  vectors: string;
}

type Ranked = { index: number; score: number }[];

class DenseSearch {
  readonly #embedder: TransformersEmbedder;
  readonly #cache: VectorCache;

  constructor(settings: DenseSettings, models: string, vectors: string) {
    this.#embedder = new TransformersEmbedder({
      cacheDir: models,
      spec: settings.embedder,
    });
    this.#cache = new VectorCache({
      path: vectors,
      embedder: this.#embedder,
      chunking: settings.chunking,
    });
  }

  async rank(
    documents: { path: string; text: string }[],
    query: string,
    rebuild: boolean,
  ): Promise<{ ranked: Ranked; embedded: number }> {
    const { vectors, embedded } = await this.#cache.embed(documents, rebuild);
    const qvec = await this.#embedder.embedQuery(query);
    const ranked = vectors
      .map((chunks, index) => ({
        index,
        score: Math.max(...chunks.map((vector) => dot(qvec, vector))),
      }))
      .sort((a, b) => b.score - a.score);
    return { ranked, embedded };
  }
}

export class Retriever {
  readonly #memories: Memory[];
  readonly #settings: RecallSettings;
  readonly #texts: string[];
  readonly #dense: DenseSearch | undefined;
  readonly #reranker: CrossEncoderReranker | undefined;

  constructor(opts: RetrieverOptions) {
    this.#memories = opts.memories;
    this.#settings = opts.settings;
    this.#texts = opts.memories.map((memory) =>
      indexedText(memory, opts.settings.text),
    );
    const { search, reranker } = opts.settings;
    this.#dense =
      search.kind === 'bm25'
        ? undefined
        : new DenseSearch(search.dense, opts.models, opts.vectors);
    this.#reranker =
      reranker.kind === 'on'
        ? new CrossEncoderReranker({
            cacheDir: opts.models,
            spec: reranker.model,
          })
        : undefined;
  }

  async retrieve(req: RetrievalRequest): Promise<RetrievalResult> {
    const { search, reranker } = this.#settings;
    const size = reranker.kind === 'on' ? reranker.depth : req.k;
    const documents = this.#memories.map((memory, index) => ({
      path: memory.path,
      text: this.#texts[index] ?? '',
    }));

    let embedded = 0;
    const dense = async () => {
      if (this.#dense === undefined)
        throw new Error('a dense search was asked of BM25-only settings');
      const result = await this.#dense.rank(documents, req.query, req.rebuild);
      embedded = result.embedded;
      return result.ranked;
    };
    const lexical = (bm25: Bm25Settings) =>
      new Bm25Index(this.#texts, bm25).rank(req.query);

    let fused: Ranked;
    switch (search.kind) {
      case 'dense':
        fused = (await dense()).slice(0, size);
        break;
      case 'bm25':
        fused = lexical(search.bm25).slice(0, size);
        break;
      case 'hybrid': {
        const denseOrder = (await dense()).map(({ index }) => index);
        const lexicalOrder = lexical(search.bm25).map(({ index }) => index);
        fused = new RrfFusion(search.rrfK).fuse(
          [denseOrder, lexicalOrder],
          size,
        );
        break;
      }
    }

    const candidates = fused.map(({ index, score }) => {
      const item = this.#memories[index];
      if (item === undefined)
        throw new RangeError(
          `the search ranked index ${index} of ${this.#memories.length} memories`,
        );
      return { item, index, score };
    });

    const ranked =
      reranker.kind === 'on' && this.#reranker !== undefined
        ? await this.#reranker.rerank(
            req.query,
            candidates.map(({ item, index }) => ({
              item,
              text: (this.#texts[index] ?? '').slice(0, reranker.textChars),
            })),
            req.k,
          )
        : candidates
            .slice(0, req.k)
            .map(({ item, score }) => ({ item, score }));

    return { ranked, embedded, total: this.#memories.length };
  }
}
