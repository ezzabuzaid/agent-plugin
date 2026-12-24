// The plugin installs from git, with no node_modules, so the skill ships automations.ts and its
// dependencies as one file. ../references/RULINGS.md says why.
import {
  REQUIRE_SHIM,
  bundleCommand,
  bundleOptions,
} from '@agent-plugin/coding-bundle';

// yaml, plist and @xmldom/xmldom are CommonJS and require Node built-ins.
export const options = bundleOptions(
  {
    root: import.meta.dirname,
    entry: new URL('./automations.ts', import.meta.url).pathname,
    outfile: new URL('./dist/automations.mjs', import.meta.url).pathname,
  },
  [REQUIRE_SHIM],
);

if (import.meta.main) await bundleCommand(options);
