import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';
import { preCommit } from '@zukhruf/git-hooks/testing';

import { PortableSkills } from './portable-skills.ts';

async function write(root: string, files: Record<string, string>) {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
}

function git(root: string, ...args: string[]) {
  execFileSync('git', args, { cwd: root, stdio: 'ignore' });
}

/** A repo whose first commit holds a clean portable skill and a local-only one. */
async function repoWithSkills(root: string) {
  git(root, 'init', '--quiet');
  git(root, 'config', 'user.email', 'test@example.com');
  git(root, 'config', 'user.name', 'test');
  await write(root, {
    'coding/skills/house-rules/SKILL.md':
      '# House rules\n\nA rule kept in a README or CLAUDE.md is not a check.\n',
    'coding/skills/automations/SKILL.md':
      '# Automations\n\nPlists live in ~/Library/LaunchAgents and logs in ~/.claude/automations.\n',
  });
  git(root, 'add', '--all');
  git(root, 'commit', '--quiet', '--no-verify', '--message', 'init');
}

test('a portable skill file that names a local path fails and names the file and line', async (t) => {
  for (const [name, line] of [
    ['a ~/.claude path', 'Read ~/.claude/CLAUDE.md for the full rule.'],
    ['a home folder', 'Examples live in /Users/ezzabuzaid/Desktop/examples.'],
    ['a $HOME path', 'Copy it from $HOME/.config/rules.'],
    ['the agent-backlog command', 'File it with agent-backlog add.'],
  ] as const) {
    await t.test(name, async () => {
      // Arrange
      await using repo = await new TemporaryFiles().directory('portable-');
      await repoWithSkills(repo.path);
      await write(repo.path, {
        'coding/skills/house-rules/rules/eafp.md': `# EAFP\n\n${line}\n`,
      });
      git(repo.path, 'add', 'coding/skills/house-rules/rules/eafp.md');

      // Act
      const [outcome] = await preCommit(
        { root: repo.path, environment: process.env },
        [new PortableSkills()],
      );

      // Assert
      assert.equal(outcome?.kind, 'fail');
      assert.match(
        outcome?.message ?? '',
        /coding\/skills\/house-rules\/rules\/eafp\.md:3/,
      );
    });
  }
});

test('a portable skill that names CLAUDE.md as a concept, and a local skill with local paths, pass', async () => {
  // Arrange
  await using repo = await new TemporaryFiles().directory('portable-');
  await repoWithSkills(repo.path);
  await write(repo.path, {
    'coding/skills/house-rules/SKILL.md':
      '# House rules\n\nA rule kept only in AGENTS.md or CLAUDE.md is not a check.\n',
    'coding/skills/automations/SKILL.md':
      '# Automations\n\nRun `agent-backlog list`; logs are in ~/.claude/automations.\n',
  });
  git(
    repo.path,
    'add',
    'coding/skills/house-rules/SKILL.md',
    'coding/skills/automations/SKILL.md',
  );

  // Act
  const [outcome] = await preCommit(
    { root: repo.path, environment: process.env },
    [new PortableSkills()],
  );

  // Assert
  assert.equal(outcome?.kind, 'pass');
});
