// Adds up the graded runs of one iteration: the pass count of each assertion in
// each arm, the mean pass rate and spread of each arm, the cost and time of each
// arm, each skill arm's delta against `none`, and every failure of a skill arm
// with the grader's evidence. Writes <iteration>/benchmark.json
// (agentskills.io evaluating-skills).
//   node tools/skill-evals/optimize/report.ts --iteration <n>
// An iteration holds run-<r>/eval-<case name>/<arm label>/ folders (run.ts).
import { glob, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import {
  type Grading,
  cases,
  isNotFound,
  runFolder,
  workspace,
} from './cases.ts';

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) =>
  Math.sqrt(mean(xs.map((x) => (x - mean(xs)) ** 2)));
const read = async (path: string) => JSON.parse(await readFile(path, 'utf8'));
const numbers = (): number[] => [];
const round = (x: number) => +x.toFixed(3);

export async function report(iteration: string) {
  const roots = (
    await Array.fromAsync(glob('run-*', { cwd: iteration }))
  ).toSorted();
  const labels = new Set(
    (
      await Array.fromAsync(
        glob('run-*/eval-*/*/grading.json', { cwd: iteration }),
      )
    ).map((path) => path.split('/')[2] ?? ''),
  );
  const arms = new Map(
    [...labels]
      .toSorted()
      .map((label) => [
        label,
        { rates: numbers(), cost: numbers(), seconds: numbers() },
      ]),
  );
  const failures: string[] = [];
  for (const item of cases) {
    const counts = new Map<string, number[][]>();
    for (const root of roots)
      for (const [label, arm] of arms) {
        const out = runFolder(join(iteration, root), item, label);
        let grading: Grading;
        try {
          grading = await read(join(out, 'grading.json'));
        } catch (error) {
          if (isNotFound(error)) continue;
          throw error;
        }
        arm.rates.push(grading.summary.pass_rate);
        arm.cost.push((await read(join(out, 'timing.json'))).cost_usd ?? 0);
        arm.seconds.push((await read(join(out, 'run.json'))).wall_seconds);
        counts.set(label, [
          ...(counts.get(label) ?? []),
          grading.assertion_results.map((r) => (r.passed ? 1 : 0)),
        ]);
        if (label !== 'none')
          grading.assertion_results.forEach((r, i) => {
            if (!r.passed)
              failures.push(
                `${item.id}.${i + 1} ${label} ${root}: ${r.evidence}`,
              );
          });
      }
    if (counts.size === 0) continue;
    console.log(`\n${item.id} ${item.name}`);
    item.assertions.forEach((assertion, i) => {
      const tally = [...arms.keys()]
        .map((label) => {
          const runs = counts.get(label) ?? [];
          return `${label} ${runs.reduce((s, x) => s + (x[i] ?? 0), 0)}/${runs.length}`;
        })
        .join('  ');
      console.log(
        `  ${item.id}.${i + 1}  ${tally}  ${assertion.slice(0, 100)}`,
      );
    });
  }

  const summary: Record<string, object> = {};
  for (const [label, arm] of arms)
    if (arm.rates.length > 0)
      summary[label] = {
        runs: arm.rates.length,
        pass_rate: {
          mean: round(mean(arm.rates)),
          stddev: round(sd(arm.rates)),
        },
        cost_usd: { mean: round(mean(arm.cost)) },
        time_seconds: { mean: Math.round(mean(arm.seconds)) },
      };
  const none = arms.get('none');
  if (none && none.rates.length > 0) {
    const delta: Record<string, object> = {};
    for (const [label, arm] of arms)
      if (label !== 'none' && arm.rates.length > 0)
        delta[label] = {
          pass_rate: round(mean(arm.rates) - mean(none.rates)),
          cost_usd: round(mean(arm.cost) - mean(none.cost)),
          time_seconds: Math.round(mean(arm.seconds) - mean(none.seconds)),
        };
    summary['delta_against_none'] = delta;
  }
  await writeFile(
    join(iteration, 'benchmark.json'),
    `${JSON.stringify({ run_summary: summary }, null, 2)}\n`,
  );
  console.log(`\n${JSON.stringify(summary, null, 2)}`);
  console.log(
    `\nSkill-arm failures (read each: an assertion or the grader can be wrong): ${failures.length}`,
  );
  for (const failure of failures) console.log(`- ${failure}`);
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { iteration: { type: 'string' } } });
  if (!values.iteration)
    throw new Error(
      'usage: node tools/skill-evals/optimize/report.ts --iteration <n>',
    );
  await report(join(workspace, `iteration-${values.iteration}`));
}
