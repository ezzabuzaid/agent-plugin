// The `run:` steps of GitHub workflows and actions.
import { resolve } from 'node:path';

import { hasExpression, shellText } from './commands.mjs';
import { Tree, isRecord } from './tree.mjs';

const form = 'workflow-step';
const VARIANTS = { bash: 'bash', sh: 'posix' };

// The variables of an `env:`; GitHub makes each value a string, and null an empty one.
function envAt(env, from, refuse, path) {
  if (env === undefined || env === null) return [];
  if (!isRecord(env)) {
    refuse(path, `the \`env\` of the ${from} is not a map`);
    return [];
  }
  return Object.entries(env).flatMap(([name, value]) => {
    if (typeof value === 'object' && value !== null) {
      refuse([...path, name], 'the value of the variable is not a string');
      return [];
    }
    const text = String(value ?? '');
    return [{ name, value: hasExpression(text) ? null : text, from }];
  });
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
  const { reader, unread, repo } = context;
  const rows = [];
  const refuse = (path, reason, name) =>
    rows.push(
      unread({
        file,
        form,
        ...(name !== undefined && { name }),
        line: tree.line(path),
        command: tree.source(path),
        reason,
      }),
    );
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
    const name = String(step.name ?? step.id ?? unnamed);
    const run = [...path, 'run'];
    if (typeof step.run !== 'string') {
      refuse(run, '`run` is not a string', name);
      continue;
    }
    // `shell` is a name (`bash`) or a command line (`bash -e {0}`).
    const chosen = String(step.shell ?? shell);
    const program = await reader.readProgram(chosen);
    const variant = Object.hasOwn(VARIANTS, program ?? '')
      ? VARIANTS[program]
      : null;
    if (!variant) {
      refuse(run, `the shell is ${program ?? chosen}, not bash or sh`, name);
      continue;
    }
    const where = step['working-directory'] ?? folder;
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
            envAt(
              step.env,
              'step',
              (at_, reason) => refuse(at_, reason, name),
              [...path, 'env'],
            ),
          ),
          cwd:
            typeof where === 'string' && !hasExpression(where)
              ? resolve(repo, where)
              : null,
        },
      )),
    );
  }
  return rows;
}

const runDefaults = (owner) => {
  const run = isRecord(owner.defaults) ? owner.defaults.run : undefined;
  return isRecord(run) ? run : {};
};

export async function workflowRows(context, file, text) {
  const { data, tree } = Tree.yaml(text);
  const rows = [];
  const refuse = (path, reason, name) =>
    rows.push(
      context.unread({
        file,
        form,
        ...(name !== undefined && { name }),
        line: tree.line(path),
        ...(path.length > 0 && { command: tree.source(path) }),
        reason,
      }),
    );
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
  const workflowRun = runDefaults(data);
  for (const [id, job] of Object.entries(jobs)) {
    if (!isRecord(job)) {
      refuse(['jobs', id], 'the job is not a map', id);
      continue;
    }
    const jobRun = runDefaults(job);
    rows.push(
      ...(await stepRows(context, {
        file,
        tree,
        steps: job.steps,
        at: ['jobs', id, 'steps'],
        owner: id,
        env: mergeEnv(
          workflowEnv,
          envAt(job.env, 'job', (path, reason) => refuse(path, reason, id), [
            'jobs',
            id,
            'env',
          ]),
        ),
        shell:
          jobRun.shell ?? workflowRun.shell ?? defaultShell(job['runs-on']),
        folder:
          jobRun['working-directory'] ??
          workflowRun['working-directory'] ??
          '.',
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
