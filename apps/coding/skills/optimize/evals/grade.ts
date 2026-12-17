// Grades runs again, after an assertion is fixed: the same runs, a fresh grader.
// The earlier grade is kept as grading.v<n>.json.
//   node evals/grade.ts --iteration <n> --arm <label> [--run <r>] <case-id>...
// The label is the arm's folder name: optimize, none or baseline-<folder name>.
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { findCase, gradeRun, runFolder, workspace } from './cases.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    iteration: { type: 'string' },
    arm: { type: 'string', multiple: true },
    run: { type: 'string', default: '1' },
    'grader-model': { type: 'string', default: 'claude-sonnet-5-5' },
    'grader-effort': { type: 'string', default: 'medium' },
    account: { type: 'string', default: 'pclaude' },
  },
});
if (!values.iteration || !values.arm || positionals.length === 0)
  throw new Error(
    'usage: node evals/grade.ts --iteration <n> --arm <label>... [--run <r>] <case-id>...',
  );

const root = join(
  workspace,
  `iteration-${values.iteration}`,
  `run-${values.run}`,
);
for (const id of positionals)
  for (const label of values.arm) {
    const item = findCase(Number(id));
    const out = runFolder(root, item, label);
    const summary = await gradeRun({
      item,
      out,
      model: values['grader-model'],
      effort: values['grader-effort'],
      account: values.account,
    });
    console.log(out, JSON.stringify(summary));
  }
