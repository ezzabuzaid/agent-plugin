import { homedir } from 'node:os';
import { join } from 'node:path';

const xdgCacheHome = process.env['XDG_CACHE_HOME'];

// The model folder that the memory-curator skill fills, so a test run downloads no model that is
// there already. The skill states the same path in memory/model-cache.ts; its copied.md records it.
export const MODEL_CACHE_DIR = join(
  xdgCacheHome === undefined || xdgCacheHome === ''
    ? join(homedir(), '.cache')
    : xdgCacheHome,
  'memory-curator',
  'transformers',
);
