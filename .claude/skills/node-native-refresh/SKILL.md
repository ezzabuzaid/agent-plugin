---
name: node-native-refresh
description: >
  Brings the node-native catalog up to the current Node LTS: rebuilds the
  surface snapshot, reviews every API that is new or changed since the last
  review, writes or updates catalog entries with their probes, and re-runs every
  probe so a gap the LTS closed turns into a mapping. Run inside the
  agent-plugin repository when `node-native` reports that the catalog lags the
  LTS, or to build the catalog the first time.
disable-model-invocation: true
---

# node-native-refresh

The skill this refreshes is `apps/coding/skills/node-native/` of the
agent-plugin repository: the catalog is its `catalog/`, one module per entry;
the snapshot is its `surface.json`; the scripts are its `scripts/dist/`, built
from `scripts/src/`. Each script's header comment is its full contract. Run each
command below in that folder.

## Procedure

### 1. Rebuild the snapshot

```
node scripts/dist/surface.mjs --write
```

Exit 1 prints the drift:

- `new`: APIs the last review did not see (all of them on the first build).
- `changedSinceReview`: doc changes that reached the LTS line after an entry's
  `reviewedAt`.
- `dangling`: entry `apis` the surface no longer has.
- `removed`: APIs gone from the LTS. A long `removed` list of one kind (ctor,
  flag, …) is a change in the docs JSON shape, not in Node: fix the walk in
  surface.mjs first (backlog: "check for a Node docs JSON shape change").

### 2. Review the drift

For every `new` API, decide whether userland code or a package does what it
does. Most APIs have no userland counterpart (`os.cpus`, `http2.*`, `v8.*`);
they need nothing: the committed snapshot is the record that they were
reviewed. For the rest, write or extend an entry. Group APIs that one capability
covers (`fs.glob`, `fsPromises.glob`, `fs.globSync`) into one entry.

For every `changedSinceReview` row, re-read the change and update the entry it
names: a new option may map a member that was a gap. Fix every `dangling` api.
Set `reviewedAt` to the LTS on every entry you reviewed.

On the first build, `new` is the whole surface: split it by module group and
give each group to one subagent, quoting this file and the entry format below.
Each subagent probes its own entries with `--entry`, so a file another agent is
still writing does not break its run.

### 3. Entry format

```js
// catalog/style-text.mjs
import { inspect, styleText } from 'node:util';
const plain = { validateStream: false };
const colors = Object.keys(inspect.colors);

export default {
  apis: ['util:util.styleText'],              // surface ids
  reviewedAt: 'v26.13.1',
  flags: [],                                  // CLI flags the native side needs
  replaces: {
    'chalk@5.6.0': {                          // one version per package, catalog-wide
      ...Object.fromEntries(colors.map((color) => [color, {
        native: () => styleText(color, 'x', plain),
        package: ({ Chalk }) => new Chalk({ level: 3 })[color]('x'),
      }])),
      ansi256: {
        gap: 'no 256-colour palette',         // a gap must have a probe that fails
        native: () => styleText('ansi256(208)', 'x', plain),
        package: ({ Chalk }) => new Chalk({ level: 3 }).ansi256(208)('x'),
      },
    },
  },
  idioms: {                                   // hand-written code, no package
    jsonClone: {
      seed: 'JSON\\.parse\\(JSON\\.stringify\\(', // where inventory looks; never coverage
      gap: 'a JSON round trip turns a Date into a string',
      native: () => structuredClone({ at: new Date(0) }),
      idiom: () => JSON.parse(JSON.stringify({ at: new Date(0) })),
    },
  },
  commands: {                                 // a program a start command runs, from a package's bin
    'cross-env@10.1.0': {                     // <package>@<version>, no subpath
      'cross-env': {                          // the program as typed, or '<program>: <case>'
        native: () => output(['-p', 'process.env.A'], { env: { A: '1' } }),
        package: ({ bin }) => output([bin(), 'A=1', process.execPath, '-p', 'process.env.A']),
      },
    },
  },
  spellings: {                                // an older way to write a Node start
    '--experimental-strip-types': {           // the flag or variable as typed, or '<spelling>: <case>'
      now: null,                              // what to write now; null: delete it
      native: () => output(['app.ts']),
      old: () => output(['--experimental-strip-types', 'app.ts']),
    },
  },
  features: {                                 // an opt-in start feature nothing in userland does
    '--permission': {                         // the flag or variable, or '<name>: <case>'
      effect: 'a read of a path that no flag allows is refused',
      on: async () => (await run(['--permission', '-p', "fs.readdirSync('/')"])).error,
      off: async () => (await run(['-p', "fs.readdirSync('/')"])).error,
    },
  },
  lint: {                                     // an existing rule that catches the pattern
    preferStructuredClone: {
      eslint: '10.16.0',
      plugin: 'eslint-plugin-unicorn@62.0.0',
      rule: 'unicorn/prefer-structured-clone',
      idiom: 'jsonClone',                     // what `code` is: idiom | dependency | api
      failed: '9 of 9 hits on good code: the code wants the JSON form of the value',
      code: 'const copy = JSON.parse(JSON.stringify(value));',
    },
    tsxInstalled: {                           // a rule that reads another file than JavaScript
      eslint: '10.16.0',
      plugin: '@zukhruf/eslint@0.8.858/nx',
      export: 'manifest',                     // the export that is the plugin; default: 'default'
      rule: 'manifest/no-typescript-runner',
      dependency: 'tsx',
      on: 'manifest/recommended',
      file: 'package.json',                   // the name `code` is linted as; default: 'probe.mjs'
      parser: 'jsonc-eslint-parser@3.3.2',    // the ESLint parser of that file, installed with the row
      code: '{ "devDependencies": { "tsx": "4.23.15" } }',
    },
  },
};
```

