// A coding plugin installs from git with no node_modules, so a script that needs
// npm packages ships as a committed esbuild bundle: one ES module per entry with
// its dependencies inside. Each project's build script makes its options here,
// writes them with writeBundle, and its test asserts staleFiles is empty, so a
// commit that changes the source without the bundle fails.
import { readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { type BuildOptions, build } from 'esbuild';

/** esbuild's options, under a name consumers' declarations can reach through this package. */
export interface BundleOptions extends BuildOptions {}

/**
 * One entry to one file, or several entries split into one folder with shared
 * chunks. `root` is the project folder: esbuild writes each module's path as a
 * comment relative to it, so the same source makes the same bytes from any
 * working folder (#7199).
 */
export type BundleSpec = { root: string } & (
  { entry: string; outfile: string } | { entries: string[]; outdir: string }
);

/**
 * A banner line for a bundle with a CommonJS dependency that requires a Node
 * built-in: esbuild's ES module output has no `require` of its own.
 */
export const REQUIRE_SHIM =
  "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);";

/** The esbuild options of a bundle; `banner` lines go first in each output file. */
export function bundleOptions(
  spec: BundleSpec,
  banner: string[] = [],
): BundleOptions {
  const shared = {
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node26',
    logLevel: 'warning',
    absWorkingDir: spec.root,
    ...(banner.length > 0 ? { banner: { js: banner.join('\n') } } : {}),
  } satisfies BuildOptions;
  return 'outfile' in spec
    ? { ...shared, entryPoints: [spec.entry], outfile: spec.outfile }
    : {
        ...shared,
        entryPoints: spec.entries,
        outdir: spec.outdir,
        splitting: true,
        chunkNames: 'chunks/[name]-[hash]',
        outExtension: { '.js': '.mjs' },
      };
}

/** Writes the bundle; a split bundle's folder is emptied first, so no old chunk stays. */
export async function writeBundle(options: BundleOptions): Promise<void> {
  if (options.outdir)
    await rm(options.outdir, { recursive: true, force: true });
  await build(options);
}

/**
 * The bundle files on disk that differ from a build of the source now: changed
 * or missing outputs, and files in a split bundle's folder the build no longer
 * makes. Empty when the bundle is fresh.
 */
export async function staleFiles(options: BundleOptions): Promise<string[]> {
  const { outputFiles } = await build({
    ...options,
    write: false,
    logLevel: 'silent',
  });
  const stale: string[] = [];
  for (const { path, text } of outputFiles) {
    if ((await readText(path)) !== text) stale.push(path);
  }
  if (options.outdir) {
    const made = new Set(outputFiles.map(({ path }) => path));
    const { outdir } = options;
    for (const name of await readdir(outdir, {
      recursive: true,
      withFileTypes: true,
    })) {
      const path = join(name.parentPath, name.name);
      if (name.isFile() && !made.has(path)) stale.push(path);
    }
  }
  return stale;
}

async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (Error.isError(error) && 'code' in error && error.code === 'ENOENT')
      return undefined;
    throw error;
  }
}
