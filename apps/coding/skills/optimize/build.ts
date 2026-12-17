// The plugin installs from git, with no node_modules, so the skill ships time.ts, sweep.ts,
// compare.ts and score.ts with their packages bundled in, at scripts/dist/<name>.mjs, the paths SKILL.md runs.
// scripts/experiment.ts stays a source file: an experiment imports only its types, which Node erases.
import {
  REQUIRE_SHIM,
  bundleOptions,
  writeBundle,
} from '@agent-plugin/coding-bundle';

// Since @zukhruf 0.8.603 a CommonJS package in the bundle requires Node built-ins (tty).
export const options = {
  ...bundleOptions(
    {
      // The project root, where nx runs the build and its staleness test.
      root: import.meta.dirname,
      entries: ['time', 'sweep', 'compare', 'score'].map(
        (name) => new URL(`scripts/${name}.ts`, import.meta.url).pathname,
      ),
      outdir: new URL('scripts/dist', import.meta.url).pathname,
    },
    [REQUIRE_SHIM],
  ),
  // jsonc-parser (of @zukhruf/python, of @zukhruf/evals) has a UMD `main` that requires
  // its own files at run time, which a bundle does not hold; its `module` is plain ESM.
  mainFields: ['module', 'main'],
};

if (import.meta.main) await writeBundle(options);
