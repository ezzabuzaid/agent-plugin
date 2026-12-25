/**
 * settings.ts — every setting of recall, as one typed value.
 *
 * A setting that means nothing under another one lives only under it: the dense side exists
 * only for a dense or hybrid search, the chunk overlap only when chunking is on, the depth and
 * the text cut only when the reranker is on. RECALL_DEFAULTS is recall as it ships.
 */
import type { DataType } from '@huggingface/transformers';

import { BGE_SMALL_EN_V15, type EmbeddingModelSpec } from './embedder.ts';
import type { SearchableMemory } from './searchable-memory.ts';

/** Which text of a memory is indexed and read by the reranker. */
export type IndexedText = 'full' | 'name-description' | 'description';

export type Bm25Settings = { readonly k1: number; readonly b: number };

/** Long memories cut into chunks; a memory scores as its best chunk (MaxP, Dai & Callan 2019). */
export type Chunking =
  | { readonly kind: 'off' }
  | { readonly kind: 'on'; readonly tokens: number; readonly overlap: number };

export type DenseSettings = {
  readonly embedder: EmbeddingModelSpec;
  readonly chunking: Chunking;
};

export type SearchSettings =
  | { readonly kind: 'dense'; readonly dense: DenseSettings }
  | { readonly kind: 'bm25'; readonly bm25: Bm25Settings }
  | {
      readonly kind: 'hybrid';
      readonly dense: DenseSettings;
      readonly bm25: Bm25Settings;
      readonly rrfK: number;
    };

/** A cross-encoder and the input its card documents. */
export type CrossEncoderSpec = {
  readonly model: string;
  readonly dtype: DataType;
  readonly maxTokens: number;
};

export type RerankerSettings =
  | { readonly kind: 'off' }
  | {
      readonly kind: 'on';
      readonly model: CrossEncoderSpec;
      /** How many fused candidates the reranker reads. */
      readonly depth: number;
      /** How many characters of each candidate's text it reads. */
      readonly textChars: number;
    };

export type RecallSettings = {
  readonly text: IndexedText;
  readonly search: SearchSettings;
  readonly reranker: RerankerSettings;
};

/** ms-marco-MiniLM-L-6-v2: the fp32 build (onnx/model.onnx), 512 tokens. */
export const MINILM_L6: CrossEncoderSpec = {
  model: 'Xenova/ms-marco-MiniLM-L-6-v2',
  dtype: 'fp32',
  maxTokens: 512,
};

export const RECALL_DEFAULTS = {
  text: 'full',
  search: {
    kind: 'hybrid',
    dense: { embedder: BGE_SMALL_EN_V15, chunking: { kind: 'off' } },
    bm25: { k1: 1.5, b: 0.75 },
    rrfK: 60,
  },
  reranker: { kind: 'on', model: MINILM_L6, depth: 40, textChars: 1500 },
} satisfies RecallSettings;

/** The text of `memory` that `text` names. */
export function indexedText(
  memory: Pick<SearchableMemory, 'text' | 'name' | 'description'>,
  text: IndexedText,
): string {
  switch (text) {
    case 'full':
      return memory.text();
    case 'name-description':
      return [memory.name, memory.description].filter(Boolean).join('\n');
    case 'description':
      return memory.description;
  }
}
