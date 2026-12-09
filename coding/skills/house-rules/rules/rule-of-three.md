# Rule of Three

The first time, write it inline. The second time, duplicate it and record the copy. The third time, extract it. The count says when, never the shape: the shared code is designed from the building blocks and best practice of the leading tools, every copy is forced onto that design (a copy's quirks change, they do not become parameters), and knowledge that differs in kind stays with each consumer. Count places that hold the same knowledge, not lines that look alike.

## Incorrect

The first caller of a retry helper ships it as a generic, configurable utility.

```ts
// packages/sync/src/retry.ts — one caller today
export interface RetryOptions<T> {
  attempts?: number;
  backoff?: 'linear' | 'exponential';
  shouldRetry?: (error: unknown, result?: T) => boolean;
  onRetry?: (attempt: number) => void; // "for later"
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions<T> = {},
): Promise<T> {
  // ...
}

// packages/sync/src/pull.ts
const rows = await withRetry(() => fetchRows(cursor), { attempts: 3 });
```

## Correct

Strike 1 stays inline. At strike 2 the copy carries a ledger.

```ts
// packages/sync/src/pull.ts
import { setTimeout } from 'node:timers/promises';

let rows: Row[];
for (let attempt = 1; ; attempt++) {
  try {
    rows = await fetchRows(cursor);
    break;
  } catch (error) {
    if (attempt === 3) throw error;
    await setTimeout(attempt * 500);
  }
}
```

```md
<!-- packages/push/docs/copied-from-sync.md -->

Source: packages/sync/src/pull.ts (retry loop). Copy: packages/push/src/push.ts.
Changed: retries only on HTTP 429. Mirror every fix in both copies.
Tracked: extract when a third consumer appears.
```

## Looks like a break but is not

Two `parseDate` functions, one for a bank's CSV export (`dd/MM/yyyy`, local time) and one for an API (ISO, UTC). They read alike, but each follows its own source's format and changes when that source changes. They encode different knowledge, so they are not copies and must not be merged.
