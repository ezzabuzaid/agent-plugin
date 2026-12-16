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

/** Three two-level factors; index=on cuts the response by 20, cache and journal change nothing. */
const oneFactorMatters = `export const factors = {
  index: [
    { value: 'off', source: 'today' },
    { value: 'on', source: 'a plan line' },
  ],
  cache: [
    { value: 'off', source: 'today' },
    { value: 'on', source: 'a doc line' },
  ],
  journal: [
    { value: 'delete', source: 'today' },
    { value: 'wal', source: 'a doc line' },
  ],
};
export const baseline = { index: 'off', cache: 'off', journal: 'delete' };
let calls = 0;
export async function measure(values: { index: string }) {
  calls += 1;
  const jitter = (((calls * 7919) % 13) - 6) / 3;
  return { value: (values.index === 'on' ? 80 : 100) + jitter, output: 'rows: 42' };
}
`;

test('a screening sweep shows the one factor that matters and the two that are noise', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(experiment, oneFactorMatters);

  const swept = await cli(
    'sweep',
    [experiment, '--replicates', '3'],
    directory.path,
  );

  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.match(swept.stdout, /^sweep screening, seed 1, 3 replicates:/);
  const matters = { verdict: 'matters' };
  const noise = { verdict: 'noise' };
  assert.partialDeepStrictEqual(await compared(directory.path), {
    design: 'screening',
    mainEffects: [
      {
        branch: {},
        factors: [
          { name: 'index', levels: [matters, matters] },
          { name: 'cache', levels: [noise, noise] },
          { name: 'journal', levels: [noise, noise] },
        ],
      },
    ],
  });
  const printed = await cli('compare', [], directory.path);
  assert.match(
    printed.stdout,
    /^Main effects \(mean [\d.]+, residual df \d+\):$/m,
  );
  assert.match(
    printed.stdout,
    /^\| index \| on \| -[\d.]+ \| .* \| matters \|$/m,
  );
});

