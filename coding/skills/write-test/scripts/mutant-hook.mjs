// Loaded by mutate.mjs into every Node process of one in-memory mutant run,
// through NODE_OPTIONS=--import. As Node loads a mutated file, its source gets
// each edit's `find` replaced with `replace`; the file on disk never changes,
// so other processes and sessions working in the same tree never see the
// mutant. A TypeScript source is edited before Node strips its types, and
// `require()` goes through the same hook as `import`. The module load hook is
// the one route a mutant takes: a read of the file through fs gets the bytes
// on disk.
//
// NODE_OPTIONS is the carrier, and the only one: mutate.mjs adds
// `--import=<this file's URL>?mutant=<spec file>` to it, and the spec file
// holds the mutant: { log, edits: [{ file, find, replace }] } with absolute
// file paths. A launcher that builds its child's env keeps the mutant by
// keeping NODE_OPTIONS, as Go's testscript keeps GOCOVERDIR.
//
// It reaches native import and require; tsx loaded with --import, its CLI or
// its register API; and tsx's tsImport(), whose URL carries a ?tsx-namespace
// query, since a load is matched by its file without the query. It reaches
// worker threads: a worker started from a file and an eval worker of ES module
// syntax run the --import preload, and an eval worker whose source runs as a
// CommonJS script, which skips the preload, gets its source prefixed with a
// call of this hook's serve(spec).
//
// A child process or worker started with an env whose NODE_OPTIONS lacks the
// carrier is outside the run: the hook records it as `outside` and never
// changes its env. Async spawns are seen on Node's
// tracing:child_process.spawn:start channel, which spawnSync, execFileSync
// and execSync do not publish to, so those three are wrapped; a worker is
// seen in the Worker wrap. mutate.mjs turns a pass with an outside launch into
// INVALID, never SURVIVED.
//
// A load the hook did not serve is recorded as unserved: Node's CommonJS
// loader compiled a mutated file from a source other than the one this hook
// returned, because a loader read the file itself. tsx's CommonJS hook does
// (promptfoo loads its extensions that way), and so does tsx's module loader
// for a .ts of a package with no "type": it calls on to this hook, then hands
// Node its own build of the file on disk.
//
// Each thread that loads a mutated file appends one JSON line to `log`, so
// mutate.mjs can tell a mutant the tests never ran from one they ran and
// missed. Nothing here throws: a throw inside a test process would fail the
// test and read as CAUGHT.
import childProcess from 'node:child_process';
import diagnosticsChannel from 'node:diagnostics_channel';
import { appendFileSync, readFileSync, realpathSync } from 'node:fs';
import Module, { registerHooks, syncBuiltinESMExports } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import workerThreads from 'node:worker_threads';

// The runs this thread serves, by spec file, shared by every instance of this
// module in the thread: the --import preload (its URL names the spec),
// vitest-run.mjs's plain import and an eval worker's require (theirs do not).
// A run under another run's proof has both carriers in NODE_OPTIONS, and each
// spec is served once.
const RUNS = Symbol.for('write-test.mutant');
const runs = (globalThis[RUNS] ??= new Map());

// Serves the mutant of the spec file `spec` in this thread, once.
export function serve(spec) {
  if (!runs.has(spec)) runs.set(spec, start(spec));
}

const preloaded = new URL(import.meta.url).searchParams.get('mutant');
if (preloaded !== null) serve(preloaded);

// The mutant's source of the file at `url` (a file: URL of its real path) as
// a loader got `source`, logged as one load of this thread; undefined for a
// file no run's mutant edits, and for one whose `find` does not match exactly
// once in `source`, which is logged as not applied. vitest-run.mjs's Vite
// plugin serves a mutant through it.
export function applyMutant(url, source) {
  let mutated;
  for (const run of runs.values()) mutated = run.apply(url, mutated ?? source) ?? mutated;
  return mutated;
}

function readMutant(spec) {
  try {
    return JSON.parse(readFileSync(spec, 'utf8'));
  } catch {
    // A spec removed after its run ended: nothing to serve.
    return null;
  }
}

function start(spec) {
  const mutant = readMutant(spec);

  const record = (entry) => {
    try {
      appendFileSync(mutant.log, `${JSON.stringify({ pid: process.pid, thread: workerThreads.threadId, ...entry })}\n`);
    } catch {
      // An unwritable log reads as "never loaded", which is INVALID, not a verdict.
    }
  };

  // Node resolves a module to its real path, so the edits are keyed the same way.
  const editsByUrl = new Map();
  for (const edit of mutant?.edits ?? []) {
    try {
      const url = pathToFileURL(realpathSync(edit.file)).href;
      editsByUrl.set(url, [...(editsByUrl.get(url) ?? []), edit]);
    } catch {
      // A file deleted after mutate.mjs checked it: never loaded, so INVALID.
    }
  }

  const apply = (url, source) => {
    const edits = editsByUrl.get(url);
    if (!edits) return undefined;
    let mutated = source;
    for (const { find, replace } of edits) {
      const count = mutated.split(find).length - 1;
      if (count !== 1) {
        record({ url, applied: false, count });
        return undefined;
      }
      mutated = mutated.replace(find, () => replace);
    }
    record({ url, applied: true });
    return mutated;
  };

  if (editsByUrl.size) install(spec, editsByUrl, apply, record);
  return { apply };
}