Rules:

- **Every row is its own probe.** A mapping row claims `native()` and the other
  side return deep-equal results; a `gap` row claims they differ or that
  `native()` throws, because the package does something Node does not. Unmapped
  members get no row: no claim, no probe.
- **When Node is the better side, the row `improves`, not `gap`.** An `improves`
  row makes the same claim as a gap (they differ, or `native()` throws), but the
  difference favours Node: AsyncLocalStorage keeps the context across `await`,
  where continuation-local-storage loses it. Use it only when no correct caller
  relies on the package's behaviour; when in doubt, it is a gap. A row has `gap`
  or `improves`, never both (`catalog:check` refuses both).
- **Key a row by the member it is about.** `'<member>'` for the member, and
  `'<member>: <case>'` for one case of it (`'cloneDeep: class instance'`,
  `'hex: background'`). Inventory counts a member as mapped only through a
  mapping row, and hands the judge every gap proven for it, so a member that
  maps except in some cases gets a mapping row plus a gap row per case. A
  default export called directly (`dayjs()`, `new Graphemer()`) is the member
  `default`.
- **A side that is expected to throw returns its outcome.** A thrown error
  means `probe-error` (the probe proves nothing). When the throw is the point
  (clone-deep throws RangeError on a cycle, native keeps the cycle), wrap that
  side with `outcome(run, record)` from `catalog/support/outcome.mjs`: it
  returns `run()`'s value or `threw ${record(error)}` (sync and async alike;
  `record` picks the part of the error the row compares, `error.name` by
  default). `settled(run, record)` returns `['resolved', value]` /
  `['rejected', record(error)]` instead, and `failure(run, record, success)`
  keeps only how a call failed (the value is dropped, so rows that compare
  failures cannot differ on what succeeded). An assertion library's check goes
  through `verdict(assertion)` from `catalog/support/assertion.mjs`: `'pass'`,
  `'fail'` on an AssertionError, or `threw <name>`.
- **Normalise, then record the raw difference.** When both sides agree on
  behaviour but not on shape (a null-prototype object, escaped text, a Date vs a
  Temporal.PlainDate), compare normalised values in the mapping row and record
  the raw difference as its own gap row.
- **A package named like a Node built-in** (`buffer`, `string_decoder`,
  `punycode`, `events`, `util`) is keyed by a file of the package
  (`string_decoder@1.3.0/lib/string_decoder.js`): its bare name resolves to the
  built-in, which would compare Node with itself. probe.mjs refuses such a key.
- **Subpaths:** a key can name one (`dequal@2.0.3/lite`, `es-toolkit@1.53.1/compat`);
  `package(module)` then gets that subpath's export. Every subpath of one
  version installs once.
- **Running the package in a child:** `package(module, { url })` also gets the
  URL the package was loaded from; a probe that spawns `process.execPath`
  imports the package there by that URL.
- **A member that needs another export:** `package(module, { load })` imports
  any other export of an installed package
  (`await load('@noble/hashes/sha2.js')` for the `sha256` that
  `@noble/hashes/hmac.js` takes).
- **Cite a current API.** An entry's `apis` never name something the surface
  marks deprecated or legacy (stability 0 or 3): cite what Node recommends
  instead (util.inherits → `js:syntax:class-extends`). `catalog:check` refuses
  it.
- **A `commands` row is about a program, not a module.** It makes the claims of a
  `replaces` row, but probe.mjs never imports the package (dotenv-cli has a bin
  and no main): `package({ bin })` starts the file itself, with `run` or `output`
  from `catalog/support/child.mjs`. `bin()` is the path of the row's own program,
  `bin('<program>')` of another one in the package's `bin`.
- **A `spellings` row compares `native()` with `old()`.** Equal says the old
  spelling is noise; `improves` says Node refuses or deprecates it. The key need
  not be in the surface: Node removed some of them. A key may carry a value:
  `--unhandled-rejections=throw` is that flag with the value `throw`, not with
  `strict`.
