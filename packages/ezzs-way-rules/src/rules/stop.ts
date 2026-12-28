import type {
  ClaudeHookInput,
  ReminderRule,
} from '@deepagents/experimental/coding-agent-reminders';
import {
  ClaudeCodeSession,
  type Step,
  type ToolCall,
} from '@deepagents/trajectory';

import { RELAYED_PROMPT, asksAQuestion } from './intent.ts';
import { GIT_COMMIT_OR_PUSH, shellSegments } from './shell.ts';
import { claudeCode, transcriptSteps } from './transcript.ts';
import { finalAssistantText } from './verification.ts';

// The user reads only AskUserQuestion, never prose, and AskUserQuestion answers
// inside the turn. A turn ends only FINISHED, or PARKED: machine work that will
// wake the session still runs, and every decision for the user has been asked.
// The explanation goes in the chat in plain words; the dialog only asks, with a
// one-line question and short labels (the user's ruling, 2026-11-26). A turn
// that only answers the user's question ends on the answer: neither Stop rule
// fires there.

// Verbs that signal "I am about to do something the user might want to weigh in on first".
// Keep these strictly action-oriented and unambiguous; planning-statement verbs like
// `ship|land|commit|build` were removed because they collide with routine roadmap prose.
const PRE_QUESTION_VERBS = [
  'proceed',
  'continue',
  'start',
  'propose',
  'suggest',
  'recommend',
  'begin',
  'move forward',
  'touch',
  'edit',
  'write',
  'change',
  'modify',
  'implement',
  'refactor',
  'make changes',
  'do anything',
].join('|');

// Nouns that headline a list of items the assistant wants confirmed before proceeding.
const HEADING_NOUNS = [
  'decisions?',
  'things',
  'items',
  'points',
  'questions?',
  'notes',
].join('|');
const HEADING_VERBS = [
  'confirm',
  'clarify',
  'decide',
  'resolve',
  'nail down',
  'sort out',
  'pin down',
  'verify',
  'check',
].join('|');

// What may stand between a negated subject and its verb: a short phrase that opens with
// a preposition, or one word ("Nothing in this sweep needs your decision", "Nothing else
// is waiting on you", #7285). It stops at a comma, colon or clause end, so "Nothing else
// is blocked, but the release needs your decision" still asks.
const QUALIFIER = String.raw`(?:\s(?:in|of|on|for|from|at|about)\s[^.!?;,:\n]{1,40}?|\s(?:here|else|yet|now|left|more))?`;

// A report of nothing to ask, or a description of whether something would need asking:
// "Nothing needs your decision", "Nothing is waiting for your answer", "No item needs
// your decision".
const NOT_AN_ASK = String.raw`(?<!\b(?:nothing|none|no one|nobody|no \w+|whether it|if it)${QUALIFIER}\s(?:is\s)?)`;

// "none", also "none of them" / "none of these" / "none of the items" (the blind
// judge, 2026-11-26: "none of them waits on you" is a report).
const NONE_OF = String.raw`none(?: of (?:them|these|those|the \w+))?`;

const MULTI_QUESTION_PATTERNS = [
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
    'i',
  ),
  /\b(need to clarify|to clarify)\b/i,
  // Heading-style framings without `?` or "questions" word: "Decisions to confirm:",
  // "Things to clarify:", "Points to nail down:". These appear above bullet lists where
  // the actual questions live, so the literal-`?` branch can't see them.
  // Trailing colon (with optional markdown close-markers `**`, `__`, `]`, `)`) is required —
  // otherwise mid-sentence prose like "some decisions to confirm with legal" misfires.
  new RegExp(
    `\\b(${HEADING_NOUNS})\\s+to\\s+(${HEADING_VERBS})\\b[*_)\\]]*:`,
    'i',
  ),
  // Imperative requests for input carry no `?`, so the offer-lead branch cannot see them:
  // "Confirm the refusal, or say if you want a flag instead.", "that one needs your decision",
  // "awaiting your approval", "Pushing main is your call.", "Tell me which one you prefer."
  // Reports of a decision already made ("You chose …", "per your decision …") stay silent.
  // Negated or descriptive uses ("Nothing needs your decision", "whether it needs your
  // approval") are reports, not requests.
  new RegExp(
    `${NOT_AN_ASK}\\b(needs?|requires?|awaiting|waiting (on|for)) your (decision|call|input|approval|confirmation|answer|go-ahead)\\b`,
    'i',
  ),
  // The same request without "your": "launchd has no restart limit; needs a design choice".
  new RegExp(
    `${NOT_AN_ASK}\\b(needs?|requires?|awaiting) (a|an|one) ((design|product|policy|scope) )?(decision|choice|call)\\b`,
    'i',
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
    'i',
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
    'i',
  ),
  /\b(both|it|they|the questions?|my questions?) (is|are) (above|in the chat|in chat)\b/i,
  /\bnext step is (yours|your)\b/i,
];

