/**
 * reranker.ts — the cross-encoder stage of recall.
 *
 * A local ONNX cross-encoder (transformers.js) reads the query with each candidate's text and
 * scores the pair. Which model, which dtype and how many tokens it reads come from its
 * CrossEncoderSpec; recall without a reranker is a RerankerSettings of kind 'off', not a class.
 */
import type { CrossEncoderSpec } from './settings.ts';

export interface Scored<T> {
  item: T;
  score: number;
}

export interface Candidate<T> {
  item: T;
  text: string;
}

export interface CrossEncoderOptions {
  cacheDir: string;
  spec: CrossEncoderSpec;
  batchSize?: number;
}

// Type-only module reference — erased at runtime, so it does NOT defeat the lazy import.
type TransformersModule = typeof import('@huggingface/transformers');
interface CrossEncoderPipeline {
  tokenizer: Awaited<
    ReturnType<TransformersModule['AutoTokenizer']['from_pretrained']>
  >;
  model: Awaited<
    ReturnType<
      TransformersModule['AutoModelForSequenceClassification']['from_pretrained']
    >
  >;
}

export class CrossEncoderReranker {
  readonly #spec: CrossEncoderSpec;
  readonly #cacheDir: string;
  readonly #batchSize: number;
  // Loads the library and the model once, only when reranking is requested.
  readonly #pipeline: () => Promise<CrossEncoderPipeline>;

  constructor(opts: CrossEncoderOptions) {
    this.#spec = opts.spec;
    this.#cacheDir = opts.cacheDir;
    this.#batchSize = opts.batchSize ?? 16;
    let pipeline: Promise<CrossEncoderPipeline> | undefined;
    this.#pipeline = () => (pipeline ??= this.#load());
  }

  async rerank<T>(
    query: string,
    candidates: Candidate<T>[],
    k: number,
  ): Promise<Scored<T>[]> {
    if (!candidates.length) return [];
    const { tokenizer, model } = await this.#pipeline();

    const scored: Scored<T>[] = [];
    for (let s = 0; s < candidates.length; s += this.#batchSize) {
      const batch = candidates.slice(s, s + this.#batchSize);
      const inputs = tokenizer(
        batch.map(() => query),
        {
          text_pair: batch.map((c) => c.text),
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
      const nLabels = Number(logits.dims.at(-1) ?? 1);
      if (!Number.isFinite(nLabels) || nLabels < 1) {
        throw new Error(
          `Reranker got unexpected logits dims: ${JSON.stringify(logits.dims)}`,
        );
      }
      batch.forEach((c, j) => {
        const score = data[j * nLabels + (nLabels - 1)];
        if (score === undefined)
          throw new RangeError(
            `Reranker got ${data.length} logits for ${batch.length} pairs`,
          );
        scored.push({ item: c.item, score });
      });
    }

    return scored.sort((a, b) => b.score - a.score).slice(0, k);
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
