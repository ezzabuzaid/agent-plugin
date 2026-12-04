# No backward compatibility

When an API, a name or a data shape changes, break it and migrate every caller and every stored record in the same change. No aliases, shims, fallbacks or deprecated paths.

## Incorrect

```ts
// packages/context/src/store.ts
export function createContextStore(options: StoreOptions): ContextStore {
  // Read the new key first, then the old one, so existing configs keep working.
  const url =
    options.connectionString ?? options.postgresUrl ?? process.env.POSTGRES_URL;
  return new PostgresContextStore(url);
}

/** @deprecated Use createContextStore. */
export const createStore = createContextStore;
```

## Correct

```ts
// packages/context/src/store.ts
export function createContextStore(options: {
  connectionString: string;
}): ContextStore {
  return new PostgresContextStore(options.connectionString);
}
```

```ts
// apps/harness/src/main.ts (migrated in the same change)
const store = createContextStore({
  connectionString: process.env.CONNECTION_STRING!,
});
```

Every caller of `createStore` and every reader of `postgresUrl` is updated in the same change, and the old names are gone.

## Looks like a break but is not

```ts
// migrations/0007-split-name.ts — runs once, then the old column is dropped
await sql`UPDATE contacts SET first_name = split_part(name, ' ', 1), last_name = split_part(name, ' ', 2)`;
await sql`ALTER TABLE contacts DROP COLUMN name`;
```

A one-shot migration moves stored data to the new shape and leaves one path. That is the migration the rule asks for, not a fallback. A version switch at a boundary the repo does not control (a third-party server's protocol) is also not a shim.
