import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  chmod,
  cp,
  mkdir,
  readFile,
  readdir,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';
import z from 'zod';

import { staleFiles } from '@agent-plugin/coding-bundle';

import { nativeManifest, nativePackages, options } from '../build.ts';
import { MODEL_CACHE_DIR } from './model-cache.ts';

const run = promisify(execFile);

// The fields of an npm lockfile (v2 or v3) this file reads.
const lockfile = z.object({
  lockfileVersion: z.number(),
  packages: z.record(
    z.string(),
    z.object({
      version: z.string().optional(),
      resolved: z.string().optional(),
      dependencies: z.record(z.string(), z.string()).optional(),
    }),
  ),
});

const readLockfile = async (url: URL) =>
  lockfile.parse(JSON.parse(await readFile(url, 'utf8')));

test('the committed bundle is what build.ts makes of the source', async () => {
  assert.deepEqual(
    await staleFiles(options),
    [],
    'dist is stale: run npm run build',
  );
});

// The bundle was built and tested against the skill's own install, so the set the
// native-deps hook installs pins the same versions, all from the registry.
test('the native set pins each package the bundle leaves out at the version the skill installs', async () => {
  const native = await readLockfile(
    new URL('package-lock.json', nativeManifest),
  );
  const skill = await readLockfile(
    new URL('../package-lock.json', import.meta.url),
  );

  assert.deepEqual(native.packages['']?.dependencies, nativePackages);
  for (const name of options.external) {
    const version = nativePackages[name];
    assert.ok(version, `the native set does not hold ${name}`);
    assert.equal(skill.packages[`node_modules/${name}`]?.version, version);
    assert.equal(native.packages[`node_modules/${name}`]?.version, version);
  }
  assert.ok(native.lockfileVersion >= 2);
  for (const [path, entry] of Object.entries(native.packages))
    if (path !== '')
      assert.match(entry.resolved ?? '', /^https:\/\/registry\.npmjs\.org\//);
});

test('the bundle runs from the plugin with the native packages only in the data folder, recall included', async () => {
  await using root = await new TemporaryFiles().directory('memory-bundle-');
  // The plugin as Claude Code caches it: the bundle and the installer, no node_modules.
  const plugin = join(root.path, 'plugin');
  await cp(
    new URL('../dist', import.meta.url),
    join(plugin, 'skills/memory-curator/dist'),
    { recursive: true },
  );
  await cp(
    new URL('../../../hooks/native-deps/install.ts', import.meta.url),
    join(plugin, 'hooks/native-deps/install.ts'),
  );
  await cp(
    new URL('.', nativeManifest),
    join(plugin, 'hooks/native-deps/native'),
    { recursive: true },
  );
  // An npm whose `ci` links the skill's own installs of the native set, so the test runs
  // offline; the installer's own tests cover the rest of what it does.
  const bin = join(root.path, 'bin');
  await mkdir(bin);
  const links = options.external.map((name) => {
    const target = new URL(`../node_modules/${name}`, import.meta.url).pathname;
    return `mkdir -p "$(dirname node_modules/${name})" && ln -s '${target}' node_modules/${name}`;
  });
  await writeFile(join(bin, 'npm'), `#!/bin/sh\nset -e\n${links.join('\n')}\n`);
  await chmod(join(bin, 'npm'), 0o755);
  const home = join(root.path, 'home');
  const memories = join(home, '.claude/projects/-Users-someone-app/memory');
  await mkdir(memories, { recursive: true });
  await writeFile(
    join(memories, 'feedback_triage_before_fix.md'),
    '---\nname: triage-before-fix\ndescription: triage a bug before fixing it\ntype: feedback\n---\nReproduce and measure impact before you fix.\n',
  );
  await writeFile(
    join(memories, 'reference_soup.md'),
    '---\nname: pumpkin-soup\ndescription: a soup recipe\ntype: reference\n---\nPumpkin soup with ginger.\n',
  );
  // Recall's cache, and so its index, is the HOME's own; its model folder links to the shared
  // models, so none is downloaded again.
  const cache = join(home, '.cache/memory-curator');
  await mkdir(cache, { recursive: true });
  await symlink(MODEL_CACHE_DIR, join(cache, 'transformers'), 'dir');
  const data = join(root.path, 'data');
  const cli = join(plugin, 'skills/memory-curator/dist/cli.mjs');
  const env = {
    HOME: home,
    PATH: [bin, process.env['PATH']].join(':'),
    CLAUDE_PLUGIN_DATA: data,
  };

  const shown = await run(process.execPath, [cli, 'show', 'pumpkin-soup'], {
    env,
  });
  const recalled = await run(
    process.execPath,
    [cli, 'recall', 'triage a bug before fixing it', '--json'],
    { env },
  );

  assert.match(shown.stdout, /Pumpkin soup with ginger/);
  assert.match(
    JSON.stringify(JSON.parse(recalled.stdout)[0]),
    /feedback_triage_before_fix/,
  );
  const [set, ...others] = (await readdir(join(data, 'native'))).filter(
    (name) => !name.endsWith('.log'),
  );
  assert.deepEqual(others, []);
  assert.deepEqual(
    (await readdir(join(data, 'native', set ?? '', 'node_modules'))).toSorted(),
    ['@zukhruf', 'onnxruntime-node', 'sharp'],
  );
});
