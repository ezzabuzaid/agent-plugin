/**
 * space.ts — the search space of recall's settings (agent-plugin #7435).
 *
 * Every level names the source that put it here (Ezz, 2026-12-07: "garbage in, garbage out").
 * Left out, with the reason: Qwen3-Reranker-0.6B (a causal LM scored by yes/no logits, not a
 * cross-encoder: its card's own scoring code would be needed); gte-multilingual-reranker-base
 * (model type "new" is not mapped in transformers.js 4.3.2). Sources were read on 2026-12-07.
 */
import { SearchSpace, type Values } from '@littlebit/search-space';

import type { EmbeddingModelSpec } from '../memory/retrieval/embedder.ts';
import type {
  Bm25Settings,
  Chunking,
  CrossEncoderSpec,
  DenseSettings,
  RecallSettings,
  RerankerSettings,
} from '../memory/retrieval/settings.ts';

// The embedding models, each with the input format of its card.
const embedders = {
  'bge-small-en-v1.5': {
    model: 'Xenova/bge-small-en-v1.5',
    pooling: 'cls',
    queryPrefix: 'Represent this sentence for searching relevant passages: ',
    passagePrefix: '',
  },
  'embeddinggemma-2': {
    model: 'onnx-community/embeddinggemma-2-ONNX',
    pooling: 'mean',
    queryPrefix: 'task: search result | query: ',
    passagePrefix: 'title: none | text: ',
    textOnly: true,
  },
  'qwen3-embedding-0.6b': {
    model: 'onnx-community/Qwen3-Embedding-0.6B-ONNX',
    pooling: 'last_token',
    queryPrefix:
      'Instruct: Given a web search query, retrieve relevant passages that answer the query\nQuery:',
    passagePrefix: '',
  },
} as const satisfies Record<
  string,
  Omit<EmbeddingModelSpec, 'dtype' | 'maxTokens'>
>;

const rerankers = {
  'ms-marco-MiniLM-L-6-v2': {
    model: 'Xenova/ms-marco-MiniLM-L-6-v2',
    dtype: 'fp32',
    maxTokens: 512,
  },
  'ms-marco-MiniLM-L-12-v2': {
    model: 'Xenova/ms-marco-MiniLM-L-12-v2',
    dtype: 'q8',
    maxTokens: 512,
  },
  'bge-reranker-base': {
    model: 'Xenova/bge-reranker-base',
    dtype: 'int8',
    maxTokens: 512,
  },
  'bge-reranker-v2-m3': {
    model: 'onnx-community/bge-reranker-v2-m3-ONNX',
    dtype: 'int8',
    maxTokens: 8192,
  },
  'mxbai-rerank-xsmall-v1': {
    model: 'mixedbread-ai/mxbai-rerank-xsmall-v1',
    dtype: 'q8',
    maxTokens: 512,
  },
  'mxbai-rerank-base-v1': {
    model: 'mixedbread-ai/mxbai-rerank-base-v1',
    dtype: 'q8',
    maxTokens: 512,
  },
  'gte-reranker-modernbert-base': {
    model: 'Alibaba-NLP/gte-reranker-modernbert-base',
    dtype: 'int8',
    maxTokens: 8192,
  },
} as const satisfies Record<string, CrossEncoderSpec>;

const bm25 = {
  '1.2/0.75': { k1: 1.2, b: 0.75 },
  '0.9/0.4': { k1: 0.9, b: 0.4 },
  '1.5/0.75': { k1: 1.5, b: 0.75 },
  '0.82/0.68': { k1: 0.82, b: 0.68 },
} as const satisfies Record<string, Bm25Settings>;

const chunkings = {
  off: { kind: 'off' },
  '510/128': { kind: 'on', tokens: 510, overlap: 128 },
  '512/128': { kind: 'on', tokens: 512, overlap: 128 },
  '800/400': { kind: 'on', tokens: 800, overlap: 400 },
  '1024/200': { kind: 'on', tokens: 1024, overlap: 200 },
} as const satisfies Record<string, Chunking>;

