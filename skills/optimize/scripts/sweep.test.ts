import assert from 'node:assert/strict';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';
import { open } from '@zukhruf/sqlite-open';

import { cli, command, writeToy } from './testing/cli.ts';

async function compared(directory: string): Promise<unknown> {
  const run = await cli('compare', ['--json', 'compare.json'], directory);
  assert.equal(run.exitCode, 0, run.stderr);
  return JSON.parse(await readFile(join(directory, 'compare.json'), 'utf8'));
}

async function callCount(directory: string): Promise<number> {
  const log = await readFile(join(directory, 'calls.log'), 'utf8');
  return log.split('\n').filter(Boolean).length;
}

function responses(directory: string) {
  using database = open(join(directory, 'sweep.sqlite'), { readOnly: true });
  return {
    ...database
      .prepare(
        'SELECT count(*) AS n, count(DISTINCT run) AS runs FROM responses',
      )
      .get(),
  };
}

test('a screen of the toy gives a gain, a loss and noise against the baseline', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = await writeToy(directory.path);

  const swept = await cli('sweep', [experiment], directory.path);

  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.match(swept.stdout, /done: 40 runs in .*sweep\.sqlite/);
  assert.partialDeepStrictEqual(await compared(directory.path), {
    rows: [
      { label: 'baseline', kind: 'baseline' },
      { label: 'batch=64', verdict: 'loss' },
      { label: 'batch=8', verdict: 'noise' },
      { label: 'cache=on', verdict: 'gain' },
    ],
    notes: [],
  });
});

test('a variant whose output differs from the baseline is a WRONG ANSWER', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = await writeToy(directory.path, { wrongAt: 64 });

  const swept = await cli('sweep', [experiment], directory.path);

  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.partialDeepStrictEqual(await compared(directory.path), {
    rows: [
      { label: 'baseline' },
      { label: 'batch=64', verdict: 'WRONG ANSWER' },
      { label: 'batch=8', verdict: 'noise' },
      { label: 'cache=on', verdict: 'gain' },
    ],
  });
});

test('with too few replicates a variant within the noise is underpowered', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = await writeToy(directory.path);

  const swept = await cli(
    'sweep',
    [experiment, '--replicates', '3'],
    directory.path,
  );

  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.partialDeepStrictEqual(await compared(directory.path), {
    rows: [
      { label: 'baseline' },
      { label: 'batch=64' },
      { label: 'batch=8', verdict: 'underpowered' },
      { label: 'cache=on' },
    ],
  });
});

void test.each(
  [
    { replicates: 10, verdict: 'gain', smallestP: 2 / 2 ** 10 },
    { replicates: 3, verdict: 'underpowered', smallestP: 2 / 2 ** 3 },
  ] as const,
  ({ replicates, verdict, smallestP }) =>
    test(`a steady 3x speed-up over ${String(replicates)} replicates is ${verdict}`, async () => {
      await using directory = await new TemporaryFiles().directory('ibe-');
      const experiment = join(directory.path, 'experiment.ts');
      await writeFile(
        experiment,
        `export const factors = {
  speed: [
    { value: 'slow', source: 'today' },
    { value: 'fast', source: 'a profile line' },
  ],
};
export const baseline = { speed: 'slow' };
let calls = 0;
export async function measure(values: { speed: string }) {
  calls += 1;
  const jitter = (((calls * 7919) % 13) - 6) / 6000;
  return {
    value: (values.speed === 'fast' ? 100 : 300) * (1 + jitter),
    output: 'rows: 42',
  };
}
`,
      );

      const swept = await cli(
        'sweep',
        [experiment, '--replicates', String(replicates)],
        directory.path,
      );

      assert.equal(swept.exitCode, 0, swept.stderr);
      assert.partialDeepStrictEqual(await compared(directory.path), {
        rows: [
          { label: 'baseline' },
          { label: 'speed=fast', verdict, test: { smallestP } },
        ],
      });
    }),
);

