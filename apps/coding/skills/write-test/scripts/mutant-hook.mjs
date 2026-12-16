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
// carrier is outside the run: the hook records it as `outside`. Async spawns
// (spawn, exec, execFile, fork) are seen on Node's
// tracing:child_process.spawn:start channel, which spawnSync, execFileSync
// and execSync do not publish to, so those three are wrapped; a worker is
// seen in the Worker wrap. In the main run the hook never changes a launch's
// env. A spec with `confirming: true` is the confirming run, which mutate.mjs
// makes when a run with outside launches passes: there the hook gives each
// such launch the carrier, joined to the NODE_OPTIONS it has, in the place it
// saw the launch. The channel publishes the child's envPairs before Node's
// spawn reads them (lib/internal/child_process.js, Node 26.13.1), so an async
// launch gets the carrier in its envPairs; a sync launch gets an env with it;
// a worker gets it in its env's NODE_OPTIONS, or in its execArgv when it
// shares the process's env. It still records each such launch as `outside`.
// A test runner that a process of the run starts is recorded as `testRunner`
// (its arguments) with the directory it starts in: each launch, async or
// sync, carrier or not, whose arguments name --test-reporter. Node's test
// runner process loads its --test-reporter modules itself and never runs an
// --import preload: it hands those to each test file's process (Node
// 26.13.1). So the hook never runs where a reporter loads, and mutate.mjs
// reads from these records which mutated files a nested runner loads as
// reporters. A shell launch (exec, execSync) has its command in one argument.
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
import { resolve } from 'node:path';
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
  for (const run of runs.values())
    mutated = run.apply(url, mutated ?? source) ?? mutated;
  return mutated;
}