const chunkingOff = {
  value: 'off',
  source:
    'recall today: one passage and vector for each memory (memory-index.ts, chunking off)',
} as const;
// bge-small reads 512 tokens, [CLS] and [SEP] included: Azure's 512 tokens with 25% overlap, cut to fit.
const bgeChunkings = [
  chunkingOff,
  {
    value: '510/128',
    source:
      "Azure AI Search's 512 tokens and 25% overlap (vector-search-how-to-chunk-documents), cut to bge-small's 512-token input less [CLS] and [SEP]",
  },
] as const;
const longChunkings = [
  chunkingOff,
  {
    value: '512/128',
    source:
      'Azure AI Search: "a chunk size of 512 tokens … and an initial overlap of 25%, which equals 128 tokens"',
  },
  {
    value: '800/400',
    source:
      'OpenAI file search auto chunking: max_chunk_size_tokens 800, chunk_overlap_tokens 400',
  },
  {
    value: '1024/200',
    source:
      'LlamaIndex DEFAULT_CHUNK_SIZE 1024 tokens, SENTENCE_CHUNK_OVERLAP 200',
  },
] as const;

const embedderLevels = [
  {
    value: 'bge-small-en-v1.5:q8:512',
    source:
      'recall today (embedder.ts BGE_SMALL_EN_V15); BAAI card: CLS pooling, 512 tokens; Xenova ONNX model_quantized',
    factors: { chunking: bgeChunkings },
  },
  {
    value: 'bge-small-en-v1.5:fp32:512',
    source: 'Xenova/bge-small-en-v1.5 onnx/model.onnx (fp32, 133 MB)',
    factors: { chunking: bgeChunkings },
  },
  {
    value: 'embeddinggemma-2:q4:2048',
    source:
      'EmbeddingGemma 2 card (Transformers.js example: dtype q4, mean pooling, task prefixes); 2048-token cap (a1d5f40: 8 inputs of 8192 tokens exceed memory)',
    factors: { chunking: longChunkings },
  },
  {
    value: 'embeddinggemma-2:q8:2048',
    source:
      'onnx-community/embeddinggemma-2-ONNX onnx/model_quantized (314 MB)',
    factors: { chunking: longChunkings },
  },
  {
    value: 'embeddinggemma-2:fp16:2048',
    source: 'onnx-community/embeddinggemma-2-ONNX onnx/model_fp16 (542 MB)',
    factors: { chunking: longChunkings },
  },
  {
    value: 'embeddinggemma-2:q4:8192',
    source: 'EmbeddingGemma 2 card: "Context Window | 8,192 tokens"',
    factors: { chunking: longChunkings },
  },
  {
    value: 'qwen3-embedding-0.6b:q8:2048',
    source:
      'Qwen3-Embedding-0.6B card: last_token pooling, instruction on queries only; ONNX model_quantized (614 MB); 2048-token cap (a1d5f40)',
    factors: { chunking: longChunkings },
  },
  {
    value: 'qwen3-embedding-0.6b:fp16:2048',
    source:
      'onnx-community/Qwen3-Embedding-0.6B-ONNX onnx/model_fp16 (1200 MB); the card lists fp32, fp16, q8',
    factors: { chunking: longChunkings },
  },
  {
    value: 'qwen3-embedding-0.6b:q8:8192',
    source:
      'Qwen3-Embedding reference code max_length = 8192 (its context is 32k)',
    factors: { chunking: longChunkings },
  },
] as const;

