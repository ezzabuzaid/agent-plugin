// The checks of coding:researcher's contract that code can do exactly (#7100;
// study research/researcher-agent-contract.md). Two kinds:
// - report checks read only the report file: hook.ts runs them at the
//   hand-back, and check-report.ts lets the agent run them while it works;
// - run checks read the agent's own transcript (did it search Ezz's memories,
//   did it fetch what it cites), so only the hook can run them.
// The judgment rules (plan first, go deep, judge sources) stay in
// coding/agents/researcher.md.
import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';

import type {
  ClaudeHookInput,
  GuardRule,
  ReminderRule,
} from '@deepagents/experimental/coding-agent-reminders';
import {
  ClaudeCodeAdapter,
  ClaudeCodeSubagent,
  SessionReadError,
  type Step,
} from '@deepagents/trajectory';

import { codeOf, expandHome, readText, reportProblems } from './report.ts';

export const AGENT = 'coding:researcher';
const HANDBACK_WORDS = 300;
const MEMORY_RECALL = 'memory-curator/memory/cli.ts recall';
const WRITES = new Set(['Edit', 'Write', 'NotebookEdit']);

const git = promisify(execFile);

async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    const code = codeOf(error);
    if (code === 'ENOENT' || code === 'ENOTDIR') return false;
    throw error;
  }
}

/**
 * A path git could commit: inside a work tree and not ignored there. A new
 * file's folder may not exist yet, so git runs from its nearest existing
 * ancestor; check-ignore exits 0 for an ignored path, 1 for a path git would
 * commit and 128 outside any work tree.
 */
export async function committable(path: string): Promise<boolean> {
  let folder = dirname(path);
  while (!(await isFolder(folder))) {
    if (dirname(folder) === folder) return false;
    folder = dirname(folder);
  }
  try {
    await git('git', ['-C', folder, 'check-ignore', '-q', '--', path]);
    return false;
  } catch (error) {
    const code = codeOf(error);
    if (code === 1) return true;
    if (code === 128) return false;
    throw error;
  }
}

function toolArguments(steps: Step[], name: string): Record<string, unknown>[] {
  return steps.flatMap((step) =>
    step.source === 'agent'
      ? (step.tool_calls ?? [])
          .filter((call) => call.function_name === name)
          .map((call) => call.arguments)
      : [],
  );
}

