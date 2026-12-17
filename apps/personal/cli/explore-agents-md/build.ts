// The personal plugin installs from git with no node_modules, so `explore-agents-md` (bin/explore-agents-md)
// runs from a committed bundle: dist/cli.mjs is src/cli.ts with its packages inside. None of them loads
// native files, so nothing stays out. serve reads src/explorer.html, which the plugin ships as it is.
import {
  REQUIRE_SHIM,
  bundleOptions,
  writeBundle,
} from '@agent-plugin/coding-bundle';

// yaml, inside @deepagents/trajectory, is CommonJS and requires Node built-ins.
export const options = bundleOptions(
  {
    root: import.meta.dirname,
    entry: new URL('src/cli.ts', import.meta.url).pathname,
    outfile: new URL('dist/cli.mjs', import.meta.url).pathname,
  },
  [REQUIRE_SHIM],
);

if (import.meta.main) await writeBundle(options);
