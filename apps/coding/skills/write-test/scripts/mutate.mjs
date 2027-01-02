#!/usr/bin/env node
// Runs mutations and says, per mutation, whether the tests caught it.
//
//   node mutate.mjs <<'JSON'
//   { ...the spec... }
//   JSON
//
// A claim only the type checker can see (an @ts-expect-error, a type that must
// not accept a value) is proven by the type mode ("typecheck"), in place: the
// compiler that the project's `tsc` runs (the first node_modules/.bin/tsc from
// `cwd` up, followed to its package) checks the project's own tsconfig, and a
// mutated file reads as its mutated text from memory. TypeScript 6 or older
// checks through its compiler API, TypeScript 7.0 through its unstable API
// with a file-system hook, TypeScript 7.1 or newer through its API with a
// snapshot's file layer; a repo whose `typescript` is an alias of TypeScript 6
// and whose tsc is TypeScript 7 is checked by TypeScript 7. No command runs,
// nothing is copied and nothing is written (no emit, no build info). Each
// mutation names the lines of the test that assert the claim:
// `"assertion": { "file": "src/a.test.ts", "lines": [12, 14] }`.
// Each assertion first gets a baseline, which names the compiler
// (`"compiler": "typescript 7.0.2"`): no error on its lines without any
// mutation, or INVALID-BASELINE and its mutations SKIPPED. Then a mutation is
// - CAUGHT when the claimed lines have an error: TS2578 ("Unused
//   '@ts-expect-error' directive") on the directive, or any error on the line
//   that asserts;
// - INVALID when a mutated file is not in the tsconfig's program, or the
//   mutation gives a mutated file an error it did not have;
// - SURVIVED otherwise.
// The check reads sources, never built declarations: TypeScript 6 drops
// project references and composite, and TypeScript 7's API follows a
// reference to its source, as an editor reads the source of a reference.
//
//   { "cwd": "/abs/packages/launchd", "typecheck": "tsconfig.spec.json",
//     "mutations": [{ "id": "T1", "claim": "...", "edits": [...],
//                     "assertion": { "file": "src/job/job.test.ts", "lines": [247, 254] } }] }
//
// For a claim a test run sees, each mutant exists only in the memory of the
// Node processes of its own run. mutant-hook.mjs, loaded through
// NODE_OPTIONS=--import, edits a file's source as Node's module loader loads
// it, so nothing is copied, written, rebuilt or restored, and other sessions
// keep building and testing the same tree. The load hook is the one route.
// NODE_OPTIONS is its one carrier: the hook's URL in it names a spec file of
// the mutant in the OS temp folder (`--import=<hook>?mutant=<spec file>`), so
// a launcher that keeps NODE_OPTIONS keeps the mutant, as Go's testscript
// keeps GOCOVERDIR. It reaches every Node process and worker thread the run
// starts with that NODE_OPTIONS: import and require(), tsx through --import,
// its CLI, its register API and tsImport(), a worker from a file and an eval
// worker, and a TypeScript source before Node strips its types. A read of the
// file through fs gets the original. A child process or worker started with
// an env whose NODE_OPTIONS lacks the carrier is outside the run: the hook
// records it, and the line lists it under `outside` ([{ pid, thread,
// command }], the process that started it). The main run never changes a
// launch's env, and a run that fails with an outside launch stays CAUGHT. A
// run that passes with one is run once more, as the confirming run: the spec
// file says `confirming: true`, and the hook gives each launch that lacks the
// carrier the carrier, joined to its NODE_OPTIONS. The line's `confirming`
// ({ verdict, reason?, loadedBy, injected, exit, tests, excerpt }) reports it:
// - CAUGHT there: INVALID, the launcher hid the mutant;
// - SURVIVED there: SURVIVED, and those launches did not matter;
// - INVALID, UNPARSED or TIMEOUT there: INVALID with that verdict's reason.
// A test that asserts a child's exact env fails in the confirming run, so it
// reads INVALID. The summary's `confirmingRuns` counts the confirming runs,
// and `invalidByOutside` the mutations whose confirming run was CAUGHT.
// Edit the file the tests load: a source they import directly, or a
// dependency's built output.
// A file no process loaded is INVALID ("never loaded"). Node's test runner
// process loads its --test-reporter modules itself and never runs an --import
// preload (it hands those to each test file's process), so a reporter runs
// the original: a mutated file that a test runner of the run names as a
// --test-reporter module by path, the command's own or one that a process of
// the run starts (seen in its arguments, a shell's command line included),
// makes a passing run INVALID, and an unloaded one INVALID "never loaded",
// with a reason that names the reporter and its runner; a failing run stays
// CAUGHT. A reporter named in NODE_OPTIONS or a config file is out of sight.
// A load the hook did not
// serve is INVALID too: Node's CommonJS loader compiled a mutated file from a source
// a loader read itself, as tsx's CommonJS hook does (promptfoo loads its
// extensions that way) and tsx's module loader does for a .ts of a package
// with no "type". Out of sight: a module hook that answers an ES module load
// with its own read of the file, and native readers (esbuild's build with
// bundle: true, Bun, a child that is not Node). `loadedBy` counts the threads
// (pid:thread) that ran the mutant.
//
// The spec comes on stdin, the report goes to stdout, and the directory the
// command runs in is absolute, so nothing a run reads or writes depends on the
// shell's working directory: a prover whose `cd` failed leaves no file in the
// tree its shell is in.
//
// The spec:
//   {
//     "cwd": "/abs/dir",                       // where the command runs, absolute
//     "command": ["npx", "nx", "run", "queue:test", "--skip-nx-cache"],
//     "env": { "NX_DAEMON": "false" },         // optional, added to this process's env
//     "timeoutSeconds": 180,                   // per run, default 180
//     "docker": false,                         // optional: skip the Docker leftover listing
//     "mutations": [
//       {
//         "id": "M1",
//         "claim": "ledger row: what breaks",
//         "edits": [{ "file": "src/index.ts", "find": "exact text", "replace": "new text" }],
//         "command": [...]                     // optional override, baselined on its own
//       }
//     ]
//   }
//
// `file` paths are relative to `cwd`, or absolute.
// Every distinct command runs once unmutated first (its baseline); a command
// without a passing named test skips its mutations. Then each mutation: every `find` must
// match exactly once or nothing runs; the command runs in its own process
// group, killed on timeout. `drift` says whether a mutated file changed on disk
// during its run. When the run's environment reaches a Docker engine (DOCKER_HOST,
// DOCKER_CONTEXT or the CLI's current context), each baseline and mutation line
// has `docker`: `{ engine, leftovers }`, the containers, volumes and networks
// listed on that engine after the run and not before it, or `{ engine,
// unreachable }` when the engine answered only before the run. A mutant that
// breaks a cleanup path leaves them by design. An object another client
// creates on the same engine during the run is listed too. Each docker call
// ends within `timeoutSeconds`; an engine that does not answer is no engine.
// A run whose tests use no Docker sets `"docker": false`: no listing runs and
// no line has `docker` (on a busy shared engine each listing takes seconds,
// twice per baseline and per mutation).
//
// Prints one JSON line per baseline and per mutation, then a summary line.
// Verdicts: CAUGHT, SURVIVED, INVALID, UNPARSED, TIMEOUT, APPLY-FAILED, SKIPPED.
// Exit codes: 0 the spec ran; 1 bad spec; 128 + the signal's number when a
// SIGTERM or SIGINT stops it.
//
// A Vitest project runs through vitest-run.mjs, with the vitest CLI's arguments:
//   node /abs/path/vitest-run.mjs run src/a.test.ts -t 'the named test'
// Vite transforms a project's sources itself, so its Vite plugin serves the
// mutant, and its reporter prints the evidence.
//
// Configure Node's reporters in the command that actually runs the tests:
//   node --test --test-reporter=spec --test-reporter=/abs/path/node-evidence.mjs \
//     --test-reporter-destination=stdout --test-reporter-destination=stdout test.mjs
// With Nx or another wrapper, forward these flags to its test runner while
// retaining its build steps. Use an absolute reporter path. TAP can replace
// spec. Keep Node's default process isolation: the reporter needs its per-file
// summaries. Do not inject reporters through NODE_OPTIONS: Node combines those with
// explicit reporter flags, which can mismatch the reporter destinations.
// Baselines without structured evidence, or with no passing named test, are
// INVALID-BASELINE. A mutation with zero executed tests is INVALID, not SURVIVED.
// A run that failed with no test failing on its assertion (the evidence's
// `asserted`) is INVALID when a counted failure names a load or environment
// failure (a SyntaxError, ERR_MODULE_NOT_FOUND, a TypeScript error, ENOSPC).
// The evidence's `failures` holds each counted failure's error, and for a
// file that could not load, the error Node printed for it; the rest of the
// output decides nothing: a todo test's failure prints the same text and fails
// nothing, and the verdict comes from per-test results, as StrykerJS judges a
// mutant from its test runner's per-test results, not from the run's text. A
// run with no evidence (a build step failed before any test ran) is matched on
// its whole output. A run that passed is never INVALID for that text.
// WRITE_TEST_REPORT_ID correlates each command's evidence; wrappers must pass
// that environment variable through. A wrapper may put text in front of each
// line, such as Nx's `<project>: ` with --output-style=stream; the evidence is
// found anywhere in its line. Human summary counts are not evidence.
//
// Built from src/mutate.mjs by build.mjs: edit the source, then run `npm run build`.

