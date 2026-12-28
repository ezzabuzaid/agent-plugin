// Lists what a node-native scan has to judge in one repository, without
// judging it:
//   - each workspace's direct dependencies that a catalog entry, or e18e,
//     covers, with every import site and the members that site uses. From
//     e18e count its `native` replacements and its `removal` verdicts (the
//     package can just be deleted, `removal` carries e18e's reason), each only
//     when Node ships it: the surface has the id, its `nodeFeatureId` loads in
//     this Node, it links Node's docs, or it is ECMAScript (an MDN
//     `Web/JavaScript/` page). Bun, Deno, browser-only and tooling advice
//     (jquery → DOM, lodash wholesale, npm-check) do not count;
//   - calls to APIs the surface marks deprecated (stability 0) or legacy (3),
//     found through the file's own import of the module, or as `new X(` and
//     `X.member(` for a global such as Buffer;
//   - lines that match a catalog idiom's `seed` (a place to look, never proof
//     that the idiom is there or that nothing else is);
//   - the start commands of the workspace's own files (package.json scripts, Nx
//     targets, workflows, Dockerfiles, compose files, shell scripts, shebangs,
//     the hooks and command settings of Claude Code):
//     every start of `node`, and each start of a program that a dependency of
//     the workspace, or of the repository's root, brings as a `bin`. Every
//     start whose program could not be read is listed too, with the reason;
//   - declared dependencies that Node shadows: a bare name such as `buffer` or
//     `punycode` always loads Node's built-in module, never the package.
// It reads the files git tracks or would track, so .gitignore applies, and
// writes nothing there. A path of git that is a folder (a submodule) or a link to
// itself has no text and is passed over. Like the probe, it runs itself on the Node the surface
// was built on (`--surface`), because what "Node ships" means is that Node.
// When the machine's Node is another version, that Node is downloaded once,
// with a checksum, into get-node's cache folder.
//
//   node scripts/dist/inventory.mjs <repo> [--catalog <dir>] [--surface <path>]
//     [--e18e <version|url>] [--node-mirror <url>]
//
// `--e18e` is a module-replacements version (fetched from unpkg), or the URL
// that serves its native.json, micro-utilities.json and preferred.json
// manifests (a mirror). `--node-mirror` is the base URL Node is downloaded
// from (default: get-node's rule, see on-node.mjs).
//
// A catalog entry covers a package that it names under `replaces` or
// `commands`. For such a dependency, each import site splits the names it uses
// (named imports, members read off a default or namespace binding, and
// `default` when that binding is called or constructed) into `mapped`, which a
// mapping row of the entries covers, and `unmapped`, which keep the package
// unless a reader finds otherwise. `gaps` holds, for each used name, the gap
// rows the entries prove for it (`'cloneDeep: class instance'` is a case of
// `cloneDeep`): a mapped name with gaps maps except in those cases.
// `improvements` holds, the same way, the rows where Node does better than the
// package (`improves`): a change the migration brings, not a reason to keep it.
// The `commands` rows split a start site that runs a program the same way, and
// the one name it uses is that program: `mapped: ['nodemon']`, with the gaps of
// the rows `'nodemon: <case>'`. A start that names the package and not a program
// (`npx @scope/name@1`, also `npm exec`, `pnpm dlx`, `pnpx`, `bunx`) uses the
// program that npm runs for it: the only one of the package, else the one with
// the name of the package. Where npm finds none, the name is the word as written,
// which no row maps.
//
// An e18e replacement that the surface marks deprecated or legacy does not
// count: Node itself says not to use it (util.inherits → class extends).
//
// A workspace is a directory with a package.json. `runtime` is 'browser' when
// its package.json has a `browser` field, or when one of its tsconfig*.json
// files has DOM in `lib` and none of them has node in `types`; otherwise
// 'node'. `signals` say what was seen.
//
// Stdout is one JSON document:
//   { repo, e18e, notInstalled,
//     features: [{ entry, name, effect?, cases: [{ case, effect }] }],
//     starts, workspaces: [{ path, runtime, signals,
//       dependencies: [{ package, entries, e18e, removal?, sites: [
//         { file, line, specifier, typeOnly, imports, members, mapped?, unmapped?, gaps?, improvements? }
//         | { file, line, start: true, command, program, mapped?, unmapped?, gaps?, improvements? }
//         | { file, line, start: true, specifier, flag }] }],
//       shadowed: [{ package, sites, pathSites }],
//       starts: [<start>],
//       deprecated: [{ file, line, api, guidance }],
//       seeds: [{ file, line, entry, idiom }] }] }
// A site with `start: true` is a start command: one that runs the dependency's
// `program`, or one that loads its module with a `flag` of Node (`--import
// dotenv/config`; `--require` and `--experimental-loader` too, by any spelling,
// also in NODE_OPTIONS). It is in the workspace that declares the dependency,
// which is the root's when the file's own workspace does not declare it.
//
// `shadowed` has a declared dependency that is named like a built-in module.
// `sites` are its imports that load the built-in. `pathSites` are those that
// do reach the package, by a path (`punycode/`). Both are
// [{ file, line, specifier, typeOnly }].
//
// A <start> is a row of starts.mjs, whose header has every field: of the kind
// `node` or `unread`, or of the kind `program` with `package`, the dependency
// that brings the program. A start is in the deepest workspace that holds its
// file; the `starts` beside `workspaces` has those of files outside them all.
// Beside the fields of starts.mjs, a `node` row has what the catalog knows of
// its flags and variables, each an empty list when that is nothing:
//   spellings  [{ entry, spelling, now, gaps, improvements }]: each older
//              spelling (a `spellings` key of an entry) that the start has, once.
//              It is compared as written, with an underscore read as a dash; a
//              key with a value (`--unhandled-rejections=throw`) is one flag
//              with that value. `now` is what to write in its place, null when
//              nothing takes it. `gaps` and `improvements` are lists of text.
//   uses       the names of the `features` that the start turns on, by any
//              spelling. Of a flag and its `--no-` form, the last one counts.
//
// `features` has each opt-in feature of a start that the catalog knows, once:
// `name` is its flag or variable, and `effect` what it changes. `cases` has the
// effects proven for one case of it; `effect` is absent when there are only
// cases (`--disable-proto`, whose effect depends on its value).
//
// `notInstalled` names, once, each declared dependency that has no installed
// package: what it brings as `bin` is not known, so its starts are missing.
// Exit 0: listed. Exit 2: not a git work tree, e18e unreachable, the
// surface's Node could not be fetched, or a read failed (also: a package.json
// or a surface entry of a shape that has no meaning); reason on stderr.
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { builtinModules } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs, promisify } from 'node:util';

