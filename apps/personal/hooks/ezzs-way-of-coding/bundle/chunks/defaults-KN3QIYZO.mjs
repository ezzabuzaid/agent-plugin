// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  typedByUser
} from "./chunk-5QAOXHLR.mjs";
import {
  sessionEvents
} from "./chunk-XDVN5BCV.mjs";
import {
  always
} from "./chunk-VJJMXKR2.mjs";
import "./chunk-DZJQHPRY.mjs";
import "./chunk-2UR44S2X.mjs";

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/defaults.ts
var HARVEST_SCAN = "SESSION HARVEST: Scan recent messages for unsaved user preferences, corrections, or clarifications.";
var HARVEST_ROUTE = "Before saving a correction, ask whether a machine could check it (a type, lint rule, git hook, CI step, agent hook or permission rule). If yes, follow the guardrail skill; if its check is not built in this session, save the memory and name the follow-up that will build it.";
var HARVEST_SCOPE = `Save only a rule meant to hold in later sessions. A correction about the current task or turn, or an instruction meant for this session ("just for now", "don't store this"), is not a memory: apply it in the work. When unsure, do not save.`;
var HARVEST_QUIET = "If nothing is new, do nothing silently.";
var defaultsRules = [
  {
    id: "session-ezzs-way",
    target: "session",
    events: sessionEvents,
    when: always,
    message: [
      "Ezz's coding defaults:",
      "- Start from the real implementation, call sites, generated artifacts, and current runtime state before answering or editing.",
      "- Build the full, long-term implementation, never a workaround or hidden tech debt.",
      "- No backward compatibility: break the API, migrate the data and force every host into the package's design; no aliases, shims, fallbacks or deprecated paths.",
      "- Decide a design from the leading tools' source and a measurement, never from preference.",
      '- Before changing a design, learn why it is so: the memories of every project (`memory recall "<topic>"`), the ADRs and the git history.',
      "- Take the newest stable release when you add or bump a dependency, not the smallest lane, and fix what it breaks; when a package misbehaves, move it to latest first.",
      "- Use a maintained dependency, the framework's own feature or a standard tool before writing our own; install size is no argument on the server.",
      "- Before building, list Ezz's own packages (zukhruf, deepagents, elt, sdk-it) and use them; report every gap you meet in them, with evidence, in the owning repo, and fix it there, never around it in the host.",
      "- State a cause, gap, cost or speed only after a probe or measurement, at the scope of that evidence; a subagent's claim is not evidence.",
      // Ezz 2026-12-03 (#7086): research goes to the named agent, and this hook is where the routing lives.
      "- Send research that needs a wide or deep read (how the leading tools or Ezz's repos do something, what a dependency offers, prior art, a map of a codebase) to the `coding:researcher` subagent, with a brief that names the question and the decision it serves, its kind (practice, offer, repo-map, prior-art or fact), what is in and out of scope, what is already known, and a report slug. Do quick lookups (one page, one grep, one version check) yourself.",
      // Ezz 2026-12-03 (#7087): when the reviewer ships, reviews route to it (coding 1.8.37).
      "- Send a review of a change (a commit, a diff, a plan step) or a check of a claim (a fix works, data or a doc matches its source) to the `coding:reviewer` subagent, with a brief that names the target and its base, the standard (ticket, plan step, ADR), the limits (no live or paid checks unless named) and a report slug. It never fixes; act on its findings yourself.",
      // Ezz 2026-12-05 (#7087): implementation briefs route to the implementer once its blind eval passes (study research/implementer-eval/result-2026-12-05.md: pass).
      "- Send an implementation or mechanical edit (a feature, a fix, a refactor, a migration, an edit across files) to the `coding:implementer` subagent, with a brief that names the Repo, the Change and its spec, a `Touch only:` line of the paths it may edit, the Gates to run and the Limits (long suites, installs, live or paid calls). It never commits; review its hand-back and commit it yourself.",
      "- Use the latest Node.js and JavaScript/TypeScript features; do not reach for legacy idioms or polyfills when a modern primitive exists.",
      "- Challenge contradictions and weak premises directly. Ask for clarification when intent is genuinely ambiguous, and prioritize truth over agreement.",
      "- When code or config you build calls an AI for auxiliary work (a prompt or agent hook, a script, a CI job), pin Claude Sonnet 5 for Claude and gpt-6.1-sol for OpenAI. Use a larger model only when that code documents a concrete capability gap."
    ].join("\n")
  },
  {
    id: "session-harvest",
    target: "prompt",
    events: ["UserPromptSubmit"],
    when: typedByUser,
    message: [
      HARVEST_SCAN,
      HARVEST_SCOPE,
      HARVEST_ROUTE,
      "If any, save them to auto-memory and update MEMORY.md. If a skill was used and the user gave feedback on it, save a reflection to ~/.claude/skills-reflections/<YYYY-MM-DD>-<skill-name>.md.",
      HARVEST_QUIET
    ].join(" ")
  }
];
export {
  defaultsRules
};
