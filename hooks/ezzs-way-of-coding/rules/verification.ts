import type {
  ClaudeHookInput,
  GuardRule,
  ReminderRule,
} from '@deepagents/experimental/coding-agent-reminders';
import { ClaudeCodeSession, ClaudeCodeSubagent } from '@deepagents/trajectory';

import { stopEvents } from './events.ts';
import { handedBackThisTurn, transcriptSteps } from './transcript.ts';

// A final message that hands a verification gap to the user instead of closing it.
// A bare "unverified" counts only as a standalone word: not inside a hyphenated
// name such as this rule's id, and not in talk about *calling* something unverified.
const unverifiedClaim =
  /(?:(?<![-\w])(?<!call(?:ed|ing)? (?:it |them |this |something |anything |behavior )?)unverified(?![-\w])|\b(?:not (?:yet )?(?:been )?(?:verified|confirmed|tested|exercised) live|not (?:yet )?(?:been )?verified|could(?:n't| not) (?:verify|confirm|test)|did(?:n't| not) (?:verify|probe|test)(?: (?:it|this|them))? live|(?:synthetic|mock(?:ed)?) (?:tests?|fixtures?) only|covered (?:only )?by (?:synthetic|mock(?:ed)?) (?:tests?|fixtures?)(?: only)?|untested live|without (?:a )?live (?:check|verification|probe))\b)/i;

// Text that mentions a word does not claim it (the use–mention distinction).
// Fenced code blocks quote output or messages, code spans name things (rule
// ids, flags), and quotes cite a word ("unverified", 'unverified') rather than
// say it. A quote stays on one line, so a stray quote mark cannot hide the rest.
// A single quote counts only at word edges, so apostrophes ("couldn't",
// "user's") never open or close one.
export function prose(text: string): string {
  return text
    .replaceAll(
      /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[^\n]*$|(?![\s\S]))/gm,
      ' ',
    )
    .replaceAll(/`[^`]*`/g, ' ')
    .replaceAll(
      /"[^"\n]*"|“[^”\n]*”|‘[^’\n]*’|(?<![\w'])'[^'\n]+'(?![\w'])/g,
      ' ',
    );
}

export async function finalAssistantText(
  input: ClaudeHookInput,
): Promise<string> {
  if (typeof input.last_assistant_message === 'string')
    return prose(input.last_assistant_message);
  // On SubagentStop, transcript_path is the parent session's; the subagent's own
  // transcript is agent_transcript_path.
  const subagentStop = input.hook_event_name === 'SubagentStop';
  const path = subagentStop
    ? input.agent_transcript_path
    : input.transcript_path;
  if (typeof path !== 'string' || !path) return '';
  const session = subagentStop
    ? ClaudeCodeSubagent.fromTranscriptPath(path)
    : ClaudeCodeSession.fromTranscriptPath(path);
  let last = '';
  for (const step of await transcriptSteps(session)) {
    if (
      step.source === 'agent' &&
      typeof step.message === 'string' &&
      step.message
    )
      last = step.message;
  }
  return prose(last);
}

export const verificationRules: ReminderRule[] = [
  {
    id: 'live-verify-before-unverified',
    target: 'stop-feedback',
    events: stopEvents,
    when: async (input) =>
      unverifiedClaim.test(await finalAssistantText(input)),
    message: [
      'Your final message reports something as unverified, untested live, or covered only by synthetic tests. Do not hand that gap to the user; close it before stopping.',
      '- Run the live check now: widen the probe to the full history instead of a sample window, create real objects in the real app (then delete them and confirm with a fresh read), and use earlier evidence that the data exists.',
      '- Leave it unverified only when the environment genuinely cannot produce it. Then name the exact blocker (missing permission, credential, account, hardware, or a user action) and what the user must do to unblock it. "I did not check" is not a blocker.',
    ].join('\n'),
  },
];

export const verificationGuards: GuardRule[] = [
  {
    id: 'live-verify-before-handback',
    // The library denies when a guard throws; this guard must fail open.
    when: async (input) => {
      try {
        const message = input.tool_input?.message;
        return (
          input.tool_name === 'SubagentHandback' &&
          typeof message === 'string' &&
          unverifiedClaim.test(prose(message)) &&
          !(await handedBackThisTurn(input))
        );
      } catch {
        return false;
      }
    },
    deny: [
      'Your report hands an unverified gap to your caller. Close it before you hand back: run the live check now.',
      '- Leave it unverified only when the environment genuinely cannot produce it. Then name the exact blocker (missing permission, credential, account, hardware, or a user action) in the report and call SubagentHandback again; that call goes through.',
    ].join('\n'),
  },
];
