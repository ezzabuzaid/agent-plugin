// Claude Code runs this hook at every SessionStart, so it runs from bundle/,
// committed, and reads no node_modules: a root npm install cannot break it (#7099).
import { bundleOptions, writeBundle } from '@agent-plugin/coding-bundle';

export const options = bundleOptions(
  {
    root: import.meta.dirname,
    entry: new URL('./memory-sync.ts', import.meta.url).pathname,
    outfile: new URL('./bundle/memory-sync.mjs', import.meta.url).pathname,
  },
  [
    '// Built from memory-sync.ts by npm run build (bundle/): edit the source, then rebuild.',
  ],
);

if (import.meta.main) await writeBundle(options);
