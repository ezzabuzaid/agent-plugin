import { readFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative } from 'node:path';

import {
  type CreateNodes,
  type TargetConfiguration,
  createNodesFromFiles,
} from '@nx/devkit';

import { frontmatter } from './frontmatter.ts';
import { localPlugins } from './marketplace.ts';
import { projectRootFiles } from './project-roots.ts';

export interface SkillOptions {
  /**
   * Skill folders, and folders of skills, that must work in a clean room: no
   * file in them names a local path (Ezz 2026-12-04, #7252).
   */
  portable?: string[];
}

const checkScript = join(
  import.meta.dirname,
  `check-skill${extname(import.meta.filename)}`,
);
const marketplaceScript = join(
  import.meta.dirname,
  `check-marketplace${extname(import.meta.filename)}`,
);

/**
 * Makes each folder with a SKILL.md a project (ADR 0001) with a cached
 * `skill:check` target. A folder that already is a project gets the target
 * only. Any other skill is named `<name>-skill`, from the `name` of its
 * frontmatter (the folder name when it has none). The project of a folder with
 * a `.claude-plugin/marketplace.json` gets a cached `marketplace:check`
 * target, which checks the paths that its local plugins fill in. A project
 * whose build file calls `bundleCommand` of @agent-plugin/coding-bundle gets a
 * cached `bundle:check` target.
 */
export const createNodes: CreateNodes<SkillOptions> = [
  '{SKILL.md,**/SKILL.md,package.json,**/package.json,project.json,**/project.json,.claude-plugin/marketplace.json,**/.claude-plugin/marketplace.json,build.ts,**/build.ts,build.mjs,**/build.mjs}',
  async (files, options, context) => {
    const roots = new Set(
      projectRootFiles(
        files.filter((file) =>
          ['package.json', 'project.json'].includes(basename(file)),
        ),
        context.workspaceRoot,
      ).map((file) => dirname(file)),
    );
    const skills = files.filter((file) => basename(file) === 'SKILL.md');
    const allRoots = [...roots, ...skills.map((file) => dirname(file))];
    const marketplaces = await createNodesFromFiles(
      (file) => {
        const root = dirname(dirname(file));
        return {
          projects: {
            [root]: {
              targets: marketplaceTargets(context.workspaceRoot, root),
            },
          },
        };
      },
      files.filter((file) => basename(file) === 'marketplace.json'),
      options,
      context,
    );
    const skillNodes = await createNodesFromFiles(
      (file, pluginOptions) => {
        const root = dirname(file);
        return {
          projects: {
            [root]: {
              ...(roots.has(root)
                ? {}
                : {
                    name: `${declaredName(context.workspaceRoot, root)}-skill`,
                  }),
              targets: targets(
                context.workspaceRoot,
                root,
                isPortable(root, pluginOptions?.portable ?? []),
                nestedRoots(root, allRoots),
              ),
            },
          },
        };
      },
      skills,
      options,
      context,
    );
    const bundles = await createNodesFromFiles(
      (file) => ({
        projects: {
          [dirname(file)]: { targets: bundleTargets(basename(file)) },
        },
      }),
      files.filter(
        (file) =>
          ['build.ts', 'build.mjs'].includes(basename(file)) &&
          roots.has(dirname(file)) &&
          hasCheckMode(join(context.workspaceRoot, file)),
      ),
      options,
      context,
    );
    return [...marketplaces, ...skillNodes, ...bundles];
  },
];

/**
 * The plugin folders are not projects (Claude Code writes a tsconfig.json in a
 * plugin it loads from its folder, which would make one a TypeScript project),
 * and Nx gives their hooks and skills to the projects nested in them, so the
 * cache inputs name each local plugin folder from the workspace root.
 */
function marketplaceTargets(
  workspaceRoot: string,
  root: string,
): Record<string, TargetConfiguration> {
  const script = relative(join(workspaceRoot, root), marketplaceScript);
  const source = relative(workspaceRoot, dirname(marketplaceScript));
  const manifest = join(root, '.claude-plugin', 'marketplace.json');
  return {
    'marketplace:check': {
      executor: 'nx:run-commands',
      options: { command: `node "${script}"`, cwd: '{projectRoot}' },
      cache: true,
      inputs: [
        `{workspaceRoot}/${manifest}`,
        ...localPlugins(
          readFileSync(join(workspaceRoot, manifest), 'utf8'),
        ).map((folder) => `{workspaceRoot}/${join(root, folder)}/**/*`),
        ...(source.startsWith('..') ? [] : [`{workspaceRoot}/${source}/*.ts`]),
      ],
    },
  };
}

/**
 * Only `bundleCommand` reads `--check`. Any other build file ignores the flag
 * and writes its bundle, so a check of it would pass and change files.
 */
function hasCheckMode(buildFile: string): boolean {
  return /\bbundleCommand\(/.test(readFileSync(buildFile, 'utf8'));
}

/**
 * The inputs are the project, the workspace packages it bundles and, as none
 * names an external dependency, every installed package. A bundle outside the
 * project root is an input that the project's own project.json adds. No
 * `^build`: a bundle is made of the source of the packages, and a build would
 * write a dependency's bundle before its own check reads it.
 */
function bundleTargets(buildFile: string): Record<string, TargetConfiguration> {
  return {
    'bundle:check': {
      executor: 'nx:run-commands',
      options: { command: `node ${buildFile} --check`, cwd: '{projectRoot}' },
      cache: true,
      inputs: ['default', '^default'],
      outputs: [],
      dependsOn: ['generate', '^sdk'],
    },
  };
}

function declaredName(workspaceRoot: string, root: string) {
  const read = frontmatter(
    readFileSync(join(workspaceRoot, root, 'SKILL.md'), 'utf8'),
  );
  const name = read.kind === 'parsed' ? read.fields['name'] : undefined;
  return typeof name === 'string' && name.length > 0 ? name : basename(root);
}

/**
 * The project roots below `root`, relative to it: Nx gives their files to
 * them, not to the skill, so the portable scan skips them as the cache inputs
 * do.
 */
function nestedRoots(root: string, allRoots: readonly string[]) {
  const prefix = root === '.' ? '' : `${root}/`;
  return [
    ...new Set(
      allRoots
        .filter((other) => other !== root && other.startsWith(prefix))
        .map((other) => other.slice(prefix.length)),
    ),
  ].toSorted();
}

function isPortable(root: string, portable: readonly string[]) {
  return portable.some(
    (folder) => root === folder || root.startsWith(`${folder}/`),
  );
}

function targets(
  workspaceRoot: string,
  root: string,
  portable: boolean,
  nested: readonly string[],
): Record<string, TargetConfiguration> {
  const script = relative(join(workspaceRoot, root), checkScript);
  const source = relative(workspaceRoot, dirname(checkScript));
  return {
    'skill:check': {
      executor: 'nx:run-commands',
      options: {
        command: [
          `node "${script}"`,
          ...(portable
            ? ['--portable', ...nested.map((path) => `--nested "${path}"`)]
            : []),
        ].join(' '),
        cwd: '{projectRoot}',
      },
      cache: true,
      inputs: [
        '{projectRoot}/**/*',
        ...(source.startsWith('..') ? [] : [`{workspaceRoot}/${source}/*.ts`]),
        { externalDependencies: ['yaml'] },
      ],
    },
  };
}
