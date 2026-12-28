// The module compile cache: V8's compiled code of each module, kept on disk for
// the next start.
import { cp, glob, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { output } from './support/child.mjs';
import { inScratch } from './support/scratch.mjs';

// A cache variable of the shell that runs the probe would change both sides.
const unset = {
  NODE_COMPILE_CACHE: undefined,
  NODE_COMPILE_CACHE_PORTABLE: undefined,
  NODE_COMPILE_CACHE_READONLY: undefined,
  NODE_DISABLE_COMPILE_CACHE: undefined,
  V8_COMPILE_CACHE_CACHE_DIR: undefined,
  DISABLE_V8_COMPILE_CACHE: undefined,
};

// Every file below `dir`; none when there is no such directory.
const filesIn = async (dir) =>
  (await Array.fromAsync(glob('**/*', { cwd: dir, withFileTypes: true })))
    .filter((found) => found.isFile())
    .map((found) => join(found.parentPath, found.name));

const modules = {
  'app/one.cjs': "require('./two.cjs');",
  'app/two.cjs': 'exports.two = 2;',
  'app/esm.mjs': 'export const esm = 1;',
  'app/lazy.cjs': "module.exports = () => import('./esm.mjs').then(() => 'imported', (error) => error.code);",
  'app/directory.cjs': "console.log(require('node:module').getCompileCacheDir() ?? 'none');",
};

const lastWrites = (files) => Promise.all(files.map(async (file) => (await stat(file)).mtimeMs));

// Two starts of app/main.cjs, whose first statement turns the cache on. After
// each: what it printed, how many modules are stored, and whether it wrote to
// the cache. Node keeps a file for each module, the package an entry for each
// in its MAP file. TMPDIR is in the scratch directory, where a cache with no
// directory of its own goes.
const twoStarts = (first, body, countStored, env = {}) =>
  inScratch({ ...modules, 'app/main.cjs': `${first}\n${body}` }, async (dir) => {
    const tmp = join(dir, 'tmp');
    const start = async () => {
      const before = await lastWrites(await filesIn(tmp));
      const printed = await output([join(dir, 'app/main.cjs')], { env: { ...unset, TMPDIR: tmp, ...env } });
      const files = await filesIn(tmp);
      return {
        printed: printed.trim(),
        stored: await countStored(files),
        wrote: !isDeepStrictEqual(await lastWrites(files), before),
      };
    };
    return [await start(), await start()];
  });

const packageStores = async (files) => {
  const maps = files.filter((file) => file.endsWith('MAP'));
  const entries = await Promise.all(maps.map(async (file) => Object.keys(JSON.parse(await readFile(file, 'utf8')))));
  return entries.flat().length;
};

const withNode = (body, env) =>
  twoStarts("require('node:module').enableCompileCache();", body, (files) => files.length, env);
const withPackage = (url, body, env) =>
  twoStarts(`require(${JSON.stringify(fileURLToPath(url))});`, body, packageStores, env);

const requires = "require('./one.cjs');";
const importsEsm = "import('./esm.mjs');";
const importsLazily = "require('./lazy.cjs')().then(console.log);";
const printed = (starts) => starts.map((start) => start.printed);
const stored = (starts) => starts.map((start) => start.stored);
// How many files the cache has while the process that fills it still runs.
const countFiles = `
  const found = require('node:fs').globSync('**/*', { cwd: process.env.TMPDIR, withFileTypes: true });
  console.log(found.filter((file) => file.isFile()).length);
`;

// Starts app/<file> of `dir` with the cache in app/cache: what it printed, and
// how many modules are stored after it.
const start = async (dir, file, env) => {
  const cache = join(dir, 'app/cache');
  const text = await output([join(dir, 'app', file)], { env: { ...unset, NODE_COMPILE_CACHE: cache, ...env } });
  return { text: text.trim(), stored: (await filesIn(cache)).length };
};

const directoryInUse = (env) =>
  inScratch(modules, async (dir) => {
    await start(dir, 'one.cjs', env);
    const { text, stored } = await start(dir, 'directory.cjs', env);
    return { directory: text.startsWith(join(dir, 'app/cache')) ? '<dir>/app/cache' : text, stored };
  });

// Fills a cache, copies the project with it to another place, starts it there.
const addedAfterMove = (env) =>
  inScratch(modules, async (dir) => {
    const before = await start(dir, 'one.cjs', env);
    await cp(join(dir, 'app'), join(dir, 'moved/app'), { recursive: true });
    const after = await start(join(dir, 'moved'), 'one.cjs', env);
    return after.stored - before.stored;
  });

// Fills a cache, then starts a module that is not in it.
const addedByNewModule = (env) =>
  inScratch(modules, async (dir) => {
    const before = await start(dir, 'one.cjs', {});
    const after = await start(dir, 'directory.cjs', env);
    return { inUse: after.text !== 'none', added: after.stored - before.stored };
  });

const enabling = `
  const { constants, enableCompileCache } = require('node:module');
  const { status } = enableCompileCache();
  console.log(Object.entries(constants.compileCacheStatus).find(([, value]) => value === status)[0]);
  ${requires}
`;
const statusOf = (env) =>
  inScratch({ ...modules, 'app/status.cjs': enabling }, async (dir) => {
    const tmp = join(dir, 'tmp');
    const status = await output([join(dir, 'app/status.cjs')], { env: { ...unset, TMPDIR: tmp, ...env } });
    return { status: status.trim(), stored: (await filesIn(tmp)).length };
  });

export default {
  apis: [
    'module:module.enableCompileCache',
    'module:module.flushCompileCache',
    'module:module.getCompileCacheDir',
    'module:module.constants.compileCacheStatus',
    'cli:NODE_COMPILE_CACHE',
    'cli:NODE_COMPILE_CACHE_PORTABLE',
    'cli:NODE_COMPILE_CACHE_READONLY',
    'cli:NODE_DISABLE_COMPILE_CACHE',
  ],
  reviewedAt: 'v26.15.1',
  replaces: {
    'v8-compile-cache@2.4.0': {
      default: {
        native: async () => stored(await withNode(requires)),
        package: async (_, { url }) => stored(await withPackage(url, requires)),
      },
      'default: second start': {
        improves:
          'a start that finds every module in the cache writes nothing; v8-compile-cache writes its files again at each exit',
        native: async () => (await withNode(requires))[1].wrote,
        package: async (_, { url }) => (await withPackage(url, requires))[1].wrote,
      },
      'default: turned off by a variable': {
        native: async () => stored(await withNode(requires, { NODE_DISABLE_COMPILE_CACHE: '1' })),
        package: async (_, { url }) => stored(await withPackage(url, requires, { DISABLE_V8_COMPILE_CACHE: '1' })),
      },
      'default: ES module': {
        improves: 'caches an ES module; v8-compile-cache stores only what require() compiles',
        native: async () => stored(await withNode(importsEsm)),
        package: async (_, { url }) => stored(await withPackage(url, importsEsm)),
      },
      'default: import() in a required module': {
        improves:
          'import() works in a module that require() loads; v8-compile-cache compiles it with no import callback, so it rejects with ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING',
        native: async () => printed(await withNode(importsLazily)),
        package: async (_, { url }) => printed(await withPackage(url, importsLazily)),
      },
      'default: stored before the process exits': {
        improves:
          'module.flushCompileCache() stores the cache while the process runs, for the children it starts; v8-compile-cache stores only at exit',
        native: async () =>
          printed(await withNode(`${requires}\nrequire('node:module').flushCompileCache();\n${countFiles}`))[0],
        package: async (_, { url }) => printed(await withPackage(url, `${requires}\n${countFiles}`))[0],
      },
    },
  },
  features: {
    NODE_COMPILE_CACHE: {
      effect: 'each start keeps the compiled code of its modules in the directory, with no change to the code',
      on: () => directoryInUse({}),
      off: () => directoryInUse({ NODE_COMPILE_CACHE: undefined }),
    },
    NODE_COMPILE_CACHE_PORTABLE: {
      effect: 'a project moved together with its cache reuses it: the next start stores nothing new',
      on: () => addedAfterMove({ NODE_COMPILE_CACHE_PORTABLE: '1' }),
      off: () => addedAfterMove({}),
    },
    NODE_COMPILE_CACHE_READONLY: {
      effect: 'the cache is in use, and a module that is not in it is not added',
      on: () => addedByNewModule({ NODE_COMPILE_CACHE_READONLY: '1' }),
      off: () => addedByNewModule({}),
    },
    NODE_DISABLE_COMPILE_CACHE: {
      effect: 'module.enableCompileCache() returns the status DISABLED and nothing is stored',
      on: () => statusOf({ NODE_DISABLE_COMPILE_CACHE: '1' }),
      off: () => statusOf({}),
    },
  },
};
