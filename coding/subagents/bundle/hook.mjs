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
      import("./chunks/checks-7VRMJKTK.mjs"),
      import("./chunks/feedback-SI2JHTWM.mjs")
    ]);
    return {
      guards: implementerGuards,
      reminders: [...implementerReminders, ...implementerFeedback]
    };
  },
  "coding:researcher": async () => {
    const { researcherGuards, researcherReminders } = await import("./chunks/checks-T5BTURAE.mjs");
    return { guards: researcherGuards, reminders: researcherReminders };
  },
  "coding:reviewer": async () => {
    const { reviewerGuards, reviewerReminders } = await import("./chunks/checks-G4XRW735.mjs");
    return { guards: reviewerGuards, reminders: reviewerReminders };
  }
};
var raw = await text(process.stdin);
if (raw.trim().length !== 0) {
  const input = JSON.parse(raw);
  const rules = rulesOf[input.agent_type ?? ""];
  if (rules) {
    const [{ evaluateReminderHook, writeOutput }, { guards, reminders }] = await Promise.all([
      import("./chunks/coding-agent-reminders-KFCUDYB2.mjs"),
      rules()
    ]);
    const output = await evaluateReminderHook(input, { reminders, guards });
    if (output) writeOutput(output);
  }
}
