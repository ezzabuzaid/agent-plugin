import assert from 'node:assert/strict';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';

import { cli, writeToy } from './testing/cli.ts';

async function compared(directory: string): Promise<unknown> {
  const run = await cli('compare', ['--json', 'compare.json'], directory);
  assert.equal(run.exitCode, 0, run.stderr);
  return JSON.parse(await readFile(join(directory, 'compare.json'), 'utf8'));
}

async function calls(directory: string): Promise<string[]> {
  const log = await readFile(join(directory, 'calls.log'), 'utf8');
  return log.split('\n').filter(Boolean);
}

/**
 * A reranker off | on | slow over 12 cases. on ranks better: nDCG@10 up by
 * 0.1 to 0.2 on each case, its latency within ±2 ms of off. slow ranks as on
 * does and adds 40 ms to each case. Each call appends its values and its
 * trial to calls.log.
 */
const reranker = (
  directory: string,
  rule = `{
  success: ['nDCG@10'],
  guardrails: [{ measure: 'latencyMs', margin: { absolute: 5 } }],
  secondaries: [],
}`,
) => `import { appendFileSync } from 'node:fs';
export const factors = {
  reranker: [
    { value: 'off', source: 'today' },
    { value: 'on', source: 'a paper' },
    { value: 'slow', source: 'a bigger model' },
  ],
};
export const baseline = { reranker: 'off' };
export const measures = [
  { name: 'nDCG@10', higherIsBetter: true },
  { name: 'latencyMs', higherIsBetter: false },
];
export const rule = ${rule};
export async function measure(values: { reranker: string }, signal: AbortSignal, trial: { smoke: boolean }) {
  appendFileSync(${JSON.stringify(join(directory, 'calls.log'))}, JSON.stringify({ ...values, ...trial }) + '\\n');
  const ndcg: Record<string, number> = {};
  const latency: Record<string, number> = {};
  for (let i = 0; i < (trial.smoke ? 3 : 12); i += 1) {
    const id = 'q' + i;
    ndcg[id] = 0.4 + (i % 4) / 10 + (values.reranker === 'off' ? 0 : 0.1 + (i % 3) / 20);
    latency[id] = 100 + i + (values.reranker === 'on' ? ((i * 7) % 5) - 2 : 0) + (values.reranker === 'slow' ? 40 : 0);
  }
  return { 'nDCG@10': ndcg, latencyMs: latency };
}
`;

test('a variant that ranks better ships, and one that breaches a guardrail beyond its margin does not', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(experiment, reranker(directory.path));

  const swept = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );

  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.partialDeepStrictEqual(await compared(directory.path), {
    kind: 'quality',
    decisions: [
      {
        change: 'reranker=on',
        decision: 'ship',
        measures: [
          { measure: 'nDCG@10', status: 'won' },
          { measure: 'latencyMs', status: 'safe' },
        ],
      },
      {
        change: 'reranker=slow',
        decision: 'dont-ship',
        measures: [
          { measure: 'nDCG@10', status: 'won' },
          { measure: 'latencyMs', status: 'lost' },
        ],
      },
    ],
    verdicts: [
      { change: 'reranker=on', primary: { result: 'better' } },
      { change: 'reranker=slow', primary: { result: 'better' } },
    ],
  });
  const printed = await cli('compare', [], directory.path);
  assert.match(
    printed.stdout,
    /^\| reranker=on \| 1 \| \+[\d.]+ won \| .* safe \| ship \|$/m,
  );
  assert.match(
    printed.stdout,
    /^\| reranker=slow \| 1 \| .* lost \| dont-ship \|$/m,
  );
  assert.doesNotMatch(printed.stdout, /WRONG ANSWER/);
});

test('the replicates of a case are averaged, so a decision pairs each case once', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(experiment, reranker(directory.path));

  const swept = await cli(
    'sweep',
    [experiment, '--design', 'grid', '--replicates', '3'],
    directory.path,
  );

  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.partialDeepStrictEqual(await compared(directory.path), {
    decisions: [
      { measures: [{ paired: 12 }, { paired: 12 }] },
      { measures: [{ paired: 12 }, { paired: 12 }] },
    ],
  });
});

