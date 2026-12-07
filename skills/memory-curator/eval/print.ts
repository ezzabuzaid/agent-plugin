/**
 * print.ts — prints the recall space: every factor and level with its source, the number of
 * configurations, and what running all of them would cost, from the configurations already run.
 *
 *   npx nx run memory-curator:eval-print
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';

import { paths, readQueries } from './data.ts';
import { recallSpace } from './space.ts';

const rows: string[] = [
  '| factor | under | level | source |',
  '|---|---|---|---|',
];
const walk = (factors: object, under: string) => {
  for (const [name, levels] of Object.entries(factors)) {
    if (!Array.isArray(levels)) continue;
    for (const level of levels) {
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

// The measured time of one configuration over every query, from the costs of full runs.
const queries = existsSync(paths.queries) ? readQueries().length : 0;
const perConfiguration = existsSync(paths.costs)
  ? readdirSync(paths.costs).flatMap((file) => {
      const cost: unknown = JSON.parse(
        readFileSync(`${paths.costs}/${file}`, 'utf8'),
      );
      return typeof cost === 'object' &&
        cost !== null &&
        'queries' in cost &&
        'queryMedianMs' in cost &&
        cost.queries === queries &&
        typeof cost.queryMedianMs === 'number'
        ? [cost.queryMedianMs * queries]
        : [];
    })
  : [];
const estimate =
  perConfiguration.length === 0
    ? 'not measured yet: run some configurations over every query first (eval-run -- --slice)'
    : (() => {
        const mean =
          perConfiguration.reduce((sum, ms) => sum + ms, 0) /
          perConfiguration.length;
        const hours = (mean * recallSpace.size) / 3_600_000;
        return `about ${Math.round(hours).toLocaleString('en')} hours of one run after another on this machine, ${availableParallelism()} cores (mean ${(mean / 1000).toFixed(1)} s for ${queries} queries, over ${perConfiguration.length} measured configurations; corpus embedding not counted)`;
      })();

console.log(rows.join('\n'));
console.log(`\n${recallSpace.size.toLocaleString('en')} configurations`);
console.log(`Running every one: ${estimate}`);
