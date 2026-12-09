// Built from hook.ts and rules/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  evaluateReminderHook,
  readStdin,
  writeOutput
} from "./chunks/chunk-AWIOBZBL.mjs";
import "./chunks/chunk-76C7RJJP.mjs";
import "./chunks/chunk-66BOEFZ3.mjs";

// hook.ts
import { parseArgs } from "node:util";
async function rulesConfig() {
  try {
    return (await import("./chunks/rules-WLO6JKHO.mjs")).ezzsWayOfCodingConfig;
  } catch (error) {
    process.stderr.write(
      `ezzs-way-of-coding: rules/index.ts failed to load, every rule is off: ${Error.isError(error) ? error.message : String(error)}
`
    );
    return void 0;
  }
}
var raw = await readStdin();
var config = await rulesConfig();
if (raw.trim().length !== 0 && config) {
  const parsed = JSON.parse(raw);
  const input = {
    ...parsed,
    claude_code_entrypoint: parseArgs({ allowPositionals: true }).positionals[0] || void 0
  };
  const output = await evaluateReminderHook(input, config);
  if (output) writeOutput(output);
}
