# A maintained tool before hand-written code

Use a maintained dependency, the framework's own feature or a standard tool before writing your own. Code you write is code you own, test and patch. Install size is no argument on the server.

## Incorrect

```ts
// src/cli.ts — a hand-rolled argument parser
const args: Record<string, string | boolean> = {};
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (arg.startsWith('--')) {
    const [key, value] = arg.slice(2).split('=');
    args[key] =
      value ??
      (process.argv[i + 1]?.startsWith('--') ? true : process.argv[++i]);
  }
}
const port = Number(args.port ?? 3000);
```

## Correct

```ts
// src/cli.ts
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '3000' },
    verbose: { type: 'boolean', short: 'v' },
  },
});
const port = Number(values.port);
```

The same goes for retries (`p-retry`), date math (`Temporal` or `date-fns`), schema checks (`zod`), and a framework's own router, cache or validation instead of a hand-written one.

## Looks like a break but is not

```ts
// packages/single-flight/src/key.ts
const keyOf = (parts: readonly string[]) => parts.join('\u0000');
```

A one-line helper in a package with a deliberately small dependency profile stays hand-written: a little copying is better than a little dependency. So does glue that no library owns, such as mapping one domain type to another.
