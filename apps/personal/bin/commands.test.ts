import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

// A bare command on PATH, through a link to this bin, as a link in ~/.local/bin or Claude Code's PATH entry runs it.
async function linked(folder: string, name: string): Promise<string> {
  const path = join(folder, 'path');
  await mkdir(path, { recursive: true });
  await symlink(
    new URL(name, import.meta.url).pathname,
    join(path, name),
  );
  return [path, process.env['PATH']].join(':');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

test('a bare `models` on PATH runs the models bundle', async () => {
  await using root = await new TemporaryFiles().directory('bin-models-');
  const empty = join(root.path, 'empty');
  await mkdir(empty);

  // The probe stops when a pipe on its stdin closes, and spawnSync closes that pipe at once.
  const result = spawnSync('models', ['probe', empty], {
    encoding: 'utf8',
    env: { PATH: await linked(root.path, 'models') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  assert.equal(result.status, 0, result.stderr);
  // The inventory also reads the stores under this user's home, so only its shape is the bundle's.
  const report: unknown = JSON.parse(result.stdout);
  assert.ok(isRecord(report), result.stdout);
  assert.ok(Array.isArray(report['models']), result.stdout);
  assert.ok(Array.isArray(report['problems']), result.stdout);
});

test('a bare `explore-agents-md` on PATH runs the explore-agents-md bundle', async () => {
  await using root = await new TemporaryFiles().directory('bin-explore-', {
    files: { 'tree/repo/CLAUDE.md': '# Repo\n' },
  });

  const result = spawnSync(
    'explore-agents-md',
    ['--json', '--root', join(root.path, 'tree')],
    {
      encoding: 'utf8',
      env: {
        HOME: root.path,
        PATH: await linked(root.path, 'explore-agents-md'),
      },
    },
  );

  assert.equal(result.status, 0, result.stderr);
  const found: unknown = JSON.parse(result.stdout);
  assert.ok(Array.isArray(found), result.stdout);
  assert.equal(found.length, 1);
  assert.partialDeepStrictEqual(found, [
    { path: join(root.path, 'tree/repo') },
  ]);
});

test('a bare `google-tasks` on PATH runs the google-tasks bundle', async () => {
  await using root = await new TemporaryFiles().directory('bin-google-tasks-');

  const result = spawnSync('google-tasks', ['tasklists'], {
    encoding: 'utf8',
    env: { HOME: root.path, PATH: await linked(root.path, 'google-tasks') },
  });

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /No task lists found/);
});
