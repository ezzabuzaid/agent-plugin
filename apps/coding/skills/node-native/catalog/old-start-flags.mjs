// Older spellings of a Node start: flags the LTS made the default, renamed,
// refuses, deprecates or ignores, and the older call of a preload file. A flag
// whose current name has an entry of its own is in that entry. Each side starts
// its own Node in its own directory. A row with neither `gap` nor `improves`
// says the flag is noise: the feature it once turned on works the same without
// it, and nothing is said.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { run } from './support/child.mjs';
import { inScratch } from './support/scratch.mjs';

// What Node says about a start on stderr, without the text around it.
const remarks = /DEP\d+|\b[A-Z]\w*Warning\b|bad option|no longer supported/g;

// Starts Node with `args` among `files`: how it exited, what it printed, what
// it said about the start and, when `wrote` names one, a file the run left.
const start = ({ files, args, wrote }) =>
  inScratch(files, async (dir) => {
    const { code, stdout, stderr } = await run(args, { cwd: dir });
    const said = [...new Set(stderr.match(remarks))];
    return { code, stdout: stdout.trim(), said, ...(wrote && { wrote: await readFile(join(dir, wrote), 'utf8') }) };
  });
// The same start without Node's remarks, for a row about what the program does.
const effect = async (setup) => {
  const { code, stdout } = await start(setup);
  return { code, stdout };
};

// One program and the two ways to start it: `now` and `was` are the flags.
const row = ({ files, args }, { now = [], was, wrote }, observe = start) => ({
  native: () => observe({ files, args: [...now, ...args], wrote }),
  old: () => observe({ files, args: [...was, ...args], wrote }),
});
const app = (name, source, files = {}) => ({ files: { ...files, [name]: source }, args: [name] });
const wasm = (hex) => Buffer.from(`0061736d01000000${hex}`, 'hex');

const typescript = app('app.ts', 'const n: number = 1;\nconsole.log(n);');
const requireEsm = app('app.cjs', "try { console.log(require('./lib.mjs').two); } catch (error) { console.log(error.code); }", {
  'lib.mjs': 'export const two = 2;',
});
const importMeta = (args) => app('app.mjs', `console.log(import.meta.resolve(${args}));`);

// Each flag with a program that uses the feature the flag once turned on.
const noise = {
  '--experimental-strip-types': typescript,
  '--experimental-require-module': requireEsm,
  // No package.json: only the syntax says that app.js is an ES module.
  '--experimental-detect-module': app('app.js', "import { sep } from 'node:path';\nconsole.log(typeof sep, typeof import.meta.url);"),
  // The server is in the same process, on the loopback address.
  '--experimental-websocket': app(
    'app.cjs',
    String.raw`
const { createHash } = require('node:crypto');
const server = require('node:http').createServer();
server.on('upgrade', ({ headers }, socket) => {
  const accept = createHash('sha1').update(headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', 'Sec-WebSocket-Accept: ' + accept, '', ''].join('\r\n'));
});
server.listen(0, '127.0.0.1', () => {
  const socket = new WebSocket('ws://127.0.0.1:' + server.address().port);
  const end = (event) => { console.log(event.type); process.exit(); };
  socket.onopen = end;
  socket.onerror = end;
});`,
  ),
  '--experimental-global-navigator': app('app.cjs', 'console.log(navigator.userAgent, navigator.hardwareConcurrency > 0);'),
  '--experimental-repl-await': app(
    'app.cjs',
    String.raw`
const input = new (require('node:stream').PassThrough)();
require('node:repl').start({ input, output: process.stdout, prompt: '' });
input.end('await Promise.resolve(42)\n');`,
  ),
  '--experimental-sqlite': app(
    'app.mjs',
    "import { DatabaseSync } from 'node:sqlite';\nconsole.log(new DatabaseSync(':memory:').prepare('SELECT 42 AS n').get().n);",
  ),
  '--experimental-webstorage': app('app.cjs', "sessionStorage.setItem('a', '1');\nconsole.log(sessionStorage.getItem('a'));"),
  // The file is no real addon: ERR_DLOPEN_FAILED says import() took it for one.
  '--experimental-addon-modules': app('app.mjs', "await import('./x.node').catch((error) => console.log(error.code));", {
    'x.node': 'not an addon',
  }),
  '--experimental-fetch': app('app.mjs', "console.log(await (await fetch('data:text/plain,fetched')).text());"),
  '--experimental-abortcontroller': app(
    'app.cjs',
    "const controller = new AbortController();\ncontroller.signal.onabort = () => console.log(controller.signal.reason);\ncontroller.abort('stopped');",
  ),
  '--experimental-global-webcrypto': app(
    'app.mjs',
    "console.log(Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from('a'))).toString('hex'));",
  ),
  '--experimental-global-customevent': app(
    'app.cjs',
    "const target = new EventTarget();\ntarget.addEventListener('done', ({ detail }) => console.log(detail));\ntarget.dispatchEvent(new CustomEvent('done', { detail: 'sent' }));",
  ),
  '--experimental-json-modules': app('app.mjs', "import data from './data.json' with { type: 'json' };\nconsole.log(data.n);", {
    'data.json': '{"n":1}',
  }),
  // The module exports f(), which returns 42.
  '--experimental-wasm-modules': app('app.mjs', "import { f } from './f.wasm';\nconsole.log(f());", {
    'f.wasm': wasm('010501600001 7f 03020100 0705010166 0000 0a06010400412a0b'.replaceAll(' ', '')),
  }),
  '--experimental-modules': app('app.mjs', "import { two } from './lib.mjs';\nconsole.log(two);", { 'lib.mjs': 'export const two = 2;' }),
  '--experimental-top-level-await': app('app.mjs', "console.log(await Promise.resolve('awaited'));"),
  '--experimental-worker': app(
    'app.cjs',
    "const { Worker } = require('node:worker_threads');\nnew Worker(\"require('node:worker_threads').parentPort.postMessage('from a worker')\", { eval: true }).on('message', console.log);",
  ),
  '--experimental-report': app(
    'app.cjs',
    'process.report.excludeNetwork = true;\nconsole.log(process.report.getReport().header.nodejsVersion === process.version);',
  ),
  // The module exports a memory and an empty _start().
  '--experimental-wasi-unstable-preview1': app(
    'app.mjs',
    "import { readFile } from 'node:fs/promises';\nimport { WASI } from 'node:wasi';\nconst wasi = new WASI({ version: 'preview1' });\nconst { instance } = await WebAssembly.instantiate(await readFile('start.wasm'), wasi.getImportObject());\nconsole.log(wasi.start(instance));",
    { 'start.wasm': wasm('01040160000003020100050301000007130206 6d656d6f72790200065f737461727400000a040102000b'.replaceAll(' ', '')) },
  ),
  '--unhandled-rejections=throw': app('app.cjs', "process.on('exit', (code) => console.log('exit', code));\nPromise.reject(new Error('unhandled'));"),
  '--experimental-import-meta-resolve': importMeta("'node:fs'"),
};

