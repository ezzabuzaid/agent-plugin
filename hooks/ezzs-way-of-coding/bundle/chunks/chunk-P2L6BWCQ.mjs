// Built from hook.ts and rules/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  stopEvents
} from "./chunk-4XOMYMQU.mjs";
import {
  ClaudeCodeAdapter,
  ClaudeCodeSession,
  ClaudeCodeSubagent,
  SessionReadError,
  require_dist
} from "./chunk-76C7RJJP.mjs";
import {
  __toESM
} from "./chunk-66BOEFZ3.mjs";

// rules/verification.ts
import { execFile } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join as join2, resolve } from "node:path";
import { promisify } from "node:util";
var import_yaml = __toESM(require_dist(), 1);

// rules/shell.ts
var HEREDOC_BODY = /<<-?[ \t]*(['"]?)([\w.-]+)\1([^\n]*)\n(?:(?:[\s\S]*?\n)?[ \t]*\2[ \t]*(?=\n|$)|[\s\S]*$)/g;
var QUOTED = /'[^']*'|"(?:[^"\\]|\\[\s\S])*"/g;
var QUOTE_SLOT = /\0(\d+)\0/g;
var SHELL_DASH_C = /\b(?:ba|z)?sh\s+-\w*c\s+(?:"((?:[^"\\]|\\[\s\S])*)"|'([^']*)')/g;
var COMMAND_WRAPPERS = String.raw`(?:(?:if|then|else|elif|do|while|until|!)\s+|g?timeout(?:\s+-[sk]\s+\S+|\s+--?[\w-]+(?:=\S+)?)*\s+\d+[smhd]?\s+|caffeinate(?:\s+-\w+)*\s+|(?:nohup|time|sudo|exec|command)\s+|env(?:\s+\w+=\S*)*\s+)*`;
var LEAD = String.raw`^[\s({]*(?:\w+=\S*\s+)*${COMMAND_WRAPPERS}`;
var GIT_OPTIONS = String.raw`(?:\s+(?:-[Cc]\s+\S+|--[\w-]+(?:=\S+)?))*`;
var GIT_COMMIT_OR_PUSH = new RegExp(
  String.raw`${LEAD}git${GIT_OPTIONS}\s+(?:commit|push)\b`
);
var GIT_PUSH = new RegExp(
  String.raw`${LEAD}git${GIT_OPTIONS}\s+push\b`
);
function shellSegments(command) {
  const code = command.replaceAll(HEREDOC_BODY, "<<$3");
  const inner = [...code.matchAll(SHELL_DASH_C)].flatMap(
    ([, doubleQuoted, singleQuoted]) => shellSegments(
      singleQuoted ?? (doubleQuoted ?? "").replaceAll(/\\(["\\$`])/g, "$1")
    )
  );
  const quoted = [];
  const slotted = code.replaceAll(
    QUOTED,
    (text) => `\0${quoted.push(text.slice(1, -1)) - 1}\0`
  );
  return [
    ...inner,
    ...slotted.split(/&&|\|\||[;|&\n]/).map((segment) => ({
      code: segment.replaceAll(QUOTE_SLOT, "''"),
      words: segment.trim().split(/\s+/).filter(Boolean).map(
        (word) => word.replaceAll(QUOTE_SLOT, (_, slot) => quoted[+slot] ?? "")
      )
    }))
  ];
}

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
var run = promisify(execFile);
function errorCode(error) {
  return typeof error === "object" && error !== null && "code" in error ? error.code : void 0;
}
function directoryOf(word, from) {
  if (word === void 0 || word === "~") return homedir();
  const path = word.startsWith("~/") ? join2(homedir(), word.slice(2)) : word;
  if (isAbsolute(path)) return path;
  return from === void 0 ? void 0 : resolve(from, path);
}
function gitDirectory(words, from) {
  let directory = from;
  for (let at = words.indexOf("git") + 1; words[at]?.startsWith("-"); at++) {
    if (words[at] === "-C") directory = directoryOf(words[++at], directory);
    else if (words[at] === "-c") at++;
  }
  return directory;
}
var isCd = (words) => words[0]?.replace(/^[({]+/, "") === "cd";
function pushDirectories(segments, cwd) {
  let directory = cwd;
  const pushed = [];
  for (const { code, words } of segments) {
    if (GIT_PUSH.test(code)) {
      const at = gitDirectory(words, directory);
      if (at !== void 0) pushed.push(at);
    } else if (isCd(words) && words[1] !== "-") {
      directory = directoryOf(words[1], directory);
    }
  }
  return pushed;
}
async function topLevel(directory) {
  try {
    const { stdout } = await run("git", [
      "-C",
      directory,
      "rev-parse",
      "--show-toplevel"
    ]);
    return stdout.trim();
  } catch (error) {
    if (errorCode(error) === 128 || errorCode(error) === "ENOENT")
      return void 0;
    throw error;
  }
}
function triggersOnPush(on) {
  if (on === "push") return true;
  if (Array.isArray(on)) return on.includes("push");
  return typeof on === "object" && on !== null && "push" in on;
}
async function hasPushWorkflow(repo) {
  const folder = join2(repo, ".github", "workflows");
  let files;
  try {
    files = await readdir(folder);
  } catch (error) {
    if (errorCode(error) === "ENOENT" || errorCode(error) === "ENOTDIR")
      return false;
    throw error;
  }
  for (const file of files.filter((name) => /\.ya?ml$/.test(name))) {
    const document = (0, import_yaml.parseDocument)(await readFile(join2(folder, file), "utf8"));
    if (document.errors.length > 0) continue;
    const workflow = document.toJS();
    if (typeof workflow === "object" && workflow !== null && "on" in workflow && triggersOnPush(workflow.on))
      return true;
  }
  return false;
}
async function unwatchedPushRuns(repo) {
  let text;
  try {
    text = await readFile(join2(repo, ".claude", "settings.json"), "utf8");
  } catch (error) {
    if (errorCode(error) === "ENOENT" || errorCode(error) === "ENOTDIR")
      return false;
    throw error;
  }
  let settings;
  try {
    settings = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  }
  return typeof settings === "object" && settings !== null && "env" in settings && typeof settings.env === "object" && settings.env !== null && "UNWATCHED_PUSH_RUNS" in settings.env && settings.env.UNWATCHED_PUSH_RUNS === "1";
}
async function pushesRepoWithRuns(input) {
  const command = input.tool_input?.command;
  if (input.tool_name !== "Bash" || typeof command !== "string") return false;
  const cwd = typeof input.cwd === "string" ? input.cwd : void 0;
  for (const directory of pushDirectories(shellSegments(command), cwd)) {
    const repo = await topLevel(directory);
    if (repo === void 0 || await unwatchedPushRuns(repo)) continue;
    if (await hasPushWorkflow(repo)) return true;
  }
  return false;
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
  },
  {
    // #7415: a pushed Release run finished "success" with nothing published,
    // and no one watched it. A repo whose committed settings set
    // UNWATCHED_PUSH_RUNS=1 (text2sql, Ezz 2026-11-30) is never watched.
    id: "watch-pushed-runs",
    target: "tool-result",
    events: ["PostToolUse"],
    when: pushesRepoWithRuns,
    // #7598: gh run watch polls every 3 s by default, and on 2026-12-07 a
    // few sessions' watches spent the account's 5,000/hour REST quota.
    message: "This push started the repo's GitHub runs. Before anything else, arm one bounded background watch on the runs of the pushed commit (`gh run list -R <owner/repo> --commit <sha>`, then `gh run watch <id> -R <owner/repo> --interval 60 --exit-status`; the default 3 s interval spends the account's shared REST quota). When gh says the API rate limit is exceeded, read the commit's checks through `gh api graphql` (statusCheckRollup and checkSuites of the commit), which has its own quota, instead of waiting for the reset. For a Release run, check what it published (`npm view <package> version`, or its log's 'No changes were detected'), not only its conclusion."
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
  GIT_COMMIT_OR_PUSH,
  shellSegments,
  transcriptSteps,
  claudeCode,
  prose,
  finalAssistantText,
  verificationRules,
  verificationGuards
};
