// Built from hook.ts and rules/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  always
} from "./chunk-GSNJ3EFZ.mjs";
import "./chunk-NTSQBUNR.mjs";
import "./chunk-66BOEFZ3.mjs";

// rules/scope.ts
var scopeRules = [
  {
    id: "capture-out-of-scope-followups",
    target: "session",
    events: ["SessionStart", "Setup"],
    when: always,
    message: [
      "Keep the active user request as the execution scope.",
      '- When the work exposes a concrete, actionable follow-up that is valuable but unnecessary to complete the active request, do not expand the task. Add it with `agent-backlog items create --title "<title>"`, briefly report the captured item, then continue the active task.',
      "- Classify each stored item on both axes: `--kind feature|defect|risk|debt` (what the item is) and `--work-type business|internal|change|unplanned` (how the work entered: planned follow-ups are usually `internal` or `change`; incident-driven ones `unplanned`).",
      '- When an item can start only after something, give that as a condition option on `items create` (or later with `agent-backlog conditions add <item>`), never as "Trigger:" prose: `--blocked-by <item>` (another item is done), `--published <pkg@range>` (npm has a version in the range), `--clean <repo:glob>` (no uncommitted file there, such as paths a peer holds), `--event "<event>"` (an event or a judgement, such as a third consumer). A question for the user is `agent-backlog conditions add <item> --question "<question>"`; read `agent-backlog conditions list --kind decision` before you ask one again.',
      "- Required blockers and explicit user additions remain in scope. Do not capture vague suggestions, speculative cleanup, or completed work.",
      "- A problem in the user's own hooks, skills or plugins (agent-plugin, `~/.claude/hooks`, `~/.agents/skills`) is filed in agent-plugin: `agent-backlog items create --repository agent-plugin`; a problem in agent-backlog itself or its backlog-tickets mod is filed in `--repository agent-backlog`. A problem in a third-party tool (an upstream bug, Claude Code itself) is not filed: mention it once in your reply instead.",
      "- If `agent-backlog` fails, do not claim the item was stored; follow its configuration guidance or report the failure."
    ].join("\n")
  }
];
export {
  scopeRules
};