test('higher-is-better turns a lower response into a loss', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = await writeToy(directory.path);
  const swept = await cli('sweep', [experiment], directory.path);
  assert.equal(swept.exitCode, 0, swept.stderr);

  const run = await cli('compare', ['--higher-is-better'], directory.path);

  assert.equal(run.exitCode, 0, run.stderr);
  assert.match(run.stdout, /^\| cache=on \|.*\| loss \|$/m);
  assert.match(run.stdout, /^\| batch=64 \|.*\| gain \|$/m);
});

test('one replicate gives a ratio CI and no verdict, and says why', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = await writeToy(directory.path);

  const swept = await cli(
    'sweep',
    [experiment, '--design', 'grid', '--replicates', '1'],
    directory.path,
  );
  const run = await cli('compare', [], directory.path);

  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.equal(run.exitCode, 0, run.stderr);
  assert.match(run.stdout, /^\| cache=on batch=64 \| 1 \|.*\| unpaired \|$/m);
  assert.match(run.stdout, /no pairing unit/);
});

test('a stopped sweep resumes without running its committed runs again', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = await writeToy(directory.path, { delayMs: 50 });
  {
    await using started = await command(
      'sweep',
      [experiment],
      directory.path,
    ).start({ stderr: 'ignore', ready: { line: /^run 5\/40 / } });
    started.signal('SIGINT');
    assert.deepEqual(await started.ended, { signal: 'SIGINT' });
  }
  const { n: committed } = responses(directory.path);
  const callsBefore = await callCount(directory.path);

  const resumed = await cli('sweep', [experiment], directory.path);

  assert.equal(resumed.exitCode, 0, resumed.stderr);
  assert.equal(typeof committed, 'number');
  assert.ok(Number(committed) >= 5 && Number(committed) < 40);
  assert.match(resumed.stdout, new RegExp(`40 runs, ${committed} done`));
  assert.equal(
    (await callCount(directory.path)) - callsBefore,
    1 + 40 - Number(committed),
    'one warm-up and each run that was not committed',
  );
  assert.deepEqual(responses(directory.path), { n: 40, runs: 40 });
});

test('a sweep with other options than the database holds is refused', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = await writeToy(directory.path);
  const first = await cli(
    'sweep',
    [experiment, '--replicates', '2'],
    directory.path,
  );
  assert.equal(first.exitCode, 0, first.stderr);
  const callsBefore = await callCount(directory.path);

  const refused = await cli(
    'sweep',
    [experiment, '--replicates', '2', '--seed', '7'],
    directory.path,
  );

  assert.equal(refused.exitCode, 1);
  assert.match(
    refused.stderr,
    /holds the sweep --design screen --seed 1 --replicates 2, not --design screen --seed 7 --replicates 2/,
  );
  assert.equal(await callCount(directory.path), callsBefore);
});

test('the template in assets/ sweeps end to end with no package beside it', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = join(directory.path, 'experiment.ts');
  await copyFile(
    fileURLToPath(new URL('../assets/experiment.ts', import.meta.url)),
    experiment,
  );

  const swept = await cli(
    'sweep',
    [experiment, '--replicates', '2'],
    directory.path,
  );

  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.match(swept.stdout, /done: 6 runs in .*sweep\.sqlite/);
  assert.match(swept.stdout, /^run \d\/6 replicate \d threadpool=16: \d/m);
});

test('an invalid declaration is refused with the SearchSpaceError text', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(
    experiment,
    `export const factors = { cache: [{ value: 'off' }] };
export const baseline = { cache: 'off' };
export async function measure() {
  return { value: 1, output: '' };
}
`,
  );

  const swept = await cli('sweep', [experiment], directory.path);

  assert.equal(swept.exitCode, 2);
  assert.match(
    swept.stderr,
    /experiment\.ts: The level "off" of the factor "cache" has no source; each level names why it is in the space\./,
  );
});
