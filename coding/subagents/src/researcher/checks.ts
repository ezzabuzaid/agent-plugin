// The checks of coding:researcher's contract that code can do exactly (#7100;
// study research/researcher-agent-contract.md). Two kinds:
// - report checks read only the report file: hook.ts runs them at the
//   hand-back, and check-report.ts lets the agent run them while it works;
// - run checks read the agent's own transcript (did it search Ezz's memories,
//   did it fetch what it cites), so only the hook can run them.
// The judgment rules (plan first, go deep, judge sources) stay in
// coding/agents/researcher.md.
import { resolve } from 'node:path';

import type {
  ClaudeHookInput,
  GuardRule,
  ReminderRule,
} from '@deepagents/experimental/coding-agent-reminders';
import type { Step } from '@deepagents/trajectory';

import { handbackReport } from '../handback.ts';
import {
  handedBackThisTurn,
  lastReply,
  subagentSteps,
  toolArguments,
} from '../transcript.ts';
import { WRITES, committable } from '../writes.ts';
import { reportProblems } from './report.ts';

export const AGENT = 'coding:researcher';
const MEMORY_RECALL = 'memory-curator/memory/cli.ts recall';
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
  const { problems, report } = await handbackReport(message);
  if (report === undefined) return problems;
  return [
    ...problems,
    ...(await reportProblems(report)),
    ...runProblems(steps, report),
  ];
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
