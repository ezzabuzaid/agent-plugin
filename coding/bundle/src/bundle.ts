// A coding plugin installs from git with no node_modules, so a script that needs
// npm packages ships as a committed esbuild bundle: one ES module per entry with
// its dependencies inside. Each project's build script makes its options here,
// writes them with writeBundle, and its test asserts staleFiles is empty, so a
// commit that changes the source without the bundle fails.
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { type BuildOptions, build } from 'esbuild';

/** esbuild's options, under a name consumers' declarations can reach through this package. */
export interface BundleOptions extends BuildOptions {}

/**
 * One entry to one file, or several entries split into one folder with shared
 * chunks. `root` is the project folder: esbuild writes each module's path as a
 * comment relative to it, so the same source makes the same bytes from any
 * working folder (#7199). A module's path is the one it is imported through,
 * not where a link in node_modules leads, so a snapshot whose node_modules
 * links into another install makes the same bytes as the checkout.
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
    preserveSymlinks: true,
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

/**
 * Writes the bundle without a moment in which it is missing: each file goes to a
 * temporary name and is renamed over the old one, so a reader sees the old file
 * or the new one, and the folder is never emptied. A file in a split bundle's
 * folder that the build no longer makes is removed afterwards. (A test that
 * reads the bundle while nx runs the project's build at the same time found no
 * folder when this emptied it first: pre-push of agent-plugin b1b32b9.)
 */
export async function writeBundle(options: BundleOptions): Promise<void> {
  const { outputFiles, metafile } = await build({
    ...options,
    write: false,
    metafile: true,
  });
  // A split bundle's entries import its chunks: the chunks are written first
  // and each entry last, so a process that loads a new entry mid-rewrite
  // finds every chunk it imports.
  const entries = new Set(
    Object.entries(metafile.outputs)
      .filter(([, output]) => output.entryPoint !== undefined)
      .map(([path]) => resolve(options.absWorkingDir ?? process.cwd(), path)),
  );
  const ordered = outputFiles.toSorted(
    (a, b) => Number(entries.has(a.path)) - Number(entries.has(b.path)),
  );
  for (const { path, contents, text } of ordered) {
    await mkdir(dirname(path), { recursive: true });
    const draft = `${path}.${process.pid}.draft`;
    // esbuild writes an output that starts with #! executable; so does this.
    await writeFile(draft, contents, {
      mode: text.startsWith('#!') ? 0o755 : 0o644,
    });
    await rename(draft, path);
  }
  if (options.outdir)
    for (const path of await unmade(options.outdir, outputFiles))
      await rm(path, { force: true });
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
  if (options.outdir)
    stale.push(...(await unmade(options.outdir, outputFiles)));
  return stale;
}

/** The files in `outdir` that are not among the build's outputs. */
async function unmade(
  outdir: string,
  outputFiles: readonly { path: string }[],
): Promise<string[]> {
  const made = new Set(outputFiles.map(({ path }) => path));
  const files: string[] = [];
  for (const name of await readdir(outdir, {
    recursive: true,
    withFileTypes: true,
  })) {
    const path = join(name.parentPath, name.name);
    if (name.isFile() && !made.has(path)) files.push(path);
  }
  return files;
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
