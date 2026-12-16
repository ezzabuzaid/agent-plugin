import { defineConfig } from 'eslint/config';

import baseConfig, {
  modernNodeRecommended,
} from '../../../../eslint.config.mjs';

export default defineConfig(...baseConfig, {
  files: ['**/*.ts'],
  extends: [modernNodeRecommended],
  // The project has no src folder; its entry file (memory/cli.ts) imports this one.
  settings: { env: { startupFile: 'memory/startup.ts' } },
});
