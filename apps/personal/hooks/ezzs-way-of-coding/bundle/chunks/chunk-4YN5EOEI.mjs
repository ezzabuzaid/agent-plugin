// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  contentPattern,
  not
} from "./chunk-J4AG7TI5.mjs";

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/intent.ts
var RELAYED_PROMPT = /^(?:Another Claude session sent a message:\n)?<(?:agent-message|cross-session-message) |^<task-notification>\n|^(?:Your claude\.ai usage limit has reset|Your claude\.ai usage is available again before the usage-limit reset|You can continue now)\. Continue the task you were working on when the (?:usage )?limit was reached;/;
var typedByUser = not(contentPattern(RELAYED_PROMPT));
function asksAQuestion(text) {
  if (/<command-name>\/(?:[\w-]+:)?wait-what<\/command-name>/.test(text))
    return true;
  const words = text.replaceAll(/<[^>]+>[^<]*<\/[^>]+>/g, " ").trim();
  if (/^https?:\/\/\S+$/.test(words)) return true;
  const lastLine = words.split("\n").filter(Boolean).at(-1) ?? "";
  return lastLine.includes("?") || /^(?:what|why|how|is|are|can|do|does|did|where|which|who|should|could|would|will|have|has)\b[^.!]*$/i.test(
    words
  );
}
var asksToBuild = contentPattern(
  /\b(implement|build|add|create|change)\b/i
);

export {
  RELAYED_PROMPT,
  typedByUser,
  asksAQuestion,
  asksToBuild
};
