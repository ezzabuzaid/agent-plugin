// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  claudeCode,
  finalAssistantText,
  transcriptSteps
} from "./chunk-7VMX2LIN.mjs";
import {
  GIT_COMMIT_OR_PUSH,
  shellSegments
} from "./chunk-MZYK24W6.mjs";
import {
  RELAYED_PROMPT,
  asksAQuestion
} from "./chunk-KQ3RRQAZ.mjs";
import "./chunk-XDVN5BCV.mjs";
import "./chunk-HN3W4B67.mjs";
import {
  ClaudeCodeSession
} from "./chunk-Q5HFSO4K.mjs";
import "./chunk-2UR44S2X.mjs";

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/stop.ts
var PRE_QUESTION_VERBS = [
  "proceed",
  "continue",
  "start",
  "propose",
  "suggest",
  "recommend",
  "begin",
  "move forward",
  "touch",
  "edit",
  "write",
  "change",
  "modify",
  "implement",
  "refactor",
  "make changes",
  "do anything"
].join("|");
var HEADING_NOUNS = [
  "decisions?",
  "things",
  "items",
  "points",
  "questions?",
  "notes"
].join("|");
var HEADING_VERBS = [
  "confirm",
  "clarify",
  "decide",
  "resolve",
  "nail down",
  "sort out",
  "pin down",
  "verify",
  "check"
].join("|");
var QUALIFIER = String.raw`(?:\s(?:in|of|on|for|from|at|about)\s[^.!?;,:\n]{1,40}?|\s(?:here|else|yet|now|left|more))?`;
var NOT_AN_ASK = String.raw`(?<!\b(?:nothing|none|no one|nobody|no \w+|whether it|if it)${QUALIFIER}\s(?:is\s)?)`;
var NONE_OF = String.raw`none(?: of (?:them|these|those|the \w+))?`;
var MULTI_QUESTION_PATTERNS = [
  // A report verb earlier in the clause makes it a report of questions put to someone else:
  // "I sent the same two questions to build-classification-generic-core."
  // A topic that answers, covers or addresses questions frames an explanation (#7494):
  // "This section answers two questions a terminal cannot answer on its own:". The base
  // forms stay asks: "Please answer two questions:", "Let me ask two questions:".
  // An opening quote or backtick makes it a mention of the phrase: 'the "two questions" pattern'.
  // "the" points back at questions that exist ("one of the three questions in the agent").
  // An ask puts the questions right after the count: a colon, "for you", "before I", or a list.
  // A count alone describes: "5 questions, all from collection book 176286".
  /(?<!\b(sent|asked|forwarded|relayed|passed|posted|answered|answers|covers|addresses)\b[^.!?\n]{1,30})(?<!["'`“‘]|\bthe\s)\b(a few|couple of|two|three|four|some|several|\d+)\s+(quick\s+)?questions?\b(?=[^.!?\n]{0,40}(:|\bfor you\b|\bbefore (I|we)\b)|[^\n]{0,40}\n\s*(\d+[.)]|[-*])\s)/i,
  /\bclarifying questions?\b/i,
  /\bjust to (confirm|check|make sure|clarify)\b/i,
  // After a wait on something that is not the user ("I wait for those five before I
  // start the graders", #5799), the clause orders the agent's own steps; "wait for
  // your answer before I start" stays an ask.
  new RegExp(
    `(?<!\\bwait(?:s|ing)?\\s+(?:for|on)\\s+(?!you\\b|your\\b)[^.!?\\n]{1,80})\\bbefore (I|we) (${PRE_QUESTION_VERBS})\\b`,
    "i"
  ),
  /\b(need to clarify|to clarify)\b/i,
  // Heading-style framings without `?` or "questions" word: "Decisions to confirm:",
  // "Things to clarify:", "Points to nail down:". These appear above bullet lists where
  // the actual questions live, so the literal-`?` branch can't see them.
  // Trailing colon (with optional markdown close-markers `**`, `__`, `]`, `)`) is required —
  // otherwise mid-sentence prose like "some decisions to confirm with legal" misfires.
  new RegExp(
    `\\b(${HEADING_NOUNS})\\s+to\\s+(${HEADING_VERBS})\\b[*_)\\]]*:`,
    "i"
  ),
  // Imperative requests for input carry no `?`, so the offer-lead branch cannot see them:
  // "Confirm the refusal, or say if you want a flag instead.", "that one needs your decision",
  // "awaiting your approval", "Pushing main is your call.", "Tell me which one you prefer."
  // Reports of a decision already made ("You chose …", "per your decision …") stay silent.
  // Negated or descriptive uses ("Nothing needs your decision", "whether it needs your
  // approval") are reports, not requests.
  new RegExp(
    `${NOT_AN_ASK}\\b(needs?|requires?|awaiting|waiting (on|for)) your (decision|call|input|approval|confirmation|answer|go-ahead)\\b`,
    "i"
  ),
  // The same request without "your": "launchd has no restart limit; needs a design choice".
  new RegExp(
    `${NOT_AN_ASK}\\b(needs?|requires?|awaiting) (a|an|one) ((design|product|policy|scope) )?(decision|choice|call)\\b`,
    "i"
  ),
  /\b(is|stays|remains) your call\b/i,
  /\b(decision|choice|call|pick)s? (is|are|stays|remains) yours\b/i,
  /\bconfirm\b[^.\n]+\bor (say|tell me|let me know)\b/i,
  // Only as an imperative: at the start of a sentence or line, or after "or"/"so"/"just".
  // Mid-sentence "can't say which items …" describes, it does not ask.
  /(^|[.!;:]\s+|\b(or|so|just)\s+)(tell me|let me know|say) (if|whether|which)\b/im,
  // An answer format handed to the user: "Reply **\"A\"** or **\"B\"**.",
  // "Reply like \"1 A, 2 B\"", "Reply with something like …". Only a sentence that
  // starts with Reply; "the reply from the peer" describes.
  /(^|[.!?;:]\s+)(\*\*)?reply (with|like|\*\*|["“'`])/im,
  // Parking on the user: "Still waiting on you at the mini:", "blocked on you".
  new RegExp(
    String.raw`(?<!\b(?:nothing|no one|nobody|not|${NONE_OF}|no \w+|no \w+ \w+)${QUALIFIER}\s(?:is\s)?)\b(waiting|blocked) (on|for) you\b`,
    "i"
  ),
  // The asks the patterns above missed (forensics 2026-11-26, K4: 126 more hits
  // on 4570 final messages, an independent judge found 16 of 20 real). A
  // heading that a negation answers ("Waits on you: nothing") and a go already
  // given ("Your go is recorded", "your go was already given") are reports.
  /\byours,? when you (choose|decide|want|are ready)\b/i,
  /(?<!\b(?:per|with|on|after|got|had|took|have|without|for|wait for)\s)\byour (go|go-ahead|direction)\b(?!\s+(to|from|on|is|was|has been)\b)/i,
  /\b(wait(s|ing)? for|needs?) your (go|go-ahead|direction)\b/i,
  new RegExp(
    String.raw`(?<!\b(?:nothing|no one|nobody|not|${NONE_OF}|no \w+|no \w+ \w+)\s(?:is\s)?)\bwait(s|ing)? (on|for) (you|your (answer|go|word|pick|reply|direction))\b(?![*_:\s]+(nothing|none|no one)\b)`,
    "i"
  ),
  /\b(both|it|they|the questions?|my questions?) (is|are) (above|in the chat|in chat)\b/i,
  /\bnext step is (yours|your)\b/i
];
var OFFER_LEAD_PATTERN = /\b(?:want me to|should I|do you want|would you (?:like|prefer)|which (?:one|approach|option|of these)|can you (?:clarify|confirm)|let me know (?:if|whether))\b/i;
var RECORDED_QUESTION = /\bquestions? (?:is |are )?recorded\b/i;
var POINTS_BACK = /\b(?:its|their)\b/i;
var REFERS_BACK = /^(?:and |but |so )?(?:it|they)\b/i;
function withoutRecordedQuestions(text) {
  return text.replace(/[^.!?;\n]+/g, (sentence) => {
    const clauses = sentence.split(/,\s*|\s+(?:and|but|so)\s+(?=\S)/);
    const recorded = /* @__PURE__ */ new Set();
    clauses.forEach((clause, i) => {
      if (!RECORDED_QUESTION.test(clause)) return;
      recorded.add(i);
      if (POINTS_BACK.test(clause) && i > 0) recorded.add(i - 1);
      const next = clauses[i + 1];
      if (next !== void 0 && REFERS_BACK.test(next.trim()))
        recorded.add(i + 1);
    });
    return recorded.size === 0 ? sentence : clauses.filter((_, i) => !recorded.has(i)).join(", ");
  });
}
var DESCRIBED_KIND = /\b(?:a|an|any|every|each) (?:[\w-]+ ){0,3}(?:that|which|who) (?:wait(?:s|ing)? (?:on|for)|needs?|requires?) your (?:go|go-ahead|direction|decision|call|input|approval|answer)\b/gi;
function asksInProse(prose) {
  const text = withoutRecordedQuestions(prose).replace(DESCRIBED_KIND, " ");
  if (MULTI_QUESTION_PATTERNS.some((re) => re.test(text))) return true;
  return text.split(/\n\s*\n/).some((para) => para.includes("?") && OFFER_LEAD_PATTERN.test(para));
}
function field(value, key) {
  if (typeof value !== "object" || value === null) return void 0;
  return new Map(Object.entries(value)).get(key);
}
function stringField(value, key) {
  const found = field(value, key);
  return typeof found === "string" ? found : void 0;
}
function isHousekeepingSweep(call) {
  const skill = call.function_name === "Skill" ? stringField(call.arguments, "skill") : void 0;
  return skill !== void 0 && (skill === "housekeeping" || skill.endsWith(":housekeeping"));
}
function bashCommand(call) {
  return call.function_name === "Bash" ? stringField(call.arguments, "command") ?? "" : "";
}
function runsGitCommitOrPush(command) {
  return shellSegments(command).some(
    ({ code }) => GIT_COMMIT_OR_PUSH.test(code)
  );
}
function changesTasks(call) {
  if (call.function_name === "Agent" || call.function_name === "Monitor" || call.function_name === "TaskStop")
    return true;
  return call.function_name === "Bash" && field(call.arguments, "run_in_background") === true;
}
function changesState(call) {
  return runsGitCommitOrPush(bashCommand(call));
}
var BACKLOG_WRITE = /\bagent-backlog (?:items (?:create|update|complete|reopen|delete)|conditions (?:add|remove|resolve)|repos relink)\b/;
var BASH_RECORD_WRITE = /(?:>>?|\btee\b|\bsed\s+-i|\bperl\s+-[^\Wi]*i|\bmv\b|\bcp\b)[^\n;&|]*?(?:\/memory\/|\/\.claude\/plans\/|STATUS|HANDOFF|MEMORY\.md)/;
function writes(call) {
  if (["Edit", "Write", "NotebookEdit", "SendMessage"].includes(
    call.function_name
  ))
    return true;
  const command = bashCommand(call);
  return changesState(call) || changesTasks(call) || BACKLOG_WRITE.test(command) || BASH_RECORD_WRITE.test(command);
}
var CLOSE_CLAIM = /\bSafe to close\b|\bNothing new\b|\bnothing (?:of mine )?(?:is )?(?:still )?running\b|\b(?:all|everything) (?:is )?(?:done|finished)\b/i;
function hasTranscript(input) {
  return typeof input.transcript_path === "string" && input.transcript_path !== "";
}
var IDLE_SWEEP_INTERVAL_MS = 60 * 60 * 1e3;
async function sweepState(transcriptPath) {
  let sweptThisTurn = false;
  let changed = false;
  let sweepSincePrompt;
  const steps = await transcriptSteps(
    ClaudeCodeSession.fromTranscriptPath(transcriptPath)
  );
  for (const step of steps) {
    if (typedPrompt(step)) sweepSincePrompt = void 0;
    if (step.source === "system" && field(claudeCode(step.extra).system, "subtype") === "stop_hook_summary") {
      sweptThisTurn = false;
    } else if (step.source === "agent") {
      for (const call of step.tool_calls ?? []) {
        if (isHousekeepingSweep(call) && !failed(step, call)) {
          sweptThisTurn = true;
          changed = false;
          sweepSincePrompt = step;
        } else if (changesState(call) && !sweptThisTurn) {
          changed = true;
        }
      }
    }
  }
  return {
    changed,
    sweptThisTurn,
    idleSweepAllowed: sweepSincePrompt === void 0 || !sweptWithinInterval(sweepSincePrompt, steps.at(-1))
  };
}
function failed(step, call) {
  return (step.observation?.results ?? []).some(
    (result) => result.source_call_id === call.tool_call_id && claudeCode(result.extra).is_error === true
  );
}
function typedPrompt(step) {
  return humanInput(step)?.startsTurn === true && claudeCode(step.extra).origin === "human";
}
function sweptWithinInterval(sweep, last) {
  const age = Date.parse(last?.timestamp ?? "") - Date.parse(sweep.timestamp ?? "");
  return age < IDLE_SWEEP_INTERVAL_MS;
}
function typedDialogAnswers(result) {
  const answers = field(result, "answers");
  const questions = field(result, "questions");
  if (typeof answers !== "object" || answers === null) return "";
  const labels = /* @__PURE__ */ new Map();
  for (const question of Array.isArray(questions) ? questions : []) {
    const options = field(question, "options");
    const optionLabels = (Array.isArray(options) ? options : []).map(
      (option) => stringField(option, "label")
    );
    labels.set(
      stringField(question, "question") ?? "",
      new Set(optionLabels.filter((label) => label !== void 0))
    );
  }
  return Object.entries(answers).filter((pair) => typeof pair[1] === "string").filter(
    ([question, answer]) => !answer.split(", ").every((part) => labels.get(question)?.has(part))
  ).map(([, answer]) => answer).join("\n");
}
function humanInput(step) {
  if (step.source !== "user" || typeof step.message !== "string")
    return void 0;
  const { origin, is_meta: isMeta, queued } = claudeCode(step.extra);
  if (queued === true)
    return origin === "human" ? { text: step.message, startsTurn: false } : void 0;
  if (isMeta === true || origin !== void 0 && origin !== "human")
    return void 0;
  return step.message && !RELAYED_PROMPT.test(step.message) ? { text: step.message, startsTurn: true } : void 0;
}
function dialogAnswers(step) {
  return (step.observation?.results ?? []).flatMap((result) => {
    const answered = claudeCode(result.extra).tool_use_result;
    return field(answered, "answers") === void 0 ? [] : [{ text: typedDialogAnswers(answered), startsTurn: false }];
  });
}
var WRAP_UP_QUESTION = /\b(?:what(?:'|’)?s left|what is left|what(?:(?:'|’)?s| is)? rem[aeiou]{1,4}n(?:ing|s)?|anything (?:rem[aeiou]{1,4}ning|left)|can I close|are you sure|double[- ]check|what are you waiting (?:for|on)|what now|finished everything)\b/i;
async function currentTurn(transcriptPath) {
  let turn = { blocks: [], lastText: "" };
  for (const step of await transcriptSteps(
    ClaudeCodeSession.fromTranscriptPath(transcriptPath)
  )) {
    const human = humanInput(step);
    if (human?.startsTurn)
      turn = { lastHumanInput: human, blocks: [], lastText: "" };
    else if (human) turn.lastHumanInput = human;
    if (step.source !== "agent") continue;
    turn.blocks.push(...step.tool_calls ?? []);
    if (typeof step.message === "string" && step.message)
      turn.lastText = step.message;
    for (const answer of dialogAnswers(step)) turn.lastHumanInput = answer;
  }
  return turn;
}
var HANDED_COMMAND = /^[ \t]*!(?!\[)[ \t]*\S/m;
async function questionOnlyTurn(input) {
  if (!hasTranscript(input)) return false;
  const { lastHumanInput, blocks, lastText } = await currentTurn(
    input.transcript_path
  );
  if (!lastHumanInput || !asksAQuestion(lastHumanInput.text)) return false;
  if (WRAP_UP_QUESTION.test(lastHumanInput.text)) return false;
  const finalText = typeof input.last_assistant_message === "string" ? input.last_assistant_message : lastText;
  return !blocks.some(writes) && !HANDED_COMMAND.test(finalText);
}
var AFFIRMED_SAFE_TO_CLOSE = /(?<!\b(?:not|never)\s+|n't\s+)(?<!\b(?:not|never)\s+yet\s+)\bsafe to close\b/i;
var CONDITION_OPENER = /^[\s*_>#-]*(?:once|when|after|if|until|unless|as soon as)\b/i;
function claimsSafeToClose(text) {
  return text.split(/(?<=[.!?])\s+|\n/).some(
    (sentence) => AFFIRMED_SAFE_TO_CLOSE.test(sentence) && !CONDITION_OPENER.test(sentence)
  );
}
var CLOSE_OUT_SCRIPTS = [
  /close-check\.mjs[^;&|\n]*\s--all(?!\S)/,
  /records-check\.mjs/
];
async function closeOutScriptsRanThisTurn(input) {
  if (!hasTranscript(input)) return false;
  const { blocks } = await currentTurn(input.transcript_path);
  const commands = blocks.map(bashCommand);
  return CLOSE_OUT_SCRIPTS.every(
    (script) => commands.some((command) => script.test(command))
  );
}
function runningWork(input) {
  const tasks = input.background_tasks;
  if (!Array.isArray(tasks)) return [];
  return tasks.map((task) => {
    const name = [stringField(task, "type"), stringField(task, "id")].filter(Boolean).join(" ");
    const description = stringField(task, "description");
    if (description !== void 0 && description !== "")
      return name === "" ? description : `${name} (${description})`;
    return name === "" ? JSON.stringify(task) : name;
  });
}
var DEFERS_NEXT_WORK = /\b(?:next after (?:it|that|them)\b|next,? in order\b|(?:when|once|after) (?:it|they|that|th(?:is|ese)|the [\w#/.-]+(?: [\w#/.-]+){0,3}) (?:finishes|finish|lands|land|completes|reports|returns|is done|are done|is back|ends)\b[^.\n]{1,60}\b(?:I(?:'|’)ll|I will|then|starts?|begins?)\b|(?:starts?|begins?|comes) (?:once|after|when) (?:it|they|that|the [\w#/.-]+(?: [\w#/.-]+){0,3}) (?:is back|finishes|lands|reports|completes)\b|every remaining item waits on|(?:everything|all) (?:left|else|remaining) waits on)/i;
async function defersWorkToRunningWork(input) {
  return runningWork(input).length > 0 && DEFERS_NEXT_WORK.test(await finalAssistantText(input));
}
function runsHeadless(input) {
  const entrypoint = input["claude_code_entrypoint"];
  return typeof entrypoint === "string" && entrypoint.startsWith("sdk-");
}
async function housekeepingDemand(input) {
  if (runsHeadless(input)) return void 0;
  const defers = await defersWorkToRunningWork(input);
  if (!hasTranscript(input)) return defers ? "sweep" : void 0;
  const { changed, sweptThisTurn, idleSweepAllowed } = await sweepState(
    input.transcript_path
  );
  const closeClaim = !sweptThisTurn && CLOSE_CLAIM.test(await finalAssistantText(input));
  if (!closeClaim && !changed && !defers) return void 0;
  if (await questionOnlyTurn(input)) return void 0;
  return closeClaim || runningWork(input).length === 0 || idleSweepAllowed ? "sweep" : "keep-working";
}
var demands = /* @__PURE__ */ new WeakMap();
function stopDemand(input) {
  const known = demands.get(input);
  if (known) return known;
  const demand = housekeepingDemand(input);
  demands.set(input, demand);
  return demand;
}
var SWEEP_CALL = "call the personal:housekeeping skill";
var NOT_FROM_MEMORY = "(a sweep from memory does not count)";
var stopRules = [
  {
    id: "ask-in-the-tool",
    target: "stop-feedback",
    events: ["Stop"],
    continuedStops: "once",
    when: async (input) => {
      if (runsHeadless(input)) return false;
      return asksInProse(await finalAssistantText(input)) && !await questionOnlyTurn(input);
    },
    message: "Your final message asks the user something or waits on him in prose. He reads only AskUserQuestion. Explain in the chat in plain words, then ask in AskUserQuestion with a one-line question and short labels, your pick first, 2-4 options each. The dialog asks only decisions: a hands-on step for him (a manual step, a command or a slash command to type) ends the turn in the chat, with what to report back, and no dialog after it. A `!` command is the last line of the chat. Do not restate the asks as text."
  },
  {
    id: "housekeeping-due",
    target: "stop-feedback",
    events: ["Stop"],
    when: async (input) => await stopDemand(input) === "sweep",
    message: (input) => {
      const running = runningWork(input);
      return running.length > 0 ? `Background work is still running: ${running.join("; ")}. Before this turn ends, ${SWEEP_CALL} in idle mode ${NOT_FROM_MEMORY}: ask the user every decision only he can make for the rest of the work, from the session's first message, in one AskUserQuestion round, then go on with the work he asked for in this session that the running work does not block. A test run, CI run, push or deploy never holds that work. Open nothing new. End the turn with what remains: what runs and who receives it, and each queued item with what it waits on.` : `Before this turn ends, ${SWEEP_CALL} in before-done mode ${NOT_FROM_MEMORY}.`;
    }
  },
  {
    id: "keep-working",
    target: "stop-feedback",
    events: ["Stop"],
    when: async (input) => await stopDemand(input) === "keep-working",
    message: (input) => `Background work is still running: ${runningWork(input).join("; ")}. If a decision only the user can make came up since the last sweep, ask him in AskUserQuestion now. Go on with the work he asked for in this session that the running work does not block, and open nothing new. End the turn with what runs, who receives its result and what each queued item waits on. If that work ends before this turn does, ${SWEEP_CALL} in before-done mode ${NOT_FROM_MEMORY} before the turn ends: no reminder comes at that stop.`
  },
  {
    id: "close-check-before-safe-to-close",
    target: "stop-feedback",
    events: ["Stop"],
    continuedStops: "once",
    when: async (input) => !runsHeadless(input) && claimsSafeToClose(await finalAssistantText(input)) && !await closeOutScriptsRanThisTurn(input),
    message: "You wrote 'Safe to close' without running the housekeeping skill's scripts/close-check.mjs --all and scripts/records-check.mjs in this turn. Run both, read their whole output (no pipe or redirect), mark every line they print (done with its evidence, or open with its item or reason), and give the Duty list."
  }
];
export {
  stopRules
};
