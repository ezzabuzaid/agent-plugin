// The plugin installs from git, with no node_modules, so the skill ships time.ts, sweep.ts and
// compare.ts with their packages bundled in, at scripts/dist/<name>.mjs, the paths SKILL.md runs.
// scripts/experiment.ts stays a source file: an experiment imports only its types, which Node erases.
import { bundleOptions, writeBundle } from '@agent-plugin/coding-bundle';

export const options = bundleOptions({
  // The project root, where nx runs the build and its staleness test.
  root: import.meta.dirname,
  entries: ['time', 'sweep', 'compare'].map(
    (name) => new URL(`scripts/${name}.ts`, import.meta.url).pathname,
  ),
  outdir: new URL('scripts/dist', import.meta.url).pathname,
});

if (import.meta.main) await writeBundle(options);
