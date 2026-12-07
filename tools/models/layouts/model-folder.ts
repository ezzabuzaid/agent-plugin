import { stat } from 'node:fs/promises';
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

    const models: Claimed[] = [...byConfig].map(([folder, files]) =>
      modelOf(repoId(basename(folder)), files),
    );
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
