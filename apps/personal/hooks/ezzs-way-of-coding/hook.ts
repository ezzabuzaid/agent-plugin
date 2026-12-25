import { parseArgs } from 'node:util';

import {
  type ReminderHookConfig,
  evaluateReminderHook,
  readStdin,
  writeOutput,
} from '@deepagents/experimental/coding-agent-reminders';

// The package's rules/index.ts loads each rule module on its own; this import is dynamic so
// that an index.ts that cannot load is named on stderr and the hook still
// exits 0, instead of crashing for every session on the machine (#5777).
async function rulesConfig(): Promise<ReminderHookConfig | undefined> {
  try {
    return (await import('@agent-plugin/ezzs-way-rules')).ezzsWayOfCodingConfig;
  } catch (error) {
    process.stderr.write(
      `ezzs-way-of-coding: rules/index.ts failed to load, every rule is off: ${Error.isError(error) ? error.message : String(error)}\n`,
    );
    return undefined;
  }
}

const raw = await readStdin();
const config = await rulesConfig();
if (raw.trim().length !== 0 && config) {
  // Claude Code names how it started (terminal or `claude -p`) only in the
  // environment of its hooks; settings.json passes it as the first argument, so
  // the hook reads no environment and loads no schema. The rules read it from
  // the input, so a test can state it.
  const [entrypoint] = parseArgs({ allowPositionals: true }).positionals;
  const parsed: unknown = JSON.parse(raw);
  // Every rule names the events it runs on, so an input without one gets no output.
  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    'hook_event_name' in parsed &&
    typeof parsed.hook_event_name === 'string'
  ) {
    const input = {
      ...parsed,
      hook_event_name: parsed.hook_event_name,
      claude_code_entrypoint: entrypoint === '' ? undefined : entrypoint,
    };
    const output = await evaluateReminderHook(input, config);
    if (output) writeOutput(output);
  }
}
