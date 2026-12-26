import { type Article, ArticleError, WebArticle } from '@eltjs/sdk-web-article';
import {
  AlwaysRevisit,
  CrawlDisallowed,
  ListingReader,
  Origins,
  PaginationReader,
  StartReader,
  crawlChannels,
} from '@eltjs/sdk-web-crawler';
import got, { HTTPError, type Response } from 'got';

import { ExtractionThread, ThreadedExtraction } from './extraction-thread.ts';
import {
  ScopedArchiveReader,
  ScopedLinkReader,
  inScope,
} from './scoped-readers.ts';

/** A page with its text. */
export type Read = {
  readonly state: 'read';
  readonly url: string;
  readonly article: Article;
};
/** What became of a URL that gave no text. */
export type Unread =
  | { readonly state: 'empty'; readonly url: string }
  | {
      readonly state: 'other type';
      readonly url: string;
      readonly contentType: string;
    }
  | { readonly state: 'not reached'; readonly url: string }
  | { readonly state: 'failed'; readonly url: string; readonly reason: string };
/** What only a crawl meets: a page that is gone or that robots.txt refuses, and a sitemap, feed or robots.txt that failed. */
export type CrawlOnly =
  | { readonly state: 'gone'; readonly url: string }
  | { readonly state: 'refused'; readonly url: string }
  | {
      readonly state: 'list failed';
      readonly url: string;
      readonly reason: string;
    };

