# The latest Node.js and TypeScript features

Use the primitive the current Node.js LTS and TypeScript ship, not a legacy idiom or a polyfill. The platform's version is tested, maintained and known to every reader.

## Incorrect

```ts
import chalk from 'chalk';
import 'dotenv/config';
import glob from 'glob';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>(
    (res, rej) => ((resolve = res), (reject = rej)),
  );
  return { promise, resolve, reject };
}

const files = glob.sync('src/**/*.ts');
const snapshot = JSON.parse(JSON.stringify(state));
main().then(() => console.log(chalk.green('done')));
```

## Correct

```ts
// run with: node --env-file=.env src/main.ts
import { glob } from 'node:fs/promises';
import { styleText } from 'node:util';

const { promise, resolve, reject } = Promise.withResolvers<Result>();
const files = await Array.fromAsync(glob('src/**/*.ts'));
const snapshot = structuredClone(state);

await using db = await openDatabase(process.env.CONNECTION_STRING!);
await main(db);
console.log(styleText('green', 'done'));
```

## Looks like a break but is not

```jsonc
// packages/browser-sdk/package.json
{ "engines": { "node": ">=20.0.0" }, "browser": "./dist/index.js" }
```

A package whose declared engine range or target runtime does not have the feature yet (here, `fs.glob` needs Node 22) keeps the older form. The rule follows the runtime the code ships to, not the newest Node on the author's machine.
