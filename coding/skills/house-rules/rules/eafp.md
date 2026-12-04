# EAFP: try, then handle the expected failure

When the real operation is cheap to try, try it and handle its failure, instead of first checking whether it will succeed. A check answers a different question than the operation, and state can change between the check and the act. Make the trial harmless, catch only the expected failures by their specific codes, and let every other error propagate.

## Incorrect

```ts
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

async function loadConfig(path: string): Promise<Config | undefined> {
  if (!existsSync(path)) return undefined; // the file can vanish after this line
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return undefined; // also swallows EACCES and broken JSON
  }
}
```

## Correct

```ts
import { readFile } from 'node:fs/promises';

async function loadConfig(path: string): Promise<Config | undefined> {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (Error.isError(error) && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
  }
}
```

The same holds for a database: a zero-row `SELECT TOP (0) * FROM dbo.Orders` proves the view can be read, where a permission query does not resolve ownership chains. Catch SQL Server errors 229 and 4413 only.

## Looks like a break but is not

```ts
// Predicting check: sending is not harmless to try, and a half-sent batch cannot be rolled back.
if (recipients.length > quota.remaining) throw new QuotaExceeded(quota);
await mailer.sendBatch(recipients, message);
```

The trial would change state, so the check stays, with the comment saying why.
