import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

const FAILURE_STAGES = new Set([
  'task-understanding',
  'exploration',
  'implementation',
  'verification',
  'infrastructure',
]);

const EXPERIMENT_IDS = [
  'repair-causal-failure',
  'model-upgrade',
  'prompt-removal-first',
  'model-minimization',
  'context-engineering',
  'specialized-subagents',
  'advisor',
  'fresh-verification-turn',
  'adversarial-review',
];

const isObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isFilledString = (value) =>
  typeof value === 'string' && value.length > 0 && !value.includes('<');
const isPositiveInteger = (value) => Number.isInteger(value) && value > 0;

export function validateExperimentSet(value) {
  const errors = [];
  const require = (condition, message) => {
    if (!condition) errors.push(message);
  };

  require(isObject(value), 'root must be an object');
  if (!isObject(value)) return errors;

  require(value.version === 1, 'version must be 1');
  require(isObject(value.modelPolicy), 'modelPolicy must be an object');
  if (isObject(value.modelPolicy)) {
    require(value.modelPolicy.variable ===
      'executor', 'modelPolicy.variable must be executor');
    require(value.modelPolicy.fixedReviewer ===
      'gpt-5.6-sol', 'modelPolicy.fixedReviewer must be gpt-5.6-sol');
  }
  require(isObject(value.target), 'target must be an object');
  if (isObject(value.target)) {
    for (const field of [
      'task',
      'baselineJob',
      'baselineTrial',
      'objective',
      'targetOutcome',
    ]) {
      require(isFilledString(
        value.target[field],
      ), `target.${field} must be filled`);
    }
    require(FAILURE_STAGES.has(
      value.target.failureStage,
    ), `target.failureStage must be one of: ${[...FAILURE_STAGES].join(', ')}`);
  }

  require(Array.isArray(value.controls) &&
    value.controls.length > 0 &&
    value.controls.every(
      isFilledString,
    ), 'controls must contain at least one filled task name');

  require(isObject(value.budget), 'budget must be an object');
  if (isObject(value.budget)) {
    for (const field of [
      'maxCandidates',
      'repeatsOnPass',
      'maxTokensPerCandidate',
      'maxRuntimeMinutesPerCandidate',
    ]) {
      require(isPositiveInteger(
        value.budget[field],
      ), `budget.${field} must be a positive integer`);
    }
  }

  require(Array.isArray(value.modelLadder) &&
    value.modelLadder.length >
      0, 'modelLadder must contain at least one model');
  if (Array.isArray(value.modelLadder)) {
    for (const [index, entry] of value.modelLadder.entries()) {
      require(isObject(entry), `modelLadder[${index}] must be an object`);
      if (!isObject(entry)) continue;
      require(isFilledString(
        entry.model,
      ), `modelLadder[${index}].model must be filled`);
      require(Array.isArray(entry.efforts) &&
        entry.efforts.length > 0 &&
        entry.efforts.every(
          isFilledString,
        ), `modelLadder[${index}].efforts must contain filled values`);
    }
  }

  require(Array.isArray(value.experiments), 'experiments must be an array');
  require(Array.isArray(value.experiments) &&
    value.experiments.length ===
      EXPERIMENT_IDS.length, `experiments must contain exactly ${EXPERIMENT_IDS.length} entries`);
  if (Array.isArray(value.experiments)) {
    for (const [index, expectedId] of EXPERIMENT_IDS.entries()) {
      const experiment = value.experiments[index];
      require(isObject(experiment), `experiments[${index}] must be an object`);
      if (!isObject(experiment)) continue;
      require(experiment.id ===
        expectedId, `experiments[${index}].id must be ${expectedId}`);
      require(typeof experiment.enabled ===
        'boolean', `experiments[${index}].enabled must be boolean`);
    }
  }

  require(isObject(value.combination), 'combination must be an object');
  if (isObject(value.combination)) {
    require(value.combination.enabledAfterAllApplicableSinglesFail ===
      true, 'combination must start only after applicable single experiments fail');
    require(value.combination.maxInitialComponents ===
      2, 'combination.maxInitialComponents must be 2');
  }

  return errors;
}

if (import.meta.main) {
  const {
    positionals: [path],
  } = parseArgs({ allowPositionals: true });
  if (!path) {
    console.error(
      'Usage: node validate-experiment-set.mjs <experiment-set.json>',
    );
    process.exit(1);
  }

  try {
    const value = JSON.parse(await readFile(path, 'utf8'));
    const errors = validateExperimentSet(value);
    if (errors.length > 0) {
      console.error(errors.map((error) => `- ${error}`).join('\n'));
      process.exit(1);
    }
    console.log(`Valid experiment set: ${path}`);
  } catch (error) {
    console.error(Error.isError(error) ? error.message : String(error));
    process.exit(1);
  }
}
