// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  always
} from "./chunk-J4AG7TI5.mjs";
import "./chunk-SFO62EIO.mjs";
import "./chunk-2UR44S2X.mjs";

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/failures.ts
import { stripVTControlCharacters } from "node:util";
var FAILED_RESULT_PREFIX = /^(?:Error: |The user doesn't want to proceed with this tool use|Permission to use |Permission for this )/;
var resultTexts = (response) => {
  if (typeof response === "string") return [response];
  if (Array.isArray(response)) {
    return response.flatMap(
      (block) => typeof block === "object" && block !== null && "text" in block && typeof block.text === "string" ? [block.text] : []
    );
  }
  return [];
};
var batchHasFailedCall = (ctx) => (ctx.tool_calls ?? []).some(
  (call) => resultTexts(call.tool_response).some(
    (text) => FAILED_RESULT_PREFIX.test(text)
  )
);
var DIAGNOSTIC_LINE = [
  /^(?:error|fatal|panic)(?:\[\w+\])?: /i,
  // fatal: not a git repository
  /^[\w.-]+: (?:fatal error|error|fatal):/i,
  // ugrep: error: error at position 93
  /^Traceback \(most recent call last\):/,
  /^(?:[\w$]+\.)*(?:[A-Z]\w*)?(?:Error|Exception): /,
  // TypeError: x is not a function
  /^npm (?:ERR!|error) /,
  /^(?:ba|z|k|da)?sh: /
  // zsh: command not found: foo
];
var TSC_DIAGNOSTIC = /^(?:[\w@./-]+: )?(?:[^\s("'`]+\(\d+,\d+\): |[^\s:"'`]+:\d+:\d+ - )?error TS\d+: /;
var STDERR_FAILURE = /\b(?:error|fatal|failed|exception|traceback|not found|permission denied|no such file or directory|cannot)\b/i;
var COMMAND_PREFIXES = /* @__PURE__ */ new Set([
  "sudo",
  "xargs",
  "time",
  "env",
  "command",
  "exec",
  "nohup",
  "then",
  "do",
  "else",
  "!"
]);
var HEREDOC_BODY = /<<-?\s*(['"]?)(\w+)\b\1([^\n]*)\n[\s\S]*?\n[^\S\n]*\2(?=\n|$)/g;
var UNENDED_HEREDOC = /^((?:(?!\(\()[^'"<#[{\\])*)<<-?[ \t]*(['"]?)(?!\d)(\w+)\2(?=[\s;&|<>)])([^\n]*)\n(?![\s\S]*\b\3\b)[\s\S]*/;
function programsOf(command) {
  const programs = /* @__PURE__ */ new Set();
  const commands = command.replaceAll(HEREDOC_BODY, "$3").replace(UNENDED_HEREDOC, "$1$4");
  for (const segment of commands.split(/\|\|?|&&|\$\(|[;\n`(]/)) {
    const words = segment.trim().split(/\s+/);
    const program = words.find((word) => !COMMAND_PREFIXES.has(word) && !/^\w+=/.test(word))?.split("/").at(-1);
    if (program !== void 0 && program !== "") programs.add(program);
  }
  return programs;
}
var streamsOf = (response) => {
  if (typeof response === "string") return { stdout: response, stderr: "" };
  if (typeof response !== "object" || response === null)
    return { stdout: "", stderr: "" };
  const stdout = "stdout" in response ? response.stdout : void 0;
  const stderr = "stderr" in response ? response.stderr : void 0;
  return {
    stdout: typeof stdout === "string" ? stdout : "",
    stderr: typeof stderr === "string" ? stderr : ""
  };
};
var bashOutputHasDiagnostic = (ctx) => {
  if (ctx.tool_name !== "Bash") return false;
  const { stdout, stderr } = streamsOf(ctx.tool_output ?? ctx.tool_response);
  const command = ctx.tool_input?.command;
  const programs = programsOf(typeof command === "string" ? command : "");
  const isDiagnostic = (line) => DIAGNOSTIC_LINE.some((shape) => shape.test(line)) || TSC_DIAGNOSTIC.test(stripVTControlCharacters(line)) || programs.has(/^([\w.-]+): /.exec(line)?.[1] ?? "");
  return stdout.split("\n").some(isDiagnostic) || stderr.split("\n").some((line) => isDiagnostic(line) || STDERR_FAILURE.test(line));
};
var failuresRules = [
  {
    id: "tool-failure-root-cause",
    target: "tool-result",
    events: ["PostToolUseFailure"],
    when: always,
    message: "A tool failed. Use the exact failing command, error text, and current working directory as evidence before changing code. Do not paper over the failure."
  },
  {
    id: "bash-error-root-cause",
    target: "tool-result",
    events: ["PostToolUse"],
    when: bashOutputHasDiagnostic,
    message: "The Bash output contains a failure signal. Identify the concrete root cause from the output before proposing or applying a fix."
  },
  {
    id: "tool-batch-reconcile",
    target: "tool-batch",
    events: ["PostToolBatch"],
    when: batchHasFailedCall,
    message: "One or more tool results in this batch appear to have failed. Reconcile the actual outputs before taking the next model step."
  }
];
export {
  failuresRules
};
