// The bytes of sh-syntax's parser, read from the package. A bundle ships no node_modules, so
// its build swaps this module for one that reads the main.wasm beside the bundle, as
// apps/coding/hooks/shell-guard/build.ts does.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const wasm = () =>
  readFileSync(fileURLToPath(import.meta.resolve('sh-syntax/main.wasm')));
