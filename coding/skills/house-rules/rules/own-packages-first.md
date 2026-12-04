# Ezz's own packages first

Before building, list Ezz's own packages (zukhruf, deepagents, elt, sdk-it) and use what they offer. When one of them has a gap or a bug, report it with evidence in the owning repo and fix it there, never around it in the host.

## Incorrect

The host re-implements what a package does, and patches around a package bug locally.

```ts
// apps/harness/src/lock.ts
// zukhruf's mutex looked slow in one benchmark, so the host keeps its own lock.
export class Lock {
  #tail = Promise.resolve();
  async run<T>(fn: () => Promise<T>): Promise<T> {
    const previous = this.#tail;
    const { promise, resolve } = Promise.withResolvers<void>();
    this.#tail = promise;
    await previous;
    try {
      return await fn();
    } finally {
      resolve();
    }
  }
}
```

## Correct

```ts
// apps/harness/src/main.ts
import { Mutex } from '@zukhruf/mutex';
import { MemoryStore } from '@zukhruf/mutex/memory';

const mutex = new Mutex(new MemoryStore());
await mutex.acquire('trace', () => writeTrace(trace), { signal });
```

The slow benchmark is reproduced in zukhruf, fixed there and released; the host bumps to the fixed version.

## Looks like a break but is not

The host needs to parse an RSS feed. None of Ezz's packages parse feeds, so the host takes a maintained third-party parser. The rule asks you to check his packages first, not to force one onto a need it does not cover.
