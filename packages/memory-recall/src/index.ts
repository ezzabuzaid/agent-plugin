export type { EmbeddingModelSpec } from './embedder.ts';
export { MemoryIndex } from './memory-index.ts';
export {
  type Recall,
  type RecallFilter,
  RecallSearch,
  matches,
} from './recall-search.ts';
export {
  type Bm25Settings,
  type Chunking,
  type CrossEncoderSpec,
  type DenseSettings,
  type IndexedText,
  RECALL_DEFAULTS,
  type RecallSettings,
  type RerankerSettings,
} from './settings.ts';
