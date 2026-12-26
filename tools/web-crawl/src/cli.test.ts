import assert from 'node:assert/strict';
import { type ChildProcess, execFile, fork } from 'node:child_process';
import { once } from 'node:events';
import { chmod, cp, mkdir, readFile, readdir } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

import { InstantClock } from '@eltjs/sdk-web-crawler/testing';
import { TemporaryFiles } from '@zukhruf/fs';
import { TcpEndpoint } from '@zukhruf/net';
import { HttpServer } from '@zukhruf/net/http';
import { suite, test } from '@zukhruf/parameterized-test';

import { parseCommand } from './command.ts';
import { ExtractionThread, ThreadedExtraction } from './extraction-thread.ts';
import { Web } from './web.ts';

const source = fileURLToPath(new URL('cli.ts', import.meta.url));
const shipped = fileURLToPath(
  new URL(
    '../../../apps/coding/skills/web-crawl/scripts/web-crawl.mjs',
    import.meta.url,
  ),
);

// Loaded before the program, it sends the URL of each page that the program
// gives to its reading thread: no output of a crawl tells that.
const readingReporter = `data:text/javascript,${encodeURIComponent(`
import { Worker } from 'node:worker_threads';
const { postMessage } = Worker.prototype;
Worker.prototype.postMessage = function (task) {
  postMessage.call(this, task);
  process.send(task.page.url);
};
`)}`;

// Loaded before the program, it sends the length of each timer that the program
// starts: the time of a request also counts the load of the machine.
const timerReporter = `data:text/javascript,${encodeURIComponent(`
const { setTimeout } = globalThis;
globalThis.setTimeout = (callback, ms, ...args) => {
  process.send(ms);
  return setTimeout(callback, ms, ...args);
};
`)}`;

type Answer = (request: IncomingMessage, response: ServerResponse) => unknown;

const prose = Array.from(
  { length: 6 },
  (_, index) =>
    `Paragraph ${index} tells how the river moves sand from the mountains to the sea, and why the coast keeps its shape for so many years.`,
);

function html(title: string, links: readonly string[] = []): Answer {
  return (_, response) => {
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end(`<!doctype html><html lang="en"><head><title>${title}</title></head><body>
<nav><a href="/">Site menu</a></nav>
<article><h1>${title}</h1>${prose.map((text) => `<p>${text}</p>`).join('')}
<p>${links.map((link) => `Read <a href="${link}">${link}</a> next.`).join(' ')}</p></article>
</body></html>`);
  };
}

// A page for subscribers: its date row and its footer are no part of the text.
const subscribers: Answer = (_, response) => {
  response.setHeader('content-type', 'text/html; charset=utf-8');
  response.end(`<!doctype html><html lang="en"><head><title>The Report</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"NewsArticle","isAccessibleForFree":false}</script></head><body>
<article><header><p><time datetime="2024-12-01">December 1, 2024</time></p><h1>The Report</h1></header>
${prose.map((text) => `<p>${text}</p>`).join('')}
<footer><p>Subscribe to read the rest of the report.</p></footer></article></body></html>`);
};

function markdown(text: string): Answer {
  return (_, response) => {
    response.setHeader('content-type', 'text/markdown; charset=utf-8');
    response.end(text);
  };
}

function plain(text: string): Answer {
  return (_, response) => {
    response.setHeader('content-type', 'text/plain');
    response.end(text);
  };
}

function status(code: number): Answer {
  return (_, response) => response.writeHead(code).end();
}

function redirect(location: string): Answer {
  return (_, response) => response.writeHead(301, { location }).end();
}

// Reading 2,000 nested elements takes most of a minute, with no pause for a signal.
const slowPage = `<html><body><article>${'<div>'.repeat(2000)}<p>${'word and word. '.repeat(100)}</p>`;

/** A site on its own port that answers 404 for every other path, and records each request. */
async function serve(answers: Readonly<Record<string, Answer>>) {
  const requests: {
    url: string;
    userAgent: string | undefined;
  }[] = [];
  const serving = await new HttpServer((request, response) => {
    const url = request.url ?? '';
    requests.push({
      url,
      userAgent: request.headers['user-agent'],
    });
    const answer = answers[url];
    if (answer) answer(request, response);
    else response.writeHead(404).end();
  }).serve(new TcpEndpoint());
  return {
    origin: serving.origin,
    host: new URL(serving.origin).host.replace(':', '_'),
    requests,
    paths: () => requests.map(({ url }) => url),
    [Symbol.asyncDispose]: () => serving[Symbol.asyncDispose](),
  };
}

async function finished(child: ChildProcess) {
  assert.ok(child.stdout);
  assert.ok(child.stderr);
  const closing: Promise<unknown[]> = once(child, 'close');
  const [[code, signal], stdout, stderr] = await Promise.all([
    closing,
    text(child.stdout),
    text(child.stderr),
  ]);
  return { code, signal, stdout, stderr };
}

