/**
 * transformers-embedding-model.ts — a local transformers.js embedding model as an AI SDK model.
 *
 * Host adapter for a parked package gap (zukhruf #7498: no local transformers.js model as an
 * AI SDK model). Its modelId folds the whole input format of the spec, so a vector made under
 * one format is never read under another (#7500: the vector identity omits the input format).
 * The model embeds each value as given; the query and passage prefixes go in through
 * `wrapEmbeddingModel`, as zukhruf's recipe "Search with an instruction-tuned model" does.
 */
import type {
  EmbeddingModelV4,
  EmbeddingModelV4CallOptions,
  EmbeddingModelV4Result,
} from '@ai-sdk/provider';
import type { Tokenizer } from '@eltjs/chunking';
import type { FeatureExtractionPipeline } from '@huggingface/transformers';
import { wrapEmbeddingModel } from 'ai';

import type { EmbeddingModelSpec } from './embedder.ts';

export interface TransformersEmbeddingModelOptions {
  /** The folder of the transformers.js models. */
  cacheDir: string;
  spec: EmbeddingModelSpec;
}

/** How many texts go through the model at once. */
const batchSize = 8;

export class TransformersEmbeddingModel implements EmbeddingModelV4 {
  readonly specificationVersion = 'v4';
  readonly provider = 'transformers.js';
  readonly modelId: string;
  // No limit: doEmbed gets the caller's whole call and sorts it by length itself. A limit makes
  // embedMany cut the values in input order, and bge-small q8's output depends on its batch's
  // padding, so vectors moved by up to 0.018 per component against the length-sorted batches.
  readonly maxEmbeddingsPerCall = undefined;
  // One ONNX session per model; a call waits for the one before it.
  readonly supportsParallelCalls = false;
  readonly spec: EmbeddingModelSpec;
  readonly #cacheDir: string;
  // Loads the library and the model once, on the first call that needs them.
  readonly #extractor: () => Promise<FeatureExtractionPipeline>;

  constructor(opts: TransformersEmbeddingModelOptions) {
    this.spec = opts.spec;
    this.#cacheDir = opts.cacheDir;
    const { model, dtype, pooling, maxTokens, textOnly } = opts.spec;
    // Every field that changes a vector, in a fixed order, so the identity changes with it.
    this.modelId = `${model}?${new URLSearchParams({
      dtype,
      pooling,
      maxTokens: String(maxTokens),
      textOnly: String(textOnly ?? false),
      queryPrefix: opts.spec.queryPrefix,
      passagePrefix: opts.spec.passagePrefix,
    }).toString()}`;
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
    const config = await AutoConfig.from_pretrained(this.spec.model);
    if (this.spec.textOnly) {
      Reflect.deleteProperty(config, 'vision_config');
      Reflect.deleteProperty(config, 'audio_config');
    }
    const extractor = await pipeline('feature-extraction', this.spec.model, {
      dtype: this.spec.dtype,
      config,
    });
    // The pipeline truncates at the tokenizer's model_max_length, a getter over its loaded
    // config, and takes no max_length of its own (transformers.js 4.3.2).
    const tokenizer: { _tokenizerConfig: { model_max_length: number } } =
      extractor.tokenizer;
    tokenizer._tokenizerConfig.model_max_length = this.spec.maxTokens;
    return extractor;
  }

  async #embed(texts: string[]): Promise<number[][]> {
    const extractor = await this.#extractor();
    const { data, dims } = await extractor(texts, {
      pooling: this.spec.pooling,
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

  /**
   * Embeds each value as given. Batches values of similar length, so padding stays short, and
   * answers in input order.
   */
  async doEmbed({
    values,
    abortSignal,
  }: EmbeddingModelV4CallOptions): Promise<EmbeddingModelV4Result> {
    const order = values
      .map((_, index) => index)
      .sort((a, b) => (values[a]?.length ?? 0) - (values[b]?.length ?? 0));
    const embeddings: number[][] = new Array<number[]>(values.length);
    for (let start = 0; start < order.length; start += batchSize) {
      abortSignal?.throwIfAborted();
      const batch = order.slice(start, start + batchSize);
      const embedded = await this.#embed(
        batch.map((index) => values[index] ?? ''),
      );
      batch.forEach((index, j) => {
        const vector = embedded[j];
        if (vector === undefined)
          throw new RangeError(
            `the model gave ${embedded.length} vectors for ${batch.length} texts`,
          );
        embeddings[index] = vector;
      });
    }
    return { embeddings, warnings: [] };
  }

  /** The length of each vector the model gives, read from the vector of one probe text. */
  async dimensions(): Promise<number> {
    const [vector] = await this.#embed(['dimensions']);
    if (vector === undefined)
      throw new RangeError('the model gave no vector for the probe text');
    return vector.length;
  }

  /** Counts tokens as the model counts them, to cut chunks that fit it. */
  async tokenizer(): Promise<Tokenizer> {
    const { tokenizer } = await this.#extractor();
    return {
      name: this.spec.model,
      count: (text) =>
        tokenizer.encode(text, { add_special_tokens: false }).length,
    };
  }
}

/** The model for documents: the spec's passage prefix goes before each value. */
export function passageEmbeddingModel(
  model: TransformersEmbeddingModel,
): EmbeddingModelV4 {
  return withPrefix(model, model.spec.passagePrefix);
}

/** The model for queries: the spec's query prefix goes before each value. */
export function queryEmbeddingModel(
  model: TransformersEmbeddingModel,
): EmbeddingModelV4 {
  return withPrefix(model, model.spec.queryPrefix);
}

// wrapEmbeddingModel keeps the provider and the modelId of the model it wraps, so the
// wrapped model reads the vectors the base model's identity names (zukhruf ADR 0010).
function withPrefix(
  model: TransformersEmbeddingModel,
  prefix: string,
): EmbeddingModelV4 {
  if (prefix === '') return model;
  return wrapEmbeddingModel({
    model,
    middleware: {
      specificationVersion: 'v4',
      transformParams: async ({ params }) => ({
        ...params,
        values: params.values.map((value) => `${prefix}${value}`),
      }),
    },
  });
}