// scripts/src/mutate.mjs
import { execFile, execFileSync, spawn } from "node:child_process";
import { randomUUID as randomUUID2 } from "node:crypto";
import {
  existsSync,
  readFileSync as readFileSync2,
  realpathSync as realpathSync3,
  rmSync as rmSync2,
  writeFileSync as writeFileSync2
} from "node:fs";
import { constants as osConstants } from "node:os";
import { isAbsolute, join as join3, relative, resolve as resolve2 } from "node:path";
import { text } from "node:stream/consumers";
import { fileURLToPath, pathToFileURL as pathToFileURL2 } from "node:url";
import { parseArgs, promisify, stripVTControlCharacters } from "node:util";

// ../../../../node_modules/@zukhruf/fs/dist/draft.js
import { randomUUID } from "node:crypto";
var draftOf = (path) => `${path}.${randomUUID()}.tmp`;
var draftSuffixLength = draftOf("").length;

// ../../../../node_modules/@zukhruf/async/dist/backoff.js
var Backoff = class {
  #initial;
  #multiplier;
  #max;
  #jitter;
  #random;
  constructor(options) {
    const { initial, multiplier, max, jitter } = options;
    if (!(initial > 0))
      throw new RangeError(`initial must be a positive number of milliseconds, not ${initial}`);
    if (!(multiplier >= 1 && Number.isFinite(multiplier)))
      throw new RangeError(`multiplier must be a finite number of 1 or more, not ${multiplier}`);
    if (!(max >= initial && Number.isFinite(max)))
      throw new RangeError(`max must be a finite number of initial (${initial}) or more, not ${max}`);
    if (jitter.kind === "ratio" && !(jitter.ratio > 0 && jitter.ratio <= 1))
      throw new RangeError(`ratio must be above 0 and at most 1, not ${jitter.ratio}`);
    this.#initial = initial;
    this.#multiplier = multiplier;
    this.#max = max;
    this.#jitter = jitter;
    this.#random = options.random ?? Math.random;
  }
  /**
   * The wait in milliseconds before the next retry. `retries` is the number
   * of retries before this wait: 0 before the first retry.
   */
  duration(retries) {
    if (!(Number.isInteger(retries) && retries >= 0))
      throw new RangeError(`retries must be an integer of 0 or more, not ${retries}`);
    const d = Math.min(this.#max, this.#initial * this.#multiplier ** retries);
    switch (this.#jitter.kind) {
      case "none":
        return d;
      case "ratio":
        return d + d * this.#jitter.ratio * (2 * this.#random() - 1);
      case "full":
        return this.#random() * d;
      case "equal":
        return d / 2 + this.#random() * d / 2;
    }
  }
};

// ../../../../node_modules/@zukhruf/async/dist/delay.js
var TIMER_MAX = 2 ** 31 - 1;

// ../../../../node_modules/@zukhruf/async/dist/sliding-window-rate-limiter.js
var spent = Object.freeze({ [Symbol.dispose]: () => {
} });

// ../../../../node_modules/@zukhruf/async/dist/token-bucket-rate-limiter.js
var spent2 = Object.freeze({ [Symbol.dispose]: () => {
} });

// ../../../../node_modules/@zukhruf/fs/dist/patiently.js
var PATIENCE_BACKOFF = new Backoff({
  initial: 5,
  multiplier: 2,
  max: 100,
  jitter: { kind: "none" }
});

// ../../../../node_modules/@zukhruf/errors/dist/index.js
var operational = /* @__PURE__ */ Symbol.for("@zukhruf/errors/operational");
var ErrorScope = class {
  #package;
  constructor(pkg) {
    this.#package = pkg;
  }
  /**
   * Brands a leaf: a concrete class with one literal `name`, which is its key.
   * Makes `instanceof errorClass` recognize an error of any copy of the
   * package, and an error rebuilt without its constructor.
   */
  brand(errorClass, name) {
    this.#brand(errorClass, name);
  }
  /**
   * Brands a leaf as `brand` does, and marks it as operational: the program is
   * right, and a person can fix what stopped it (no key, no file, a refused
   * call). `report` gives the message of such an error, so the message must
   * hold no secret.
   */
  brandOperational(errorClass, name) {
    this.#brand(errorClass, name);
    Object.defineProperty(errorClass.prototype, operational, { value: true });
  }
  /**
   * Brands a family: an abstract class whose `name` is the union of its
   * leaves' names. Its key is `name`, which is none of its leaves' names.
   */
  brandFamily(familyClass, name) {
    this.#brand(familyClass, name);
  }
  // The key is on the prototype, so an error rebuilt without its constructor
  // carries it (ADR 0001); the check holds only for a real error (ADR 0004).
  // A subclass that is not branded inherits this Symbol.hasInstance, and for it
  // the check is the prototype chain, as Temporal's. The scope keeps no names:
  // a module evaluated again ('?copy', hot reload) brands a new class with the
  // same key, which is legal; two classes with one name are a lint error
  // (zukhruf/unique-error-name, ADR 0002).
  #brand(errorClass, name) {
    const marker = /* @__PURE__ */ Symbol.for(`${this.#package}/${name}`);
    Object.defineProperty(errorClass.prototype, marker, { value: true });
    Object.defineProperty(errorClass, Symbol.hasInstance, {
      value(value) {
        if (this !== errorClass) {
          return Function.prototype[Symbol.hasInstance].call(this, value);
        }
        return Error.isError(value) && Reflect.get(value, marker) === true;
      }
    });
  }
};
var afterCode = new RegExp("(?<=\\[[\\d;]*m|\\\\[bfnrtv]|\\\\x\\p{AHex}{2}|\\\\u\\p{AHex}{4}|%\\p{AHex}{2})", "u").source;
var secretShapes = [
  new RegExp(String.raw`(?<=(?:(?<![a-z0-9])|${afterCode})api[ _-]?key['"]? ?[:=] ?['"]?)(?=[\w.~+/-]*\d)[\w.~+/-]{8,}(?![\w*])`, "iu"),
  /(?<=[?&](?:api[_-]?key|key|access_token|token|sig)=)[^\s&'"]+/iu,
  new RegExp(String.raw`(?<=(?:\b|${afterCode})Bearer )(?=[\w.~+/-]*\d|[\w.~+/-]{20})[\w.~+/-]{10,}=*`, "iu"),
  new RegExp(String.raw`(?:(?<![A-Za-z0-9])|${afterCode})(?:sk[-_]|csk-|gsk_|xai-|hf_|dapi|AIza|AQ\.|vck_|pplx-|nvapi-|r8_|fw_|pa-)[\w-]{16,}`, "u"),
  new RegExp(String.raw`(?:(?<![A-Za-z0-9])|${afterCode})ya29\.[\w.~+/-]{20,}`, "u"),
  new RegExp(String.raw`(?:\b|${afterCode})(?:AKIA|ASIA)[0-9A-Z]{16}\b`, "u"),
  new RegExp(String.raw`(?:(?<![\w-])|${afterCode})eyJ[\w-]{10,}\.[\w-]+\.[\w-]*`, "u")
];
var anySecret = new RegExp(secretShapes.map(({ source, ignoreCase }) => ignoreCase ? `(?i:${source})` : source).join("|"), "gu");

// ../../../../node_modules/@zukhruf/fs/dist/errors.js
var errors = new ErrorScope("@zukhruf/fs");

// ../../../../node_modules/@zukhruf/fs/dist/pending-file-warning.js
var PendingFileWarning = class extends Error {
  name = "PendingFileWarning";
  static {
    errors.brand(this, "PendingFileWarning");
  }
  code = "ZUKHRUF_FS_PENDING_FILE_REMOVE_FAILED";
  detail;
  constructor(failure, { draft }) {
    super(`The removal of the draft failed, and the draft stays: ${Error.isError(failure) ? failure.message : String(failure)}`, { cause: failure });
    this.detail = `draft: ${draft}`;
  }
};

// ../../../../node_modules/@zukhruf/fs/dist/create-exclusive-warning.js
var CreateExclusiveWarning = class extends Error {
  name = "CreateExclusiveWarning";
  static {
    errors.brand(this, "CreateExclusiveWarning");
  }
  code = "ZUKHRUF_FS_DRAFT_REMOVE_FAILED";
  detail;
  constructor(failure, { draft }) {
    super(`The removal of the draft failed, and the draft stays: ${Error.isError(failure) ? failure.message : String(failure)}`, { cause: failure });
    this.detail = `draft: ${draft}`;
  }
};

// ../../../../node_modules/@zukhruf/fs/dist/invalid-argument.js
function invalidArgument(message) {
  return Object.assign(new TypeError(message), {
    code: "ERR_INVALID_ARG_VALUE"
  });
}

// ../../../../node_modules/@zukhruf/fs/dist/directory-hash.js
var bufferBytes = 1024 * 1024;

// ../../../../node_modules/@zukhruf/fs/dist/file-not-found-error.js
var FileNotFoundError = class extends Error {
  name = "FileNotFoundError";
  static {
    errors.brandOperational(this, "FileNotFoundError");
  }
  /** The name that `open` or `readDir` was given, or that `snapshot` read: `.` for the root. */
  path;
  /** The root of the file system. */
  root;
  /**
   * `kind` is what the thrower looked for at `path`; `.` names the root, which
   * is a folder. `cause` is the error underneath, such as Node's `ENOENT` or
   * `ENOTDIR`.
   */
  constructor(kind, path, root, options) {
    super(path === "." ? `There is no folder ${root}: make it, or correct the path` : `${root} has no ${kind} ${JSON.stringify(path)}: put it there, or correct the name`, options);
    this.path = path;
    this.root = root;
  }
};

// ../../../../node_modules/@zukhruf/fs/dist/valid-name.js
function assertValidName(name) {
  if (!isValidName(name) || isRefusedByWindows(name))
    throw invalidName(name, 'is not valid as fs.ValidPath of Go says: a name is relative, with "/" between its folders, no empty, "." or ".." element and no lone surrogate');
}
function isValidName(name) {
  return name.isWellFormed() && name.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}
function isRefusedByWindows(name) {
  return process.platform === "win32" && /[\\:]/.test(name);
}
function invalidName(name, reason) {
  return invalidArgument(`The name ${JSON.stringify(name)} ${reason}`);
}

// ../../../../node_modules/@zukhruf/sqlite-open/dist/open.js
import { DatabaseSync } from "node:sqlite";

// ../../../../node_modules/@zukhruf/sqlite-open/dist/write-ahead-log.js
var sizeLimit = 64 * 1024 * 1024;

// ../../../../node_modules/@zukhruf/sqlite-open/dist/persistent-write-ahead-log.js
var lib = new URL("../lib/", import.meta.url);

// ../../../../node_modules/@zukhruf/fs/dist/network-directory-error.js
var NetworkDirectoryError = class extends Error {
  name = "NetworkDirectoryError";
  static {
    errors.brandOperational(this, "NetworkDirectoryError");
  }
  directory;
  /** The network file system the directory is on, for example `NFS`. */
  fileSystem;
  constructor(directory, fileSystem) {
    super(`The directory ${JSON.stringify(directory)} is on a network file system (${fileSystem}), where file locks are not shared reliably between machines. Use a local directory.`);
    this.directory = directory;
    this.fileSystem = fileSystem;
  }
};

// ../../../../node_modules/@zukhruf/fs/dist/unexpected-end-of-file-error.js
var UnexpectedEndOfFileError = class extends Error {
  name = "UnexpectedEndOfFileError";
  static {
    errors.brandOperational(this, "UnexpectedEndOfFileError");
  }
  /** The name of the file that the reader was given. */
  path;
  /** `available` is how many bytes of the range, from `start`, the file has. */
  constructor(path, range) {
    super(range.start === range.end ? `${path} gave no bytes at ${range.start}: the range starts past the end that the reader was given, so if the file was cut, get the whole file again` : `${path} gave ${range.available} of the ${range.end - range.start} bytes at ${range.start}: the file ends there, so get the whole file again`);
    this.path = path;
  }
};

// ../../../../node_modules/@zukhruf/fs/dist/random-access-file.js
var READ_LENGTH = 2 ** 30;

// ../../../../node_modules/@zukhruf/fs/dist/temporary-files.js
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
var removal = {
  recursive: true,
  force: true,
  maxRetries: 8,
  retryDelay: 50
};
var TemporaryFiles = class {
  async directory(prefix, { parent = tmpdir(), files = {} } = {}) {
    const tree = validFiles(files);
    await using resources = new AsyncDisposableStack();
    const created = await mkdtemp(join(parent, prefix));
    resources.defer(() => rm(created, removal));
    const path = await realpath(created);
    for (const [file, content] of tree) {
      const target = join(path, file);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, content);
    }
    const owned = resources.move();
    const cleanup = () => owned.disposeAsync();
    return { path, cleanup, [Symbol.asyncDispose]: cleanup };
  }
  /** For code that cannot wait, such as a synchronous `Symbol.dispose`. */
  directorySync(prefix, { parent = tmpdir(), files = {} } = {}) {
    const tree = validFiles(files);
    using resources = new DisposableStack();
    const created = mkdtempSync(join(parent, prefix));
    resources.defer(() => rmSync(created, removal));
    const path = realpathSync(created);
    for (const [file, content] of tree) {
      const target = join(path, file);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
    const owned = resources.move();
    const cleanup = () => owned.dispose();
    return { path, cleanup, [Symbol.dispose]: cleanup };
  }
};
function validFiles(files) {
  const entries = Object.entries(files);
  for (const [file] of entries)
    assertValidName(file);
  return entries;
}

// scripts/src/type-check.mjs
import { readFileSync, realpathSync as realpathSync2 } from "node:fs";
import { createRequire } from "node:module";
import { dirname as dirname2, join as join2, resolve } from "node:path";
import { pathToFileURL } from "node:url";
function tscPackage(cwd) {
  const searched = [];
  for (let dir = resolve(cwd); !searched.includes(dir); dir = dirname2(dir)) {
    searched.push(dir);
    let bin;
    try {
      bin = realpathSync2(join2(dir, "node_modules", ".bin", "tsc"));
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    for (let root = dirname2(bin); ; root = dirname2(root)) {
      try {
        return {
          root,
          manifest: JSON.parse(
            readFileSync(join2(root, "package.json"), "utf8")
          )
        };
      } catch (error) {
        if (error.code !== "ENOENT" || dirname2(root) === root) throw error;
      }
    }
  }
  throw new Error(
    `no node_modules/.bin/tsc in ${searched.join(", ")}: the type mode checks with the compiler the project's tsc runs`
  );
}
async function projectChecker(cwd, tsconfig) {
  const { root, manifest } = tscPackage(cwd);
  const compiler = `typescript ${manifest.version}`;
  const requireFromPackage = createRequire(join2(root, "package.json"));
  if (Number(manifest.version.split(".")[0]) >= 7) {
    const exported = (subpath) => {
      try {
        return pathToFileURL(
          requireFromPackage.resolve(`${manifest.name}/${subpath}`)
        );
      } catch (error) {
        if (error.code !== "ERR_PACKAGE_PATH_NOT_EXPORTED") throw error;
        return void 0;
      }
    };
    const sync = exported("sync");
    if (sync)
      return {
        compiler,
        ...layeredChecker(await import(sync.href), compiler, cwd, tsconfig)
      };
    return {
      compiler,
      ...nativeChecker(
        await import(String(exported("unstable/sync"))),
        compiler,
        cwd,
        tsconfig
      )
    };
  }
  const ts = requireFromPackage(root);
  return { compiler, check: typeChecker(ts, tsconfig), close() {
  } };
}
var flatten = ({ text: text2, messageChain = [] }, depth) => [
  `${"  ".repeat(depth)}${text2}`,
  ...messageChain.flatMap((link) => flatten(link, depth + 1))
];
function layeredChecker({ API, DiagnosticCategory }, compiler, cwd, tsconfig) {
  const api = new API({ cwd });
  const check = (overrides) => {
    const snapshot = api.createSnapshot({
      openProjects: [tsconfig],
      fileSystem: { kind: "layer", files: Object.fromEntries(overrides) }
    });
    const project = snapshot.getConfiguredProject(tsconfig);
    if (!project)
      throw new Error(`${tsconfig} did not open as a project of ${compiler}`);
    const { program } = project;
    return {
      has: (file) => program.getSourceFile(file) !== void 0,
      // The errors TypeScript reports in one file, each at its 1-based line.
      errors(file) {
        if (program.getSourceFile(file) === void 0) return [];
        return [
          ...program.getSyntacticDiagnostics(file),
          ...program.getSemanticDiagnostics(file)
        ].filter(
          (diagnostic) => diagnostic.category === DiagnosticCategory.Error
        ).map((diagnostic) => ({
          file,
          line: diagnostic.startPosition.line + 1,
          code: diagnostic.code,
          message: flatten(diagnostic, 0).join("\n")
        }));
      }
    };
  };
  return { check, close: () => api.close() };
}
function nativeChecker({ API, DiagnosticCategory }, compiler, cwd, tsconfig) {
  let current = /* @__PURE__ */ new Map();
  const api = new API({
    cwd,
    fs: { readFile: (file) => current.get(resolve(file)) }
  });
  const check = (overrides) => {
    const changed = [.../* @__PURE__ */ new Set([...current.keys(), ...overrides.keys()])];
    current = overrides;
    const snapshot = api.updateSnapshot({
      openProjects: [tsconfig],
      fileChanges: { changed }
    });
    const project = snapshot.getProject(tsconfig);
    if (!project)
      throw new Error(`${tsconfig} did not open as a project of ${compiler}`);
    const { program } = project;
    return {
      has: (file) => program.getSourceFile(file) !== void 0,
      // The errors TypeScript reports in one file, each at its 1-based line:
      // a diagnostic's pos counts UTF-16 code units, as a JS string does.
      errors(file) {
        if (program.getSourceFile(file) === void 0) return [];
        const text2 = overrides.get(file) ?? readFileSync(file, "utf8");
        return [
          ...program.getSyntacticDiagnostics(file),
          ...program.getSemanticDiagnostics(file)
        ].filter(
          (diagnostic) => diagnostic.category === DiagnosticCategory.Error
        ).map((diagnostic) => ({
          file,
          line: text2.slice(0, diagnostic.pos).split("\n").length,
          code: diagnostic.code,
          message: flatten(diagnostic, 0).join("\n")
        }));
      }
    };
  };
  return { check, close: () => api.close() };
}
function typeChecker(ts, tsconfig) {
  const configErrors = [];
  const parsed = ts.getParsedCommandLineOfConfigFile(
    tsconfig,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => configErrors.push(diagnostic)
    }
  );
  if (!parsed || configErrors.length) {
    throw new Error(
      `${tsconfig} does not parse: ${configErrors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, " ")).join("; ")}`
    );
  }
  const options = {
    ...parsed.options,
    noEmit: true,
    composite: false,
    incremental: false,
    tsBuildInfoFile: void 0,
    declaration: false,
    declarationMap: false,
    emitDeclarationOnly: false,
    sourceMap: false
  };
  const host = ts.createCompilerHost(options, true);
  const readFromDisk = host.readFile.bind(host);
  const parseFromDisk = host.getSourceFile.bind(host);
  const parsedFromDisk = /* @__PURE__ */ new Map();
  delete host.getSourceFileByPath;
  host.writeFile = (file) => {
    throw new Error(
      `the type check writes nothing, yet TypeScript asked to write ${file}`
    );
  };
  let oldProgram;
  return (overrides) => {
    host.readFile = (file) => overrides.get(resolve(file)) ?? readFromDisk(file);
    host.getSourceFile = (file, languageVersion, onError, shouldCreate) => {
      const text2 = overrides.get(resolve(file));
      if (text2 !== void 0)
        return ts.createSourceFile(file, text2, languageVersion, true);
      if (!parsedFromDisk.has(file))
        parsedFromDisk.set(
          file,
          parseFromDisk(file, languageVersion, onError, shouldCreate)
        );
      return parsedFromDisk.get(file);
    };
    const program = ts.createProgram({
      rootNames: parsed.fileNames,
      options,
      host,
      oldProgram
    });
    oldProgram = program;
    return {
      has: (file) => program.getSourceFile(file) !== void 0,
      // The errors TypeScript reports in one file, each at its 1-based line.
      errors(file) {
        const source = program.getSourceFile(file);
        if (!source) return [];
        return [
          ...program.getSyntacticDiagnostics(source),
          ...program.getSemanticDiagnostics(source)
        ].filter(
          (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error
        ).map((diagnostic) => ({
          file,
          line: source.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1,
          code: diagnostic.code,
          message: ts.flattenDiagnosticMessageText(
            diagnostic.messageText,
            "\n"
          )
        }));
      }
    };
  };
}

// scripts/src/mutate.mjs
function badSpec(reason) {
  console.error(reason);
  process.exit(1);
}
if (parseArgs({ strict: false, allowPositionals: true, tokens: true }).tokens.length > 0)
  badSpec(
    "mutate.mjs takes no arguments: pipe the spec to it as JSON on stdin"
  );
var spec = await text(process.stdin).then(JSON.parse).catch((error) => badSpec(`the spec on stdin is not JSON: ${error.message}`));
var typeMode = spec?.typecheck !== void 0;
if (typeMode) {
  if (typeof spec.typecheck !== "string")
    badSpec(
      `"typecheck" names the tsconfig, relative to "cwd", not ${JSON.stringify(spec.typecheck)}`
    );
  if (spec.command !== void 0)
    badSpec(
      '"typecheck" checks the tree in place and runs no command: drop "command"'
    );
  if (!Array.isArray(spec.mutations))
    badSpec('the spec on stdin needs a "mutations" array');
  const unclaimed = spec.mutations.find(
    ({ assertion }) => typeof assertion?.file !== "string" || !Array.isArray(assertion.lines) || assertion.lines.length !== 2 || !assertion.lines.every(Number.isSafeInteger)
  );
  if (unclaimed)
    badSpec(
      `mutation ${unclaimed.id} needs "assertion": { "file", "lines": [first, last] }, the test lines that assert its claim`
    );
} else if (!Array.isArray(spec?.command) || !Array.isArray(spec.mutations)) {
  badSpec(
    'the spec on stdin needs a "command" argv array and a "mutations" array'
  );
}
if (typeof spec.cwd !== "string" || !isAbsolute(spec.cwd)) {
  badSpec(
    `"cwd" must be the absolute directory the command runs in, not ${JSON.stringify(spec.cwd)}`
  );
}
if (spec.docker !== void 0 && spec.docker !== false) {
  badSpec(
    `"docker" is false to skip the leftover listing, or absent, not ${JSON.stringify(spec.docker)}`
  );
}
var pathOf = (file) => resolve2(spec.cwd, file);
var timeoutMs = (spec.timeoutSeconds ?? 180) * 1e3;
var emit = (line) => console.log(JSON.stringify(line));
function evidenceOf(output, reportId) {
  const marker = `write-test:${reportId}:`;
  const reports = output.split("\n").filter((line) => line.includes(marker));
  if (!reports.length) return null;
  const tests = { run: 0, pass: 0, fail: 0, cancelled: 0, asserted: 0 };
  const failures = [];
  for (const line of reports) {
    let evidence;
    try {
      evidence = JSON.parse(line.slice(line.indexOf(marker) + marker.length));
    } catch {
      return null;
    }
    if (!Object.keys(tests).every(
      (key) => Number.isSafeInteger(evidence?.[key]) && evidence[key] >= 0
    ))
      return null;
    if (!Array.isArray(evidence.failures) || !evidence.failures.every((entry) => typeof entry === "string"))
      return null;
    for (const key of Object.keys(tests)) tests[key] += evidence[key];
    failures.push(...evidence.failures);
  }
  return { tests, failures };
}
function excerpt(output) {
  const lines = output.split("\n");
  const failing = lines.findIndex((line) => line.includes("failing tests:"));
  return (failing >= 0 ? lines.slice(failing, failing + 25) : lines.slice(-25)).join("\n");
}
function groupMembers(pgid) {
  return execFileSync("ps", ["-A", "-o", "pid=,pgid="], { encoding: "utf8" }).split("\n").map((line) => line.trim().split(/\s+/).map(Number)).filter(([pid, group]) => group === pgid && pid).map(([pid]) => pid);
}
function signalGroup(pgid, signal) {
  try {
    process.kill(-pgid, signal);
  } catch (error) {
    if (error.code !== "ESRCH" && error.code !== "EPERM") throw error;
  }
}
var active = { pgid: null };
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    if (active.pgid) signalGroup(active.pgid, "SIGKILL");
    emit({ kind: "interrupted", signal });
    process.exit(128 + osConstants.signals[signal]);
  });
}
var execFileAsync = promisify(execFile);
var dockerLists = [
  {
    args: ["container", "ls", "--all", "--no-trunc", "--format", "json"],
    toKeyedEntry: ({ ID, Names, Image }) => [
      ID,
      { type: "container", id: ID, name: Names, image: Image }
    ]
  },
  {
    args: ["volume", "ls", "--format", "json"],
    toKeyedEntry: ({ Name }) => [Name, { type: "volume", name: Name }]
  },
  {
    args: ["network", "ls", "--no-trunc", "--format", "json"],
    toKeyedEntry: ({ ID, Name }) => [
      ID,
      { type: "network", id: ID, name: Name }
    ]
  }
];
async function dockerObjects(env) {
  const docker = async (args) => (await execFileAsync("docker", args, {
    env,
    timeout: timeoutMs,
    maxBuffer: Infinity
  })).stdout;
  try {
    const [engine, lists] = await Promise.all([
      docker(["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]),
      Promise.all(
        dockerLists.map(async ({ args, toKeyedEntry }) => ({
          list: await docker(args),
          toKeyedEntry
        }))
      )
    ]);
    const objects = /* @__PURE__ */ new Map();
    for (const { list, toKeyedEntry } of lists) {
      for (const line of list.split("\n").filter(Boolean)) {
        const [key, entry] = toKeyedEntry(JSON.parse(line));
        objects.set(`${entry.type} ${key}`, entry);
      }
    }
    return { engine: engine.trim(), objects };
  } catch (error) {
    if (error.code === "ENOENT" || typeof error.code === "number" || error.killed)
      return null;
    throw error;
  }
}
function dockerLeftovers(before, after) {
  if (!after)
    return {
      engine: before.engine,
      unreachable: "the engine answered before the run and not after it"
    };
  return {
    engine: after.engine,
    leftovers: [...after.objects].filter(([key]) => !before.objects.has(key)).map(([, entry]) => entry)
  };
}
async function run(command, mutantEnv = {}) {
  const dockerEnv = { ...process.env, ...spec.env };
  const before = spec.docker === false ? null : await dockerObjects(dockerEnv);
  const result = await runCommand(command, mutantEnv);
  return before ? {
    ...result,
    docker: dockerLeftovers(before, await dockerObjects(dockerEnv))
  } : result;
}
function runCommand(command, mutantEnv) {
  return new Promise((done) => {
    const reportId = randomUUID2();
    const child = spawn(command[0], command.slice(1), {
      cwd: spec.cwd,
      env: {
        ...process.env,
        NO_COLOR: "1",
        FORCE_COLOR: "0",
        ...spec.env,
        ...mutantEnv,
        WRITE_TEST_REPORT_ID: reportId
      },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true
    });
    active.pgid = child.pid;
    let output = "";
    let killedPids;
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => output += chunk);
    child.stderr.on("data", (chunk) => output += chunk);
    const timer = setTimeout(() => {
      killedPids = groupMembers(child.pid);
      signalGroup(child.pid, "SIGTERM");
      setTimeout(() => signalGroup(child.pid, "SIGKILL"), 2e3).unref();
    }, timeoutMs);
    child.on("exit", () => signalGroup(child.pid, "SIGKILL"));
    child.on("close", (exit) => {
      clearTimeout(timer);
      active.pgid = null;
      const text2 = stripVTControlCharacters(output);
      const evidence = evidenceOf(text2, reportId);
      done({
        exit,
        output: text2,
        tests: evidence?.tests ?? null,
        failures: evidence?.failures ?? null,
        timedOut: killedPids !== void 0,
        killedPids
      });
    });
  });
}
var SETUP_FAILURES = [
  /^\s*SyntaxError: .*$/m,
  /^.*\b(?:ERR_MODULE_NOT_FOUND|Cannot find (?:module|package))\b.*$/m,
  /^.*\berror TS\d{4}:.*$/m,
  /^.*\bENOSPC\b.*$/m
];
function classify(result) {
  const failed = result.exit !== 0 || result.tests !== null && result.tests.fail + result.tests.cancelled > 0;
  const failedOnAssertion = result.tests?.asserted > 0;
  if (failed && !failedOnAssertion) {
    const text2 = result.failures?.join("\n") ?? result.output;
    for (const pattern of SETUP_FAILURES) {
      const match = text2.match(pattern);
      if (match)
        return {
          verdict: "INVALID",
          reason: `failed before any assertion: ${match[0].trim()}`
        };
    }
  }
  if (!result.tests)
    return {
      verdict: "UNPARSED",
      reason: `exit ${result.exit}, and no structured test evidence; configure node-evidence.mjs as a Node test reporter`
    };
  if (result.tests.pass + result.tests.fail + result.tests.cancelled === 0) {
    return {
      verdict: "INVALID",
      reason: "no named tests executed; check the filter, skips and test registration"
    };
  }
  if (result.exit === 0) return { verdict: "SURVIVED" };
  if (result.tests.fail + result.tests.cancelled === 0) {
    return {
      verdict: "INVALID",
      reason: `exit ${result.exit}, but no test failed`
    };
  }
  return { verdict: "CAUGHT" };
}
function mutatedTexts(edits) {
  const original = /* @__PURE__ */ new Map();
  const mutated = /* @__PURE__ */ new Map();
  for (const [index, { file, find, replace }] of edits.entries()) {
    if (!original.has(file))
      original.set(file, readFileSync2(pathOf(file), "utf8"));
    const text2 = mutated.get(file) ?? original.get(file);
    const count = text2.split(find).length - 1;
    if (count !== 1)
      return {
        error: `edit ${index + 1} (${file}): find matched ${count} times, expected exactly 1`,
        original: void 0,
        mutated: void 0
      };
    mutated.set(
      file,
      text2.replace(find, () => replace)
    );
  }
  return { error: void 0, original, mutated };
}
var hook = import.meta.resolve("#mutant-hook");
var inheritedNodeOptions = { ...process.env, ...spec.env }.NODE_OPTIONS;
function carrierOf(specFile) {
  const url = new URL(hook);
  url.searchParams.set("mutant", specFile);
  return `--import=${url.href}`;
}
var urlOf = (file) => {
  try {
    return pathToFileURL2(realpathSync3(pathOf(file))).href;
  } catch {
    return null;
  }
};
var realPathOf = (path) => {
  try {
    return realpathSync3(path);
  } catch {
    return path;
  }
};
function reportersOf(command, cwd) {
  return command.flatMap((arg, index) => {
    if (/\s/.test(arg) && !arg.startsWith("--test-reporter"))
      return reportersOf(arg.split(/\s+/), cwd);
    const inlineValue = arg.startsWith("--test-reporter=") ? arg.slice("--test-reporter=".length) : void 0;
    const value = arg === "--test-reporter" ? command[index + 1] : inlineValue;
    return value !== void 0 && /^[./]/.test(value) ? [realPathOf(resolve2(cwd, value))] : [];
  });
}
var reporterReason = (file, runner) => `${file} is a --test-reporter module of ${runner}: Node's test runner process loads its reporters itself and never runs an --import preload, so no in-memory mutant reaches it there; prove it through a test that only imports it`;
async function runInMemory(mutation, confirming) {
  await using dir = await new TemporaryFiles().directory("write-test-mutant-");
  const log = join3(dir.path, "loads.jsonl");
  const specFile = join3(dir.path, "spec.json");
  const edits = mutation.edits.map((edit) => ({
    ...edit,
    file: pathOf(edit.file)
  }));
  writeFileSync2(
    specFile,
    JSON.stringify({ log, edits, ...confirming && { confirming: true } })
  );
  let result;
  try {
    result = await run(commandOf(mutation), {
      NODE_OPTIONS: [inheritedNodeOptions, carrierOf(specFile)].filter(Boolean).join(" ")
    });
  } finally {
    rmSync2(specFile, { force: true });
  }
  const loads = existsSync(log) ? readFileSync2(log, "utf8").trim().split("\n").map((line) => JSON.parse(line)) : [];
  return { result, loads };
}
var droppedBy = (outside) => {
  const launches = outside.map(
    ({ pid, thread, command }) => `process ${pid} (thread ${thread}) started ${command}`
  ).join("; ");
  return `${launches} with an env that drops NODE_OPTIONS (the carrier)`;
};
function judge(mutation, original, { result, loads }) {
  const drift = [...original].some(
    ([file, text2]) => !existsSync(pathOf(file)) || readFileSync2(pathOf(file), "utf8") !== text2
  );
  const applied = loads.filter((load) => load.applied);
  const outside = loads.filter((load) => load.outside).map(({ pid, thread, outside: command }) => ({ pid, thread, command }));
  const evidence = {
    loadedBy: new Set(applied.map((load) => `${load.pid}:${load.thread}`)).size,
    drift,
    exit: result.exit,
    tests: result.tests,
    excerpt: excerpt(result.output),
    ...outside.length && { outside },
    ...result.docker && { docker: result.docker }
  };
  const mismatch = loads.find((load) => load.applied === false);
  if (mismatch) {
    return {
      verdict: "INVALID",
      reason: `find does not match exactly once in the source Node loaded from ${mismatch.url}`,
      ...evidence
    };
  }
  const unserved = loads.filter((load) => load.unserved);
  if (unserved.length) {
    const where = [
      ...new Set(
        unserved.map(
          (load) => `${fileURLToPath(load.url)} (process ${load.pid}, thread ${load.thread})`
        )
      )
    ];
    return {
      verdict: "INVALID",
      reason: `the hook did not serve a load of ${where.join(", ")}: Node compiled it from a source a loader read itself`,
      ...evidence
    };
  }
  const loaded = new Set(applied.map((load) => load.url));
  const unloaded = [...original.keys()].filter(
    (file) => !loaded.has(urlOf(file))
  );
  const runners = [
    {
      runner: "the command",
      reporters: reportersOf(commandOf(mutation), spec.cwd)
    },
    ...loads.filter((load) => load.testRunner).map(({ pid, thread, testRunner, cwd }) => ({
      runner: `a test runner that process ${pid} (thread ${thread}) started`,
      reporters: reportersOf(testRunner, cwd)
    }))
  ];
  const reporterOf = (files) => {
    for (const file of files) {
      const found = runners.find(
        ({ reporters }) => reporters.includes(realPathOf(pathOf(file)))
      );
      if (found) return reporterReason(file, found.runner);
    }
    return void 0;
  };
  const unloadedReporter = reporterOf(unloaded);
  if (unloadedReporter)
    return {
      verdict: "INVALID",
      reason: `mutant never loaded: ${unloadedReporter}`,
      ...evidence
    };
  if (unloaded.length) {
    const where = outside.length ? `; ${droppedBy(outside)}: the mutant cannot reach it; make that launcher keep NODE_OPTIONS` : "";
    return {
      verdict: "INVALID",
      reason: `mutant never loaded: no process of the run loaded ${unloaded.join(", ")}${where}`,
      ...evidence
    };
  }
  if (result.timedOut)
    return { verdict: "TIMEOUT", killedPids: result.killedPids, ...evidence };
  const verdict = classify(result);
  const loadedReporter = verdict.verdict === "SURVIVED" && reporterOf([...original.keys()]);
  if (loadedReporter)
    return {
      verdict: "INVALID",
      reason: `the tests passed, but ${loadedReporter}`,
      ...evidence
    };
  return { ...verdict, ...evidence };
}
async function proveInMemory(mutation, original) {
  const main = judge(mutation, original, await runInMemory(mutation, false));
  if (main.verdict !== "SURVIVED" || !main.outside) return main;
  confirmingRuns += 1;
  const second = judge(mutation, original, await runInMemory(mutation, true));
  const { verdict, reason } = second;
  const confirming = {
    verdict,
    ...reason && { reason },
    loadedBy: second.loadedBy,
    injected: second.outside?.length ?? 0,
    exit: second.exit,
    tests: second.tests,
    excerpt: second.excerpt,
    ...second.killedPids && { killedPids: second.killedPids },
    ...second.docker && { docker: second.docker }
  };
  const line = { ...main, drift: main.drift || second.drift, confirming };
  const dropped = droppedBy(main.outside);
  if (verdict === "SURVIVED") return line;
  if (verdict === "CAUGHT") {
    invalidByOutside += 1;
    return {
      ...line,
      verdict: "INVALID",
      reason: `the tests passed, but ${dropped}, and the confirming run, which gave those launches the carrier, failed: the launcher hid the mutant; make that launcher keep NODE_OPTIONS`
    };
  }
  return {
    ...line,
    verdict: "INVALID",
    reason: `the tests passed, but ${dropped}, and the confirming run, which gave those launches the carrier, was ${verdict}${reason ? `: ${reason}` : ""}`
  };
}
async function proveTypes() {
  let checker;
  let unmutated;
  try {
    checker = await projectChecker(spec.cwd, resolve2(spec.cwd, spec.typecheck));
    unmutated = checker.check(/* @__PURE__ */ new Map());
  } catch (error) {
    checker?.close();
    badSpec(error.message);
  }
  try {
    proveWith(checker, unmutated);
  } finally {
    checker.close();
  }
}
function proveWith({ compiler, check }, unmutated) {
  const claimed = ({ file, lines: [first, last] }) => (error) => error.file === pathOf(file) && error.line >= first && error.line <= last;
  const asText = (error) => `${relative(spec.cwd, error.file)}:${error.line} TS${error.code} ${error.message}`;
  const baselines = /* @__PURE__ */ new Map();
  for (const { assertion } of spec.mutations) {
    const key = JSON.stringify(assertion);
    if (baselines.has(key)) continue;
    const inProgram = unmutated.has(pathOf(assertion.file));
    const diagnostics = unmutated.errors(pathOf(assertion.file)).filter(claimed(assertion));
    const passed = inProgram && diagnostics.length === 0;
    baselines.set(key, passed);
    emit({
      kind: "baseline",
      typecheck: resolve2(spec.cwd, spec.typecheck),
      compiler,
      assertion,
      verdict: passed ? "PASS" : "INVALID-BASELINE",
      diagnostics,
      ...passed ? {} : {
        reason: inProgram ? "the claimed lines have a type error without any mutation" : `${assertion.file} is not in the program of ${spec.typecheck}`
      }
    });
  }
  for (const mutation of spec.mutations) {
    const { id, claim, assertion } = mutation;
    const report = (line) => {
      counts[line.verdict] = (counts[line.verdict] ?? 0) + 1;
      emit({ kind: "mutation", id, claim, ...line });
    };
    if (!baselines.get(JSON.stringify(assertion))) {
      report({
        verdict: "SKIPPED",
        reason: "its assertion has no clean baseline (INVALID-BASELINE)"
      });
      continue;
    }
    const applied = mutatedTexts(mutation.edits);
    if (applied.error !== void 0) {
      report({ verdict: "APPLY-FAILED", reason: applied.error });
      continue;
    }
    const mutant = check(
      new Map([...applied.mutated].map(([file, text2]) => [pathOf(file), text2]))
    );
    const drift = [...applied.original].some(
      ([file, text2]) => !existsSync(pathOf(file)) || readFileSync2(pathOf(file), "utf8") !== text2
    );
    const diagnostics = mutant.errors(pathOf(assertion.file)).filter(claimed(assertion));
    const outside = [...applied.mutated.keys()].filter(
      (file) => !mutant.has(pathOf(file))
    );
    if (outside.length) {
      report({
        verdict: "INVALID",
        reason: `not in the program of ${resolve2(spec.cwd, spec.typecheck)}: ${outside.join(", ")}`,
        diagnostics,
        drift
      });
      continue;
    }
    const broken = [...applied.mutated.keys()].flatMap((file) => {
      const before = unmutated.errors(pathOf(file)).map(({ code, message }) => `${code} ${message}`);
      return mutant.errors(pathOf(file)).filter(({ code, message }) => {
        const at = before.indexOf(`${code} ${message}`);
        if (at === -1) return true;
        before.splice(at, 1);
        return false;
      });
    });
    if (broken.length) {
      report({
        verdict: "INVALID",
        reason: `the mutant does not compile: ${broken.map(asText).join("; ")}`,
        diagnostics,
        drift
      });
      continue;
    }
    report({
      verdict: diagnostics.length ? "CAUGHT" : "SURVIVED",
      diagnostics,
      drift
    });
  }
}
async function proveRuntime() {
  const baselines = /* @__PURE__ */ new Map();
  for (const command of [spec.command, ...spec.mutations.map(commandOf)]) {
    const key = JSON.stringify(command);
    if (baselines.has(key)) continue;
    const result = await run(command);
    const passed = result.exit === 0 && result.tests?.pass > 0 && result.tests.fail === 0 && result.tests.cancelled === 0;
    baselines.set(key, passed);
    emit({
      kind: "baseline",
      command,
      verdict: passed ? "PASS" : "INVALID-BASELINE",
      exit: result.exit,
      tests: result.tests,
      ...result.docker && { docker: result.docker },
      ...passed ? {} : {
        reason: result.exit !== 0 ? `command exited ${result.exit}` : !result.tests ? "no structured test evidence; configure node-evidence.mjs as a Node test reporter" : "no named tests passed; check the filter, skips and test registration",
        excerpt: excerpt(result.output)
      }
    });
  }
  for (const mutation of spec.mutations) {
    const { id, claim } = mutation;
    const report = (line) => {
      counts[line.verdict] = (counts[line.verdict] ?? 0) + 1;
      emit({ kind: "mutation", id, claim, ...line });
    };
    if (!baselines.get(JSON.stringify(commandOf(mutation)))) {
      report({
        verdict: "SKIPPED",
        reason: "its command has no valid passing baseline (INVALID-BASELINE)"
      });
      continue;
    }
    const applied = mutatedTexts(mutation.edits);
    if (applied.error !== void 0) {
      report({ verdict: "APPLY-FAILED", reason: applied.error });
      continue;
    }
    report(await proveInMemory(mutation, applied.original));
  }
}
var commandOf = (mutation) => mutation.command ?? spec.command;
var counts = {};
var confirmingRuns = 0;
var invalidByOutside = 0;
if (typeMode) {
  await proveTypes();
  emit({ kind: "summary", counts });
} else {
  await proveRuntime();
  emit({ kind: "summary", counts, invalidByOutside, confirmingRuns });
}