function crawl(...args: string[]) {
  return finished(execFile(process.execPath, [source, ...args]));
}

function present<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('The value is missing');
  return value;
}

/** The files that page printed, relative to the out folder. */
function printedFiles(stdout: string, out: string) {
  return stdout
    .trimEnd()
    .split('\n')
    .map((line) => line.split(` : ${out}/`)[1] ?? line);
}

type ListedPage = Readonly<Record<string, unknown>> & {
  readonly state: string;
  readonly url: string;
  readonly file?: string;
  readonly reason?: string;
};
type List = {
  readonly start: unknown;
  readonly include: unknown;
  readonly pages: readonly ListedPage[];
};

async function report(out: string): Promise<List> {
  const list: unknown = JSON.parse(
    await readFile(join(out, 'web-crawl.json'), 'utf8'),
  );
  assert.ok(isList(list), 'web-crawl.json is not a list of pages');
  return list;
}

function isList(value: unknown): value is List {
  return (
    typeof value === 'object' &&
    value !== null &&
    'start' in value &&
    'include' in value &&
    'pages' in value &&
    Array.isArray(value.pages) &&
    value.pages.every(isListedPage)
  );
}

function isListedPage(value: unknown): value is ListedPage {
  return (
    typeof value === 'object' &&
    value !== null &&
    'state' in value &&
    typeof value.state === 'string' &&
    'url' in value &&
    typeof value.url === 'string' &&
    (!('file' in value) || typeof value.file === 'string') &&
    (!('reason' in value) || typeof value.reason === 'string')
  );
}

