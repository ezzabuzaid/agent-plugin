// Process warnings silenced one by one, or written to a file, from the start
// command.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { run } from './support/child.mjs';
import { inScratch } from './support/scratch.mjs';

const warnTwice = [
  '-e',
  `process.emitWarning('first', { code: 'PROBE_A' });
   process.emitWarning('second', { code: 'PROBE_B' });`,
];

const codes = (text) => text.match(/PROBE_[AB]/g) ?? [];

const printed = async (args) => codes((await run(args)).stderr);

// The warnings on stderr, and those in warnings.log, which starts empty.
const landed = (args, env) =>
  inScratch({ 'warnings.log': '' }, async (cwd) => {
    const { stderr } = await run(args, { cwd, env });
    const file = await readFile(join(cwd, 'warnings.log'), 'utf8');
    return { stderr: codes(stderr), file: codes(file) };
  });

export default {
  apis: [
    'cli:--disable-warning',
    'cli:--redirect-warnings',
    'cli:NODE_REDIRECT_WARNINGS',
  ],
  reviewedAt: 'v26.15.1',
  features: {
    '--disable-warning': {
      effect:
        'the warnings with the code it names are not printed; every other one still is',
      on: () => printed(['--disable-warning=PROBE_A', ...warnTwice]),
      off: () => printed(warnTwice),
    },
    '--redirect-warnings': {
      effect: 'warnings are written to the file it names, not to stderr',
      on: () => landed(['--redirect-warnings=warnings.log', ...warnTwice]),
      off: () => landed(warnTwice),
    },
    NODE_REDIRECT_WARNINGS: {
      effect: 'warnings are written to the file it names, not to stderr',
      on: () => landed(warnTwice, { NODE_REDIRECT_WARNINGS: 'warnings.log' }),
      off: () => landed(warnTwice),
    },
  },
};
