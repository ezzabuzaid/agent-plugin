// The plugin installs from git, with no node_modules, so coding:researcher's hook and check
// script ship as bundle/, with the chunks they share.
import {
  REQUIRE_SHIM,
  bundleOptions,
  writeBundle,
} from '@agent-plugin/coding-bundle';

// yaml, inside @deepagents/experimental, is CommonJS and requires Node built-ins.
export const options = bundleOptions(
  {
    root: import.meta.dirname,
    entries: [
      'hook.ts',
      'implementer/check-report.ts',
      'researcher/check-report.ts',
      'reviewer/check-report.ts',
    ].map((name) => new URL(`./src/${name}`, import.meta.url).pathname),
    outdir: new URL('./bundle', import.meta.url).pathname,
  },
  [
    '// Built from src/ by npm run build (bundle/): edit the source, then rebuild.',
    REQUIRE_SHIM,
  ],
);

if (import.meta.main) await writeBundle(options);
