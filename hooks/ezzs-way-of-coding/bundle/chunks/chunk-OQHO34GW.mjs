// Built from hook.ts and rules/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  stopEvents
} from "./chunk-4XOMYMQU.mjs";
import {
  ClaudeCodeAdapter,
  ClaudeCodeSession,
  ClaudeCodeSubagent,
  SessionReadError
} from "./chunk-GSEBAQ72.mjs";

// rules/transcript.ts
import { join } from "node:path";
async function transcriptSteps(session) {
  try {
    const { trajectory } = await new ClaudeCodeAdapter().read(session, {
      subagents: false
    });
    return trajectory.steps;
  } catch (error) {
    if (error instanceof SessionReadError) return [];
    throw error;
  }
}
async function wholeTranscriptSteps(session) {
  try {
    const { trajectory, diagnostics } = await new ClaudeCodeAdapter().read(
      session,
      { subagents: false }
    );
    return diagnostics.some(({ code }) => code === "invalid_json_line") ? void 0 : trajectory.steps;
  } catch (error) {
    if (error instanceof SessionReadError) return void 0;
    throw error;
  }
}
async function subagentSteps(input) {
  const { transcript_path: sessionPath, agent_id: agentId } = input;
  if (typeof sessionPath !== "string" || !sessionPath.endsWith(".jsonl") || typeof agentId !== "string" || !agentId)
    return void 0;
  return wholeTranscriptSteps(
    ClaudeCodeSubagent.fromTranscriptPath(
      join(
        sessionPath.slice(0, -".jsonl".length),
        "subagents",
        `agent-${agentId}.jsonl`
      )
    )
  );
}
function startsAgentTurn(step) {
  if (step.source !== "user" || typeof step.message !== "string") return false;
  const { is_meta: isMeta, origin } = claudeCode(step.extra);
  return isMeta === true ? origin === "coordinator" : step.message.length > 0;
}
function handbackIds(step) {
  if (step.source !== "agent") return [];
  return (step.tool_calls ?? []).filter((call) => call.function_name === "SubagentHandback").map((call) => call.tool_call_id);
}
async function handedBackThisTurn(input) {
  const steps = await subagentSteps(input);
  if (!steps) return true;
  let earlier = false;
  for (const step of steps) {
    if (startsAgentTurn(step)) earlier = false;
    else if (handbackIds(step).some((id) => id !== input.tool_use_id))
      earlier = true;
  }
  return earlier;
}
function claudeCode(extra) {
  const value = extra?.claude_code;
  return typeof value === "object" && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {};
}

// rules/verification.ts
var unverifiedClaim = /(?:(?<![-\w])(?<!call(?:ed|ing)? (?:it |them |this |something |anything |behavior )?)unverified(?![-\w])|\b(?:not (?:yet )?(?:been )?(?:verified|confirmed|tested|exercised) live|not (?:yet )?(?:been )?verified|could(?:n't| not) (?:verify|confirm|test)|did(?:n't| not) (?:verify|probe|test)(?: (?:it|this|them))? live|(?:synthetic|mock(?:ed)?) (?:tests?|fixtures?) only|covered (?:only )?by (?:synthetic|mock(?:ed)?) (?:tests?|fixtures?)(?: only)?|untested live|without (?:a )?live (?:check|verification|probe))\b)/i;
function prose(text) {
  return text.replaceAll(
    /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[^\n]*$|(?![\s\S]))/gm,
    " "
  ).replaceAll(/`[^`]*`/g, " ").replaceAll(
    /"[^"\n]*"|“[^”\n]*”|‘[^’\n]*’|(?<![\w'])'[^'\n]+'(?![\w'])/g,
    " "
  );
}
async function finalAssistantText(input) {
  if (typeof input.last_assistant_message === "string")
    return prose(input.last_assistant_message);
  const subagentStop = input.hook_event_name === "SubagentStop";
  const path = subagentStop ? input.agent_transcript_path : input.transcript_path;
  if (typeof path !== "string" || !path) return "";
  const session = subagentStop ? ClaudeCodeSubagent.fromTranscriptPath(path) : ClaudeCodeSession.fromTranscriptPath(path);
  let last = "";
  for (const step of await transcriptSteps(session)) {
    if (step.source === "agent" && typeof step.message === "string" && step.message)
      last = step.message;
  }
  return prose(last);
}
var verificationRules = [
  {
    id: "live-verify-before-unverified",
    target: "stop-feedback",
    events: stopEvents,
    when: async (input) => unverifiedClaim.test(await finalAssistantText(input)),
    message: [
      "Your final message reports something as unverified, untested live, or covered only by synthetic tests. Do not hand that gap to the user; close it before stopping.",
      "- Run the live check now: widen the probe to the full history instead of a sample window, create real objects in the real app (then delete them and confirm with a fresh read), and use earlier evidence that the data exists.",
      '- Leave it unverified only when the environment genuinely cannot produce it. Then name the exact blocker (missing permission, credential, account, hardware, or a user action) and what the user must do to unblock it. "I did not check" is not a blocker.'
    ].join("\n")
  }
];
var verificationGuards = [
  {
    id: "live-verify-before-handback",
    // The library denies when a guard throws; this guard must fail open.
    when: async (input) => {
      try {
        const message = input.tool_input?.message;
        return input.tool_name === "SubagentHandback" && typeof message === "string" && unverifiedClaim.test(prose(message)) && !await handedBackThisTurn(input);
      } catch {
        return false;
      }
    },
    deny: [
      "Your report hands an unverified gap to your caller. Close it before you hand back: run the live check now.",
      "- Leave it unverified only when the environment genuinely cannot produce it. Then name the exact blocker (missing permission, credential, account, hardware, or a user action) in the report and call SubagentHandback again; that call goes through."
    ].join("\n")
  }
];

export {
  transcriptSteps,
  claudeCode,
  prose,
  finalAssistantText,
  verificationRules,
  verificationGuards
};
