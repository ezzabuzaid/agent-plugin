// The plugin installs from git, with no node_modules, so the skill ships the scripts SKILL.md
// runs as scripts/dist, with their dependencies and the chunks they share.
import { readFileSync } from 'node:fs';

import {
  REQUIRE_SHIM,
  bundleCommand,
  bundleOptions,
} from '@agent-plugin/coding-bundle';

const entries = ['inventory', 'surface', 'probe', 'rules'].map(
  (name) => new URL(`scripts/src/${name}.mjs`, import.meta.url).pathname,
);

// The source's header comment is the script's contract, which callers read at the top of the
// file they run; esbuild drops comments, so the entry's banner carries it.
function header(entry: string): string[] {
  const lines = readFileSync(entry, 'utf8').split('\n');
  return lines.slice(
    0,
    lines.findIndex((line) => !line.startsWith('//')),
  );
}

// Inside get-node, CommonJS packages require Node built-ins.
const options = bundleOptions(
  {
    // The project root, where nx runs the build and its staleness check.
    root: import.meta.dirname,
    entries,
    outdir: new URL('scripts/dist', import.meta.url).pathname,
    entryBanners: Object.fromEntries(
      entries.map((entry) => [entry, [...header(entry), '//']]),
    ),
  },
  [
    '// Built from scripts/src by build.ts: edit the source, then run `npm run build`.',
    REQUIRE_SHIM,
  ],
);

if (import.meta.main) await bundleCommand(options);
