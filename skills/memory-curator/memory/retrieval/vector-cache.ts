/**
 * vector-cache.ts — VectorCache (Repository for embeddings).
 *
 * Persists one entry per memory in an NDJSON file: the vectors of its chunks (one when
 * chunking is off), keyed by a hash of its text and by the embedder's id with the chunking.
 * Only new or changed memories are embedded again, and every memory after a change of model,
 * input format or chunking. Returns the vectors aligned to the input order.
 */
import { hash } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { Chunking as ChunkingRule } from '@eltjs/chunking';

import type { Embedder } from './embedder.ts';
import type { Chunking } from './settings.ts';

interface CacheEntry {
  hash: string;
  key: string;
  vectors: number[][];
}

/** A memory as the cache reads it: the file that names it and the text to embed. */
export interface CachedDocument {
  readonly path: string;
  readonly text: string;
}

export interface EmbedResult {
  /** For each document, the vector of each of its chunks. */
  vectors: number[][][];
  embedded: number;
}

export interface VectorCacheOptions {
  path: string;
  embedder: Embedder;
  chunking: Chunking;
}

export class VectorCache {
  readonly #path: string;
  readonly #embedder: Embedder;
  readonly #chunking: Chunking;
  readonly #key: string;

  constructor(opts: VectorCacheOptions) {
    this.#path = opts.path;
    this.#embedder = opts.embedder;
    this.#chunking = opts.chunking;
    this.#key = JSON.stringify({
      embedder: opts.embedder.id,
      chunking: opts.chunking,
    });
  }

  static hash(text: string): string {
    return hash('sha256', text, 'hex');
  }

  async embed(
    documents: readonly CachedDocument[],
    rebuild = false,
  ): Promise<EmbedResult> {
    const cache = rebuild ? new Map<string, CacheEntry>() : await this.#load();
    const need = documents
      .map(({ path, text }) => ({ path, text, hash: VectorCache.hash(text) }))
      .filter(({ path, hash }) => {
        const entry = cache.get(path);
        return entry?.hash !== hash || entry.key !== this.#key;
      });

    if (need.length) {
      const chunks = await this.#chunks(need.map(({ text }) => text));
      const vectors = await this.#embedder.embedPassages(chunks.flat());
      let next = 0;
      need.forEach(({ path, hash }, j) => {
        const count = chunks[j]?.length ?? 0;
        const own = vectors.slice(next, next + count);
        next += count;
        if (own.length !== count)
          throw new RangeError(
            `the embedder gave ${vectors.length} vectors for ${chunks.flat().length} chunks`,
          );
        cache.set(path, { hash, key: this.#key, vectors: own });
      });
      // Persist only when embeddings actually changed — a pure cache-hit run rewriting
      // the whole NDJSON every time is wasted I/O and widens the concurrent-write race.
      await this.#save(cache);
    }
    return {
      vectors: documents.map(({ path }) => {
        const entry = cache.get(path);
        if (entry === undefined)
          throw new Error(`no vectors for ${path} after embedding`);
        return entry.vectors;
      }),
      embedded: need.length,
    };
  }

  // The chunks of each text: the text itself when chunking is off; otherwise @eltjs/chunking's
  // cut, counted in the embedder's own tokens. A text with no chunk (empty) keeps itself.
  async #chunks(texts: readonly string[]): Promise<string[][]> {
    if (this.#chunking.kind === 'off') return texts.map((text) => [text]);
    const rule = new ChunkingRule({
      tokenizer: await this.#embedder.tokenizer(),
      maxTokens: this.#chunking.tokens,
      overlapTokens: this.#chunking.overlap,
      key: 'path',
      fields: ['text'],
    });
    const results = await rule.compute([...texts]);
    return texts.map((text, index) => {
      const result = results[index];
      if (result === undefined || !('parts' in result))
        throw new Error(
          `@eltjs/chunking gave no chunks for a text: ${JSON.stringify(result)}`,
        );
      const parts = result.parts.flatMap(({ text: part }) =>
        typeof part === 'string' ? [part] : [],
      );
      return parts.length > 0 ? parts : [text];
    });
  }

  async #load(): Promise<Map<string, CacheEntry>> {
    const map = new Map<string, CacheEntry>();
    let raw: string;
    try {
      raw = await readFile(this.#path, 'utf8');
    } catch (error) {
      // No cache yet.
      if (Error.isError(error) && 'code' in error && error.code === 'ENOENT')
        return map;
      throw error;
    }
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      let o: { path: string } & CacheEntry;
      try {
        o = JSON.parse(line);
      } catch (error) {
        // A line torn by a concurrent write: that memory is embedded again.
        if (error instanceof SyntaxError) continue;
        throw error;
      }
      map.set(o.path, { hash: o.hash, key: o.key, vectors: o.vectors });
    }
    return map;
  }

  async #save(cache: Map<string, CacheEntry>): Promise<void> {
    await mkdir(dirname(this.#path), { recursive: true });
    // Persist the WHOLE cache, not just this call's memories — a filtered recall
    // (--type/--project) must not prune the vectors of memories it didn't touch.
    // An entry that can never be reused is dropped: one from another model, input
    // format or chunking, and one whose memory file is gone (deleted memories, the
    // temporary homes of tests), so neither grows the file.
    const present = await Promise.all(
      [...cache].map(async ([path, entry]) => {
        if (entry.key !== this.#key) return [];
        try {
          await access(path);
          return [[path, entry] as const];
        } catch (error) {
          if (
            Error.isError(error) &&
            'code' in error &&
            error.code === 'ENOENT'
          )
            return [];
          throw error;
        }
      }),
    );
    const lines = present
      .flat()
      .map(([path, e]) =>
        JSON.stringify({ path, hash: e.hash, key: e.key, vectors: e.vectors }),
      );
    await writeFile(this.#path, lines.join('\n') + '\n');
  }
}