const bm25Levels = [
  {
    value: '1.2/0.75',
    source:
      'Lucene BM25Similarity, Elasticsearch and OpenSearch defaults: k1 1.2, b 0.75',
  },
  {
    value: '0.9/0.4',
    source: 'Anserini SearchCollection and Pyserini set_bm25 defaults',
  },
  {
    value: '1.5/0.75',
    source: 'recall today (lexical-index.ts); rank_bm25 BM25Okapi defaults',
  },
  {
    value: '0.82/0.68',
    source: 'Anserini MS MARCO passage experiments: tuned k1 0.82, b 0.68',
  },
] as const;

const rrfLevels = [
  {
    value: 60,
    source:
      'Cormack, Clarke & Büttcher, SIGIR 2009; recall today (recall-search.ts, RankFusion of @zukhruf/retrieval); Elasticsearch, OpenSearch and Vespa defaults',
  },
  {
    value: 20,
    source: 'OpenSearch hybrid-search optimizer set: 1, 5, 10, 20, 60',
  },
  {
    value: 10,
    source: 'OpenSearch hybrid-search optimizer set: 1, 5, 10, 20, 60',
  },
  {
    value: 5,
    source: 'OpenSearch hybrid-search optimizer set: 1, 5, 10, 20, 60',
  },
  { value: 2, source: 'Qdrant DEFAULT_RRF_K = 2 (reciprocal_rank_fusion.rs)' },
  {
    value: 1,
    source: 'OpenSearch hybrid-search optimizer set: 1, 5, 10, 20, 60',
  },
] as const;

const rerankFactors = {
  depth: [
    {
      value: 10,
      source: 'Elasticsearch text_similarity_reranker rank_window_size default',
    },
    { value: 40, source: 'recall today (recall-command.ts --candidates 40)' },
    {
      value: 50,
      source: 'Vespa phased-ranking docs examples (rerank-count 50)',
    },
    {
      value: 100,
      source:
        'Vespa global-phase default 100; sentence-transformers Retrieve & Re-Rank: 100 candidates',
    },
    {
      value: 150,
      source: 'Anthropic Contextual Retrieval: "we used the top 150"',
    },
  ],
  textChars: [
    {
      value: 1500,
      source: 'recall today (settings.ts RECALL_DEFAULTS textChars 1500)',
    },
    {
      value: 4000,
      source:
        'the 90th percentile memory, 3,919 characters (measured 2026-12-04); Azure: 512 tokens ≈ 2,000 characters',
    },
  ],
} as const;

export const recallSpace = new SearchSpace({
  text: [
    {
      value: 'full',
      source: 'recall today: type, name, description, body (domain.ts text())',
    },
    {
      value: 'name-description',
      source:
        'Claude Code memory frontmatter: the name and the description that the index lists',
    },
    {
      value: 'description',
      source:
        'Claude Code memory format: "description: one-line summary, used to decide relevance during recall"',
    },
  ],
  search: [
    {
      value: 'dense',
      source:
        'dense retrieval alone (BEIR and MTEB evaluate embedders this way)',
      factors: { embedder: embedderLevels },
    },
    {
      value: 'bm25',
      source: 'BM25 alone: the BEIR lexical baseline',
      factors: { bm25: bm25Levels },
    },
    {
      value: 'hybrid',
      source: 'recall today: dense and BM25 fused by RRF (recall-search.ts)',
      factors: { embedder: embedderLevels, bm25: bm25Levels, rrfK: rrfLevels },
    },
  ],
  reranker: [
    { value: 'off', source: 'recall --no-rerank' },
    {
      value: 'ms-marco-MiniLM-L-6-v2',
      source: 'recall today (reranker MINILM_L6, fp32 onnx/model.onnx)',
      factors: rerankFactors,
    },
    {
      value: 'ms-marco-MiniLM-L-12-v2',
      source:
        'sentence-transformers cross-encoder table: NDCG@10 74.31 (L-12) vs 74.30 (L-6); Xenova ONNX model_quantized',
      factors: rerankFactors,
    },
    {
      value: 'bge-reranker-base',
      source: 'Xenova/bge-reranker-base ONNX model_int8 (279 MB), 512 tokens',
      factors: rerankFactors,
    },
    {
      value: 'bge-reranker-v2-m3',
      source:
        'onnx-community/bge-reranker-v2-m3-ONNX (card shows a transformers.js pipeline), model_int8 (571 MB), 8192 tokens',
      factors: rerankFactors,
    },
    {
      value: 'mxbai-rerank-xsmall-v1',
      source:
        'mixedbread-ai/mxbai-rerank-xsmall-v1 ONNX model_quantized (87 MB), 512 tokens',
      factors: rerankFactors,
    },
    {
      value: 'mxbai-rerank-base-v1',
      source:
        'mixedbread-ai/mxbai-rerank-base-v1 ONNX model_quantized (244 MB), 512 tokens',
      factors: rerankFactors,
    },
    {
      value: 'gte-reranker-modernbert-base',
      source:
        'Alibaba-NLP/gte-reranker-modernbert-base card ("Max Input Length: 8192 tokens", transformers.js example), model_int8 (151 MB)',
      factors: rerankFactors,
    },
  ],
});