import { memberOf, parseSpec, readCatalog } from './catalog.mjs';
import { runOn } from './on-node.mjs';
import { readStarts } from './starts.mjs';
import { WorkspaceBins } from './starts/bins.mjs';
import { readNodeNames } from './starts/node-names.mjs';
import { isRecord } from './starts/tree.mjs';

const skill = join(import.meta.dirname, '..', '..');
const E18E = '3.4.0';
const SOURCE = /\.[cm]?[jt]sx?$/;
const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];
const BUILTINS = new Set(
  builtinModules.map((name) => name.replace(/^node:/, '')),
);
// The modules that a bare name loads. Node lists those it gives only behind the
// scheme (`node:sqlite`) with the scheme: `sqlite` is a package.
const BARE_BUILTINS = new Set(
  builtinModules.filter((name) => !name.startsWith('node:')),
);
// The flags whose value is a module that Node loads before the entry.
const LOADING_FLAGS = new Set([
  'cli:--require',
  'cli:--import',
  'cli:--experimental-loader',
]);
const CLAUSE_IMPORTS = [
  /\bimport\s([\w$*{}\s,]+)\sfrom\s*['"]([^'"]+)['"]/g,
  /\bexport\s([\w$*{}\s,]+)\sfrom\s*['"]([^'"]+)['"]/g,
];
// The `type` of `import type { X }`; in `import type from` it is the name bound.
const TYPE_MODIFIER = /^\s*type\s(?=[\s\S])/;
const BARE_IMPORT = /\bimport\s*['"]([^'"]+)['"]/g;
const DYNAMIC_IMPORT =
  /(?:\b(?:const|let|var)\s+([\w$]+|\{[^}]*\})\s*=\s*)?(?:await\s+)?\b(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

// The package that a specifier names; null for one with the `node:` scheme,
// which never loads a package.
const toPackageName = (specifier) => {
  if (specifier.startsWith('node:')) return null;
  if (BUILTINS.has(specifier)) return specifier;
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
};

// The package that a flag's value loads; null for a path, a URL or a built-in.
const readLoadedPackage = (value) =>
  /^[./#]/.test(value) || URL.canParse(value) || BARE_BUILTINS.has(value)
    ? null
    : toPackageName(value);

const lineAt = (text, index) => text.slice(0, index).split('\n').length;

// What a clause binds: the names it imports, the local name of each
// (`{ parse as parseUrl }`, `{ parse: parseUrl }`), and local names for the
// whole module (a default, a namespace, or a `default:` out of a dynamic import).
function readBindings(clause) {
  const imports = [];
  const locals = [];
  const aliases = {};
  const named = clause.match(/\{([^}]*)\}/)?.[1];
  for (const part of (named ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)) {
    const [imported, local = imported] = part
      .replace(/^type\s+/, '')
      .split(/\s+as\s+|\s*:\s*/);
    if (imported === 'default') locals.push(local);
    else {
      imports.push(imported);
      aliases[imported] = local;
    }
  }
  const rest = clause
    .replace(/\{[^}]*\}/, '')
    .replace(/,/g, ' ')
    .trim();
  const namespace = rest.match(/\*\s+as\s+([\w$]+)/);
  if (namespace) locals.push(namespace[1]);
  else if (/^[\w$]+$/.test(rest)) locals.push(rest);
  if (locals.length > 0) imports.unshift('default');
  return { imports, locals, aliases };
}

