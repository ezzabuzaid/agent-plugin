// The coding plugin's named-agent enforcement: Claude Code runs this on the
// plugin's hooks (apps/coding/hooks/hooks.json): PreToolUse for every agent's Edit,
// Write, NotebookEdit, Bash and SubagentHandback, PostToolUse for every Edit
// and Write, and every SubagentStop. A
// call by an agent with no rules here returns after reading its input, before
// anything else loads: each agent's rules and their packages are separate
// chunks of the bundle, so the hook stays cheap for the sessions it does not judge.
import { text } from 'node:stream/consumers';

import type {
  ClaudeHookInput,
  GuardRule,
  ReminderRule,
} from '@deepagents/experimental/coding-agent-reminders';

const rulesOf: Record<
  string,
  () => Promise<{ guards: GuardRule[]; reminders: ReminderRule[] }>
> = {
  'coding:implementer': async () => {
    const [
      { implementerGuards, implementerReminders },
      { implementerFeedback },
    ] = await Promise.all([
      import('./implementer/checks.ts'),
      import('./implementer/feedback.ts'),
    ]);
    return {
      guards: implementerGuards,
      reminders: [...implementerReminders, ...implementerFeedback],
    };
  },
  'coding:researcher': async () => {
    const { researcherGuards, researcherReminders } =
      await import('./researcher/checks.ts');
    return { guards: researcherGuards, reminders: researcherReminders };
  },
  'coding:reviewer': async () => {
    const { reviewerGuards, reviewerReminders } =
      await import('./reviewer/checks.ts');
    return { guards: reviewerGuards, reminders: reviewerReminders };
  },
};

const raw = await text(process.stdin);
if (raw.trim().length !== 0) {
  const input: ClaudeHookInput = JSON.parse(raw);
  const rules = rulesOf[input.agent_type ?? ''];
  if (rules) {
    const [{ evaluateReminderHook, writeOutput }, { guards, reminders }] =
      await Promise.all([
        import('@deepagents/experimental/coding-agent-reminders'),
        rules(),
      ]);
    const output = await evaluateReminderHook(input, { reminders, guards });
    if (output) writeOutput(output);
  }
}
