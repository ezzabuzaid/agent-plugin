import { mkdir, symlink } from 'node:fs/promises';
import { join } from 'node:path';

import { MODEL_CACHE_DIR } from '../model-cache.ts';

// Gives a temporary HOME its own recall cache, and so its own index, whose model folder links to
// the shared models, so none is downloaded again.
export async function linkSharedModels(home: string): Promise<void> {
  const cache = join(home, '.cache', 'memory-curator');
  await mkdir(cache, { recursive: true });
  await symlink(MODEL_CACHE_DIR, join(cache, 'transformers'), 'dir');
}
