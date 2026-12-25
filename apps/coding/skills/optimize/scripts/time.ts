import { loadavg } from 'node:os';
import { parseArgs } from 'node:util';

import { atomicWrite } from '@zukhruf/fs';
import { Command } from '@zukhruf/process';
import { Linear } from '@zukhruf/statistics';

const usage = `Usage: node scripts/dist/time.mjs [--runs 10] [--warmup 1] [--json out.json] -- <command> [args...]

Runs <command> (no shell) --warmup times unrecorded, then --runs times, and
prints the wall time of each recorded run as a Markdown summary: runs, median,
min, max and the 1-minute load average range. Exits 1 when a run exits non-zero.

  --runs N       recorded runs (default 10)
  --warmup N     unrecorded runs before them (default 1)
  --json PATH    also write the raw runs as JSON
  -h, --help     print this help`;

type TimedRun = {
  readonly run: number;
  readonly ms: number;
  readonly load: number;
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    runs: { type: 'string', default: '10' },
    warmup: { type: 'string', default: '1' },
    json: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
});

if (values.help) {
  console.log(usage);
  process.exit(0);
}

const runs = Number(values.runs);
const warmup = Number(values.warmup);
const [file, ...args] = positionals;
if (
  file === undefined ||
  !Number.isInteger(runs) ||
  runs < 1 ||
  !Number.isInteger(warmup) ||
  warmup < 0
) {
  console.error(usage);
  process.exit(2);
}

const command = new Command(file, args, {
  env: process.env,
  clock: globalThis,
});

const once = async (): Promise<number> => {
  const started = performance.now();
  const completed = await command.run();
  const ms = performance.now() - started;
  if (completed.signal !== undefined) {
    console.error(
      `${file} ended with ${completed.signal}:\n${completed.stderr}`,
    );
    process.exit(1);
  }
  if (completed.exitCode !== 0) {
    console.error(
      `${file} ended with exit code ${completed.exitCode}:\n${completed.stderr}`,
    );
    process.exit(1);
  }
  return ms;
};

for (const _warmup of Array.from({ length: warmup })) await once();

const timed: TimedRun[] = [];
for (const run of Array.from({ length: runs }, (_, at) => at)) {
  const load = loadavg()[0] ?? Number.NaN;
  timed.push({ run, ms: await once(), load });
}

const sorted = timed.map((one) => one.ms).toSorted((a, b) => a - b);
const loads = timed.map((one) => one.load);
const ms = (value: number) => `${value.toFixed(1)} ms`;
console.log(
  [
    `| command | runs | median | min | max | load average |`,
    `| --- | --- | --- | --- | --- | --- |`,
    `| \`${[file, ...args].join(' ')}\` | ${runs} | ${ms(new Linear().of(sorted, 0.5))} | ${ms(sorted.at(0) ?? Number.NaN)} | ${ms(sorted.at(-1) ?? Number.NaN)} | ${Math.min(...loads).toFixed(2)}–${Math.max(...loads).toFixed(2)} |`,
  ].join('\n'),
);

if (values.json !== undefined) {
  await atomicWrite(
    values.json,
    `${JSON.stringify({ command: [file, ...args], warmup, runs: timed }, null, 2)}\n`,
    {
      clock: globalThis,
    },
  );
}
