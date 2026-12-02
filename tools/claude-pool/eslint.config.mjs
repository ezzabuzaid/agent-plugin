import { defineConfig } from 'eslint/config';

import baseConfig, { modernNodeRecommended } from '../../eslint.config.mjs';

export default defineConfig(...baseConfig, {
  files: ['**/*.ts'],
  extends: [modernNodeRecommended],
  // The project has no src folder; its entry files (cli.ts, menu/claude-pool.ts) import this one.
  settings: { env: { startupFile: 'startup.ts' } },
});
