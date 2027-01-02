// Runs the probes behind catalog claims, so a mapping or a gap stays recorded
// only while running code agrees with it.
//
// A catalog entry, `catalog/<id>.mjs`, default-exports
//   { apis, reviewedAt, flags?, env?, replaces?, idioms?, commands?,
//     spellings?, features?, lint? }
//   replaces  { '<package>@<version>[/<subpath>]': { <member>[: <case>]: { native(), package(module), gap? | improves? } } }
//   idioms    { <name>: { native(), idiom(), gap? | improves? } }
//   commands  { '<package>@<version>': { <program>[: <case>]: { native(), package({ bin }), gap? | improves? } } }
//   spellings { <flag or variable>[: <case>]: { now, native(), old(), gap? | improves? } }
//   features  { <flag or variable>[: <case>]: { effect, on(), off() } }
//   lint      { <name>: { eslint: '<version>', plugin: '<package>@<version>[/<subpath>]', rule, code,
//                         file?, parser?, export?,
//                         idiom | dependency | api, on | failed | off | unmeasured, note? } }
//     `file` is the name `code` is linted as (default `probe.mjs`): a rule that
//     reads a manifest needs `package.json`. `parser`, a
//     '<package>@<version>[/<subpath>]', installs with the row and is the
//     ESLint parser of that file; without it ESLint reads JavaScript only.
//     `export` names the export of the `plugin` module that is the plugin
//     (default `default`).
//     `idiom`, `dependency` or `api` names what the row's `code` is: an idiom
//     of the entry, a package the entry replaces, or a deprecated or legacy
//     API as the surface names it. rules.mjs reads it; the probe does not.
// `package(module, { url, load })` gets the package's root export, or its
// subpath export when the key names one; the URL it was loaded from, for a
// probe that runs the package in a child process; and `load(spec)`, which
// imports another export of an installed package (`@noble/hashes/hmac.js`
// needs `sha256` from `@noble/hashes/sha2.js`). `flags` (Node CLI flags) and `env` (environment variables)
// are what the entry's native APIs need; the probes run with them, so a probe
// that fails without them is the evidence they are needed.
//
// Three groups are about a start command:
//   commands   a program it runs from a package's `bin` (`nodemon`). The probe
//     never imports the package, which can have a bin and no main.
//     `bin(program)` gives the absolute path of the file the installed
//     package.json names for that program; `bin()` takes the row's own program,
//     the key before ': '. It throws an Error that names the package and the
//     program when there is none. The row starts that file itself, with
//     process.execPath.
//   spellings  an older way to write a Node start (`--experimental-strip-types`).
//     `now` is a string, what to write now, or null: delete the old spelling.
//   features   an opt-in start feature that nothing in userland does
//     (`--permission`); `effect` says what it changes.
//
// A lint row says one thing about its rule, and a catalog run checks it against
// the configs in `<catalog>/support/lint-configs.mjs`:
//   { <name>: { from: '<package>@<version>[/<subpath>]', export?, config, peers } }
//   `export` names the export of `from` that is a plugin (default `default`),
//   and its `configs[config]` is that config; `peers` pins the peers the host
//   installs for it, the optional ones too, which npm does not install. They
//   install for each entry with a lint row. ESLint resolves each config for a
//   JavaScript file, a TypeScript file and the row's `file`, as it does for a
//   user, because a rule can be on for one kind of file only.
//   on          the config that turns the rule on
//   failed      why the rule failed on real code (ADR 0008 of @zukhruf/eslint)
//   off         why the rule is off, though it did not fail
//   unmeasured  why the ADR has no judgment on it
//
// Claims and verdicts:
//   a row without `gap` claims native() and the other side give deep-equal
//     results: `holds`, or `broken` when they differ or native() throws.
//   a row with `gap` claims they differ, or that native() throws: `holds`, or
//     `gap-closed` when they are now equal (the native API caught up).
//   a row with `improves` (Node does better than the other side) claims the
//     same difference: `holds`, or `improvement-lost` when they are now equal
//     (Node lost the better behaviour, or the package caught up).
//   a `features` row claims `effect`: on() and off() give results that are not
//     deep-equal: `holds`, or `no-effect` when they are equal.
//   a lint row claims the rule reports `code`: `holds`, or `broken`. In a
//     catalog run it also claims its state: `config-mismatch` when a row with
//     `on` names a config that does not turn the rule on, or a row without `on`
//     has a rule that a config turns on.
//   `probe-error`: the package side, either side of a `features` row or the
//     probe itself failed, the row lacks the functions it must run, or ESLint
//     cannot parse the `code` of a lint row, so the row proves nothing. A
//     package that cannot be found or loaded is one `loads` probe-error, with
//     the member `*`, for all its rows. A key that resolves to a Node built-in
//     (an npm `buffer` or `string_decoder` keyed by its bare name) is a
//     `loads` probe-error: key a file of the package.
// Rows of an entry with `flags` or `env` carry them, so a report can name them.
// `group` is the package key of a `replaces` row, else the name of the group. A
// `commands` row also carries `package`, its package key, and its previews name
// the message of an error, not only its code. `native` and `other` preview the
// two sides: on() and off() for a `features` row.
//
// Probes judge the Node they run on, so the script runs itself on the Node the
// surface snapshot was built on (`--surface`, default surface.json in this
// script's skill directory): the current LTS. When the machine's Node is
// another version, that Node is downloaded once, with a checksum, into
// get-node's cache folder. `--node-mirror <url>`, in both forms below, is the
// base URL it is downloaded from (default: get-node's rule, see on-node.mjs).
//
//   node scripts/dist/probe.mjs [--catalog <dir>] [--entry <id>]...
//     Installs every `<package>@<version>` the selected entries name into the
//     scratch directory of the run and runs their rows. Packages keep
//     their real names, so a plugin finds its peer (eslint-plugin-unicorn needs
//     `eslint`); the catalog therefore probes one version of each package, and
//     two versions of one package is refused. With `--entry`, only the selected
//     entry files are read.
//   node scripts/dist/probe.mjs --site <probe.mjs> --from <workspace>
//     Runs one probe module of the same shape, whose `replaces` and `commands`
//     keys are bare package names resolved the way <workspace> resolves them;
//     nothing is installed and nothing is written into <workspace>.
//
// Each run has one scratch directory, removed at its end. The temp folder of the
// rows (TMPDIR) is in it, so what a killed row leaves there goes with it.
//
// Stdout is one JSON document: { rows: [{ entry, group, member, claim, verdict,
// native, other, package?, flags?, env? }] }. Exit 0: every row holds. Exit 1:
// a row does not hold.
// Exit 2: the run failed (fetch of Node, install, import, or the probes of one
// entry that do not end within 120 seconds: the error names the entry), reason
// on stderr.
// SIGINT, SIGTERM or SIGHUP stops the run: npm or the running probe is killed
// with every program in its process group, the scratch directory is removed, and
// the script ends by that signal, with nothing on stdout.
//
// Built from scripts/src by build.ts: edit the source, then run `npm run build`.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  runOn
} from "./chunks/chunk-DD2MISUP.mjs";
import {
  memberOf,
  parseSpec,
  pinnedSpecs,
  readCatalog
} from "./chunks/chunk-JBLKECM7.mjs";
import "./chunks/chunk-ZWO4JSWG.mjs";
import "./chunks/chunk-Q3YWH4QY.mjs";
import "./chunks/chunk-GSDM2C27.mjs";

