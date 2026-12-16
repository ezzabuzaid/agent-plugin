import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { validateExperimentSet } from './validate-experiment-set.mjs';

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

test('accepts a complete ordered experiment set', () => {
  assert.deepEqual(validateExperimentSet(validSet()), []);
});

test('rejects an unlocked target and reordered experiment', () => {
  const value = validSet();
  value.target.objective = '<unchanged-objective>';
  value.target.failureStage = 'other';
  value.experiments[1].id = value.experiments[0].id;
  assert.deepEqual(validateExperimentSet(value), [
    'target.objective must be filled',
    'target.failureStage must be one of: task-understanding, exploration, implementation, verification, infrastructure',
    'experiments[1].id must be model-upgrade',
  ]);
});

test('requires explicit cost ceilings instead of template defaults', () => {
  const value = validSet();
  delete value.budget.maxTokensPerCandidate;
  assert.deepEqual(validateExperimentSet(value), [
    'budget.maxTokensPerCandidate must be a positive integer',
  ]);
});

test('requires an executor-only model ladder with the Sol reviewer fixed', () => {
  const value = validSet();
  value.modelPolicy.variable = 'reviewer';
  value.modelPolicy.fixedReviewer = 'gpt-5.6-luna';
  assert.deepEqual(validateExperimentSet(value), [
    'modelPolicy.variable must be executor',
    'modelPolicy.fixedReviewer must be gpt-5.6-sol',
  ]);
});
