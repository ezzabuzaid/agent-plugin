// Heap snapshots and heap profiles that Node writes by itself, with no change
// to the program.
//
// --heapsnapshot-near-heap-limit has no row: its probe would have to end a
// process by filling the heap, and each such end leaves a core dump on the
// machine.
//
// heapdump 0.3.15 (writeSnapshot(), and a snapshot on SIGUSR2) has no row: it is
// a native addon that ships no built file, and probe.mjs installs packages with
// --ignore-scripts, so the addon is never compiled. On Node v26.15.1 its import
// throws MODULE_NOT_FOUND: Cannot find module './build/Debug/addon'.
import { readdir } from 'node:fs/promises';
import { extname } from 'node:path';
import { run } from './support/child.mjs';
import { inScratch } from './support/scratch.mjs';

// Runs a child in an empty directory and returns how it ended, what it
// printed, and the extension of each file it left there.
const left = (args) =>
  inScratch({}, async (cwd) => {
    const { signal, stdout } = await run(args, { cwd });
    const files = (await readdir(cwd)).map((name) => extname(name));
    return { signal, stdout: stdout.trim(), files };
  });

const filesLeft = async (args) => (await left(args)).files;

// Signals itself, then prints `alive` once a file is there. It gives up after
// ten seconds, so it always ends.
const signalled = [
  '-e',
  `const end = Date.now() + 10_000;
   const timer = setInterval(() => {
     const written = fs.readdirSync('.').length > 0;
     if (written) console.log('alive');
     if (written || Date.now() > end) clearInterval(timer);
   }, 20);
   process.kill(process.pid, 'SIGUSR2');`,
];

export default {
  apis: [
    'cli:--heap-prof',
    'cli:--heapsnapshot-signal',
  ],
  reviewedAt: 'v26.15.1',
  features: {
    '--heap-prof': {
      effect: 'the process writes a sampling heap profile when it ends',
      on: () => filesLeft(['--heap-prof', '-e', '']),
      off: () => filesLeft(['-e', '']),
    },
    '--heapsnapshot-signal': {
      effect:
        'the signal it names writes a heap snapshot and the process lives on; without the flag it ends the process',
      on: () => left(['--heapsnapshot-signal=SIGUSR2', ...signalled]),
      off: () => left(signalled),
    },
  },
};
