import { readdir, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { isErrno } from '@zukhruf/fs';

import {
  type Claimed,
  type Found,
  type Layout,
  modelOf,
  repoId,
} from './layout.ts';

const shardName = /^(?<prefix>.+)-\d{5}-of-\d{5}\.[^.]+$/;

async function holdsConfig(folder: string): Promise<boolean> {
  try {
    return (await stat(join(folder, 'config.json'))).isFile();
  } catch (error) {
    if (isErrno(error, 'ENOENT') || isErrno(error, 'ENOTDIR')) return false;
    throw error;
  }
}

/** A hub cache keeps each repo in its org's folder (`transformers-js/onnx-community/<repo>`), which holds only repo folders. */
async function holdsOnlyFolders(folder: string): Promise<boolean> {
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    return entries.every(
      (entry) => entry.name.startsWith('.') || entry.isDirectory(),
    );
  } catch (error) {
    if (
      ['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].some((code) =>
        isErrno(error, code),
      )
    ) {
      return false;
    }
    throw error;
  }
}

/**
 * The id of a model folder: `org--repo` as the hub names a repo's folder, or `<org>/<repo>` for a transformers.js or
 * optimum folder (its weights in `onnx/`) whose parent is an org folder, else the folder's name.
 */
async function folderId(
  folder: string,
  found: readonly Found[],
): Promise<string> {
  const name = basename(folder);
  const nested = found.some(({ file }) => dirname(file.path) !== folder);
  if (name.includes('--') || !nested) return repoId(name);
  const parent = dirname(folder);
  return (await holdsOnlyFolders(parent))
    ? `${basename(parent)}/${name}`
    : name;
}

/**
 * A folder with `config.json` is one model of the weight files in it and in its direct subfolders (transformers.js
 * and optimum keep ONNX files in `onnx/`); a set of shards `*-00001-of-0000N.*` is one model too.
 */
export const modelFolder: Layout = {
  name: 'model-folder',
  async claim(found) {
    const configured = new Map<string, boolean>();
    const configOf = async (folder: string) => {
      const known = configured.get(folder);
      if (known !== undefined) return known;
      const holds = await holdsConfig(folder);
      configured.set(folder, holds);
      return holds;
    };

    const byConfig = new Map<string, Found[]>();
    const byShards = new Map<string, Map<string, Found[]>>();
    const rest: Found[] = [];
    for (const each of found) {
      const folder = dirname(each.file.path);
      const config = (await configOf(folder))
        ? folder
        : (await configOf(dirname(folder)))
          ? dirname(folder)
          : undefined;
      if (config !== undefined) {
        byConfig.set(config, [...(byConfig.get(config) ?? []), each]);
        continue;
      }
      const prefix = shardName.exec(basename(each.file.path))?.groups?.prefix;
      if (prefix === undefined) {
        rest.push(each);
        continue;
      }
      const sets = byShards.get(folder) ?? new Map<string, Found[]>();
      sets.set(prefix, [...(sets.get(prefix) ?? []), each]);
      byShards.set(folder, sets);
    }

    const models: Claimed[] = [];
    for (const [folder, files] of byConfig) {
      models.push(modelOf(await folderId(folder, files), files));
    }
    for (const [folder, sets] of byShards) {
      for (const [prefix, files] of sets) {
        models.push(
          modelOf(sets.size === 1 ? repoId(basename(folder)) : prefix, files),
        );
      }
    }
    return { models, rest };
  },
};
