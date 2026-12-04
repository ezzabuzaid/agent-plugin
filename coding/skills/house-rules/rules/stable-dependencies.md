# Stable Dependencies Principle

Depend in the direction of stability. A package many hosts use is stable; a host is volatile. A host decision (when to warm up, what to skip) is met with the package's existing API, and the host adapts its own lifecycle. Before changing a package API, ask: would the package need this if no host existed?

## Incorrect

The CLI wants lazy warm-up, so the shared package grows an option only the CLI uses.

```ts
// packages/vision/src/pool.ts
export interface PoolOptions {
  size: number;
  /** The CLI starts helpers on first use. */
  lazy?: boolean;
}

export function createPool(options: PoolOptions): Pool {
  const pool = new Pool(options.size);
  if (!options.lazy) pool.warmUp();
  return pool;
}

// apps/cli/src/main.ts
const pool = createPool({ size: 4, lazy: true });
```

## Correct

The host decides when to build the package object; the package stays as it is.

```ts
// apps/cli/src/main.ts
let pool: Pool | undefined;

function getPool(): Pool {
  pool ??= createPool({ size: 4 });
  return pool;
}

command('scan', async (path) => {
  await getPool().run(path);
});
```

## Looks like a break but is not

The package adds a `LeaderFirst` start mode because each helper binary compiles its models once and the others must wait for that. That is a fact about the package's own domain: it would need the mode with no host at all. When a package truly cannot serve a host, saying so as a named package gap, with precedent from the package's domain, is also fine.
