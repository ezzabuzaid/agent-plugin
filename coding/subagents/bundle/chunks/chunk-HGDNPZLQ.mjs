// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  codeOf,
  expandHome,
  readText
} from "./chunk-ARTAVHBN.mjs";
import {
  ClaudeCodeAdapter,
  ClaudeCodeSubagent,
  SessionReadError
} from "./chunk-SYNYJSKD.mjs";

// src/handback.ts
var HANDBACK_WORDS = 300;
async function handbackReport(message) {
  const problems = [];
  const words = message.split(/\s+/).filter(Boolean).length;
  if (words > HANDBACK_WORDS)
    problems.push(
      `The hand-back has ${words} words; keep it to ${HANDBACK_WORDS} and leave the rest in the report.`
    );
  const path = message.match(/(?<![\w:/.~-])(?:~|\/)[^\s`'")\]]+\.md\b/)?.[0];
  const report = path ? await readText(expandHome(path)) : void 0;
  if (report === void 0)
    problems.push(
      path ? `The report ${path} does not exist; write it, then hand back its path.` : "The hand-back names no report file; write the report and name its path."
    );
  return { problems, report };
}

// src/transcript.ts
import { join } from "node:path";
function toolArguments(steps, name) {
  return steps.flatMap(
    (step) => step.source === "agent" ? (step.tool_calls ?? []).filter((call) => call.function_name === name).map((call) => call.arguments) : []
  );
}
async function subagentSteps(input) {
  const { transcript_path: sessionPath, agent_id: agentId } = input;
  if (typeof sessionPath !== "string" || !sessionPath.endsWith(".jsonl") || typeof agentId !== "string" || !agentId)
    return void 0;
  try {
    const { trajectory, diagnostics } = await new ClaudeCodeAdapter().read(
      ClaudeCodeSubagent.fromTranscriptPath(
        join(
          sessionPath.slice(0, -".jsonl".length),
          "subagents",
          `agent-${agentId}.jsonl`
        )
      ),
      { subagents: false }
    );
    return diagnostics.some(({ code }) => code === "invalid_json_line") ? void 0 : trajectory.steps;
  } catch (error) {
    if (error instanceof SessionReadError) return void 0;
    throw error;
  }
}
function claudeCode(extra) {
  const value = extra?.claude_code;
  return typeof value === "object" && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {};
}
function startsAgentTurn(step) {
  if (step.source !== "user" || typeof step.message !== "string") return false;
  const { is_meta: isMeta, origin } = claudeCode(step.extra);
  return isMeta === true ? origin === "coordinator" : step.message.length > 0;
}
function handedBackThisTurn(steps, toolUseId) {
  let earlier = false;
  for (const step of steps) {
    if (startsAgentTurn(step)) earlier = false;
    else if (step.source === "agent" && (step.tool_calls ?? []).some(
      (call) => call.function_name === "SubagentHandback" && call.tool_call_id !== toolUseId
    ))
      earlier = true;
  }
  return earlier;
}
function lastReply(steps) {
  for (const step of steps.toReversed()) {
    if (step.source !== "agent") continue;
    const text = typeof step.message === "string" ? step.message : step.message.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n");
    if (text.trim()) return text;
  }
  return "";
}

// src/writes.ts
import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { dirname } from "node:path";
import { promisify } from "node:util";
var WRITES = /* @__PURE__ */ new Set(["Edit", "Write", "NotebookEdit"]);
var git = promisify(execFile);
async function isFolder(path) {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    const code = codeOf(error);
    if (code === "ENOENT" || code === "ENOTDIR") return false;
    throw error;
  }
}
async function committable(path) {
  let folder = dirname(path);
  while (!await isFolder(folder)) {
    if (dirname(folder) === folder) return false;
    folder = dirname(folder);
  }
  try {
    await git("git", ["-C", folder, "check-ignore", "-q", "--", path]);
    return false;
  } catch (error) {
    const code = codeOf(error);
    if (code === 1) return true;
    if (code === 128) return false;
    throw error;
  }
}

export {
  handbackReport,
  toolArguments,
  subagentSteps,
  handedBackThisTurn,
  lastReply,
  WRITES,
  committable
};
