// The hand-back rules every named agent shares (docs/copied-code.md C7): its
// report is refused once at SubagentHandback and fed back once at SubagentStop.
// Each agent passes only which problems its hand-back has.
import type {
  ClaudeHookInput,
  GuardRule,
  ReminderRule,
} from '@deepagents/experimental/coding-agent-reminders';
import type { Step } from '@deepagents/trajectory';

import { handedBackThisTurn, lastReply, subagentSteps } from './transcript.ts';

export function handbackRules({
  agent,
  id,
  problems,
}: {
  /** The agent_type the rules act on, such as coding:researcher. */
  agent: string;
  /** The rule id prefix: `<id>-handback-evidence` and `<id>-report-evidence`. */
  id: string;
  /** What the hand-back message lacks, given the agent's own transcript. */
  problems: (message: string, steps: Step[]) => Promise<string[]>;
}): { guard: GuardRule; reminder: ReminderRule } {
  // when() finds the problems and deny()/message() name them, for the same hook input.
  const found = new WeakMap<ClaudeHookInput, string[]>();
  const notReady = (input: ClaudeHookInput) => [
    `${agent}'s report is not ready to hand back:`,
    ...(found.get(input) ?? []).map((problem) => `- ${problem}`),
  ];
  return {
    guard: {
      // Refused once per turn: a second hand-back goes through, so a check that
      // is wrong for one report cannot trap the agent. An unreadable transcript
      // lets the hand-back through.
      id: `${id}-handback-evidence`,
      when: async (input: ClaudeHookInput) => {
        const message = input.tool_input?.message;
        if (
          input.agent_type !== agent ||
          input.tool_name !== 'SubagentHandback' ||
          typeof message !== 'string'
        )
          return false;
        const steps = await subagentSteps(input);
        if (!steps || handedBackThisTurn(steps, input.tool_use_id))
          return false;
        const list = await problems(message, steps);
        found.set(input, list);
        return list.length > 0;
      },
      deny: (input) =>
        [
          ...notReady(input),
          'Fix these. If a check is wrong for this report, say why in the report and call SubagentHandback again; that call goes through.',
        ].join('\n'),
    },
    reminder: {
      // A subagent does not always get SubagentHandback: in the 2026-12-03 eval
      // (claude -p with dontAsk, project-only settings or a Haiku main thread)
      // the researcher ended with plain text, so its hand-back guard never ran.
      // Every run ends with SubagentStop, so the same checks run there. Feedback
      // on a stop makes the agent continue once; a continued stop goes through
      // (the library skips rules when stop_hook_active). A turn that already
      // called SubagentHandback was judged by the guard and is left alone.
      id: `${id}-report-evidence`,
      target: 'stop-feedback',
      events: ['SubagentStop'],
      when: async (input: ClaudeHookInput) => {
        if (input.agent_type !== agent) return false;
        const steps = await subagentSteps(input);
        if (!steps || handedBackThisTurn(steps, undefined)) return false;
        const list = await problems(lastReply(steps), steps);
        found.set(input, list);
        return list.length > 0;
      },
      message: (input) =>
        [
          ...notReady(input),
          'Fix these, then end your turn again. If a check is wrong for this report, say why in the report; your next stop goes through.',
        ].join('\n'),
    },
  };
}
