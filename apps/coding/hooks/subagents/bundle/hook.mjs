// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// src/hook.ts
import { text } from "node:stream/consumers";
var rulesOf = {
  "coding:implementer": async () => {
    const [
      { implementerGuards, implementerReminders },
      { implementerFeedback }
    ] = await Promise.all([
      import("./chunks/checks-D2V77QCQ.mjs"),
      import("./chunks/feedback-OSLG6BB4.mjs")
    ]);
    return {
      guards: implementerGuards,
      reminders: [...implementerReminders, ...implementerFeedback]
    };
  },
  "coding:researcher": async () => {
    const { researcherGuards, researcherReminders } = await import("./chunks/checks-VDQOKHVA.mjs");
    return { guards: researcherGuards, reminders: researcherReminders };
  },
  "coding:reviewer": async () => {
    const { reviewerGuards, reviewerReminders } = await import("./chunks/checks-UBHYFYSJ.mjs");
    return { guards: reviewerGuards, reminders: reviewerReminders };
  }
};
var isHookInput = (value) => typeof value === "object" && value !== null && "hook_event_name" in value && typeof value.hook_event_name === "string";
var raw = await text(process.stdin);
if (raw.trim().length !== 0) {
  const input = JSON.parse(raw);
  const rules = isHookInput(input) ? rulesOf[input.agent_type ?? ""] : void 0;
  if (isHookInput(input) && rules) {
    const [{ evaluateReminderHook, writeOutput }, { guards, reminders }] = await Promise.all([
      import("./chunks/coding-agent-reminders-JLYYKXJ3.mjs"),
      rules()
    ]);
    const output = await evaluateReminderHook(input, { reminders, guards });
    if (output) writeOutput(output);
  }
}
