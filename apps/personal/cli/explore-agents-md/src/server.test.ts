import assert from 'node:assert/strict';
import { once } from 'node:events';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

import { serve } from './server.ts';

// A temporary folder with a home and a project, written from `files` (paths
// start with `home/` or `project/`), and the explorer over them; it scans the
// project for CLAUDE.md and AGENTS.md.
async function explorer(files: Record<string, string>) {
  await using stack = new AsyncDisposableStack();
  const tree = stack.use(
    await new TemporaryFiles().directory('explore-', { files }),
  );
  const home = join(tree.path, 'home');
  const cwd = join(tree.path, 'project');
  const server = stack.use(
    serve({
      port: 0,
      home,
      claude: join(home, '.claude'),
      cwd,
      roots: [cwd],
    }),
  );
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const owned = stack.move();
  return {
    root: tree.path,
    home,
    cwd,
    url: `http://localhost:${address.port}`,
    [Symbol.asyncDispose]: () => owned.disposeAsync(),
  };
}

test('the skills tab lists each skill of ~/.claude/skills with its front matter', async () => {
  await using app = await explorer({
    'home/.claude/skills/greet/SKILL.md':
      '---\nname: greet\ndescription: Says hello\nmodel: sonnet\n---\n# Greet\n',
  });

  const skills = await (await fetch(`${app.url}/api/skills`)).json();

  assert.deepEqual(skills, [
    {
      kind: 'skill',
      name: 'greet',
      description: 'Says hello',
      source: 'User Skills',
      sourceType: 'user',
      path: join(app.home, '.claude/skills/greet/SKILL.md'),
      rootDir: join(app.home, '.claude/skills/greet'),
      extra: { model: 'sonnet' },
    },
  ]);
});

test('the hooks tab lists each hook of ~/.claude/settings.json with the first comment of its script', async () => {
  await using app = await explorer({
    'home/.claude/hooks/guard.sh': '#!/bin/sh\n# Blocks rm -rf\nexit 0\n',
    'home/.claude/settings.json': JSON.stringify({
      hooks: {
        PreToolUse: [
          {
            matcher: 'Bash',
            hooks: [
              {
                type: 'command',
                command: 'bash ~/.claude/hooks/guard.sh',
                timeout: 5,
              },
              { type: 'command', command: 'bash ~/.claude/hooks/gone.sh' },
            ],
          },
        ],
      },
    }),
  });

  const hooks = await (await fetch(`${app.url}/api/hooks`)).json();

  assert.deepEqual(hooks, [
    {
      kind: 'hook',
      id: 'User::PreToolUse::0',
      event: 'PreToolUse',
      matcher: 'Bash',
      command: 'bash ~/.claude/hooks/guard.sh',
      timeout: 5,
      scriptPath: join(app.home, '.claude/hooks/guard.sh'),
      scriptExists: true,
      description: 'Blocks rm -rf',
      source: 'User',
      sourceType: 'user',
      configPath: join(app.home, '.claude/settings.json'),
      rootDir: join(app.home, '.claude/hooks'),
    },
    {
      kind: 'hook',
      id: 'User::PreToolUse::1',
      event: 'PreToolUse',
      matcher: 'Bash',
      command: 'bash ~/.claude/hooks/gone.sh',
      scriptPath: join(app.home, '.claude/hooks/gone.sh'),
      scriptExists: false,
      source: 'User',
      sourceType: 'user',
      configPath: join(app.home, '.claude/settings.json'),
      rootDir: join(app.home, '.claude/hooks'),
    },
  ]);
});

