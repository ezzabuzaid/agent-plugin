// A coding plugin installs from git with no node_modules, so a script that needs
// npm packages ships as a committed esbuild bundle: one ES module per entry with
// its dependencies inside. Each project's build file makes its options here and
// hands them to bundleCommand, which writes the bundles, or with --check fails
// when a committed one is stale. tools/nx-plugin runs that check as the cached
// target bundle:check, so a push that changes the source without the bundle
// fails. esbuild writes one banner on every output file, the shared chunks
// included, so the lines of one entry alone (its header comment, which a caller
// reads at the top of the file it runs) are added here, after esbuild's build.
import {
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { type BuildOptions, build } from 'esbuild';

/**
 * esbuild's options, under a name consumers' declarations can reach through this
 * package, with the one field esbuild does not get: `entryBanners`, as in
 * {@link BundleSpec}. A caller that spreads the options to add esbuild fields
 * keeps it.
 */
export interface BundleOptions extends BuildOptions {
  entryBanners?: Record<string, string[]>;
}

/**
 * One entry to one file, or several entries split into one folder with shared
 * chunks. `root` is the project folder: esbuild writes each module's path as a
 * comment relative to it, so the same source makes the same bytes from any
 * working folder (#7199). A module's path is the one it is imported through,
 * not where a link in node_modules leads, so a snapshot whose node_modules
 * links into another install makes the same bytes as the checkout.
 *
 * `entryBanners` gives an entry, named exactly as in `entries`, the lines that go
 * first in its own output file and in no other. The one output of a single entry
 * has the `banner` of {@link bundleOptions} for that.
 */
export type BundleSpec = { root: string } & (
  | { entry: string; outfile: string; entryBanners?: never }
  | {
      entries: string[];
      outdir: string;
      entryBanners?: Record<string, string[]>;
    }
);

/**
 * A banner line for a bundle with a CommonJS dependency that requires a Node
 * built-in: esbuild's ES module output has no `require` of its own.
 */
export const REQUIRE_SHIM =
  "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);";

/**
 * The options of a bundle. `banner` lines go on every output file, chunks
 * included: after a `#!` line and the entry's own banner, before the code.
 */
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
  if ('outfile' in spec) {
    // The type refuses this; a build file that is not type-checked reaches it.
    if (Object.hasOwn(spec, 'entryBanners'))
      throw new TypeError(
        `entryBanners is for a split bundle (entries and outdir); the one output of ${JSON.stringify(spec.entry)} takes its lines in the banner argument`,
      );
    return { ...shared, entryPoints: [spec.entry], outfile: spec.outfile };
  }
  const { entries, outdir, entryBanners = {} } = spec;
  for (const entry of Object.keys(entryBanners))
    if (!entries.includes(entry))
      throw new TypeError(
        `entryBanners has the key ${JSON.stringify(entry)}, which is not one of the entries: ${JSON.stringify(entries)}`,
      );
  return {
    ...shared,
    entryPoints: entries,
    outdir,
    splitting: true,
    chunkNames: 'chunks/[name]-[hash]',
    outExtension: { '.js': '.mjs' },
    entryBanners,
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
  const files = await builtFiles(options);
  // A split bundle's entries import its chunks: the chunks are written first
  // and each entry last, so a process that loads a new entry mid-rewrite
  // finds every chunk it imports.
  const ordered = files.toSorted(
    (a, b) => Number(a.isEntry) - Number(b.isEntry),
  );
  for (const { path, contents } of ordered) {
    await mkdir(dirname(path), { recursive: true });
    const draft = `${path}.${process.pid}.draft`;
    // esbuild writes an output that starts with #! executable; so does this.
    await writeFile(draft, contents, {
      mode: hashbangLength(contents) > 0 ? 0o755 : 0o644,
    });
    await rename(draft, path);
  }
  if (options.outdir !== undefined)
    for (const path of await unmade(options.outdir, files))
      await rm(path, { force: true });
}

/**
 * The bundle files on disk that differ from a build of the source now: changed
 * or missing outputs, and files in a split bundle's folder the build no longer
 * makes. Empty when the bundle is fresh. The bytes are compared, not the text:
 * an output can be a binary file, such as wasm.
 */
export async function staleFiles(options: BundleOptions): Promise<string[]> {
  const files = await builtFiles({ ...options, logLevel: 'silent' });
  const stale: string[] = [];
  for (const { path, contents } of files) {
    if ((await readBytes(path))?.equals(contents) !== true) stale.push(path);
  }
  if (options.outdir !== undefined)
    stale.push(...(await unmade(options.outdir, files)));
  return stale;
}

interface BuiltFile {
  path: string;
  contents: Uint8Array;
  isEntry: boolean;
}

/**
 * Builds in memory and gives each output file with its final bytes, the entry
 * banners applied: what writeBundle writes and staleFiles compares with.
 */
async function builtFiles({
  entryBanners = {},
  ...options
}: BundleOptions): Promise<BuiltFile[]> {
  const bannered = Object.keys(entryBanners);
  if (bannered.length > 0 && Boolean(options.sourcemap))
    throw new Error(
      `An entry banner moves every line of its file down, so esbuild's source map of ${JSON.stringify(bannered)} would point at the wrong lines: build with entryBanners or with sourcemap, not both`,
    );
  const { outputFiles, metafile } = await build({
    ...options,
    write: false,
    metafile: true,
  });
  // The metafile's paths are relative to the real path of esbuild's working folder.
  const root = await realpath(options.absWorkingDir ?? process.cwd());
  const sources = new Map<string, string>();
  for (const [path, { entryPoint }] of Object.entries(metafile.outputs))
    if (entryPoint !== undefined)
      sources.set(resolve(root, path), resolve(root, entryPoint));
  const banners = new Map<string, string[]>();
  const built = new Set(sources.values());
  for (const [entry, lines] of Object.entries(entryBanners)) {
    const source = resolve(root, entry);
    if (!built.has(source))
      throw new Error(
        `No output file was built from ${JSON.stringify(entry)}, which has an entry banner: write the entry as the path of its file, with the extension`,
      );
    banners.set(source, lines);
  }
  return outputFiles.map(({ path, contents }) => {
    const source = sources.get(path);
    const lines = source === undefined ? undefined : banners.get(source);
    return {
      path,
      contents: lines === undefined ? contents : withBanner(contents, lines),
      isEntry: source !== undefined,
    };
  });
}

/** `contents` with the lines first, or right after its `#!` line, which must stay line 1. */
function withBanner(contents: Uint8Array, lines: string[]): Uint8Array {
  const start = hashbangLength(contents);
  return Buffer.concat([
    contents.subarray(0, start),
    Buffer.from(lines.map((line) => `${line}\n`).join('')),
    contents.subarray(start),
  ]);
}

/** The number of bytes in the `#!` line and its line end; 0 when there is none. */
function hashbangLength(contents: Uint8Array): number {
  if (contents[0] !== 0x23 || contents[1] !== 0x21) return 0;
  const end = contents.indexOf(0x0a);
  return end === -1 ? contents.length : end + 1;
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
