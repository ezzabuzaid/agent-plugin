# Evlog Filesystem Drain

Read this reference only when the repository already uses Evlog or the user
explicitly selected Evlog.

## Inspect first

Verify the installed Evlog version, `evlog/fs` export, logger initialization,
framework integration, existing drains, and application call sites. Do not add
Evlog merely to implement local process capture.

Evlog's filesystem drain covers structured events emitted through Evlog. It
does not capture compiler output, Vite startup failures, arbitrary
`console.error`, native subprocess output, or crashes before Evlog initializes.

## Use the existing integration owner

Import the bundled drain:

```ts
import { createFsDrain } from 'evlog/fs';
```

Wire it through the framework's existing drain option or hook. Follow the
installed types and nearby integration; common shapes include:

```ts
initLogger({
  drain: createFsDrain(),
});
```

```ts
app.use(evlog({ drain: createFsDrain() }));
```

```ts
nitroApp.hooks.hook('evlog:drain', createFsDrain());
```

Do not introduce a second logger initializer or parallel event model.

## Storage choices

The standard drain writes NDJSON, normally under `.evlog/logs/`, with one file
per day. Useful options include:

```ts
createFsDrain({
  dir: '.evlog/logs',
  maxFiles: 7,
  maxSizePerFile: 10 * 1024 * 1024,
  pretty: false,
});
```

- Keep `pretty: false` for one JSON object per line and reliable agent parsing.
- Let the user choose retention. Do not invent production retention policy.
- Use service subdirectories only when multiple writers make one directory
  ambiguous.
- Confirm the generated or repository `.gitignore` actually covers the chosen
  directory.

If a network drain already exists, preserve it and fan out through the existing
pipeline pattern. Check whether the pipeline requires an explicit shutdown
flush.

## Browser logs and duplication

Inspect whether Evlog client transport is enabled. If it already sends browser
events to the server drain, forwarding all browser `console.*` calls through
Vite can duplicate deliberate Evlog client messages. Prefer:

- Evlog for intentional structured client events.
- Vite forwarding for uncaught browser failures and third-party console output.

## Verification

Trigger one real application event, locate the newest NDJSON file, parse it,
and verify service, level, timestamp, request or operation identity, and error
context. Confirm sensitive values are absent.

Official reference:
<https://www.evlog.dev/integrate/adapters/self-hosted/fs>

