import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command, type Completed } from '@zukhruf/process';

export type Script = 'time' | 'sweep' | 'compare' | 'score';

export function command(script: Script, args: readonly string[], cwd: string) {
  return new Command(
    process.execPath,
    [fileURLToPath(new URL(`../${script}.ts`, import.meta.url)), ...args],
    { env: process.env, clock: globalThis, cwd },
  );
}

export function cli(
  script: Script,
  args: readonly string[],
  cwd: string,
): Promise<Completed> {
  return command(script, args, cwd).run();
}

export type Toy = {
  /** The batch level whose output differs from the baseline's. */
  readonly wrongAt?: 1 | 8 | 64;
  /** How long each measure takes. */
  readonly delayMs?: number;
};

/**
 * Writes `experiment.ts` into `directory`: cache off|on and batch 1|8|64,
 * baseline cache=off batch=1. cache=on halves the response, batch=64 adds
 * 30%, batch=8 changes nothing; each call moves the response by a fixed
 * -6%..+6% step of the call count. Each call appends its values to
 * `calls.log`.
 */
export async function writeToy(directory: string, toy: Toy = {}) {
  const file = join(directory, 'experiment.ts');
  await writeFile(
    file,
    `import { appendFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';

export const factors = {
  cache: [
    { value: 'off', source: 'today' },
    { value: 'on', source: 'a doc line' },
  ],
  batch: [
    { value: 1, source: 'today' },
    { value: 8, source: 'a profile line' },
    { value: 64, source: 'another tool default' },
  ],
};

export const baseline = { cache: 'off', batch: 1 };

let calls = 0;

export async function measure(
  values: { cache: string; batch: number },
  signal: AbortSignal,
) {
  calls += 1;
  appendFileSync(${JSON.stringify(join(directory, 'calls.log'))}, JSON.stringify(values) + '\\n');
  await setTimeout(${toy.delayMs ?? 0}, undefined, { signal });
  const jitter = (((calls * 7919) % 13) - 6) / 100;
  const base = (values.cache === 'on' ? 50 : 100) * (values.batch === 64 ? 1.3 : 1);
  return {
    value: base * (1 + jitter),
    output: values.batch === ${toy.wrongAt ?? 'undefined'} ? 'rows: 41' : 'rows: 42',
  };
}
`,
  );
  return file;
}
