// The plugin installs from git, with no node_modules, so the skill ships scripts/src/probe.mjs
// and its dependencies as one file, at the path SKILL.md runs. The other scripts import only
// Node built-ins and ship as they are.
import { readFileSync } from 'node:fs';

import { bundleOptions, writeBundle } from '@agent-plugin/coding-bundle';

const entry = new URL('scripts/src/probe.mjs', import.meta.url);

// The source's header comment is the script's contract, which callers read at the top of the
// file they run; esbuild drops comments, so the banner carries it.
const lines = readFileSync(entry, 'utf8').split('\n');
const header = lines.slice(
  0,
  lines.findIndex((line) => !line.startsWith('//')),
);

export const options = bundleOptions(
  {
    // The project root, where nx runs the build and its staleness test.
    root: import.meta.dirname,
    entry: entry.pathname,
    outfile: new URL('scripts/dist/probe.mjs', import.meta.url).pathname,
  },
  [
    ...header,
    '//',
    '// Built from src/probe.mjs by build.ts: edit the source, then run `npm run build`.',
  ],
);

if (import.meta.main) await writeBundle(options);