void suite('web-crawl', { concurrency: true }, () => {
  test('site saves the pages in scope and requests no page outside it', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/docs': html('Docs', ['/docs/a', '/docsearch']),
      '/docs/a': html('Page A', ['/docs/deep/b', '/blog/post']),
      '/docs/deep/b': html('Page B'),
      '/blog/post': html('Post', ['/docs/hidden']),
      '/docsearch': html('Search'),
    });
    const out = join(folder.path, 'out');

    const { code, stdout } = await crawl(
      'site',
      `${web.origin}/docs`,
      '--out',
      out,
    );

    assert.equal(code, 0);
    assert.equal(
      stdout,
      `3 pages saved to ${out}\nFull list: ${out}/web-crawl.json\n`,
    );
    const { start, include, pages } = await report(out);
    assert.deepEqual(start, [`${web.origin}/docs`]);
    assert.deepEqual(include, [
      `${web.origin}/docs\\?`,
      `${web.origin}/docs/*\\?`,
    ]);
    assert.deepEqual(
      new Set(pages.map(({ file }) => file)),
      new Set([
        `${web.host}/docs.md`,
        `${web.host}/docs/a.md`,
        `${web.host}/docs/deep/b.md`,
      ]),
    );
    assert.deepEqual(
      web.paths().filter((path) => /blog|docsearch|hidden/.test(path)),
      [],
    );
    assert.deepEqual(
      new Set(web.requests.map(({ userAgent }) => userAgent)),
      new Set(['web-crawl']),
    );
  });

  test('site requests no archive page outside the scope', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/docs': html('Docs', ['/docs/a', '/blog/2024/', '/archive']),
      '/docs/a': html('Page A'),
      '/blog/2024/': html('Posts of 2024', ['/docs/z']),
      '/archive': html('Archive', ['/docs/z']),
      '/docs/z': html('Page Z'),
    });

    await crawl(
      'site',
      `${web.origin}/docs`,
      '--out',
      join(folder.path, 'out'),
    );

    assert.ok(web.paths().includes('/docs/a'));
    assert.deepEqual(
      web.paths().filter((path) => /blog|archive|docs\/z/.test(path)),
      [],
    );
  });

  test('--delay sets the seconds between two requests to one site', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/a': markdown('# A\n'),
    });
    const child = fork(
      source,
      ['page', `${web.origin}/a`, '--delay', '3600', '--out', folder.path],
      { execArgv: ['--import', timerReporter], silent: true },
    );
    const end = finished(child);
    const waits: number[] = [];
    child.on('message', (ms) => {
      // Each request has a timer of 30 seconds, its time limit.
      if (typeof ms !== 'number' || ms <= 30_000) return;
      waits.push(ms);
      child.kill('SIGINT');
    });
    try {
      const { signal } = await end;

      assert.equal(waits.length, 1, 'The crawl did not wait once');
      const wait = present(waits[0]);
      // The delay counts from the start of the robots.txt request, so the wait is
      // the hour less the time of that request. Half the delay is never over the
      // lower bound, and twice the delay is over the upper one.
      assert.ok(wait > 1_800_000, `${wait} ms`);
      assert.ok(wait <= 3_600_000, `${wait} ms`);
      assert.equal(signal, 'SIGINT');
      assert.deepEqual(web.paths(), ['/robots.txt']);
    } finally {
      child.kill('SIGKILL');
    }
  });

  test('--delay 0.10 starts a request each 100 ms of the clock', async () => {
    const clock = new InstantClock({ now: () => 0 });
    const times: number[] = [];
    const timed =
      (answer: Answer): Answer =>
      (request, response) => {
        times.push(clock.performance.now());
        return answer(request, response);
      };
    await using web = await serve({
      '/robots.txt': timed(status(404)),
      '/a': timed(markdown('# A\n')),
      '/b': timed(markdown('# B\n')),
      '/c': timed(markdown('# C\n')),
    });
    const { start, delay } = parseCommand([
      'page',
      ...['/a', '/b', '/c'].map((path) => `${web.origin}${path}`),
      '--delay',
      '0.10',
      '--out',
      'x',
    ]);
    const { signal } = new AbortController();

    const visits = await Array.fromAsync(
      new Web(signal, delay, clock).pages(start),
    );

    assert.deepEqual(
      visits.map(({ state }) => state),
      ['read', 'read', 'read'],
    );
    assert.deepEqual(web.paths(), ['/robots.txt', '/a', '/b', '/c']);
    assert.deepEqual(times, [0, 100, 200, 300]);
  });

  test('--include sets the scope in place of the start path', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/docs': html('Docs', ['/docs/a', '/guide/b']),
      '/docs/a': html('Page A'),
      '/guide/b': html('Page B'),
    });
    const out = join(folder.path, 'out');

    await crawl(
      'site',
      `${web.origin}/docs`,
      '--include',
      `${web.origin}/guide/*`,
      '--out',
      out,
    );

    const { pages } = await report(out);
    assert.deepEqual(pages, [
      {
        state: 'saved',
        url: `${web.origin}/guide/b`,
        file: `${web.host}/guide/b.md`,
        omitted: [],
        free: null,
      },
    ]);
    assert.ok(!web.paths().includes('/docs/a'));
  });

  test('a Markdown answer is requested once and saved unchanged under its front matter', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    const body =
      '# Rivers\n\n*  odd   spacing*\n\n<b>raw</b> [next](./next)\n\n\n';
    await using web = await serve({
      '/rivers': (request, response) =>
        (request.headers.accept?.startsWith('text/markdown')
          ? markdown(`---\nauthor: Mona\ndate: 2026-01-02\n---\n${body}`)
          : html('Rivers'))(request, response),
    });

    const { code } = await crawl(
      'page',
      `${web.origin}/rivers`,
      '--out',
      folder.path,
    );

    assert.equal(code, 0);
    assert.equal(
      await readFile(join(folder.path, web.host, 'rivers.md'), 'utf8'),
      `---\nurl: ${web.origin}/rivers\ntitle: Rivers\nauthor: Mona\npublished: 2026-01-02\n---\n\n${body}`,
    );
    assert.deepEqual(web.paths(), ['/robots.txt', '/rivers']);
  });

  test('site asks each page for Markdown and requests a Markdown page once', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/docs': html('Docs', ['/docs/a']),
      '/docs/a': (request, response) =>
        (request.headers.accept?.startsWith('text/markdown')
          ? markdown('# Native\n\nThe native text.\n')
          : html('Converted'))(request, response),
    });
    const out = join(folder.path, 'out');

    await crawl('site', `${web.origin}/docs`, '--out', out);

    assert.match(
      await readFile(join(out, web.host, 'docs/a.md'), 'utf8'),
      /---\n\n# Native\n\nThe native text\.\n$/,
    );
    assert.equal(web.paths().filter((path) => path === '/docs/a').length, 1);
  });

  test('page saves an HTML page as Markdown without its navigation, and follows nothing', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/docs/': html('The Docs', ['/docs/a']),
      '/docs/a': html('Page A'),
    });

    await crawl('page', `${web.origin}/docs/`, '--out', folder.path);

    const text = await readFile(
      join(folder.path, web.host, 'docs/index.md'),
      'utf8',
    );
    assert.ok(
      text.startsWith(`---\nurl: ${web.origin}/docs/\ntitle: The Docs\n`),
    );
    for (const paragraph of prose) assert.ok(text.includes(paragraph), text);
    assert.ok(text.includes('[/docs/a]'), text);
    assert.doesNotMatch(text, /Site menu|<p>/);
    assert.deepEqual(web.paths(), ['/robots.txt', '/docs/']);
  });

  test('page tells which text of the page it left out, and that a page is not free to read', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/report': subscribers,
      '/whole': html('Whole'),
    });

    const { stdout } = await crawl(
      'page',
      `${web.origin}/report`,
      `${web.origin}/whole`,
      '--out',
      folder.path,
    );

    assert.equal(
      stdout,
      `${web.origin}/report : ${folder.path}/${web.host}/report.md
  left out: "December 1, 2024", "Subscribe to read the rest of the report."
  the page says that it is not free to read, so its text can be a preview
${web.origin}/whole : ${folder.path}/${web.host}/whole.md
`,
    );
  });

  test('site lists the text that each page left out, and counts the pages that are not free to read', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({ '/report': subscribers });
    const out = join(folder.path, 'out');

    const { stdout } = await crawl(
      'site',
      `${web.origin}/report`,
      '--out',
      out,
    );

    assert.equal(
      stdout,
      `1 page saved to ${out}
1 page is not free to read, so its text can be a preview: ${web.origin}/report
Full list: ${out}/web-crawl.json
`,
    );
    const { pages } = await report(out);
    assert.deepEqual(pages, [
      {
        state: 'saved',
        url: `${web.origin}/report`,
        file: `${web.host}/report.md`,
        omitted: [
          'December 1, 2024',
          'Subscribe to read the rest of the report.',
        ],
        free: false,
      },
    ]);
  });

  test('page asks again as a browser does when its wish for Markdown leads to an empty app', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/doc': (request, response) => {
        if (request.headers.accept?.includes('markdown'))
          response.writeHead(302, { location: '/shell', vary: 'Accept' }).end();
        else html('The Doc')(request, response);
      },
      '/shell': (_, response) => {
        response.setHeader('content-type', 'text/html');
        response.end('<!doctype html><title>App</title><div id="root"></div>');
      },
    });

    const { stdout } = await crawl(
      'page',
      `${web.origin}/doc`,
      '--delay',
      '0',
      '--out',
      folder.path,
    );

    const [file] = printedFiles(stdout, folder.path);
    assert.ok(
      (await readFile(join(folder.path, present(file)), 'utf8')).includes(
        present(prose[0]),
      ),
    );
  });

  test('a page with no title has none in its front matter', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({ '/untitled': html('') });

    await crawl('page', `${web.origin}/untitled`, '--out', folder.path);

    const text = await readFile(
      join(folder.path, web.host, 'untitled.md'),
      'utf8',
    );
    assert.ok(text.startsWith(`---\nurl: ${web.origin}/untitled\n---\n`), text);
  });

  test('site reports each page that robots.txt refuses, linked ones too, and requests none', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/robots.txt': plain('User-agent: *\nDisallow: /docs/private\n'),
      '/docs': html('Docs', ['/docs/a', '/docs/private/b', '/blog/private']),
      '/docs/a': html('Page A', ['/docs/private/c']),
    });
    const out = join(folder.path, 'out');

    const { code, stdout } = await crawl(
      'site',
      `${web.origin}/docs`,
      '--delay',
      '0',
      '--out',
      out,
    );

    assert.equal(code, 0);
    // The crawl meets them in its own order.
    const refused = ['b', 'c'].map(
      (name) => `${web.origin}/docs/private/${name}`,
    );
    const [saved, count, first, second, ...rest] = stdout.split('\n');
    assert.equal(saved, `2 pages saved to ${out}`);
    assert.equal(count, '2 pages refused by robots.txt:');
    assert.deepEqual(
      new Set([first, second]),
      new Set(refused.map((url) => `  ${url}`)),
    );
    assert.deepEqual(rest, [`Full list: ${out}/web-crawl.json`, '']);
    const { pages } = await report(out);
    assert.deepEqual(
      new Set(
        pages.filter(({ state }) => state === 'refused').map(({ url }) => url),
      ),
      new Set(refused),
    );
    assert.deepEqual(
      web.paths().filter((path) => path.includes('private')),
      [],
    );
  });

  void test.each(['page', 'site'], (mode) =>
    test(`${mode} never requests a URL that robots.txt forbids, and reports it`, async () => {
      await using folder = await new TemporaryFiles().directory('web-crawl-');
      await using web = await serve({
        '/robots.txt': plain('User-agent: web-crawl\nDisallow: /private\n'),
        '/private': html('Private'),
      });
      const out = join(folder.path, 'out');
      const url = `${web.origin}/private`;

      const { code, stdout } = await crawl(mode, url, '--out', out);

      assert.equal(code, 1);
      assert.ok(!web.paths().includes('/private'));
      if (mode === 'page')
        assert.match(stdout, / : failed: .*robots\.txt.*disallows/);
      else
        assert.ok(
          stdout.startsWith(
            `0 pages saved\n1 page refused by robots.txt: ${url}\n`,
          ),
          stdout,
        );
    }),
  );

  test('each URL gets its own readable file inside --out', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    const long = 'ع'.repeat(200);
    const files = {
      '/docs/a': 'docs/a.md',
      '/docs/A': /^docs\/A\.[\da-f]{8}\.md$/,
      '/docs/a/': 'docs/a/index.md',
      '/docs/a?tab=1&q=x%2Fy': 'docs/a_tab=1&q=x_y.md',
      '/docs/a_tab=1&q=x_y': /^docs\/a_tab=1&q=x_y\.[\da-f]{8}\.md$/,
      '/docs/a.md/b': 'docs/a.md_/b.md',
      '/..%2F..%2Fescape': '.._.._escape.md',
      '/%5C..%5Cwindows%00': '_.._windows_.md',
      '/con': '_con.md',
      [encodeURI('/مقالات/النهر')]: 'مقالات/النهر.md',
      [encodeURI(`/${long}`)]: `${'ع'.repeat(121)}.md`,
    };
    await using web = await serve(
      Object.fromEntries(
        Object.keys(files).map((path) => [path, markdown(`# ${path}\n`)]),
      ),
    );
    const out = join(folder.path, 'nested/out');

    const { stdout } = await crawl(
      'page',
      ...Object.keys(files).map((path) => `${web.origin}${path}`),
      '--out',
      out,
    );

    const printed = printedFiles(stdout, out);
    assert.equal(printed.length, Object.keys(files).length, stdout);
    for (const [index, [path, expected]] of Object.entries(files).entries()) {
      const file = present(printed[index]);
      const name = file.slice(web.host.length + 1);
      if (typeof expected === 'string') assert.equal(name, expected);
      else assert.match(name, expected);
      assert.ok(
        (await readFile(join(out, file), 'utf8')).endsWith(`# ${path}\n`),
      );
    }
    assert.deepEqual(await readdir(folder.path), ['nested']);
    assert.deepEqual(await readdir(join(folder.path, 'nested')), ['out']);
  });

  test('page into an existing folder replaces the file of its URL and no other', async () => {
    await using web = await serve({
      '/a': markdown('# New\n'),
      '/b': markdown('# B\n'),
    });
    await using folder = await new TemporaryFiles().directory('web-crawl-', {
      files: {
        [`${web.host}/a.md`]: `---\nurl: ${web.origin}/a\n---\n\n# Old\n`,
        [`${web.host}/b.md`]: 'my notes\n',
      },
    });

    const { stdout } = await crawl(
      'page',
      `${web.origin}/a`,
      `${web.origin}/b`,
      '--out',
      folder.path,
    );

    const [a, b] = printedFiles(stdout, folder.path);
    assert.equal(a, `${web.host}/a.md`, stdout);
    assert.match(await readFile(join(folder.path, a), 'utf8'), /# New\n$/);
    assert.match(present(b), /\/b\.[\da-f]{8}\.md$/);
    assert.equal(
      await readFile(join(folder.path, web.host, 'b.md'), 'utf8'),
      'my notes\n',
    );
  });

  test('the summary and web-crawl.json tell what became of each page', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/': html('Home', ['/app', '/paper.pdf', '/missing', '/broken']),
      '/app': (_, response) => {
        response.setHeader('content-type', 'text/html');
        response.end('<!doctype html><title>App</title><div id="root"></div>');
      },
      '/paper.pdf': (_, response) => {
        response.setHeader('content-type', 'application/pdf');
        response.end('%PDF-1.7');
      },
      '/broken': (_, response) => {
        response.statusCode = 403;
        response.end();
      },
    });
    const out = join(folder.path, 'out');

    const { code, stdout } = await crawl(
      'site',
      `${web.origin}/`,
      '--out',
      out,
    );

    assert.equal(code, 0);
    assert.equal(
      stdout,
      `1 page saved to ${out}
1 page had no readable text
1 URL is not a web page: application/pdf 1
1 page gone (404 or 410)
1 page failed: ${web.origin}/broken : 403
Full list: ${out}/web-crawl.json
`,
    );
    const { pages } = await report(out);
    const byUrl = (a: { url: string }, b: { url: string }) =>
      a.url.localeCompare(b.url);
    assert.deepEqual(
      pages.toSorted(byUrl),
      [
        {
          state: 'saved',
          url: `${web.origin}/`,
          file: `${web.host}/index.md`,
          omitted: [],
          free: null,
        },
        { state: 'empty', url: `${web.origin}/app` },
        {
          state: 'other type',
          url: `${web.origin}/paper.pdf`,
          contentType: 'application/pdf',
        },
        { state: 'gone', url: `${web.origin}/missing` },
        { state: 'failed', url: `${web.origin}/broken`, reason: '403' },
      ].toSorted(byUrl),
    );
  });

  test('the summary prints ten failures and says how many more there are', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({});
    const urls = Array.from(
      { length: 12 },
      (_, index) => `${web.origin}/${index}`,
    );
    const out = join(folder.path, 'out');

    const { code, stdout } = await crawl(
      'site',
      ...urls,
      '--delay',
      '0',
      '--out',
      out,
    );

    assert.equal(code, 1);
    assert.equal(
      stdout,
      `0 pages saved
12 pages failed:
${urls
  .slice(0, 10)
  .map((url) => `  ${url} : 404\n`)
  .join('')}  2 more in the full list
Full list: ${out}/web-crawl.json
`,
    );
    assert.equal((await report(out)).pages.length, 12);
  });

  test('SIGINT in the middle of a crawl still writes the report with what was saved', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    const reached = Promise.withResolvers<IncomingMessage>();
    await using web = await serve({
      '/docs': html('Docs', ['/docs/a', '/docs/slow', '/docs/b', '/blog']),
      '/docs/a': html('Page A'),
      '/docs/slow': (request) => reached.resolve(request),
    });
    const out = join(folder.path, 'out');
    const child = execFile(process.execPath, [
      source,
      'site',
      `${web.origin}/docs`,
      '--out',
      out,
    ]);
    const end = finished(child);
    try {
      await reached.promise;

      child.kill('SIGINT');

      const { signal, stdout } = await end;
      assert.equal(signal, 'SIGINT');
      assert.equal(
        stdout,
        `Stopped before the end.
1 page saved to ${out}
3 URLs were not reached
Full list: ${out}/web-crawl.json
`,
      );
      assert.deepEqual((await report(out)).pages, [
        {
          state: 'saved',
          url: `${web.origin}/docs/a`,
          file: `${web.host}/docs/a.md`,
          omitted: [],
          free: null,
        },
        ...['/docs', '/docs/slow', '/docs/b'].map((path) => ({
          state: 'not reached',
          url: `${web.origin}${path}`,
        })),
      ]);
    } finally {
      child.kill('SIGKILL');
    }
  });

  test('a site that refuses more requests leaves no known page out of the report', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/docs': html('Docs', ['/docs/a', '/docs/b', '/docs/c', '/docs/d']),
      '/docs/a': html('Page A'),
      '/docs/b': status(429),
      '/docs/c': html('Page C'),
      '/docs/d': html('Page D'),
    });
    const out = join(folder.path, 'out');

    const { code, stdout } = await crawl(
      'site',
      `${web.origin}/docs`,
      '--delay',
      '0',
      '--out',
      out,
    );

    const { pages } = await report(out);
    const failed = present(pages.find(({ state }) => state === 'failed'));
    const reason = present(failed.reason);
    assert.match(reason, / answered 429, /);
    assert.equal(
      stdout,
      `The site refused more requests before the end.
1 page saved to ${out}
3 URLs were not reached
1 page failed: ${web.origin}/docs/b : ${reason}
Full list: ${out}/web-crawl.json
`,
    );
    assert.deepEqual(
      new Set(
        pages.map(
          ({ state, url }) => `${state} ${url.slice(web.origin.length)}`,
        ),
      ),
      new Set([
        'saved /docs/a',
        'failed /docs/b',
        'not reached /docs',
        'not reached /docs/c',
        'not reached /docs/d',
      ]),
    );
    assert.equal(code, 1);
  });

  test('a start URL that redirects out of its scope is failed with its last target', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/docs': redirect('/docs/'),
      '/docs/': redirect('/en/docs'),
      '/en/docs': html('Docs', ['/en/docs/a']),
    });
    const out = join(folder.path, 'out');

    const { code, stdout } = await crawl(
      'site',
      `${web.origin}/docs`,
      '--delay',
      '0',
      '--out',
      out,
    );

    assert.equal(
      stdout,
      `0 pages saved
1 page failed: ${web.origin}/docs : redirects to ${web.origin}/en/docs, which is outside the scope
Full list: ${out}/web-crawl.json
`,
    );
    assert.equal(code, 1);
  });

  test('two links that redirect to one page count as one saved page', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/docs/': html('Docs', ['/docs/1', '/docs/2']),
      '/docs/1': redirect('/target'),
      '/docs/2': redirect('/target'),
      '/target': html('Target'),
    });
    const out = join(folder.path, 'out');

    const { stdout } = await crawl(
      'site',
      `${web.origin}/docs/`,
      '--delay',
      '0',
      '--out',
      out,
    );

    assert.match(stdout, /^2 pages saved /);
  });

  test('a page over the limit fails, and the next page is read', async () => {
    const thread = new ExtractionThread(10_000);
    const extraction = new ThreadedExtraction('html', thread);
    const { signal } = new AbortController();
    const page = {
      url: 'https://example.com/',
      contentType: 'text/html',
      link: undefined,
    };

    await assert.rejects(
      extraction.extract({ ...page, body: slowPage }, signal),
      {
        message: 'took longer than 10 seconds to read',
      },
    );
    const article = await extraction.extract(
      {
        ...page,
        body: `<article><h1>Next</h1><p>${prose.join('</p><p>')}</p></article>`,
      },
      signal,
    );

    assert.ok(article?.markdown.includes(present(prose[0])));
  });

  test('the default scope leaves out query strings, and a start URL with one brings them in', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/docs': html('Docs', ['/docs/a', '/docs?m=1']),
      '/docs/a': html('Page A', ['/docs/a?m=1']),
      '/docs?m=1': html('Month 1', ['/docs?m=2']),
      '/docs?m=2': html('Month 2'),
      '/docs/a?m=1': html('Page A 1'),
    });

    const without = await crawl(
      'site',
      `${web.origin}/docs`,
      '--delay',
      '0',
      '--out',
      join(folder.path, 'without'),
    );
    const queries = web.paths().filter((path) => path.includes('?'));
    const within = await crawl(
      'site',
      `${web.origin}/docs?m=1`,
      '--delay',
      '0',
      '--out',
      join(folder.path, 'within'),
    );

    assert.deepEqual(queries, []);
    assert.match(without.stdout, /^2 pages saved /);
    assert.match(within.stdout, /^2 pages saved /);
  });

  test('a file name below --out is at most 900 bytes, and each long URL has its own', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    const deep = `/${'folder-of-the-docs/'.repeat(60)}`;
    const paths = [`${deep}a`, `${deep}b`, `${deep}${'x'.repeat(300)}`];
    await using web = await serve(
      Object.fromEntries(paths.map((path) => [path, markdown(`# ${path}\n`)])),
    );

    const { code, stdout } = await crawl(
      'page',
      ...paths.map((path) => `${web.origin}${path}`),
      '--delay',
      '0',
      '--out',
      folder.path,
    );

    assert.equal(code, 0);
    const files = printedFiles(stdout, folder.path);
    assert.equal(new Set(files).size, paths.length, stdout);
    for (const [index, file] of files.entries()) {
      const path = present(paths[index]);
      assert.ok(Buffer.byteLength(file) <= 900, `${file.length} bytes`);
      assert.match(file, /\.[\da-f]{8}\.md$/);
      assert.ok(
        (await readFile(join(folder.path, file), 'utf8')).endsWith(
          `# ${path}\n`,
        ),
      );
    }
  });

  test('a page that cannot be written is failed, and the next page is saved', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/a': markdown('# A\n'),
      '/b': markdown('# B\n'),
    });
    await mkdir(join(folder.path, web.host, 'a.md'), { recursive: true });

    const { code, stdout } = await crawl(
      'page',
      `${web.origin}/a`,
      `${web.origin}/b`,
      '--delay',
      '0',
      '--out',
      folder.path,
    );

    const [a, b] = printedFiles(stdout, folder.path);
    assert.match(present(a), /\/a : failed: EISDIR/);
    assert.equal(b, `${web.host}/b.md`);
    assert.equal(code, 0);
  });

  test('an --out that takes no file ends the crawl at the first page, with its summary', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/docs': html('Docs', ['/docs/a', '/docs/b', '/docs/c']),
      '/docs/a': html('Page A'),
      '/docs/b': html('Page B'),
      '/docs/c': html('Page C'),
    });
    const out = join(folder.path, 'out');
    await mkdir(out);
    await chmod(out, 0o555);

    const { code, stdout, stderr } = await crawl(
      'site',
      `${web.origin}/docs`,
      '--delay',
      '0',
      '--out',
      out,
    );

    assert.match(
      stdout,
      /^Stopped before the end\.\n0 pages saved\n3 URLs were not reached\n1 page failed: .* : EACCES/,
    );
    assert.match(stderr, /EACCES/);
    assert.equal(code, 1);
    assert.ok(!web.paths().includes('/docs/c'));
  });

  void test.each(
    [
      ['the source', source],
      ['the bundle', shipped],
    ] as const,
    ([name, program]) =>
      test(`${name} ends at a signal while it reads a slow page`, async () => {
        await using folder = await new TemporaryFiles().directory('web-crawl-');
        await using web = await serve({
          '/docs': html('Docs', ['/docs/a', '/docs/slow']),
          '/docs/a': html('Page A'),
          '/docs/slow': (_, response) => {
            response.setHeader('content-type', 'text/html');
            response.end(slowPage);
          },
        });
        const out = join(folder.path, 'out');
        const child = fork(
          program,
          ['site', `${web.origin}/docs`, '--delay', '0', '--out', out],
          { execArgv: ['--import', readingReporter], silent: true },
        );
        const end = finished(child);
        const reading = Promise.withResolvers<unknown>();
        child.on('message', (url) => {
          if (url === `${web.origin}/docs/slow`) reading.resolve(url);
        });
        try {
          await Promise.race([reading.promise, end]);

          child.kill('SIGINT');

          const { signal, stdout } = await end;
          assert.equal(signal, 'SIGINT');
          // A signal that waits for the page finds it failed, not unreached.
          assert.equal(
            stdout,
            `Stopped before the end.
1 page saved to ${out}
2 URLs were not reached
Full list: ${out}/web-crawl.json
`,
          );
        } finally {
          child.kill('SIGKILL');
        }
      }),
  );

  test('page leaves the web-crawl.json of a crawl as it is', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-', {
      files: { 'web-crawl.json': 'the list of a crawl\n' },
    });
    await using web = await serve({
      '/a': markdown('# A\n'),
      '/app': (_, response) => {
        response.setHeader('content-type', 'text/html');
        response.end('<!doctype html><title>App</title><div id="root"></div>');
      },
      '/paper.pdf': (_, response) => {
        response.setHeader('content-type', 'application/pdf');
        response.end('%PDF-1.7');
      },
    });

    const { code, stdout } = await crawl(
      'page',
      ...['/a', '/app', '/paper.pdf', '/missing'].map(
        (path) => `${web.origin}${path}`,
      ),
      '--delay',
      '0',
      '--out',
      folder.path,
    );

    assert.equal(
      stdout,
      `${web.origin}/a : ${folder.path}/${web.host}/a.md
${web.origin}/app : no readable text
${web.origin}/paper.pdf : not a web page: application/pdf
${web.origin}/missing : failed: 404
`,
    );
    assert.equal(code, 0);
    assert.equal(
      await readFile(join(folder.path, 'web-crawl.json'), 'utf8'),
      'the list of a crawl\n',
    );
  });

  void test.each(
    [
      ['page', 'file'],
      ['site', 'file'],
      ['page', 'file/below'],
      ['site', 'file/below'],
    ] as const,
    ([mode, out]) =>
      test(`${mode} refuses --out ${out} where file is a file, before the first request`, async () => {
        await using folder = await new TemporaryFiles().directory(
          'web-crawl-',
          { files: { file: 'mine' } },
        );
        await using web = await serve({ '/': html('Home') });

        const { code, stderr } = await crawl(
          mode,
          `${web.origin}/`,
          '--out',
          join(folder.path, out),
        );

        assert.equal(code, 2);
        assert.match(stderr, /is not a folder\n\nUsage:\n/);
        assert.deepEqual(web.paths(), []);
      }),
  );

  test('a sitemap that fails is not a failed page', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/robots.txt': (request, response) => {
        const host = present(request.headers.host);
        plain(`Sitemap: http://${host}/map.xml\n`)(request, response);
      },
      '/map.xml': status(500),
      '/docs': html('Docs'),
    });
    const out = join(folder.path, 'out');

    const { code, stdout } = await crawl(
      'site',
      `${web.origin}/docs`,
      '--delay',
      '0',
      '--out',
      out,
    );

    assert.equal(
      stdout,
      `1 page saved to ${out}
1 list of pages could not be read, so pages may be missing: ${web.origin}/map.xml : 500
Full list: ${out}/web-crawl.json
`,
    );
    assert.equal(code, 0);
  });

  test('site refuses a folder that is not empty', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-', {
      files: { 'notes.txt': 'mine' },
    });
    await using web = await serve({ '/': html('Home') });

    const { code, stderr } = await crawl(
      'site',
      `${web.origin}/`,
      '--out',
      folder.path,
    );

    assert.equal(code, 2);
    assert.match(stderr, /is not empty/);
    assert.deepEqual(web.paths(), []);
    assert.deepEqual(await readdir(folder.path), ['notes.txt']);
  });

  void test.each(
    [
      ['no subcommand', []],
      ['an unknown subcommand', ['crawl', 'https://example.com', '--out', 'x']],
      ['no URL', ['page', '--out', 'x']],
      ['no --out', ['page', 'https://example.com']],
      ['an empty --out', ['page', 'https://example.com', '--out', '']],
      ['a URL that is not http', ['page', 'ftp://example.com', '--out', 'x']],
      [
        '--include with page',
        [
          'page',
          'https://example.com',
          '--include',
          'https://example.com/*',
          '--out',
          'x',
        ],
      ],
      [
        'a negative --delay',
        ['page', 'https://example.com', '--delay=-1', '--out', 'x'],
      ],
      [
        'a --delay that is not a number',
        ['page', 'https://example.com', '--delay', 'fast', '--out', 'x'],
      ],
      [
        '--include on an origin that no start URL has',
        [
          'site',
          'https://docs.invalid',
          '--include',
          'https://guide.invalid/*',
          '--out',
          'x',
        ],
      ],
      [
        'a relative --include',
        ['site', 'https://example.com', '--include', '/docs/*', '--out', 'x'],
      ],
    ] as const,
    ([name, args]) =>
      test(`${name} is wrong usage: exit 2 with the usage text`, async () => {
        const { code, stdout, stderr } = await crawl(...args);

        assert.equal(code, 2);
        assert.equal(stdout, '');
        assert.match(stderr, /\n\nUsage:\n/);
      }),
  );

  test('the bundle runs alone, from a folder with no node_modules', async () => {
    await using folder = await new TemporaryFiles().directory('web-crawl-');
    await using web = await serve({
      '/docs': html('Docs', ['/docs/a']),
      '/docs/a': markdown('# Page A\n'),
    });
    const bundle = join(folder.path, 'web-crawl.mjs');
    await cp(shipped, bundle);
    const out = join(folder.path, 'out');

    const { code, stderr } = await finished(
      execFile(
        process.execPath,
        [bundle, 'site', `${web.origin}/docs`, '--out', out],
        { cwd: folder.path },
      ),
    );

    assert.equal(stderr, '');
    assert.equal(code, 0);
    assert.deepEqual(await readdir(join(out, web.host), { recursive: true }), [
      'docs',
      'docs.md',
      'docs/a.md',
    ]);
  });
});
