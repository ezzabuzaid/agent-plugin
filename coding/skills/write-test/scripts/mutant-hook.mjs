// Loaded by mutate.mjs into every Node process of one in-memory mutant run,
// through NODE_OPTIONS=--import. As Node loads a mutated file, its source gets
// each edit's `find` replaced with `replace`; the file on disk never changes,
// so other processes and sessions working in the same tree never see the
// mutant. A TypeScript source is edited before Node strips its types, and
// `require()` goes through the same hook as `import`. The module load hook is
// the one route a mutant takes: a read of the file through fs gets the bytes
// on disk.
//
// It reaches native import and require; tsx loaded with --import, its CLI or
// its register API; and tsx's tsImport(), whose URL carries a ?tsx-namespace
// query, since a load is matched by its file without the query. It reaches
// worker threads: a worker started from a file and an eval worker of ES module
// syntax run the --import preload, and an eval worker whose source runs as a
// CommonJS script, which skips the preload, gets its source prefixed with a
// require of this hook. A process or worker started with an env that drops
// this run's variables is outside the run.
//
// A load the hook did not serve is recorded as unserved: Node's CommonJS
// loader compiled a mutated file from a source other than the one this hook
// returned, because a loader read the file itself. tsx's CommonJS hook does
// (promptfoo loads its extensions that way), and so does tsx's module loader
// for a .ts of a package with no "type": it calls on to this hook, then hands
// Node its own build of the file on disk.
//
// WRITE_TEST_MUTANT holds the mutant: { log, edits: [{ file, find, replace }] }
// with absolute file paths. Each thread that loads a mutated file appends one
// JSON line to `log`, so mutate.mjs can tell a mutant the tests never ran from
// one they ran and missed. Nothing here throws: a throw inside a test process
// would fail the test and read as CAUGHT.
import { appendFileSync, readFileSync, realpathSync } from 'node:fs';
import Module, { registerHooks, syncBuiltinESMExports } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import workerThreads from 'node:worker_threads';

const mutant = (() => {
  try {
    return JSON.parse(process.env.WRITE_TEST_MUTANT ?? 'null');
  } catch {
    return null;
  }
})();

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

// Once per thread: a thread can run this hook from the --import preload and
// from an eval worker's prefix.
const installed = Symbol.for(`write-test.mutant-hook ${import.meta.url}`);
if (editsByUrl.size && !globalThis[installed]) {
  globalThis[installed] = true;
  install();
}

function record(entry) {
  try {
    appendFileSync(mutant.log, `${JSON.stringify({ pid: process.pid, thread: workerThreads.threadId, ...entry })}\n`);
  } catch {
    // An unwritable log reads as "never loaded", which is INVALID, not a verdict.
  }
}

// The mutant's source of the file at `url` (a file: URL of its real path) as
// a loader got `source`, logged as one load of this thread; undefined for a
// file the mutant does not edit, and for one whose `find` does not match
// exactly once in `source`, which is logged as not applied. The load hook
// below and vitest-run.mjs's Vite plugin serve a mutant through it.
export function applyMutant(url, source) {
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
}

function install() {
  // The source this thread's hook returned, by the path of each mutated file.
  const served = new Map();

  registerHooks({
    load(url, context, nextLoad) {
      const result = nextLoad(url, context);
      const file = url.split(/[?#]/)[0];
      if (!editsByUrl.has(file)) return result;
      try {
        const original = result.source == null ? readFileSync(fileURLToPath(file), 'utf8') : Buffer.from(result.source).toString('utf8');
        const source = applyMutant(file, original);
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

  // An eval worker whose source runs as a CommonJS script skips the --import
  // preload, so its source requires this hook first. The prefix works in
  // script and ES module source alike; a plain require() is a SyntaxError in
  // ES module source.
  const hook = fileURLToPath(import.meta.url);
  const prefix = `process.getBuiltinModule('node:module').createRequire(${JSON.stringify(hook)})(${JSON.stringify(hook)});\n`;
  const Base = workerThreads.Worker;
  workerThreads.Worker = class Worker extends Base {
    constructor(source, options) {
      super(options?.eval && typeof source === 'string' ? prefix + source : source, options);
    }
  };
  syncBuiltinESMExports();
}
