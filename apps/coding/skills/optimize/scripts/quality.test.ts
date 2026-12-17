import assert from 'node:assert/strict';
import { copyFile, readFile, rm, writeFile } from 'node:fs/promises';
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
 * A reranker off | on | slow over 16 cases, q12 to q15 held out as the test
 * split. on ranks better: nDCG@10 up by 0.1 to 0.2 on each case, its latency
 * within ±2 ms of off. slow ranks 0.01 better than on and adds 40 ms to
 * each case.
 * Each call appends its values and its trial to calls.log.
 */
const reranker = (
  directory: string,
  rule = `{
  success: ['nDCG@10'],
  guardrails: [{ measure: 'latencyMs', margin: { absolute: 5 } }],
  secondaries: [],
}`,
  split = `{ test: ['q12', 'q13', 'q14', 'q15'] }`,
) => `import { appendFileSync } from 'node:fs';
${split === '' ? '' : `export const split = ${split};`}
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
  for (let i = 0; i < (trial.smoke ? 3 : 16); i += 1) {
    const id = 'q' + i;
    ndcg[id] = 0.4 + (i % 4) / 10 + (values.reranker === 'off' ? 0 : 0.1 + (i % 3) / 20) + (values.reranker === 'slow' ? 0.01 : 0);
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
    chosen: { winner: 'reranker=on', runnerUp: 'reranker=slow' },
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
export const split = { test: ['q7'] };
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
export const split = { test: ['q7'] };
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

test('a quality sweep of three configurations with no split is refused before any run, the smoke run too', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(experiment, reranker(directory.path, undefined, ''));

  const swept = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );
  const smoked = await cli(
    'sweep',
    [experiment, '--design', 'grid', '--smoke'],
    directory.path,
  );

  for (const refused of [swept, smoked]) {
    assert.equal(refused.exitCode, 1);
    assert.match(
      refused.stderr,
      /--design grid gives 3 configurations, and .*experiment\.ts exports no split: choosing the best of three or more on the cases you report favours the luckiest one\. Export split = \{ test: \[case ids\] \}/,
    );
  }
  await assert.rejects(calls(directory.path), { code: 'ENOENT' });
});

/** A reranker off | on over 8 cases, with no split. on ranks better by 0.1 on each case. */
const pair = `export const factors = {
  reranker: [
    { value: 'off', source: 'today' },
    { value: 'on', source: 'a paper' },
  ],
};
export const baseline = { reranker: 'off' };
export const measures = [{ name: 'recall', higherIsBetter: true }];
export const rule = { success: ['recall'], guardrails: [], secondaries: [] };
export async function measure(values: { reranker: string }) {
  const recall: Record<string, number> = {};
  for (let i = 0; i < 8; i += 1) recall['q' + i] = 0.5 + i / 50 + (values.reranker === 'on' ? 0.1 : 0);
  return { recall };
}
`;

test('two configurations under a rule fixed in advance need no split, and compare decides on every case', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(experiment, pair);

  const swept = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );

  assert.equal(swept.exitCode, 0, swept.stderr);
  const json = await compared(directory.path);
  assert.partialDeepStrictEqual(json, {
    decisions: [
      {
        change: 'reranker=on',
        decision: 'ship',
        measures: [{ paired: 8 }],
      },
    ],
  });
  assert.doesNotMatch(JSON.stringify(json), /"split"|"chosen"/);
});

test('--test on a sweep with no split is a usage error', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(experiment, pair);
  const swept = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );
  assert.equal(swept.exitCode, 0, swept.stderr);

  const run = await cli('compare', ['--test'], directory.path);

  assert.equal(run.exitCode, 2);
  assert.match(
    run.stderr,
    /^--test scores the test split, and .*sweep\.sqlite holds a sweep whose experiment exports no split\.\n\nUsage: /,
  );
});

/**
 * A ranker off | steady | lucky | flat over 16 cases, test0 to test7 held out
 * as the test split. steady ranks better on every case, by 0.1 to 0.14.
 * lucky ranks as off does on the dev cases and 0.5 better on each test case,
 * so over every case it would beat steady. flat ranks 0.05 worse everywhere.
 */
const ranker = `export const factors = {
  ranker: [
    { value: 'off', source: 'today' },
    { value: 'steady', source: 'a paper' },
    { value: 'lucky', source: 'a blog post' },
    { value: 'flat', source: 'another tool default' },
  ],
};
export const baseline = { ranker: 'off' };
export const measures = [{ name: 'nDCG@10', higherIsBetter: true }];
export const rule = { success: ['nDCG@10'], guardrails: [], secondaries: [] };
export const split = { test: ['test0', 'test1', 'test2', 'test3', 'test4', 'test5', 'test6', 'test7'] };
export async function measure(values: { ranker: string }) {
  const ndcg: Record<string, number> = {};
  for (const part of ['dev', 'test']) {
    for (let i = 0; i < 8; i += 1) {
      const gain =
        values.ranker === 'steady' ? 0.1 + (i % 3) / 50
        : values.ranker === 'lucky' && part === 'test' ? 0.5
        : values.ranker === 'flat' ? -0.05
        : 0;
      ndcg[part + i] = 0.3 + (i % 4) / 20 + gain;
    }
  }
  return { 'nDCG@10': ndcg };
}
`;

test('with a split, compare decides on the dev cases only, so a variant that wins only on test cases does not win', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(experiment, ranker);
  const swept = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );
  assert.equal(swept.exitCode, 0, swept.stderr);

  const run = await cli('compare', [], directory.path);

  assert.equal(run.exitCode, 0, run.stderr);
  assert.partialDeepStrictEqual(await compared(directory.path), {
    split: {
      dev: ['dev0', 'dev1', 'dev2', 'dev3', 'dev4', 'dev5', 'dev6', 'dev7'],
    },
    chosen: { winner: 'ranker=steady', runnerUp: 'ranker=lucky' },
    decisions: [
      {
        change: 'ranker=flat',
        decision: 'dont-ship',
        measures: [{ paired: 8, status: 'lost' }],
      },
      {
        change: 'ranker=lucky',
        decision: 'dont-ship',
        measures: [{ paired: 8, status: 'neutral' }],
      },
      {
        change: 'ranker=steady',
        decision: 'ship',
        measures: [{ paired: 8, status: 'won' }],
      },
    ],
  });
  assert.match(
    run.stdout,
    /^dev: decided on 8 dev cases; 8 test cases are held out\. dev winner: ranker=steady; runner-up: ranker=lucky\.$/m,
  );
  assert.match(
    run.stdout,
    /^next: compare --test scores the 8 test cases once, for ranker=steady and ranker=lucky\.$/m,
  );
  const page = await readFile(join(directory.path, 'sweep-report.md'), 'utf8');
  assert.match(page, /\| dev7 /);
  assert.doesNotMatch(page, /test0/);
});

test('--test scores the test cases once, for the dev winner and the runner-up, and a second --test is refused', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  await writeFile(experiment, ranker);
  const swept = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );
  assert.equal(swept.exitCode, 0, swept.stderr);

  const first = await cli(
    'compare',
    ['--test', '--json', 'test.json'],
    directory.path,
  );
  const second = await cli('compare', ['--test'], directory.path);
  const after = await cli('compare', [], directory.path);

  assert.equal(first.exitCode, 0, first.stderr);
  const json: unknown = JSON.parse(
    await readFile(join(directory.path, 'test.json'), 'utf8'),
  );
  assert.partialDeepStrictEqual(json, {
    chosen: { winner: 'ranker=steady', runnerUp: 'ranker=lucky' },
    testRead: { configurations: ['ranker=steady', 'ranker=lucky'] },
    decisions: [
      {
        change: 'ranker=lucky',
        decision: 'ship',
        measures: [{ paired: 8, status: 'won' }],
      },
      {
        change: 'ranker=steady',
        decision: 'ship',
        measures: [{ paired: 8, status: 'won' }],
      },
    ],
  });
  assert.doesNotMatch(JSON.stringify(json), /ranker=flat/);
  assert.match(
    first.stdout,
    /^test: 8 test cases, read once at \S+ for ranker=steady and ranker=lucky; the test split is now spent: the next decision needs fresh cases\.$/m,
  );
  assert.equal(second.exitCode, 1);
  assert.match(
    second.stderr,
    /^The test split is spent: it was read at \S+ for ranker=steady and ranker=lucky; the next decision needs fresh cases\.$/m,
  );
  assert.doesNotMatch(second.stdout, /\| configuration \|/);
  assert.equal(after.exitCode, 0, after.stderr);
  assert.match(
    after.stdout,
    /^test: the test split was read at \S+ for ranker=steady and ranker=lucky; it is spent: the next decision needs fresh cases\.$/m,
  );
});

test('--test on an unfinished sweep is refused and leaves the test split unread', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = join(directory.path, 'experiment.ts');
  const down = join(directory.path, 'down');
  await writeFile(down, '');
  await writeFile(
    experiment,
    `import { existsSync } from 'node:fs';
