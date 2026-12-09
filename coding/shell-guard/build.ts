// Claude Code runs this hook before every Bash call, so it runs from bundle/,
// committed, and reads no node_modules: a root npm install that deletes and
// re-extracts sh-syntax cannot make it refuse every command (#7099).
import { copyFile, mkdir, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  type BundleOptions,
  bundleOptions,
  writeBundle,
} from '@agent-plugin/coding-bundle';

// The parser's bytes beside the bundle: a copy of the main.wasm sh-syntax ships.
export const wasm = {
  source: fileURLToPath(import.meta.resolve('sh-syntax/main.wasm')),
  copy: new URL('./bundle/main.wasm', import.meta.url).pathname,
};

export const options: BundleOptions = {
  ...bundleOptions(
    {
      root: import.meta.dirname,
      entry: new URL('./block-git-mutation.ts', import.meta.url).pathname,
      outfile: new URL('./bundle/block-git-mutation.mjs', import.meta.url)
        .pathname,
    },
    [
      '// Built from block-git-mutation.ts by npm run build (bundle/): edit the source, then rebuild.',
    ],
  ),
  plugins: [
    {
      // Two modules of the source read sh-syntax's main.wasm, so the bundle takes
      // its own in their place, which read the copy beside the bundle: sh-wasm.ts,
      // and sh-syntax/sync, whose first runtime reads ../../main.wasm of its own
      // folder as it loads.
      name: 'main.wasm beside the bundle',
      setup(build) {
        build.onResolve({ filter: /^sh-syntax\/sync$/ }, () => ({
          path: 'sh-syntax/sync',
          namespace: 'bundle',
        }));
        build.onResolve({ filter: /^\.\/sh-wasm\.ts$/ }, () => ({
          path: 'sh-wasm.ts',
          namespace: 'bundle',
        }));
        build.onLoad(
          { filter: /^sh-syntax\/sync$/, namespace: 'bundle' },
          async () => {
            const manifest = await build.resolve('sh-syntax/package.json', {
              kind: 'import-statement',
              resolveDir: import.meta.dirname,
            });
            return {
              resolveDir: dirname(manifest.path),
              loader: 'js',
              contents: [
                "import './lib/shim.js';",
                "import './vendors/wasm_exec.cjs';",
                "import { getProcessor } from './lib/sync/processor.js';",
                "import { wasm } from './sh-wasm.ts';",
                "export * from './lib/common.js';",
                "export * from './lib/sync/processor.js';",
                'export const processor = getProcessor(wasm());',
              ].join('\n'),
            };
          },
        );
        build.onLoad({ filter: /^sh-wasm\.ts$/, namespace: 'bundle' }, () => ({
          resolveDir: import.meta.dirname,
          loader: 'js',
          contents: [
            "import { readFileSync } from 'node:fs';",
            "export const wasm = () => readFileSync(new URL('./main.wasm', import.meta.url));",
          ].join('\n'),
        }));
      },
    },
  ],
};

// main.wasm first, to a draft renamed over the old copy as writeBundle writes the
// bundle: a hook that loads the new bundle finds the bytes it reads.
if (import.meta.main) {
  await mkdir(dirname(wasm.copy), { recursive: true });
  const draft = `${wasm.copy}.${process.pid}.draft`;
  await copyFile(wasm.source, draft);
  await rename(draft, wasm.copy);
  await writeBundle(options);
}
