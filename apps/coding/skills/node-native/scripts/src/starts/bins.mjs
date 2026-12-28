// The programs that the installed dependencies of a workspace bring (`bin` of their package.json).
import { readFile } from 'node:fs/promises';
import { findPackageJSON } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { isRecord } from './tree.mjs';

// The map of names to paths. npm links a `bin` that is one path under the name of the package,
// without its scope.
function readBin(manifest, path) {
  const bin = isRecord(manifest) ? manifest.bin : null;
  if (bin === undefined) return {};
  if (typeof bin === 'string' && typeof manifest.name === 'string')
    return { [basename(manifest.name)]: bin };
  if (
    isRecord(bin) &&
    Object.values(bin).every((file) => typeof file === 'string')
  )
    return bin;
  throw new TypeError(
    `${path}: \`bin\` is not a path, with a \`name\` beside it, or a map of names to paths`,
  );
}

// The bins of the package that Node finds from a folder; null where it is not installed.
async function readBins(name, directory) {
  let path;
  let text;
  try {
    path = findPackageJSON(
      name,
      pathToFileURL(join(directory, 'package.json')),
    );
    if (path === undefined) return null;
    text = await readFile(path, 'utf8');
  } catch (error) {
    // Node also takes a folder of that name that has no package.json.
    if (['ERR_MODULE_NOT_FOUND', 'ENOENT'].includes(error.code)) return null;
    throw error;
  }
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${error.message}`, {
      cause: error,
    });
  }
  return readBin(manifest, path);
}

// The runners whose first word is a package, or a bin that is installed. `pnpm exec` runs a bin only.
const isPackageRunner = ({ name, words: [first] }) =>
  ['npx', 'pnpx', 'bunx'].includes(name) ||
  (name === 'npm' && ['exec', 'x'].includes(first)) ||
  (name === 'pnpm' && first === 'dlx');

// The bin of a package that npm runs when a command names the package and not a bin (libnpmexec,
// lib/get-bin-from-manifest.js): the first one when all are one file, else the one with the name of
// the package. Any other package npm refuses to run; undefined then.
function findOwnBin(name, bin) {
  if (new Set(Object.values(bin)).size === 1) return Object.keys(bin)[0];
  return Object.keys(bin).find((key) => key === basename(name));
}

/** The bins that the packages `names` bring to the workspace in `directory`. */
export class WorkspaceBins {
  #packages = new Map();
  #installed = new Map();
  /** The packages that are not installed, so their bins are not known. */
  missing = [];

  static async read(directory, names) {
    const bins = new WorkspaceBins();
    for (const name of names) {
      const found = await readBins(name, directory);
      if (found === null) {
        bins.missing.push(name);
        continue;
      }
      bins.#installed.set(name, found);
      for (const bin of Object.keys(found))
        if (!bins.#packages.has(bin)) bins.#packages.set(bin, name);
    }
    return bins;
  }

  // The package that brings the program of a start, and the name of the program in its `bin`. A
  // command names the program bare or by its path in a node_modules/.bin, and behind a runner such as
  // npx also by its package, with or without a version (`@scope/name@1`); the program is as written
  // where the package has no bin that npm would run. undefined for any other program.
  find({ program, wrappers }) {
    const isLinked = /(?:^|\/)node_modules\/\.bin$/.test(dirname(program));
    const bin = isLinked ? basename(program) : program;
    const name = this.#packages.get(bin);
    if (name !== undefined) return { name, bin };
    const runner = wrappers.at(-1);
    if (!runner || !isPackageRunner(runner)) return undefined;
    const version = program.indexOf('@', 1);
    const spec = version === -1 ? program : program.slice(0, version);
    const installed = this.#installed.get(spec);
    return (
      installed && { name: spec, bin: findOwnBin(spec, installed) ?? program }
    );
  }
}
