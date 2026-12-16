// Built from hook.ts and rules/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// rules/events.ts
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
