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
import { execFile, execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  existsSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { constants as osConstants } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { text } from 'node:stream/consumers';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, promisify, stripVTControlCharacters } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

import { projectChecker } from './type-check.mjs';

function badSpec(reason) {
  console.error(reason);
  process.exit(1);
}

// An argument is most likely a spec file. Refuse it at once rather than read
// stdin, which may be a terminal that never ends.
if (
  parseArgs({ strict: false, allowPositionals: true, tokens: true }).tokens
    .length > 0
)
  badSpec(
    'mutate.mjs takes no arguments: pipe the spec to it as JSON on stdin',
  );
const spec = await text(process.stdin)
  .then(JSON.parse)
  .catch((error) => badSpec(`the spec on stdin is not JSON: ${error.message}`));
const typeMode = spec?.typecheck !== undefined;
if (typeMode) {
  if (typeof spec.typecheck !== 'string')
    badSpec(
      `"typecheck" names the tsconfig, relative to "cwd", not ${JSON.stringify(spec.typecheck)}`,
    );
  if (spec.command !== undefined)
    badSpec(
      '"typecheck" checks the tree in place and runs no command: drop "command"',
    );
  if (!Array.isArray(spec.mutations))
    badSpec('the spec on stdin needs a "mutations" array');
  const unclaimed = spec.mutations.find(
    ({ assertion }) =>
      typeof assertion?.file !== 'string' ||
      !Array.isArray(assertion.lines) ||
      assertion.lines.length !== 2 ||
      !assertion.lines.every(Number.isSafeInteger),
  );
  if (unclaimed)
    badSpec(
      `mutation ${unclaimed.id} needs "assertion": { "file", "lines": [first, last] }, the test lines that assert its claim`,
    );
} else if (!Array.isArray(spec?.command) || !Array.isArray(spec.mutations)) {
  badSpec(
    'the spec on stdin needs a "command" argv array and a "mutations" array',
  );
}
if (typeof spec.cwd !== 'string' || !isAbsolute(spec.cwd)) {
  badSpec(
    `"cwd" must be the absolute directory the command runs in, not ${JSON.stringify(spec.cwd)}`,
  );
}
if (spec.docker !== undefined && spec.docker !== false) {
  badSpec(
    `"docker" is false to skip the leftover listing, or absent, not ${JSON.stringify(spec.docker)}`,
  );
}
const pathOf = (file) => resolve(spec.cwd, file);
const timeoutMs = (spec.timeoutSeconds ?? 180) * 1000;

const emit = (line) => console.log(JSON.stringify(line));

// Human reporters count an empty test file as a pass. Only the companion
// reporter's structured per-file summaries establish that named tests ran.
// The record runs from its marker to the end of the line, wherever the marker
// sits: runners such as Nx's stream output style, Turborepo and `pnpm -r` put
// the project's name in front of every line. The marker holds this run's
// random id, so no other output can match it.
function evidenceOf(output, reportId) {
  const marker = `write-test:${reportId}:`;
  const reports = output.split('\n').filter((line) => line.includes(marker));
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
    if (
      !Object.keys(tests).every(
        (key) => Number.isSafeInteger(evidence?.[key]) && evidence[key] >= 0,
      )
    )
      return null;
    if (
      !Array.isArray(evidence.failures) ||
      !evidence.failures.every((entry) => typeof entry === 'string')
    )
      return null;
    for (const key of Object.keys(tests)) tests[key] += evidence[key];
    failures.push(...evidence.failures);
  }
  return { tests, failures };
}

function excerpt(output) {
  const lines = output.split('\n');
  const failing = lines.findIndex((line) => line.includes('failing tests:'));
  return (
    failing >= 0 ? lines.slice(failing, failing + 25) : lines.slice(-25)
  ).join('\n');
}

// The pids in a process group, read before signalling so the report can name them.
function groupMembers(pgid) {
  return execFileSync('ps', ['-A', '-o', 'pid=,pgid='], { encoding: 'utf8' })
    .split('\n')
    .map((line) => line.trim().split(/\s+/).map(Number))
    .filter(([pid, group]) => group === pgid && pid)
    .map(([pid]) => pid);
}