const OFFER_LEAD_PATTERN =
  /\b(?:want me to|should I|do you want|would you (?:like|prefer)|which (?:one|approach|option|of these)|can you (?:clarify|confirm)|let me know (?:if|whether))\b/i;

// A question recorded with agent-backlog conditions add --question waits in the backlog,
// not on this turn: the user rejected or deferred it (#5847: "#5830 waits for your go,
// with its start question recorded (agent-backlog ask)", in the CLI words of then). The
// clause that says so goes, with the clause it points back to ("its", "their") and the
// clause that points back to it ("and it waits for you"). Another subject's ask in the same sentence stays: "The release needs your
// go, and #5830's question is recorded".
const RECORDED_QUESTION = /\bquestions? (?:is |are )?recorded\b/i;
const POINTS_BACK = /\b(?:its|their)\b/i;
const REFERS_BACK = /^(?:and |but |so )?(?:it|they)\b/i;

function withoutRecordedQuestions(text: string): string {
  return text.replace(/[^.!?;\n]+/g, (sentence) => {
    const clauses = sentence.split(/,\s*|\s+(?:and|but|so)\s+(?=\S)/);
    const recorded = new Set<number>();
    clauses.forEach((clause, i) => {
      if (!RECORDED_QUESTION.test(clause)) return;
      recorded.add(i);
      if (POINTS_BACK.test(clause) && i > 0) recorded.add(i - 1);
      const next = clauses[i + 1];
      if (next !== undefined && REFERS_BACK.test(next.trim()))
        recorded.add(i + 1);
    });
    return recorded.size === 0
      ? sentence
      : clauses.filter((_, i) => !recorded.has(i)).join(', ');
  });
}

// A kind of item, described with an article, names no pending go: "A backlog item that
// waits for your go" in a list of item titles (#5847, 2026-12-07). A named item still
// asks: "#5830 waits for your go."
const DESCRIBED_KIND =
  /\b(?:a|an|any|every|each) (?:[\w-]+ ){0,3}(?:that|which|who) (?:wait(?:s|ing)? (?:on|for)|needs?|requires?) your (?:go|go-ahead|direction|decision|call|input|approval|answer)\b/gi;

// A decision held in prose. A hands-on step handed to the user (a manual step,
// a command or a slash command to type, "the push is yours") is no ask: it ends
// the turn in the chat, since an open dialog hides it (Ezz's ruling of
// 2026-11-27, #6152; Projects-study/feedback_hands_on_no_dialogs.md).
function asksInProse(prose: string): boolean {
  const text = withoutRecordedQuestions(prose).replace(DESCRIBED_KIND, ' ');
  if (MULTI_QUESTION_PATTERNS.some((re) => re.test(text))) return true;
  // Offer-framing must coexist with a question mark in the SAME paragraph (otherwise an
  // "if you want me to … " mid-prose with a `?` later in an unrelated sentence would
  // fire). But scanning ANY paragraph — not just the last one — is required: real turns
  // often place the offer-lead question mid-message ("…what do you want to do next?")
  // followed by a numbered list of options and a short rhetorical closer
  // ("What feels right?") that doesn't itself contain an offer-lead phrase.
  return text
    .split(/\n\s*\n/)
    .some((para) => para.includes('?') && OFFER_LEAD_PATTERN.test(para));
}

