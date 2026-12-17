import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

import { staleFiles } from '@agent-plugin/coding-bundle';

import { cli, probe } from '../build.ts';

const run = promisify(execFile);

test('the committed bundles are what build.ts makes of the source', async () => {
  assert.deepEqual(
    [...(await staleFiles(cli)), ...(await staleFiles(probe))],
    [],
    'dist is stale: run npx nx run models:build',
  );
});

test('the bundle runs from the plugin with no node_modules, and probes a root', async () => {
  await using root = await new TemporaryFiles().directory('models-bundle-');
  // The plugin as Claude Code caches it: the bundles, no source packages.
  const dist = join(root.path, 'plugin/cli/models/dist');
  await cp(new URL('../dist', import.meta.url), dist, { recursive: true });
  const empty = join(root.path, 'empty');
  await mkdir(empty);

  const { stdout } = await run(process.execPath, [
    join(dist, 'cli.mjs'),
    'probe',
    empty,
  ]);

  const report = JSON.parse(stdout);
  assert.deepEqual(report.models, []);
  assert.deepEqual(report.walk.roots, [empty]);
});