test('main effects that the runs cannot fit leave a note and the per-variant table', async () => {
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
export async function measure(values: { speed: string }) {
  return { value: values.speed === 'fast' ? 100 : 300, output: 'rows: 42' };
}
`,
  );

  const swept = await cli(
    'sweep',
    [experiment, '--replicates', '1'],
    directory.path,
  );

  assert.equal(swept.exitCode, 0, swept.stderr);
  const report = await compared(directory.path);
  assert.partialDeepStrictEqual(report, {
    design: 'screening',
    rows: [{ label: 'baseline' }, { label: 'speed=fast', verdict: 'unpaired' }],
  });
  assert.ok(
    typeof report === 'object' && report !== null && !('mainEffects' in report),
  );
  assert.match(JSON.stringify(report), /No main effects: /);
});

test('a neighbourhood sweep changes one factor of the baseline at a time: a gain, a loss and noise', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = await writeToy(directory.path);

  const swept = await cli(
    'sweep',
    [experiment, '--design', 'neighbourhood'],
    directory.path,
  );

  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.match(swept.stdout, /done: 40 runs in .*sweep\.sqlite/);
  const report = await compared(directory.path);
  assert.partialDeepStrictEqual(report, {
    design: 'neighbourhood',
    rows: [
      { label: 'baseline', kind: 'baseline' },
      { label: 'batch=64', verdict: 'loss' },
      { label: 'batch=8', verdict: 'noise' },
      { label: 'cache=on', verdict: 'gain' },
    ],
    notes: [],
  });
  assert.ok(
    typeof report === 'object' && report !== null && !('mainEffects' in report),
    'main effects come only from a screening sweep',
  );
});

test('bans that leave a main effect inestimable refuse a screening sweep with the package reason', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(
    experiment,
    `export const factors = {
  cache: [
    { value: 'off', source: 'today' },
    { value: 'on', source: 'a doc line' },
  ],
  warm: [
    { value: 'no', source: 'today' },
    { value: 'yes', source: 'a doc line' },
  ],
};
export const bans = [
  { when: { cache: ['off'], warm: ['yes'] }, source: 'nothing to warm' },
  { when: { cache: ['on'], warm: ['no'] }, source: 'a cache is always warmed' },
];
export const baseline = { cache: 'off', warm: 'no' };
export async function measure() {
  return { value: 1, output: '' };
}
`,
  );

  const swept = await cli('sweep', [experiment], directory.path);

  assert.equal(swept.exitCode, 2);
  assert.match(
    swept.stderr,
    /^--design screening: The bans "nothing to warm", "a cache is always warmed" leave the main effects of "cache", "warm" inestimable/,
  );
});

test('a database of an earlier sweep version is refused by sweep and compare', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = await writeToy(directory.path);
  {
    using database = open(join(directory.path, 'sweep.sqlite'));
    database.exec(`
      CREATE TABLE meta (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        design TEXT NOT NULL,
        seed INTEGER NOT NULL,
        replicates INTEGER NOT NULL,
        baseline TEXT NOT NULL,
        baseline_values TEXT NOT NULL,
        oracle TEXT NOT NULL,
        runs INTEGER NOT NULL,
        fingerprint TEXT NOT NULL
      ) STRICT;
      INSERT INTO meta VALUES (1, 'screen', 1, 10, 'b', '{"cache":"off","batch":1}', 'o', 40, 'f');
    `);
  }

  const swept = await cli('sweep', [experiment], directory.path);
  const compare = await cli('compare', [], directory.path);

  for (const refused of [swept, compare]) {
    assert.equal(refused.exitCode, 1);
    assert.match(
      refused.stderr,
      /sweep\.sqlite holds a sweep of an earlier version of this skill, .* Start a new --db\./,
    );
  }
  await assert.rejects(readFile(join(directory.path, 'calls.log')), {
    code: 'ENOENT',
  });
});

test('a variant whose output differs from the baseline is a WRONG ANSWER', async () => {
  await using directory = await new TemporaryFiles().directory('ibe-');
  const experiment = await writeToy(directory.path, { wrongAt: 64 });

  const swept = await cli('sweep', [experiment], directory.path);

  assert.equal(swept.exitCode, 0, swept.stderr);
  const report = await compared(directory.path);
  assert.partialDeepStrictEqual(report, {
    rows: [
      { label: 'baseline' },
      { label: 'batch=64', verdict: 'WRONG ANSWER' },
      { label: 'batch=8', verdict: 'noise' },
      { label: 'cache=on', verdict: 'gain' },
    ],
  });
  assert.ok(
    typeof report === 'object' && report !== null && !('mainEffects' in report),
  );
  assert.match(
    JSON.stringify(report),
    /give a WRONG ANSWER; fix what breaks the oracle/,
  );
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
    ).start({ stderr: 'ignore', ready: { line: /^run 5\/60 / } });
    started.signal('SIGINT');
    assert.deepEqual(await started.ended, { signal: 'SIGINT' });
  }
  const { n: committed } = responses(directory.path);
  const callsBefore = await callCount(directory.path);

  const resumed = await cli('sweep', [experiment], directory.path);

  assert.equal(resumed.exitCode, 0, resumed.stderr);
  assert.equal(typeof committed, 'number');
  assert.ok(Number(committed) >= 5 && Number(committed) < 60);
  assert.match(resumed.stdout, new RegExp(`60 runs, ${committed} done`));
  assert.equal(
    (await callCount(directory.path)) - callsBefore,
    1 + 60 - Number(committed),
    'one warm-up and each run that was not committed',
  );
  assert.deepEqual(responses(directory.path), { n: 60, runs: 60 });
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
    /holds the sweep --design screening --seed 1 --replicates 2, not --design screening --seed 7 --replicates 2/,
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
  assert.match(swept.stdout, /done: 8 runs in .*sweep\.sqlite/);
  assert.match(swept.stdout, /^run \d\/8 replicate \d threadpool=16: \d/m);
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
