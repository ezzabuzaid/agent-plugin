import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, symlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

const MEMORY = new URL('./memory', import.meta.url);

// The plugin as Claude Code caches it, at `<plugins>/cache/<marketplace>/<plugin>/<version>`:
// this bin, and a memory-curator bundle that prints the data folder and the arguments it got.
async function cachedPlugin(plugins: string, marketplace: string) {
  const root = join(plugins, 'cache', marketplace, 'personal', '1.2.3');
  const bin = join(root, 'bin', 'memory');
  await mkdir(dirname(bin), { recursive: true });
  await copyFile(MEMORY, bin);
  const cli = join(root, 'skills/memory-curator/dist/cli.mjs');
  await mkdir(dirname(cli), { recursive: true });
  await writeFile(
    cli,
    'console.log(JSON.stringify({ data: process.env.CLAUDE_PLUGIN_DATA ?? null, args: process.argv.slice(2) }));\n',
  );
  return bin;
}

function memory(
  bin: string,
  args: readonly string[],
  env: Record<string, string>,
) {
  const result = spawnSync(bin, args, {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'] ?? '', ...env },
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

test('run from a plugin cache, memory gives the bundle the data folder of plugin@marketplace and every argument', async () => {
  await using root = await new TemporaryFiles().directory('memory-bin-');
  const plugins = join(root.path, 'plugins');
  const bin = await cachedPlugin(plugins, 'ezz.market');

  const out = memory(bin, ['recall', 'a b', '--json'], {
    HOME: root.path,
  });

  assert.deepEqual(JSON.parse(out), {
    data: join(plugins, 'data', 'personal-ezz-market'),
    args: ['recall', 'a b', '--json'],
  });
});

test('under CLAUDE_CONFIG_DIR, the data folder is in that plugins root, not under HOME', async () => {
  await using root = await new TemporaryFiles().directory('memory-bin-');
  const config = join(root.path, 'config');
  const bin = await cachedPlugin(join(config, 'plugins'), 'ezzabuzaid');

  const out = memory(bin, ['summary'], {
    HOME: join(root.path, 'home'),
    CLAUDE_CONFIG_DIR: config,
  });

  assert.deepEqual(JSON.parse(out), {
    data: join(config, 'plugins', 'data', 'personal-ezzabuzaid'),
    args: ['summary'],
  });
});

test('a bare `memory` on PATH runs through a link to the cached bin and still finds its plugin', async () => {
  await using root = await new TemporaryFiles().directory('memory-bin-');
  const plugins = join(root.path, 'plugins');
  const bin = await cachedPlugin(plugins, 'ezzabuzaid');
  const path = join(root.path, 'path');
  await mkdir(path);
  await symlink(bin, join(path, 'memory'));

  const out = memory('memory', ['summary'], {
    HOME: root.path,
    PATH: [path, process.env['PATH']].join(':'),
  });

  assert.deepEqual(JSON.parse(out), {
    data: join(plugins, 'data', 'personal-ezzabuzaid'),
    args: ['summary'],
  });
});

test('a CLAUDE_PLUGIN_DATA the caller set is kept', async () => {
  await using root = await new TemporaryFiles().directory('memory-bin-');
  const bin = await cachedPlugin(join(root.path, 'plugins'), 'ezzabuzaid');
  const data = join(root.path, 'elsewhere');

  const out = memory(bin, ['summary'], {
    HOME: root.path,
    CLAUDE_PLUGIN_DATA: data,
  });

  assert.deepEqual(JSON.parse(out), { data, args: ['summary'] });
});

test('run from the checkout, memory runs the memory-curator bundle with its node_modules', () => {
  const out = memory(MEMORY.pathname, ['--help'], {
    HOME: process.env['HOME'] ?? '',
  });

  assert.match(out, /\$ memory recall --help/);
});
