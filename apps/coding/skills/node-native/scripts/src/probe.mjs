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
import { spawn } from 'node:child_process';
import { addAbortListener, once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { findPackageJSON } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { text } from 'node:stream/consumers';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual, parseArgs } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

import { memberOf, parseSpec, pinnedSpecs, readCatalog } from './catalog.mjs';
import { runOn } from './on-node.mjs';

// The source in scripts/src and its bundle in scripts/dist sit at the same depth, so both find
// the skill directory two levels up.
const self = import.meta.filename;
const skill = join(import.meta.dirname, '..', '..');

/** @type {NodeJS.Signals[]} */
const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

async function settle(run) {
  try {
    return { value: await run() };
  } catch (error) {
    return {
      threw: error?.code ?? error?.name ?? String(error),
      message: error?.message,
    };
  }
}

const preview = (outcome) =>
  'threw' in outcome
    ? `threw ${outcome.threw}`
    : inspect(outcome.value, {
        depth: 4,
        breakLength: Infinity,
        maxStringLength: 200,
      });

const explain = (outcome) =>
  'threw' in outcome && outcome.message
    ? `${preview(outcome)}: ${outcome.message}`
    : preview(outcome);

function lacking(row, sides) {
  const missing = sides.filter((name) => typeof row[name] !== 'function');
  return missing.length > 0
    ? `the row has no ${missing.join('() or ')}()`
    : undefined;
}

async function effect(row) {
  const claim = 'effect';
  const other = lacking(row, ['on', 'off']);
  if (other) return { claim, verdict: 'probe-error', other };
  const on = await settle(() => row.on());
  const off = await settle(() => row.off());
  const evidence = { native: explain(on), other: explain(off) };
  if ('threw' in on || 'threw' in off)
    return { claim, verdict: 'probe-error', ...evidence };
  const equal = isDeepStrictEqual(on.value, off.value);
  return { claim, verdict: equal ? 'no-effect' : 'holds', ...evidence };
}

async function compare(row, side, args = [], show = preview) {
  const claim = row.gap || row.improves ? 'differs' : 'equal';
  const other = lacking(row, ['native', side]);
  if (other) return { claim, verdict: 'probe-error', other };
  const native = await settle(() => row.native());
  const theirs = await settle(() => row[side](...args));
  const evidence = { native: show(native), other: show(theirs) };
  if ('threw' in theirs) return { claim, verdict: 'probe-error', ...evidence };
  const equal =
    !('threw' in native) && isDeepStrictEqual(native.value, theirs.value);
  if (row.gap)
    return { claim, verdict: equal ? 'gap-closed' : 'holds', ...evidence };
  if (row.improves)
    return {
      claim,
      verdict: equal ? 'improvement-lost' : 'holds',
      ...evidence,
    };
  return { claim, verdict: equal ? 'holds' : 'broken', ...evidence };
}

// The lookup behind `bin`. findPackageJSON resolves no export, so it finds a
// package that has no main or does not export its package.json.
async function programsOf(spec, parent) {
  const parsed = parseSpec(spec);
  if (!parsed?.name || parsed.subpath)
    throw new Error(`${spec} is not <package>[@<version>]`);
  const manifest = findPackageJSON(parsed.name, parent);
  if (!manifest) throw new Error(`${spec} has no package.json`);
  const { bin = {} } = JSON.parse(await readFile(manifest, 'utf8'));
  // A string is the file of one program, named as the package without its scope.
  const programs = new Map(
    typeof bin === 'string'
      ? [[basename(parsed.name), bin]]
      : Object.entries(bin),
  );
  return (program) => {
    const file = programs.get(program);
    if (file === undefined)
      throw new Error(
        `${spec} has no program ${program} in its bin; it has ${[...programs.keys()].join(', ') || 'none'}`,
      );
    return resolve(dirname(manifest), file);
  };
}

async function loadPlugin(load, spec, name = 'default') {
  const module = await load(spec);
  if (!(name in module)) throw new Error(`${spec} has no export ${name}`);
  return module[name];
}

