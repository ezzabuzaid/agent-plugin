import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

const run = promisify(execFile);
const script = join(import.meta.dirname, 'check-skill.ts');

/** Runs the check in `<temp>/<folder>`, a git repo that holds `files`. */
async function check(
  folder: string,
  files: Record<string, string>,
  ...args: string[]
) {
  await using directory = await new TemporaryFiles().directory('skill-', {
    files: Object.fromEntries(
      Object.entries(files).map(([path, text]) => [`${folder}/${path}`, text]),
    ),
  });
  const cwd = join(directory.path, folder);
  execFileSync('git', ['init', '--quiet'], { cwd: directory.path });
  try {
    await run('node', [script, ...args], { cwd });
    return { code: 0, stderr: '' };
  } catch (error) {
    if (Error.isError(error) && 'code' in error && 'stderr' in error) {
      return { code: error.code, stderr: String(error.stderr) };
    }
    throw error;
  }
}

const skill = (name: string, description = `Does ${name}.`) =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`;

test('a skill whose frontmatter names its folder and describes it passes', async () => {
  // Act
  const result = await check('kickoff', { 'SKILL.md': skill('kickoff') });

  // Assert
  assert.deepEqual(result, { code: 0, stderr: '' });
});

test('a skill frontmatter that breaks the spec fails and says why', async (t) => {
  for (const [title, text, message] of [
    ['no frontmatter', '# Kickoff\n', /no frontmatter/],
    ['invalid YAML', '---\nname: [kickoff\n---\n', /not valid YAML/],
    ['no name', '---\ndescription: Does it.\n---\n', /has no name/],
    ['no description', '---\nname: kickoff\n---\n', /has no description/],
    [
      'a name that is not the folder name',
      skill('kick-off'),
      /name "kick-off" differs from the folder name "kickoff"/,
    ],
  ] as const) {
    await t.test(title, async () => {
      // Act
      const result = await check('kickoff', { 'SKILL.md': text });

      // Assert
      assert.equal(result.code, 1);
      assert.match(result.stderr, message);
    });
  }
});

test('a portable skill file that names a local path fails and names the file and line', async (t) => {
  for (const [what, line] of [
    ['a ~/.claude path', 'Read ~/.claude/CLAUDE.md for the full rule.'],
    ['a home folder', 'Examples live in /Users/someone/Desktop/examples.'],
    ['a $HOME path', 'Copy it from $HOME/.config/rules.'],
    ['the agent-backlog command', 'File it with agent-backlog add.'],
  ] as const) {
    await t.test(what, async () => {
      // Act
      const result = await check(
        'house-rules',
        {
          'SKILL.md': skill('house-rules'),
          'rules/eafp.md': `# EAFP\n\n${line}\n`,
        },
        '--portable',
      );

      // Assert
      assert.equal(result.code, 1);
      assert.match(
        result.stderr,
        new RegExp(`rules/eafp\\.md:3: ${what.replace('$', '\\$')}`),
      );
    });
  }
});

test('a local path passes in a skill that is not portable, and CLAUDE.md as a concept passes in one that is', async () => {
  // Act
  const local = await check('automations', {
    'SKILL.md': skill('automations'),
    'notes.md': 'Logs live in ~/.claude/automations.\n',
  });
  const portable = await check(
    'house-rules',
    {
      'SKILL.md': skill('house-rules'),
      'rules/checks.md':
        'A rule kept in a README or CLAUDE.md is not a check.\n',
    },
    '--portable',
  );

  // Assert
  assert.deepEqual([local.code, portable.code], [0, 0]);
});

test('a portable scan skips each --nested project folder and still reads the skill', async () => {
  // Act
  const nested = await check(
    'kit',
    {
      'SKILL.md': skill('kit'),
      'scripts/project.json': '{"name":"scripts"}\n',
      'scripts/a.md': 'see ~/.claude/x\n',
    },
    '--portable',
    '--nested',
    'scripts',
  );
  const own = await check(
    'kit',
    {
      'SKILL.md': skill('kit'),
      'scripts/project.json': '{"name":"scripts"}\n',
      'scripts-notes.md': 'see ~/.claude/x\n',
    },
    '--portable',
    '--nested',
    'scripts',
  );

  // Assert
  assert.equal(nested.code, 0);
  assert.equal(own.code, 1);
  assert.match(own.stderr, /scripts-notes\.md:1: a ~\/\.claude path/);
});
