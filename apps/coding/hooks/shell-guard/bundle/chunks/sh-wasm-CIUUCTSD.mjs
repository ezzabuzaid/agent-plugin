// Built from block-git-mutation.ts by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import "./chunk-JFBSJDY3.mjs";

// bundle:sh-wasm.ts
import { readFileSync } from "node:fs";

// ../../../../node_modules/sh-syntax/main.wasm
var main_default = "../main.wasm";

// bundle:sh-wasm.ts
var wasm = () => readFileSync(new URL(main_default, import.meta.url));
export {
  wasm
};