export type RecallValues = Values<typeof recallSpace.factors>;

// The model, dtype and input cap that each embedder level names.
const embedderSpecs = {
  'bge-small-en-v1.5:q8:512': {
    ...embedders['bge-small-en-v1.5'],
    dtype: 'q8',
    maxTokens: 512,
  },
  'bge-small-en-v1.5:fp32:512': {
    ...embedders['bge-small-en-v1.5'],
    dtype: 'fp32',
    maxTokens: 512,
  },
  'embeddinggemma-2:q4:2048': {
    ...embedders['embeddinggemma-2'],
    dtype: 'q4',
    maxTokens: 2048,
  },
  'embeddinggemma-2:q8:2048': {
    ...embedders['embeddinggemma-2'],
    dtype: 'q8',
    maxTokens: 2048,
  },
  'embeddinggemma-2:fp16:2048': {
    ...embedders['embeddinggemma-2'],
    dtype: 'fp16',
    maxTokens: 2048,
  },
  'embeddinggemma-2:q4:8192': {
    ...embedders['embeddinggemma-2'],
    dtype: 'q4',
    maxTokens: 8192,
  },
  'qwen3-embedding-0.6b:q8:2048': {
    ...embedders['qwen3-embedding-0.6b'],
    dtype: 'q8',
    maxTokens: 2048,
  },
  'qwen3-embedding-0.6b:fp16:2048': {
    ...embedders['qwen3-embedding-0.6b'],
    dtype: 'fp16',
    maxTokens: 2048,
  },
  'qwen3-embedding-0.6b:q8:8192': {
    ...embedders['qwen3-embedding-0.6b'],
    dtype: 'q8',
    maxTokens: 8192,
  },
} as const satisfies Record<
  (typeof embedderLevels)[number]['value'],
  EmbeddingModelSpec
>;

const dense = (
  embedder: keyof typeof embedderSpecs,
  chunking: keyof typeof chunkings,
): DenseSettings => ({
  embedder: embedderSpecs[embedder],
  chunking: chunkings[chunking],
});

/** The recall settings that a configuration of the space chooses. */
export function recallSettings(values: RecallValues): RecallSettings {
  const search: RecallSettings['search'] =
    values.search === 'bm25'
      ? { kind: 'bm25', bm25: bm25[values.bm25] }
      : values.search === 'dense'
        ? { kind: 'dense', dense: dense(values.embedder, values.chunking) }
        : {
            kind: 'hybrid',
            dense: dense(values.embedder, values.chunking),
            bm25: bm25[values.bm25],
            rrfK: values.rrfK,
          };
  const reranker: RerankerSettings =
    values.reranker === 'off'
      ? { kind: 'off' }
      : {
          kind: 'on',
          model: rerankers[values.reranker],
          depth: values.depth,
          textChars: values.textChars,
        };
  return { text: values.text, search, reranker };
}
