# A local Nx plugin makes each skill folder a project

Until 2026-12-16 `.nxignore` hid `coding/*`, `hooks/*` and `skills/*` from Nx, and 18 allow-lines let the folders with a `package.json` or a `project.json` back in (#6873). A pre-commit step, `NxSeesEachProject`, refused a project file that a line hid (#7247). Of the 23 folders with a `SKILL.md`, 19 were no project: Nx ran nothing for them, and code with tests in them, such as `coding/skills/node-native/scripts` and `skills/harness-experiment-builder/scripts`, ran in no gate. A second pre-commit step, `PortableSkills`, checked that `coding/skills/house-rules` names no local path; it was the only check of a skill's files (#8744).

Nx 24.1.1 (the installed source, paths under `node_modules/nx/dist/src/`) gives these facts:

- A root that a `createNodes` plugin returns becomes a project, and a returned `name` names it (`project-graph/plugins/public-api.d.ts`). `createNodesV2` is deprecated in 24.1.1; `createNodes` with `createNodesFromFiles` is the current form.
- A plugin entry in `nx.json` takes an `exclude` list of globs; Nx drops the matched files before it calls the plugin.
- A plugin in the workspace loads by its package name: Nx resolves the package through the npm workspace link and runs its `.ts` entry with Node's type stripping (`project-graph/plugins/resolve-plugin.js`, `transpiler.js`).
- No plugin receives the projects that other plugins found. A plugin that names a project must read the project files itself.

## Decision

The workspace package `tools/nx-plugin` (`@agent-plugin/nx-plugin`) exports `createNodes`. It reads each `SKILL.md`, `package.json` and `project.json`:

- Each folder with a `SKILL.md` is a project root.
- A folder that already is a project (a `project.json`, or a `package.json` that the workspace globs match, by Nx's own matcher as `@zukhruf/nx` selects roots) gets the targets only, and keeps its name.
- Any other skill is named `<name>-skill`, from the `name` of its frontmatter: `apps/coding/skills/house-rules` is `house-rules-skill`, and `apps/personal/skills/automations` is `automations-skill` beside its `scripts/` package `automations`. The suffix keeps a skill apart from every project Nx names, however Nx names it (a written name, a folder name, a path the plugin's `exclude` drops), so the plugin reads no other project's name. Two skills with one `name` stop the graph with Nx's error, which names both folders.
- Each skill gets `skill:check`, cached on the skill folder's files, the check's own source and `yaml`. It checks that the frontmatter is valid YAML with a `name` and a `description`, and that `name` equals the folder name, as the Agent Skills spec requires. For a skill inside a folder of the plugin option `portable`, it also refuses a file that names a local path (`~/.claude`, `/Users/<name>`, `$HOME`, `agent-backlog`): the rule `PortableSkills` held. The scan reads the files Nx gives the skill, the same files the cache hashes: it skips each folder below the skill that is a project of its own (a `project.json`, a workspace `package.json` or another `SKILL.md`).
- A skill with code is a workspace package: a `package.json` that the root `workspaces` list names, as `apps/coding/skills/write-test` is (`apps/personal/skills/housekeeping`, `apps/personal/skills/memory-curator` and `apps/coding/skills/optimize` are packages too, but each with a `project.json` and its own lockfile, outside the root `workspaces`). Nx's own rule makes its folder a root, so `@zukhruf/nx` gives it `test`, `lint` and `format`, and `@nx/js/typescript` gives it `typecheck` from its `tsconfig.json`, with no target written by hand (their roots follow Nx's rule, zukhruf nx ADR 0003). This plugin gives it `skill:check` only. `skills/harness-experiment-builder` (`harness-experiment-builder-skill`) became one with this decision. `coding/skills/node-native` (`node-native-skill`) became one with the bundling step of #8744: its probe runs from the plugin cache, where no `node_modules` holds the `@zukhruf/fs` that the repo's lint asks for, so `build.ts` bundles `scripts/src/probe.mjs` into the committed `scripts/dist/probe.mjs`. A content-only skill is a project only through this plugin and gets `skill:check`.
- Fixtures are left out by the entry's `exclude` (`evals/**`, `**/fixtures/**`, `**/__fixtures__/**`), not by an option of the plugin, as zukhruf nx ADR 0003 decided for its own plugins.
- The project of a folder with a `.claude-plugin/marketplace.json` (the root here) gets `marketplace:check` (2026-12-16, #8744 step 3). For each plugin the marketplace lists with a folder `source`, it fails on a `${CLAUDE_PLUGIN_ROOT}/…` path in `hooks/hooks.json` or `agents/*.md`, or a `${CLAUDE_SKILL_DIR}/…` path in a `SKILL.md`, that names no file the plugin ships from git (tracked, or untracked and not ignored). It is cached on the manifest, each plugin folder and the check's source. A plugin folder is no project of its own: a session that loads a plugin from its folder writes a gitignored `tsconfig.json` there, and `@nx/js/typescript` would then make the folder a TypeScript project that `nx sync` references from the root `tsconfig.json`.
- A project whose build file (`build.ts` or `build.mjs`, which the plugin also reads) calls `bundleCommand(` of `tools/coding-bundle` gets `bundle:check` (2026-12-24, #10007, 8a3334f). It runs the build file with `--check`, which writes nothing and fails with the list of stale files when a committed bundle differs from a build of its source. It is cached on the project's files and those of the workspace packages it depends on. The check left the test files because the lint rule `tests/no-app-code-import` forbids a test under `apps/` to import the project's own build file. The pre-push runs it as a step of its own before the build, because a build writes the bundle and a later check would find a stale one fresh.

`.nxignore` is deleted with its allow-lines, and so are `NxSeesEachProject` and `PortableSkills`. `.gitignore` already keeps `out-tsc/` out of Nx's file map: a probe of Nx's file data on 2026-12-16 counted 0 `out-tsc` files with and without the `**/out-tsc/` line.

### A deliberate difference from zukhruf nx ADR 0003

The plugins of `@zukhruf/nx` never create a root: they give targets to the roots that Nx's own rule finds, so a fixture's `package.json` never becomes a project. This plugin creates roots on purpose. A `SKILL.md` is the manifest of a skill as a `package.json` is the manifest of a package: Claude Code loads a skill from the folder that holds it. The fixture risk that ADR 0003 guards against is met by `exclude`.

## Considered Options

- **A `SKILL.md` folder is a project by a local plugin.** ACCEPTED.
- **A skill with code is a workspace package; a content-only skill gets `skill:check` from the plugin.** ACCEPTED (Ezz, 2026-12-16). A package's tests, lint and typecheck come from the plugins that already serve every other package, so no second way to test code exists.
- **This plugin also infers `test`, `lint` and `typecheck` for a skill with code.** REJECTED. It would copy what `@zukhruf/nx` and `@nx/js` already do for a package, and drift from them.
- **A `project.json` in each skill with code.** REJECTED. A `project.json` cannot declare the dependencies that code needs, which npm installs for a workspace package, and the repo's skills with code are packages already (`write-test` a workspace package; `housekeeping`, `memory-curator` and `optimize` packages with their own lockfile).
- **A `package.json` in each skill.** REJECTED. 19 copies of a manifest that declares no dependency, only to make Nx see a folder, and each one an npm workspace that the lockfile records.
- **A `project.json` in each skill.** REJECTED. 19 copies of the same defaults, which zukhruf nx ADR 0001 rejects for targets: a forgotten copy silently drops the check.
- **Keep `.nxignore` and its allow-lines.** REJECTED. It hides code with tests, and each new project folder needs a hand-written line.

## Consequences

- `nx show projects` lists every skill; `nx run-many -t skill:check` checks them all.
- The targets of `@zukhruf/nx` (`test`, `format`, `lint`) and of `@nx/js/typescript` do not reach a skill whose only manifest is `SKILL.md`: they select roots by `package.json` and `project.json` (zukhruf nx ADR 0003). A skill that gains code with tests gets a `package.json`, an entry in the root `workspaces`, and the `tsconfig` and `eslint.config.mjs` shape of `apps/coding/skills/write-test`; until then its tests run in no gate.
- `apps/personal/skills/housekeeping`, `apps/personal/skills/memory-curator` and `apps/coding/skills/optimize` stay out of the root `workspaces`, as before.
- The pre-push `Build` runs `skill:check` and `catalog:check` beside `build`, `test` and `api-report`, so a push checks every skill.
- A skill's folder name is its frontmatter `name`: `skills/SOCRATIC` became `skills/socratic`.
- A new skill folder becomes a project with no other file.
