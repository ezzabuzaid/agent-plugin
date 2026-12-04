# A decision serves UX, DX and AX together

Choose the option that improves the user experience, the developer experience and the agent experience at once. Agents read output, exit codes and errors; people read the same surfaces. A win for one reader paid for by another is a cost moved, not removed.

## Incorrect

A CLI that is pleasant for a person and opaque to an agent or a script.

```ts
try {
  await deploy(target);
  console.log('🚀 All done! Your app is live.');
} catch (error) {
  console.log(`😢 Oops, something went wrong: ${String(error)}`);
  // exits 0, so CI and agents think it succeeded
}
```

## Correct

```ts
import { styleText } from 'node:util';

try {
  const { url } = await deploy(target);
  console.log(styleText('green', `Deployed ${target} to ${url}`));
} catch (error) {
  console.error(
    styleText('red', `Deploy of ${target} failed: ${(error as Error).message}`),
  );
  process.exitCode = 1;
}
```

One message serves all three readers: a person sees a clear status, a developer gets the target and the cause, an agent gets an exit code and a line it can parse.

## Looks like a break but is not

A command adds `--json` for agents and keeps human-readable text as the default, and the change says why one format could not serve both (a table for people, a stable schema for tools). A trade-off that is named, with the reason no single option served all three, is a decision, not a break.