function field(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  return new Map(Object.entries(value)).get(key);
}

function stringField(value: unknown, key: string): string | undefined {
  const found = field(value, key);
  return typeof found === 'string' ? found : undefined;
}

function isHousekeepingSweep(call: ToolCall): boolean {
  const skill =
    call.function_name === 'Skill'
      ? stringField(call.arguments, 'skill')
      : undefined;
  return (
    skill !== undefined &&
    (skill === 'housekeeping' || skill.endsWith(':housekeeping'))
  );
}

function bashCommand(call: ToolCall): string {
  return call.function_name === 'Bash'
    ? (stringField(call.arguments, 'command') ?? '')
    : '';
}

// The command runs git commit or git push where a command starts, also inside
// a shell's -c argument (shellSegments).
function runsGitCommitOrPush(command: string): boolean {
  return shellSegments(command).some(({ code }) =>
    GIT_COMMIT_OR_PUSH.test(code),
  );
}

// A launch or a stop of background work changes the task set the session owns.
function changesTasks(call: ToolCall): boolean {
  if (
    call.function_name === 'Agent' ||
    call.function_name === 'Monitor' ||
    call.function_name === 'TaskStop'
  )
    return true;
  return (
    call.function_name === 'Bash' &&
    field(call.arguments, 'run_in_background') === true
  );
}

// A real change since the last sweep: a commit or a push. Edits alone are not
// one (forensics 2026-11-26, K1), and neither is a task-set change: the agent
// that starts work is doing what idle mode asks (step 6c).
function changesState(call: ToolCall): boolean {
  return runsGitCommitOrPush(bashCommand(call));
}

const BACKLOG_WRITE =
  /\bagent-backlog (?:items (?:create|update|complete|reopen|delete)|conditions (?:add|remove|resolve)|repos relink)\b/;
// A shell write into a record: memory, a plan, a STATUS or HANDOFF file.
const BASH_RECORD_WRITE =
  /(?:>>?|\btee\b|\bsed\s+-i|\bperl\s+-[^\Wi]*i|\bmv\b|\bcp\b)[^\n;&|]*?(?:\/memory\/|\/\.claude\/plans\/|STATUS|HANDOFF|MEMORY\.md)/;

// Any write the turn made, so a turn with one is not an answer alone. A
// message to a subagent or a peer acts too (the blind judge, 2026-11-26).
function writes(call: ToolCall): boolean {
  if (
    ['Edit', 'Write', 'NotebookEdit', 'SendMessage'].includes(
      call.function_name,
    )
  )
    return true;
  const command = bashCommand(call);
  return (
    changesState(call) ||
    changesTasks(call) ||
    BACKLOG_WRITE.test(command) ||
    BASH_RECORD_WRITE.test(command)
  );
}

// The final message claims the session can close: the claims an inline sweep
// or a close-out writes.
const CLOSE_CLAIM =
  /\bSafe to close\b|\bNothing new\b|\bnothing (?:of mine )?(?:is )?(?:still )?running\b|\b(?:all|everything) (?:is )?(?:done|finished)\b/i;

function hasTranscript(
  input: ClaudeHookInput,
): input is ClaudeHookInput & { transcript_path: string } {
  return (
    typeof input.transcript_path === 'string' && input.transcript_path !== ''
  );
}

// A replay of 4,134 real fires (2026-12-07 to 12-28, #11806): sweeps under 5 minutes after the
// last one were 44 % empty, with 6 % answered dialogs. A rule fixed before the run picked 60:
// full sweeps 3,628 to about 2,000, at the cost of 8 of 374 answered dialogs and 2 of 34 first
// reads of a failed CI run.
const IDLE_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

type SweepState = {
  /** A commit or push since the last sweep. */
  changed: boolean;
  sweptThisTurn: boolean;
  /** No sweep since the last typed prompt, or the last sweep is an interval old. */
  idleSweepAllowed: boolean;
};

