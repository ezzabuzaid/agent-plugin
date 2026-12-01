import zukhruf from '@zukhruf/eslint';
import { defineConfig } from 'eslint/config';

import baseConfig, { modernNodeRecommended } from '../../eslint.config.mjs';

export default defineConfig(
  ...baseConfig,
  ...zukhruf.configs['shadcn'],
  ...zukhruf.configs['tailwind'],
  // The explorer's page (App.tsx, main.tsx, src/app) runs in the browser; the
  // CLI, its server and its tests run on Node.
  {
    files: ['**/*.ts'],
    ignores: ['src/app/**'],
    extends: [modernNodeRecommended],
  },
);
