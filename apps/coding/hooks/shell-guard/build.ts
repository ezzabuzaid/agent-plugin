// Claude Code runs this hook before every Bash call, so it runs from bundle/,
// committed, and reads no node_modules: a root npm install that deletes and
// re-extracts sh-syntax cannot make it refuse every command (#7099).
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  type BundleOptions,
  REQUIRE_SHIM,
  bundleOptions,
  writeBundle,
} from '@agent-plugin/coding-bundle';

// The parser's bytes in the bundle: the build writes the main.wasm sh-syntax ships
// as bundle/main.wasm, one of its outputs.
export const wasm = {
  source: fileURLToPath(import.meta.resolve('sh-syntax/main.wasm')),
  copy: new URL('./bundle/main.wasm', import.meta.url).pathname,
};

// Split into chunks: @zukhruf/shell imports npm's option parser (nopt and
// @npmcli/config, 1.4 MB) only on the first npx or npm exec it reads, so a hook run
// that meets none never parses that chunk.
const split = bundleOptions(
  {
    root: import.meta.dirname,
    entries: [new URL('./block-git-mutation.ts', import.meta.url).pathname],
    outdir: new URL('./bundle', import.meta.url).pathname,
  },
  // nopt and @npmcli/config are CommonJS and require Node built-ins.
  [
    '// Built from block-git-mutation.ts by npm run build (bundle/): edit the source, then rebuild.',
    REQUIRE_SHIM,
  ],
);

export const options: BundleOptions = {
  ...split,
  // An imported main.wasm is written beside the bundle under its own name, and the
  // import gives its path from the chunk that imports it.
  loader: { '.wasm': 'file' },
  assetNames: '[name]',
  plugins: [
    {
      // Two modules of the source read sh-syntax's main.wasm, so the bundle takes
      // its own in their place, which read the bundle's main.wasm: sh-wasm.ts, and
      // sh-syntax/sync, whose first runtime reads ../../main.wasm of its own folder
      // as it loads.
      name: 'main.wasm in the bundle',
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
            "import path from 'sh-syntax/main.wasm';",
            'export const wasm = () => readFileSync(new URL(path, import.meta.url));',
          ].join('\n'),
        }));
      },
    },
  ],
};

if (import.meta.main) await writeBundle(options);