function importsIn(text) {
  const found = [];
  const add = (index, specifier, bindings, typeOnly) =>
    found.push({
      specifier,
      line: lineAt(text, index),
      typeOnly,
      ...bindings,
    });
  for (const pattern of CLAUSE_IMPORTS) {
    for (const { index, 1: clause, 2: specifier } of text.matchAll(pattern))
      add(
        index,
        specifier,
        readBindings(clause.replace(TYPE_MODIFIER, '')),
        TYPE_MODIFIER.test(clause),
      );
  }
  for (const { index, 1: specifier } of text.matchAll(BARE_IMPORT))
    add(index, specifier, readBindings(''), false);
  for (const { index, 1: clause = '', 2: specifier } of text.matchAll(
    DYNAMIC_IMPORT,
  ))
    add(
      index,
      specifier,
      /^[\w$]+$/.test(clause)
        ? { imports: ['default'], locals: [clause], aliases: {} }
        : readBindings(clause),
      false,
    );
  return found;
}

// Every name of a member chain counts: `chalk.red.ansi256(208)` uses red and
// ansi256, so a gap behind a chained name still reaches the site.
function membersUsed(text, locals) {
  const members = new Set();
  for (const local of locals) {
    const chain = new RegExp(
      `(?<![\\w$.])${RegExp.escape(local)}((?:\\s*\\??\\.\\s*[\\w$]+)+)`,
      'g',
    );
    for (const match of text.matchAll(chain)) {
      for (const name of match[1]
        .split('.')
        .map((part) => part.replace(/[\s?]/g, ''))
        .filter(Boolean))
        members.add(name);
    }
  }
  return [...members].sort();
}

