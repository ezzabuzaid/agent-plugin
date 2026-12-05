import nx from '@nx/eslint-plugin';
import zukhruf from '@zukhruf/eslint';
import modernNode from '@zukhruf/eslint/modern-node';
import { manifest } from '@zukhruf/eslint/nx';
import { defineConfig } from 'eslint/config';

// Modern Node is for code that runs on Node. A browser bundle stays out. Each
// project has its own eslint.config.mjs that spreads the default export, so a
// Node project spreads this block too.
export const modernNodeRecommended = defineConfig({
  plugins: { 'modern-node': modernNode },
  extends: ['modern-node/recommended'],
});

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    // Flat config never reads .gitignore, so build output is listed here.
    ignores: [
      '**/.nx',
      '**/coverage',
      '**/dist',
      '**/node_modules',
      '**/out-tsc',
      '**/*.tsbuildinfo',
      '**/vite.config.*.timestamp*',
      '**/vitest.config.*.timestamp*',
      '**/.sdk-it',
    ],
  },
  {
    files: ['**/*.{js,jsx,ts,tsx}'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          depConstraints: [{ sourceTag: '*', onlyDependOnLibsWithTags: ['*'] }],
        },
      ],
    },
  },
  ...zukhruf.configs['base'],
  ...zukhruf.configs['tests'],
  ...zukhruf.configs['diagnostics'],
  ...zukhruf.configs['env'],
  ...zukhruf.configs['nx-project-json'],
  ...zukhruf.configs['github-actions'],
  ...manifest.configs.recommended,
  {
    // A build script of the coding plugin's packages runs esbuild through the
    // coding-bundle workspace: the bundle it writes ships, the script does not.
    files: ['**/package.json'],
    rules: {
      'manifest/dependency-checks': [
        'error',
        {
          ignoredFiles: [
            '{projectRoot}/build.ts',
            '{projectRoot}/scripts/build.mjs',
          ],
        },
      ],
    },
  },
  // The files that this config lints itself, and the config files of each
  // project: all of them run on Node.
  ...defineConfig({
    files: ['*.config.{ts,mjs}', '.husky/*.ts', 'tools/*.mjs'],
    extends: [modernNodeRecommended],
  }),
];
