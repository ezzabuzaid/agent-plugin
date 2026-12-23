// The coding plugin installs from git with no node_modules, so the web-crawl
// skill runs a committed bundle: its scripts/web-crawl.mjs is src/cli.ts with
// its packages inside.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import {
  type BundleOptions,
  REQUIRE_SHIM,
  bundleOptions,
  writeBundle,
} from '@agent-plugin/coding-bundle';

// jsdom reads two files of its own package while it loads, and a bundle has no
// package folder. No page's script runs, so nothing starts the worker of a
// synchronous XMLHttpRequest.
const edits = [
  {
    filter:
      /[\\/]jsdom[\\/]lib[\\/]jsdom[\\/]living[\\/]css[\\/]helpers[\\/]computed-style\.js$/,
    from: `fs.readFileSync(
  path.resolve(__dirname, "../../../browser/default-stylesheet.css"),
  { encoding: "utf-8" }
)`,
    to: async (folder: string) =>
      JSON.stringify(
        await readFile(
          join(folder, '../../../browser/default-stylesheet.css'),
          'utf8',
        ),
      ),
  },
  {
    filter:
      /[\\/]jsdom[\\/]lib[\\/]jsdom[\\/]living[\\/]xhr[\\/]XMLHttpRequest-impl\.js$/,
    from: 'require.resolve("./xhr-sync-worker.js")',
    to: () => 'undefined',
  },
];

export const options: BundleOptions = {
  ...bundleOptions(
    {
      root: import.meta.dirname,
      entry: join(import.meta.dirname, 'src/cli.ts'),
      outfile: join(
        import.meta.dirname,
        '../../apps/coding/skills/web-crawl/scripts/web-crawl.mjs',
      ),
    },
    [
      '// Built from tools/web-crawl/src by npx nx run web-crawl:build: edit the source, then rebuild.',
      REQUIRE_SHIM,
    ],
  ),
  minify: true,
  // html-minifier-next imports these only to minify a page's scripts, styles and
  // SVG, which sdk-web-article does not ask for.
  external: ['lightningcss', 'svgo', 'terser'],
  plugins: [
    {
      name: 'jsdom without its package folder',
      setup(build) {
        for (const { filter, from, to } of edits)
          build.onLoad({ filter }, async ({ path }) => {
            const source = await readFile(path, 'utf8');
            if (source.split(from).length !== 2)
              throw new Error(`${path} does not hold once: ${from}`);
            const text = await to(dirname(path));
            return { contents: source.replace(from, () => text), loader: 'js' };
          });
      },
    },
  ],
};

if (import.meta.main) await writeBundle(options);