const calledDirectly = (text, locals) =>
  locals.some((local) =>
    new RegExp(
      `(?:(?<![\\w$.])${RegExp.escape(local)}\\s*\\(|\\bnew\\s+${RegExp.escape(local)}\\b)`,
    ).test(text),
  );

function linesMatching(text, pattern, skip) {
  return [...text.matchAll(pattern)]
    .map((match) => lineAt(text, match.index))
    .filter((line) => line !== skip);
}

// Deprecated and legacy APIs a file can be searched for: `<module>.<member>`
// through the file's import of that module, `new X` and `X.<member>` for a
// global X. Instance members (`buf.slice`) need types, so they are left to the
// reader.
function deprecatedTargets(surface) {
  const targets = [];
  for (const [api, entry] of Object.entries(surface.apis)) {
    if (entry.stability !== 0 && entry.stability !== 3) continue;
    const name = api.slice(api.indexOf(':') + 1);
    const guidance = entry.guidance ?? [];
    const ctor = /^new\s+([\w$]+)$/.exec(name)?.[1];
    if (ctor && typeof globalThis[ctor] === 'function') {
      targets.push({
        api,
        guidance,
        global: new RegExp(`\\bnew\\s+${RegExp.escape(ctor)}\\s*\\(`, 'g'),
      });
      continue;
    }
    const dot = name.lastIndexOf('.');
    if (dot < 0) continue;
    const [owner, member] = [name.slice(0, dot), name.slice(dot + 1)];
    if (BUILTINS.has(owner))
      targets.push({ api, guidance, module: owner, member });
    else if (/^[A-Z]/.test(owner) && typeof globalThis[owner] === 'function') {
      targets.push({
        api,
        guidance,
        global: new RegExp(
          `(?<![\\w$.])${RegExp.escape(owner)}\\.${RegExp.escape(member)}\\b`,
          'g',
        ),
      });
    }
  }
  return targets;
}

function deprecatedIn(file, text, imports, targets) {
  const hits = [];
  for (const target of targets) {
    if (target.global) {
      for (const line of linesMatching(text, target.global))
        hits.push({ file, line, api: target.api, guidance: target.guidance });
      continue;
    }
    for (const site of imports.filter(
      (item) =>
        item.specifier.replace(/^node:/, '') === target.module &&
        !item.typeOnly,
    )) {
      const local = site.aliases[target.member];
      const patterns = [
        ...(local
          ? [new RegExp(`(?<![\\w$.])${RegExp.escape(local)}\\s*\\(`, 'g')]
          : []),
        ...site.locals.map(
          (local) =>
            new RegExp(
              `(?<![\\w$.])${RegExp.escape(local)}\\s*\\.\\s*${RegExp.escape(target.member)}\\b`,
              'g',
            ),
        ),
      ];
      for (const pattern of patterns) {
        for (const line of linesMatching(text, pattern, site.line))
          hits.push({ file, line, api: target.api, guidance: target.guidance });
      }
    }
  }
  return hits;
}

async function readJson(path) {
  const text = await readFile(path, 'utf8');
  try {
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError)
      throw new Error(`${path} is not valid JSON: ${error.message}`, {
        cause: error,
      });
    throw error;
  }
}

// The text at a path that git lists; null when it is deleted, a folder (a git submodule) or a link
// to itself.
async function readIfPresent(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (['ENOENT', 'EISDIR', 'ELOOP'].includes(error.code)) return null;
    throw error;
  }
}

