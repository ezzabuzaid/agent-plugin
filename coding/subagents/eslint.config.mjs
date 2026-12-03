import { defineConfig } from 'eslint/config';

import baseConfig, { modernNodeRecommended } from '../../eslint.config.mjs';

export default defineConfig(
  ...baseConfig,
  // The committed bundles in bundle/ that `npm run build` makes of src/hook.ts and src/check-report.ts.
  { ignores: ['bundle/**'] },
  { files: ['**/*.ts'], extends: [modernNodeRecommended] },
);
