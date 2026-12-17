// The checks of coding:researcher's contract that code can do exactly (#7100;
// study research/researcher-agent-contract.md). Two kinds:
// - report checks read only the report file: hook.ts runs them at the
//   hand-back, and check-report.ts lets the agent run them while it works;
// - run checks read the agent's own transcript (did it search Ezz's memories,
//   did it fetch what it cites), so only the hook can run them.
// The judgment rules (plan first, go deep, judge sources) stay in
// apps/coding/agents/researcher.md.
import { resolve } from 'node:path';

import type {
  ClaudeHookInput,
  GuardRule,
  ReminderRule,
} from '@deepagents/experimental/coding-agent-reminders';
import type { Step } from '@deepagents/trajectory';

import { handbackRules } from '../handback-rules.ts';
import { handbackReport } from '../handback.ts';
import { toolArguments } from '../transcript.ts';
import { WRITES, committable } from '../writes.ts';
import { reportProblems } from './report.ts';

export const AGENT = 'coding:researcher';
// Claude Code puts a plugin's bin/ on the PATH of the Bash tool's shell only,
// not on a hook's, so this hook cannot see whether a `memory` command exists.
// It asks for the attempt instead: where none is on PATH, the attempt fails
// with "command not found", and that answers the question.
const MEMORY_RECALL = /\bmemory recall\b/;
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
  if (!commands.some((command) => MEMORY_RECALL.test(command)))
    problems.push(
      `Ezz's own record was not searched: run \`memory recall "<topic>"\` before you hand back; when no \`memory\` command is on PATH, the failed attempt is enough.`,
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

// Ezz 2026-12-03 (#7100): "if anything there could be done in code then it
// should be". In the blind tests a researcher read neither the repo it advised
// nor the memories, and another cited an absence it never searched for.
const handback = handbackRules({
  agent: AGENT,
  id: 'researcher',
  problems: async (message, steps) => {
    const { problems, report } = await handbackReport(message);
    if (report === undefined) return problems;
    return [
      ...problems,
      ...(await reportProblems(report)),
      ...runProblems(steps, report),
    ];
  },
});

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
  handback.guard,
];

export const researcherReminders: ReminderRule[] = [handback.reminder];
