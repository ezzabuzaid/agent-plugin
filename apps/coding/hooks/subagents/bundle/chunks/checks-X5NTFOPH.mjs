// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  reportProblems
} from "./chunk-JCRDBGJJ.mjs";
import {
  WRITES,
  committable,
  handbackRules,
  toolArguments
} from "./chunk-DGJI25UY.mjs";
import "./chunk-OB2PXJHX.mjs";
import {
  handbackReport
} from "./chunk-HFXJQWYZ.mjs";
import "./chunk-KTVEKAIS.mjs";

// src/researcher/checks.ts
import { resolve } from "node:path";
var AGENT = "coding:researcher";
var MEMORY_RECALL = /\bmemory recall\b/;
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
  if (!commands.some((command) => MEMORY_RECALL.test(command)))
    problems.push(
      `Ezz's own record was not searched: run \`memory recall "<topic>"\` before you hand back; when no \`memory\` command is on PATH, the failed attempt is enough.`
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
var handback = handbackRules({
  agent: AGENT,
  id: "researcher",
  problems: async (message, steps) => {
    const { problems, report } = await handbackReport(message);
    if (report === void 0) return problems;
    return [
      ...problems,
      ...await reportProblems(report),
      ...runProblems(steps, report)
    ];
  }
});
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
  handback.guard
];
var researcherReminders = [handback.reminder];
export {
  AGENT,
  researcherGuards,
  researcherReminders,
  runProblems
};
