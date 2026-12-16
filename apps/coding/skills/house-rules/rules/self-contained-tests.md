# Self-contained tests, no lifecycle hooks

No `before`, `after`, `beforeEach`, `afterEach`, and no `t.before`/`t.after` on the test context. Each test arranges its own state inline, acts, and asserts. Teardown runs in a per-test `try`/`finally`, or with `using`/`await using` when the resource has a disposer.

## Incorrect

```ts
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

let server: TestServer;

beforeEach(async () => {
  server = await startServer({ seed: 'orders' });
});

afterEach(async () => {
  await server.stop();
});

test('lists orders for a customer', async () => {
  const response = await fetch(`${server.url}/customers/7/orders`);
  assert.equal(response.status, 200);
});
```

## Correct

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('lists orders for a customer', async () => {
  await using server = await startServer({ seed: 'orders' });

  const response = await fetch(`${server.url}/customers/7/orders`);

  assert.equal(response.status, 200);
});
```

`startServer` returns an object with `[Symbol.asyncDispose]`, so the server stops even when an assertion throws. Without a disposer, use `try { ... } finally { await server.stop(); }`.

## Looks like a break but is not

```ts
const ORDER_FIXTURE = { id: 'o-1', customerId: 7, total: 120 } as const;

function makeOrder(overrides: Partial<Order> = {}): Order {
  return { ...ORDER_FIXTURE, ...overrides };
}
```

A frozen constant and a factory that each test calls in its own arrange step share no mutable state and run nothing implicitly. That is not a lifecycle hook.
