import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';
import { preCommit } from '@zukhruf/git-hooks/testing';

import { NxSeesEachProject } from './nx-sees-each-project.ts';

const nxignore = [
  'hooks/*',
  '!hooks/kept/',
  'coding/skills/*',
  '!coding/skills/kept/',
  '',
].join('\n');

async function write(root: string, files: Record<string, string>) {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
}

function git(root: string, ...args: string[]) {
  execFileSync('git', args, { cwd: root, stdio: 'ignore' });
}

/** A repo whose first commit holds `.nxignore` and the kept projects. */
async function repoWithNxignore(root: string) {
  git(root, 'init', '--quiet');
  git(root, 'config', 'user.email', 'test@example.com');
  git(root, 'config', 'user.name', 'test');
  await write(root, {
    '.nxignore': nxignore,
    'hooks/kept/project.json': '{}\n',
    'coding/skills/kept/project.json': '{}\n',
  });
  git(root, 'add', '--all');
  git(root, 'commit', '--quiet', '--no-verify', '--message', 'init');
}

test('a new project under a folder that .nxignore hides fails and names its allow-line', async () => {
  // Arrange
  await using repo = await new TemporaryFiles().directory('nx-sees-');
  await repoWithNxignore(repo.path);
  await write(repo.path, { 'hooks/fresh/project.json': '{}\n' });
  git(repo.path, 'add', 'hooks/fresh/project.json');

  // Act
  const [outcome] = await preCommit(
    { root: repo.path, environment: process.env },
    [new NxSeesEachProject()],
  );

  // Assert
  assert.equal(outcome?.kind, 'fail');
  assert.match(
    outcome?.message ?? '',
    /hooks\/fresh\/project\.json \(\.nxignore:1: hooks\/\*\)/,
  );
  assert.match(outcome?.message ?? '', /^ {2}!hooks\/fresh\/$/m);
});

test('a new package.json two levels under an allowed folder names the inner allow-line', async () => {
  // Arrange
  await using repo = await new TemporaryFiles().directory('nx-sees-');
  await repoWithNxignore(repo.path);
  await write(repo.path, { 'coding/skills/fresh/package.json': '{}\n' });
  git(repo.path, 'add', 'coding/skills/fresh/package.json');

  // Act
  const [outcome] = await preCommit(
    { root: repo.path, environment: process.env },
    [new NxSeesEachProject()],
  );

  // Assert
  assert.equal(outcome?.kind, 'fail');
  assert.match(outcome?.message ?? '', /^ {2}!coding\/skills\/fresh\/$/m);
});

test('a new project in a folder that .nxignore allows passes', async () => {
  // Arrange
  await using repo = await new TemporaryFiles().directory('nx-sees-');
  await repoWithNxignore(repo.path);
  await write(repo.path, {
    '.nxignore': `${nxignore}!hooks/fresh/\n`,
    'hooks/fresh/project.json': '{}\n',
  });
  git(repo.path, 'add', '.nxignore', 'hooks/fresh/project.json');

  // Act
  const [outcome] = await preCommit(
    { root: repo.path, environment: process.env },
    [new NxSeesEachProject()],
  );

  // Assert
  assert.equal(outcome?.kind, 'pass');
});

test('an .nxignore that drops the allow-line of a committed project fails', async () => {
  // Arrange
  await using repo = await new TemporaryFiles().directory('nx-sees-');
  await repoWithNxignore(repo.path);
  await write(repo.path, {
    '.nxignore': nxignore.replace('!hooks/kept/\n', ''),
  });
  git(repo.path, 'add', '.nxignore');

  // Act
  const [outcome] = await preCommit(
    { root: repo.path, environment: process.env },
    [new NxSeesEachProject()],
  );

  // Assert
  assert.equal(outcome?.kind, 'fail');
  assert.match(outcome?.message ?? '', /^ {2}!hooks\/kept\/$/m);
});
