/** searchable-memory.ts — what recall reads of a memory; the host's own class can hold more. */
export interface SearchableMemory {
  readonly path: string;
  /** The id of its project. */
  readonly project: string;
  readonly type: string;
  readonly name: string;
  readonly description: string;
  /** The whole text that is indexed and reranked. */
  text(): string;
}
