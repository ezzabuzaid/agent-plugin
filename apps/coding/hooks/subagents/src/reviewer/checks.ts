// The checks of coding:reviewer's contract that code can do exactly (#7087;
// study research/reviewer-agent-contract.md, approved 2026-12-04): it never
// changes a repo, and its report carries a verdict and proven findings. The
// judgment rules (angles, one vote per candidate, what counts as a finding)
// stay in apps/coding/agents/reviewer.md.
import { resolve } from 'node:path';

import type {
  ClaudeHookInput,
  GuardRule,
  ReminderRule,
} from '@deepagents/experimental/coding-agent-reminders';

import { expandHome } from '../files.ts';
import { handbackRules } from '../handback-rules.ts';
import { handbackReport } from '../handback.ts';
import { readableBash } from '../readable.ts';
import { gitSubcommand, programName, simpleCommands } from '../shell.ts';
import { WRITES, committable } from '../writes.ts';
import { reviewProblems } from './report.ts';

export const AGENT = 'coding:reviewer';

const GIT_WRITES = new Set([
  'add',
  'am',
  'checkout',
  'cherry-pick',
  'clean',
  'commit',
  'merge',
  'mv',
  'pull',
  'push',
  'rebase',
  'reset',
  'restore',
  'revert',
  'rm',
  'stash',
  'switch',
  'tag',
]);
const INSTALLS = new Set([
  'add',
  'ci',
  'i',
  'install',
  'link',
  'remove',
  'uninstall',
  'up',
  'update',
]);
const NX_WRITES = new Set(['sync', 'format', 'format:write', 'g', 'generate']);

// Why the words change a repo, or undefined for a read, a probe or a gate.
function repoWrite(words: string[]): string | undefined {
  const [program = '', ...rest] = words;
  const name = programName(program);
  if (name === 'git') {
    const sub = gitSubcommand(rest);
    if (
      sub?.name === 'apply' &&
      !rest.includes('--check') &&
      !rest.includes('--stat')
    )
      return 'git apply';
    // stash list and stash show read the stash.
    if (sub?.name === 'stash' && ['list', 'show'].includes(sub.args[0] ?? ''))
      return undefined;
    if (sub !== undefined && GIT_WRITES.has(sub.name)) return `git ${sub.name}`;
  }
  const [verb = ''] = rest;
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(name) && INSTALLS.has(verb))
    return `${name} ${verb}`;
  if (name === 'nx' && NX_WRITES.has(verb)) return `nx ${verb}`;
  if (name === 'prettier' && (rest.includes('--write') || rest.includes('-w')))
    return 'prettier --write';
  if (name === 'eslint' && rest.includes('--fix')) return 'eslint --fix';
  return undefined;
}

// The first repo change the input makes: an Edit/Write/NotebookEdit of a file
// git could commit, or a shell command that writes to a repo.
async function repoChange(input: ClaudeHookInput): Promise<string | undefined> {
  const start = input.cwd ?? '/';
  const { tool_name: tool } = input;
  if (tool === undefined) return undefined;
  if (WRITES.has(tool)) {
    const target =
      input.tool_input?.file_path ?? input.tool_input?.notebook_path;
    if (typeof target !== 'string' || target === '') return undefined;
    return (await committable(resolve(start, expandHome(target))))
      ? `${tool} ${target}`
      : undefined;
  }
  const command = input.tool_input?.command;
  if (tool !== 'Bash' || typeof command !== 'string') return undefined;
  for (const { words, redirects, cwd } of simpleCommands(command, start)) {
    const write = repoWrite(words);
    if (write !== undefined) return write;
    for (const target of redirects)
      if (await committable(resolve(cwd, expandHome(target))))
        return `> ${target}`;
  }
  return undefined;
}

// when() finds the problems and deny() names them, for the same hook input.
const found = new WeakMap<ClaudeHookInput, string[]>();

const handback = handbackRules({
  agent: AGENT,
  id: 'reviewer',
  problems: async (message) => {
    const { problems, report } = await handbackReport(message);
    return report === undefined
      ? problems
      : [...problems, ...(await reviewProblems(report))];
  },
});

export const reviewerGuards: GuardRule[] = [
  readableBash({ agent: AGENT, id: 'reviewer' }),
  {
    // Ezz 2026-12-04: the reviewer is always read-only; a verify-and-fix brief
    // goes to the implementer. November's change reviewers made no repo edit
    // when told; the 2 verify runs that edited had briefs that allowed it.
    id: 'reviewer-read-only',
    when: async (input: ClaudeHookInput) => {
      if (input.agent_type !== AGENT) return false;
      const change = await repoChange(input);
      if (change !== undefined) found.set(input, [change]);
      return change !== undefined;
    },
    deny: (input) =>
      [
        `${AGENT} is read-only: it judges and reports, and never changes a repo (refused: ${(found.get(input) ?? []).join(', ')}).`,
        'Probes and their data go to a scratch folder; the report goes to ~/.claude/scratch/review/<slug>.md. A fix goes back to the main session as a finding.',
      ].join('\n'),
  },
  handback.guard,
];

export const reviewerReminders: ReminderRule[] = [handback.reminder];
