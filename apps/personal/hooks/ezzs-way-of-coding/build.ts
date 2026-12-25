// Claude Code runs this hook on every tool call of every session, so it runs
// from bundle/, committed, and reads no node_modules: a root npm install that
// changes @deepagents cannot break it (#7099). @agent-plugin/ezzs-way-rules loads
// each rule module with its own import() (#5777); splitting keeps each one its own chunk.
import {
  REQUIRE_SHIM,
  bundleCommand,
  bundleOptions,
} from '@agent-plugin/coding-bundle';

// yaml, inside @deepagents/experimental, is CommonJS and requires Node built-ins.
export const options = bundleOptions(
  {
    root: import.meta.dirname,
    entries: [new URL('./hook.ts', import.meta.url).pathname],
    outdir: new URL('./bundle', import.meta.url).pathname,
  },
  [
    '// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.',
    REQUIRE_SHIM,
  ],
);

if (import.meta.main) await bundleCommand(options);
