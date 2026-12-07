/**
 * embedder.ts — Embedder strategy + TransformersEmbedder adapter.
 *
 * Runs a local ONNX embedding model through transformers.js, the library the reranker
 * already uses, so a recall process loads one onnxruntime-node. Two copies in one process
 * (fastembed pinned its own) abort at exit on macOS: their native finalizers are weak
 * symbols, and the first copy loaded frees the other copy's sessions (#5794).
 */
import type {
  DataType,
  FeatureExtractionPipeline,
} from '@huggingface/transformers';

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
  batchSize?: number;
}

export class TransformersEmbedder implements Embedder {
  readonly id: string;
  readonly #spec: EmbeddingModelSpec;
  readonly #cacheDir: string;
  readonly #batchSize: number;
  // Loads the library and the model once, on the first call that needs them.
  readonly #extractor: () => Promise<FeatureExtractionPipeline>;

  constructor(opts: TransformersEmbedderOptions) {
    this.#spec = opts.spec ?? BGE_SMALL_EN_V15;
    this.#cacheDir = opts.cacheDir;
    this.#batchSize = opts.batchSize ?? 8;
    const { model, dtype, pooling, queryPrefix, passagePrefix, maxTokens } =
      this.#spec;
    this.id = JSON.stringify({
      model,
      dtype,
      pooling,
      queryPrefix,
      passagePrefix,
      maxTokens,
    });
    let extractor: Promise<FeatureExtractionPipeline> | undefined;
    this.#extractor = () => (extractor ??= this.#load());
  }

  async #load(): Promise<FeatureExtractionPipeline> {
    const { AutoConfig, env, pipeline } =
      await import('@huggingface/transformers');
    // The global cache folder, not a per-call cache_dir: the tokenizer's file check
    // (get_tokenizer_files) drops the call's options and reads env.cacheDir, so a
    // cache_dir alone leaves it asking the Hub every run (transformers.js 4.3.2).
    env.cacheDir = this.#cacheDir;
    const config = await AutoConfig.from_pretrained(this.#spec.model);
    if (this.#spec.textOnly) {
      Reflect.deleteProperty(config, 'vision_config');
      Reflect.deleteProperty(config, 'audio_config');
    }
    const extractor = await pipeline('feature-extraction', this.#spec.model, {
      dtype: this.#spec.dtype,
      config,
    });
    // The pipeline truncates at the tokenizer's model_max_length, a getter over its loaded
    // config, and takes no max_length of its own (transformers.js 4.3.2).
    extractor.tokenizer._tokenizerConfig.model_max_length =
      this.#spec.maxTokens;
    return extractor;
  }

  async #embed(texts: string[]): Promise<number[][]> {
    const extractor = await this.#extractor();
    const { data, dims } = await extractor(texts, {
      pooling: this.#spec.pooling,
      normalize: true,
    });
    if (!(data instanceof Float32Array))
      throw new TypeError(
        `the embedder got ${data.constructor.name} output, not Float32Array`,
      );
    const width = Number(dims.at(-1));
    return texts.map((_, row) =>
      Array.from(data.subarray(row * width, (row + 1) * width)),
    );
  }

  /** Batches texts of similar length, so padding stays short, and returns vectors in input order. */
  async embedPassages(texts: string[]): Promise<number[][]> {
    const order = texts
      .map((_, index) => index)
      .sort((a, b) => (texts[a]?.length ?? 0) - (texts[b]?.length ?? 0));
    const vectors: number[][] = new Array<number[]>(texts.length);
    for (let start = 0; start < order.length; start += this.#batchSize) {
      const batch = order.slice(start, start + this.#batchSize);
      const embedded = await this.#embed(
        batch.map((index) => this.#spec.passagePrefix + (texts[index] ?? '')),
      );
      batch.forEach((index, j) => {
        const vector = embedded[j];
        if (vector === undefined)
          throw new RangeError(
            `the model gave ${embedded.length} vectors for ${batch.length} passages`,
          );
        vectors[index] = vector;
      });
    }
    return vectors;
  }

  async tokenizer(): Promise<TokenCounter> {
    const { tokenizer } = await this.#extractor();
    return {
      name: this.#spec.model,
      count: (text) =>
        tokenizer.encode(text, { add_special_tokens: false }).length,
    };
  }

  async embedQuery(query: string): Promise<number[]> {
    const [vector] = await this.#embed([this.#spec.queryPrefix + query]);
    if (vector === undefined)
      throw new RangeError('the model gave no vector for the query');
    return vector;
  }
}
