// A coding plugin installs from git with no node_modules, so a script that needs
// npm packages ships as a committed esbuild bundle: one ES module per entry with
// its dependencies inside. Each project's build file makes its options here and
// hands them to bundleCommand, which writes the bundles, or with --check fails
// when a committed one is stale. tools/nx-plugin runs that check as the cached
// target bundle:check, so a push that changes the source without the bundle
// fails.
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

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
 * The program of a project's build file: `node build.ts` writes each bundle.
 * `node build.ts --check` writes no file; when a bundle on disk differs from a
 * build of the source, it lists the stale files on stderr, relative to the
 * working folder, and the process exits with 1.
 */
export async function bundleCommand(
  ...bundles: readonly BundleOptions[]
): Promise<void> {
  const { values } = parseArgs({ options: { check: { type: 'boolean' } } });
  if (values.check !== true) {
    for (const options of bundles) await writeBundle(options);
    return;
  }
  const stale: string[] = [];
  for (const options of bundles) stale.push(...(await staleFiles(options)));
  if (stale.length === 0) return;
  console.error(
    [
      'The committed bundle is not what a build of the source makes. Stale files:',
      ...stale.map((path) => `  ${relative(process.cwd(), path)}`),
      "Run the project's build target and commit the files.",
    ].join('\n'),
  );
  process.exitCode = 1;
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
  if (options.outdir !== undefined)
    for (const path of await unmade(options.outdir, outputFiles))
      await rm(path, { force: true });
}

/**
 * The bundle files on disk that differ from a build of the source now: changed
 * or missing outputs, and files in a split bundle's folder the build no longer
 * makes. Empty when the bundle is fresh. The bytes are compared, not the text:
 * an output can be a binary file, such as wasm.
 */
export async function staleFiles(options: BundleOptions): Promise<string[]> {
  const { outputFiles } = await build({
    ...options,
    write: false,
    logLevel: 'silent',
  });
  const stale: string[] = [];
  for (const { path, contents } of outputFiles) {
    if ((await readBytes(path))?.equals(contents) !== true) stale.push(path);
  }
  if (options.outdir !== undefined)
    stale.push(...(await unmade(options.outdir, outputFiles)));
  return stale;
}

/** The files in `outdir` that are not among the build's outputs; none when it does not exist. */
async function unmade(
  outdir: string,
  outputFiles: readonly { path: string }[],
): Promise<string[]> {
  const made = new Set(outputFiles.map(({ path }) => path));
  try {
    const names = await readdir(outdir, {
      recursive: true,
      withFileTypes: true,
    });
    return names
      .filter((name) => name.isFile())
      .map((name) => join(name.parentPath, name.name))
      .filter((path) => !made.has(path));
  } catch (error) {
    if (Error.isError(error) && 'code' in error && error.code === 'ENOENT')
      return [];
    throw error;
  }
}

async function readBytes(path: string): Promise<Buffer | undefined> {
  try {
    return await readFile(path);
  } catch (error) {
    if (Error.isError(error) && 'code' in error && error.code === 'ENOENT')
      return undefined;
    throw error;
  }
}
