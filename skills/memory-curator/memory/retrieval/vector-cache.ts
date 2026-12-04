/**
 * vector-cache.ts — VectorCache (Repository for embeddings).
 *
 * Persists one vector per memory in an NDJSON file keyed by a content hash and the embedder's
 * id, so only new or changed memories, or every memory after a model change, are re-embedded.
 * Returns vectors aligned to the input order.
 */
import { hash } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import type { Memory } from '../domain.ts';
import type { Embedder } from './embedder.ts';

interface CacheEntry {
  hash: string;
  model: string;
  vector: number[];
}

export interface EmbedResult {
  vectors: number[][];
  embedded: number;
}

export interface VectorCacheOptions {
  path: string;
  embedder: Embedder;
}

export class VectorCache {
  readonly #path: string;
  readonly #embedder: Embedder;

  constructor(opts: VectorCacheOptions) {
    this.#path = opts.path;
    this.#embedder = opts.embedder;
  }

  static hash(text: string): string {
    return hash('sha256', text, 'hex');
  }

  async embed(
    memories: readonly Pick<Memory, 'path' | 'text'>[],
    rebuild = false,
  ): Promise<EmbedResult> {
    const cache = rebuild ? new Map<string, CacheEntry>() : await this.#load();
    const need = memories
      .map((m) => {
        const text = m.text();
        return { path: m.path, text, hash: VectorCache.hash(text) };
      })
      .filter(({ path, hash }) => {
        const entry = cache.get(path);
        return entry?.hash !== hash || entry.model !== this.#embedder.id;
      });

    if (need.length) {
      const vectors = await this.#embedder.embedPassages(
        need.map(({ text }) => text),
      );
      need.forEach(({ path, hash }, j) => {
        const vector = vectors[j];
        if (vector === undefined)
          throw new RangeError(
            `the embedder gave ${vectors.length} vectors for ${need.length} passages`,
          );
        cache.set(path, { hash, model: this.#embedder.id, vector });
      });
      // Persist only when embeddings actually changed — a pure cache-hit run rewriting
      // the whole NDJSON every time is wasted I/O and widens the concurrent-write race.
      await this.#save(cache);
    }
    return {
      vectors: memories.map((m) => cache.get(m.path)!.vector),
      embedded: need.length,
    };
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
      map.set(o.path, { hash: o.hash, model: o.model, vector: o.vector });
    }
    return map;
  }

  async #save(cache: Map<string, CacheEntry>): Promise<void> {
    await mkdir(dirname(this.#path), { recursive: true });
    // Persist the WHOLE cache, not just this call's memories — a filtered recall
    // (--type/--project) must not prune the vectors of memories it didn't touch.
    // An entry that can never be reused is dropped: one from another model or input
    // format, and one whose memory file is gone (deleted memories, the temporary homes
    // of tests), so neither grows the file.
    const present = await Promise.all(
      [...cache].map(async ([path, entry]) => {
        if (entry.model !== this.#embedder.id) return [];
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
    const lines = present.flat().map(([path, e]) =>
      JSON.stringify({
        path,
        hash: e.hash,
        model: e.model,
        vector: e.vector,
      }),
    );
    await writeFile(this.#path, lines.join('\n') + '\n');
  }
}
