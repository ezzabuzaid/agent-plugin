import { resolve } from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { backlogApiPlugin } from './src/server/backlog-api.ts';

export default defineConfig({
  root: resolve(import.meta.dirname),
  cacheDir: '../../node_modules/.vite/tools/agent-backlog',
  plugins: [backlogApiPlugin(), react(), tailwindcss()],
  server: {
    port: Number(process.env.PORT) || 4741,
    host: '127.0.0.1',
  },
});