/**
 * A change in the sweep's own turn, after the sweep, is the sweep's close-out
 * and counts only after a stop. Only a Skill call for housekeeping resets a
 * change: a sweep written from memory leaves it due, so the next stop fires
 * again. Claude Code writes a `stop_hook_summary` entry each time a turn stops.
 */
async function sweepState(transcriptPath: string): Promise<SweepState> {
  let sweptThisTurn = false;
  let changed = false;
  let sweepSincePrompt: Step | undefined;

  const steps = await transcriptSteps(
    ClaudeCodeSession.fromTranscriptPath(transcriptPath),
  );
  for (const step of steps) {
    if (typedPrompt(step)) sweepSincePrompt = undefined;
    if (
      step.source === 'system' &&
      field(claudeCode(step.extra).system, 'subtype') === 'stop_hook_summary'
    ) {
      sweptThisTurn = false;
    } else if (step.source === 'agent') {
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
    idleSweepAllowed:
      sweepSincePrompt === undefined ||
      !sweptWithinInterval(sweepSincePrompt, steps.at(-1)),
  };
}

// The call answered with an error ("Unknown skill: housekeeping"), so no sweep ran.
function failed(step: Step, call: ToolCall): boolean {
  return (step.observation?.results ?? []).some(
    (result) =>
      result.source_call_id === call.tool_call_id &&
      claudeCode(result.extra).is_error === true,
  );
}

// A prompt the user typed, by the origin Claude Code records. A `!` command, its output,
// /effort and an interrupt notice have none: they start a turn and are no prompt.
function typedPrompt(step: Step): boolean {
  return (
    humanInput(step)?.startsTurn === true &&
    claudeCode(step.extra).origin === 'human'
  );
}

// A step with no timestamp gives an unknown age (NaN), which is not within the
// interval: one sweep too many costs less than a decision held back.
function sweptWithinInterval(sweep: Step, last: Step | undefined): boolean {
  const age =
    Date.parse(last?.timestamp ?? '') - Date.parse(sweep.timestamp ?? '');
  return age < IDLE_SWEEP_INTERVAL_MS;
}

type HumanInput = { text: string; startsTurn: boolean };

// The words the user typed into an AskUserQuestion dialog: an answer that is
// not a label of its question's options (a multi-select answer joins labels
// with ", "). A picked option is an answer, not a message.
function typedDialogAnswers(result: unknown): string {
  const answers = field(result, 'answers');
  const questions = field(result, 'questions');
  if (typeof answers !== 'object' || answers === null) return '';
  const labels = new Map<string, Set<string>>();
  for (const question of Array.isArray(questions) ? questions : []) {
    const options: unknown = field(question, 'options');
    const optionLabels = (Array.isArray(options) ? options : []).map(
      (option: unknown) => stringField(option, 'label'),
    );
    labels.set(
      stringField(question, 'question') ?? '',
      new Set(optionLabels.filter((label) => label !== undefined)),
    );
  }
  return Object.entries(answers)
    .filter((pair): pair is [string, string] => typeof pair[1] === 'string')
    .filter(
      ([question, answer]) =>
        !answer.split(', ').every((part) => labels.get(question)?.has(part)),
    )
    .map(([, answer]) => answer)
    .join('\n');
}

// What the user said, by its user step: a typed prompt (it starts a turn) or a
// message sent while the turn ran (a queued prompt). A peer's message, a task
// notification and a usage-limit continuation are not his; a step from a build
// before origin counts as typed.
function humanInput(step: Step): HumanInput | undefined {
  if (step.source !== 'user' || typeof step.message !== 'string')
    return undefined;
  const { origin, is_meta: isMeta, queued } = claudeCode(step.extra);
  if (queued === true)
    return origin === 'human'
      ? { text: step.message, startsTurn: false }
      : undefined;
  if (isMeta === true || (origin !== undefined && origin !== 'human'))
    return undefined;
  return step.message && !RELAYED_PROMPT.test(step.message)
    ? { text: step.message, startsTurn: true }
    : undefined;
}

// The words the user typed into the step's AskUserQuestion dialogs.
function dialogAnswers(step: Step): HumanInput[] {
  return (step.observation?.results ?? []).flatMap((result) => {
    const answered = claudeCode(result.extra).tool_use_result;
    return field(answered, 'answers') === undefined
      ? []
      : [{ text: typedDialogAnswers(answered), startsTurn: false }];
  });
}

// A question that asks for the sweep itself, so the rules still fire. "remain"
// matches loosely, so a typo such as "remiaining" is still a wrap-up (the blind
// judge, 2026-11-26), and "reminds" is not one.
const WRAP_UP_QUESTION =
  /\b(?:what(?:'|’)?s left|what is left|what(?:(?:'|’)?s| is)? rem[aeiou]{1,4}n(?:ing|s)?|anything (?:rem[aeiou]{1,4}ning|left)|can I close|are you sure|double[- ]check|what are you waiting (?:for|on)|what now|finished everything)\b/i;

