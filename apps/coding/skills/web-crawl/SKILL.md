---
name: web-crawl
description: >
  Saves one web page, or every page of a site below a start URL, as Markdown
  files. Use when asked to crawl or scrape a site, to read this page, to
  download the docs of a product, or to get a page or a site as Markdown.
  Logins, clicks and screenshots are for agent-browser.
---

# web-crawl

```bash
node ${CLAUDE_SKILL_DIR}/scripts/web-crawl.mjs page <url...> [--delay <seconds>] --out <dir>
node ${CLAUDE_SKILL_DIR}/scripts/web-crawl.mjs site <url...> [--include <URLPattern>...] [--delay <seconds>] --out <dir>
```

`page` saves the URLs you give and follows nothing. `site` also saves every page
it finds in its scope.

- **Start URL.** The folder of the part the user wants, such as
  `https://x.com/docs`, not the home page and not one page in the folder: a start
  URL such as `/docs/intro` saves one page.
- **Scope.** Each start URL's path and everything below it, on its origin,
  without the URLs that have a query string (`?`), unless the start URL has one.
  `--include` patterns replace this scope, and can bring query strings back. Give
  a section and what is below it:
  `--include 'https://x.com/guide' --include 'https://x.com/guide/*'`. A pattern
  works only on the origin of a start URL: a section on another host needs its
  own start URL. A page linked only from outside the scope is not found.
- **Folder.** `site` needs a new or empty `--out`. `page` can add to any folder.
- **Speed.** Use `--delay`, such as `--delay 0.25`, only for a site that the user
  says can take more than one request a second. A site that refuses the pace
  stops the crawl, often for an hour. A `Crawl-delay` in the site's `robots.txt`
  replaces both the pace and `--delay`.

## Before a whole site

- For a whole docs site, one time, try its `llms-full.txt` first. It is one
  request: `curl -fsSL https://x.com/llms-full.txt -o x-docs.md`.
- The crawler waits a second between two requests to one site, so a page takes
  about 1 to 3 seconds. Count the URLs of the site's sitemap that are in the
  scope, and look for a `Crawl-delay`, to tell how long it takes.
- Run a big site in the background and compare its progress line, one every 30
  seconds, with that count. When it passes the count by far, the site makes pages
  without end: stop the crawl, and start again with a narrower `--include`.

## Read the result

Each page is `<dir>/<host>/<path>.md`, with its `url` in the front matter.

`page` prints one line for each URL: its file, or what became of it. `site`
prints a summary, and `<dir>/web-crawl.json` lists every URL with its state:
`saved`, `empty`, `other type`, `gone`, `refused`, `failed`, `list failed` or
`not reached`.

A file holds the article of a page, not all of the page. `page` prints the text
that it left out, and `web-crawl.json` has it as `omitted`. It is `null` when the
page does not mark its article, because then nothing tells what belongs to it.
Formulas are TeX between dollar signs.

The exit code is 0 when the run reached every page and saved at least one, 1 when
it did not, and 2 for wrong usage. Ctrl-C or SIGTERM stops a run: it still prints
its result, and then ends by that signal.

- **Left out a part that matters:** a footer and the menus around the text are normal. When
  it is text of the article, take it from the output and report it.
- **Not free to read:** the site says so itself, so the saved text can be only the
  start. Report that, and do not call the text complete.
- **Stopped before the end:** a signal or a full disk ended the crawl. The pages
  not reached are missing, so do not call the copy complete. A new crawl starts
  from zero, in a new folder.
- **The site refused more requests:** it answered 429 or 503, or gave no
  `robots.txt`. The reason says until when. Report the pages that were not
  reached, and crawl again after that time, not sooner and not faster.
- **A list of pages could not be read:** a sitemap, a feed or `robots.txt` failed.
  Pages that only it names are missing. Report that.
- **Redirects to a URL outside the scope:** start from that URL.
- **Took longer than 60 seconds to read:** the page is too big or too deep to
  convert. Report it.
- **Many pages with no readable text:** the site builds its pages with
  JavaScript. Report that. Do not switch to another tool or work around it.
- **Refused by robots.txt:** that is the site's answer. Report how many pages it
  is, and do not get around it. A page linked only from a refused page is not in
  the list.
- **Only one page was saved:** the start URL is one page, not a folder. Start from
  the folder above it, or give `--include`.
