import { parseArgs } from 'node:util';

export const usage = `Usage:
  web-crawl.mjs page <url...> [--delay <seconds>] --out <dir>
  web-crawl.mjs site <url...> [--include <URLPattern>...] [--delay <seconds>] --out <dir>`;

/** The command line, or the --out folder it names, cannot be used. */
export class UsageError extends Error {
  override readonly name = 'UsageError';
}

type Urls = readonly [string, ...string[]];
type Shared = {
  readonly start: Urls;
  readonly out: string;
  readonly delay: number | undefined;
};

export type SiteCommand = Shared & {
  readonly mode: 'site';
  readonly include: Urls;
};
export type Command = (Shared & { readonly mode: 'page' }) | SiteCommand;

const shared = {
  out: { type: 'string' },
  delay: { type: 'string' },
} as const;

export function parseCommand([mode, ...args]: readonly string[]): Command {
  switch (mode) {
    case 'page': {
      const { values, positionals } = parsed(() =>
        parseArgs({
          args,
          allowPositionals: true,
          options: shared,
        }),
      );
      return {
        mode,
        start: urls(positionals),
        out: folder(values.out),
        delay: seconds(values.delay),
      };
    }
    case 'site': {
      const { values, positionals } = parsed(() =>
        parseArgs({
          args,
          allowPositionals: true,
          options: {
            ...shared,
            include: { type: 'string', multiple: true },
          },
        }),
      );
      const start = urls(positionals);
      const [first, ...rest] = values.include ?? start.flatMap(below);
      if (first === undefined) throw new UsageError('--include has no pattern');
      return {
        mode,
        start,
        include: [first, ...rest],
        out: folder(values.out),
        delay: seconds(values.delay),
      };
    }
    default:
      throw new UsageError(
        mode === undefined ? 'No subcommand' : `Unknown subcommand: ${mode}`,
      );
  }
}

/** The patterns of --include, each on the origin of a start URL: the crawler follows links on no other. */
export function scope({
  start,
  include: [first, ...rest],
}: SiteCommand): readonly [URLPattern, ...URLPattern[]] {
  const parse = (text: string) => {
    let pattern: URLPattern;
    try {
      pattern = new URLPattern(text);
    } catch (cause) {
      throw new UsageError(`Not an absolute URLPattern: ${text}`, { cause });
    }
    const { protocol, hostname, port } = pattern;
    const origins = new URLPattern({ protocol, hostname, port });
    if (!start.some((url) => origins.test(url)))
      throw new UsageError(
        `No start URL is on the origin of --include ${text}: give that origin its own start URL`,
      );
    return pattern;
  };
  return [parse(first), ...rest.map(parse)];
}

// parseArgs marks each of its own errors with an ERR_PARSE_ARGS_ code.
function parsed<T>(parse: () => T): T {
  try {
    return parse();
  } catch (cause) {
    if (
      Error.isError(cause) &&
      'code' in cause &&
      String(cause.code).startsWith('ERR_PARSE_ARGS_')
    )
      throw new UsageError(cause.message, { cause });
    throw cause;
  }
}

function folder(out: string | undefined): string {
  if (out === undefined || out === '')
    throw new UsageError('--out is required');
  return out;
}

function seconds(delay: string | undefined): number | undefined {
  if (delay === undefined) return undefined;
  // Number('') is 0.
  const value = delay.trim() === '' ? Number.NaN : Number(delay);
  if (!Number.isFinite(value) || value < 0)
    throw new UsageError(`Not a number of seconds: ${delay}`);
  return value;
}

function urls(values: readonly string[]): Urls {
  const [first, ...rest] = new Set(
    values.map((value) => {
      const url = URL.parse(value);
      if (url === null || !['http:', 'https:'].includes(url.protocol))
        throw new UsageError(`Not an http(s) URL: ${value}`);
      url.hash = '';
      return url.href;
    }),
  );
  if (first === undefined) throw new UsageError('No URL');
  return [first, ...rest];
}

// The URL's own path and everything below it, on its origin. Without a query
// string in the start URL, none is in the scope: calendars and sort orders link
// each other with no end, so Nutch leaves out each URL with a ? by default.
function below(start: string): string[] {
  const { origin, pathname, search } = new URL(start);
  const path = `${origin}${pathname.replace(/[\\:*+?(){}]/g, String.raw`\$&`)}`;
  const query = search === '' ? String.raw`\?` : '';
  return path.endsWith('/')
    ? [`${path}*${query}`]
    : [`${path}${query}`, `${path}/*${query}`];
}
