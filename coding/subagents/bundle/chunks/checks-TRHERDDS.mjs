// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  reportProblems
} from "./chunk-EOWN4X64.mjs";
import {
  WRITES,
  committable,
  handedBackThisTurn,
  lastReply,
  subagentSteps,
  toolArguments
} from "./chunk-AB6VA4GK.mjs";
import {
  handbackReport
} from "./chunk-5PQTEMAB.mjs";
import "./chunk-SYNYJSKD.mjs";
import "./chunk-KTVEKAIS.mjs";

// src/researcher/checks.ts
import { resolve } from "node:path";
var AGENT = "coding:researcher";
var MEMORY_RECALL = "memory-curator/memory/cli.ts recall";
function retrieved(url, evidence) {
  const bare = url.replace(/[#?].*$/, "").replace(/\/+$/, "").toLowerCase();
  if (evidence.includes(bare)) return true;
  const repo = bare.match(
    /^https?:\/\/(?:github\.com|raw\.githubusercontent\.com|api\.github\.com\/repos)\/([\w.-]+\/[\w.-]+)/
  )?.[1];
  if (repo) return evidence.includes(repo.replace(/\.git$/, ""));
  const name = bare.match(
    /^https?:\/\/(?:www\.)?npmjs\.com\/package\/((?:@[\w.-]+\/)?[\w.-]+)/
  )?.[1];
  if (name)
    return new RegExp(
      `npm (?:view|pack|info|show) ${name.replaceAll(".", "\\.")}\\b`
    ).test(evidence);
  return false;
}
function runProblems(steps, report) {
  const problems = [];
  const commands = toolArguments(steps, "Bash").map((args) => args.command).filter((command) => typeof command === "string");
  if (!commands.some((command) => command.includes(MEMORY_RECALL)))
    problems.push(
      `Ezz's own record was not searched: run \`node ~/.claude/skills/memory-curator/memory/cli.ts recall "<topic>"\` before you hand back.`
    );
  const evidence = [
    ...commands,
    ...toolArguments(steps, "WebFetch").map((args) => String(args.url ?? ""))
  ].join("\n").toLowerCase();
  const prose = report.replace(
    /^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[^\S\n]*$|`[^`\n]+`/gm,
    " "
  );
  const unfetched = [
    ...new Set(prose.match(/https?:\/\/[^\s)>\]`'"|]+/g) ?? [])
  ].filter((url) => !retrieved(url, evidence));
  if (unfetched.length > 0)
    problems.push(
      `These URLs were cited but never retrieved in this run; fetch them or mark the finding unproven: ${unfetched.slice(0, 10).join(" ")}`
    );
  return problems;
}
async function handbackProblems(message, steps) {
  const { problems, report } = await handbackReport(message);
  if (report === void 0) return problems;
  return [
    ...problems,
    ...await reportProblems(report),
    ...runProblems(steps, report)
  ];
}
var found = /* @__PURE__ */ new WeakMap();
var researcherGuards = [
  {
    // Ezz 2026-12-03: the researcher reads and reports; it never changes a file
    // a repo could commit. November's research runs wrote 142 files: 129
    // outside any repo, 8 git-ignored, 5 committable (3 of them mutex source
    // and docs). Its report goes to scratch; the main session copies it.
    id: "researcher-writes-uncommittable-only",
    when: async (input) => {
      if (input.agent_type !== AGENT) return false;
      if (!WRITES.has(input.tool_name ?? "")) return false;
      const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
      if (typeof target !== "string" || target === "") return false;
      return committable(resolve(input.cwd ?? "/", target));
    },
    deny: [
      `${AGENT} writes only files git cannot commit: it reads and reports, and never changes a repo.`,
      "Write the report to ~/.claude/scratch/research/<slug>.md, or to the scratch path the brief names. The main session copies a report into a repo and files the backlog items."
    ].join("\n")
  },
  {
    // Ezz 2026-12-03 (#7100): "if anything there could be done in code then it
    // should be". In the blind tests a researcher read neither the repo it advised
    // nor the memories, and another cited an absence it never searched for.
    // Refused once per turn: a second hand-back goes through, so a check that is
    // wrong for one report cannot trap the agent. An unreadable transcript lets
    // the hand-back through.
    id: "researcher-handback-evidence",
    when: async (input) => {
      const message = input.tool_input?.message;
      if (input.agent_type !== AGENT || input.tool_name !== "SubagentHandback" || typeof message !== "string")
        return false;
      const steps = await subagentSteps(input);
      if (!steps || handedBackThisTurn(steps, input.tool_use_id)) return false;
      const problems = await handbackProblems(message, steps);
      found.set(input, problems);
      return problems.length > 0;
    },
    deny: (input) => [
      `${AGENT}'s report is not ready to hand back:`,
      ...(found.get(input) ?? []).map((problem) => `- ${problem}`),
      "Fix these. If a check is wrong for this report, say why in the report and call SubagentHandback again; that call goes through."
    ].join("\n")
  }
];
var researcherReminders = [
  {
    // A subagent does not always get SubagentHandback: in the 2026-12-03 eval
    // (claude -p with dontAsk, project-only settings or a Haiku main thread) the
    // researcher ended with plain text, so researcher-handback-evidence never ran.
    // Every run ends with SubagentStop, so the same checks run there. Feedback on
    // a stop makes the agent continue once; a continued stop goes through
    // (the library skips rules when stop_hook_active). A turn that already
    // called SubagentHandback was judged by the guard and is left alone.
    id: "researcher-report-evidence",
    target: "stop-feedback",
    events: ["SubagentStop"],
    when: async (input) => {
      if (input.agent_type !== AGENT) return false;
      const steps = await subagentSteps(input);
      if (!steps || handedBackThisTurn(steps, void 0)) return false;
      const problems = await handbackProblems(lastReply(steps), steps);
      found.set(input, problems);
      return problems.length > 0;
    },
    message: (input) => [
      `${AGENT}'s report is not ready to hand back:`,
      ...(found.get(input) ?? []).map((problem) => `- ${problem}`),
      "Fix these, then end your turn again. If a check is wrong for this report, say why in the report; your next stop goes through."
    ].join("\n")
  }
];
export {
  AGENT,
  researcherGuards,
  researcherReminders,
  runProblems
};