async function rulesOn(
  { from, export: name, config },
  file,
  ESLint,
  load,
  cwd,
) {
  const { configs = {} } = await loadPlugin(load, from, name);
  if (!(config in configs))
    throw new Error(
      `the export ${name ?? 'default'} of ${from} has no config ${config}`,
    );
  const eslint = new ESLint({
    cwd,
    overrideConfigFile: true,
    overrideConfig: configs[config],
  });
  const on = new Set();
  for (const linted of new Set(['probe.mjs', 'probe.ts', file])) {
    // ESLint has no config for a file that no block of this one matches.
    const { rules = {} } = (await eslint.calculateConfigForFile(linted)) ?? {};
    for (const [rule, [severity]] of Object.entries(rules))
      if (severity !== 0) on.add(rule);
  }
  return on;
}

async function configMismatch(row, configs, resolve) {
  if ('on' in row) {
    const on = await resolve(configs[row.on]);
    return on.has(row.rule)
      ? undefined
      : `${row.rule} is not on in ${row.on} of ${configs[row.on].from}`;
  }
  for (const [name, config] of Object.entries(configs)) {
    const on = await resolve(config);
    if (on.has(row.rule))
      return `${row.rule} is on in ${name} of ${config.from}, but the row says it is not on`;
  }
  return undefined;
}

async function lint(row, load, configs, cwd) {
  const claim = 'reports';
  try {
    const { Linter, ESLint } = await load(`eslint@${row.eslint}`);
    const plugin = await loadPlugin(load, row.plugin, row.export);
    const { file = 'probe.mjs' } = row;
    const [namespace] = row.rule.split('/');
    const messages = new Linter({ configType: 'flat' }).verify(
      row.code,
      [
        {
          files: [`**/${file}`],
          plugins: { [namespace]: plugin },
          rules: { [row.rule]: 'error' },
          ...(row.parser && {
            languageOptions: { parser: await load(row.parser) },
          }),
        },
      ],
      file,
    );
    const unparsed = messages.find((message) => message.fatal);
    if (unparsed)
      throw new Error(
        `${file} does not parse ${row.parser ? `with ${row.parser}` : 'and the row names no parser'}: ${unparsed.message}`,
      );
    const reports = messages
      .filter((message) => message.ruleId === row.rule)
      .map((message) => message.message);
    if (reports.length === 0)
      return { claim, verdict: 'broken', other: preview({ value: messages }) };
    const mismatch =
      configs &&
      (await configMismatch(row, configs, (config) =>
        rulesOn(config, file, ESLint, load, cwd),
      ));
    if (mismatch) return { claim, verdict: 'config-mismatch', other: mismatch };
    return { claim, verdict: 'holds', other: reports.join('; ') };
  } catch (error) {
    return {
      claim,
      verdict: 'probe-error',
      other: preview({ threw: error?.message ?? String(error) }),
    };
  }
}

// Runs inside a child Node started with --experimental-import-meta-resolve,
// the only way `import.meta.resolve` honours a parent other than this file.
async function child() {
  const job = JSON.parse(await text(process.stdin));
  const { default: entry } = await import(job.module);
  const parent = pathToFileURL(join(job.from, 'package.json')).href;
  // A bare name Node knows as a built-in (`buffer`, `string_decoder`,
  // `util/types`) resolves to the built-in even when node_modules has a
  // package of that name, so the probe would compare Node with itself.
  const resolveSpec = (spec) => {
    const parsed = parseSpec(spec);
    if (!parsed)
      throw new Error(`${spec} is not <package>[@<version>][/<subpath>]`);
    const url = import.meta.resolve(
      `${parsed.name}${parsed.subpath ?? ''}`,
      parent,
    );
    if (url.startsWith('node:')) {
      throw new Error(
        `${spec} resolves to the Node built-in ${url}; key a file of the package (${parsed.name}@<version>/<file>)`,
      );
    }
    return url;
  };
  const load = (spec) => import(resolveSpec(spec));
  const rows = [];
  for (const [spec, members] of Object.entries(entry.replaces ?? {})) {
    const loaded = await settle(async () => {
      const url = resolveSpec(spec);
      return { url, module: await import(url) };
    });
    if ('threw' in loaded) {
      rows.push({
        group: spec,
        member: '*',
        claim: 'loads',
        verdict: 'probe-error',
        other: explain(loaded),
      });
      continue;
    }
    const { module, url } = loaded.value;
    for (const [member, row] of Object.entries(members)) {
      rows.push({
        group: spec,
        member,
        ...(await compare(row, 'package', [module, { url, load }])),
      });
    }
  }
  for (const [member, row] of Object.entries(entry.idioms ?? {})) {
    rows.push({ group: 'idioms', member, ...(await compare(row, 'idiom')) });
  }
  for (const [spec, members] of Object.entries(entry.commands ?? {})) {
    const group = { group: 'commands', package: spec };
    const found = await settle(() => programsOf(spec, parent));
    if ('threw' in found) {
      rows.push({
        ...group,
        member: '*',
        claim: 'loads',
        verdict: 'probe-error',
        other: explain(found),
      });
      continue;
    }
    for (const [member, row] of Object.entries(members)) {
      const bin = (program = memberOf(member)) => found.value(program);
      rows.push({
        ...group,
        member,
        ...(await compare(row, 'package', [{ bin }], explain)),
      });
    }
  }
  for (const [member, row] of Object.entries(entry.spellings ?? {})) {
    rows.push({ group: 'spellings', member, ...(await compare(row, 'old')) });
  }
  for (const [member, row] of Object.entries(entry.features ?? {})) {
    rows.push({ group: 'features', member, ...(await effect(row)) });
  }
  for (const [member, row] of Object.entries(entry.lint ?? {})) {
    rows.push({
      group: 'lint',
      member,
      ...(await lint(row, load, job.configs, job.from)),
    });
  }
  process.stdout.write(JSON.stringify(rows));
}

