import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

import { staleFiles } from '@agent-plugin/coding-bundle';

import { options } from '../build.ts';

const run = promisify(execFile);

// The project as the plugin cache holds it: the bundle and the explorer page, no node_modules.
async function cachedProject(root: string): Promise<string> {
  const project = join(root, 'plugin/cli/explore-agents-md');
  await cp(new URL('../dist', import.meta.url), join(project, 'dist'), {
    recursive: true,
  });
  await cp(
    new URL('explorer.html', import.meta.url),
    join(project, 'src/explorer.html'),
  );
  return join(project, 'dist/cli.mjs');
}

test('the committed bundle is what build.ts makes of the source', async () => {
  assert.deepEqual(
    await staleFiles(options),
    [],
    'dist is stale: run npx nx run explore-agents-md:build',
  );
});

test('the bundle runs from the plugin with no node_modules and lists the folders under a root', async () => {
  await using root = await new TemporaryFiles().directory('explore-bundle-', {
    files: { 'tree/repo/AGENTS.md': '# Agents\n' },
  });
  const cli = await cachedProject(root.path);

  const { stdout } = await run(process.execPath, [
    cli,
    '--json',
    '--root',
    join(root.path, 'tree'),
  ]);

  assert.deepEqual(
    JSON.parse(stdout).map(({ path }: { path: string }) => path),
    [join(root.path, 'tree/repo')],
  );
});

test('serve from the bundle answers with the explorer page', async () => {
  await using root = await new TemporaryFiles().directory('explore-bundle-');
  const cli = await cachedProject(root.path);
  const server = spawn(process.execPath, [cli, 'serve', '--root', root.path], {
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    const [first] = await once(server.stdout, 'data');
    const url = /http:\/\/localhost:\d+/.exec(String(first))?.[0];
    assert.ok(url, String(first));

    const response = await fetch(url);

    assert.equal(response.status, 200);
    assert.match(await response.text(), /<html/i);
  } finally {
    server.kill();
  }
});