- **A `spellings` row says what to write `now`:** the current spelling
  (`'--test-isolation'`), a short instruction
  (`'"type": "module" in package.json'`), or `null` when the old spelling is
  deleted with nothing in its place. Each row of one spelling says the same.
- **A spelling has one home.** It lives in the entry of its current flag when
  that flag has an entry, else in `old-start-flags`. An old call in the code that
  a start loads (`module.register()` in a preload file) is an idiom, not a
  spelling: the start does not show it. `catalog:check` refuses a row with no
  `now` and a spelling in two entries.
- **A `features` row claims that `on()` and `off()` differ,** and its `effect`
  says what the feature changes. It has no `gap` and no `improves`: nothing in
  userland does what it does. The key names a `cli:` id of the surface
  (`--permission` for `cli:--permission`); `catalog:check` refuses any other.
- **`flags` and `env`** are what the native side needs to run (a CLI flag, or an
  environment variable such as `NODE_DEBUG`). Add them only when a probe fails
  without them.
- **Probe the package's current version**, and only one version of a package in
  the whole catalog (probe.mjs refuses two). Check `catalog/` for a pin before
  choosing one.
- **Build rows in code** when a family maps the same way (every chalk colour).
- **Shared probe code** lives in `catalog/support/` and is imported by entries
  (`import { inScratch } from './support/scratch.mjs'`); it is never an entry.
  A probe that needs files runs inside `inScratch(files, run)`; one that needs a
  target runs in `served(server, call)`, or in `refused(call)` when the target
  refuses the connection. Add a helper there only once three entries need the
  same code.
- **`await using` in a probe:** write `return await …`. A bare `return promise`
  disposes the resource before the promise settles.
- **Idioms and seeds:** write `idiom()` the way real code is written (rename a
  native import that clashes, rather than writing `globalThis.setTimeout`). Its
  `seed` matches the spellings people use (a named import and a namespace,
  any parameter names), matches `idiom()`'s own text, and does not match
  `native()`: `catalog:check` checks both. Keep it to the idiom's distinctive
  shape; before committing, run inventory.mjs on two or three real repos and
  open a few hits. Hundreds of hits, or hits that are not the idiom, mean the
  seed is too broad.
- **Lint rows** pin the ESLint version `@zukhruf/eslint` resolves (10.16.0 on
  2026-12-28; read it from `~/Desktop/experiments/zukhruf`) and a plugin version
  that runs on it. The probe proves the pair works.
- **A lint row about another file than JavaScript** names the `file` its `code`
  is linted as (`package.json`) and the `parser` of that file
  (`<package>@<version>`, installed with the row; take the version
  `@zukhruf/eslint` resolves). Without a parser, `code` that is not JavaScript is
  a `probe-error` that says so. `export` names the plugin when it is not the
  default export of its module (`manifest` of `@zukhruf/eslint/nx`); a config in
  `catalog/support/lint-configs.mjs` takes the same field. `catalog:check`
  refuses a `file` or an `export` that is empty and a `parser` with no version.
- **A lint row says one thing about its rule:** `on` (the config that turns the
  rule on), `failed` (why the rule failed on real code), `off` (why the rule is
  off, though it did not fail) or `unmeasured` (why nothing judges it). Take it
  from ADR 0008 of `@zukhruf/eslint` and from `modern-node/plugin.ts`, not from
  memory. `catalog:check` refuses a row with none, a row with two, and two rows
  that say different things about one rule. The probe reports `config-mismatch`
  when the published configs in `catalog/support/lint-configs.mjs` disagree with
  the row. To move to a new `@zukhruf/eslint`, change the version there and in
  the rows that name it as their plugin. An optional `note` holds a limit of the
  rule.
- **A lint row names what its `code` is:** `idiom` (an idiom of the entry),
  `dependency` (a package the entry replaces, or names under `commands`) or `api` (a deprecated or legacy
  API, as the surface names it). The row is about that one thing. Two rules for
  one idiom are two rows. rules.mjs reads this to say which findings of a run
  have a rule. `catalog:check` refuses a row with none, a row with two, and a
  name that the entry or the surface does not have.
- An entry claims at least one row in `replaces`, `idioms`, `commands`,
  `spellings` or `features`.

### 4. Prove

```
node scripts/dist/probe.mjs
npx nx run node-native-skill:test
```

Every probe row must report `holds`:

- `gap-closed`: the native API caught up; turn the gap into a mapping.
- `improvement-lost`: Node no longer does better, or the package caught up;
  read both sides again, then make the row a mapping or a gap.
- `broken`: fix the mapping, or make it a gap whose probe shows the difference.
- `no-effect`: the feature no longer changes anything; read it again, then delete
  the row or correct its probe.
- `probe-error`: the probe itself is wrong; fix it.

`npx nx run node-native-skill:catalog:check` checks every entry against the snapshot.

### 5. Hand over

Show Ezz the `git diff` of `surface.json` and `catalog/`, with the probe and test
results. Commit only when Ezz says go.
