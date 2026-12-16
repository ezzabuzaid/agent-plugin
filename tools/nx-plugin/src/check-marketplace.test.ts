import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

const run = promisify(execFile);
const script = join(import.meta.dirname, 'check-marketplace.ts');

const marketplace = (...plugins: unknown[]) =>
  JSON.stringify({ name: 'm', owner: { name: 'o' }, plugins });

/** Runs the check in a git repo that holds `files`. */
async function check(files: Record<string, string>) {
  await using directory = await new TemporaryFiles().directory('marketplace-', {
    files,
  });
  execFileSync('git', ['init', '--quiet'], { cwd: directory.path });
  try {
    await run('node', [script], { cwd: directory.path });
    return { code: 0, stderr: '' };
  } catch (error) {
    if (Error.isError(error) && 'code' in error && 'stderr' in error) {
      return { code: error.code, stderr: String(error.stderr) };
    }
    throw error;
  }
}

const hooks = (command: string) =>
  JSON.stringify({
    hooks: { Stop: [{ hooks: [{ type: 'command', command }] }] },
  });

test('paths that a local plugin ships pass', async () => {
  // Act
  const result = await check({
    '.claude-plugin/marketplace.json': marketplace({
      name: 'p',
      source: './plugins/p',
    }),
    'plugins/p/hooks/hooks.json': hooks(
      'node "${CLAUDE_PLUGIN_ROOT}/hooks/guard/bundle/guard.mjs"',
    ),
    'plugins/p/hooks/guard/bundle/guard.mjs': '',
    'plugins/p/agents/a.md':
      'Run `${CLAUDE_PLUGIN_ROOT}/hooks/guard/bundle/guard.mjs <report>`.\n',
    'plugins/p/skills/s/SKILL.md':
      'Run `node ${CLAUDE_SKILL_DIR}/scripts/s.mjs`, see ${CLAUDE_PLUGIN_ROOT}/hooks/guard.\n',
    'plugins/p/skills/s/scripts/s.mjs': '',
  });

  // Assert
  assert.deepEqual(result, { code: 0, stderr: '' });
});

test('a path a local plugin does not ship fails and names the file and line', async (t) => {
  for (const [title, files, message] of [
    [
      'a hook command whose file is missing',
      {
        'plugins/p/hooks/hooks.json': hooks(
          'node "${CLAUDE_PLUGIN_ROOT}/subagents/bundle/hook.mjs"',
        ),
        'plugins/p/hooks/subagents/bundle/hook.mjs': '',
      },
      /plugins\/p\/hooks\/hooks\.json:1: \$\{CLAUDE_PLUGIN_ROOT\}\/subagents\/bundle\/hook\.mjs: plugins\/p ships no subagents\/bundle\/hook\.mjs/,
    ],
    [
      'an agent path at the end of a sentence',
      {
        'plugins/p/agents/a.md':
          'Intro.\nThe script is ${CLAUDE_PLUGIN_ROOT}/bin/x.mjs.\n',
      },
      /plugins\/p\/agents\/a\.md:2: \$\{CLAUDE_PLUGIN_ROOT\}\/bin\/x\.mjs: plugins\/p ships no bin\/x\.mjs\./,
    ],
    [
      'a skill path read from the skill folder',
      {
        'plugins/p/skills/s/SKILL.md': 'Run ${CLAUDE_SKILL_DIR}/s.mjs\n',
        'plugins/p/s.mjs': '',
      },
      /ships no skills\/s\/s\.mjs/,
    ],
    [
      'a file that git ignores',
      {
        '.gitignore': 'dist/\n',
        'plugins/p/agents/a.md': 'Run ${CLAUDE_PLUGIN_ROOT}/dist/x.mjs\n',
        'plugins/p/dist/x.mjs': '',
      },
      /ships no dist\/x\.mjs/,
    ],
    [
      'CLAUDE_SKILL_DIR outside a SKILL.md',
      {
        'plugins/p/agents/a.md': 'Run $CLAUDE_SKILL_DIR/x.mjs\n',
        'plugins/p/x.mjs': '',
      },
      /agents\/a\.md:1: \$\{CLAUDE_SKILL_DIR\}\/x\.mjs: only a SKILL\.md gets CLAUDE_SKILL_DIR/,
    ],
  ] as const) {
    await t.test(title, async () => {
      // Act
      const result = await check({
        '.claude-plugin/marketplace.json': marketplace({
          name: 'p',
          source: './plugins/p',
        }),
        ...files,
      });

      // Assert
      assert.equal(result.code, 1);
      assert.match(result.stderr, message);
    });
  }
});

test('a plugin from git is not read', async () => {
  // Act
  const result = await check({
    '.claude-plugin/marketplace.json': marketplace({
      name: 'remote',
      source: { source: 'github', repo: 'o/r' },
    }),
    'remote/agents/a.md': 'Run ${CLAUDE_PLUGIN_ROOT}/missing.mjs\n',
  });

  // Assert
  assert.deepEqual(result, { code: 0, stderr: '' });
});
