/** Another session's pass held the search index for longer than the limit. */
export class SearchIndexBusyError extends Error {
  override readonly name = 'SearchIndexBusyError';

  constructor(limitMs: number) {
    super(
      `Another agent-backlog pass held the search index (~/.agent-backlog/search.locks) for over ${limitMs / 1000} s, as a first build of the index does. Search again when it ends.`,
    );
  }
}
