// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  always
} from "./chunk-VJJMXKR2.mjs";
import "./chunk-DZJQHPRY.mjs";
import "./chunk-2UR44S2X.mjs";

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/scope.ts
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
  },
  {
    id: "friction-log",
    target: "session",
    events: ["SessionStart", "Setup"],
    when: always,
    message: [
      "When you finish a task, say what slowed you down. The user asks for this in the final report of every task: it is part of the answer, not a side remark. A turn that only answers a question has no task to report on.",
      "- Friction is what cost you time or calls, also when you got past it: a flaky test, a broken script, a stale doc, a slow gate, a hook, guard or rule that refused correct work, an instruction that was wrong or unclear. Friction you got past is not completed work.",
      "- Name the two that cost you most, the worst first, each with what happened, how to reproduce it and what it cost you. The cost is a count from your own transcript (reruns, refused calls, minutes waited); name a cause only when you probed it. With no friction, say so in one line.",
      "- Each friction you did not fix is its own `agent-backlog` item, filed as the capture rule says, with a title that starts `friction:` and the same three facts in `--description`. The limit of two ranks the report; it does not limit what you file.",
      "- Fix a small one in the path of the task when you meet it, and report it as fixed. Friction outside the task is filed, not fixed.",
      "- A third-party tool's friction is named in the report when it is one of the two; it stays out of the backlog.",
      "- A subagent reports its friction on the `Open:` line of its hand-back; rank and file it with your own."
    ].join("\n")
  }
];
export {
  scopeRules
};
