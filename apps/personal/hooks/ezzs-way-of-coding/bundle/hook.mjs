// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  evaluateReminderHook,
  readStdin,
  writeOutput
} from "./chunks/chunk-VJJMXKR2.mjs";
import "./chunks/chunk-DZJQHPRY.mjs";
import "./chunks/chunk-2UR44S2X.mjs";

// hook.ts
import { parseArgs } from "node:util";
async function rulesConfig() {
  try {
    return (await import("./chunks/rules-45DE2Q43.mjs")).ezzsWayOfCodingConfig;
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
  const [entrypoint] = parseArgs({ allowPositionals: true }).positionals;
  const parsed = JSON.parse(raw);
  if (typeof parsed === "object" && parsed !== null && "hook_event_name" in parsed && typeof parsed.hook_event_name === "string") {
    const input = {
      ...parsed,
      hook_event_name: parsed.hook_event_name,
      claude_code_entrypoint: entrypoint === "" ? void 0 : entrypoint
    };
    const output = await evaluateReminderHook(input, config);
    if (output) writeOutput(output);
  }
}