function install(spec, editsByUrl, apply, record) {
  // The source this thread's hook returned, by the path of each mutated file.
  const served = new Map();

  registerHooks({
    load(url, context, nextLoad) {
      const result = nextLoad(url, context);
      const file = url.split(/[?#]/)[0];
      if (!editsByUrl.has(file)) return result;
      try {
        const original = result.source == null ? readFileSync(fileURLToPath(file), 'utf8') : Buffer.from(result.source).toString('utf8');
        const source = apply(file, original);
        if (source === undefined) return result;
        served.set(fileURLToPath(file), source);
        return { ...result, source };
      } catch {
        // An unreadable source runs unmutated and is logged as never loaded: INVALID.
        return result;
      }
    },
  });

  // Node's own CommonJS handlers take a module's source from the load hooks
  // and pass it to the module's _compile. A mutated file is served when that
  // first _compile gets the text this hook returned; a transform between the
  // handler and Module.prototype._compile (pirates, which @babel/register
  // uses) starts from that text. A Module.prototype._compile of a mutated file
  // that no served handler call leads to compiles a source some loader read
  // itself.
  const mutatedFiles = new Set([...editsByUrl.keys()].map((url) => fileURLToPath(url)));
  const handled = new Map();
  for (const [extension, handler] of Object.entries(Module._extensions)) {
    Module._extensions[extension] = function (module, filename) {
      if (!mutatedFiles.has(filename)) return handler.call(this, module, filename);
      const own = Object.hasOwn(module, '_compile');
      const next = module._compile;
      const restore = () => {
        if (module._compile !== first) return;
        if (own) module._compile = next;
        else delete module._compile;
      };
      function first(content, ...rest) {
        restore();
        handled.set(filename, content === served.get(filename));
        return next.call(this, content, ...rest);
      }
      module._compile = first;
      try {
        return handler.call(this, module, filename);
      } finally {
        restore();
        handled.delete(filename);
      }
    };
  }
  const compile = Module.prototype._compile;
  Module.prototype._compile = function (content, filename, ...rest) {
    if (mutatedFiles.has(filename) && handled.get(filename) !== true) record({ url: pathToFileURL(filename).href, unserved: true });
    return compile.call(this, content, filename, ...rest);
  };

  // The carrier exactly as mutate.mjs writes it into NODE_OPTIONS.
  const carrierUrl = new URL(import.meta.url.split(/[?#]/)[0]);
  carrierUrl.searchParams.set('mutant', spec);
  const carrier = `--import=${carrierUrl.href}`;
  const carries = (env) => typeof env?.NODE_OPTIONS === 'string' && env.NODE_OPTIONS.includes(carrier);
  const outside = (command) => record({ outside: command.slice(0, 300) });

  // spawn, exec, execFile and fork: envPairs is the env the child gets.
  diagnosticsChannel.subscribe('tracing:child_process.spawn:start', ({ options }) => {
    const nodeOptions = options?.envPairs?.find((pair) => pair.startsWith('NODE_OPTIONS='));
    if (!nodeOptions?.includes(carrier)) outside([options?.file, ...(options?.args?.slice(1) ?? [])].join(' '));
  });

  // execFileSync and execSync call the module's own spawnSync, not this
  // export, so no launch is recorded twice.
  const optionsOf = (args, from) => args.slice(from).find((arg) => arg !== null && typeof arg === 'object' && !Array.isArray(arg));
  const fileAndArgs = (args) => [args[0], ...(Array.isArray(args[1]) ? args[1] : [])].join(' ');
  const syncLaunchers = {
    spawnSync: (args) => [optionsOf(args, 1), fileAndArgs(args)],
    execFileSync: (args) => [optionsOf(args, 1), fileAndArgs(args)],
    execSync: (args) => [optionsOf(args, 1), String(args[0])],
  };
  for (const [name, describe] of Object.entries(syncLaunchers)) {
    const launch = childProcess[name];
    childProcess[name] = function (...args) {
      const [options, command] = describe(args);
      if (!carries(options?.env ?? process.env)) outside(command);
      return launch.apply(this, args);
    };
  }

  // An eval worker whose source runs as a CommonJS script skips the --import
  // preload, so its source calls this hook's serve() first. The prefix works
  // in script and ES module source alike; a plain require() is a SyntaxError
  // in ES module source. A worker reads the preload from its env's
  // NODE_OPTIONS and from its execArgv, which it inherits from the process:
  // node --test hands each test file's process its --import flags in
  // execArgv, so a worker of a test with `env: {}` still runs the preload
  // (Node 26.13.1). A worker with the carrier in neither is outside: it gets
  // no prefix.
  const hook = fileURLToPath(import.meta.url);
  const prefix = `process.getBuiltinModule('node:module').createRequire(${JSON.stringify(hook)})(${JSON.stringify(hook)}).serve(${JSON.stringify(spec)});\n`;
  const Base = workerThreads.Worker;
  workerThreads.Worker = class Worker extends Base {
    constructor(source, options) {
      const env = options?.env === undefined || options.env === workerThreads.SHARE_ENV ? process.env : options.env;
      const kept = carries(env) || (options?.execArgv ?? process.execArgv).includes(carrier);
      if (!kept) outside(`new Worker(${options?.eval ? 'eval' : String(source)})`);
      super(kept && options?.eval && typeof source === 'string' ? prefix + source : source, options);
    }
  };
  syncBuiltinESMExports();
}
