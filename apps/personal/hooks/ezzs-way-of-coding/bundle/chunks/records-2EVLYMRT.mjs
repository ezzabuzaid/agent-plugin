// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import "./chunk-2UR44S2X.mjs";

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/records.ts
import { basename } from "node:path";
var SESSION_FOLDER_PATH = /(?:\/private)?\/tmp\/claude-\d+\/[^/\s*?[]+\/[^/\s*?[]+\//;
var SESSION_FOLDER_PATHS = new RegExp(SESSION_FOLDER_PATH.source, "g");
var POINTS_TO_READ = /\b(?:see|read|continue from|resume from|results?|outputs?|logs?|logging to|transcripts?|repro|patches|(?:is|are|lives?|sits?) in)\b|:\s*[`'"(]?$/i;
var POINTER_WINDOW = 80;
function pointsIntoSessionFolder(text) {
  for (const match of text.matchAll(SESSION_FOLDER_PATHS)) {
    if (text.startsWith("tasks/", match.index + match[0].length)) return true;
    const lineStart = text.lastIndexOf("\n", match.index) + 1;
    const before = text.slice(
      Math.max(lineStart, match.index - POINTER_WINDOW),
      match.index
    );
    if (POINTS_TO_READ.test(before)) return true;
  }
  return false;
}
function isTrackingRecord(filePath) {
  return /\/\.claude\/plans\/[^/]+\.md$/.test(filePath) || /\/\.claude\/projects\/[^/]+\/memory\//.test(filePath) || /^(?:HANDOFF|STATUS)/i.test(basename(filePath));
}
function newText(toolName, toolInput) {
  if (toolName === "Write" && typeof toolInput?.content === "string")
    return toolInput.content;
  if (toolName === "Edit" && typeof toolInput?.new_string === "string")
    return toolInput.new_string;
  return void 0;
}
var recordGuards = [
  {
    id: "tracking-record-outside-the-scratchpad",
    // The library denies when a guard throws; this guard must fail open.
    when: (input) => {
      try {
        const filePath = input.tool_input?.file_path;
        const text = newText(input.tool_name, input.tool_input);
        if (typeof filePath !== "string" || text === void 0 || !isTrackingRecord(filePath))
          return false;
        return SESSION_FOLDER_PATH.test(filePath) || pointsIntoSessionFolder(text);
      } catch {
        return false;
      }
    },
    deny: "A tracking record must outlive the session: move the file to ~/.claude/scratch/ or ~/.claude/plans/ and point there."
  }
];
export {
  recordGuards
};
