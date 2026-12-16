import { defineConfig } from 'eslint/config';

import baseConfig from '../../../eslint.config.mjs';

// The mods run in Claude Code's hooks engine, not on Node, so the modern-node rules stay out.
export default defineConfig(...baseConfig);
