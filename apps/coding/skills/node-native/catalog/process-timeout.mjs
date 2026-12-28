// A limit on how long a process may run, with the reason it was still running.
import { run } from './support/child.mjs';

// Ends by itself after three seconds, so the side without the flag cannot hang.
const lingering = ['-e', 'setTimeout(() => {}, 3000)'];
const limited = ['--process-timeout=500ms', ...lingering];

// The resources that Node says keep the event loop alive, without their times.
const keptAliveBy = async (args) => {
  const [, list = ''] = (await run(args)).stderr.split(
    'Resources keeping the event loop alive:\n',
  );
  return list.match(/^ +\w+/gm)?.map((name) => name.trim()) ?? [];
};

export default {
  apis: ['cli:--process-timeout'],
  reviewedAt: 'v26.15.1',
  features: {
    '--process-timeout': {
      effect:
        'a process that has not ended after the given time ends with exit code 124',
      on: async () => (await run(limited)).code,
      off: async () => (await run(lingering)).code,
    },
    '--process-timeout: what kept it alive': {
      effect:
        'stderr names the resources that kept the event loop alive when the time ran out',
      on: () => keptAliveBy(limited),
      off: () => keptAliveBy(lingering),
    },
  },
};