const testFile = (source) => `const { test } = require('node:test');\n${source}`;
const snapshot = app('app.test.cjs', testFile("test('snapshot', (t) => t.assert.snapshot({ n: 1 }));"));
// The second file passes only in the process of the first.
const twoTestFiles = {
  files: {
    'a.test.cjs': testFile("test('a', () => { globalThis.shared = true; });"),
    'b.test.cjs': testFile("test('b', (t) => t.assert.strictEqual(globalThis.shared, true));"),
  },
  args: ['a.test.cjs', 'b.test.cjs'],
};
const isolation = (flag) => ['--test', '--test-reporter=dot', `${flag}=none`];

const typeless = 'console.log(this === undefined);';
const refused = (instead) => `Node refuses the old flag (bad option, exit 9); ${instead}`;

// A module hook that changes the source of app.mjs, `async` or not.
const hook = (keyword, wait) =>
  `${keyword} function load(url, context, nextLoad) {\n  const loaded = ${wait} nextLoad(url, context);\n  return url.endsWith('/app.mjs') ? { ...loaded, source: String(loaded.source).replace('plain', 'hooked') } : loaded;\n}`;
const asyncHook = hook('async', 'await');
const syncHook = hook('', '');

// app.mjs started with the hook in hooks.mjs, which a flag names or a file that
// --import preloads installs.
const hooked = (load, args, files = {}) => ({
  files: { 'app.mjs': "console.log('plain');", 'hooks.mjs': `export ${load}`, ...files },
  args: [...args, 'app.mjs'],
});
const preloaded = (load, source) => hooked(load, ['--import', './preload.mjs'], { 'preload.mjs': source });
const withRegisterHooks = (load) =>
  preloaded(load, "import { registerHooks } from 'node:module';\nimport { load } from './hooks.mjs';\nregisterHooks({ load });");
const withRegister = () => preloaded(asyncHook, "import { register } from 'node:module';\nregister('./hooks.mjs', import.meta.url);");
const awaits = 'a registerHooks() hook is synchronous: one that awaits (a fetch of the source) fails';

const loader = (flag) => {
  const now = '--import with a file that calls module.registerHooks()';
  const old = (observe) => () => observe(hooked(asyncHook, [flag, './hooks.mjs']));
  return {
    [flag]: {
      now,
      improves: 'Node prints an ExperimentalWarning for the old flag, which may be removed',
      native: () => start(withRegisterHooks(syncHook)),
      old: old(start),
    },
    [`${flag}: what the hook does`]: { now, native: () => effect(withRegisterHooks(syncHook)), old: old(effect) },
    [`${flag}: async hook`]: { now, gap: awaits, native: () => effect(withRegisterHooks(asyncHook)), old: old(effect) },
  };
};

