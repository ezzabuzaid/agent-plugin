import { defineConfig } from 'eslint/config';

import baseConfig, { modernNodeRecommended } from '../../eslint.config.mjs';

export default defineConfig(
  ...baseConfig,
  // The committed bundle that `npm run build` makes of hook.ts and rules/.
  { ignores: ['bundle/**'] },
  {
    files: ['**/*.ts'],
    extends: [modernNodeRecommended],
    rules: {
      // Claude Code sends background_tasks with no schema; a task can come with
      // no type and no id (rules.test.ts, `{ status: 'running' }`), and the
      // stop reminder still has to count it as running work.
      'zukhruf/no-fabricated-fallback': ['error', { allow: ['a task'] }],
    },
  },
);