test('the agents tab lists each folder of the roots with a CLAUDE.md or an AGENTS.md', async () => {
  await using app = await explorer({
    'project/CLAUDE.md': '# Project\n',
    'project/packages/api/AGENTS.md': '# API\n',
  });

  const claude = await stat(join(app.cwd, 'CLAUDE.md'));
  const api = await stat(join(app.cwd, 'packages/api/AGENTS.md'));

  const agents = await (await fetch(`${app.url}/api/agents`)).json();

  assert.deepEqual(agents, [
    {
      kind: 'agent',
      source: app.cwd,
      path: app.cwd,
      relativePath: 'project',
      root: app.cwd,
      hasClaude: true,
      hasAgents: false,
      claudeSize: claude.size,
      claudeModified: claude.mtime.toISOString(),
    },
    {
      kind: 'agent',
      source: app.cwd,
      path: join(app.cwd, 'packages/api'),
      relativePath: 'packages/api',
      root: app.cwd,
      hasClaude: false,
      hasAgents: true,
      agentsSize: api.size,
      agentsModified: api.mtime.toISOString(),
    },
  ]);
});

test('the rules tab lists the global and the project instructions with a preview', async () => {
  await using app = await explorer({
    'home/.claude/CLAUDE.md': 'Be brief.\n\nUse Node.\n',
    'home/.claude/rules/tests.md': 'No hooks.\n',
    'project/AGENTS.md': '# Project agents\n',
  });

  const rules = await (await fetch(`${app.url}/api/rules`)).json();

  assert.deepEqual(rules, [
    {
      kind: 'rule',
      id: join(app.home, '.claude/CLAUDE.md'),
      scope: 'global',
      ruleType: 'root',
      absolutePath: join(app.home, '.claude/CLAUDE.md'),
      displayLabel: 'CLAUDE.md',
      preview: ['Be brief.', 'Use Node.'],
      source: 'Global',
      sourceType: 'rule',
      rootDir: join(app.home, '.claude'),
    },
    {
      kind: 'rule',
      id: join(app.home, '.claude/rules/tests.md'),
      scope: 'global',
      ruleType: 'rules',
      absolutePath: join(app.home, '.claude/rules/tests.md'),
      displayLabel: 'rules/tests.md',
      preview: ['No hooks.'],
      source: 'Global',
      sourceType: 'rule',
      rootDir: join(app.home, '.claude/rules'),
    },
    {
      kind: 'rule',
      id: join(app.cwd, 'AGENTS.md'),
      scope: 'project',
      ruleType: 'agents',
      absolutePath: join(app.cwd, 'AGENTS.md'),
      displayLabel: 'AGENTS.md',
      preview: ['# Project agents'],
      source: 'Project',
      sourceType: 'rule',
      rootDir: app.cwd,
    },
  ]);
});

test('the tree and file APIs serve a scanned folder and refuse a path outside every scanned folder', async () => {
  await using app = await explorer({
    'project/AGENTS.md': '# Project agents\n',
    'secret.txt': 'secret\n',
  });

  const files = await (
    await fetch(`${app.url}/api/tree?root=${encodeURIComponent(app.cwd)}`)
  ).json();
  const content = await (
    await fetch(
      `${app.url}/api/file?path=${encodeURIComponent(join(app.cwd, 'AGENTS.md'))}`,
    )
  ).text();
  const outside = await fetch(
    `${app.url}/api/file?path=${encodeURIComponent(join(app.root, 'secret.txt'))}`,
  );

  assert.deepEqual(files, [
    {
      name: 'AGENTS.md',
      type: 'file',
      path: join(app.cwd, 'AGENTS.md'),
      size: 17,
    },
  ]);
  assert.equal(content, '# Project agents\n');
  assert.equal(outside.status, 403);
});

test('serve listens on the loopback address only, so no other machine on the network reaches the files it shows', async () => {
  await using tree = await new TemporaryFiles().directory('explore-');
  await using server = serve({
    port: 0,
    home: tree.path,
    claude: join(tree.path, '.claude'),
    cwd: tree.path,
    roots: [tree.path],
  });
  await once(server, 'listening');

  const address = server.address();

  assert.ok(address && typeof address === 'object');
  assert.equal(address.address, '127.0.0.1');
});
