// The plugin installs from git, with no node_modules, so the skill ships src/mutate.mjs and its
// dependencies as one file, at the path its callers run. Copied from
// coding/skills/automations/scripts/build.ts. mutant-hook.mjs stays its own file: mutate.mjs
// loads it into other processes by its URL, and it imports only Node built-ins.
import { readFileSync } from 'node:fs';

import { build } from 'esbuild';

const entry = new URL('src/mutate.mjs', import.meta.url);

// The source's header comment is the script's contract, which callers read at the top of the
// file they run; esbuild drops comments, so the banner carries it.
const lines = readFileSync(entry, 'utf8').split('\n');
const header = lines.slice(
  1,
  lines.findIndex((line, index) => index > 0 && !line.startsWith('//')),
);

/** @satisfies {import('esbuild').BuildOptions} */
export const options = {
  entryPoints: [entry.pathname],
  outfile: new URL('mutate.mjs', import.meta.url).pathname,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node26',
  banner: {
    js: [
      ...header,
      '//',
      '// Built from src/mutate.mjs by build.mjs: edit the source, then run `npm run build`.',
    ].join('\n'),
  },
  logLevel: 'warning',
};

if (import.meta.main) await build(options);