function killGroup(leader) {
  // A program that could not start leads no group.
  if (leader === undefined) return;
  try {
    process.kill(-leader, 'SIGKILL');
  } catch (error) {
    // Nothing in the group runs any more: ESRCH, or EPERM on macOS while its
    // last members wait to be reaped.
    if (error.code !== 'ESRCH' && error.code !== 'EPERM') throw error;
  }
}

// Runs a program to its end in a process group of its own. When `signal`
// aborts, the whole group is killed, so a program that a probe started ends
// with the probe, and the call rejects once the program is gone.
async function finish(file, args, { signal, input = '', ...options }) {
  signal.throwIfAborted();
  const program = spawn(file, args, { ...options, detached: true });
  using _kill = addAbortListener(signal, () => killGroup(program.pid));
  program.stdin?.end(input);
  const [stdout, stderr, [status]] = await Promise.all([
    text(program.stdout),
    program.stderr ? text(program.stderr) : '',
    once(program, 'close'),
  ]);
  signal.throwIfAborted();
  return { stdout, stderr, status };
}

const ENTRY_SECONDS = 120;

async function runEntry(
  { id, module, flags, env },
  { from, configs, tmp, stop },
) {
  const limit = AbortSignal.timeout(ENTRY_SECONDS * 1000);
  const { stdout, status } = await finish(
    process.execPath,
    ['--experimental-import-meta-resolve', ...flags, self, '--child'],
    {
      stdio: ['pipe', 'pipe', 'inherit'],
      env: { ...process.env, TMPDIR: tmp, ...env },
      input: JSON.stringify({ module, from, configs }),
      signal: AbortSignal.any([stop, limit]),
    },
  ).catch((error) => {
    // A stop of the whole run keeps its own error; the limit of one entry names that entry.
    if (stop.aborted || !limit.aborted) throw error;
    throw new Error(
      `the probes of ${id} did not end within ${ENTRY_SECONDS} seconds`,
      { cause: error },
    );
  });
  if (status !== 0) throw new Error(`the probes of ${id} exited ${status}`);
  return JSON.parse(stdout).map((row) => ({
    entry: id,
    ...(flags.length > 0 && { flags }),
    ...(Object.keys(env).length > 0 && { env }),
    ...row,
  }));
}

const runnable = ({ id, url, entry }) => ({
  id,
  module: url,
  flags: entry.flags ?? [],
  env: entry.env ?? {},
  entry,
});

