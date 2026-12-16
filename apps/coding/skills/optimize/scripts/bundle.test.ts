import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, cp, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

import { staleFiles } from '@agent-plugin/coding-bundle';

import { options } from '../build.ts';
import { writeToy } from './testing/cli.ts';

const run = promisify(execFile);

test('the committed bundle is what build.ts makes of the source', async () => {
  assert.deepEqual(
    await staleFiles(options),
    [],
    'scripts/dist is stale: run npm run build',
  );
});

test('the bundles run alone, with no node_modules above them, as the plugin installs them', async () => {
  await using plugin = await new TemporaryFiles().directory('optimize-');
  const dist = join(plugin.path, 'dist');
  await cp(new URL('dist', import.meta.url), dist, { recursive: true });
  const work = join(plugin.path, 'work');
  await mkdir(work);
  const experiment = await writeToy(work);
  const script = (name: string) => join(dist, `${name}.mjs`);

  const timed = await run(
    process.execPath,
    [script('time'), '--runs', '2', '--', process.execPath, '-e', '0'],
    { cwd: work },
  );
  const swept = await run(
    process.execPath,
    [script('sweep'), experiment, '--replicates', '2'],
    { cwd: work },
  );
  await run(process.execPath, [script('compare'), '--json', 'compare.json'], {
    cwd: work,
  });

  assert.match(timed.stdout, /\| 2 \| [\d.]+ ms \|/);
  const next = /^next: node (\S+) --db /m.exec(swept.stdout)?.[1];
  assert.equal(next, script('compare'));
  await access(next);
  assert.partialDeepStrictEqual(
    JSON.parse(await readFile(join(work, 'compare.json'), 'utf8')),
    { rows: [{ label: 'baseline', kind: 'baseline' }] },
  );
});