/** The pages of one run: every request passes the robots.txt and the delay of its origin. */
export class Web {
  readonly #http = got.extend({
    headers: { 'user-agent': 'web-crawl' },
    timeout: { request: 30_000 },
  });
  readonly #origins: Origins;
  readonly #extractions: readonly [ThreadedExtraction, ThreadedExtraction];
  readonly #both: WebArticle;
  // Given a Markdown answer, #both requests the page's HTML too, for metadata.
  readonly #markdown: WebArticle;
  readonly #signal: AbortSignal;

  /** delay is in seconds, on the clock; undefined leaves the crawler's own. */
  constructor(
    signal: AbortSignal,
    delay: number | undefined,
    clock: ConstructorParameters<typeof Origins>[2],
  ) {
    this.#signal = signal;
    const thread = new ExtractionThread(60_000);
    this.#extractions = [
      new ThreadedExtraction('markdown', thread),
      new ThreadedExtraction('html', thread),
    ];
    this.#origins = new Origins(
      this.#http,
      null,
      clock,
      delay === undefined ? {} : { delay: delay * 1000 },
    );
    this.#both = new WebArticle(this.#extractions, this.#origins.http);
    this.#markdown = new WebArticle([this.#extractions[0]], this.#origins.http);
  }

  /** An abort ends neither this nor site: the URLs left are given as not reached. */
  async *pages(urls: readonly string[]): AsyncGenerator<Read | Unread> {
    const { accept, beforeRedirect } = this.#both.negotiation;
    for (const url of urls) {
      let visit: Read | Unread;
      try {
        visit = await this.#read(
          await this.#origins.http(url, {
            signal: this.#signal,
            responseType: 'buffer',
            throwHttpErrors: false,
            headers: { accept },
            hooks: { beforeRedirect: [beforeRedirect] },
          }),
        );
      } catch (error) {
        visit = this.#signal.aborted
          ? { state: 'not reached', url }
          : { state: 'failed', url, reason: reason(error) };
      }
      yield visit;
    }
  }

  async *site(
    start: readonly string[],
    include: readonly [URLPattern, ...URLPattern[]],
  ): AsyncGenerator<Read | Unread | CrawlOnly> {
    const { accept, afterResponse } = this.#both.negotiation;
    const crawl = this.#origins
      .crawler(
        this.#http.extend({
          hooks: {
            beforeRequest: [
              (options) => {
                if (options.context.page === true)
                  options.headers.accept = accept;
              },
            ],
            afterResponse: [afterResponse],
          },
        }),
        [
          new ListingReader(),
          new ScopedArchiveReader(include),
          new PaginationReader(),
          new ScopedLinkReader(include),
          new StartReader(),
        ],
        new AlwaysRevisit(),
      )
      .crawl(start, null, { signal: this.#signal, include });
    // The starting URLs, and each URL that one of them redirects to.
    const starts = new Set(start);
    const redirects = new Map<string, string>();
    const failed = new Set<string>();
    const disallowed: CrawlDisallowed[] = [];
    const hear = (message: unknown) => {
      if (message instanceof CrawlDisallowed && message.crawl === crawl)
        disallowed.push(message);
    };
    crawlChannels.disallow.subscribe(hear);
    try {
      for await (const entry of crawl) {
        if ('response' in entry) yield await this.#read(entry.response);
        else if ('gone' in entry) yield { state: 'gone', url: entry.gone.url };
        else if ('error' in entry) {
          const { url, page, cause } = entry.error;
          failed.add(url);
          yield {
            // To elt, a starting URL is no page either.
            state: page || starts.has(url) ? 'failed' : 'list failed',
            url,
            reason: reason(cause),
          };
        } else if ('progress' in entry)
          for (const { listingUrl, redirect } of entry.routes)
            if (
              redirect !== null &&
              starts.has(listingUrl) &&
              !starts.has(redirect)
            ) {
              starts.add(redirect);
              redirects.set(listingUrl, redirect);
            }
      }
    } catch (error) {
      if (!this.#signal.aborted) throw error;
    } finally {
      crawlChannels.disallow.unsubscribe(hear);
    }
    for (const { url, page } of disallowed)
      yield page || starts.has(url)
        ? { state: 'refused', url }
        : { state: 'list failed', url, reason: 'robots.txt disallows it' };
    for (const url of start) {
      let target = url;
      for (
        let next = redirects.get(url);
        next !== undefined;
        next = redirects.get(next)
      )
        target = next;
      if (inScope(include, url) && !inScope(include, target))
        yield {
          state: 'failed',
          url,
          reason: `redirects to ${target}, which is outside the scope`,
        };
    }
    for (const [url, { pending }] of crawl.snapshot().urls.put) {
      // A URL that failed waits too, when its site refused it.
      if (pending === null || failed.has(url)) continue;
      const { entry } = pending;
      // A link out of the scope waits until the crawl drops it.
      if (
        inScope(include, url) ||
        entry.start !== null ||
        entry.document ||
        entry.redirect?.included === true
      )
        yield { state: 'not reached', url };
    }
  }

  async #read(response: Response): Promise<Read | Unread> {
    const { url } = response;
    // A missing Content-Type reads as application/octet-stream (RFC 9110, section 8.3).
    const contentType = (
      response.headers['content-type'] ?? 'application/octet-stream'
    )
      .replace(/;.*/s, '')
      .trim()
      .toLowerCase();
    const webPage = this.#extractions.some(({ mediaTypes }) =>
      mediaTypes.includes(contentType),
    );
    try {
      const reader =
        contentType === 'text/markdown' ? this.#markdown : this.#both;
      const page = await reader.read(response, this.#signal);
      const article = await page.extract();
      if (article !== null) return { state: 'read', url, article };
    } catch (error) {
      if (!(error instanceof ArticleError)) throw error;
      // The reader fails on a type that no extraction reads, such as a PDF's.
      if (webPage || error.cause instanceof HTTPError)
        return { state: 'failed', url, reason: reason(error.cause) };
    }
    return webPage
      ? { state: 'empty', url }
      : { state: 'other type', url, contentType };
  }
}

function reason(cause: unknown): string {
  if (cause instanceof HTTPError) return String(cause.response.statusCode);
  // A YAML error, for one, draws the place over several lines.
  return (Error.isError(cause) ? cause.message : String(cause))
    .replace(/\s+/g, ' ')
    .trim();
}
