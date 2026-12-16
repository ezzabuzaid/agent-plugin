import { defineConfig } from 'eslint/config';

import baseConfig, { modernNodeRecommended } from '../../eslint.config.mjs';

export default defineConfig(
  ...baseConfig,
  {
    files: ['**/*.mjs'],
    extends: [modernNodeRecommended],
  },
);
