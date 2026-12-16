import { readFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative } from 'node:path';

import {
  type CreateNodes,
  type TargetConfiguration,
  createNodesFromFiles,
} from '@nx/devkit';

import { frontmatter } from './frontmatter.ts';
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

/**
 * Makes each folder with a SKILL.md a project (ADR 0001) with a cached
 * `skill:check` target. A folder that already is a project gets the target
 * only. Any other skill is named `<name>-skill`, from the `name` of its
 * frontmatter (the folder name when it has none).
 */
export const createNodes: CreateNodes<SkillOptions> = [
  '{SKILL.md,**/SKILL.md,package.json,**/package.json,project.json,**/project.json}',
  (files, options, context) => {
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
    return createNodesFromFiles(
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
  },
];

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