async function entriesIn(directory, selected) {
  const catalog = await readCatalog(directory, selected);
  const missing = (selected ?? []).filter(
    (id) => !catalog.some((entry) => entry.id === id),
  );
  if (missing.length > 0)
    throw new Error(
      `no catalog entry named ${missing.join(', ')} in ${directory}`,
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

// The `<package>@<version>` each entry needs installed; subpaths of one
// version install once.
function installsOf(entry) {
  const { replaces, commands, lint } = pinnedSpecs(entry);
  return [
    ...[...replaces, ...lint].map(installSpec),
    ...commands.map(commandSpec),
  ];
}

async function lintConfigs(directory) {
  const { default: configs } = await import(
    pathToFileURL(join(directory, 'support', 'lint-configs.mjs')).href
  );
  return configs;
}

async function install(directory, specs, stop) {
  // Each spec comes from installSpec, so it parses.
  const versions = Map.groupBy(specs, (spec) => parseSpec(spec)?.name);
  const conflicts = [...versions]
    .filter(([, all]) => all.length > 1)
    .map(([, all]) => all.join(' and '));
  if (conflicts.length > 0)
    throw new Error(
      `the catalog probes two versions of one package: ${conflicts.join('; ')}`,
    );
  await writeFile(join(directory, 'package.json'), '{ "private": true }\n');
  const { stderr, status } = await finish(
    'npm',
    [
      'install',
      '--no-save',
      '--no-package-lock',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      ...specs,
    ],
    { cwd: directory, stdio: ['ignore', 'pipe', 'pipe'], signal: stop },
  );
  if (status !== 0)
    throw new Error(
      `npm install ${specs.join(' ')} failed with exit ${status}: ${stderr.trim()}`,
    );
}

async function readSurface(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(
        `no surface at ${path}; build it with surface.mjs --write first`,
        { cause: error },
      );
    }
    throw error;
  }
}

// Gives `run` a signal that aborts when SIGINT, SIGTERM or SIGHUP stops this
// process, lets it clean up, and then ends the process by the first of them.
// The listeners stay until then: at a Ctrl-C the terminal signals each process
// of its group and runOn passes the same signal on, so this process gets it
// twice, and the default action of the second would end it before the cleanup.
async function untilStopped(run) {
  const stopping = new AbortController();
  /** @type {NodeJS.Signals | undefined} */
  let by;
  const stop = (/** @type {NodeJS.Signals} */ name) => {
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
    'node-native-probe-',
  );
  // Beside the install, not in it: Node looks for node_modules and a
  // package.json in each folder above a file, so a row would find them.
  const tmp = join(scratch.path, 'tmp');
  await mkdir(tmp);
  if (values.site) {
    if (!values.from) throw new Error('--site needs --from <workspace>');
    const url = pathToFileURL(resolve(values.site)).href;
    const { default: entry } = await import(url);
    return await runEntry(
      runnable({ id: basename(values.site, '.mjs'), url, entry }),
      { from: resolve(values.from), configs: undefined, tmp, stop },
    );
  }
  const entries = await entriesIn(values.catalog, values.entry);
  const from = join(scratch.path, 'install');
  await mkdir(from);
  const configs = entries.some(({ entry }) => entry.lint)
    ? await lintConfigs(values.catalog)
    : undefined;
  const configSpecs = Object.values(configs ?? {})
    .flatMap(({ from, peers }) => [from, ...peers])
    .map(installSpec);
  const specs = [
    ...new Set([
      ...entries.flatMap(({ entry }) => installsOf(entry)),
      ...configSpecs,
    ]),
  ];
  if (specs.length > 0) await install(from, specs, stop);
  const rows = [];
  for (const entry of entries)
    rows.push(...(await runEntry(entry, { from, configs, tmp, stop })));
  return rows;
}

async function main() {
  const { values } = parseArgs({
    options: {
      catalog: { type: 'string', default: join(skill, 'catalog') },
      surface: { type: 'string', default: join(skill, 'surface.json') },
      entry: { type: 'string', multiple: true },
      site: { type: 'string' },
      from: { type: 'string' },
      'node-mirror': { type: 'string' },
      child: { type: 'boolean', default: false },
    },
  });
  if (values.child) {
    await child();
    return 0;
  }
  const surface = await readSurface(values.surface);
  await runOn(surface.node, { mirror: values['node-mirror'] });

  const rows = await untilStopped((stop) => probeRows(values, stop));
  process.stdout.write(`${JSON.stringify({ rows }, null, 2)}\n`);
  return rows.every((row) => row.verdict === 'holds') ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  process.stderr.write(`probe: ${error.message}\n`);
  process.exitCode = 2;
}
