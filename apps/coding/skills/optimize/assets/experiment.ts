// An experiment for `node scripts/dist/sweep.mjs experiment.ts`: copy this file
// beside the code under test, point the type import at this skill's
// scripts/experiment.ts, and replace the command and the factors. Node erases
// `import type`, so the file runs with no package installed.
import { spawn } from 'node:child_process';
import { once } from 'node:events';

import type { Baseline, Factors, Measure } from '../scripts/experiment.ts';

// Each level names its source: why it is worth a run.
export const factors = {
  threadpool: [
    { value: 4, source: 'today: the libuv default' },
    { value: 16, source: 'the profile shows fs calls queued' },
  ],
  semiSpaceMb: [
    { value: 16, source: 'today: the V8 default' },
    { value: 64, source: 'the profile shows scavenges' },
  ],
} as const satisfies Factors;

// The configuration of today; every variant is compared with it.
export const baseline: Baseline<typeof factors> = {
  threadpool: 4,
  semiSpaceMb: 16,
};

// Runs the command once with these values and times it. The output is held to
// the baseline's output, so print what the run computed, not its timing.
export const measure: Measure<typeof factors> = async (values, signal) => {
  const started = performance.now();
  const child = spawn(
    process.execPath,
    [
      `--max-semi-space-size=${values.semiSpaceMb}`,
      '-e',
      'console.log(Array.from({ length: 1e5 }, (_, i) => i).reduce((a, b) => a + b))',
    ],
    {
      env: { ...process.env, UV_THREADPOOL_SIZE: String(values.threadpool) },
      stdio: ['ignore', 'pipe', 'inherit'],
      signal,
    },
  );
  const closed: Promise<unknown[]> = once(child, 'close');
  const chunks: AsyncIterable<string> = child.stdout.setEncoding('utf8');
  let stdout = '';
  for await (const chunk of chunks) stdout += chunk;
  const [code] = await closed;
  const ms = performance.now() - started;
  if (code !== 0) throw new Error(`The command exited with ${String(code)}.`);
  return { value: ms, output: stdout };
};
