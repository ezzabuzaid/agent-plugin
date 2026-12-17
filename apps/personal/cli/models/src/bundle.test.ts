import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

import { staleFiles } from '@agent-plugin/coding-bundle';

import { cli, probe, walker } from '../build.ts';
import type { HostReport } from './report.ts';

const run = promisify(execFile);

test('the committed bundles are what build.ts makes of the source', async () => {
  assert.deepEqual(
    [
      ...(await staleFiles(cli)),
      ...(await staleFiles(probe)),
      ...(await staleFiles(walker)),
    ],
    [],
    'dist is stale: run npx nx run models:build',
  );
});

test('the bundle runs from the plugin with no node_modules, and its walker finds a model under a root', async () => {
  await using root = await new TemporaryFiles().directory('models-bundle-');
  // The plugin as Claude Code caches it: the bundles, no source packages.
  const dist = join(root.path, 'plugin/cli/models/dist');
  await cp(new URL('../dist', import.meta.url), dist, { recursive: true });
  const home = join(root.path, 'home');
  await mkdir(home);
  const models = join(root.path, 'models');
  await mkdir(models);
  const json = Buffer.from('{"__metadata__":{}}');
  const length = Buffer.alloc(8);
  length.writeBigUInt64LE(BigInt(json.length));
  const path = join(models, 'model.safetensors');
  await writeFile(path, Buffer.concat([length, json]));

  const { stdout } = await run(
    process.execPath,
    [join(dist, 'cli.mjs'), 'probe', models],
    { env: { ...process.env, HOME: home } },
  );

  const report: HostReport = JSON.parse(stdout);
  assert.deepEqual(
    report.models
      .filter(({ files }) => files.some((file) => file.path === path))
      .map(({ names }) => names),
    [[{ source: 'disk walk', id: 'model', claim: 'loose' }]],
  );
});
