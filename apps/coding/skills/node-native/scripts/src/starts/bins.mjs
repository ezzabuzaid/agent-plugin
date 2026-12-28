// The programs that the installed dependencies of a workspace bring (`bin` of their package.json).
import { readFile } from 'node:fs/promises';
import { findPackageJSON } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { isRecord } from './tree.mjs';

// npm links a `bin` that is one path under the name of the package, without its scope.
function listBins(manifest, path) {
  const bin = isRecord(manifest) ? manifest.bin : null;
  if (bin === undefined) return [];
  if (typeof bin === 'string' && typeof manifest.name === 'string')
    return [basename(manifest.name)];
  if (
    isRecord(bin) &&
    Object.values(bin).every((file) => typeof file === 'string')
  )
    return Object.keys(bin);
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
  return listBins(manifest, path);
}

/** The bins that the packages `names` bring to the workspace in `directory`. */
export class WorkspaceBins {
  #packages = new Map();
  /** The packages that are not installed, so their bins are not known. */
  missing = [];

  static async read(directory, names) {
    const bins = new WorkspaceBins();
    for (const name of names) {
      const found = await readBins(name, directory);
      if (found === null) bins.missing.push(name);
      for (const bin of found ?? [])
        if (!bins.#packages.has(bin)) bins.#packages.set(bin, name);
    }
    return bins;
  }

  // The package that brings a program, and the name of the program in its `bin`. A command names
  // the program bare or by its path in a node_modules/.bin; undefined for any other program.
  find(program) {
    const isLinked = /(?:^|\/)node_modules\/\.bin$/.test(dirname(program));
    const bin = isLinked ? basename(program) : program;
    const name = this.#packages.get(bin);
    return name === undefined ? undefined : { name, bin };
  }
}