export default {
  apis: [
    'cli:--import',
    'cli:--no-require-module',
    'cli:--test-isolation',
    'cli:--trace-event-categories',
    'cli:--unhandled-rejections',
    'esm:import.meta.resolve',
    'module:module.registerHooks',
  ],
  reviewedAt: 'v26.15.1',
  spellings: {
    ...Object.fromEntries(Object.entries(noise).map(([flag, program]) => [flag, { now: null, ...row(program, { was: [flag] }) }])),
    '--experimental-import-meta-resolve: second argument': {
      now: null,
      gap: 'import.meta.resolve() reads its second argument, the URL to resolve from, only with the flag',
      ...row(importMeta("'./x.js', 'file:///elsewhere/app.js'"), { was: ['--experimental-import-meta-resolve'] }, async (setup) => {
        const { code, stdout } = await effect(setup);
        return { code, fromSecondArgument: stdout === 'file:///elsewhere/x.js' };
      }),
    },
    '--experimental-test-snapshots': {
      now: null,
      ...row(snapshot, {
        now: ['--test-reporter=dot', '--test-update-snapshots'],
        was: ['--test-reporter=dot', '--test-update-snapshots', '--experimental-test-snapshots'],
        wrote: 'app.test.cjs.snapshot',
      }),
    },

    '--experimental-test-isolation': {
      now: '--test-isolation',
      ...row(twoTestFiles, {
        now: isolation('--test-isolation'),
        was: isolation('--experimental-test-isolation'),
      }),
    },
    '--trace-events-enabled': {
      now: '--trace-event-categories v8,node,node.async_hooks',
      ...row(app('app.cjs', "console.log(require('node:trace_events').getEnabledCategories());"), {
        now: ['--trace-event-categories', 'v8,node,node.async_hooks'],
        was: ['--trace-events-enabled'],
      }),
    },
    '--no-experimental-require-module': {
      now: '--no-require-module',
      ...row(requireEsm, {
        now: ['--no-require-module'],
        was: ['--no-experimental-require-module'],
      }),
    },

    '--experimental-policy': {
      now: null,
      improves: refused('policies are gone and nothing replaces them, so the start goes without it'),
      ...row(app('app.cjs', "console.log('started');", { 'policy.json': '{}' }), { was: ['--experimental-policy=policy.json'] }),
    },
    // `this` is undefined at the top of an ES module only, and app.js has no
    // syntax that gives its type away.
    '--experimental-default-type=module': {
      now: '"type": "module" in package.json',
      improves: refused('"type": "module" in package.json says it'),
      native: () => start(app('app.js', typeless, { 'package.json': '{"type":"module"}' })),
      old: () => start({ ...app('app.js', typeless), args: ['--experimental-default-type=module', 'app.js'] }),
    },
    // An enum runs on neither side; strip-types.mjs has that gap.
    '--experimental-transform-types': {
      now: null,
      improves: refused('TypeScript whose types only need erasing runs with no flag'),
      ...row(typescript, { was: ['--experimental-transform-types'] }),
    },

    ...loader('--loader'),
    ...loader('--experimental-loader'),

    // The import has no file extension, which fails with the flag and without.
    '--experimental-specifier-resolution=node': {
      now: null,
      ...row(
        app('app.mjs', "await import('./lib').then(({ two }) => console.log(two), (error) => console.log(error.code));", {
          'lib.mjs': 'export const two = 2;',
          'lib.js': 'exports.two = 2;',
        }),
        { was: ['--experimental-specifier-resolution=node'] },
      ),
    },
    '--use-largepages=on': {
      now: null,
      improves: 'the flag does nothing any more, and Node prints that it is no longer supported',
      ...row(app('app.cjs', "console.log('started');"), { was: ['--use-largepages=on'] }),
    },
  },
  // An older call in the file that --import preloads: the start does not show it.
  idioms: {
    moduleRegister: {
      seed: '\\bregister\\b[^;\'"]*\\bfrom\\s*[\'"](?:node:)?module[\'"]|\\b[mM]odule\\.register\\(',
      improves: 'module.register() is deprecated: Node prints DEP0205',
      native: () => start(withRegisterHooks(syncHook)),
      idiom: () => start(preloaded(asyncHook, "import { register } from 'node:module';\nregister('./hooks.mjs', import.meta.url);")),
    },
    'moduleRegister: what the hook does': {
      native: () => effect(withRegisterHooks(syncHook)),
      idiom: () => effect(withRegister()),
    },
    'moduleRegister: async hook': {
      gap: awaits,
      native: () => effect(withRegisterHooks(asyncHook)),
      idiom: () => effect(withRegister()),
    },
  },
};
