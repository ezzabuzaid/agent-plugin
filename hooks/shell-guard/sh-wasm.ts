// The bytes of sh-syntax's parser, read from the package. The bundle reads its own copy
// beside it instead: build.ts swaps this module for one that reads ./main.wasm (#7099).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const wasm = (): Buffer =>
  readFileSync(fileURLToPath(import.meta.resolve('sh-syntax/main.wasm')));
