// The plugin installs from git, with no node_modules, so the skill ships src/main.ts and its
// dependencies as one file.
import {
  REQUIRE_SHIM,
  bundleOptions,
  writeBundle,
} from '@agent-plugin/coding-bundle';

// @alwaysmeticulous/agent-traces, under @deepagents/trajectory, is CommonJS and requires Node
// built-ins.
export const options = bundleOptions(
  {
    root: import.meta.dirname,
    entry: new URL('./src/main.ts', import.meta.url).pathname,
    outfile: new URL('./dist/update-docs.mjs', import.meta.url).pathname,
  },
  [REQUIRE_SHIM],
);

if (import.meta.main) await writeBundle(options);
