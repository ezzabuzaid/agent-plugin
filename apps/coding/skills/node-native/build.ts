// The plugin installs from git, with no node_modules, so the skill ships the scripts SKILL.md
// runs as scripts/dist, with their dependencies and the chunks they share.
import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';

import {
  type BundleOptions,
  REQUIRE_SHIM,
  bundleCommand,
  bundleOptions,
} from '@agent-plugin/coding-bundle';

const entries = ['inventory', 'surface', 'probe', 'rules'].map(
  (name) => new URL(`scripts/src/${name}.mjs`, import.meta.url).pathname,
);

// The source's header comment is the script's contract, which callers read at the top of the
// file they run; esbuild drops comments, so the entry's banner carries it.
function header(entry: string): string[] {
  const lines = readFileSync(entry, 'utf8').split('\n');
  return lines.slice(
    0,
    lines.findIndex((line) => !line.startsWith('//')),
  );
}

// Inside get-node, CommonJS packages require Node built-ins.
const split = bundleOptions(
  {
    // The project root, where nx runs the build and its staleness check.
    root: import.meta.dirname,
    entries,
    outdir: new URL('scripts/dist', import.meta.url).pathname,
    entryBanners: Object.fromEntries(
      entries.map((entry) => [entry, [...header(entry), '//']]),
    ),
  },
  [
    '// Built from scripts/src by build.ts: edit the source, then run `npm run build`.',
    REQUIRE_SHIM,
  ],
);

// The inventory reads shell commands with sh-syntax's parser, whose main.wasm goes beside the
// bundle as it does in apps/coding/hooks/shell-guard/build.ts, which this copies.
const options: BundleOptions = {
  ...split,
  loader: { '.wasm': 'file' },
  assetNames: '[name]',
  plugins: [
    {
      // Two modules of the source read main.wasm, so the bundle takes its own in their place:
      // starts/sh-wasm.mjs, which reads the bundle's main.wasm, and sh-syntax/sync, which starts a
      // Go runtime from ../../main.wasm of its own folder as it loads. The one runtime here is the
      // ShellParser of starts/commands.mjs, so this sh-syntax/sync gives its exports and starts none.
      name: 'main.wasm in the bundle',
      setup(build) {
        build.onResolve({ filter: /^sh-syntax\/sync$/ }, () => ({
          path: 'sh-syntax/sync',
          namespace: 'bundle',
        }));
        build.onResolve({ filter: /^\.\/sh-wasm\.mjs$/ }, () => ({
          path: 'sh-wasm.mjs',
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
                "export * from './lib/common.js';",
                "export * from './lib/sync/processor.js';",
              ].join('\n'),
            };
          },
        );
        build.onLoad({ filter: /^sh-wasm\.mjs$/, namespace: 'bundle' }, () => ({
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

if (import.meta.main) await bundleCommand(options);