// The code of a failed system call, such as ENOENT.
const codeOf = (error) =>
  Error.isError(error) && 'code' in error ? String(error.code) : undefined;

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
      appendFileSync(
        mutant.log,
        `${JSON.stringify({ pid: process.pid, thread: workerThreads.threadId, ...entry })}\n`,
      );
    } catch (error) {
      // A log whose folder is gone or that cannot be written reads as "never
      // loaded", which is INVALID, not a verdict.
      const code = codeOf(error);
      if (
        code === undefined ||
        !['ENOENT', 'EACCES', 'EPERM', 'EROFS'].includes(code)
      )
        throw error;
    }
  };

  // Node resolves a module to its real path, so the edits are keyed the same way.
  const editsByUrl = new Map();
  for (const edit of mutant?.edits ?? []) {
    try {
      const url = pathToFileURL(realpathSync(edit.file)).href;
      editsByUrl.set(url, [...(editsByUrl.get(url) ?? []), edit]);
    } catch (error) {
      // A file deleted after mutate.mjs checked it: never loaded, so INVALID.
      if (codeOf(error) !== 'ENOENT') throw error;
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

  if (editsByUrl.size)
    install(spec, editsByUrl, apply, record, mutant.confirming === true);
  return { apply };
}

function install(spec, editsByUrl, apply, record, confirming) {
  // The source this thread's hook returned, by the path of each mutated file.
  const served = new Map();

  registerHooks({
    load(url, context, nextLoad) {
      const result = nextLoad(url, context);
      const file = url.replace(/[?#].*/s, '');
      if (!editsByUrl.has(file)) return result;
      try {
        const original =
          result.source == null
            ? readFileSync(fileURLToPath(file), 'utf8')
            : typeof result.source === 'string'
              ? result.source
              : new TextDecoder().decode(result.source);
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
  const mutatedFiles = new Set(
    [...editsByUrl.keys()].map((url) => fileURLToPath(url)),
  );
  const handled = new Map();
  for (const [extension, handler] of Object.entries(Module._extensions)) {
    Module._extensions[extension] = function (module, filename) {
      if (!mutatedFiles.has(filename))
        return handler.call(this, module, filename);
      const own = Object.hasOwn(module, '_compile');
      const next = module._compile;
      const restore = () => {
        if (module._compile !== first) return;
        if (own) module._compile = next;
        else Reflect.deleteProperty(module, '_compile');
      };
      /** @this {NodeJS.Module} */
      function first(content, compiledFilename, ...rest) {
        restore();
        handled.set(filename, content === served.get(filename));
        return next.call(this, content, compiledFilename, ...rest);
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
    if (mutatedFiles.has(filename) && handled.get(filename) !== true)
      record({ url: pathToFileURL(filename).href, unserved: true });
    return compile.call(this, content, filename, ...rest);
  };

  // The carrier exactly as mutate.mjs writes it into NODE_OPTIONS.
  const carrierUrl = new URL(import.meta.url.replace(/[?#].*/s, ''));
  carrierUrl.searchParams.set('mutant', spec);
  const carrier = `--import=${carrierUrl.href}`;
  const carries = (env) =>
    typeof env?.NODE_OPTIONS === 'string' && env.NODE_OPTIONS.includes(carrier);
  // A long argument, such as the script of `sh -c` that a launcher wraps
  // around its program, is cut in its middle, so the program and the
  // arguments after it still show.
  const shown = (part) => {
    const text = String(part);
    return text.length <= 200
      ? text
      : `${text.slice(0, 100)}…${text.slice(-80)}`;
  };
  const outside = (parts) => record({ outside: parts.map(shown).join(' ') });
  const testRunner = (parts, cwd) => {
    const args = parts.map(String);
    if (!args.some((arg) => arg.includes('--test-reporter'))) return;
    record({
      testRunner: args,
      cwd: resolve(
        cwd instanceof URL ? fileURLToPath(cwd) : String(cwd ?? '.'),
      ),
    });
  };

  // The NODE_OPTIONS a launch outside the run gets in the confirming run.
  const withCarrier = (nodeOptions) =>
    [nodeOptions, carrier].filter(Boolean).join(' ');

  // spawn, exec, execFile and fork: envPairs is the env the child gets, read
  // by Node's spawn after this channel's subscribers return.
  diagnosticsChannel.subscribe(
    'tracing:child_process.spawn:start',
    ({ options }) => {
      const at =
        options?.envPairs?.findIndex((pair) =>
          pair.startsWith('NODE_OPTIONS='),
        ) ?? -1;
      const nodeOptions = options?.envPairs?.[at]?.slice(
        'NODE_OPTIONS='.length,
      );
      const command = [options?.file, ...(options?.args?.slice(1) ?? [])];
      testRunner(command, options?.cwd);
      if (nodeOptions?.includes(carrier)) return;
      outside(command);
      if (!confirming || !Array.isArray(options?.envPairs)) return;
      const pair = `NODE_OPTIONS=${withCarrier(nodeOptions)}`;
      if (at === -1) options.envPairs.push(pair);
      else options.envPairs[at] = pair;
    },
  );

  // execFileSync and execSync call the module's own spawnSync, not this
  // export, so no launch is recorded twice. Each launcher's options sit at
  // the index `optionsAt` gives: the first object after the file (or the
  // command), else the place an options object goes.
  const isOptions = (arg) =>
    arg !== null && typeof arg === 'object' && !Array.isArray(arg);
  const optionsAt = (args, from) => {
    const found = args.findIndex(
      (arg, index) => index >= from && isOptions(arg),
    );
    return found === -1 ? from : found;
  };
  const fileAndArgs = (args) => [
    args[0],
    ...(Array.isArray(args[1]) ? args[1] : []),
  ];
  const afterArgs = (args) => optionsAt(args, Array.isArray(args[1]) ? 2 : 1);
  const syncLaunchers = {
    spawnSync: { at: afterArgs, command: fileAndArgs },
    execFileSync: { at: afterArgs, command: fileAndArgs },
    execSync: {
      at: (args) => optionsAt(args, 1),
      command: (args) => [args[0]],
    },
  };
  for (const [name, { at, command }] of Object.entries(syncLaunchers)) {
    const launch = childProcess[name];
    childProcess[name] = function (...args) {
      const index = at(args);
      const options = isOptions(args[index]) ? args[index] : undefined;
      const env = options?.env ?? process.env;
      testRunner(command(args), options?.cwd);
      if (carries(env)) return launch.apply(this, args);
      outside(command(args));
      if (!confirming) return launch.apply(this, args);
      const given = [...args];
      given[index] = {
        ...options,
        env: { ...env, NODE_OPTIONS: withCarrier(env.NODE_OPTIONS) },
      };
      return launch.apply(this, given);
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
  // no prefix, except in the confirming run, which gives it the carrier.
  const hook = import.meta.filename;
  const prefix = `process.getBuiltinModule('node:module').createRequire(${JSON.stringify(hook)})(${JSON.stringify(hook)}).serve(${JSON.stringify(spec)});\n`;
  const Base = workerThreads.Worker;
  workerThreads.Worker = class Worker extends Base {
    constructor(source, options) {
      const shared = options?.env === workerThreads.SHARE_ENV;
      const env =
        options?.env === undefined || shared ? process.env : options.env;
      const kept =
        carries(env) ||
        (options?.execArgv ?? process.execArgv).includes(carrier);
      if (!kept)
        outside([`new Worker(${options?.eval ? 'eval' : String(source)})`]);
      // A worker that shares the process's env cannot get its own
      // NODE_OPTIONS, so it gets the carrier in its execArgv.
      let given = options;
      if (!kept && confirming) {
        given = shared
          ? {
              ...options,
              execArgv: [...(options.execArgv ?? process.execArgv), carrier],
            }
          : {
              ...options,
              env: { ...env, NODE_OPTIONS: withCarrier(env.NODE_OPTIONS) },
            };
      }
      const reached = kept || confirming;
      super(
        reached && options?.eval && typeof source === 'string'
          ? prefix + source
          : source,
        given,
      );
    }
  };
  syncBuiltinESMExports();
}
