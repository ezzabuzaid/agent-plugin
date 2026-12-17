import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  chmod,
  copyFile,
  cp,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';
import z from 'zod';

import { staleFiles } from '@agent-plugin/coding-bundle';

import { nativeManifest, nativePackages, options } from '../build.ts';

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

const dist = new URL('../dist/', import.meta.url);

/** The packages the bundle imports that are neither its own files nor Node built-ins. */
async function bareImports(): Promise<string[]> {
  const files = (await readdir(dist, { recursive: true })).filter((name) =>
    name.endsWith('.mjs'),
  );
  const specifiers = new Set<string>();
  for (const file of files) {
    const code = await readFile(new URL(file, dist), 'utf8');
    for (const match of code.matchAll(
      /^import\s(?:[^;]*?\sfrom\s*)?"(?<from>[^"]+)"|\bimport\("(?<dynamic>[^"]+)"\)/gm,
    )) {
      const specifier = match.groups?.['from'] ?? match.groups?.['dynamic'];
      if (
        specifier !== undefined &&
        !specifier.startsWith('.') &&
        !specifier.startsWith('node:')
      )
        specifiers.add(specifier);
    }
  }
  return [...specifiers].toSorted();
}

test('the committed bundle is what build.ts makes of the source', async () => {
  assert.deepEqual(
    await staleFiles(options),
    [],
    'dist is stale: run npx nx run google-tasks:build',
  );
});

// The bundle was built and tested against the workspace's install, so the set the native-deps hook
// installs pins the same versions of the packages the bundle leaves out, all from the registry.
test('the native set pins each package the bundle imports from it at the version the workspace installs', async () => {
  const native = await readLockfile(
    new URL('package-lock.json', nativeManifest),
  );
  const workspace = await readLockfile(
    new URL('../../../../../package-lock.json', import.meta.url),
  );

  assert.deepEqual(await bareImports(), options.external.toSorted());
  assert.deepEqual(native.packages['']?.dependencies, nativePackages);
  for (const name of options.external) {
    const version = workspace.packages[`node_modules/${name}`]?.version;
    assert.ok(version, `the workspace does not install ${name}`);
    assert.equal(nativePackages[name], version);
    assert.equal(native.packages[`node_modules/${name}`]?.version, version);
  }
  assert.ok(native.lockfileVersion >= 2);
  for (const [path, entry] of Object.entries(native.packages))
    if (path !== '')
      assert.match(entry.resolved ?? '', /^https:\/\/registry\.npmjs\.org\//);
});

test('the bundle runs from the plugin with the native packages only in the data folder', async () => {
  await using root = await new TemporaryFiles().directory(
    'google-tasks-bundle-',
  );
  // The plugin as Claude Code caches it: the bundle and the installer, no node_modules.
  const plugin = join(root.path, 'plugin');
  await cp(dist, join(plugin, 'cli/google-tasks/dist'), { recursive: true });
  const installer = join(plugin, 'hooks/native-deps');
  await mkdir(join(installer, 'native'), { recursive: true });
  await copyFile(
    new URL('../../../hooks/native-deps/install.ts', import.meta.url),
    join(installer, 'install.ts'),
  );
  for (const file of ['package.json', 'package-lock.json'])
    await copyFile(
      new URL(file, nativeManifest),
      join(installer, 'native', file),
    );
  // An npm whose `ci` links the workspace's installs of the packages the bundle leaves out, so the
  // test runs offline; the installer's own tests cover the rest of what it does.
  const bin = join(root.path, 'bin');
  await mkdir(bin);
  const links = options.external.map((name) => {
    const target = new URL(
      `../../../../../node_modules/${name}`,
      import.meta.url,
    ).pathname;
    return `mkdir -p "$(dirname node_modules/${name})" && ln -s '${target}' node_modules/${name}`;
  });
  await writeFile(join(bin, 'npm'), `#!/bin/sh\nset -e\n${links.join('\n')}\n`);
  await chmod(join(bin, 'npm'), 0o755);
  const home = join(root.path, 'home');
  await mkdir(home);
  const data = join(root.path, 'data');

  const { stdout } = await run(
    process.execPath,
    [join(plugin, 'cli/google-tasks/dist/cli.mjs'), 'tasklists'],
    {
      env: {
        HOME: home,
        PATH: [bin, process.env['PATH']].join(':'),
        CLAUDE_PLUGIN_DATA: data,
      },
    },
  );

  assert.match(stdout, /No task lists found/);
  const [set, ...others] = (await readdir(join(data, 'native'))).filter(
    (name) => !name.endsWith('.log'),
  );
  assert.deepEqual(others, []);
  assert.deepEqual(
    (await readdir(join(data, 'native', set ?? '', 'node_modules'))).toSorted(),
    ['@zukhruf'],
  );
});
