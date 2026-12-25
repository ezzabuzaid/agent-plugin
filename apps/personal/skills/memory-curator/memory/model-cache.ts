/**
 * model-cache.ts — where the transformers.js models live.
 *
 * One folder outside the skill, by the XDG Base Directory spec ($XDG_CACHE_HOME, else
 * ~/.cache), so the checkout and every copy of the skill (a pre-push snapshot) share the
 * models and none downloads them again. transformers.js reads no environment variable for
 * its cache; its default is a `.cache` inside its own node_modules folder, one per copy.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';

const xdgCacheHome = process.env.XDG_CACHE_HOME;

export const CACHE_HOME =
  xdgCacheHome === undefined || xdgCacheHome === ''
    ? join(homedir(), '.cache')
    : xdgCacheHome;

export const MODEL_CACHE_DIR = join(
  CACHE_HOME,
  'memory-curator',
  'transformers',
);
