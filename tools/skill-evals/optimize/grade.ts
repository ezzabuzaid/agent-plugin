// Grades runs again, after an assertion is fixed: the same runs, a fresh grader.
// The earlier grade is kept as grading.v<n>.json.
//   node tools/skill-evals/optimize/grade.ts --iteration <n> --arm <label> [--run <r>] <case-id>...
// The label is the arm's folder name: optimize, none or baseline-<folder name>.
// A failed run, or a grader that fails, prints one line, keeps the earlier grade
// and sets exit code 1; the other runs go on. `--help` prints the usage.
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { findCase, gradeRun, harness, runFolder, workspace } from './cases.ts';

const usage = `usage: node tools/skill-evals/optimize/grade.ts --iteration <n> --arm <label>... [options] <case-id>...
  --run <r>              the run folder, run-<r> (1)
  --grader-model <id>    the grader's model (claude-sonnet-5-5)
  --grader-effort <l>    the grader's effort (medium)
A label is an arm's folder name: optimize, none or baseline-<folder name>.
Claude goes through claude-pool, which picks the account.`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: 'boolean', short: 'h' },
    iteration: { type: 'string' },
    arm: { type: 'string', multiple: true },
    run: { type: 'string', default: '1' },
    'grader-model': { type: 'string', default: 'claude-sonnet-5-5' },
    'grader-effort': { type: 'string', default: 'medium' },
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

const root = join(
  workspace,
  `iteration-${values.iteration}`,
  `run-${values.run}`,
);
for (const id of positionals)
  for (const label of values.arm) {
    const item = findCase(Number(id));
    const out = runFolder(root, item, label);
    const graded = await gradeRun({
      item,
      out,
      model: values['grader-model'],
      effort: values['grader-effort'],
    });
    if (graded.ok) {
      console.log(out, JSON.stringify(graded.summary));
      continue;
    }
    console.error(`case ${item.id} arm ${label}: ${graded.reason}`);
    process.exitCode = 1;
  }
