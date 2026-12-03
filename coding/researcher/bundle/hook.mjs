// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// src/hook.ts
import { text } from "node:stream/consumers";
var raw = await text(process.stdin);
if (raw.trim().length !== 0) {
  const input = JSON.parse(raw);
  if (input.agent_type === "coding:researcher") {
    const [
      { evaluateReminderHook, writeOutput },
      { researcherGuards, researcherReminders }
    ] = await Promise.all([
      import("./chunks/coding-agent-reminders-XQAB73UY.mjs"),
      import("./chunks/checks-TP5LALN3.mjs")
    ]);
    const output = await evaluateReminderHook(input, {
      reminders: researcherReminders,
      guards: researcherGuards
    });
    if (output) writeOutput(output);
  }
}
