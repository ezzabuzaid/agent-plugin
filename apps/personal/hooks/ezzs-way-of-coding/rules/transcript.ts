import { join } from 'node:path';

import type { ClaudeHookInput } from '@deepagents/experimental/coding-agent-reminders';
import {
  ClaudeCodeAdapter,
  type ClaudeCodeSession,
  ClaudeCodeSubagent,
  SessionReadError,
  type Step,
} from '@deepagents/trajectory';

/**
 * The steps of a Claude Code transcript, read through @deepagents/trajectory
 * (agent-plugin #6100). A transcript that is missing, unreadable or holds no
 * step gives no steps, so a caller treats 'no transcript' and 'no match' the
 * same way.
 */
export async function transcriptSteps(
  session: ClaudeCodeSession | ClaudeCodeSubagent,
): Promise<Step[]> {
  try {
    const { trajectory } = await new ClaudeCodeAdapter().read(session, {
      subagents: false,
    });
    return trajectory.steps;
  } catch (error) {
    if (error instanceof SessionReadError) return [];
    throw error;
  }
}

/**
 * The steps of a transcript whose every complete line parses, or undefined
 * when it cannot be read or holds a malformed line. A half-written last line
 * is tolerated: the agent may still be writing it.
 */
export async function wholeTranscriptSteps(
  session: ClaudeCodeSession | ClaudeCodeSubagent,
): Promise<Step[] | undefined> {
  try {
    const { trajectory, diagnostics } = await new ClaudeCodeAdapter().read(
      session,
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

/**
 * The steps of the subagent whose hook input this is, from its own transcript
 * (`<session>/subagents/agent-<id>.jsonl`). Undefined when the input names no
 * subagent or its transcript cannot be read whole.
 */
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
  return wholeTranscriptSteps(
    ClaudeCodeSubagent.fromTranscriptPath(
      join(
        sessionPath.slice(0, -'.jsonl'.length),
        'subagents',
        `agent-${agentId}.jsonl`,
      ),
    ),
  );
}

// Where a turn of a subagent starts: its brief, or a message its caller sent to
// resume it. Claude Code also writes meta user entries in the middle of a turn
// (system reminders, task notifications, peer messages, the hand-back nudge
// after a stop), and those do not start a turn.
function startsAgentTurn(step: Step): boolean {
  if (step.source !== 'user' || typeof step.message !== 'string') return false;
  const { is_meta: isMeta, origin } = claudeCode(step.extra);
  return isMeta === true ? origin === 'coordinator' : step.message.length > 0;
}

function handbackIds(step: Step): string[] {
  if (step.source !== 'agent') return [];
  return (step.tool_calls ?? [])
    .filter((call) => call.function_name === 'SubagentHandback')
    .map((call) => call.tool_call_id);
}

/**
 * True when the subagent already tried to hand back earlier in its current
 * turn. The call being judged is left out by its tool_use_id, because Claude
 * Code may or may not have written it to the transcript yet. Unknown means
 * "yes", so a missing or unreadable transcript never blocks a hand-back.
 */
export async function handedBackThisTurn(
  input: ClaudeHookInput,
): Promise<boolean> {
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

/** The `extra.claude_code` record the adapter writes on each step and result. */
export function claudeCode(
  extra: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const value = extra?.claude_code;
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}
