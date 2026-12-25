import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  chmod,
  cp,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from 'node:fs/promises';
import { isBuiltin } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';
import z from 'zod';

import { linkSharedModels } from './testing/link-shared-models.ts';

// The packages the shipped bundle leaves out, because each loads native files from its own folder.
const external = ['@zukhruf/sqlite-open', 'onnxruntime-node', 'sharp'];

/** The native set that the native-deps hook installs, pinned by the package-lock.json beside it. */
const nativeManifest = new URL(
  '../../../hooks/native-deps/native/package.json',
  import.meta.url,
);
const manifest = z.object({ dependencies: z.record(z.string(), z.string()) });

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

/** Each name with the distinct versions of all its entries, the nested ones included. */
const versionsIn = (
  { packages }: z.infer<typeof lockfile>,
  names: readonly string[],
) =>
  names.map((name) => [
    name,
    ...new Set(
      Object.entries(packages)
        .filter(([path]) => `/${path}`.endsWith(`/node_modules/${name}`))
        .map(([, { version }]) => version),
    ),
  ]);

// The forms in which esbuild prints a load: a static import or re-export on its own line, an
// import() call, and a call of a require function under any name (__require, requireFromHere).
const loads =
  /^(?:(?:import|export|\}) .*from |import )"([^"]+)";$|(?:\bimport|require\w*)\("([^"]+)"\)/gim;

test('the shipped bundle loads exactly the packages the native set is checked for', async () => {
  const dist = new URL('../dist/', import.meta.url);
  const files = (await readdir(dist, { recursive: true })).filter((name) =>
    name.endsWith('.mjs'),
  );
  const texts = await Promise.all(
    files.map((name) => readFile(new URL(name, dist), 'utf8')),
  );

  const loaded = texts
    .flatMap((text) => [...text.matchAll(loads)])
    .flatMap(([, line, call]) => line ?? call ?? [])
    .filter((name) => !name.startsWith('.') && !isBuiltin(name));

  assert.deepEqual([...new Set(loaded)].toSorted(), external);
});

// The bundle was built from the skill's own install and, for recall, the workspace's, so the set
// the native-deps hook installs pins the versions of both, all from the registry.
test('the native set pins each package the bundle leaves out at the version the skill and the workspace install', async () => {
  const native = await readLockfile(
    new URL('package-lock.json', nativeManifest),
  );
  const skill = await readLockfile(
    new URL('../package-lock.json', import.meta.url),
  );
  const workspace = await readLockfile(
    new URL('../../../../../package-lock.json', import.meta.url),
  );

  const { dependencies } = manifest.parse(
    JSON.parse(await readFile(nativeManifest, 'utf8')),
  );

  assert.deepEqual(native.packages['']?.dependencies, dependencies);
  assert.deepEqual(
    external.filter((name) => dependencies[name] === undefined),
    [],
    'the native set does not hold each package the bundle leaves out',
  );
  const pinned = external.map((name) => [name, dependencies[name]]);
  assert.deepEqual(versionsIn(skill, external), pinned);
  assert.deepEqual(versionsIn(workspace, external), pinned);
  assert.deepEqual(versionsIn(native, external), pinned);
  assert.ok(native.lockfileVersion >= 2);
  assert.deepEqual(
    Object.entries(native.packages)
      .filter(
        ([path, { resolved }]) =>
          path !== '' &&
          resolved?.startsWith('https://registry.npmjs.org/') !== true,
      )
      .map(([path]) => path),
    [],
    'a package of the native set does not come from the registry',
  );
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
  const links = external.map((name) => {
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
  await linkSharedModels(home);
  const data = join(root.path, 'data');
  const cli = join(plugin, 'skills/memory-curator/dist/cli.mjs');
  const env = {
    HOME: home,
    PATH: [bin, process.env['PATH']].join(':'),
    CLAUDE_PLUGIN_DATA: data,
  };

  const shown = execFileSync(process.execPath, [cli, 'show', 'pumpkin-soup'], {
    env,
    encoding: 'utf8',
  });
  const recalled = execFileSync(
    process.execPath,
    [cli, 'recall', 'triage a bug before fixing it', '--json'],
    { env, encoding: 'utf8' },
  );

  assert.match(shown, /Pumpkin soup with ginger/);
  const [first] = z
    .array(z.object({ file: z.string() }))
    .parse(JSON.parse(recalled));
  assert.equal(first?.file, 'feedback_triage_before_fix.md');
  const [set, ...others] = (await readdir(join(data, 'native'))).filter(
    (name) => !name.endsWith('.log'),
  );
  assert.deepEqual(others, []);
  assert.deepEqual(
    (await readdir(join(data, 'native', set ?? '', 'node_modules'))).toSorted(),
    ['@zukhruf', 'onnxruntime-node', 'sharp'],
  );
});
