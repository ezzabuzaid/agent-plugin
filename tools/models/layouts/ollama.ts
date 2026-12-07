import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { isErrno } from '@zukhruf/fs';
import { z } from 'zod';

import { type Claimed, type Found, type Layout, modelOf } from './layout.ts';

const blob =
  /^(?<models>.*\/\.?ollama\/models)\/blobs\/sha256[-:](?<digest>[0-9a-f]{64})$/;

const manifest = z.object({
  layers: z.array(z.object({ mediaType: z.string(), digest: z.string() })),
});

const weightsLayer = 'application/vnd.ollama.image.model';
const projectorLayer = 'application/vnd.ollama.image.projector';

interface Manifest {
  name: string;
  weights: string[];
  projectors: string[];
}

/** The name `ollama list` shows: the default registry and the `library` namespace are left out. */
function ollamaName(path: string): string {
  const [registry, namespace, model, tag] = path.split(sep);
  const repository =
    registry === 'registry.ollama.ai'
      ? namespace === 'library'
        ? model
        : `${namespace}/${model}`
      : `${registry}/${namespace}/${model}`;
  return `${repository}:${tag}`;
}

async function manifests(models: string): Promise<Manifest[]> {
  const folder = join(models, 'manifests');
  let entries;
  try {
    entries = await readdir(folder, { recursive: true, withFileTypes: true });
  } catch (error) {
    if (isErrno(error, 'ENOENT')) return [];
    throw error;
  }
  const found: Manifest[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const name = relative(folder, path);
    if (name.split(sep).length !== 4) continue;
    let parsed;
    try {
      parsed = manifest.safeParse(JSON.parse(await readFile(path, 'utf8')));
    } catch (error) {
      if (error instanceof SyntaxError) continue;
      throw error;
    }
    if (!parsed.success) continue;
    const digests = (mediaType: string) =>
      parsed.data.layers
        .filter((layer) => layer.mediaType === mediaType)
        .map((layer) => layer.digest.replace(':', '-'));
    found.push({
      name: ollamaName(name),
      weights: digests(weightsLayer),
      projectors: digests(projectorLayer),
    });
  }
  return found;
}

/** Ollama keeps weights as blobs named by digest; the manifest of each `<model>:<tag>` names its blobs. */
export const ollama: Layout = {
  name: 'ollama',
  async claim(found) {
    const blobsOf = new Map<string, Map<string, Found>>();
    const rest: Found[] = [];
    for (const each of found) {
      const match = blob.exec(each.file.path)?.groups;
      if (match?.models === undefined || match.digest === undefined) {
        rest.push(each);
        continue;
      }
      const blobs = blobsOf.get(match.models) ?? new Map<string, Found>();
      blobs.set(`sha256-${match.digest}`, each);
      blobsOf.set(match.models, blobs);
    }

    const models: Claimed[] = [];
    for (const [folder, blobs] of blobsOf) {
      const claimed = new Set<string>();
      const named = (await manifests(folder)).toSorted((a, b) =>
        a.name.localeCompare(b.name),
      );
      for (const { name, weights, projectors } of named) {
        const digests = [...weights, ...projectors].filter(
          (digest) => blobs.has(digest) && !claimed.has(digest),
        );
        if (!weights.some((digest) => digests.includes(digest))) continue;
        for (const digest of digests) claimed.add(digest);
        models.push(
          modelOf(
            name,
            digests
              .map((digest) => blobs.get(digest))
              .filter((each) => each !== undefined),
          ),
        );
      }
      rest.push(
        ...[...blobs]
          .filter(([digest]) => !claimed.has(digest))
          .map(([, each]) => each),
      );
    }
    return { models, rest };
  },
};
