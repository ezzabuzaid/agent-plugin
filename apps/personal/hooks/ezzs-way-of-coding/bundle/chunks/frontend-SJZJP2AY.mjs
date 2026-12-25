// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  typedByUser
} from "./chunk-5QAOXHLR.mjs";
import {
  promptEvents
} from "./chunk-XDVN5BCV.mjs";
import {
  and,
  contentPattern
} from "./chunk-VJJMXKR2.mjs";
import "./chunk-DZJQHPRY.mjs";
import "./chunk-2UR44S2X.mjs";

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/frontend.ts
var frontendRules = [
  // Mined from text2sql + global CLAUDE.md (reminders-curator, 2026-07-10).
  {
    id: "ascii-before-ui",
    target: "prompt",
    events: promptEvents,
    // The verb and the UI word must be one phrase, at most three words apart
    // in one sentence. As two words anywhere in the prompt, they also matched
    // "build" and "page" in a pasted log and "update(page.text)" in code.
    when: and(
      typedByUser,
      contentPattern(
        /\b(?:implement|build|add|create|change|redesign|update|make(?!\s+sure))\s+(?:\S*[^\s.;!?]\s+){0,3}(?:ui|ux|frontend|screens?|pages?|layouts?|views?|modals?|forms?|dashboards?|widgets?|components?)\b/i
      )
    ),
    message: "UI work starts with an ASCII wireframe and explicit user approval before implementation, with the repo design contract (e.g. DESIGN.md) read in full \u2014 alignment first prevents rework."
  }
];
export {
  frontendRules
};
