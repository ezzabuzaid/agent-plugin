/**
 * print.ts — prints the recall space: every factor and level with its source, the number of
 * configurations, and what running all of them would cost, from the configurations already run.
 *
 *   npx nx run memory-curator:eval-print
 */
import { readFileSync, readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';

import { isErrno } from '@zukhruf/fs';
import { grid } from '@zukhruf/search-space';
import z from 'zod';

import { paths, readQueries } from './data.ts';
import { recallSpace } from './space.ts';

const configurations = grid(recallSpace).length;

const rows: string[] = [
  '| factor | under | level | source |',
  '|---|---|---|---|',
];
const walk = (factors: object, under: string) => {
  for (const [name, levels] of Object.entries(factors)) {
    if (!Array.isArray(levels)) continue;
    const each: readonly unknown[] = levels;
    for (const level of each) {
      if (
        typeof level !== 'object' ||
        level === null ||
        !('value' in level) ||
        !('source' in level)
      )
        continue;
      rows.push(
        `| ${name} | ${under || '—'} | ${String(level.value)} | ${String(level.source)} |`,
      );
      if (
        'factors' in level &&
        typeof level.factors === 'object' &&
        level.factors !== null
      )
        walk(level.factors, `${name} = ${String(level.value)}`);
    }
  }
};
walk(recallSpace.factors, '');

// Copied from judge.ts: a file that does not exist yet reads as empty.
function orEmpty<T>(read: () => T[]): T[] {
  try {
    return read();
  } catch (error) {
    if (isErrno(error, 'ENOENT')) return [];
    throw error;
  }
}

// The measured time of one configuration over every query, from the costs of full runs. A
// configuration that failed records only its values and why.
const fullRunCost = z.object({
  queries: z.number(),
  queryMedianMs: z.number(),
});
const queries = orEmpty(readQueries).length;
const costFiles = orEmpty(() => readdirSync(paths.costs));
const perConfiguration = costFiles.flatMap((file) => {
  const cost = fullRunCost.safeParse(
    JSON.parse(readFileSync(`${paths.costs}/${file}`, 'utf8')),
  );
  return cost.success && cost.data.queries === queries
    ? [cost.data.queryMedianMs * queries]
    : [];
});
function estimateOf(measured: number[]): string {
  if (measured.length === 0)
    return 'not measured yet: run some configurations over every query first (eval-run -- --slice)';
  const mean = measured.reduce((sum, ms) => sum + ms, 0) / measured.length;
  const hours = (mean * configurations) / 3_600_000;
  return `about ${Math.round(hours).toLocaleString('en')} hours of one run after another on this machine, ${availableParallelism()} cores (mean ${(mean / 1000).toFixed(1)} s for ${queries} queries, over ${measured.length} measured configurations; corpus embedding not counted)`;
}
const estimate = estimateOf(perConfiguration);

console.log(rows.join('\n'));
console.log(`\n${configurations.toLocaleString('en')} configurations`);
console.log(`Running every one: ${estimate}`);
