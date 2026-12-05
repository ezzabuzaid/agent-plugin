// The plugin installs from git, with no node_modules, so the skill ships src/mutate.mjs and its
// dependencies as one file, at the path its callers run. mutant-hook.mjs stays its own file:
// mutate.mjs loads it into other processes by its URL, and it imports only Node built-ins.
import { readFileSync } from 'node:fs';

import { bundleOptions, writeBundle } from '@agent-plugin/coding-bundle';

const entry = new URL('scripts/src/mutate.mjs', import.meta.url);

// The source's header comment is the script's contract, which callers read at the top of the
// file they run; esbuild drops comments, so the banner carries it.
const lines = readFileSync(entry, 'utf8').split('\n');
const header = lines.slice(
  1,
  lines.findIndex((line, index) => index > 0 && !line.startsWith('//')),
);

export const options = bundleOptions(
  {
    // The project root, where nx runs the build and its staleness test.
    root: new URL('.', import.meta.url).pathname,
    entry: entry.pathname,
    outfile: new URL('scripts/mutate.mjs', import.meta.url).pathname,
  },
  [
    ...header,
    '//',
    '// Built from src/mutate.mjs by build.mjs: edit the source, then run `npm run build`.',
  ],
);

if (import.meta.main) await writeBundle(options);