${ranker.replace(
  'export async function measure(values: { ranker: string }) {',
  `export async function measure(values: { ranker: string }) {
  if (values.ranker === 'flat' && existsSync(${JSON.stringify(down)})) throw new Error('flat is down');`,
)}`,
  );
  const stopped = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );
  assert.notEqual(stopped.exitCode, 0);

  const early = await cli('compare', ['--test'], directory.path);
  await rm(down);
  const resumed = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );
  const tested = await cli('compare', ['--test'], directory.path);

  assert.equal(early.exitCode, 1);
  assert.match(
    early.stderr,
    /^\d of 4 runs are in .*sweep\.sqlite: the sweep has not finished, and the test split is read once\. Finish the sweep, then run --test\.$/m,
  );
  assert.equal(resumed.exitCode, 0, resumed.stderr);
  assert.equal(tested.exitCode, 0, tested.stderr);
});

test('a sweep whose split changed since the database stored it is refused before any run', async () => {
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
    reranker(directory.path, undefined, `{ test: ['q11', 'q12', 'q13'] }`),
  );

  const refused = await cli(
    'sweep',
    [experiment, '--design', 'grid'],
    directory.path,
  );

  assert.equal(refused.exitCode, 1);
  assert.match(
    refused.stderr,
    /sweep\.sqlite holds a sweep with the split \{"test":\["q12","q13","q14","q15"\]\}, not the split \{"test":\["q11","q12","q13"\]\}: the cases held out are fixed before any score\./,
  );
  assert.equal((await calls(directory.path)).length, before);
});

test('the same split with its cases in another order resumes the sweep', async () => {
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
      undefined,
      `{ test: ['q15', 'q13', 'q14', 'q12'] }`,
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

void test.each(
  [
    {
      name: 'a split with no test case',
      split: `{ test: [] }`,
      exitCode: 2,
      stderr:
        /split must be \{ test: \[case ids\] \}, the cases held out of the choice: test names no case\./,
    },
    {
      name: 'a split that names a dev list',
      split: `{ dev: ['q0'] }`,
      exitCode: 2,
      stderr:
        /it has the keys dev\. Every case it does not name is a dev case\./,
    },
    {
      name: 'a split that names a dev list beside its test list',
      split: `{ test: ['q12'], dev: ['q0'] }`,
      exitCode: 2,
      stderr:
        /it has the keys test, dev\. Every case it does not name is a dev case\./,
    },
    {
      name: 'a split that names a case twice',
      split: `{ test: ['q12', 'q13', 'q12'] }`,
      exitCode: 2,
      stderr: /test names q12 twice\./,
    },
    {
      name: 'a split that holds out a case measure never scored',
      split: `{ test: ['q12', 'q99'] }`,
      exitCode: 1,
      stderr:
        /The split holds out q99, which measure did not score; it scored q0, q1, /,
    },
    {
      name: 'a split that holds out every case',
      split: `{ test: [${Array.from({ length: 16 }, (_, i) => `'q${i}'`).join(', ')}] }`,
      exitCode: 1,
      stderr:
        /The split holds out every case measure scored, so no dev case is left to choose on\./,
    },
  ],
  ({ name, split, exitCode, stderr }) =>
    test(`${name} is refused before any run commits`, async () => {
      await using directory = await new TemporaryFiles().directory('quality-');
      const experiment = join(directory.path, 'experiment.ts');
      await writeFile(experiment, reranker(directory.path, undefined, split));

      const run = await cli(
        'sweep',
        [experiment, '--design', 'grid'],
        directory.path,
      );
      const compare = await cli('compare', [], directory.path);

      assert.equal(run.exitCode, exitCode);
      assert.match(run.stderr, stderr);
      assert.notEqual(compare.exitCode, 0);
      assert.doesNotMatch(compare.stdout, /\| configuration \|/);
    }),
);

test('a timing experiment that exports a split is a usage error', async () => {
  await using directory = await new TemporaryFiles().directory('quality-');
  const experiment = await writeToy(directory.path);
  await writeFile(
    experiment,
    `${await readFile(experiment, 'utf8')}\nexport const split = { test: ['q0'] };\n`,
  );

  const run = await cli('sweep', [experiment], directory.path);

  assert.equal(run.exitCode, 2);
  assert.match(
    run.stderr,
    /experiment\.ts: split holds out cases of a quality experiment; a timing experiment has no cases\./,
  );
});