// scripts/src/probe.mjs
import { spawn } from "node:child_process";
import { addAbortListener, once } from "node:events";
import { mkdir as mkdir2, readFile as readFile2, writeFile as writeFile2 } from "node:fs/promises";
import { findPackageJSON } from "node:module";
import { basename, dirname as dirname2, join as join2, resolve } from "node:path";
import { text } from "node:stream/consumers";
import { pathToFileURL } from "node:url";
import { inspect, isDeepStrictEqual, parseArgs } from "node:util";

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

// scripts/src/probe.mjs
var self = import.meta.filename;
var skill = join2(import.meta.dirname, "..", "..");
var STOP_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];
async function settle(run) {
  try {
    return { value: await run() };
  } catch (error) {
    return {
      threw: error?.code ?? error?.name ?? String(error),
      message: error?.message
    };
  }
}
var preview = (outcome) => "threw" in outcome ? `threw ${outcome.threw}` : inspect(outcome.value, {
  depth: 4,
  breakLength: Infinity,
  maxStringLength: 200
});
var explain = (outcome) => "threw" in outcome && outcome.message ? `${preview(outcome)}: ${outcome.message}` : preview(outcome);
function lacking(row, sides) {
  const missing = sides.filter((name) => typeof row[name] !== "function");
  return missing.length > 0 ? `the row has no ${missing.join("() or ")}()` : void 0;
}
async function effect(row) {
  const claim = "effect";
  const other = lacking(row, ["on", "off"]);
  if (other) return { claim, verdict: "probe-error", other };
  const on = await settle(() => row.on());
  const off = await settle(() => row.off());
  const evidence = { native: explain(on), other: explain(off) };
  if ("threw" in on || "threw" in off)
    return { claim, verdict: "probe-error", ...evidence };
  const equal = isDeepStrictEqual(on.value, off.value);
  return { claim, verdict: equal ? "no-effect" : "holds", ...evidence };
}
async function compare(row, side, args = [], show = preview) {
  const claim = row.gap || row.improves ? "differs" : "equal";
  const other = lacking(row, ["native", side]);
  if (other) return { claim, verdict: "probe-error", other };
  const native = await settle(() => row.native());
  const theirs = await settle(() => row[side](...args));
  const evidence = { native: show(native), other: show(theirs) };
  if ("threw" in theirs) return { claim, verdict: "probe-error", ...evidence };
  const equal = !("threw" in native) && isDeepStrictEqual(native.value, theirs.value);
  if (row.gap)
    return { claim, verdict: equal ? "gap-closed" : "holds", ...evidence };
  if (row.improves)
    return {
      claim,
      verdict: equal ? "improvement-lost" : "holds",
      ...evidence
    };
  return { claim, verdict: equal ? "holds" : "broken", ...evidence };
}
async function programsOf(spec, parent) {
  const parsed = parseSpec(spec);
  if (!parsed?.name || parsed.subpath)
    throw new Error(`${spec} is not <package>[@<version>]`);
  const manifest = findPackageJSON(parsed.name, parent);
  if (!manifest) throw new Error(`${spec} has no package.json`);
  const { bin = {} } = JSON.parse(await readFile2(manifest, "utf8"));
  const programs = new Map(
    typeof bin === "string" ? [[basename(parsed.name), bin]] : Object.entries(bin)
  );
  return (program) => {
    const file = programs.get(program);
    if (file === void 0)
      throw new Error(
        `${spec} has no program ${program} in its bin; it has ${[...programs.keys()].join(", ") || "none"}`
      );
    return resolve(dirname2(manifest), file);
  };
}
async function loadPlugin(load, spec, name = "default") {
  const module = await load(spec);
  if (!(name in module)) throw new Error(`${spec} has no export ${name}`);
  return module[name];
}
async function rulesOn({ from, export: name, config }, file, ESLint, load, cwd) {
  const { configs = {} } = await loadPlugin(load, from, name);
  if (!(config in configs))
    throw new Error(
      `the export ${name ?? "default"} of ${from} has no config ${config}`
    );
  const eslint = new ESLint({
    cwd,
    overrideConfigFile: true,
    overrideConfig: configs[config]
  });
  const on = /* @__PURE__ */ new Set();
  for (const linted of /* @__PURE__ */ new Set(["probe.mjs", "probe.ts", file])) {
    const { rules = {} } = await eslint.calculateConfigForFile(linted) ?? {};
    for (const [rule, [severity]] of Object.entries(rules))
      if (severity !== 0) on.add(rule);
  }
  return on;
}
async function configMismatch(row, configs, resolve2) {
  if ("on" in row) {
    const on = await resolve2(configs[row.on]);
    return on.has(row.rule) ? void 0 : `${row.rule} is not on in ${row.on} of ${configs[row.on].from}`;
  }
  for (const [name, config] of Object.entries(configs)) {
    const on = await resolve2(config);
    if (on.has(row.rule))
      return `${row.rule} is on in ${name} of ${config.from}, but the row says it is not on`;
  }
  return void 0;
}
async function lint(row, load, configs, cwd) {
  const claim = "reports";
  try {
    const { Linter, ESLint } = await load(`eslint@${row.eslint}`);
    const plugin = await loadPlugin(load, row.plugin, row.export);
    const { file = "probe.mjs" } = row;
    const [namespace] = row.rule.split("/");
    const messages = new Linter({ configType: "flat" }).verify(
      row.code,
      [
        {
          files: [`**/${file}`],
          plugins: { [namespace]: plugin },
          rules: { [row.rule]: "error" },
          ...row.parser && {
            languageOptions: { parser: await load(row.parser) }
          }
        }
      ],
      file
    );
    const unparsed = messages.find((message) => message.fatal);
    if (unparsed)
      throw new Error(
        `${file} does not parse ${row.parser ? `with ${row.parser}` : "and the row names no parser"}: ${unparsed.message}`
      );
    const reports = messages.filter((message) => message.ruleId === row.rule).map((message) => message.message);
    if (reports.length === 0)
      return { claim, verdict: "broken", other: preview({ value: messages }) };
    const mismatch = configs && await configMismatch(
      row,
      configs,
      (config) => rulesOn(config, file, ESLint, load, cwd)
    );
    if (mismatch) return { claim, verdict: "config-mismatch", other: mismatch };
    return { claim, verdict: "holds", other: reports.join("; ") };
  } catch (error) {
    return {
      claim,
      verdict: "probe-error",
      other: preview({ threw: error?.message ?? String(error) })
    };
  }
}
async function child() {
  const job = JSON.parse(await text(process.stdin));
  const { default: entry } = await import(job.module);
  const parent = pathToFileURL(join2(job.from, "package.json")).href;
  const resolveSpec = (spec) => {
    const parsed = parseSpec(spec);
    if (!parsed)
      throw new Error(`${spec} is not <package>[@<version>][/<subpath>]`);
    const url = import.meta.resolve(
      `${parsed.name}${parsed.subpath ?? ""}`,
      parent
    );
    if (url.startsWith("node:")) {
      throw new Error(
        `${spec} resolves to the Node built-in ${url}; key a file of the package (${parsed.name}@<version>/<file>)`
      );
    }
    return url;
  };
  const load = (spec) => import(resolveSpec(spec));
  const rows = [];
  for (const [spec, members] of Object.entries(entry.replaces ?? {})) {
    const loaded = await settle(async () => {
      const url2 = resolveSpec(spec);
      return { url: url2, module: await import(url2) };
    });
    if ("threw" in loaded) {
      rows.push({
        group: spec,
        member: "*",
        claim: "loads",
        verdict: "probe-error",
        other: explain(loaded)
      });
      continue;
    }
    const { module, url } = loaded.value;
    for (const [member, row] of Object.entries(members)) {
      rows.push({
        group: spec,
        member,
        ...await compare(row, "package", [module, { url, load }])
      });
    }
  }
  for (const [member, row] of Object.entries(entry.idioms ?? {})) {
    rows.push({ group: "idioms", member, ...await compare(row, "idiom") });
  }
  for (const [spec, members] of Object.entries(entry.commands ?? {})) {
    const group = { group: "commands", package: spec };
    const found = await settle(() => programsOf(spec, parent));
    if ("threw" in found) {
      rows.push({
        ...group,
        member: "*",
        claim: "loads",
        verdict: "probe-error",
        other: explain(found)
      });
      continue;
    }
    for (const [member, row] of Object.entries(members)) {
      const bin = (program = memberOf(member)) => found.value(program);
      rows.push({
        ...group,
        member,
        ...await compare(row, "package", [{ bin }], explain)
      });
    }
  }
  for (const [member, row] of Object.entries(entry.spellings ?? {})) {
    rows.push({ group: "spellings", member, ...await compare(row, "old") });
  }
  for (const [member, row] of Object.entries(entry.features ?? {})) {
    rows.push({ group: "features", member, ...await effect(row) });
  }
  for (const [member, row] of Object.entries(entry.lint ?? {})) {
    rows.push({
      group: "lint",
      member,
      ...await lint(row, load, job.configs, job.from)
    });
  }
  process.stdout.write(JSON.stringify(rows));
}
function killGroup(leader) {
  if (leader === void 0) return;
  try {
    process.kill(-leader, "SIGKILL");
  } catch (error) {
    if (error.code !== "ESRCH" && error.code !== "EPERM") throw error;
  }
}
async function finish(file, args, { signal, input = "", ...options }) {
  signal.throwIfAborted();
  const program = spawn(file, args, { ...options, detached: true });
  using _kill = addAbortListener(signal, () => killGroup(program.pid));
  program.stdin?.end(input);
  const [stdout, stderr, [status]] = await Promise.all([
    text(program.stdout),
    program.stderr ? text(program.stderr) : "",
    once(program, "close")
  ]);
  signal.throwIfAborted();
  return { stdout, stderr, status };
}
var ENTRY_SECONDS = 120;
async function runEntry({ id, module, flags, env }, { from, configs, tmp, stop }) {
  const limit = AbortSignal.timeout(ENTRY_SECONDS * 1e3);
  const { stdout, status } = await finish(
    process.execPath,
    ["--experimental-import-meta-resolve", ...flags, self, "--child"],
    {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, TMPDIR: tmp, ...env },
      input: JSON.stringify({ module, from, configs }),
      signal: AbortSignal.any([stop, limit])
    }
  ).catch((error) => {
    if (stop.aborted || !limit.aborted) throw error;
    throw new Error(
      `the probes of ${id} did not end within ${ENTRY_SECONDS} seconds`,
      { cause: error }
    );
  });
  if (status !== 0) throw new Error(`the probes of ${id} exited ${status}`);
  return JSON.parse(stdout).map((row) => ({
    entry: id,
    ...flags.length > 0 && { flags },
    ...Object.keys(env).length > 0 && { env },
    ...row
  }));
}
var runnable = ({ id, url, entry }) => ({
  id,
  module: url,
  flags: entry.flags ?? [],
  env: entry.env ?? {},
  entry
});
async function entriesIn(directory, selected) {
  const catalog = await readCatalog(directory, selected);
  const missing = (selected ?? []).filter(
    (id) => !catalog.some((entry) => entry.id === id)
  );
  if (missing.length > 0)
    throw new Error(
      `no catalog entry named ${missing.join(", ")} in ${directory}`
    );
  if (catalog.length === 0)
    throw new Error(`no catalog entries in ${directory}`);
  return catalog.map(runnable);
}
function installSpec(spec) {
  const parsed = parseSpec(spec);
  if (!parsed?.version)
    throw new Error(`${spec} is not <package>@<version>[/<subpath>]`);
  return `${parsed.name}@${parsed.version}`;
}
function commandSpec(spec) {
  if (parseSpec(spec)?.subpath)
    throw new Error(`${spec} is not <package>@<version>`);
  return installSpec(spec);
}
function installsOf(entry) {
  const { replaces, commands, lint: lint2 } = pinnedSpecs(entry);
  return [
    ...[...replaces, ...lint2].map(installSpec),
    ...commands.map(commandSpec)
  ];
}
async function lintConfigs(directory) {
  const { default: configs } = await import(pathToFileURL(join2(directory, "support", "lint-configs.mjs")).href);
  return configs;
}
async function install(directory, specs, stop) {
  const versions = Map.groupBy(specs, (spec) => parseSpec(spec)?.name);
  const conflicts = [...versions].filter(([, all]) => all.length > 1).map(([, all]) => all.join(" and "));
  if (conflicts.length > 0)
    throw new Error(
      `the catalog probes two versions of one package: ${conflicts.join("; ")}`
    );
  await writeFile2(join2(directory, "package.json"), '{ "private": true }\n');
  const { stderr, status } = await finish(
    "npm",
    [
      "install",
      "--no-save",
      "--no-package-lock",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      ...specs
    ],
    { cwd: directory, stdio: ["ignore", "pipe", "pipe"], signal: stop }
  );
  if (status !== 0)
    throw new Error(
      `npm install ${specs.join(" ")} failed with exit ${status}: ${stderr.trim()}`
    );
}
async function readSurface(path) {
  try {
    return JSON.parse(await readFile2(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(
        `no surface at ${path}; build it with surface.mjs --write first`,
        { cause: error }
      );
    }
    throw error;
  }
}
async function untilStopped(run) {
  const stopping = new AbortController();
  let by;
  const stop = (name) => {
    by ??= name;
    stopping.abort();
  };
  for (const name of STOP_SIGNALS) process.on(name, stop);
  try {
    return await run(stopping.signal);
  } finally {
    for (const name of STOP_SIGNALS) process.off(name, stop);
    if (by) process.kill(process.pid, by);
  }
}
async function probeRows(values, stop) {
  await using scratch = await new TemporaryFiles().directory(
    "node-native-probe-"
  );
  const tmp = join2(scratch.path, "tmp");
  await mkdir2(tmp);
  if (values.site) {
    if (!values.from) throw new Error("--site needs --from <workspace>");
    const url = pathToFileURL(resolve(values.site)).href;
    const { default: entry } = await import(url);
    return await runEntry(
      runnable({ id: basename(values.site, ".mjs"), url, entry }),
      { from: resolve(values.from), configs: void 0, tmp, stop }
    );
  }
  const entries = await entriesIn(values.catalog, values.entry);
  const from = join2(scratch.path, "install");
  await mkdir2(from);
  const configs = entries.some(({ entry }) => entry.lint) ? await lintConfigs(values.catalog) : void 0;
  const configSpecs = Object.values(configs ?? {}).flatMap(({ from: from2, peers }) => [from2, ...peers]).map(installSpec);
  const specs = [
    .../* @__PURE__ */ new Set([
      ...entries.flatMap(({ entry }) => installsOf(entry)),
      ...configSpecs
    ])
  ];
  if (specs.length > 0) await install(from, specs, stop);
  const rows = [];
  for (const entry of entries)
    rows.push(...await runEntry(entry, { from, configs, tmp, stop }));
  return rows;
}
async function main() {
  const { values } = parseArgs({
    options: {
      catalog: { type: "string", default: join2(skill, "catalog") },
      surface: { type: "string", default: join2(skill, "surface.json") },
      entry: { type: "string", multiple: true },
      site: { type: "string" },
      from: { type: "string" },
      "node-mirror": { type: "string" },
      child: { type: "boolean", default: false }
    }
  });
  if (values.child) {
    await child();
    return 0;
  }
  const surface = await readSurface(values.surface);
  await runOn(surface.node, { mirror: values["node-mirror"] });
  const rows = await untilStopped((stop) => probeRows(values, stop));
  process.stdout.write(`${JSON.stringify({ rows }, null, 2)}
`);
  return rows.every((row) => row.verdict === "holds") ? 0 : 1;
}
try {
  process.exitCode = await main();
} catch (error) {
  process.stderr.write(`probe: ${error.message}
`);
  process.exitCode = 2;
}
