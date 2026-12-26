// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  typedByUser
} from "./chunk-4YN5EOEI.mjs";
import {
  promptEvents
} from "./chunk-XDVN5BCV.mjs";
import {
  and,
  contentPattern
} from "./chunk-J4AG7TI5.mjs";
import "./chunk-SFO62EIO.mjs";
import "./chunk-2UR44S2X.mjs";

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/change-safety.ts
var changeSafetyRules = [
  // Mined from 7+ AGENTS.md files (reminders-curator, 2026-07-10).
  {
    id: "preserve-existing-surface",
    target: "prompt",
    events: promptEvents,
    when: and(
      typedByUser,
      contentPattern(
        /\b(refactor|redesign|rework|simplify|clean ?up|migrate|rebuild|replace|consolidate|streamline|remove|rename)\b/i
      ),
      contentPattern(
        /\b(features?|ui|ux|screens?|pages?|components?|options?|settings?|buttons?|menus?|flows?|routes?|surface)\b/i
      )
    ),
    message: "Do not remove, hide, rename or change existing features, UI surface or behavior beyond the ask."
  },
  {
    id: "guard-destructive-mutations",
    target: "prompt",
    events: promptEvents,
    when: and(
      typedByUser,
      contentPattern(
        /\b(delete|remove|drop|truncate|prune|purge|wipe|destroy|cleanup|clean up)\b/i
      ),
      contentPattern(
        /\b(database|data|records?|rows?|table|schema|volume|bucket|files?|directory|account|users?|resource|deployment|environment)\b/i
      )
    ),
    message: "Before destructive mutation, confirm the exact target and scope, preserve unrelated persistent data, prefer a reversible or transactional path where possible, and verify the post-state before reporting success."
  },
  {
    id: "dependency-upgrade-discipline",
    target: "prompt",
    events: promptEvents,
    // The upgrade verb and the package word must be one phrase, in one
    // sentence: "update openai frameworks and related packages", "bump zod to
    // the latest", "which dependencies are outdated". As two words anywhere in
    // the prompt, they also matched "SDK" with "latest main" and "package" with
    // "version" in a pasted hand-off.
    when: and(
      typedByUser,
      contentPattern(
        /\b(?:upgrade|update|bump)\s+(?:\S*[^\s.;!?]\s+){0,4}(?:dependency|dependencies|deps|packages?|library|libraries|SDKs?|to (?:the )?latest)\b|\b(?:dependency|dependencies|deps|packages?|library|libraries|SDKs?)\s+(?:\S*[^\s.;!?]\s+){0,2}(?:outdated|upgrades?|updates?|bumps?)\b/i
      )
    ),
    message: "Read the manifests, lockfile and installed versions, then take the newest stable release and fix what it breaks."
  }
];
export {
  changeSafetyRules
};
