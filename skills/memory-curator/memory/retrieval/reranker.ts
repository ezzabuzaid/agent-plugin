/**
 * reranker.ts — the cross-encoder stage of recall.
 *
 * A local ONNX cross-encoder (transformers.js) reads the query with each candidate's text and
 * scores the pair. Which model, which dtype and how many tokens it reads come from its
 * CrossEncoderSpec; recall without a reranker is a RerankerSettings of kind 'off', not a class.
 */
import { CrossEncoderRerankingModel } from './cross-encoder-reranking-model.ts';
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
}

/** Reranks candidates through a CrossEncoderRerankingModel and keeps the top k. */
export class CrossEncoderReranker {
  readonly #model: CrossEncoderRerankingModel;

  constructor(opts: CrossEncoderOptions) {
    this.#model = new CrossEncoderRerankingModel({
      cacheDir: opts.cacheDir,
      spec: opts.spec,
      // The caller cuts each candidate's text before rerank.
      textChars: Number.POSITIVE_INFINITY,
    });
  }

  async rerank<T>(
    query: string,
    candidates: Candidate<T>[],
    k: number,
  ): Promise<Scored<T>[]> {
    const { ranking } = await this.#model.doRerank({
      documents: { type: 'text', values: candidates.map(({ text }) => text) },
      query,
      topN: k,
    });
    return ranking.map(({ index, relevanceScore }) => {
      const candidate = candidates[index];
      if (candidate === undefined)
        throw new RangeError(
          `the reranker ranked index ${index} of ${candidates.length} candidates`,
        );
      return { item: candidate.item, score: relevanceScore };
    });
  }
}
