/**
 * embedder.ts — the embedding models recall can run, as specs.
 *
 * Each runs as a local ONNX model through transformers.js (TransformersEmbeddingModel), the
 * library the reranker already uses, so a recall process loads one onnxruntime-node. Two copies
 * in one process (fastembed pinned its own) abort at exit on macOS: their native finalizers are
 * weak symbols, and the first copy loaded frees the other copy's sessions (#5794).
 */
import type { DataType } from '@huggingface/transformers';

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
