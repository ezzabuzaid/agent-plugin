import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

import { CACHE_HOME } from '../model-cache.ts';

const run = promisify(execFile);
const cli = join(import.meta.dirname, '..', 'cli.ts');

test('recall with the reranker prints its results as JSON and exits 0', async () => {
  await using home = await new TemporaryFiles().directory('memory-recall-');
  const memoryDir = join(
    home.path,
    '.claude',
    'projects',
    '-Users-someone-Desktop-app',
    'memory',
  );
  await mkdir(memoryDir, { recursive: true });
  await writeFile(
    join(memoryDir, 'feedback_triage_before_fix.md'),
    '---\nname: triage-before-fix\ndescription: triage a bug before fixing it\ntype: feedback\n---\nReproduce and measure impact before you fix.\n',
  );
  await writeFile(
    join(memoryDir, 'reference_soup.md'),
    '---\nname: pumpkin-soup\ndescription: a soup recipe\ntype: reference\n---\nPumpkin soup with ginger.\n',
  );

  const { stdout } = await run(
    process.execPath,
    [cli, 'recall', 'triage a bug before fixing it', '--json'],
    // The temporary HOME would move ~/.cache too; the models stay in the shared cache.
    { env: { ...process.env, HOME: home.path, XDG_CACHE_HOME: CACHE_HOME } },
  );

  const results = JSON.parse(stdout);
  assert.match(JSON.stringify(results[0]), /feedback_triage_before_fix/);
});