// A URL counts as retrieved when this run fetched it, or read its GitHub repo
// (clone, gh api, raw file) or npm package (npm view, npm pack) another way.
function retrieved(url: string, evidence: string): boolean {
  const bare = url
    .replace(/[#?].*$/, '')
    .replace(/\/+$/, '')
    .toLowerCase();
  if (evidence.includes(bare)) return true;
  const repo = bare.match(
    /^https?:\/\/(?:github\.com|raw\.githubusercontent\.com|api\.github\.com\/repos)\/([\w.-]+\/[\w.-]+)/,
  )?.[1];
  if (repo) return evidence.includes(repo.replace(/\.git$/, ''));
  const name = bare.match(
    /^https?:\/\/(?:www\.)?npmjs\.com\/package\/((?:@[\w.-]+\/)?[\w.-]+)/,
  )?.[1];
  if (name)
    return new RegExp(
      `npm (?:view|pack|info|show) ${name.replaceAll('.', '\\.')}\\b`,
    ).test(evidence);
  return false;
}

/** What the run lacks, from the agent's own transcript. */
export function runProblems(steps: Step[], report: string): string[] {
  const problems: string[] = [];
  const commands = toolArguments(steps, 'Bash')
    .map((args) => args.command)
    .filter((command) => typeof command === 'string');
  if (!commands.some((command) => command.includes(MEMORY_RECALL)))
    problems.push(
      `Ezz's own record was not searched: run \`node ~/.claude/skills/memory-curator/memory/cli.ts recall "<topic>"\` before you hand back.`,
    );
  const evidence = [
    ...commands,
    ...toolArguments(steps, 'WebFetch').map((args) => String(args.url ?? '')),
  ]
    .join('\n')
    .toLowerCase();
  // A URL in a fenced block or inline code is a value or a template
  // (`https://github.com/<repo>/blob/<SHA>`), not a citation: lychee too skips
  // verbatim sections unless --include-verbatim.
  const prose = report.replace(
    /^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[^\S\n]*$|`[^`\n]+`/gm,
    ' ',
  );
  const unfetched = [
    ...new Set(prose.match(/https?:\/\/[^\s)>\]`'"|]+/g) ?? []),
  ].filter((url) => !retrieved(url, evidence));
  if (unfetched.length > 0)
    problems.push(
      `These URLs were cited but never retrieved in this run; fetch them or mark the finding unproven: ${unfetched.slice(0, 10).join(' ')}`,
    );
  return problems;
}

async function handbackProblems(
  message: string,
  steps: Step[],
): Promise<string[]> {
  const problems: string[] = [];
  const words = message.split(/\s+/).filter(Boolean).length;
  if (words > HANDBACK_WORDS)
    problems.push(
      `The hand-back has ${words} words; keep it to ${HANDBACK_WORDS} and leave the rest in the report.`,
    );
  // A path, not the tail of a URL (https://host/x.md): nothing word-like, a colon or a slash before it.
  const path = message.match(/(?<![\w:/.~-])(?:~|\/)[^\s`'")\]]+\.md\b/)?.[0];
  const report = path ? await readText(expandHome(path)) : undefined;
  if (report === undefined)
    return [
      ...problems,
      path
        ? `The report ${path} does not exist; write it, then hand back its path.`
        : 'The hand-back names no report file; write the report and name its path.',
    ];
  return [
    ...problems,
    ...(await reportProblems(report)),
    ...runProblems(steps, report),
  ];
}

// Copied from hooks/ezzs-way-of-coding/rules/transcript.ts (strike 2,
// docs/copied-code.md): the plugin's bundle must not reach into Ezz's own hooks.
async function subagentSteps(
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
function handedBackThisTurn(steps: Step[], toolUseId: unknown): boolean {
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

// when() finds the problems and deny() names them, for the same hook input.
const found = new WeakMap<ClaudeHookInput, string[]>();

export const researcherGuards: GuardRule[] = [
  {
    // Ezz 2026-12-03: the researcher reads and reports; it never changes a file
    // a repo could commit. November's research runs wrote 142 files: 129
    // outside any repo, 8 git-ignored, 5 committable (3 of them mutex source
    // and docs). Its report goes to scratch; the main session copies it.
    id: 'researcher-writes-uncommittable-only',
    when: async (input: ClaudeHookInput) => {
      if (input.agent_type !== AGENT) return false;
      if (!WRITES.has(input.tool_name ?? '')) return false;
      const target =
        input.tool_input?.file_path ?? input.tool_input?.notebook_path;
      if (typeof target !== 'string' || target === '') return false;
      return committable(resolve(input.cwd ?? '/', target));
    },
    deny: [
      `${AGENT} writes only files git cannot commit: it reads and reports, and never changes a repo.`,
      'Write the report to ~/.claude/scratch/research/<slug>.md, or to the scratch path the brief names. The main session copies a report into a repo and files the backlog items.',
    ].join('\n'),
  },
  {
    // Ezz 2026-12-03 (#7100): "if anything there could be done in code then it
    // should be". In the blind tests a researcher read neither the repo it advised
    // nor the memories, and another cited an absence it never searched for.
    // Refused once per turn: a second hand-back goes through, so a check that is
    // wrong for one report cannot trap the agent. An unreadable transcript lets
    // the hand-back through.
    id: 'researcher-handback-evidence',
    when: async (input: ClaudeHookInput) => {
      const message = input.tool_input?.message;
      if (
        input.agent_type !== AGENT ||
        input.tool_name !== 'SubagentHandback' ||
        typeof message !== 'string'
      )
        return false;
      const steps = await subagentSteps(input);
      if (!steps || handedBackThisTurn(steps, input.tool_use_id)) return false;
      const problems = await handbackProblems(message, steps);
      found.set(input, problems);
      return problems.length > 0;
    },
    deny: (input) =>
      [
        `${AGENT}'s report is not ready to hand back:`,
        ...(found.get(input) ?? []).map((problem) => `- ${problem}`),
        'Fix these. If a check is wrong for this report, say why in the report and call SubagentHandback again; that call goes through.',
      ].join('\n'),
  },
];

// The agent's last reply: what a subagent that ends without SubagentHandback
// leaves its caller.
function lastReply(steps: Step[]): string {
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

export const researcherReminders: ReminderRule[] = [
  {
    // A subagent does not always get SubagentHandback: in the 2026-12-03 eval
    // (claude -p with dontAsk, project-only settings or a Haiku main thread) the
    // researcher ended with plain text, so researcher-handback-evidence never ran.
    // Every run ends with SubagentStop, so the same checks run there. Feedback on
    // a stop makes the agent continue once; a continued stop goes through
    // (the library skips rules when stop_hook_active). A turn that already
    // called SubagentHandback was judged by the guard and is left alone.
    id: 'researcher-report-evidence',
    target: 'stop-feedback',
    events: ['SubagentStop'],
    when: async (input: ClaudeHookInput) => {
      if (input.agent_type !== AGENT) return false;
      const steps = await subagentSteps(input);
      if (!steps || handedBackThisTurn(steps, undefined)) return false;
      const problems = await handbackProblems(lastReply(steps), steps);
      found.set(input, problems);
      return problems.length > 0;
    },
    message: (input) =>
      [
        `${AGENT}'s report is not ready to hand back:`,
        ...(found.get(input) ?? []).map((problem) => `- ${problem}`),
        'Fix these, then end your turn again. If a check is wrong for this report, say why in the report; your next stop goes through.',
      ].join('\n'),
  },
];
