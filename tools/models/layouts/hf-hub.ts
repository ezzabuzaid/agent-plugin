import {
  type Claimed,
  type Found,
  type Layout,
  modelOf,
  repoId,
} from './layout.ts';

const hubBlob =
  /^(?<repo>.*\/huggingface\/hub\/models--(?<name>[^/]+))\/blobs\/[^/]+$/;

const shard = /-\d{5}-of-\d{5}$/;

/** The quantization at the end of a GGUF file's stem, as llama.cpp and Llama.app name it (`Q4_K_M`, `BF16`). */
const quantization =
  /(?:^|[-_.])((?:UD-)?(?:I?Q\d(?:_[A-Z\d]+)*|TQ\d_\d|BF16|F16|F32|FP16|FP32|MXFP4(?:_MOE)?))$/i;

function stem(name: string): string {
  return name.replace(/\.gguf$/i, '').replace(shard, '');
}

function groupBy<T>(
  items: readonly T[],
  key: (item: T) => string,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item)) ?? [];
    group.push(item);
    groups.set(key(item), group);
  }
  return groups;
}

/** One repo: a model per GGUF quantization, its `mmproj-*` files attached to the first, and one for the rest. */
function repoModels(id: string, found: readonly Found[]): Claimed[] {
  const gguf = found.filter(({ file }) => file.format === 'gguf');
  const others = found.filter(({ file }) => file.format !== 'gguf');
  const projectors = gguf.filter(({ name }) => /^mmproj/i.test(name));
  const weights = gguf.filter((each) => !projectors.includes(each));
  const byQuantization = groupBy(
    weights.length > 0 ? weights : projectors,
    ({ name }) => {
      const base = stem(name);
      return (quantization.exec(base)?.[1] ?? base).toUpperCase();
    },
  );
  const ggufModels = [...byQuantization]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([key, files], index) =>
      modelOf(
        `${id}:${key}`,
        index === 0 && weights.length > 0 ? [...files, ...projectors] : files,
      ),
    );
  return others.length > 0 ? [...ggufModels, modelOf(id, others)] : ggufModels;
}

/** The Hugging Face hub cache: `models--<org>--<repo>/blobs/<hash>`, named by the snapshot links. */
export const hfHub: Layout = {
  name: 'hf-hub',
  async claim(found) {
    const repos = new Map<string, Found[]>();
    const rest: Found[] = [];
    for (const each of found) {
      const name = hubBlob.exec(each.file.path)?.groups?.name;
      if (name === undefined) {
        rest.push(each);
        continue;
      }
      const id = repoId(name);
      repos.set(id, [...(repos.get(id) ?? []), each]);
    }
    return {
      models: [...repos].flatMap(([id, files]) => repoModels(id, files)),
      rest,
    };
  },
};
