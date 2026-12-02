import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

import { isUnreadable } from './unreadable.ts';

export type TreeEntry =
  | { name: string; type: 'dir'; path: string; children: TreeEntry[] }
  | { name: string; type: 'file'; path: string; size?: number };

/**
 * The files and folders under a folder, five levels deep, folders first and
 * then by name; hidden entries and node_modules are left out.
 */
export async function buildTree(dir: string, depth = 5): Promise<TreeEntry[]> {
  if (depth <= 0) return [];
  let items;
  try {
    items = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (isUnreadable(error)) return [];
    throw error;
  }
  const entries: TreeEntry[] = [];
  for (const item of items) {
    if (item.name === 'node_modules' || item.name.startsWith('.')) continue;
    const path = join(dir, item.name);
    if (item.isDirectory()) {
      entries.push({
        name: item.name,
        type: 'dir',
        path,
        children: await buildTree(path, depth - 1),
      });
    } else {
      const size = await stat(path).then(
        (stats) => stats.size,
        (error: unknown) => {
          if (isUnreadable(error)) return undefined;
          throw error;
        },
      );
      entries.push({
        name: item.name,
        type: 'file',
        path,
        ...(size === undefined ? {} : { size }),
      });
    }
  }
  return entries.toSorted((a, b) =>
    a.type === b.type
      ? a.name.localeCompare(b.name)
      : a.type === 'dir'
        ? -1
        : 1,
  );
}
