// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  ClaudeCodeAdapter,
  ClaudeCodeSubagent,
  SessionReadError
} from "./chunk-SYNYJSKD.mjs";
import {
  codeOf
} from "./chunk-HFXJQWYZ.mjs";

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

// src/handback-rules.ts
function handbackRules({
  agent,
  id,
  problems
}) {
  const found = /* @__PURE__ */ new WeakMap();
  const notReady = (input) => [
    `${agent}'s report is not ready to hand back:`,
    ...(found.get(input) ?? []).map((problem) => `- ${problem}`)
  ];
  return {
    guard: {
      // Refused once per turn: a second hand-back goes through, so a check that
      // is wrong for one report cannot trap the agent. An unreadable transcript
      // lets the hand-back through.
      id: `${id}-handback-evidence`,
      when: async (input) => {
        const message = input.tool_input?.message;
        if (input.agent_type !== agent || input.tool_name !== "SubagentHandback" || typeof message !== "string")
          return false;
        const steps = await subagentSteps(input);
        if (!steps || handedBackThisTurn(steps, input.tool_use_id))
          return false;
        const list = await problems(message, steps);
        found.set(input, list);
        return list.length > 0;
      },
      deny: (input) => [
        ...notReady(input),
        "Fix these. If a check is wrong for this report, say why in the report and call SubagentHandback again; that call goes through."
      ].join("\n")
    },
    reminder: {
      // A subagent does not always get SubagentHandback: in the 2026-12-03 eval
      // (claude -p with dontAsk, project-only settings or a Haiku main thread)
      // the researcher ended with plain text, so its hand-back guard never ran.
      // Every run ends with SubagentStop, so the same checks run there. Feedback
      // on a stop makes the agent continue once; a continued stop goes through
      // (the library skips rules when stop_hook_active). A turn that already
      // called SubagentHandback was judged by the guard and is left alone.
      id: `${id}-report-evidence`,
      target: "stop-feedback",
      events: ["SubagentStop"],
      when: async (input) => {
        if (input.agent_type !== agent) return false;
        const steps = await subagentSteps(input);
        if (!steps || handedBackThisTurn(steps, void 0)) return false;
        const list = await problems(lastReply(steps), steps);
        found.set(input, list);
        return list.length > 0;
      },
      message: (input) => [
        ...notReady(input),
        "Fix these, then end your turn again. If a check is wrong for this report, say why in the report; your next stop goes through."
      ].join("\n")
    }
  };
}

// src/writes.ts
import { execFile } from "node:child_process";
import { realpath, stat } from "node:fs/promises";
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
async function workTreeRoot(folder) {
  try {
    const { stdout } = await git("git", [
      "-C",
      folder,
      "rev-parse",
      "--show-toplevel"
    ]);
    return stdout.trim() === await realpath(folder);
  } catch (error) {
    if (codeOf(error) === 128) return false;
    throw error;
  }
}
async function committable(path) {
  if (await isFolder(path) && await workTreeRoot(path)) return true;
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
  toolArguments,
  subagentSteps,
  handbackRules,
  WRITES,
  isFolder,
  committable
};