async function describeWorkspace(directory, files) {
  const path = join(directory, 'package.json');
  const manifest = await readJson(path);
  if (!isRecord(manifest)) throw new Error(`${path} is not an object`);
  for (const field of DEPENDENCY_FIELDS)
    if (manifest[field] !== undefined && !isRecord(manifest[field]))
      throw new Error(`${path}: \`${field}\` is not an object`);
  const signals = manifest.browser ? ['package.json has a browser field'] : [];
  let dom = false;
  let node = false;
  for (const file of files) {
    const tsconfig = await readIfPresent(join(directory, file));
    if (tsconfig === null) continue;
    const lib = tsconfig.match(/"lib"\s*:\s*\[([^\]]*)\]/)?.[1] ?? '';
    const types = tsconfig.match(/"types"\s*:\s*\[([^\]]*)\]/)?.[1] ?? '';
    if (/"dom"/i.test(lib)) {
      dom = true;
      signals.push(`${file} lib has DOM`);
    }
    if (/"node"/.test(types)) {
      node = true;
      signals.push(`${file} types have node`);
    }
  }
  return {
    runtime: manifest.browser || (dom && !node) ? 'browser' : 'node',
    signals,
    manifest,
  };
}

function shipsInNode(replacement, stabilities) {
  const known = stabilities.get(replacement.id);
  if (known) return !known.has(0) && !known.has(3);
  const feature = replacement.nodeFeatureId;
  if (feature) {
    const module = process.getBuiltinModule(
      feature.moduleName.replace(/^(?!node:)/, 'node:'),
    );
    return (
      module !== undefined &&
      (feature.exportName === undefined || feature.exportName in module)
    );
  }
  if (replacement.url?.type === 'node') return true;
  return (
    replacement.url?.type === 'mdn' &&
    replacement.url.id.startsWith('Web/JavaScript/')
  );
}

/**
 * @typedef {{
 *   id: string,
 *   type: string,
 *   description?: string,
 *   nodeFeatureId?: { moduleName: string, exportName?: string },
 *   url?: { type: string, id: string },
 * }} Replacement One replacement of a module-replacements manifest.
 */

/** @typedef {{ mappings: Record<string, { replacements: string[] }>, replacements: Record<string, Replacement> }} Manifest */

/**
 * @param {string} source
 * @param {string} name
 * @returns {Promise<Manifest>}
 */