test('a sweep whose rule changed since the database stored it is refused before any run', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(experiment, reranker(directory.path));
  const first = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );
  assert.equal(first.exitCode, 0, first.stderr);
  const before = (await calls(directory.path)).length;
  await writeFile(
    experiment,
    reranker(
      directory.path,
      `{
  success: ['nDCG@10'],
  guardrails: [{ measure: 'latencyMs', margin: { absolute: 50 } }],
  secondaries: [],
}`,
    ),
  );

  const refused = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );

  assert.equal(refused.exitCode, 1);
  assert.match(
    refused.stderr,
    /sweep\.sqlite holds a sweep decided by the rule .*"absolute":5.*, not .*"absolute":50.*: the decision is fixed before any score\./,
  );
  assert.equal((await calls(directory.path)).length, before);
});

test('the same rule with its keys in another order resumes the sweep', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(experiment, reranker(directory.path));
  const first = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );
  assert.equal(first.exitCode, 0, first.stderr);
  await writeFile(
    experiment,
    reranker(
      directory.path,
      `{
  secondaries: [],
  guardrails: [{ margin: { absolute: 5 }, measure: 'latencyMs' }],
  success: ['nDCG@10'],
}`,
    ),
  );

  const resumed = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );

  assert.equal(resumed.exitCode, 0, resumed.stderr);
  assert.match(resumed.stdout, /3 runs, 3 done/);
});

test('a smoke run measures each configuration once with the smoke flag, and compare never reads it', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(experiment, reranker(directory.path));

  const smoked = await cli(
    'sweep',
    [experiment, '--design', 'grid', '--smoke'],
    directory.path,
  );
  const beforeSweep = await cli('compare', [], directory.path);
  const swept = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );

  assert.equal(smoked.exitCode, 0, smoked.stderr);
  assert.match(smoked.stdout, /^smoke reranker=on: 3 cases, /m);
  assert.equal(beforeSweep.exitCode, 1);
  assert.match(beforeSweep.stderr, /holds no sweep yet/);
  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.deepEqual(
    (await calls(directory.path)).toSorted(),
    [true, false]
      .flatMap((smoke) =>
        ['off', 'on', 'slow'].map((reranker) =>
          JSON.stringify({ reranker, smoke }),
        ),
      )
      .toSorted(),
  );
  assert.partialDeepStrictEqual(await compared(directory.path), {
    decisions: [{ measures: [{ paired: 12 }] }, { measures: [{ paired: 12 }] }],
  });
});

test('a configuration that scores other cases than the first run is refused before its commit', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(
    experiment,
    `export const factors = {
  reranker: [
    { value: 'off', source: 'today' },
    { value: 'on', source: 'a paper' },
  ],
};
export const baseline = { reranker: 'off' };
export const measures = [{ name: 'recall', higherIsBetter: true }];
export const rule = { success: ['recall'], guardrails: [], secondaries: [] };
export async function measure(values: { reranker: string }) {
  return values.reranker === 'on'
    ? { recall: { q1: 1 } }
    : { recall: { q1: 0, q2: 0 } };
}
`,
  );

  const swept = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );
  const compare = await cli('compare', [], directory.path);

  assert.equal(swept.exitCode, 1);
  assert.match(
    swept.stderr,
    /scored the cases q1, not the cases of the first run, q1, q2: every configuration scores the same cases/,
  );
  assert.match(compare.stderr, /holds no run of a variant yet/);
});

