import type { Article } from '@eltjs/sdk-web-article';

import type { CrawlOnly, Unread } from './web.ts';

export type Saved = {
  readonly state: 'saved';
  readonly url: string;
  readonly file: string;
} & Pick<Article, 'omitted' | 'free'>;
type Page = Saved | Unread | CrawlOnly;

const printedLines = 10;
const printedBlocks = 5;
const printedCharacters = 80;

/** What became of one URL of `page`: one line, and below a saved page what its file lacks. */
export function line(page: Saved | Unread, out: string): string {
  switch (page.state) {
    case 'saved':
      return [
        `${page.url} : ${out}/${page.file}`,
        page.omitted !== null &&
          page.omitted.length > 0 &&
          `  left out: ${quoted(page.omitted)}`,
        page.free === false &&
          '  the page says that it is not free to read, so its text can be a preview',
      ]
        .filter((text) => text !== false)
        .join('\n');
    case 'empty':
      return `${page.url} : no readable text`;
    case 'other type':
      return `${page.url} : not a web page: ${page.contentType}`;
    case 'failed':
      return `${page.url} : failed: ${page.reason}`;
    case 'not reached':
      return `${page.url} : not reached`;
  }
}

/** What became of each URL of a run. */
export class Report {
  readonly #pages: Page[] = [];

  get pages(): readonly Page[] {
    return this.#pages;
  }

  add(page: Page) {
    this.#pages.push(page);
  }

  progress(): string {
    const saved = this.#in('saved').length;
    return `${saved} pages saved, ${this.#pages.length - saved} other URLs`;
  }

  /** The run saved a page and reached every URL that it knew. */
  get succeeded(): boolean {
    return this.#in('saved').length > 0 && this.#in('not reached').length === 0;
  }

  /** The counts of a crawl, for stdout. */
  summary({
    out,
    stopped,
  }: {
    readonly out: string;
    readonly stopped: boolean;
  }): string {
    const savedPages = this.#in('saved');
    const saved = savedPages.length;
    const previews = savedPages.filter(({ free }) => free === false);
    const missed = this.#in('not reached').length;
    const empty = this.#in('empty').length;
    const gone = this.#in('gone').length;
    const refused = this.#in('refused');
    const other = this.#in('other type');
    const lists = this.#in('list failed');
    const failed = this.#in('failed');
    return [
      missed > 0 &&
        (stopped
          ? 'Stopped before the end.'
          : 'The site refused more requests before the end.'),
      saved > 0 ? `${count(saved, 'page')} saved to ${out}` : '0 pages saved',
      previews.length > 0 &&
        `${count(previews.length, 'page')} ${previews.length === 1 ? 'is not free to read, so its text' : 'are not free to read, so their text'} can be a preview:${listed(previews.map(({ url }) => url))}`,
      missed > 0 &&
        `${count(missed, 'URL')} ${missed === 1 ? 'was' : 'were'} not reached`,
      empty > 0 && `${count(empty, 'page')} had no readable text`,
      other.length > 0 &&
        `${count(other.length, 'URL')} ${other.length === 1 ? 'is not a web page' : 'are not web pages'}: ${types(other)}`,
      gone > 0 && `${count(gone, 'page')} gone (404 or 410)`,
      refused.length > 0 &&
        `${count(refused.length, 'page')} refused by robots.txt:${listed(refused.map(({ url }) => url))}`,
      lists.length > 0 &&
        `${count(lists.length, 'list')} of pages could not be read, so pages may be missing:${reasons(lists)}`,
      failed.length > 0 &&
        `${count(failed.length, 'page')} failed:${reasons(failed)}`,
    ]
      .filter((text) => text !== false)
      .join('\n');
  }

  #in<State extends Page['state']>(state: State) {
    return this.#pages.filter(
      (page): page is Extract<Page, { state: State }> => page.state === state,
    );
  }
}

function count(amount: number, noun: string) {
  return `${amount} ${noun}${amount === 1 ? '' : 's'}`;
}

function quoted(blocks: readonly string[]) {
  const shown = blocks
    .slice(0, printedBlocks)
    .map(
      (text) =>
        `"${text.length > printedCharacters ? `${text.slice(0, printedCharacters)}…` : text}"`,
    )
    .join(', ');
  return blocks.length > printedBlocks
    ? `${shown} and ${blocks.length - printedBlocks} more`
    : shown;
}

function reasons(
  failures: readonly { readonly url: string; readonly reason: string }[],
) {
  return listed(failures.map(({ url, reason }) => `${url} : ${reason}`));
}

function listed(all: readonly string[]) {
  const lines = all.slice(0, printedLines);
  if (all.length > printedLines)
    lines.push(`${all.length - printedLines} more in the full list`);
  return `${lines.length === 1 ? ' ' : '\n  '}${lines.join('\n  ')}`;
}

function types(pages: readonly { readonly contentType: string }[]) {
  return [...Map.groupBy(pages, ({ contentType }) => contentType)]
    .toSorted(([, a], [, b]) => b.length - a.length)
    .map(([type, of]) => `${type} ${of.length}`)
    .join(', ');
}
