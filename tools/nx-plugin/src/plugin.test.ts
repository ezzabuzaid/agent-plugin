import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { symlink } from 'node:fs/promises';
import { findPackageJSON } from 'node:module';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

const run = promisify(execFile);
const plugin = fileURLToPath(import.meta.resolve('./plugin.ts'));
// The node_modules that holds the nx of this repo, which each workspace links.
const nxPackage = findPackageJSON('nx', import.meta.url);
if (nxPackage === undefined) throw new Error('nx does not resolve here');
const repoModules = dirname(dirname(nxPackage));
const nx = join(dirname(nxPackage), 'dist', 'bin', 'nx.js');

const skill = (name: string) =>
  `---\nname: ${name}\ndescription: Does ${name}.\n---\n\n# ${name}\n`;

interface Project {
  name: string;
  root: string;
  targets: Record<string, { options: { command: string; cwd: string } }>;
}

/** A workspace whose nx.json loads the plugin, with the repo's node_modules. */
async function workspace(
  files: Record<string, string>,
  entry: Record<string, unknown> = {},
) {
  const directory = await new TemporaryFiles().directory('nx-plugin-', {
    files: {
      'package.json': JSON.stringify({
        name: 'probe',
        private: true,
        workspaces: ['packages/*'],
      }),
      'nx.json': JSON.stringify({ plugins: [{ plugin, ...entry }] }),
      ...files,
    },
  });
  await symlink(repoModules, join(directory.path, 'node_modules'));
  await run('git', ['init', '--quiet'], { cwd: directory.path });
  // The probe workspace gets Nx folders of its own: an NX_* variable of the run around the
  // test (the pre-push snapshot sets NX_WORKSPACE_DATA_DIRECTORY and NX_CACHE_DIRECTORY)
  // would make its Nx write the probe's project graph over that run's graph.
  const env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(([name]) => !name.startsWith('NX_')),
    ),
    NX_DAEMON: 'false',
    NX_NO_CLOUD: 'true',
    NX_WORKSPACE_DATA_DIRECTORY: join(directory.path, '.nx', 'workspace-data'),
    NX_CACHE_DIRECTORY: join(directory.path, '.nx', 'cache'),
  };
  const show = async (...args: string[]) =>
    (
      await run('node', [nx, 'show', ...args, '--json'], {
        cwd: directory.path,
        env,
      })
    ).stdout;
  const project = async (name: string): Promise<Project> =>
    JSON.parse(await show('project', name));
  return {
    [Symbol.asyncDispose]: () => directory[Symbol.asyncDispose](),
    projects: async (): Promise<string[]> => JSON.parse(await show('projects')),
    project,
    /**
     * Runs the `skill:check` command of `name` in its root, as Nx would; the
     * probe has no lockfile, so Nx cannot hash the task's `yaml` input.
     */
    check: async (name: string) => {
      const { root, targets } = await project(name);
      const command = targets['skill:check']?.options.command ?? '';
      try {
        await run('sh', ['-c', command], { cwd: join(directory.path, root) });
        return { code: 0, stderr: '' };
      } catch (error) {
        if (Error.isError(error) && 'code' in error && 'stderr' in error) {
          return { code: error.code, stderr: String(error.stderr) };
        }
        throw error;
      }
    },
  };
}

test('each SKILL.md folder becomes a project named <frontmatter name>-skill', async () => {
  // Arrange
  await using probe = await workspace({
    'skills/kickoff/SKILL.md': skill('kickoff'),
  });

  // Act
  const project = await probe.project('kickoff-skill');

  // Assert
  assert.equal(project.root, 'skills/kickoff');
  assert.partialDeepStrictEqual(project.targets['skill:check'], {
    options: { cwd: 'skills/kickoff' },
  });
});

