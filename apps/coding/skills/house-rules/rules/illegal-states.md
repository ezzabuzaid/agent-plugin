# Make illegal states unrepresentable

Shape types so that a value that makes no sense cannot be built. Split a type that holds filler into one type per concept. Route by type, not by an accident of data. Narrow each parameter to the type that can do the job. Use a discriminated union, not a boolean flag with flag-only fields.

## Incorrect

A view has no primary key and no change tracking, so those fields hold filler, and the reader routes on an empty list.

```ts
interface SqlServerSource {
  name: string;
  isView: boolean;
  primaryKey: string[]; // [] for views
  changeTracking: 'on' | 'off'; // 'off' for views
}

async function read(source: SqlServerSource) {
  if (source.primaryKey.length === 0) return readFull(source);
  return readIncremental(source); // runs for a table that lost its key
}
```

## Correct

```ts
interface SqlServerTable {
  kind: 'table';
  name: string;
  primaryKey: [string, ...string[]];
  changeTracking: boolean;
}

interface SqlServerView {
  kind: 'view';
  name: string;
}

type SqlServerSource = SqlServerTable | SqlServerView;

async function read(source: SqlServerSource) {
  return source.kind === 'view' ? readFull(source) : readIncremental(source);
}

async function readIncremental(table: SqlServerTable) {
  /* ... */
}
```

## Looks like a break but is not

`interface Contact { name: string; phone?: string }`. A contact with no phone is a real state that every contact can be in, not filler for a different concept. Splitting it into `ContactWithPhone` and `ContactWithoutPhone` adds types and no safety.
