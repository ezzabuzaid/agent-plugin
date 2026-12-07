/**
 * embedder.ts — Embedder strategy + TransformersEmbedder adapter.
 *
 * Runs a local ONNX embedding model through transformers.js, the library the reranker
 * already uses, so a recall process loads one onnxruntime-node. Two copies in one process
 * (fastembed pinned its own) abort at exit on macOS: their native finalizers are weak
 * symbols, and the first copy loaded frees the other copy's sessions (#5794).
 */
import type { DataType } from '@huggingface/transformers';

import { TransformersEmbeddingModel } from './transformers-embedding-model.ts';

export interface Embedder {
  /** Names the model and its input format; a vector is only reused under the same id. */
  readonly id: string;
  embedPassages(texts: string[]): Promise<number[][]>;
  embedQuery(query: string): Promise<number[]>;
  /** Counts tokens as the model counts them, to cut chunks that fit it. */
  tokenizer(): Promise<TokenCounter>;
}

/** What counts tokens as an embedding model counts them (@eltjs/chunking's `Tokenizer`). */
export type TokenCounter = {
  readonly name: string;
  count(text: string): number;
};

/** A model and the input format its card documents. */
export interface EmbeddingModelSpec {
  model: string;
  dtype: DataType;
  pooling: 'mean' | 'cls' | 'last_token';
  queryPrefix: string;
  passagePrefix: string;
  /**
   * The most tokens of one input the model reads; longer text is cut. Attention memory grows with
   * the square of the length, so a long-context model needs a cap below its context (Qwen3 at a
   * 7,500-token memory asked ONNX Runtime for a mask over 4 GB, 2026-12-04).
   */
  maxTokens: number;
  /** Drop a multimodal encoder's vision and audio sessions; text vectors stay the same. */
  textOnly?: boolean;
}

/** bge-small-en-v1.5, with the query instruction its model card gives for short queries. */
export const BGE_SMALL_EN_V15: EmbeddingModelSpec = {
  model: 'Xenova/bge-small-en-v1.5',
  dtype: 'q8',
  pooling: 'cls',
  queryPrefix: 'Represent this sentence for searching relevant passages: ',
  passagePrefix: '',
  maxTokens: 512,
};

export interface TransformersEmbedderOptions {
  cacheDir: string;
  spec?: EmbeddingModelSpec;
}

/** The Embedder over a TransformersEmbeddingModel: it puts each prefix before the text. */
export class TransformersEmbedder implements Embedder {
  readonly id: string;
  readonly #model: TransformersEmbeddingModel;

  constructor(opts: TransformersEmbedderOptions) {
    const spec = opts.spec ?? BGE_SMALL_EN_V15;
    this.#model = new TransformersEmbeddingModel({
      cacheDir: opts.cacheDir,
      spec,
    });
    const { model, dtype, pooling, queryPrefix, passagePrefix, maxTokens } =
      spec;
    this.id = JSON.stringify({
      model,
      dtype,
      pooling,
      queryPrefix,
      passagePrefix,
      maxTokens,
    });
  }

  async #embed(values: string[]): Promise<number[][]> {
    const { embeddings } = await this.#model.doEmbed({ values });
    return embeddings;
  }

  async embedPassages(texts: string[]): Promise<number[][]> {
    return this.#embed(
      texts.map((text) => this.#model.spec.passagePrefix + text),
    );
  }

  tokenizer(): Promise<TokenCounter> {
    return this.#model.tokenizer();
  }

  async embedQuery(query: string): Promise<number[]> {
    const [vector] = await this.#embed([this.#model.spec.queryPrefix + query]);
    if (vector === undefined)
      throw new RangeError('the model gave no vector for the query');
    return vector;
  }
}
