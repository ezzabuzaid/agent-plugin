import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';
import z from 'zod';

import { serving } from '../testing/serving.ts';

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

test('the bundle runs from the plugin with no node_modules and lists the folders under a root', async () => {
  await using root = await new TemporaryFiles().directory('explore-bundle-', {
    files: { 'tree/repo/AGENTS.md': '# Agents\n' },
  });
  const cli = await cachedProject(root.path);

  const stdout = execFileSync(
    process.execPath,
    [cli, '--json', '--root', join(root.path, 'tree')],
    { encoding: 'utf8' },
  );

  const folders = z
    .array(z.looseObject({ path: z.string() }))
    .parse(JSON.parse(stdout));
  assert.deepEqual(
    folders.map(({ path }) => path),
    [join(root.path, 'tree/repo')],
  );
});

test('serve from the bundle answers with the explorer page', async () => {
  await using root = await new TemporaryFiles().directory('explore-bundle-');
  const cli = await cachedProject(root.path);
  await using server = await serving({ cli, home: root.path, cwd: root.path });

  const response = await fetch(server.url);

  assert.equal(response.status, 200);
  assert.match(await response.text(), /<html/i);
});
