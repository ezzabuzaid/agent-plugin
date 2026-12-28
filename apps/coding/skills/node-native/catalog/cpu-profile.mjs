// CPU profiles that Node writes by itself, with no change to the program:
// `node --cpu-prof` against 0x.
//
// The first row of 0x is about the profile only: which function of the program
// took the most samples. Its second row is the gap: 0x also draws a flame graph
// page from its profile, and Node has no equal of that page.
//
// v8-profiler-next@1.10.0 has no row: its native addon is built or downloaded by
// its install script, and the probe installs with --ignore-scripts, so on
// v26.15.1 the package does not load: "MODULE_NOT_FOUND: Cannot find module
// '…/v8-profiler-next/build/binding/Release/node-v147-linux-x64/profiler.node'".
import { readFile, readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { output } from './support/child.mjs';
import { inScratch } from './support/scratch.mjs';

// Runs a program that keeps the CPU busy in one function for 300 ms, in its own
// directory, and gives `use` that directory.
const profiled = (args, use) =>
  inScratch(
    {
      'busy.cjs': `function busy(end) {
  let sum = 0;
  while (Date.now() < end) for (let i = 0; i < 1e6; i++) sum += Math.sqrt(i);
  return sum;
}
busy(Date.now() + 300);`,
    },
    async (cwd) => {
      await output([...args, 'busy.cjs'], { cwd });
      return await use(cwd);
    },
  );

const readJson = async (...path) =>
  JSON.parse(await readFile(join(...path), 'utf8'));

// The files with `extension` that a run leaves, by their path.
const left = (args, extension) =>
  profiled(args, async (cwd) => {
    const files = await readdir(cwd, { recursive: true });
    return files.filter((file) => file.endsWith(extension));
  });

// The profiles that a run leaves; the default name holds the time, the process
// id and the thread id, so each number in it is an N.
const profiles = async (args) =>
  (await left(args, '.cpuprofile')).map((file) => file.replace(/\d+/g, 'N'));

const profile = (args, use) =>
  profiled(
    ['--cpu-prof', '--cpu-prof-name=run.cpuprofile', ...args],
    async (cwd) => use(await readJson(cwd, 'run.cpuprofile')),
  );

// The function with the most samples, as `<name> <file>:<line>:<column>`.
const hottest = ({ nodes }) => {
  const { functionName, url, lineNumber, columnNumber } = nodes.reduce(
    (most, node) => (node.hitCount > most.hitCount ? node : most),
  ).callFrame;
  return `${functionName} ${basename(url)}:${lineNumber + 1}:${columnNumber + 1}`;
};

// The same from the ticks of 0x: each is a stack whose last frame was running,
// named `<name> <path>:<line>:<column>`. A stack is empty when 0x knows no frame
// of it.
const hottestTick = (ticks) => {
  const running = Map.groupBy(
    ticks.filter((stack) => stack.length > 0),
    (stack) => stack.at(-1).name,
  );
  const [[name]] = [...running].sort(([, a], [, b]) => b.length - a.length);
  const [functionName, path] = name.split(' ');
  return `${functionName} ${basename(path)}`;
};

// Did a sample fall in the 300 ms of busy()?
const sampled = ({ nodes }) =>
  nodes.some(
    ({ callFrame, hitCount }) =>
      callFrame.functionName === 'busy' && hitCount > 0,
  );

export default {
  apis: [
    'cli:--cpu-prof',
    'cli:--cpu-prof-dir',
    'cli:--cpu-prof-name',
    'cli:--cpu-prof-interval',
  ],
  reviewedAt: 'v26.15.1',
  commands: {
    '0x@6.0.0': {
      '0x: --collect-only': {
        native: () => profile([], hottest),
        package: ({ bin }) =>
          profiled(
            [bin(), '--collect-only', '--write-ticks', '--output-dir', 'out'],
            async (cwd) =>
              hottestTick(await readJson(cwd, 'out', 'ticks.json')),
          ),
      },
      '0x: flame graph': {
        gap: 'draws a flame graph page (flamegraph.html) from its profile; --cpu-prof writes only the .cpuprofile file, which a viewer such as the DevTools of Chrome opens',
        native: () => left(['--cpu-prof'], '.html'),
        package: ({ bin }) => left([bin(), '--output-dir', 'out'], '.html'),
      },
    },
  },
  features: {
    '--cpu-prof': {
      effect: 'the process writes a CPU profile when it ends',
      on: () => profiles(['--cpu-prof']),
      off: () => profiles([]),
    },
    '--cpu-prof-dir': {
      effect:
        'names the directory of the CPU profile and makes it; without it the profile is in the working directory',
      on: () => profiles(['--cpu-prof', '--cpu-prof-dir=profiles']),
      off: () => profiles(['--cpu-prof']),
    },
    '--cpu-prof-name': {
      effect:
        'names the file of the CPU profile; without it the name holds the time, the process id and the thread id',
      on: () => profiles(['--cpu-prof', '--cpu-prof-name=run.cpuprofile']),
      off: () => profiles(['--cpu-prof']),
    },
    '--cpu-prof-interval': {
      effect:
        'sets the time between two samples, in microseconds; a function that runs for less than that time can get no sample',
      on: () => profile(['--cpu-prof-interval=10000000'], sampled),
      off: () => profile([], sampled),
    },
  },
};
