// The guard every named agent that parses Bash puts first (#7290): a command
// its other guards cannot read is refused with the route around it, not with
// the library's bare "failed to evaluate", and not let through unjudged.
import type {
  ClaudeHookInput,
  GuardRule,
} from '@deepagents/experimental/coding-agent-reminders';

import { UnreadableCommand, simpleCommands } from './shell.ts';

export function readableBash({
  agent,
  id,
  unseen,
}: {
  /** The agent_type the guard acts on, such as coding:reviewer. */
  agent: string;
  /** The rule id prefix: `<id>-readable-bash`. */
  id: string;
  /** The refusal for one simple command whose words hide what the agent's own guards judge. */
  unseen?: (words: string[]) => string | undefined;
}): GuardRule {
  // Why the guards cannot judge a Bash command, or undefined when they can: a
  // line shell-quote cannot parse, or a program named by a variable.
  const why = (input: ClaudeHookInput): string | undefined => {
    const command = input.tool_input?.command;
    if (input.tool_name !== 'Bash' || typeof command !== 'string')
      return undefined;
    let commands: ReturnType<typeof simpleCommands>;
    try {
      commands = simpleCommands(command, input.cwd ?? '/');
    } catch (error) {
      if (!(error instanceof UnreadableCommand)) throw error;
      return `${agent}'s hooks cannot read this command (${error.message}). To run it, write the script with Write, then run the file.`;
    }
    for (const { words } of commands) {
      const program = words[0] ?? '';
      // shell-quote leaves `$` alone as the word before a `$(…)`, read apart.
      if (/^\$[\w{]/.test(program))
        return `${agent}'s hooks cannot tell which program \`${program}\` runs. Name the program, or write the script with Write, then run the file.`;
      const hidden = unseen?.(words);
      if (hidden !== undefined) return hidden;
    }
    return undefined;
  };
  // when() finds the reason and deny() returns it, for the same hook input.
  const found = new WeakMap<ClaudeHookInput, string>();
  return {
    id: `${id}-readable-bash`,
    when: (input: ClaudeHookInput) => {
      if (input.agent_type !== agent) return false;
      const reason = why(input);
      if (reason !== undefined) found.set(input, reason);
      return reason !== undefined;
    },
    deny: (input) => found.get(input) ?? '',
  };
}
