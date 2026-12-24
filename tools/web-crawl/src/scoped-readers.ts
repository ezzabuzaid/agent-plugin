import {
  ArchiveReader,
  type CrawlRequest,
  LinkReader,
} from '@eltjs/sdk-web-crawler';

/** LinkReader downloads a page outside the scope to look for links in it; this one stays in the scope. */
export class ScopedLinkReader extends LinkReader {
  readonly #scope: readonly URLPattern[];

  constructor(scope: readonly URLPattern[]) {
    super({
      maxDepth: Number.MAX_SAFE_INTEGER,
      maxPages: Number.MAX_SAFE_INTEGER,
    });
    this.#scope = scope;
  }

  override wants(
    request: CrawlRequest,
    state: ReturnType<LinkReader['open']>,
  ): boolean {
    return inScope(this.#scope, request.url) && super.wants(request, state);
  }
}

/** ArchiveReader finds every archive page of the site; this one finds those in the scope. */
export class ScopedArchiveReader extends ArchiveReader {
  readonly #scope: readonly URLPattern[];

  constructor(scope: readonly URLPattern[]) {
    super();
    this.#scope = scope;
  }

  override read(
    visit: Parameters<ArchiveReader['read']>[0],
  ): ReturnType<ArchiveReader['read']> {
    return super.read(visit).filter(({ url }) => inScope(this.#scope, url));
  }
}

export function inScope(scope: readonly URLPattern[], url: string) {
  return scope.some((pattern) => pattern.test(url));
}
