// Node options read from a JSON file instead of the start command.
import { output } from './support/child.mjs';
import { inScratch } from './support/scratch.mjs';

const config = JSON.stringify({ nodeOptions: { title: 'from-file' } });
const files = { 'app.json': config, 'node.config.json': config };

// Whether the title the file sets is the title the process has.
const applied = (...flags) =>
  inScratch(files, async (cwd) => {
    const title = await output([...flags, '-p', 'process.title'], { cwd });
    return title.trim() === 'from-file';
  });

export default {
  apis: ['cli:--config-file'],
  reviewedAt: 'v26.15.1',
  features: {
    '--config-file': {
      effect: 'the nodeOptions of the JSON file it names apply to the start',
      on: () => applied('--config-file=app.json'),
      off: () => applied(),
    },
    '--config-file: no value': {
      effect:
        'node.config.json of the working directory applies; without the flag Node does not read it',
      on: () => applied('--config-file'),
      off: () => applied(),
    },
  },
  spellings: {
    '--experimental-config-file': {
      now: '--config-file',
      native: () => applied('--config-file=app.json'),
      old: () => applied('--experimental-config-file=app.json'),
    },
    '--experimental-default-config-file': {
      now: '--config-file',
      native: () => applied('--config-file'),
      old: () => applied('--experimental-default-config-file'),
    },
  },
};