test('the best configuration at the largest value that ran of a range is flagged, though the range goes further', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(
    experiment,
    `export const factors = {
  chunk: { type: 'int', low: 1, high: 100, source: 'a chunker doc' },
};
export const baseline = { chunk: 16 };
export const measures = [{ name: 'recall', higherIsBetter: true }];
export const rule = { success: ['recall'], guardrails: [], secondaries: [] };
export async function measure(values: { chunk: number }) {
  const recall: Record<string, number> = {};
  for (let i = 0; i < 8; i += 1) recall['q' + i] = values.chunk / 100 + i / 50;
  return { recall };
}
`,
  );

  const swept = await cli(
    'sweep',
    [experiment, '--design', 'neighbourhood'],
    directory.path,
  );

  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.partialDeepStrictEqual(await compared(directory.path), {
    edges: [{ factor: 'chunk', value: 17, side: 'largest', next: 18 }],
  });
  const printed = await cli('compare', [], directory.path);
  assert.match(
    printed.stdout,
    /^edge: the best configuration, chunk=17, has chunk=17, the largest chunk that ran; next to try: chunk=18\.$/m,
  );
});

test('a timing sweep flags its best configuration at the smallest value of a numeric factor', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = await writeToy(directory.path);

  const swept = await cli(
    'sweep',
    [experiment, '--design', 'neighbourhood'],
    directory.path,
  );

  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.partialDeepStrictEqual(await compared(directory.path), {
    edges: [
      {
        factor: 'batch',
        configuration: 'cache=on',
        value: 1,
        side: 'smallest',
      },
    ],
  });
});

test('a best configuration at the smallest of whole-number levels gets a whole next value above 0, or none', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(
    experiment,
    `export const factors = {
  batch: [
    { value: 1, source: 'one at a time' },
    { value: 8, source: 'a doc' },
    { value: 64, source: 'the server max' },
  ],
  workers: [
    { value: 2, source: 'today' },
    { value: 4, source: 'cores' },
  ],
};
export const baseline = { batch: 8, workers: 2 };
export const measures = [{ name: 'recall', higherIsBetter: true }];
export const rule = { success: ['recall'], guardrails: [], secondaries: [] };
export async function measure(values: { batch: number; workers: number }) {
  const recall: Record<string, number> = {};
  for (let i = 0; i < 8; i += 1) recall['q' + i] = 1 / values.batch + values.workers / 10 + i / 50;
  return { recall };
}
`,
  );

  const swept = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );

  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.partialDeepStrictEqual(await compared(directory.path), {
    edges: [
      { factor: 'batch', value: 1, side: 'smallest', declared: 'none' },
      { factor: 'workers', value: 4, side: 'largest', next: 8 },
    ],
  });
  const printed = await cli('compare', [], directory.path);
  assert.doesNotMatch(printed.stdout, /next to try: batch=0/);
  assert.match(
    printed.stdout,
    /^edge: the best configuration, batch=1 workers=4, has batch=1, the smallest batch that ran; no whole number above 0 lies below it\.$/m,
  );
});

test('compare writes a report page with the score of each case beside the database', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(experiment, reranker(directory.path));
  const swept = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );
  assert.equal(swept.exitCode, 0, swept.stderr);

  const run = await cli('compare', [], directory.path);

  assert.equal(run.exitCode, 0, run.stderr);
  assert.match(
    run.stdout,
    /^report: .*sweep-report\.html and .*sweep-report\.md$/m,
  );
  const markdown = await readFile(
    join(directory.path, 'sweep-report.md'),
    'utf8',
  );
  const html = await readFile(
    join(directory.path, 'sweep-report.html'),
    'utf8',
  );
  assert.match(markdown, /^\| q11 +\| 0\.700 +\| 0\.900 +\|/m);
  assert.match(html, /reranker=slow/);
});

test('the quality template in assets/ sweeps and compares end to end with no package beside it', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await copyFile(
    fileURLToPath(new URL('../assets/quality-experiment.ts', import.meta.url)),
    experiment,
  );

  const smoked = await cli('sweep', [experiment, '--smoke'], directory.path);
  const swept = await cli('sweep', [experiment], directory.path);
  const run = await cli('compare', [], directory.path);

  assert.equal(smoked.exitCode, 0, smoked.stderr);
  assert.equal(swept.exitCode, 0, swept.stderr);
  assert.equal(run.exitCode, 0, run.stderr);
  assert.match(
    run.stdout,
    /^\| configuration \| n \| recall \| hits \| decision \|$/m,
  );
});
