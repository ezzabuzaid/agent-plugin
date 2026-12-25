import { defineConfig } from 'eslint/config';

import baseConfig, {
  modernNodeRecommended,
} from '../../../../eslint.config.mjs';

export default defineConfig(
  ...baseConfig,
  // The committed bundle that `npm run build` makes of hook.ts and @agent-plugin/ezzs-way-rules.
  { ignores: ['bundle/**'] },
  {
    files: ['**/*.ts'],
    extends: [modernNodeRecommended],
  },
);
