import { defineConfig } from 'eslint/config';

import baseConfig, { modernNodeRecommended } from '../../../eslint.config.mjs';

export default defineConfig(
  ...baseConfig,
  // The committed bundle that scripts/build.mjs makes of scripts/src/mutate.mjs.
  { ignores: ['scripts/mutate.mjs'] },
  {
    files: ['**/*.mjs'],
    extends: [modernNodeRecommended],
  },
);
