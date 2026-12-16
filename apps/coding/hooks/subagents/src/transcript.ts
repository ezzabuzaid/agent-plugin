// A named agent's own transcript, as its hook input points to it.
// Copied from apps/personal/hooks/ezzs-way-of-coding/rules/transcript.ts (strike 2,
// docs/copied-code.md): the plugin's bundle must not reach into Ezz's own hooks.
import { join } from 'node:path';

import type { ClaudeHookInput } from '@deepagents/experimental/coding-agent-reminders';
import {
  ClaudeCodeAdapter,
  ClaudeCodeSubagent,
  SessionReadError,
  type Step,
} from '@deepagents/trajectory';

export function toolArguments(
  steps: Step[],
  name: string,
): Record<string, unknown>[] {
  return steps.flatMap((step) =>
    step.source === 'agent'
      ? (step.tool_calls ?? [])
          .filter((call) => call.function_name === name)
          .map((call) => call.arguments)
      : [],
  );
}

export async function subagentSteps(
  input: ClaudeHookInput,
): Promise<Step[] | undefined> {
  const { transcript_path: sessionPath, agent_id: agentId } = input;
  if (
    typeof sessionPath !== 'string' ||
    !sessionPath.endsWith('.jsonl') ||
    typeof agentId !== 'string' ||
    !agentId
  )
    return undefined;
  try {
    const { trajectory, diagnostics } = await new ClaudeCodeAdapter().read(
      ClaudeCodeSubagent.fromTranscriptPath(
        join(
          sessionPath.slice(0, -'.jsonl'.length),
          'subagents',
          `agent-${agentId}.jsonl`,
        ),
      ),
      { subagents: false },
    );
    return diagnostics.some(({ code }) => code === 'invalid_json_line')
      ? undefined
      : trajectory.steps;
  } catch (error) {
    if (error instanceof SessionReadError) return undefined;
    throw error;
  }
}

function claudeCode(
  extra: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const value = extra?.claude_code;
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

// Where a turn of a subagent starts: its brief, or a message its caller sent to
// resume it; meta entries in the middle of a turn do not start one.
function startsAgentTurn(step: Step): boolean {
  if (step.source !== 'user' || typeof step.message !== 'string') return false;
  const { is_meta: isMeta, origin } = claudeCode(step.extra);
  return isMeta === true ? origin === 'coordinator' : step.message.length > 0;
}

// True when the subagent already tried to hand back earlier in its current
// turn, leaving out the call being judged.
export function handedBackThisTurn(steps: Step[], toolUseId: unknown): boolean {
  let earlier = false;
  for (const step of steps) {
    if (startsAgentTurn(step)) earlier = false;
    else if (
      step.source === 'agent' &&
      (step.tool_calls ?? []).some(
        (call) =>
          call.function_name === 'SubagentHandback' &&
          call.tool_call_id !== toolUseId,
      )
    )
      earlier = true;
  }
  return earlier;
}

// The agent's last reply: what a subagent that ends without SubagentHandback
// leaves its caller.
export function lastReply(steps: Step[]): string {
  for (const step of steps.toReversed()) {
    if (step.source !== 'agent') continue;
    const text =
      typeof step.message === 'string'
        ? step.message
        : step.message
            .flatMap((part) => (part.type === 'text' ? [part.text] : []))
            .join('\n');
    if (text.trim()) return text;
  }
  return '';
}
