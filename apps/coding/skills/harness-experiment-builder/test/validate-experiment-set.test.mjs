import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

const SCRIPT = join(
  import.meta.dirname,
  '../scripts/validate-experiment-set.mjs',
);

const template = JSON.parse(
  await readFile(
    new URL('../assets/experiment-set.template.json', import.meta.url),
    'utf8',
  ),
);

function validSet() {
  const value = structuredClone(template);
  value.target = {
    task: 'target-task',
    baselineJob: '2026-08-20__12-00-00',
    baselineTrial: 'target-task__abc123',
    failureStage: 'implementation',
    objective: 'Produce the correct target artifact.',
    targetOutcome: 'All verifier checks pass.',
  };
  value.controls = ['unrelated-control'];
  value.budget = {
    maxCandidates: 18,
    repeatsOnPass: 3,
    maxTokensPerCandidate: 100000,
    maxRuntimeMinutesPerCandidate: 30,
  };
  value.modelLadder = [
    { model: 'provider/small', efforts: ['default', 'high'] },
  ];
  return value;
}

async function validate(value) {
  await using directory = await new TemporaryFiles().directory(
    'experiment-set-',
    { files: { 'set.json': JSON.stringify(value) } },
  );
  const file = join(directory.path, 'set.json');
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [SCRIPT, file],
    {
      encoding: 'utf8',
      // With both set, Node prints a warning before the program's own stderr.
      env: { ...process.env, NO_COLOR: undefined, FORCE_COLOR: undefined },
    },
  );
  return { file, status, stdout, stderr };
}

test('accepts a complete ordered experiment set', async () => {
  const { file, ...answer } = await validate(validSet());

  assert.deepEqual(answer, {
    status: 0,
    stdout: `Valid experiment set: ${file}\n`,
    stderr: '',
  });
});

test('rejects an unlocked target and reordered experiment', async () => {
  const value = validSet();
  value.target.objective = '<unchanged-objective>';
  value.target.failureStage = 'other';
  value.experiments[1].id = value.experiments[0].id;

  const { status, stdout, stderr } = await validate(value);

  assert.deepEqual(
    { status, stdout, stderr },
    {
      status: 1,
      stdout: '',
      stderr: `- target.objective must be filled
- target.failureStage must be one of: task-understanding, exploration, implementation, verification, infrastructure
- experiments[1].id must be model-upgrade
`,
    },
  );
});

test('requires explicit cost ceilings instead of template defaults', async () => {
  const value = validSet();
  delete value.budget.maxTokensPerCandidate;

  const { status, stdout, stderr } = await validate(value);

  assert.deepEqual(
    { status, stdout, stderr },
    {
      status: 1,
      stdout: '',
      stderr: '- budget.maxTokensPerCandidate must be a positive integer\n',
    },
  );
});

test('requires an executor-only model ladder with the Sol reviewer fixed', async () => {
  const value = validSet();
  value.modelPolicy.variable = 'reviewer';
  value.modelPolicy.fixedReviewer = 'gpt-5.6-luna';

  const { status, stdout, stderr } = await validate(value);

  assert.deepEqual(
    { status, stdout, stderr },
    {
      status: 1,
      stdout: '',
      stderr: `- modelPolicy.variable must be executor
- modelPolicy.fixedReviewer must be gpt-5.6-sol
`,
    },
  );
});
