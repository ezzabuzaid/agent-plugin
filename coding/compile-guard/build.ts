// Claude Code runs this hook at every Stop and SubagentStop, so it runs from
// bundle/, committed, and reads no node_modules: a root npm install that
// changes @deepagents/trajectory cannot break it (#7099).
import {
  REQUIRE_SHIM,
  bundleOptions,
  writeBundle,
} from '@agent-plugin/coding-bundle';

// yaml, inside @deepagents/trajectory, is CommonJS and requires Node built-ins.
export const options = bundleOptions(
  {
    root: import.meta.dirname,
    entry: new URL('./compile-guard.ts', import.meta.url).pathname,
    outfile: new URL('./bundle/compile-guard.mjs', import.meta.url).pathname,
  },
  [
    '// Built from compile-guard.ts by npm run build (bundle/): edit the source, then rebuild.',
    REQUIRE_SHIM,
  ],
);

if (import.meta.main) await writeBundle(options);
