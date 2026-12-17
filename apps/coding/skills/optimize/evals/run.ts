// Runs and grades cases of evals.json in each arm, several times, a few VMs at
// a time. Each job runs one case in a fresh VM, then grades it at once. A job
// whose grading.json exists is skipped, so a stopped iteration resumes. Prints
// the report at the end.
//   node evals/run.ts --iteration <n> --arm optimize --arm none [--repeats 3] [--parallel 3] <case-id>...
// Each VM takes 3 GB: check free memory before raising --parallel.
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import {
  findCase,
  fixtures,
  gradeRun,
  harness,
  parseArm,
  runCase,
  runFolder,
  workspace,
} from './cases.ts';
import { report } from './report.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    iteration: { type: 'string' },
    arm: { type: 'string', multiple: true },
    repeats: { type: 'string', default: '1' },
    parallel: { type: 'string', default: '1' },
    model: { type: 'string', default: 'claude-opus-5-5' },
    effort: { type: 'string', default: 'high' },
    'permission-mode': { type: 'string', default: 'plan' },
    'grader-model': { type: 'string', default: 'claude-sonnet-5-5' },
    'grader-effort': { type: 'string', default: 'medium' },
    account: { type: 'string', default: 'pclaude' },
    fixtures: { type: 'string', default: fixtures },
    'openai-env': {
      type: 'string',
      default: join(homedir(), 'Desktop/mo/datahub/apps/backend/.env'),
    },
  },
});
if (!values.iteration || !values.arm || positionals.length === 0)
  throw new Error(
    'usage: node evals/run.ts --iteration <n> --arm <optimize|baseline:<folder>|none>... <case-id>...',
  );

const iteration = join(workspace, `iteration-${values.iteration}`);
const arms = await Promise.all(values.arm.map(parseArm));
const items = positionals.map((id) => findCase(Number(id)));
const jobs = Array.from({ length: Number(values.repeats) }, (_, r) =>
  join(iteration, `run-${r + 1}`),
).flatMap((root) =>
  items.flatMap((item) =>
    arms.map((arm) => {
      const out = runFolder(root, item, arm.label);
      return { item, arm, out, file: join(out, 'grading.json') };
    }),
  ),
);

await harness.resumable(
  jobs,
  Number(values.parallel),
  async ({ item, arm, out }) => {
    await runCase({
      item,
      arm,
      out,
      pins: {
        model: values.model,
        effort: values.effort,
        permissionMode: values['permission-mode'],
      },
      account: values.account,
      openaiEnv: values['openai-env'],
      fixtures: values.fixtures,
    });
    const summary = await gradeRun({
      item,
      out,
      model: values['grader-model'],
      effort: values['grader-effort'],
      account: values.account,
    });
    console.log(out, JSON.stringify(summary));
  },
);
await report(iteration);
