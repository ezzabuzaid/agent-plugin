// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  ClaudeCodeAdapter,
  ClaudeCodeSession
} from "./chunk-SFO62EIO.mjs";

// ../../../../node_modules/@deepagents/experimental/dist/coding-agent-reminders/index.js
async function evaluateReminderHook(input, config) {
  const guardMatch = input.hook_event_name === "PreToolUse" ? await firstMatchingGuard(input, config.guards) : void 0;
  if (guardMatch) {
    return {
      hookSpecificOutput: {
        hookEventName: input.hook_event_name,
        permissionDecision: "deny",
        permissionDecisionReason: `[guard:${guardMatch.rule.id}]
${guardMatch.errorReason ?? resolveGuardReason(guardMatch.rule, input)}`
      }
    };
  }
  const reminders = await matchingReminders(input, config.reminders);
  if (reminders.length === 0) return void 0;
  return {
    hookSpecificOutput: {
      hookEventName: input.hook_event_name,
      additionalContext: reminders.join("\n\n")
    }
  };
}
async function firstMatchingGuard(input, guards) {
  for (const rule of guards) {
    try {
      if (await rule.when(input)) return { rule };
    } catch (error) {
      console.error(`Guard "${rule.id}" predicate failed`, error);
      return {
        rule,
        errorReason: `Guard "${rule.id}" failed to evaluate; denying by default.`
      };
    }
  }
  return void 0;
}
async function matchingReminders(input, reminders) {
  const continued = input.stop_hook_active === true && (input.hook_event_name === "Stop" || input.hook_event_name === "SubagentStop");
  let chainFeedback;
  const matched = [];
  for (const rule of reminders) {
    if (!rule.events.some((event) => event === input.hook_event_name)) continue;
    if (continued && rule.continuedStops !== "once") continue;
    const marker = `[${rule.target}:${rule.id}]`;
    try {
      if (continued) {
        chainFeedback ??= feedbackSinceHumanTurn(input.transcript_path);
        if (hasMarker(await chainFeedback, marker)) continue;
      }
      if (!await rule.when(input)) continue;
      matched.push(`${marker}
${resolveText(rule.message, input)}`);
    } catch (error) {
      console.error(`Reminder "${rule.id}" evaluation failed`, error);
    }
  }
  return matched;
}
async function feedbackSinceHumanTurn(transcriptPath) {
  if (transcriptPath === void 0) {
    throw new Error(
      "The continued stop has no transcript_path, so the chain feedback cannot be read."
    );
  }
  const { trajectory } = await new ClaudeCodeAdapter().read(
    ClaudeCodeSession.fromTranscriptPath(transcriptPath),
    { subagents: false }
  );
  const feedback = [];
  for (const step of trajectory.steps.toReversed()) {
    const claudeCode = step.extra?.claude_code;
    if (!isRecord(claudeCode)) continue;
    if (step.source === "user" && claudeCode.origin === "human" && claudeCode.queued !== true)
      break;
    const { attachment } = claudeCode;
    if (step.source === "system" && isRecord(attachment) && attachment.type === "hook_additional_context" && Array.isArray(attachment.content)) {
      feedback.push(
        ...attachment.content.filter(
          (part) => typeof part === "string"
        )
      );
    }
  }
  return feedback;
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function hasMarker(feedback, marker) {
  return feedback.some((text) => text.split("\n").includes(marker));
}
function resolveText(value, input) {
  return typeof value === "function" ? value(input) : value;
}
function resolveGuardReason(rule, input) {
  try {
    return resolveText(rule.deny, input);
  } catch (error) {
    console.error(`Guard "${rule.id}" denial message failed`, error);
    return `Guard "${rule.id}" matched but its denial message failed; denying by default.`;
  }
}
async function readStdin() {
  const chunks = await Array.fromAsync(
    process.stdin,
    (chunk) => Buffer.from(chunk)
  );
  return Buffer.concat(chunks).toString("utf8");
}
function writeOutput(output) {
  process.stdout.write(`${JSON.stringify(output)}
`);
}
var always = () => true;
var and = (...predicates) => async (ctx) => {
  for (const predicate of predicates) {
    if (!await predicate(ctx)) return false;
  }
  return true;
};
var or = (...predicates) => async (ctx) => {
  for (const predicate of predicates) {
    if (await predicate(ctx)) return true;
  }
  return false;
};
var not = (predicate) => async (ctx) => !await predicate(ctx);
function contentText(ctx) {
  return [ctx.prompt, ctx.command_name, ctx.command_args].filter((value) => typeof value === "string").join(" ");
}
var contentPattern = (pattern) => (ctx) => {
  pattern.lastIndex = 0;
  return pattern.test(contentText(ctx));
};

export {
  evaluateReminderHook,
  readStdin,
  writeOutput,
  always,
  and,
  or,
  not,
  contentPattern
};
