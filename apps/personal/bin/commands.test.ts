import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { mkdir, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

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

test('a bare `models` on PATH runs the models bundle', async () => {
  await using root = await new TemporaryFiles().directory('bin-models-');
  const empty = join(root.path, 'empty');
  await mkdir(empty);

  // The probe ends when its stdin ends, so stdin stays open as execFile leaves it.
  const { stdout } = await promisify(execFile)('models', ['probe', empty], {
    env: { PATH: await linked(root.path, 'models') },
  });

  // The inventory also reads the stores under this user's home, so only its shape is the bundle's.
  const report: unknown = JSON.parse(stdout);
  assert.ok(
    typeof report === 'object' &&
      report !== null &&
      'models' in report &&
      Array.isArray(report.models) &&
      'problems' in report &&
      Array.isArray(report.problems),
  );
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
  assert.deepEqual(
    JSON.parse(result.stdout).map(({ path }: { path: string }) => path),
    [join(root.path, 'tree/repo')],
  );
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
