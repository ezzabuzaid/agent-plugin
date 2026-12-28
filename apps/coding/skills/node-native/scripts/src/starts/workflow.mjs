// The `run:` steps of GitHub workflows and actions.
import { resolve } from 'node:path';

import { hasExpression, shellText } from './commands.mjs';
import { Tree, isRecord, refuser } from './tree.mjs';

const form = 'workflow-step';
const VARIANTS = new Map([
  ['bash', 'bash'],
  ['sh', 'posix'],
]);

// The variables of an `env:`; GitHub makes each value a string, and null an empty one.
function envAt(env, from, refuse, path, name) {
  if (env === undefined || env === null) return [];
  if (!isRecord(env)) {
    refuse(path, `the \`env\` of the ${from} is not a map`, name);
    return [];
  }
  return Object.entries(env).flatMap(([variable, value]) => {
    if (typeof value === 'object' && value !== null) {
      refuse(
        [...path, variable],
        'the value of the variable is not a string',
        name,
      );
      return [];
    }
    const text = String(value ?? '');
    return [{ name: variable, value: hasExpression(text) ? null : text, from }];
  });
}

// The text of a scalar, which GitHub makes a string; undefined when there is none, or when it is
// refused.
function readText(value, refuse) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object') return String(value);
  refuse();
  return undefined;
}

// The folder of `working-directory`: null when the file does not say which.
function readFolder(value, refuse) {
  const isRefused = typeof value === 'object' && value !== null;
  const text = readText(value, refuse);
  return isRefused || (text && hasExpression(text)) ? null : text;
}

// The later of two variables of one name wins: the step's, then the job's, then the workflow's.
const mergeEnv = (...levels) => [
  ...new Map(levels.flat().map((entry) => [entry.name, entry])).values(),
];

const listLabels = (runsOn) =>
  [isRecord(runsOn) ? runsOn.labels : runsOn].flat().map(String);

// GitHub runs a step in bash, and in pwsh on its Windows runners.
const defaultShell = (runsOn) =>
  listLabels(runsOn).some((label) => label.toLowerCase().startsWith('windows'))
    ? 'pwsh'
    : 'bash';

async function stepRows(
  context,
  { file, tree, steps, at, owner, env, shell, folder },
) {
  const { reader, repo } = context;
  const rows = [];
  const refusal = refuser(context, { file, form, tree });
  const refuse = (path, reason, name) => rows.push(refusal(path, reason, name));
  if (steps === undefined) return rows;
  if (!Array.isArray(steps)) {
    refuse(at, '`steps` is not a list', owner);
    return rows;
  }
  for (const [index, step] of steps.entries()) {
    const path = [...at, index];
    const unnamed = `${owner}[${index}]`;
    if (!isRecord(step)) {
      refuse(path, 'the step is not a map', unnamed);
      continue;
    }
    if (step.run === undefined) continue;
    const id = readText(step.id, () =>
      refuse([...path, 'id'], '`id` is not a string', unnamed),
    );
    const name =
      readText(step.name, () =>
        refuse([...path, 'name'], '`name` is not a string', id ?? unnamed),
      ) ??
      id ??
      unnamed;
    const run = [...path, 'run'];
    if (typeof step.run !== 'string') {
      refuse(run, '`run` is not a string', name);
      continue;
    }
    const ownShell = readText(step.shell, () =>
      refuse([...path, 'shell'], '`shell` is not a string', name),
    );
    // The shell decides the language of `run`, so a step whose shell cannot be read gives no start.
    if (ownShell === undefined && step.shell != null) continue;
    // `shell` is a name (`bash`) or a command line (`bash -e {0}`).
    const chosen = ownShell ?? shell;
    const program = await reader.readProgram(chosen);
    const variant = VARIANTS.get(program);
    if (!variant) {
      refuse(run, `the shell is ${program ?? chosen}, not bash or sh`, name);
      continue;
    }
    const own = readFolder(step['working-directory'], () =>
      refuse(
        [...path, 'working-directory'],
        '`working-directory` is not a string',
        name,
      ),
    );
    const where = own === undefined ? folder : own;
    rows.push(
      ...(await reader.rows(
        shellText({
          written: step.run,
          variant,
          lineOf: tree.mapLines(run),
          expressions: true,
        }),
        {
          common: { file, form, name },
          env: mergeEnv(
            env,
            envAt(step.env, 'step', refuse, [...path, 'env'], name),
          ),
          cwd: where === null ? null : resolve(repo, where),
        },
      )),
    );
  }
  return rows;
}

// The `defaults.run` of a workflow or a job.
function readDefaults(defaults, level, refuse, path, name) {
  const refuseMap = (at, key) =>
    refuse(at, `the \`${key}\` of the ${level} is not a map`, name);
  const isAbsent = (value) => value === undefined || value === null;
  if (isAbsent(defaults)) return {};
  if (!isRecord(defaults)) {
    refuseMap(path, 'defaults');
    return {};
  }
  const { run } = defaults;
  if (isAbsent(run)) return {};
  if (!isRecord(run)) {
    refuseMap([...path, 'run'], 'defaults.run');
    return {};
  }
  return {
    shell: readText(run.shell, () =>
      refuse([...path, 'run', 'shell'], '`shell` is not a string', name),
    ),
    folder: readFolder(run['working-directory'], () =>
      refuse(
        [...path, 'run', 'working-directory'],
        '`working-directory` is not a string',
        name,
      ),
    ),
  };
}

export async function workflowRows(context, file, text) {
  const { data, tree } = Tree.yaml(text);
  const rows = [];
  const refusal = refuser(context, { file, form, tree });
  const refuse = (path, reason, name) => rows.push(refusal(path, reason, name));
  if (!isRecord(data)) {
    refuse([], 'the file is not a map');
    return rows;
  }
  const { jobs = {} } = data;
  if (!isRecord(jobs)) {
    refuse(['jobs'], '`jobs` is not a map');
    return rows;
  }
  const workflowEnv = envAt(data.env, 'workflow', refuse, ['env']);
  const workflowRun = readDefaults(data.defaults, 'workflow', refuse, [
    'defaults',
  ]);
  for (const [id, job] of Object.entries(jobs)) {
    if (!isRecord(job)) {
      refuse(['jobs', id], 'the job is not a map', id);
      continue;
    }
    const jobRun = readDefaults(
      job.defaults,
      'job',
      refuse,
      ['jobs', id, 'defaults'],
      id,
    );
    rows.push(
      ...(await stepRows(context, {
        file,
        tree,
        steps: job.steps,
        at: ['jobs', id, 'steps'],
        owner: id,
        env: mergeEnv(
          workflowEnv,
          envAt(job.env, 'job', refuse, ['jobs', id, 'env'], id),
        ),
        shell:
          jobRun.shell ?? workflowRun.shell ?? defaultShell(job['runs-on']),
        folder: [jobRun.folder, workflowRun.folder, '.'].find(
          (folder) => folder !== undefined,
        ),
      })),
    );
  }
  return rows;
}

// A composite action. Its steps name their shell, and run in the workspace of the caller.
export async function actionRows(context, file, text) {
  const { data, tree } = Tree.yaml(text);
  if (!isRecord(data) || !isRecord(data.runs))
    return [
      context.unread({
        file,
        form,
        line: 1,
        reason: 'the action has no `runs` map',
      }),
    ];
  return stepRows(context, {
    file,
    tree,
    steps: data.runs.steps,
    at: ['runs', 'steps'],
    owner: 'runs',
    env: [],
    shell: 'not given',
    folder: null,
  });
}
