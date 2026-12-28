// The permission model: a process that can touch only what its start command
// allows, and an audit of what it touches.
import { join } from 'node:path';
import { output, run } from './support/child.mjs';
import { inScratch } from './support/scratch.mjs';
import { refused } from './support/server.mjs';

const files = {
  'inside/data.txt': 'inside',
  'outside/data.txt': 'outside',
  'outside/addon.node': 'not a native library',
};

// One attempt per resource, run in a child as `node <flags> -e <attempt> <dir>`,
// with the arguments that `given` adds.
// It prints 'allowed', or the code of the error the attempt failed with.
const attempt = (source) => `
  const report = (error) => console.log(error?.code ?? 'allowed');
  const dir = process.argv[1];
  try { ${source} } catch (error) { report(error); }
`;
const readOutside = attempt("require('node:fs').readFileSync(dir + '/outside/data.txt'); report();");

const resources = {
  'file write': {
    grant: '--allow-fs-write',
    value: (dir) => dir,
    source: attempt("require('node:fs').writeFileSync(dir + '/outside/new.txt', 'x'); report();"),
  },
  'child process': {
    grant: '--allow-child-process',
    source: attempt("report(require('node:child_process').spawnSync(process.execPath, ['-e', '0']).error);"),
  },
  worker: {
    grant: '--allow-worker',
    source: attempt("new (require('node:worker_threads').Worker)('', { eval: true }).on('exit', () => report());"),
  },
  // The file is no library, so no compiler is needed: an allowed load reaches
  // the system loader (ERR_DLOPEN_FAILED), a refused one stops before it.
  'native addon': {
    grant: '--allow-addons',
    source: attempt("process.dlopen({ exports: {} }, dir + '/outside/addon.node'); report();"),
  },
  // An allowed connection reaches the system, which refuses it.
  network: {
    grant: '--allow-net',
    given: refused,
    source: attempt(`
      const { hostname, port } = new URL(process.argv[2]);
      const socket = require('node:net').connect(port, hostname);
      socket.on('error', report).on('connect', () => { report(); socket.destroy(); });
    `),
  },
};

const start = (source, flagsOf, ...args) =>
  inScratch(files, async (dir) => (await output([...flagsOf(dir), '-e', source, dir, ...args])).trim());
const nothing = (call) => call();

const reads = (flagsOf) =>
  inScratch(files, async (dir) => {
    const read = async (file) => {
      const source = attempt(`require('node:fs').readFileSync(dir + '/${file}'); report();`);
      return (await output([...flagsOf(dir), '-e', source, dir])).trim();
    };
    return { inside: await read('inside/data.txt'), outside: await read('outside/data.txt') };
  });

// Reads a file no flag allows, and prints what the audit channel published.
const audited = `
  require('node:diagnostics_channel').subscribe('node:permission-model:fs', ({ permission, resource }) => {
    console.log(permission, resource.slice(process.argv[1].length));
  });
  ${readOutside}
`;

export default {
  apis: [
    'cli:--permission',
    'cli:--permission-audit',
    'cli:--allow-fs-read',
    'cli:--allow-fs-write',
    'cli:--allow-child-process',
    'cli:--allow-worker',
    'cli:--allow-addons',
    'cli:--allow-net',
  ],
  reviewedAt: 'v26.15.1',
  features: {
    '--permission': {
      effect: 'a file read outside the paths of --allow-fs-read throws ERR_ACCESS_DENIED',
      on: () => reads((dir) => ['--permission', `--allow-fs-read=${join(dir, 'inside')}`]),
      off: () => reads(() => []),
    },
    '--allow-fs-read': {
      effect: 'under --permission, the files below the path it names can be read',
      on: () => start(readOutside, (dir) => ['--permission', `--allow-fs-read=${dir}`]),
      off: () => start(readOutside, () => ['--permission']),
    },
    ...Object.fromEntries(
      Object.entries(resources).flatMap(([resource, { grant, value, given = nothing, source }]) => [
        [
          `--permission: ${resource}`,
          {
            effect: `a ${resource} is refused unless the command has ${grant}`,
            on: () => given((...args) => start(source, () => ['--permission'], ...args)),
            off: () => given((...args) => start(source, () => [], ...args)),
          },
        ],
        [
          grant,
          {
            effect: `under --permission, a ${resource} is allowed`,
            on: () => given((...args) => start(source, (dir) => ['--permission', value ? `${grant}=${value(dir)}` : grant], ...args)),
            off: () => given((...args) => start(source, () => ['--permission'], ...args)),
          },
        ],
      ]),
    ),
    '--permission-audit': {
      effect:
        'an access that --permission would refuse goes through and is published on the node:permission-model:* diagnostics channels',
      on: () => start(audited, () => ['--permission-audit']),
      off: () => start(audited, () => []),
    },
    '--permission-audit: beside --permission': {
      effect: 'the audit wins over --permission: nothing is refused any more',
      on: () => start(readOutside, () => ['--permission', '--permission-audit']),
      off: () => start(readOutside, () => ['--permission']),
    },
  },
  spellings: {
    '--experimental-permission': {
      now: '--permission',
      improves: 'Node refuses the experimental name as a bad option (exit 9); the flag is --permission',
      native: async () => (await run(['--permission', '-e', '0'])).code,
      old: async () => (await run(['--experimental-permission', '-e', '0'])).code,
    },
  },
};