type Turn = {
  lastHumanInput?: HumanInput;
  blocks: ToolCall[];
  lastText: string;
};

// The current turn, from the last prompt the user typed: his last input, every
// tool call since that prompt, and the last text the agent wrote.
async function currentTurn(transcriptPath: string): Promise<Turn> {
  let turn: Turn = { blocks: [], lastText: '' };
  for (const step of await transcriptSteps(
    ClaudeCodeSession.fromTranscriptPath(transcriptPath),
  )) {
    const human = humanInput(step);
    if (human?.startsTurn)
      turn = { lastHumanInput: human, blocks: [], lastText: '' };
    else if (human) turn.lastHumanInput = human;
    if (step.source !== 'agent') continue;
    turn.blocks.push(...(step.tool_calls ?? []));
    if (typeof step.message === 'string' && step.message)
      turn.lastText = step.message;
    for (const answer of dialogAnswers(step)) turn.lastHumanInput = answer;
  }
  return turn;
}

// A line that hands the user a `!` command to run, also inside a code block;
// a markdown image (![alt](src)) is not one.
const HANDED_COMMAND = /^[ \t]*!(?!\[)[ \t]*\S/m;

/**
 * The turn only answers the user's question: his last input asks one, it is
 * no wrap-up question, the turn wrote nothing and its final message hands the
 * user no `!` command (forensics 2026-11-26, K2: 76 fires on such turns once
 * wrap-up questions are left out).
 */
async function questionOnlyTurn(input: ClaudeHookInput): Promise<boolean> {
  if (!hasTranscript(input)) return false;
  const { lastHumanInput, blocks, lastText } = await currentTurn(
    input.transcript_path,
  );
  if (!lastHumanInput || !asksAQuestion(lastHumanInput.text)) return false;
  if (WRAP_UP_QUESTION.test(lastHumanInput.text)) return false;
  const finalText =
    typeof input.last_assistant_message === 'string'
      ? input.last_assistant_message
      : lastText;
  return !blocks.some(writes) && !HANDED_COMMAND.test(finalText);
}

// "Safe to close" as a verdict, not "Not safe to close (yet)": a negated
// verdict claims nothing (the blind judge, 2026-11-26).
const AFFIRMED_SAFE_TO_CLOSE =
  /(?<!\b(?:not|never)\s+|n't\s+)(?<!\b(?:not|never)\s+yet\s+)\bsafe to close\b/i;
// A sentence that opens with a condition: "Once both pass, the session is safe to close".
const CONDITION_OPENER =
  /^[\s*_>#-]*(?:once|when|after|if|until|unless|as soon as)\b/i;

// The final message claims the session can close now, in a sentence of its own.
function claimsSafeToClose(text: string): boolean {
  return text
    .split(/(?<=[.!?])\s+|\n/)
    .some(
      (sentence) =>
        AFFIRMED_SAFE_TO_CLOSE.test(sentence) &&
        !CONDITION_OPENER.test(sentence),
    );
}

// The housekeeping skill's duty list: "Safe to close" needs both scripts in the same turn.
// close-check prints every CHECK line to mark only with --all (#5874, agent-plugin
// b7e7348); its default short form gives a count per section.
const CLOSE_OUT_SCRIPTS = [
  /close-check\.mjs[^;&|\n]*\s--all(?!\S)/,
  /records-check\.mjs/,
];

async function closeOutScriptsRanThisTurn(
  input: ClaudeHookInput,
): Promise<boolean> {
  if (!hasTranscript(input)) return false;
  const { blocks } = await currentTurn(input.transcript_path);
  const commands = blocks.map(bashCommand);
  return CLOSE_OUT_SCRIPTS.every((script) =>
    commands.some((command) => script.test(command)),
  );
}

// Each running task by kind, id and description, so the agent cannot report
// "nothing is running" while a subagent it no longer remembers (one started
// before a /clear) still edits the checkout.
function runningWork(input: ClaudeHookInput): string[] {
  const tasks: unknown = input.background_tasks;
  if (!Array.isArray(tasks)) return [];
  return tasks.map((task: unknown) => {
    const name = [stringField(task, 'type'), stringField(task, 'id')]
      .filter(Boolean)
      .join(' ');
    const description = stringField(task, 'description');
    if (description !== undefined && description !== '')
      return name === '' ? description : `${name} (${description})`;
    // Claude Code sends background_tasks with no schema: a task with no type, id or
    // description is still running work, so it is shown as Claude Code sent it.
    return name === '' ? JSON.stringify(task) : name;
  });
}

// A final message that defers named next work to running work: "everything else waits on it",
// "next after it: commit", "when it finishes I'll … then start #5127". That is the claim the idle
// sweep checks, and after 5833640 housekeeping-due stayed quiet on it when nothing was committed
// since the last sweep: 13 of the 13 misses Ezz answered with "don't idle" or "what are you waiting
// on?" on 2026-11-26..27 (#6067). It matched 62 of 1458 real final messages of 2026-11-13..27;
// any wait wording matched 562, which would bring back the noise 5833640 removed.
const DEFERS_NEXT_WORK =
  /\b(?:next after (?:it|that|them)\b|next,? in order\b|(?:when|once|after) (?:it|they|that|th(?:is|ese)|the [\w#/.-]+(?: [\w#/.-]+){0,3}) (?:finishes|finish|lands|land|completes|reports|returns|is done|are done|is back|ends)\b[^.\n]{1,60}\b(?:I(?:'|’)ll|I will|then|starts?|begins?)\b|(?:starts?|begins?|comes) (?:once|after|when) (?:it|they|that|the [\w#/.-]+(?: [\w#/.-]+){0,3}) (?:is back|finishes|lands|reports|completes)\b|every remaining item waits on|(?:everything|all) (?:left|else|remaining) waits on)/i;

async function defersWorkToRunningWork(
  input: ClaudeHookInput,
): Promise<boolean> {
  return (
    runningWork(input).length > 0 &&
    DEFERS_NEXT_WORK.test(await finalAssistantText(input))
  );
}

// A headless run (`claude -p`, the Agent SDKs) has no AskUserQuestion and no
// person to sweep for. Claude Code names how it started only in its
// environment (CLAUDE_CODE_ENTRYPOINT: 'cli' in a terminal, 'sdk-cli' under
// -p), so hook.ts copies it into the input. An input without it counts as
// interactive.
function runsHeadless(input: ClaudeHookInput): boolean {
  const entrypoint = input['claude_code_entrypoint'];
  return typeof entrypoint === 'string' && entrypoint.startsWith('sdk-');
}

/**
 * What a stop owes: a full sweep, only a reminder to keep working, or nothing.
 * A close claim always owes the sweep, also while work runs.
 */
async function housekeepingDemand(input: ClaudeHookInput): Promise<Demand> {
  if (runsHeadless(input)) return undefined;
  const defers = await defersWorkToRunningWork(input);
  if (!hasTranscript(input)) return defers ? 'sweep' : undefined;

  const { changed, sweptThisTurn, idleSweepAllowed } = await sweepState(
    input.transcript_path,
  );
  const closeClaim =
    !sweptThisTurn && CLOSE_CLAIM.test(await finalAssistantText(input));
  if (!closeClaim && !changed && !defers) return undefined;
  if (await questionOnlyTurn(input)) return undefined;
  return closeClaim || runningWork(input).length === 0 || idleSweepAllowed
    ? 'sweep'
    : 'keep-working';
}

type Demand = 'sweep' | 'keep-working' | undefined;

// housekeeping-due and keep-working ask the same question of one stop, and each
// answer reads the transcript: the second rule takes the first one's answer.
const demands = new WeakMap<ClaudeHookInput, Promise<Demand>>();
function stopDemand(input: ClaudeHookInput): Promise<Demand> {
  const known = demands.get(input);
  if (known) return known;
  const demand = housekeepingDemand(input);
  demands.set(input, demand);
  return demand;
}

const SWEEP_CALL = 'call the personal:housekeeping skill';
const NOT_FROM_MEMORY = '(a sweep from memory does not count)';

export const stopRules: ReminderRule[] = [
  {
    id: 'ask-in-the-tool',
    target: 'stop-feedback',
    events: ['Stop'],
    continuedStops: 'once',
    when: async (input) => {
      if (runsHeadless(input)) return false;
      return (
        asksInProse(await finalAssistantText(input)) &&
        !(await questionOnlyTurn(input))
      );
    },
    message:
      'Your final message asks the user something or waits on him in prose. He reads only AskUserQuestion. Explain in the chat in plain words, then ask in AskUserQuestion with a one-line question and short labels, your pick first, 2-4 options each. The dialog asks only decisions: a hands-on step for him (a manual step, a command or a slash command to type) ends the turn in the chat, with what to report back, and no dialog after it. A `!` command is the last line of the chat. Do not restate the asks as text.',
  },
  {
    id: 'housekeeping-due',
    target: 'stop-feedback',
    events: ['Stop'],
    when: async (input) => (await stopDemand(input)) === 'sweep',
    message: (input) => {
      const running = runningWork(input);
      return running.length > 0
        ? `Background work is still running: ${running.join('; ')}. Before this turn ends, ${SWEEP_CALL} in idle mode ${NOT_FROM_MEMORY}: ask the user every decision only he can make for the rest of the work, from the session's first message, in one AskUserQuestion round, then go on with the work he asked for in this session that the running work does not block. A test run, CI run, push or deploy never holds that work. Open nothing new. End the turn with what remains: what runs and who receives it, and each queued item with what it waits on.`
        : `Before this turn ends, ${SWEEP_CALL} in before-done mode ${NOT_FROM_MEMORY}.`;
    },
  },
  {
    id: 'keep-working',
    target: 'stop-feedback',
    events: ['Stop'],
    when: async (input) => (await stopDemand(input)) === 'keep-working',
    message: (input) =>
      `Background work is still running: ${runningWork(input).join('; ')}. If a decision only the user can make came up since the last sweep, ask him in AskUserQuestion now. Go on with the work he asked for in this session that the running work does not block, and open nothing new. End the turn with what runs, who receives its result and what each queued item waits on. If that work ends before this turn does, ${SWEEP_CALL} in before-done mode ${NOT_FROM_MEMORY} before the turn ends: no reminder comes at that stop.`,
  },
  {
    id: 'close-check-before-safe-to-close',
    target: 'stop-feedback',
    events: ['Stop'],
    continuedStops: 'once',
    when: async (input) =>
      !runsHeadless(input) &&
      claimsSafeToClose(await finalAssistantText(input)) &&
      !(await closeOutScriptsRanThisTurn(input)),
    message:
      "You wrote 'Safe to close' without running the housekeeping skill's scripts/close-check.mjs --all and scripts/records-check.mjs in this turn. Run both, read their whole output (no pipe or redirect), mark every line they print (done with its evidence, or open with its item or reason), and give the Duty list.",
  },
];
