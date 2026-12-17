// The personal plugin installs from git with no node_modules, so `google-tasks` (bin/google-tasks) runs from a
// committed bundle: dist/cli.mjs is src/launch.ts, which resolves the native packages from the set the plugin's
// native-deps hook installs, and dist/main.mjs is src/cli.ts with its packages inside, which launch.ts imports
// after. The packages that load native files from their own folder stay out: @zukhruf/sqlite-open, and
// @zukhruf/keyring, whose @napi-rs/keyring does; the bundle imports what its manifest declares, so the set holds
// @zukhruf/keyring, and @napi-rs/keyring comes with it. Split, so explorer-server's code sits in dist/main.mjs,
// one folder deep like src/, and reads ../src/explorer.html, which the plugin ships as it is.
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
  ...bundleOptions(
    {
      root: import.meta.dirname,
      entries: [],
      outdir: new URL('dist', import.meta.url).pathname,
    },
    // debug and the @stdlib packages are CommonJS and require Node built-ins.
    [REQUIRE_SHIM],
  ),
  entryPoints: [
    { in: new URL('src/launch.ts', import.meta.url).pathname, out: 'cli' },
    { in: new URL('src/cli.ts', import.meta.url).pathname, out: 'main' },
  ],
  external: ['@zukhruf/keyring', '@zukhruf/sqlite-open'],
};

if (import.meta.main) await writeBundle(options);
