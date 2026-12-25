// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import "./chunk-2UR44S2X.mjs";

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/dialog.ts
var QUESTION_LIMIT = 150;
var DESCRIPTION_LIMIT = 100;
function longerThan(value, limit) {
  return typeof value === "string" && value.length > limit;
}
function overLimit(question) {
  if (typeof question !== "object" || question === null) return false;
  if ("question" in question && longerThan(question.question, QUESTION_LIMIT))
    return true;
  const options = "options" in question ? question.options : void 0;
  return Array.isArray(options) && options.some(
    (option) => typeof option === "object" && option !== null && "description" in option && longerThan(option.description, DESCRIPTION_LIMIT)
  );
}
var dialogGuards = [
  {
    id: "dialog-only-asks",
    // The library denies when a guard throws; this guard must fail open.
    when: (input) => {
      try {
        const questions = input.tool_input?.questions;
        return input.tool_name === "AskUserQuestion" && Array.isArray(questions) && questions.some(overLimit);
      } catch {
        return false;
      }
    },
    deny: `The dialog only asks: put the explanation in the chat, in plain words, then ask a one-line question with short labels (your pick first). Limits: a question of ${QUESTION_LIMIT} characters, an option description of ${DESCRIPTION_LIMIT}.`
  }
];
export {
  dialogGuards
};
