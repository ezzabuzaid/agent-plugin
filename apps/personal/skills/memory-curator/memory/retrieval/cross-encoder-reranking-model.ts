/**
 * cross-encoder-reranking-model.ts — a local transformers.js cross-encoder as an AI SDK model.
 *
 * Host adapter for a parked package gap (zukhruf #7498: no local transformers.js model as an
 * AI SDK model). The model reads the query with each document's first `textChars` characters
 * and scores the pair. Its modelId folds the spec and the cut, which both change a score.
 */
import type {
  RerankingModelV4,
  RerankingModelV4CallOptions,
  RerankingModelV4Result,
} from '@ai-sdk/provider';
import type { Tensor } from '@huggingface/transformers';

import type { CrossEncoderSpec } from './settings.ts';

export interface CrossEncoderRerankingModelOptions {
  /** The folder of the transformers.js models. */
  cacheDir: string;
  spec: CrossEncoderSpec;
  /** How many characters of each document the model reads. */
  textChars: number;
}

// Type-only module reference — erased at runtime, so it does NOT defeat the lazy import.
type TransformersModule = typeof import('@huggingface/transformers');
interface CrossEncoderPipeline {
  tokenizer: Awaited<
    ReturnType<TransformersModule['AutoTokenizer']['from_pretrained']>
  >;
  // Its SequenceClassifierOutput; transformers.js types the call of every model as any.
  model: (inputs: unknown) => Promise<{ logits: Tensor }>;
}

/** How many pairs go through the model at once. */
const batchSize = 16;

export class CrossEncoderRerankingModel implements RerankingModelV4 {
  readonly specificationVersion = 'v4';
  readonly provider = 'transformers.js';
  readonly modelId: string;
  readonly #spec: CrossEncoderSpec;
  readonly #cacheDir: string;
  readonly #textChars: number;
  // Loads the library and the model once, only when reranking is requested.
  readonly #pipeline: () => Promise<CrossEncoderPipeline>;

  constructor(opts: CrossEncoderRerankingModelOptions) {
    this.#spec = opts.spec;
    this.#cacheDir = opts.cacheDir;
    this.#textChars = opts.textChars;
    this.modelId = `${opts.spec.model}?${new URLSearchParams({
      dtype: opts.spec.dtype,
      maxTokens: String(opts.spec.maxTokens),
      textChars: String(opts.textChars),
    }).toString()}`;
    let pipeline: Promise<CrossEncoderPipeline> | undefined;
    this.#pipeline = () => (pipeline ??= this.#load());
  }

  /** Ranks the documents by the score of each (query, text) pair, highest first. */
  async doRerank({
    documents,
    query,
    topN,
    abortSignal,
  }: RerankingModelV4CallOptions): Promise<RerankingModelV4Result> {
    if (documents.type === 'object')
      throw new TypeError(
        `${this.provider} reranks texts, not objects; give each document as text`,
      );
    const texts = documents.values.map((text) =>
      text.slice(0, this.#textChars),
    );
    const scores = await this.#score(query, texts, abortSignal);
    const ranking = scores
      .map((relevanceScore, index) => ({ index, relevanceScore }))
      .sort((a, b) => b.relevanceScore - a.relevanceScore);
    return { ranking: topN === undefined ? ranking : ranking.slice(0, topN) };
  }

  async #score(
    query: string,
    texts: string[],
    abortSignal: AbortSignal | undefined,
  ): Promise<number[]> {
    if (!texts.length) return [];
    const { tokenizer, model } = await this.#pipeline();
    const scores: number[] = [];
    for (let start = 0; start < texts.length; start += batchSize) {
      abortSignal?.throwIfAborted();
      const batch = texts.slice(start, start + batchSize);
      const inputs = tokenizer(
        batch.map(() => query),
        {
          text_pair: batch,
          padding: true,
          truncation: true,
          max_length: this.#spec.maxTokens,
        },
      );
      const { logits } = await model(inputs);
      const { data } = logits;
      if (!(data instanceof Float32Array))
        throw new TypeError(
          `Reranker got ${data.constructor.name} logits, not Float32Array`,
        );
      // ms-marco is [batch, 1]; guard so an unexpected shape throws loudly instead of
      // producing NaN scores (Number(undefined)) and silently garbage-ordered results.
      const nLabels = logits.dims.at(-1) ?? 1;
      if (!Number.isFinite(nLabels) || nLabels < 1) {
        throw new Error(
          `Reranker got unexpected logits dims: ${JSON.stringify(logits.dims)}`,
        );
      }
      batch.forEach((_, j) => {
        const score = data[j * nLabels + (nLabels - 1)];
        if (score === undefined)
          throw new RangeError(
            `Reranker got ${data.length} logits for ${batch.length} pairs`,
          );
        scores.push(score);
      });
    }
    return scores;
  }

  async #load(): Promise<CrossEncoderPipeline> {
    const { AutoModelForSequenceClassification, AutoTokenizer } =
      await import('@huggingface/transformers');
    const options = { cache_dir: this.#cacheDir };
    return {
      tokenizer: await AutoTokenizer.from_pretrained(this.#spec.model, options),
      model: await AutoModelForSequenceClassification.from_pretrained(
        this.#spec.model,
        { ...options, dtype: this.#spec.dtype },
      ),
    };
  }
}
