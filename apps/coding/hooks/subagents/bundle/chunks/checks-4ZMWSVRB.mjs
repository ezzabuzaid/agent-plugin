// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  reviewProblems
} from "./chunk-2QX2COYZ.mjs";
import {
  gitSubcommand,
  programName,
  readableBash,
  simpleCommands
} from "./chunk-NGVR27RG.mjs";
import {
  WRITES,
  committable,
  handbackRules
} from "./chunk-FYI6IH7V.mjs";
import "./chunk-MVYZRIUZ.mjs";
import "./chunk-MZOW7UA7.mjs";
import {
  expandHome,
  handbackReport
} from "./chunk-TLF5LZ7F.mjs";
import "./chunk-KTVEKAIS.mjs";

// src/reviewer/checks.ts
import { resolve } from "node:path";
var AGENT = "coding:reviewer";
var GIT_WRITES = /* @__PURE__ */ new Set([
  "add",
  "am",
  "checkout",
  "cherry-pick",
  "clean",
  "commit",
  "merge",
  "mv",
  "pull",
  "push",
  "rebase",
  "reset",
  "restore",
  "revert",
  "rm",
  "stash",
  "switch",
  "tag"
]);
var INSTALLS = /* @__PURE__ */ new Set([
  "add",
  "ci",
  "i",
  "install",
  "link",
  "remove",
  "uninstall",
  "up",
  "update"
]);
var NX_WRITES = /* @__PURE__ */ new Set(["sync", "format", "format:write", "g", "generate"]);
function repoWrite(words) {
  const [program = "", ...rest] = words;
  const name = programName(program);
  if (name === "git") {
    const sub = gitSubcommand(rest);
    if (sub?.name === "apply" && !rest.includes("--check") && !rest.includes("--stat"))
      return "git apply";
    if (sub?.name === "stash" && ["list", "show"].includes(sub.args[0] ?? ""))
      return void 0;
    if (sub !== void 0 && GIT_WRITES.has(sub.name)) return `git ${sub.name}`;
  }
  const [verb = ""] = rest;
  if (["npm", "pnpm", "yarn", "bun"].includes(name) && INSTALLS.has(verb))
    return `${name} ${verb}`;
  if (name === "nx" && NX_WRITES.has(verb)) return `nx ${verb}`;
  if (name === "prettier" && (rest.includes("--write") || rest.includes("-w")))
    return "prettier --write";
  if (name === "eslint" && rest.includes("--fix")) return "eslint --fix";
  return void 0;
}
async function repoChange(input) {
  const start = input.cwd ?? "/";
  const { tool_name: tool } = input;
  if (tool === void 0) return void 0;
  if (WRITES.has(tool)) {
    const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
    if (typeof target !== "string" || target === "") return void 0;
    return await committable(resolve(start, expandHome(target))) ? `${tool} ${target}` : void 0;
  }
  const command = input.tool_input?.command;
  if (tool !== "Bash" || typeof command !== "string") return void 0;
  for (const { words, redirects, cwd } of simpleCommands(command, start)) {
    const write = repoWrite(words);
    if (write !== void 0) return write;
    for (const target of redirects)
      if (await committable(resolve(cwd, expandHome(target))))
        return `> ${target}`;
  }
  return void 0;
}
var found = /* @__PURE__ */ new WeakMap();
var handback = handbackRules({
  agent: AGENT,
  id: "reviewer",
  problems: async (message) => {
    const { problems, report } = await handbackReport(message);
    return report === void 0 ? problems : [...problems, ...await reviewProblems(report)];
  }
});
var reviewerGuards = [
  readableBash({ agent: AGENT, id: "reviewer" }),
  {
    // Ezz 2026-12-04: the reviewer is always read-only; a verify-and-fix brief
    // goes to the implementer. November's change reviewers made no repo edit
    // when told; the 2 verify runs that edited had briefs that allowed it.
    id: "reviewer-read-only",
    when: async (input) => {
      if (input.agent_type !== AGENT) return false;
      const change = await repoChange(input);
      if (change !== void 0) found.set(input, [change]);
      return change !== void 0;
    },
    deny: (input) => [
      `${AGENT} is read-only: it judges and reports, and never changes a repo (refused: ${(found.get(input) ?? []).join(", ")}).`,
      "Probes and their data go to a scratch folder; the report goes to ~/.claude/scratch/review/<slug>.md. A fix goes back to the main session as a finding."
    ].join("\n")
  },
  handback.guard
];
var reviewerReminders = [handback.reminder];
export {
  AGENT,
  reviewerGuards,
  reviewerReminders
};
