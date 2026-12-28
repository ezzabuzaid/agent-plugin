import { defineConfig } from 'eslint/config';

import baseConfig, {
  modernNodeRecommended,
} from '../../../../eslint.config.mjs';

export default defineConfig(
  ...baseConfig,
  // The catalog probes are Node API samples the skill runs one by one, not the skill's code.
  { ignores: ['catalog/**'] },
  // The committed bundles that build.ts makes of the four scripts in scripts/src.
  { ignores: ['scripts/dist/**'] },
  {
    files: ['**/*.mjs'],
    extends: [modernNodeRecommended],
  },
);
