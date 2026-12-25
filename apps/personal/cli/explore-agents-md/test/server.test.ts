import assert from 'node:assert/strict';
import { mkdir, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

import { serving } from '../testing/serving.ts';

const CLI = join(import.meta.dirname, '../src/cli.ts');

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
  await mkdir(cwd, { recursive: true });
  const { url } = stack.use(await serving({ cli: CLI, home, cwd }));
  const owned = stack.move();
  return {
    root: tree.path,
    home,
    cwd,
    url,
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

test('the skills tab names a skill with an empty name after its folder and leaves out an empty description', async () => {
  await using app = await explorer({
    'home/.claude/skills/greet/SKILL.md': '---\nname:\ndescription:\n---\n',
  });

  const skills = await (await fetch(`${app.url}/api/skills`)).json();

  assert.deepEqual(skills, [
    {
      kind: 'skill',
      name: 'greet',
      source: 'User Skills',
      sourceType: 'user',
      path: join(app.home, '.claude/skills/greet/SKILL.md'),
      rootDir: join(app.home, '.claude/skills/greet'),
      extra: {},
    },
  ]);
});

test('the hooks tab names a plugin with an empty manifest name after its folder', async () => {
  await using app = await explorer({
    'home/.claude/plugins/cache/market/tool/1.0.0/.claude-plugin/plugin.json':
      '{"name":""}',
    'home/.claude/plugins/cache/market/tool/1.0.0/hooks/hooks.json':
      JSON.stringify({
        hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo' }] }] },
      }),
  });

  const hooks = await (await fetch(`${app.url}/api/hooks`)).json();

  const pluginRoot = join(app.home, '.claude/plugins/cache/market/tool/1.0.0');
  assert.deepEqual(hooks, [
    {
      kind: 'hook',
      id: 'Plugin: tool::Stop::0',
      event: 'Stop',
      matcher: '',
      command: 'echo',
      scriptExists: false,
      source: 'Plugin: tool',
      sourceType: 'plugin',
      configPath: join(pluginRoot, 'hooks/hooks.json'),
      rootDir: pluginRoot,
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

const USER_FILE = 'home/.claude/settings.json';
const PROJECT_FILE = 'project/.claude/settings.json';
const PLUGIN_FILE =
  'home/.claude/plugins/cache/market/tool/1.0.0/hooks/hooks.json';
const NOTHING_APPLIED =
  'claude doctor: "nothing it sits in is applied until the entry is fixed or removed"';
const GROUP_DROPPED = 'Claude Code drops only this matcher group';
const HOOK_DROPPED = 'Claude Code drops only this hook';

function userOrigin(home: string) {
  return {
    source: 'User',
    sourceType: 'user',
    configPath: join(home, '.claude/settings.json'),
    rootDir: join(home, '.claude/hooks'),
  };
}

function projectOrigin(cwd: string) {
  return {
    source: 'Project',
    sourceType: 'project',
    configPath: join(cwd, '.claude/settings.json'),
    rootDir: join(cwd, '.claude'),
  };
}

function pluginOrigin(home: string) {
  const rootDir = join(home, '.claude/plugins/cache/market/tool/1.0.0');
  return {
    source: 'Plugin: tool',
    sourceType: 'plugin',
    configPath: join(rootDir, 'hooks/hooks.json'),
    rootDir,
  };
}

// The rows of one file and event for the wrong matcher values of the test below.
function wrongMatcherRows(
  event: string,
  file: ReturnType<typeof userOrigin> & { effect?: string },
) {
  const shared = { kind: 'hook-not-loaded', event, key: 'matcher', ...file };
  const id = `${file.source}::${event}`;
  return [
    {
      ...shared,
      id: `${id}::0`,
      problem: 'matcher: expected string, received array',
      value: '["a","b"]',
    },
    {
      ...shared,
      id: `${id}::1`,
      problem: 'matcher: expected string, received object',
      value: '{"tool":"Bash"}',
    },
    {
      ...shared,
      id: `${id}::2`,
      problem: 'matcher: expected string, received number',
      value: '7',
    },
    {
      ...shared,
      id: `${id}::3`,
      problem: 'matcher: expected string, received null',
      value: 'null',
    },
    {
      ...shared,
      id: `${id}::4`,
      problem: 'matcher: expected string, received boolean',
      value: 'true',
    },
  ];
}

test('the hooks tab shows a matcher group whose matcher is not text as one entry that is not loaded, with what Claude Code drops for a settings file and nothing about it for a plugin', async () => {
  const hooks = [
    { type: 'command', command: 'echo one' },
    { type: 'command', command: 'echo two' },
  ];
  const groups = [
    { matcher: ['a', 'b'], hooks },
    { matcher: { tool: 'Bash' }, hooks },
    { matcher: 7, hooks },
    { matcher: null, hooks },
    { matcher: true, hooks },
  ];
  await using app = await explorer({
    [USER_FILE]: JSON.stringify({ hooks: { PreToolUse: groups } }),
    [PROJECT_FILE]: JSON.stringify({ hooks: { PostToolUse: groups } }),
    [PLUGIN_FILE]: JSON.stringify({
      hooks: { PreToolUse: groups, PostToolUse: groups },
    }),
  });

  const rows = await (await fetch(`${app.url}/api/hooks`)).json();

  const user = { ...userOrigin(app.home), effect: NOTHING_APPLIED };
  const project = { ...projectOrigin(app.cwd), effect: GROUP_DROPPED };
  const plugin = pluginOrigin(app.home);
  assert.deepEqual(rows, [
    ...wrongMatcherRows('PostToolUse', plugin),
    ...wrongMatcherRows('PostToolUse', project),
    ...wrongMatcherRows('PreToolUse', plugin),
    ...wrongMatcherRows('PreToolUse', user),
  ]);
});

// The rows of one file and event for the wrong command values of the test below.
function wrongCommandRows(
  event: string,
  file: ReturnType<typeof userOrigin> & { effect?: string },
) {
  const shared = {
    kind: 'hook-not-loaded',
    event,
    key: 'command',
    matcher: 'Bash',
    ...file,
  };
  const id = `${file.source}::${event}`;
  return [
    {
      ...shared,
      id: `${id}::0`,
      problem: 'command: expected string, received array',
      value: '["a","b"]',
    },
    {
      ...shared,
      id: `${id}::1`,
      problem: 'command: expected string, received object',
      value: '{"run":"x"}',
    },
    {
      ...shared,
      id: `${id}::2`,
      problem: 'command: expected string, received number',
      value: '7',
    },
    {
      ...shared,
      id: `${id}::3`,
      problem: 'command: expected string, received null',
      value: 'null',
    },
    {
      ...shared,
      id: `${id}::4`,
      problem: 'command: expected string, received boolean',
      value: 'true',
    },
    {
      ...shared,
      id: `${id}::5`,
      problem: 'command: expected string, received missing',
    },
  ];
}

test('the hooks tab shows a command that is not text or is left out as a hook that is not loaded, with what Claude Code drops for a settings file and nothing about it for a plugin', async () => {
  const groups = [
    {
      matcher: 'Bash',
      hooks: [
        { type: 'command', command: ['a', 'b'] },
        { type: 'command', command: { run: 'x' } },
        { type: 'command', command: 7 },
        { type: 'command', command: null },
        { type: 'command', command: true },
        { type: 'command' },
      ],
    },
  ];
  await using app = await explorer({
    [USER_FILE]: JSON.stringify({ hooks: { PreToolUse: groups } }),
    [PROJECT_FILE]: JSON.stringify({ hooks: { PostToolUse: groups } }),
    [PLUGIN_FILE]: JSON.stringify({
      hooks: { PreToolUse: groups, PostToolUse: groups },
    }),
  });

  const rows = await (await fetch(`${app.url}/api/hooks`)).json();

  const user = { ...userOrigin(app.home), effect: NOTHING_APPLIED };
  const project = { ...projectOrigin(app.cwd), effect: HOOK_DROPPED };
  const plugin = pluginOrigin(app.home);
  assert.deepEqual(rows, [
    ...wrongCommandRows('PostToolUse', plugin),
    ...wrongCommandRows('PostToolUse', project),
    ...wrongCommandRows('PreToolUse', plugin),
    ...wrongCommandRows('PreToolUse', user),
  ]);
});

test('the hooks tab shows a hook whose command is not text with the matcher of its group', async () => {
  const good = { type: 'command', command: 'echo' };
  const bad = { type: 'command', command: ['a', 'b'] };
  await using app = await explorer({
    [USER_FILE]: JSON.stringify({
      hooks: {
        PostToolUse: [
          { matcher: 'Bash', hooks: [good] },
          { matcher: 'Edit', hooks: [bad] },
        ],
      },
    }),
  });

  const rows = await (await fetch(`${app.url}/api/hooks`)).json();

  const user = userOrigin(app.home);
  assert.deepEqual(rows, [
    {
      kind: 'hook',
      id: 'User::PostToolUse::0',
      event: 'PostToolUse',
      matcher: 'Bash',
      command: 'echo',
      scriptExists: false,
      ...user,
    },
    {
      kind: 'hook-not-loaded',
      id: 'User::PostToolUse::1',
      event: 'PostToolUse',
      key: 'command',
      matcher: 'Edit',
      problem: 'command: expected string, received array',
      value: '["a","b"]',
      effect: HOOK_DROPPED,
      ...user,
    },
  ]);
});

test('the hooks tab names no effect of an entry that is not loaded under an event other than PreToolUse and PostToolUse', async () => {
  await using app = await explorer({
    [USER_FILE]: JSON.stringify({
      hooks: {
        PermissionRequest: [{ matcher: 7, hooks: [] }],
        Stop: [{ hooks: [{ type: 'command', command: 7 }] }],
      },
    }),
  });

  const rows = await (await fetch(`${app.url}/api/hooks`)).json();

  assert.deepEqual(rows, [
    {
      kind: 'hook-not-loaded',
      id: 'User::PermissionRequest::0',
      event: 'PermissionRequest',
      key: 'matcher',
      problem: 'matcher: expected string, received number',
      value: '7',
      ...userOrigin(app.home),
    },
    {
      kind: 'hook-not-loaded',
      id: 'User::Stop::0',
      event: 'Stop',
      key: 'command',
      matcher: '',
      problem: 'command: expected string, received number',
      value: '7',
      ...userOrigin(app.home),
    },
  ]);
});

test('the hooks tab lists the hooks beside a command that is not text, and those of a group with no matcher', async () => {
  await using app = await explorer({
    [USER_FILE]: JSON.stringify({
      hooks: {
        PostToolUse: [
          {
            hooks: [
              { type: 'command', command: 7 },
              { type: 'command', command: 'echo' },
            ],
          },
        ],
      },
    }),
  });

  const rows = await (await fetch(`${app.url}/api/hooks`)).json();

  assert.deepEqual(rows, [
    {
      kind: 'hook-not-loaded',
      id: 'User::PostToolUse::0',
      event: 'PostToolUse',
      key: 'command',
      matcher: '',
      problem: 'command: expected string, received number',
      value: '7',
      effect: HOOK_DROPPED,
      ...userOrigin(app.home),
    },
    {
      kind: 'hook',
      id: 'User::PostToolUse::1',
      event: 'PostToolUse',
      matcher: '',
      command: 'echo',
      scriptExists: false,
      ...userOrigin(app.home),
    },
  ]);
});

test('the hooks tab shows a matcher that is not text when its group has no hooks', async () => {
  await using app = await explorer({
    [USER_FILE]: JSON.stringify({ hooks: { Stop: [{ matcher: 7 }] } }),
  });

  const rows = await (await fetch(`${app.url}/api/hooks`)).json();

  assert.deepEqual(rows, [
    {
      kind: 'hook-not-loaded',
      id: 'User::Stop::0',
      event: 'Stop',
      key: 'matcher',
      problem: 'matcher: expected string, received number',
      value: '7',
      ...userOrigin(app.home),
    },
  ]);
});

test('the hooks tab asks for a command from a command hook and from an entry with a command and no type, and from no other hook', async () => {
  await using app = await explorer({
    [USER_FILE]: JSON.stringify({
      hooks: {
        Stop: [
          {
            hooks: [
              { type: 'prompt', prompt: 'Is it done?' },
              { type: 'http', url: 'http://localhost', command: 7 },
              { prompt: 'Is it done?' },
              { command: 7 },
            ],
          },
        ],
      },
    }),
  });

  const rows = await (await fetch(`${app.url}/api/hooks`)).json();

  assert.deepEqual(rows, [
    {
      kind: 'hook-not-loaded',
      id: 'User::Stop::0',
      event: 'Stop',
      key: 'command',
      matcher: '',
      problem: 'command: expected string, received number',
      value: '7',
      ...userOrigin(app.home),
    },
  ]);
});

test('the hooks tab cuts the JSON of a long value after 120 characters', async () => {
  await using app = await explorer({
    [USER_FILE]: JSON.stringify({
      hooks: {
        Stop: [
          { matcher: ['a'.repeat(116)], hooks: [] },
          { matcher: ['a'.repeat(117)], hooks: [] },
        ],
      },
    }),
  });

  const rows = await (await fetch(`${app.url}/api/hooks`)).json();

  const shared = {
    kind: 'hook-not-loaded',
    event: 'Stop',
    key: 'matcher',
    problem: 'matcher: expected string, received array',
    ...userOrigin(app.home),
  };
  assert.deepEqual(rows, [
    {
      ...shared,
      id: 'User::Stop::0',
      value: `["${'a'.repeat(116)}"]`,
    },
    {
      ...shared,
      id: 'User::Stop::1',
      value: `["${'a'.repeat(117)}"…`,
    },
  ]);
});

const GOOD_GROUP = {
  matcher: 'Bash',
  hooks: [{ type: 'command', command: 'echo ok', timeout: 5 }],
};
const GOOD_HOOK = {
  matcher: 'Bash',
  command: 'echo ok',
  timeout: 5,
  scriptExists: false,
};

test('the hooks tab shows every other entry of a settings file with a PreToolUse entry that is not loaded as not applied, with the first such entry as the cause, and the hooks of another settings file as loaded', async () => {
  await using app = await explorer({
    [PROJECT_FILE]: JSON.stringify({
      hooks: {
        PreToolUse: [
          { matcher: 'Edit', hooks: [{ type: 'command', command: ['a'] }] },
          { matcher: 7, hooks: [] },
          GOOD_GROUP,
        ],
        PostToolUse: [{ matcher: 7, hooks: [] }],
        Stop: [GOOD_GROUP],
      },
    }),
    [USER_FILE]: JSON.stringify({ hooks: { Stop: [GOOD_GROUP] } }),
  });

  const rows = await (await fetch(`${app.url}/api/hooks`)).json();

  const effect =
    'PreToolUse (matcher: Edit) command: expected string, received array. claude doctor: "nothing it sits in is applied until the entry is fixed or removed"';
  const project = projectOrigin(app.cwd);
  assert.deepEqual(rows, [
    {
      kind: 'hook-not-loaded',
      id: 'Project::PostToolUse::0',
      event: 'PostToolUse',
      key: 'matcher',
      problem: 'matcher: expected string, received number',
      value: '7',
      effect,
      ...project,
    },
    {
      kind: 'hook-not-loaded',
      id: 'Project::PreToolUse::0',
      event: 'PreToolUse',
      key: 'command',
      matcher: 'Edit',
      problem: 'command: expected string, received array',
      value: '["a"]',
      effect: NOTHING_APPLIED,
      ...project,
    },
    {
      kind: 'hook-not-loaded',
      id: 'Project::PreToolUse::1',
      event: 'PreToolUse',
      key: 'matcher',
      problem: 'matcher: expected string, received number',
      value: '7',
      effect: NOTHING_APPLIED,
      ...project,
    },
    {
      kind: 'hook-not-applied',
      id: 'Project::PreToolUse::2',
      event: 'PreToolUse',
      ...GOOD_HOOK,
      effect,
      ...project,
    },
    {
      kind: 'hook-not-applied',
      id: 'Project::Stop::0',
      event: 'Stop',
      ...GOOD_HOOK,
      effect,
      ...project,
    },
    {
      kind: 'hook',
      id: 'User::Stop::0',
      event: 'Stop',
      ...GOOD_HOOK,
      ...userOrigin(app.home),
    },
  ]);
});

test('the hooks tab names the cause of a hook that is not applied without a matcher when that is not text or is left out', async () => {
  await using app = await explorer({
    [PROJECT_FILE]: JSON.stringify({
      hooks: {
        PreToolUse: [{ matcher: 7, hooks: [] }],
        Stop: [GOOD_GROUP],
      },
    }),
    [USER_FILE]: JSON.stringify({
      hooks: {
        PreToolUse: [{ hooks: [{ type: 'command', command: 7 }] }],
        Stop: [GOOD_GROUP],
      },
    }),
  });

  const rows = await (await fetch(`${app.url}/api/hooks`)).json();

  assert.partialDeepStrictEqual(rows, [
    { id: 'Project::PreToolUse::0' },
    { id: 'User::PreToolUse::0' },
    {
      id: 'Project::Stop::0',
      kind: 'hook-not-applied',
      effect: `PreToolUse matcher: expected string, received number. ${NOTHING_APPLIED}`,
    },
    {
      id: 'User::Stop::0',
      kind: 'hook-not-applied',
      effect: `PreToolUse command: expected string, received number. ${NOTHING_APPLIED}`,
    },
  ]);
});

test('the hooks tab shows the other hooks of a settings file with a PostToolUse entry that is not loaded as loaded', async () => {
  await using app = await explorer({
    [USER_FILE]: JSON.stringify({
      hooks: {
        PostToolUse: [{ matcher: ['a'], hooks: [] }],
        PreToolUse: [GOOD_GROUP],
        Stop: [GOOD_GROUP],
      },
    }),
  });

  const rows = await (await fetch(`${app.url}/api/hooks`)).json();

  const user = userOrigin(app.home);
  assert.deepEqual(rows, [
    {
      kind: 'hook-not-loaded',
      id: 'User::PostToolUse::0',
      event: 'PostToolUse',
      key: 'matcher',
      problem: 'matcher: expected string, received array',
      value: '["a"]',
      effect: GROUP_DROPPED,
      ...user,
    },
    {
      kind: 'hook',
      id: 'User::PreToolUse::0',
      event: 'PreToolUse',
      ...GOOD_HOOK,
      ...user,
    },
    {
      kind: 'hook',
      id: 'User::Stop::0',
      event: 'Stop',
      ...GOOD_HOOK,
      ...user,
    },
  ]);
});

test('the hooks tab names no effect of a PreToolUse entry of a plugin that is not loaded, and shows the other hooks of the plugin as loaded', async () => {
  await using app = await explorer({
    [PLUGIN_FILE]: JSON.stringify({
      hooks: {
        PreToolUse: [{ matcher: ['a'], hooks: [] }],
        Stop: [GOOD_GROUP],
      },
    }),
  });

  const rows = await (await fetch(`${app.url}/api/hooks`)).json();

  const plugin = pluginOrigin(app.home);
  assert.deepEqual(rows, [
    {
      kind: 'hook-not-loaded',
      id: 'Plugin: tool::PreToolUse::0',
      event: 'PreToolUse',
      key: 'matcher',
      problem: 'matcher: expected string, received array',
      value: '["a"]',
      ...plugin,
    },
    {
      kind: 'hook',
      id: 'Plugin: tool::Stop::0',
      event: 'Stop',
      ...GOOD_HOOK,
      ...plugin,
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
  const network = Object.values(networkInterfaces())
    .flat()
    .find((address) => address?.family === 'IPv4' && !address.internal);
  assert.ok(network, 'this case needs an IPv4 address on a network');
  await using app = await explorer({});
  const { port } = new URL(app.url);

  const loopback = await fetch(`http://127.0.0.1:${port}/api/skills`);

  assert.equal(loopback.status, 200);
  await assert.rejects(
    fetch(`http://${network.address}:${port}/api/skills`),
    (error) =>
      Error.isError(error) &&
      Error.isError(error.cause) &&
      'code' in error.cause &&
      error.cause.code === 'ECONNREFUSED',
  );
});
