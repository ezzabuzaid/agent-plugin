import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';

import { runToEnd } from '../src/testing/run.ts';

const script = join(import.meta.dirname, 'review.ts');
const endpoint = {
  baseUrl: 'http://host.microsandbox.internal:1',
  model: 'local',
};
const runRecord = (arm: string) => ({
  n: 1,
  arm,
  slug: 'eval-1',
  seconds: 60,
  result: {
    subtype: 'success',
    result: 'done',
    session_id: 'session',
    num_turns: 1,
    total_cost_usd: 1,
    is_error: false,
  },
  reportPath: '/report.md',
  refusals: [],
});
const score = { bugs: [{ found: true }], other_findings: [] };

// The table step reads the config, the key, the run records and the verdicts, and calls no model.
async function table(
  folder: string,
  files: { arm?: Record<string, unknown>; record?: Record<string, unknown> },
) {
  const out = join(folder, 'out');
  const config = join(folder, 'config.json');
  const contents: [path: string, value: unknown][] = [
    [join(folder, '.claude/settings.json'), {}],
    [
      config,
      {
        key: join(folder, 'key.jsonl'),
        out,
        arms: [
          { name: 'a', plugin: '/plugin', ...files.arm },
          { name: 'b', plugin: '/plugin' },
        ],
      },
    ],
    [
      join(folder, 'key.jsonl'),
      {
        n: 1,
        kind: 'mined',
        repo: '/repo',
        summary: 'a change',
        bugs: [
          {
            id: 'bug',
            file: 'a.ts',
            line: 1,
            defect: 'wrong',
            failure_scenario: 'fails',
          },
        ],
      },
    ],
    [join(out, 'runs/1-a.json'), { ...runRecord('a'), ...files.record }],
    [join(out, 'runs/1-b.json'), runRecord('b')],
    [
      join(out, 'judged/1.json'),
      {
        X: 'a',
        Y: 'b',
        verdict: { winner: 'X', reports: { X: score, Y: score } },
      },
    ],
  ];
  for (const directory of [
    join(folder, '.claude'),
    join(out, 'runs'),
    join(out, 'judged'),
  ])
    await mkdir(directory, { recursive: true });
  for (const [path, value] of contents)
    await writeFile(path, JSON.stringify(value));
  return runToEnd(process.execPath, [script, 'table', config], {
    env: { HOME: folder },
  });
}

void test.each(
  [
    { arm: {} },
    { arm: { sandbox: true } },
    { arm: { sandbox: true, endpoint } },
    { arm: { sandbox: true, opus: 'claude-opus' } },
  ],
  ({ arm }) =>
    test(`a legal arm is accepted: ${JSON.stringify(arm)}`, async () => {
      await using folder = await new TemporaryFiles().directory('review-eval-');

      const ended = await table(folder.path, { arm });

      assert.equal(ended.code, 0, ended.stderr);
      assert.match(ended.stdout, /^a: wins 1\/1, known bugs found 1\/1/);
    }),
);

void test.each(
  [
    { arm: { endpoint }, reason: '"endpoint" needs "sandbox": true' },
    { arm: { opus: 'claude-opus' }, reason: '"opus" needs "sandbox": true' },
    {
      arm: { sandbox: true, endpoint, opus: 'claude-opus' },
      reason: '"opus" needs "sandbox": true and no "endpoint"',
    },
  ],
  ({ arm, reason }) =>
    test(`an illegal arm is refused with the rule it breaks: ${JSON.stringify(arm)}`, async () => {
      await using folder = await new TemporaryFiles().directory('review-eval-');

      const ended = await table(folder.path, { arm });

      assert.equal(ended.code, 1);
      assert.equal(ended.stdout, '');
      // The error prints its issues as JSON, so the rule's quotes are escaped.
      assert.ok(
        ended.stderr.includes(reason.replaceAll('"', '\\"')),
        ended.stderr,
      );
    }),
);

void test('a run record without its seconds is refused, not summed as NaN', async () => {
  await using folder = await new TemporaryFiles().directory('review-eval-');

  const ended = await table(folder.path, { record: { seconds: undefined } });

  assert.equal(ended.code, 1);
  assert.equal(ended.stdout, '');
  assert.match(ended.stderr, /"seconds"/);
  assert.ok(
    ended.stderr.includes(join(folder.path, 'out/runs/1-a.json')),
    ended.stderr,
  );
});

void test('a run record of an error result, which has no final reply, still counts in the table', async () => {
  await using folder = await new TemporaryFiles().directory('review-eval-');

  const ended = await table(folder.path, {
    record: {
      result: {
        subtype: 'error_max_turns',
        session_id: 'session',
        num_turns: 1,
        total_cost_usd: 1,
        is_error: false,
        errors: [],
      },
    },
  });

  assert.equal(ended.code, 0, ended.stderr);
  assert.match(ended.stdout, /^a: wins 1\/1, .* cost 1\.00, 1 min$/m);
});

void test.each(['review.ts', 'run.ts', 'implement.ts'], (file) =>
  test(`${file} without a config path prints its usage and exits with 2`, async () => {
    await using folder = await new TemporaryFiles().directory('review-eval-');
    await mkdir(join(folder.path, '.claude'));
    await writeFile(join(folder.path, '.claude/settings.json'), '{}');

    const ended = await runToEnd(
      process.execPath,
      [join(import.meta.dirname, file), 'table'],
      { env: { HOME: folder.path } },
    );

    assert.equal(ended.code, 2);
    assert.match(
      ended.stderr,
      new RegExp(`^usage: node eval/${RegExp.escape(file)} <`),
    );
  }),
);
