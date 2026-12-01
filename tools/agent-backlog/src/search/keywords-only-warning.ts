/**
 * `list --similar` found its items by words alone: the model did not answer,
 * or some items have no vector yet, so the search had no meaning half. The
 * shape of a package warning: a name, a code and the failure as its cause
 * (zukhruf root ADR 0010).
 */
export class KeywordsOnlyWarning extends Error {
  override readonly name = 'KeywordsOnlyWarning';
  readonly code = 'AGENT_BACKLOG_SIMILAR_BY_WORDS_ONLY';
}
