// coding:researcher's own tool: `node ${CLAUDE_PLUGIN_ROOT}/hooks/subagents/bundle/researcher/check-report.mjs <report.md>`
// prints what the report lacks, by the same report checks the hand-back runs,
// so the agent fixes them while it works. Exit 0 when nothing is missing, 1
// when something is, 2 on a usage error.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { reportProblems, researchHandback } from './report.ts';

const {
  positionals: [path],
} = parseArgs({ allowPositionals: true });
if (path === undefined || path === '') {
  process.stderr.write('usage: check-report.mjs <report.md>\n');
  process.exit(2);
}
const report = await readFile(path, 'utf8');
const problems = await reportProblems(report);
for (const problem of problems) process.stdout.write(`- ${problem}\n`);
process.stdout.write(
  `${problems.length === 0 ? 'The report passes its checks.' : `${problems.length} to fix.`} The hand-back also checks that you ran the memory recall and fetched every URL you cite.\n`,
);
if (problems.length === 0)
  process.stdout.write(
    `Hand back the text between the lines as it is:\n---\n${researchHandback(report, resolve(path))}\n---\n`,
  );
process.exitCode = problems.length === 0 ? 0 : 1;
