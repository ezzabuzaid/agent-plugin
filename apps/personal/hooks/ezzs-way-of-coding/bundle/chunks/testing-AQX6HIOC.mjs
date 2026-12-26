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

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/testing.ts
var testingRules = [
  {
    id: "tests-before-risky-migration",
    target: "prompt",
    events: promptEvents,
    when: and(
      typedByUser,
      contentPattern(
        /\b(refactor|migrate|migration|move|restructure|rewrite)\b/i
      ),
      contentPattern(
        /\b(existing|behavior|flow|interaction|component|system|architecture)\b/i
      )
    ),
    message: "Before moving existing behavior, add scenario-based integration coverage for the end-to-end flows that must remain unchanged, then use those scenarios to verify parity after the migration."
  },
  // Mined from 8+ AGENTS.md files (reminders-curator, 2026-07-10).
  {
    id: "builtin-test-runner-discipline",
    target: "prompt",
    events: promptEvents,
    when: and(
      typedByUser,
      contentPattern(/\b(write|add|create|update|fix|generate|cover)\b/i),
      contentPattern(/\b(tests?|specs?|coverage|e2e)\b/i)
    ),
    message: "Use the runtime's built-in test runner and assert (node --test / bun test). In a Vite-based app, favour Vitest instead: it runs the app's own Vite config and transforms (JSX, CSS, aliases). Never jest or another test library. Exercise real behavior through integration and black-box tests against the public contract; if a test must reach into private or protected internals, rewrite it. Keep each test self-contained AAA with teardown in try/finally, or with using/await using when the resource has a disposer; no before/after lifecycle hooks and no pre-seeded shared state."
  }
];
export {
  testingRules
};