async function manifest(source, name) {
  const base = /^\d+\.\d+\.\d+$/.test(source)
    ? `https://unpkg.com/module-replacements@${source}/manifests`
    : source;
  const url = `${base.replace(/\/$/, '')}/${name}.json`;
  const response = await fetch(url).catch((error) => {
    throw new Error(
      `${url} could not be fetched: ${error.cause?.code ?? error.message}`,
    );
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return /** @type {Manifest} */ (await response.json());
}

async function e18eNative(source, surface) {
  // Every stability the surface records under a name, whichever doc or the
  // runtime listed it (`buffer:Buffer.from` and `js:Buffer.from`).
  const stabilities = new Map();
  for (const [id, entry] of Object.entries(surface.apis)) {
    const name = id.slice(id.indexOf(':') + 1);
    if (!stabilities.has(name)) stabilities.set(name, new Set());
    if (entry.stability !== undefined)
      stabilities.get(name).add(entry.stability);
  }
  const byPackage = new Map();
  for (const name of ['native', 'micro-utilities', 'preferred']) {
    const { mappings, replacements } = await manifest(source, name);
    for (const [moduleName, mapping] of Object.entries(mappings)) {
      const shipped = mapping.replacements.flatMap((id) => {
        const item = replacements[id];
        return item && shipsInNode(item, stabilities) ? [item] : [];
      });
      const native = shipped
        .filter((item) => item.type === 'native')
        .map((item) => item.id);
      const removal = shipped.find(
        (item) => item.type === 'removal',
      )?.description;
      if (native.length === 0 && !removal) continue;
      const known = byPackage.get(moduleName) ?? { native: [] };
      byPackage.set(moduleName, {
        native: [...new Set([...known.native, ...native])].sort(),
        ...((known.removal ?? removal) && {
          removal: known.removal ?? removal,
        }),
      });
    }
  }
  return byPackage;
}

const listClaims = (rows) => ({
  gaps: rows.flatMap(({ gap }) => gap ?? []),
  improvements: rows.flatMap(({ improves }) => improves ?? []),
});

/** The rows that the catalog has under `replaces` or `commands`, by the package they are about. */
class PackageRows {
  #packages;

  constructor(catalog, group) {
    this.#packages = Map.groupBy(
      catalog.flatMap(({ id, entry }) =>
        Object.entries(entry[group] ?? {}).flatMap(([spec, rows]) => {
          const parsed = parseSpec(spec);
          if (!parsed)
            throw new Error(
              `catalog entry ${id}: ${spec} is not <package>@<version>[/<subpath>]`,
            );
          return Object.entries(rows).map(([key, { gap, improves }]) => ({
            entry: id,
            package: parsed.name,
            member: memberOf(key),
            gap,
            improves,
          }));
        }),
      ),
      (row) => row.package,
    );
  }

  #find(name) {
    return this.#packages.get(name) ?? [];
  }

  /** The ids of the entries that cover a package; none for another package. */
  listEntries(name) {
    return [...new Set(this.#find(name).map(({ entry }) => entry))];
  }

  /** What the rows say about the names of a package that a site uses. */
  judge(name, used) {
    const rows = this.#find(name);
    const mapped = new Set(
      rows.filter(({ gap }) => !gap).map(({ member }) => member),
    );
    const claims = used.map((member) => [
      member,
      listClaims(rows.filter((row) => row.member === member)),
    ]);
    const pick = (kind) =>
      Object.fromEntries(
        claims
          .filter(([, claim]) => claim[kind].length > 0)
          .map(([member, claim]) => [member, claim[kind]]),
      );
    return {
      mapped: used.filter((member) => mapped.has(member)),
      unmapped: used.filter((member) => !mapped.has(member)),
      gaps: pick('gaps'),
      improvements: pick('improvements'),
    };
  }
}

// The rows of a group of an entry whose key is `<name>` or `<name>: <case>`, by name.
const rowsByName = (rows = {}) => [
  ...Map.groupBy(Object.entries(rows), ([key]) => memberOf(key)),
];

// The older spellings of a start. The value that a key may give is apart from
// its flag, as it is in a start.
const readSpellings = (catalog) =>
  catalog.flatMap(({ id, entry }) =>
    rowsByName(entry.spellings).map(([spelling, rows]) => {
      const [name, ...value] = spelling.split('=');
      const claims = rows.map(([, row]) => row);
      return {
        name,
        value: value.length > 0 ? value.join('=') : undefined,
        hit: {
          entry: id,
          spelling,
          now: claims[0].now,
          ...listClaims(claims),
        },
      };
    }),
  );

const readFeatures = (catalog) =>
  catalog.flatMap(({ id, entry }) =>
    rowsByName(entry.features).map(([name, rows]) => {
      const { [name]: whole, ...cases } = Object.fromEntries(rows);
      return {
        entry: id,
        name,
        ...(whole && { effect: whole.effect }),
        cases: Object.entries(cases).map(([key, { effect }]) => ({
          case: key.slice(`${name}: `.length),
          effect,
        })),
      };
    }),
  );

// What the catalog knows of the flags and variables of a `node` start.
function matchStart({ flags, env }, { spellings, features }) {
  const given = [
    ...flags.map(({ flag, value }) => ({
      name: flag.startsWith('--') ? flag.replaceAll('_', '-') : flag,
      value,
    })),
    ...env,
  ];
  const isOn = ({ name }) => {
    const last = flags.findLast(({ id }) => id === `cli:${name}`);
    return last
      ? !last.negated
      : env.some((variable) => variable.name === name);
  };
  return {
    spellings: spellings
      .filter(({ name, value }) =>
        given.some(
          (item) =>
            item.name === name && (value === undefined || item.value === value),
        ),
      )
      .map(({ hit }) => hit),
    uses: features.filter(isOn).map(({ name }) => name),
  };
}

// Lists each start in its workspace, and as a site of the dependency that it
// runs or loads. A dependency of the root is there for every workspace.
async function addStarts(
  rows,
  { repo, workspaces, declaredIn, findWorkspace, commands, known },
) {
  const bins = new Map();
  for (const [root, names] of declaredIn)
    bins.set(root, await WorkspaceBins.read(join(repo, root), names));
  const outside = [];
  const findDependency = (owner, name) =>
    workspaces
      .get(owner)
      .dependencies.find((dependency) => dependency.package === name);

  for (const row of rows) {
    const root = findWorkspace(row.file);
    const owners = root === undefined ? [] : [...new Set([root, '.'])];
    const { starts } = workspaces.get(root) ?? { starts: outside };
    const { file, line } = row;
    if (row.kind === 'program') {
      const owner = owners.find((at) => bins.get(at)?.find(row));
      if (owner === undefined) continue;
      const { name, bin } = bins.get(owner).find(row);
      const { command, program } = row;
      starts.push({ ...row, package: name });
      const dependency = findDependency(owner, name);
      dependency?.sites.push({
        file,
        line,
        start: true,
        command,
        program,
        ...(dependency.entries.length > 0 && commands.judge(name, [bin])),
      });
      continue;
    }
    if (row.kind === 'unread') {
      starts.push(row);
      continue;
    }
    starts.push({ ...row, ...matchStart(row, known) });
    for (const { flag, id, value } of row.flags) {
      if (!LOADING_FLAGS.has(id) || !value) continue;
      const name = readLoadedPackage(value);
      const owner = owners.find((at) => declaredIn.get(at)?.includes(name));
      if (owner !== undefined)
        findDependency(owner, name)?.sites.push({
          file,
          line,
          start: true,
          specifier: value,
          flag,
        });
    }
  }
  return {
    starts: outside,
    notInstalled: [
      ...new Set(bins.values().flatMap(({ missing }) => missing)),
    ].sort(),
  };
}

async function listFiles(repo) {
  const { stdout } = await promisify(execFile)(
    'git',
    [
      '-C',
      repo,
      'ls-files',
      '-z',
      '--cached',
      '--others',
      '--exclude-standard',
    ],
    { maxBuffer: 512 * 1024 * 1024 },
  ).catch((error) => {
    throw new Error(
      `${repo} is not a git work tree: ${error.stderr?.trim() || error.message}`,
    );
  });
  return [...new Set(stdout.split('\0').filter(Boolean))].sort();
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      catalog: { type: 'string', default: join(skill, 'catalog') },
      surface: { type: 'string', default: join(skill, 'surface.json') },
      e18e: { type: 'string', default: E18E },
      'node-mirror': { type: 'string' },
    },
  });
  const [target, ...extra] = positionals;
  if (target === undefined || extra.length > 0)
    throw new Error('usage: inventory.mjs <repo>');
  const repo = resolve(target);
  const surface = await readJson(values.surface);
  await runOn(surface.node, { mirror: values['node-mirror'] });
  const nodeNames = readNodeNames(surface);
  const files = await listFiles(repo);
  const [catalog, e18e] = await Promise.all([
    readCatalog(values.catalog),
    e18eNative(values.e18e, surface),
  ]);

  const replaces = new PackageRows(catalog, 'replaces');
  const commands = new PackageRows(catalog, 'commands');
  const features = readFeatures(catalog);
  const seeds = catalog.flatMap(({ id, entry }) =>
    Object.entries(entry.idioms ?? {})
      .filter(([, row]) => row.seed)
      .map(([idiom, row]) => ({
        entry: id,
        idiom,
        pattern: new RegExp(row.seed, 'g'),
      })),
  );
  const targets = deprecatedTargets(surface);

  // git lists a tracked package.json even after it is deleted from the work
  // tree; such a directory is no workspace any more.
  const manifests = files
    .filter((file) => file === 'package.json' || file.endsWith('/package.json'))
    .map((file) => dirname(file));
  const workspaces = new Map();
  /** @type {Map<string, string[]>} */
  const declaredIn = new Map();
  for (const root of manifests) {
    const tsconfigs = files
      .filter(
        (file) =>
          dirname(file) === root &&
          /^tsconfig[\w.-]*\.json$/.test(basename(file)),
      )
      .map((file) => basename(file));
    let described;
    try {
      described = await describeWorkspace(join(repo, root), tsconfigs);
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    const { runtime, signals, manifest } = described;
    const declared = [
      ...new Set(
        DEPENDENCY_FIELDS.flatMap((field) =>
          Object.keys(manifest[field] ?? {}),
        ),
      ),
    ].sort();
    declaredIn.set(root, declared);
    const covered = declared
      .map((name) => ({
        name,
        entries: [
          ...new Set([
            ...replaces.listEntries(name),
            ...commands.listEntries(name),
          ]),
        ],
      }))
      .filter(({ name, entries }) => entries.length > 0 || e18e.has(name));
    workspaces.set(root, {
      path: root,
      runtime,
      signals,
      dependencies: covered.map(({ name, entries }) => {
        const { native = [], removal } = e18e.get(name) ?? {};
        return {
          package: name,
          entries,
          e18e: native,
          ...(removal && { removal }),
          sites: [],
        };
      }),
      shadowed: declared
        .filter((name) => BARE_BUILTINS.has(name))
        .map((name) => ({ package: name, sites: [], pathSites: [] })),
      starts: [],
      deprecated: [],
      seeds: [],
    });
  }
  const roots = [...workspaces.keys()];
  const findWorkspace = (file) =>
    roots
      .filter((root) => root === '.' || file.startsWith(`${root}/`))
      .sort((a, b) => b.length - a.length)[0];

  for (const file of files.filter(
    (name) => SOURCE.test(name) && !name.endsWith('.d.ts'),
  )) {
    const root = findWorkspace(file);
    if (root === undefined) continue;
    const text = await readIfPresent(join(repo, file));
    if (text === null) continue;
    const workspace = workspaces.get(root);
    const imports = importsIn(text);
    for (const dependency of workspace.dependencies) {
      for (const site of imports.filter(
        (item) => toPackageName(item.specifier) === dependency.package,
      )) {
        const members = membersUsed(text, site.locals);
        const used = [
          ...new Set([
            ...site.imports.filter((name) => name !== 'default'),
            ...members,
            ...(calledDirectly(text, site.locals) ? ['default'] : []),
          ]),
        ].sort();
        dependency.sites.push({
          file,
          line: site.line,
          specifier: site.specifier,
          typeOnly: site.typeOnly,
          imports: site.imports,
          members,
          ...(dependency.entries.length > 0 &&
            replaces.judge(dependency.package, used)),
        });
      }
    }
    for (const { package: name, sites, pathSites } of workspace.shadowed)
      for (const { line, specifier, typeOnly } of imports) {
        const site = { file, line, specifier, typeOnly };
        if (specifier === name) sites.push(site);
        else if (specifier.startsWith(`${name}/`))
          (BARE_BUILTINS.has(specifier) ? sites : pathSites).push(site);
      }
    workspace.deprecated.push(...deprecatedIn(file, text, imports, targets));
    for (const seed of seeds) {
      for (const line of linesMatching(text, seed.pattern))
        workspace.seeds.push({
          file,
          line,
          entry: seed.entry,
          idiom: seed.idiom,
        });
    }
  }

  const { starts, notInstalled } = await addStarts(
    await readStarts({ repo, files, ...nodeNames }),
    {
      repo,
      workspaces,
      declaredIn,
      findWorkspace,
      commands,
      known: { spellings: readSpellings(catalog), features },
    },
  );
  process.stdout.write(
    `${JSON.stringify({ repo, e18e: values.e18e, notInstalled, features, starts, workspaces: [...workspaces.values()] }, null, 2)}\n`,
  );
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  process.stderr.write(`inventory: ${error.message}\n`);
  process.exitCode = 2;
}
