import { defineConfig } from 'eslint/config';

import baseConfig, {
  modernNodeRecommended,
} from '../../../../eslint.config.mjs';

export default defineConfig(
  ...baseConfig,
  // The committed bundles that build.mjs makes of src/close-check.mjs and src/records-check.mjs.
  { ignores: ['scripts/'] },
  {
    files: ['**/*.mjs'],
    extends: [modernNodeRecommended],
  },
);
