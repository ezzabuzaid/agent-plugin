// The plugin installs from git, with no node_modules, so the skill ships memory/cli.ts with its
// packages bundled in, at dist/cli.mjs (its entry is memory/launch.ts). A package that loads
// native files from its own folder (onnxruntime-node, sharp, @zukhruf/sqlite-open) cannot be
// bundled: the personal plugin's native-deps hook installs each into the plugin's data folder,
// and launch.ts resolves them from there. scripts/prune-memory.ts imports only Node built-ins
// and ships as it is.
import { readFileSync } from 'node:fs';

import z from 'zod';

import {
  REQUIRE_SHIM,
  bundleOptions,
  writeBundle,
} from '@agent-plugin/coding-bundle';

/** The native set that the native-deps hook installs, pinned by the package-lock.json beside it. */
export const nativeManifest = new URL(
  '../../hooks/native-deps/native/package.json',
  import.meta.url,
);

export const { dependencies: nativePackages } = z
  .object({ dependencies: z.record(z.string(), z.string()) })
  .parse(JSON.parse(readFileSync(nativeManifest, 'utf8')));

export const options = {
  // Split, so the packages only recall needs load only when recall runs.
  ...bundleOptions(
    {
      root: import.meta.dirname,
      entries: [],
      outdir: new URL('dist', import.meta.url).pathname,
    },
    // Some of its packages are CommonJS and require Node built-ins.
    [REQUIRE_SHIM],
  ),
  entryPoints: [
    {
      in: new URL('memory/launch.ts', import.meta.url).pathname,
      out: 'cli',
    },
  ],
  // The packages of the native set this skill loads; google-tasks loads others from the same set.
  external: ['@zukhruf/sqlite-open', 'onnxruntime-node', 'sharp'],
};

if (import.meta.main) await writeBundle(options);
