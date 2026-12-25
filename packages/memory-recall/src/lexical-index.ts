/** lexical-index.ts — in-process BM25 over the corpus (the lexical retrieval arm). */
import type { Bm25Settings } from './settings.ts';

export class Bm25Index {
  readonly #docs: string[][];
  // The term frequencies and the length of each document, in document order.
  readonly #stats: { tf: Map<string, number>; len: number }[];
  readonly #df = new Map<string, number>();
  readonly #avgdl: number;
  readonly #k1: number;
  readonly #b: number;

  constructor(documents: readonly string[], { k1, b }: Bm25Settings) {
    this.#k1 = k1;
    this.#b = b;
    this.#docs = documents.map((text) => Bm25Index.tokenize(text));
    this.#avgdl =
      this.#docs.reduce((a, d) => a + d.length, 0) / (this.#docs.length || 1);
    this.#stats = this.#docs.map((d) => {
      const tf = new Map<string, number>();
      for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
      return { tf, len: d.length };
    });
    for (const d of this.#docs)
      for (const t of new Set(d)) this.#df.set(t, (this.#df.get(t) ?? 0) + 1);
  }

  static tokenize(s: string): string[] {
    return s.toLowerCase().match(/[a-z0-9][a-z0-9_-]*/g) ?? [];
  }

  /** Documents by descending BM25 relevance to the query, with their scores. */
  rank(query: string): { index: number; score: number }[] {
    const q = Bm25Index.tokenize(query);
    return this.#stats
      .map((stats, index) => ({ index, score: this.#score(q, stats) }))
      .sort((a, b) => b.score - a.score);
  }

  #idf(t: string): number {
    const n = this.#df.get(t) ?? 0;
    return Math.log(1 + (this.#docs.length - n + 0.5) / (n + 0.5));
  }

  #score(
    qTokens: string[],
    { tf, len }: { tf: Map<string, number>; len: number },
  ): number {
    let score = 0;
    for (const t of qTokens) {
      const f = tf.get(t);
      if (f === undefined) continue;
      score +=
        this.#idf(t) *
        ((f * (this.#k1 + 1)) /
          (f + this.#k1 * (1 - this.#b + (this.#b * len) / this.#avgdl)));
    }
    return score;
  }
}
