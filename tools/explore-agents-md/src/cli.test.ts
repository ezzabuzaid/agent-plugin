import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

const CLI = join(import.meta.dirname, 'cli.ts');

async function fileFacts(path: string) {
  const { size, mtime } = await stat(path);
  return { size, modified: mtime.toISOString() };
}

test('--json lists each folder with a CLAUDE.md or an AGENTS.md under the roots, and skips dependencies and hidden folders other than .claude', async () => {
  await using tree = await new TemporaryFiles().directory('explore-', {
    files: {
      'repo/CLAUDE.md': '# Repo\n',
      'repo/AGENTS.md': '# Agents of the repo\n',
      'repo/packages/api/AGENTS.md': '# API\n',
      'repo/node_modules/dep/CLAUDE.md': '# Dep\n',
      '.hidden/CLAUDE.md': '# Hidden\n',
      '.claude/CLAUDE.md': '# Global\n',
    },
  });
  const root = tree.path;
  const claude = await fileFacts(join(root, 'repo/CLAUDE.md'));
  const agents = await fileFacts(join(root, 'repo/AGENTS.md'));
  const api = await fileFacts(join(root, 'repo/packages/api/AGENTS.md'));
  const global = await fileFacts(join(root, '.claude/CLAUDE.md'));

  const { stdout } = await promisify(execFile)(process.execPath, [
    CLI,
    '--json',
    '--root',
    root,
  ]);

  assert.deepEqual(JSON.parse(stdout), [
    {
      path: join(root, '.claude'),
      relativePath: '.claude',
      root,
      hasClaude: true,
      hasAgents: false,
      claudeSize: global.size,
      claudeModified: global.modified,
    },
    {
      path: join(root, 'repo'),
      relativePath: 'repo',
      root,
      hasClaude: true,
      hasAgents: true,
      claudeSize: claude.size,
      agentsSize: agents.size,
      claudeModified: claude.modified,
      agentsModified: agents.modified,
    },
    {
      path: join(root, 'repo/packages/api'),
      relativePath: 'repo/packages/api',
      root,
      hasClaude: false,
      hasAgents: true,
      agentsSize: api.size,
      agentsModified: api.modified,
    },
  ]);
});
