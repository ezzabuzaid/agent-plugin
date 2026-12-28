// A JSON report of the process (stacks, heap, libuv handles, environment) that
// Node writes by itself on a crash, a signal or a timeout.
//
// --report-on-fatalerror has no row: its probe would have to end a process by
// filling the heap, and each such end leaves a core dump on the machine.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { run } from './support/child.mjs';
import { inScratch } from './support/scratch.mjs';

// Runs a child in a scratch directory and returns how it ended, what it
// printed, and each report it wrote there, with the directory that holds it.
const reported = (args) =>
  inScratch({ 'reports/.keep': '' }, async (cwd) => {
    const { code, signal, stdout } = await run(args, { cwd });
    const reports = [];
    for (const dir of ['.', 'reports']) {
      for (const name of await readdir(join(cwd, dir))) {
        if (!name.startsWith('report.')) continue;
        const { header, environmentVariables } = JSON.parse(
          await readFile(join(cwd, dir, name), 'utf8'),
        );
        reports.push({
          dir,
          trigger: header.trigger,
          environment: environmentVariables !== undefined,
        });
      }
    }
    return { code, signal, stdout: stdout.trim(), reports };
  });

const triggers = async (args) =>
  (await reported(args)).reports.map(({ trigger }) => trigger);

const uncaught = ['-e', "throw new Error('boom')"];

// Signals itself, then prints `alive` once a report is there. It gives up
// after ten seconds, so it always ends.
const signalled = [
  '-e',
  `const end = Date.now() + 10_000;
   const timer = setInterval(() => {
     const written = fs.readdirSync('.').some((name) => name.startsWith('report.'));
     if (written) console.log('alive');
     if (written || Date.now() > end) clearInterval(timer);
   }, 20);
   process.kill(process.pid, 'SIGUSR2');`,
];

const survived = async (args) => {
  const { signal, stdout, reports } = await reported(args);
  return { signal, stdout, reports: reports.length };
};

const timedOut = ['--process-timeout=300ms', '-e', 'setTimeout(() => {}, 3000)'];

export default {
  apis: [
    'cli:--report-uncaught-exception',
    'cli:--report-dir',
    'cli:--report-exclude-env',
    'cli:--report-on-signal',
    'cli:--report-on-process-timeout',
  ],
  reviewedAt: 'v26.15.1',
  features: {
    '--report-uncaught-exception': {
      effect: 'an uncaught exception writes a JSON report',
      on: () => triggers(['--report-uncaught-exception', ...uncaught]),
      off: () => triggers(uncaught),
    },
    '--report-dir': {
      effect:
        'the report lands in the directory it names, not in the working directory',
      on: async () =>
        (
          await reported([
            '--report-uncaught-exception',
            '--report-dir=reports',
            ...uncaught,
          ])
        ).reports.map(({ dir }) => dir),
      off: async () =>
        (
          await reported(['--report-uncaught-exception', ...uncaught])
        ).reports.map(({ dir }) => dir),
    },
    '--report-exclude-env': {
      effect:
        'the report has no environmentVariables, which can hold secrets',
      on: async () =>
        (
          await reported([
            '--report-uncaught-exception',
            '--report-exclude-env',
            ...uncaught,
          ])
        ).reports.map(({ environment }) => environment),
      off: async () =>
        (
          await reported(['--report-uncaught-exception', ...uncaught])
        ).reports.map(({ environment }) => environment),
    },
    '--report-on-signal': {
      effect:
        'SIGUSR2 writes a report and the process lives on; without the flag it ends the process',
      on: () => survived(['--report-on-signal', ...signalled]),
      off: () => survived(signalled),
    },
    '--report-on-process-timeout': {
      effect: 'the end that --process-timeout forces writes a report',
      on: () => triggers(['--report-on-process-timeout', ...timedOut]),
      off: () => triggers(timedOut),
    },
  },
  spellings: {
    '--diagnostic-report-on-signal': {
      now: '--report-on-signal',
      improves:
        'Node refuses the old name as a bad option (exit code 9); the name is --report-on-signal',
      native: async () =>
        (await run(['--report-on-signal', '-e', ''])).code,
      old: async () =>
        (await run(['--diagnostic-report-on-signal', '-e', ''])).code,
    },
    '--diagnostic-report-uncaught-exception': {
      now: '--report-uncaught-exception',
      improves:
        'Node refuses the old name as a bad option (exit code 9); the name is --report-uncaught-exception',
      native: async () =>
        (await run(['--report-uncaught-exception', '-e', ''])).code,
      old: async () =>
        (await run(['--diagnostic-report-uncaught-exception', '-e', ''])).code,
    },
  },
};