test('a skill beside a project of its name is named <name>-skill, however Nx names that project', async (t) => {
  for (const [title, files, entry] of [
    [
      'a package.json name',
      { 'packages/kickoff/package.json': JSON.stringify({ name: 'kickoff' }) },
      {},
    ],
    [
      'a project.json with no name, named by its folder',
      { 'packages/kickoff/project.json': '{}' },
      {},
    ],
    [
      'a workspace package.json with no name, named by its folder',
      { 'packages/kickoff/package.json': '{}' },
      {},
    ],
    [
      'a project under a path the plugin entry excludes',
      { 'evals/x/project.json': JSON.stringify({ name: 'kickoff' }) },
      { exclude: ['evals/**'] },
    ],
  ] as const) {
    await t.test(title, async () => {
      // Arrange
      await using probe = await workspace(
        { ...files, 'skills/kickoff/SKILL.md': skill('kickoff') },
        entry,
      );

      // Act
      const projects = await probe.projects();
      const project = await probe.project('kickoff-skill');

      // Assert
      assert.deepEqual(projects.toSorted(), ['kickoff', 'kickoff-skill']);
      assert.equal(project.root, 'skills/kickoff');
    });
  }
});

test('a SKILL.md folder that already is a project keeps its name and gets skill:check', async () => {
  // Arrange
  await using probe = await workspace({
    'packages/write-test/package.json': JSON.stringify({
      name: 'write-test-tool',
    }),
    'packages/write-test/SKILL.md': skill('write-test'),
  });

  // Act
  const projects = await probe.projects();
  const project = await probe.project('write-test-tool');

  // Assert
  assert.deepEqual(projects, ['write-test-tool']);
  assert.ok(project.targets['skill:check']);
});

test('a SKILL.md under an excluded fixture folder is no project', async () => {
  // Arrange
  await using probe = await workspace(
    {
      'skills/kickoff/SKILL.md': skill('kickoff'),
      'evals/case/fixtures/kickoff/SKILL.md': skill('kickoff'),
    },
    { exclude: ['**/fixtures/**'] },
  );

  // Act
  const projects = await probe.projects();

  // Assert
  assert.deepEqual(projects, ['kickoff-skill']);
});

test('only a skill inside a portable folder checks for local paths', async () => {
  // Arrange
  await using probe = await workspace(
    {
      'coding/skills/house-rules/SKILL.md': skill('house-rules'),
      'skills/kickoff/SKILL.md': skill('kickoff'),
    },
    { options: { portable: ['coding/skills'] } },
  );

  // Act
  const [portable, local] = [
    await probe.project('house-rules-skill'),
    await probe.project('kickoff-skill'),
  ];

  // Assert
  assert.match(
    portable.targets['skill:check']?.options.command ?? '',
    / --portable$/,
  );
  assert.doesNotMatch(
    local.targets['skill:check']?.options.command ?? '',
    /--portable/,
  );
});

test('the portable scan of a skill reads its own files, not those of a project nested in it', async (t) => {
  for (const [title, file, expected] of [
    [
      'a local path in the nested project passes',
      'kit/s/scripts/a.md',
      { code: 0, stderr: /^$/ },
    ],
    [
      'a local path in the skill fails',
      'kit/s/a.md',
      { code: 1, stderr: /a\.md:1: a ~\/\.claude path/ },
    ],
  ] as const) {
    await t.test(title, async () => {
      // Arrange
      await using probe = await workspace(
        {
          'kit/s/SKILL.md': skill('s'),
          'kit/s/scripts/project.json': JSON.stringify({ name: 'scripts' }),
          [file]: 'see ~/.claude/x\n',
        },
        { options: { portable: ['kit'] } },
      );

      // Act
      const result = await probe.check('s-skill');

      // Assert
      assert.equal(result.code, expected.code, result.stderr);
      assert.match(result.stderr, expected.stderr);
    });
  }
});

test('the project of a marketplace folder gets marketplace:check, its inputs each local plugin folder', async () => {
  // Arrange
  await using probe = await workspace({
    'packages/market/package.json': JSON.stringify({ name: 'market' }),
    'packages/market/.claude-plugin/marketplace.json': JSON.stringify({
      plugins: [
        { name: 'p', source: './plugins/p' },
        { name: 'r', source: { source: 'github', repo: 'o/r' } },
      ],
    }),
  });

  // Act
  const project = await probe.project('market');

  // Assert
  assert.partialDeepStrictEqual(project.targets['marketplace:check'], {
    options: { cwd: 'packages/market' },
    inputs: [
      '{workspaceRoot}/packages/market/.claude-plugin/marketplace.json',
      '{workspaceRoot}/packages/market/plugins/p/**/*',
    ],
  });
});
