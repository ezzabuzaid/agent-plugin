// coding:researcher's enforcement: Claude Code runs this on the plugin's hooks
// (coding/hooks/hooks.json): PreToolUse for every agent's Edit, Write,
// NotebookEdit and SubagentHandback, and every SubagentStop. A call by any
// other agent returns after reading its input, before anything else loads: the
// rules and their packages are separate chunks of the bundle, so the hook stays
// cheap for the sessions it does not judge.
import { text } from 'node:stream/consumers';

import type { ClaudeHookInput } from '@deepagents/experimental/coding-agent-reminders';

const raw = await text(process.stdin);
if (raw.trim().length !== 0) {
  const input: ClaudeHookInput = JSON.parse(raw);
  if (input.agent_type === 'coding:researcher') {
    const [
      { evaluateReminderHook, writeOutput },
      { researcherGuards, researcherReminders },
    ] = await Promise.all([
      import('@deepagents/experimental/coding-agent-reminders'),
      import('./researcher/checks.ts'),
    ]);
    const output = await evaluateReminderHook(input, {
      reminders: researcherReminders,
      guards: researcherGuards,
    });
    if (output) writeOutput(output);
  }
}
