import { defineConfig } from 'eslint/config';

import baseConfig, { modernNodeRecommended } from '../../../eslint.config.mjs';

export default defineConfig(
  ...baseConfig,
  {
    files: ['**/*.ts'],
    extends: [modernNodeRecommended],
  },
  // A fixture is a small project the agent under test reads, written as an
  // ordinary project would be, not to this repo's rules.
  { ignores: ['fixtures/**'] },
);
