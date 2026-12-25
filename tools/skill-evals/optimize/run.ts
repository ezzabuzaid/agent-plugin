// Runs and grades cases of evals.json in each arm, several times, a few VMs at
// a time. Each job runs one case in a fresh VM, then grades it at once. A job
// whose grading.json exists is skipped, so a stopped iteration resumes. A run or
// grader that fails (a 429, say) prints one line and leaves no grading.json, so
// the next start runs it again; the others go on, and the exit code is 1. Prints
// the report at the end. `--help` prints the usage.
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

const usage = `usage: node tools/skill-evals/optimize/run.ts --iteration <n> --arm <optimize|baseline:<folder>|none>... [options] <case-id>...
  --repeats <r>          runs of each case and arm (1)
  --parallel <p>         VMs at a time (1); each VM takes 3 GB, check free memory first
  --model <id>           the agent's model (claude-opus-5-5)
  --effort <level>       the agent's effort (high)
  --permission-mode <m>  the agent's permission mode (plan)
  --grader-model <id>    the grader's model (claude-sonnet-5-5)
  --grader-effort <l>    the grader's effort (medium)
  --fixtures <folder>    the client fixtures (~/.claude/skill-workspaces/optimize/fixtures)
  --openai-env <file>    the env file holding OPENAI_API_KEY (datahub's apps/backend/.env)
Claude goes through claude-pool, which picks the account.`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: 'boolean', short: 'h' },
    iteration: { type: 'string' },
    arm: { type: 'string', multiple: true },
    repeats: { type: 'string', default: '1' },
    parallel: { type: 'string', default: '1' },
    model: { type: 'string', default: 'claude-opus-5-5' },
    effort: { type: 'string', default: 'high' },
    'permission-mode': { type: 'string', default: 'plan' },
    'grader-model': { type: 'string', default: 'claude-sonnet-5-5' },
    'grader-effort': { type: 'string', default: 'medium' },
    fixtures: { type: 'string', default: fixtures },
    'openai-env': {
      type: 'string',
      default: join(homedir(), 'Desktop/mo/datahub/apps/backend/.env'),
    },
  },
});
if (values.help) {
  console.log(usage);
  process.exit(0);
}
if (
  !harness.hasText(values.iteration) ||
  !values.arm ||
  positionals.length === 0
)
  throw new Error(usage);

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
    const run = await runCase({
      item,
      arm,
      out,
      pins: {
        model: values.model,
        effort: values.effort,
        permissionMode: values['permission-mode'],
      },
      openaiEnv: values['openai-env'],
      fixtures: values.fixtures,
    });
    const graded = run.ok
      ? await gradeRun({
          item,
          out,
          model: values['grader-model'],
          effort: values['grader-effort'],
        })
      : { ok: false as const, reason: `the run failed: ${run.reason}` };
    if (graded.ok) {
      console.log(out, JSON.stringify(graded.summary));
      return;
    }
    console.error(`case ${item.id} arm ${arm.label}: ${graded.reason}`);
    process.exitCode = 1;
  },
);
await report(iteration);
