import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

import { cli } from './testing/cli.ts';

test('time prints a summary of the recorded runs and writes them as JSON', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');

  const timed = await cli(
    'time',
    ['--runs', '3', '--json', 'runs.json', '--', process.execPath, '-e', '0'],
    directory.path,
  );

  assert.equal(timed.exitCode, 0, timed.stderr);
  assert.match(
    timed.stdout,
    /^\| command \| runs \| median \| min \| max \| load average \|$/m,
  );
  assert.match(timed.stdout, /\| 3 \| [\d.]+ ms \| [\d.]+ ms \| [\d.]+ ms \| /);
  const json: unknown = JSON.parse(
    await readFile(join(directory.path, 'runs.json'), 'utf8'),
  );
  assert.partialDeepStrictEqual(json, {
    warmup: 1,
    runs: [{ run: 0 }, { run: 1 }, { run: 2 }],
  });
});

test('time fails when a run exits non-zero', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');

  const timed = await cli(
    'time',
    ['--', process.execPath, '-e', 'process.exit(3)'],
    directory.path,
  );

  assert.equal(timed.exitCode, 1);
  assert.match(timed.stderr, /ended with exit code 3/);
});
