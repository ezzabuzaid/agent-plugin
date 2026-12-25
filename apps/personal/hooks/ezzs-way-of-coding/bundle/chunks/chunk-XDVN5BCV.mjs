// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/events.ts
var sessionEvents = [
  "SessionStart",
  "Setup",
  "SubagentStart"
];
var promptEvents = [
  "UserPromptSubmit",
  "UserPromptExpansion"
];
var stopEvents = ["Stop", "SubagentStop"];

export {
  sessionEvents,
  promptEvents,
  stopEvents
};