function signalGroup(pgid, signal) {
  try {
    process.kill(-pgid, signal);
  } catch (error) {
    // ESRCH: the group is gone. EPERM: on macOS, every member is a zombie that
    // nobody has reaped yet. Either way, nothing is left to signal.
    if (error.code !== 'ESRCH' && error.code !== 'EPERM') throw error;
  }
}

// What is in flight: the running group. A SIGTERM or SIGINT mid-run must not
// leave it behind.
/** @type {{ pgid: number | undefined | null }} */
const active = { pgid: null };
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    if (active.pgid) signalGroup(active.pgid, 'SIGKILL');
    emit({ kind: 'interrupted', signal });
    process.exit(128 + osConstants.signals[signal]);
  });
}

// The containers, volumes and networks on the Docker engine of the run's
// environment, by the key that names each, with the endpoint the CLI reached:
// { engine, objects }. null when the environment has no engine: no docker
// CLI, or an engine that does not answer. A list before and after a run, not
// `docker events --since`: the engine replays only its 256 newest events of
// any type (moby daemon/events/events.go, eventsLimit), fewer than a test run
// of containers makes.
const execFileAsync = promisify(execFile);
const dockerLists = [
  {
    args: ['container', 'ls', '--all', '--no-trunc', '--format', 'json'],
    toKeyedEntry: ({ ID, Names, Image }) => [
      ID,
      { type: 'container', id: ID, name: Names, image: Image },
    ],
  },
  {
    args: ['volume', 'ls', '--format', 'json'],
    toKeyedEntry: ({ Name }) => [Name, { type: 'volume', name: Name }],
  },
  {
    args: ['network', 'ls', '--no-trunc', '--format', 'json'],
    toKeyedEntry: ({ ID, Name }) => [
      ID,
      { type: 'network', id: ID, name: Name },
    ],
  },
];
async function dockerObjects(env) {
  // No maxBuffer cap: a busy shared engine lists over Node's default 1 MiB of
  // containers (1.1 MB measured, #6887), and the overflow aborted the run.
  const docker = async (args) =>
    (
      await execFileAsync('docker', args, {
        env,
        timeout: timeoutMs,
        maxBuffer: Infinity,
      })
    ).stdout;
  try {
    const [engine, lists] = await Promise.all([
      docker(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']),
      Promise.all(
        dockerLists.map(async ({ args, toKeyedEntry }) => ({
          list: await docker(args),
          toKeyedEntry,
        })),
      ),
    ]);
    const objects = new Map();
    for (const { list, toKeyedEntry } of lists) {
      for (const line of list.split('\n').filter(Boolean)) {
        const [key, entry] = toKeyedEntry(JSON.parse(line));
        objects.set(`${entry.type} ${key}`, entry);
      }
    }
    return { engine: engine.trim(), objects };
  } catch (error) {
    // ENOENT: no docker CLI. A numeric code: the CLI exited non-zero, as it
    // does when no engine answers. killed: the spec's timeout stopped the
    // call; the CLI exits 143 then, or has no code when the signal came
    // before it handles signals, as on a busy machine.
    if (
      error.code === 'ENOENT' ||
      typeof error.code === 'number' ||
      error.killed
    )
      return null;
    throw error;
  }
}

// What a run left on its engine: each object listed after it and not before.
// Another client of the same engine that creates an object during the run is
// listed too; the report says the engine, the prover tells them apart.
function dockerLeftovers(before, after) {
  if (!after)
    return {
      engine: before.engine,
      unreachable: 'the engine answered before the run and not after it',
    };
  return {
    engine: after.engine,
    leftovers: [...after.objects]
      .filter(([key]) => !before.objects.has(key))
      .map(([, entry]) => entry),
  };
}

// Runs the command as the leader of its own process group, so everything it
// starts (test workers, a hung grandchild) can be stopped together.
async function run(command, mutantEnv = {}) {
  const dockerEnv = { ...process.env, ...spec.env };
  const before = spec.docker === false ? null : await dockerObjects(dockerEnv);
  const result = await runCommand(command, mutantEnv);
  return before
    ? {
        ...result,
        docker: dockerLeftovers(before, await dockerObjects(dockerEnv)),
      }
    : result;
}

function runCommand(command, mutantEnv) {
  return new Promise((done) => {
    const reportId = randomUUID();
    const child = spawn(command[0], command.slice(1), {
      cwd: spec.cwd,
      env: {
        ...process.env,
        NO_COLOR: '1',
        FORCE_COLOR: '0',
        ...spec.env,
        ...mutantEnv,
        WRITE_TEST_REPORT_ID: reportId,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    active.pgid = child.pid;
    let output = '';
    let killedPids;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    const timer = setTimeout(() => {
      killedPids = groupMembers(child.pid);
      signalGroup(child.pid, 'SIGTERM');
      setTimeout(() => signalGroup(child.pid, 'SIGKILL'), 2000).unref();
    }, timeoutMs);
    // Whatever the command left running in its group would hold the output
    // pipes open, and this run would never end.
    child.on('exit', () => signalGroup(child.pid, 'SIGKILL'));
    child.on('close', (exit) => {
      clearTimeout(timer);
      active.pgid = null;
      const text = stripVTControlCharacters(output);
      const evidence = evidenceOf(text, reportId);
      done({
        exit,
        output: text,
        tests: evidence?.tests ?? null,
        failures: evidence?.failures ?? null,
        timedOut: killedPids !== undefined,
        killedPids,
      });
    });
  });
}

// Failures that keep a run from reaching an assertion: a file that can't load,
// which node:test counts as a failing test, or a test that throws one of them.
// The header says which text they are matched against, and when.
const SETUP_FAILURES = [
  /^\s*SyntaxError: .*$/m,
  /^.*\b(?:ERR_MODULE_NOT_FOUND|Cannot find (?:module|package))\b.*$/m,
  /^.*\berror TS\d{4}:.*$/m,
  /^.*\bENOSPC\b.*$/m,
];

function classify(result) {
  const failed =
    result.exit !== 0 ||
    (result.tests !== null && result.tests.fail + result.tests.cancelled > 0);
  const failedOnAssertion = result.tests?.asserted > 0;
  if (failed && !failedOnAssertion) {
    const text = result.failures?.join('\n') ?? result.output;
    for (const pattern of SETUP_FAILURES) {
      const match = text.match(pattern);
      if (match)
        return {
          verdict: 'INVALID',
          reason: `failed before any assertion: ${match[0].trim()}`,
        };
    }
  }
  // A reporter that writes only to a file leaves nothing to count; say so
  // rather than guess, and let the excerpt speak.
  if (!result.tests)
    return {
      verdict: 'UNPARSED',
      reason: `exit ${result.exit}, and no structured test evidence; configure node-evidence.mjs as a Node test reporter`,
    };
  if (result.tests.pass + result.tests.fail + result.tests.cancelled === 0) {
    return {
      verdict: 'INVALID',
      reason:
        'no named tests executed; check the filter, skips and test registration',
    };
  }
  if (result.exit === 0) return { verdict: 'SURVIVED' };
  if (result.tests.fail + result.tests.cancelled === 0) {
    return {
      verdict: 'INVALID',
      reason: `exit ${result.exit}, but no test failed`,
    };
  }
  return { verdict: 'CAUGHT' };
}

// Applies every edit to the files' text in memory first, so a mutation whose
// edits don't all match changes nothing and runs nothing.
function mutatedTexts(edits) {
  const original = new Map();
  const mutated = new Map();
  for (const [index, { file, find, replace }] of edits.entries()) {
    if (!original.has(file))
      original.set(file, readFileSync(pathOf(file), 'utf8'));
    const text = mutated.get(file) ?? original.get(file);
    const count = text.split(find).length - 1;
    if (count !== 1)
      return {
        error: `edit ${index + 1} (${file}): find matched ${count} times, expected exactly 1`,
        original: undefined,
        mutated: undefined,
      };
    mutated.set(
      file,
      text.replace(find, () => replace),
    );
  }
  return { error: undefined, original, mutated };
}

// The hook that carries an in-memory mutant into the run's Node processes.
// NODE_OPTIONS is the carrier: the hook's URL names the mutant's spec file,
// and joins whatever NODE_OPTIONS the run already has, never replacing them.
// package.json's "imports" names its file, so the source and its bundle find
// the same one.
const hook = import.meta.resolve('#mutant-hook');
const inheritedNodeOptions = { ...process.env, ...spec.env }.NODE_OPTIONS;
function carrierOf(specFile) {
  const url = new URL(hook);
  url.searchParams.set('mutant', specFile);
  return `--import=${url.href}`;
}

const urlOf = (file) => {
  try {
    return pathToFileURL(realpathSync(pathOf(file))).href;
  } catch {
    return null;
  }
};

const realPathOf = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

// The files a command names as --test-reporter modules by path, resolved from
// `cwd`, the directory it runs in, as Node resolves them, by real path. A bare
// name is a built-in reporter (spec, tap) or a package. An argument with a
// space that is no --test-reporter flag is a shell's command line (sh -c,
// exec), read word by word.
function reportersOf(command, cwd) {
  return command.flatMap((arg, index) => {
    if (/\s/.test(arg) && !arg.startsWith('--test-reporter'))
      return reportersOf(arg.split(/\s+/), cwd);
    const inlineValue = arg.startsWith('--test-reporter=')
      ? arg.slice('--test-reporter='.length)
      : undefined;
    const value = arg === '--test-reporter' ? command[index + 1] : inlineValue;
    return value !== undefined && /^[./]/.test(value)
      ? [realPathOf(resolve(cwd, value))]
      : [];
  });
}

// Why a mutant of `file` cannot reach a --test-reporter module of `runner`.
const reporterReason = (file, runner) =>
  `${file} is a --test-reporter module of ${runner}: Node's test runner process loads its reporters itself and never runs an --import preload, so no in-memory mutant reaches it there; prove it through a test that only imports it`;

// Runs one mutant once, in the memory of the run's processes: the main run,
// or, with `confirming`, the confirming run, whose hook gives each launch
// outside the run the carrier. Each process that loads a mutated file logs it.
async function runInMemory(mutation, confirming) {
  await using dir = await new TemporaryFiles().directory('write-test-mutant-');
  const log = join(dir.path, 'loads.jsonl');
  const specFile = join(dir.path, 'spec.json');
  const edits = mutation.edits.map((edit) => ({
    ...edit,
    file: pathOf(edit.file),
  }));
  writeFileSync(
    specFile,
    JSON.stringify({ log, edits, ...(confirming && { confirming: true }) }),
  );
  let result;
  try {
    result = await run(commandOf(mutation), {
      NODE_OPTIONS: [inheritedNodeOptions, carrierOf(specFile)]
        .filter(Boolean)
        .join(' '),
    });
  } finally {
    rmSync(specFile, { force: true });
  }
  const loads = existsSync(log)
    ? readFileSync(log, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
    : [];
  return { result, loads };
}

// What a list of outside launches did, for a reason.
const droppedBy = (outside) => {
  const launches = outside
    .map(
      ({ pid, thread, command }) =>
        `process ${pid} (thread ${thread}) started ${command}`,
    )
    .join('; ');
  return `${launches} with an env that drops NODE_OPTIONS (the carrier)`;
};

// The verdict of one run, before the outside rule: a mutant no process loaded
// proves nothing, so it is INVALID rather than SURVIVED.
function judge(mutation, original, { result, loads }) {
  const drift = [...original].some(
    ([file, text]) =>
      !existsSync(pathOf(file)) || readFileSync(pathOf(file), 'utf8') !== text,
  );
  const applied = loads.filter((load) => load.applied);
  // Each child process or worker a process of the run started with an env
  // that drops the carrier: in the main run it ran whatever it loaded
  // unmutated; in the confirming run the hook gave it the carrier.
  const outside = loads
    .filter((load) => load.outside)
    .map(({ pid, thread, outside: command }) => ({ pid, thread, command }));
  const evidence = {
    loadedBy: new Set(applied.map((load) => `${load.pid}:${load.thread}`)).size,
    drift,
    exit: result.exit,
    tests: result.tests,
    excerpt: excerpt(result.output),
    ...(outside.length && { outside }),
    ...(result.docker && { docker: result.docker }),
  };
  const mismatch = loads.find((load) => load.applied === false);
  if (mismatch) {
    return {
      verdict: 'INVALID',
      reason: `find does not match exactly once in the source Node loaded from ${mismatch.url}`,
      ...evidence,
    };
  }
  // A loader that read a mutated file itself ran the original in that thread,
  // so a pass proves nothing about the mutant.
  const unserved = loads.filter((load) => load.unserved);
  if (unserved.length) {
    const where = [
      ...new Set(
        unserved.map(
          (load) =>
            `${fileURLToPath(load.url)} (process ${load.pid}, thread ${load.thread})`,
        ),
      ),
    ];
    return {
      verdict: 'INVALID',
      reason: `the hook did not serve a load of ${where.join(', ')}: Node compiled it from a source a loader read itself`,
      ...evidence,
    };
  }
  const loaded = new Set(applied.map((load) => load.url));
  const unloaded = [...original.keys()].filter(
    (file) => !loaded.has(urlOf(file)),
  );
  // Node's test runner process loads its --test-reporter modules and never
  // runs an --import preload (Node 26.13.1, #6633, #6805), so a reporter runs
  // the original in each test runner of the run: the command's own, and each
  // one a process of the run started (the hook's `testRunner` records).
  const runners = [
    {
      runner: 'the command',
      reporters: reportersOf(commandOf(mutation), spec.cwd),
    },
    ...loads
      .filter((load) => load.testRunner)
      .map(({ pid, thread, testRunner, cwd }) => ({
        runner: `a test runner that process ${pid} (thread ${thread}) started`,
        reporters: reportersOf(testRunner, cwd),
      })),
  ];
  const reporterOf = (files) => {
    for (const file of files) {
      const found = runners.find(({ reporters }) =>
        reporters.includes(realPathOf(pathOf(file))),
      );
      if (found) return reporterReason(file, found.runner);
    }
    return undefined;
  };
  const unloadedReporter = reporterOf(unloaded);
  if (unloadedReporter)
    return {
      verdict: 'INVALID',
      reason: `mutant never loaded: ${unloadedReporter}`,
      ...evidence,
    };
  if (unloaded.length) {
    const where = outside.length
      ? `; ${droppedBy(outside)}: the mutant cannot reach it; make that launcher keep NODE_OPTIONS`
      : '';
    return {
      verdict: 'INVALID',
      reason: `mutant never loaded: no process of the run loaded ${unloaded.join(', ')}${where}`,
      ...evidence,
    };
  }
  if (result.timedOut)
    return { verdict: 'TIMEOUT', killedPids: result.killedPids, ...evidence };
  const verdict = classify(result);
  // A pass proves nothing about a reporter that ran the original; a failure
  // came from a process that ran the mutant, so CAUGHT stands, as it does
  // beside an outside launch.
  const loadedReporter =
    verdict.verdict === 'SURVIVED' && reporterOf([...original.keys()]);
  if (loadedReporter)
    return {
      verdict: 'INVALID',
      reason: `the tests passed, but ${loadedReporter}`,
      ...evidence,
    };
  return { ...verdict, ...evidence };
}

// Proves one mutant in memory. A pass proves nothing about a launch the
// mutant could not reach, so a main run that passes with outside launches is
// run once more as the confirming run, with the carrier given to each of
// them: CAUGHT there means the launcher hid the mutant (INVALID), SURVIVED
// means those launches did not matter (SURVIVED, with `confirming`), and any
// other verdict there is INVALID. Every other main verdict stands, CAUGHT
// included, and the main run never changes a launch's env.
async function proveInMemory(mutation, original) {
  const main = judge(mutation, original, await runInMemory(mutation, false));
  if (main.verdict !== 'SURVIVED' || !main.outside) return main;
  confirmingRuns += 1;
  const second = judge(mutation, original, await runInMemory(mutation, true));
  const { verdict, reason } = second;
  const confirming = {
    verdict,
    ...(reason && { reason }),
    loadedBy: second.loadedBy,
    injected: second.outside?.length ?? 0,
    exit: second.exit,
    tests: second.tests,
    excerpt: second.excerpt,
    ...(second.killedPids && { killedPids: second.killedPids }),
    ...(second.docker && { docker: second.docker }),
  };
  const line = { ...main, drift: main.drift || second.drift, confirming };
  const dropped = droppedBy(main.outside);
  if (verdict === 'SURVIVED') return line;
  if (verdict === 'CAUGHT') {
    invalidByOutside += 1;
    return {
      ...line,
      verdict: 'INVALID',
      reason: `the tests passed, but ${dropped}, and the confirming run, which gave those launches the carrier, failed: the launcher hid the mutant; make that launcher keep NODE_OPTIONS`,
    };
  }
  return {
    ...line,
    verdict: 'INVALID',
    reason: `the tests passed, but ${dropped}, and the confirming run, which gave those launches the carrier, was ${verdict}${reason ? `: ${reason}` : ''}`,
  };
}

// The type mode: each mutant is a text in the memory of this process, which
// the compiler of the project's tsc reads in place of the file on disk.
async function proveTypes() {
  let checker;
  let unmutated;
  try {
    checker = await projectChecker(spec.cwd, resolve(spec.cwd, spec.typecheck));
    unmutated = checker.check(new Map());
  } catch (error) {
    // undefined when no compiler was found; else it stops TypeScript 7's server.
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
  const claimed =
    ({ file, lines: [first, last] }) =>
    (error) =>
      error.file === pathOf(file) && error.line >= first && error.line <= last;
  const asText = (error) =>
    `${relative(spec.cwd, error.file)}:${error.line} TS${error.code} ${error.message}`;

  const baselines = new Map();
  for (const { assertion } of spec.mutations) {
    const key = JSON.stringify(assertion);
    if (baselines.has(key)) continue;
    const inProgram = unmutated.has(pathOf(assertion.file));
    const diagnostics = unmutated
      .errors(pathOf(assertion.file))
      .filter(claimed(assertion));
    const passed = inProgram && diagnostics.length === 0;
    baselines.set(key, passed);
    emit({
      kind: 'baseline',
      typecheck: resolve(spec.cwd, spec.typecheck),
      compiler,
      assertion,
      verdict: passed ? 'PASS' : 'INVALID-BASELINE',
      diagnostics,
      ...(passed
        ? {}
        : {
            reason: inProgram
              ? 'the claimed lines have a type error without any mutation'
              : `${assertion.file} is not in the program of ${spec.typecheck}`,
          }),
    });
  }

  for (const mutation of spec.mutations) {
    const { id, claim, assertion } = mutation;
    const report = (line) => {
      counts[line.verdict] = (counts[line.verdict] ?? 0) + 1;
      emit({ kind: 'mutation', id, claim, ...line });
    };
    if (!baselines.get(JSON.stringify(assertion))) {
      report({
        verdict: 'SKIPPED',
        reason: 'its assertion has no clean baseline (INVALID-BASELINE)',
      });
      continue;
    }
    const applied = mutatedTexts(mutation.edits);
    if (applied.error !== undefined) {
      report({ verdict: 'APPLY-FAILED', reason: applied.error });
      continue;
    }
    const mutant = check(
      new Map([...applied.mutated].map(([file, text]) => [pathOf(file), text])),
    );
    const drift = [...applied.original].some(
      ([file, text]) =>
        !existsSync(pathOf(file)) ||
        readFileSync(pathOf(file), 'utf8') !== text,
    );
    const diagnostics = mutant
      .errors(pathOf(assertion.file))
      .filter(claimed(assertion));
    const outside = [...applied.mutated.keys()].filter(
      (file) => !mutant.has(pathOf(file)),
    );
    if (outside.length) {
      report({
        verdict: 'INVALID',
        reason: `not in the program of ${resolve(spec.cwd, spec.typecheck)}: ${outside.join(', ')}`,
        diagnostics,
        drift,
      });
      continue;
    }
    // An error the mutation gave a mutated file itself: the mutant does not
    // compile, so it proves nothing. Errors the file had before stay allowed.
    const broken = [...applied.mutated.keys()].flatMap((file) => {
      const before = unmutated
        .errors(pathOf(file))
        .map(({ code, message }) => `${code} ${message}`);
      return mutant.errors(pathOf(file)).filter(({ code, message }) => {
        const at = before.indexOf(`${code} ${message}`);
        if (at === -1) return true;
        before.splice(at, 1);
        return false;
      });
    });
    if (broken.length) {
      report({
        verdict: 'INVALID',
        reason: `the mutant does not compile: ${broken.map(asText).join('; ')}`,
        diagnostics,
        drift,
      });
      continue;
    }
    report({
      verdict: diagnostics.length ? 'CAUGHT' : 'SURVIVED',
      diagnostics,
      drift,
    });
  }
}

// The runtime mode: each mutant runs under the test command, in memory.
async function proveRuntime() {
  const baselines = new Map();
  for (const command of [spec.command, ...spec.mutations.map(commandOf)]) {
    const key = JSON.stringify(command);
    if (baselines.has(key)) continue;
    const result = await run(command);
    const passed =
      result.exit === 0 &&
      result.tests?.pass > 0 &&
      result.tests.fail === 0 &&
      result.tests.cancelled === 0;
    baselines.set(key, passed);
    emit({
      kind: 'baseline',
      command,
      verdict: passed ? 'PASS' : 'INVALID-BASELINE',
      exit: result.exit,
      tests: result.tests,
      ...(result.docker && { docker: result.docker }),
      ...(passed
        ? {}
        : {
            reason:
              result.exit !== 0
                ? `command exited ${result.exit}`
                : !result.tests
                  ? 'no structured test evidence; configure node-evidence.mjs as a Node test reporter'
                  : 'no named tests passed; check the filter, skips and test registration',
            excerpt: excerpt(result.output),
          }),
    });
  }

  for (const mutation of spec.mutations) {
    const { id, claim } = mutation;
    const report = (line) => {
      counts[line.verdict] = (counts[line.verdict] ?? 0) + 1;
      emit({ kind: 'mutation', id, claim, ...line });
    };
    if (!baselines.get(JSON.stringify(commandOf(mutation)))) {
      report({
        verdict: 'SKIPPED',
        reason: 'its command has no valid passing baseline (INVALID-BASELINE)',
      });
      continue;
    }
    const applied = mutatedTexts(mutation.edits);
    if (applied.error !== undefined) {
      report({ verdict: 'APPLY-FAILED', reason: applied.error });
      continue;
    }
    report(await proveInMemory(mutation, applied.original));
  }
}

const commandOf = (mutation) => mutation.command ?? spec.command;
const counts = {};
// The confirming runs made, and the mutations whose confirming run caught
// the mutant, so read INVALID because a launch dropped the carrier.
let confirmingRuns = 0;
let invalidByOutside = 0;
if (typeMode) {
  await proveTypes();
  emit({ kind: 'summary', counts });
} else {
  await proveRuntime();
  emit({ kind: 'summary', counts, invalidByOutside, confirmingRuns });
}
