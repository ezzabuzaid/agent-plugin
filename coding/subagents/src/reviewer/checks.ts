// The checks of coding:reviewer's contract that code can do exactly (#7087;
// study research/reviewer-agent-contract.md, approved 2026-12-04): it never
// changes a repo, and its report carries a verdict and proven findings. The
// judgment rules (angles, one vote per candidate, what counts as a finding)
// stay in coding/agents/reviewer.md.
import { resolve } from 'node:path';

import type {
  ClaudeHookInput,
  GuardRule,
  ReminderRule,
} from '@deepagents/experimental/coding-agent-reminders';
import { parse } from 'shell-quote';

import { handbackReport } from '../handback.ts';
import { handedBackThisTurn, lastReply, subagentSteps } from '../transcript.ts';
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

// The simple commands of a shell line (split at &&, ||, ;, | and newlines),
// each as its words without leading VAR=value assignments, plus the files it
// redirects output into.
function simpleCommands(command: string): {
  words: string[];
  redirects: string[];
}[] {
  const commands: { words: string[]; redirects: string[] }[] = [];
  let current: { words: string[]; redirects: string[] } = {
    words: [],
    redirects: [],
  };
  let redirecting = false;
  for (const token of parse(command)) {
    if (typeof token === 'string') {
      if (redirecting) current.redirects.push(token);
      else if (current.words.length > 0 || !/^\w+=/.test(token))
        current.words.push(token);
      redirecting = false;
    } else if ('op' in token && (token.op === '>' || token.op === '>>'))
      redirecting = true;
    else if ('op' in token && token.op === 'glob')
      current.words.push(token.pattern);
    else if ('op' in token) {
      commands.push(current);
      current = { words: [], redirects: [] };
    }
  }
  commands.push(current);
  return commands;
}

// The git subcommand after its global options (-C dir, -c key=value, --flag).
function gitSubcommand(args: string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '-C' || arg === '-c') i++;
    else if (!arg.startsWith('-')) return arg;
  }
  return undefined;
}

// Why the words change a repo, or undefined for a read, a probe or a gate.
function repoWrite(words: string[]): string | undefined {
  const [program = '', ...rest] =
    words[0] === 'npx' || words[0] === 'pnpx' ? words.slice(1) : words;
  const name = program.split('/').at(-1) ?? program;
  if (name === 'git') {
    const sub = gitSubcommand(rest);
    if (
      sub === 'apply' &&
      !rest.includes('--check') &&
      !rest.includes('--stat')
    )
      return 'git apply';
    if (sub !== undefined && GIT_WRITES.has(sub)) return `git ${sub}`;
  }
  if (
    ['npm', 'pnpm', 'yarn', 'bun'].includes(name) &&
    INSTALLS.has(rest[0] ?? '')
  )
    return `${name} ${rest[0]}`;
  if (name === 'nx' && NX_WRITES.has(rest[0] ?? '')) return `nx ${rest[0]}`;
  if (name === 'prettier' && (rest.includes('--write') || rest.includes('-w')))
    return 'prettier --write';
  if (name === 'eslint' && rest.includes('--fix')) return 'eslint --fix';
  return undefined;
}

// The first repo change the input makes: an Edit/Write/NotebookEdit of a file
// git could commit, or a shell command that writes to a repo.
async function repoChange(input: ClaudeHookInput): Promise<string | undefined> {
  const cwd = input.cwd ?? '/';
  if (WRITES.has(input.tool_name ?? '')) {
    const target =
      input.tool_input?.file_path ?? input.tool_input?.notebook_path;
    if (typeof target !== 'string' || target === '') return undefined;
    return (await committable(resolve(cwd, target)))
      ? `${input.tool_name} ${target}`
      : undefined;
  }
  const command = input.tool_input?.command;
  if (input.tool_name !== 'Bash' || typeof command !== 'string')
    return undefined;
  for (const { words, redirects } of simpleCommands(command)) {
    const write = repoWrite(words);
    if (write) return write;
    for (const target of redirects)
      if (await committable(resolve(cwd, target))) return `> ${target}`;
  }
  return undefined;
}

// when() finds the problems and deny() names them, for the same hook input.
const found = new WeakMap<ClaudeHookInput, string[]>();

async function handbackProblems(message: string): Promise<string[]> {
  const { problems, report } = await handbackReport(message);
  return report === undefined
    ? problems
    : [...problems, ...(await reviewProblems(report))];
}

export const reviewerGuards: GuardRule[] = [
  {
    // Ezz 2026-12-04: the reviewer is always read-only; a verify-and-fix brief
    // goes to the implementer. November's change reviewers made no repo edit
    // when told; the 2 verify runs that edited had briefs that allowed it.
    id: 'reviewer-read-only',
    when: async (input: ClaudeHookInput) => {
      if (input.agent_type !== AGENT) return false;
      const change = await repoChange(input);
      if (change) found.set(input, [change]);
      return change !== undefined;
    },
    deny: (input) =>
      [
        `${AGENT} is read-only: it judges and reports, and never changes a repo (refused: ${(found.get(input) ?? []).join(', ')}).`,
        'Probes and their data go to a scratch folder; the report goes to ~/.claude/scratch/review/<slug>.md. A fix goes back to the main session as a finding.',
      ].join('\n'),
  },
  {
    // Refused once per turn: a second hand-back goes through, so a check that is
    // wrong for one report cannot trap the agent. An unreadable transcript lets
    // the hand-back through. Copied from researcher-handback-evidence
    // (strike 2, docs/copied-code.md).
    id: 'reviewer-handback-evidence',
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
      const problems = await handbackProblems(message);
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

export const reviewerReminders: ReminderRule[] = [
  {
    // A run that ends without SubagentHandback is checked at SubagentStop; a
    // continued stop goes through. Copied from researcher-report-evidence
    // (strike 2, docs/copied-code.md).
    id: 'reviewer-report-evidence',
    target: 'stop-feedback',
    events: ['SubagentStop'],
    when: async (input: ClaudeHookInput) => {
      if (input.agent_type !== AGENT) return false;
      const steps = await subagentSteps(input);
      if (!steps || handedBackThisTurn(steps, undefined)) return false;
      const problems = await handbackProblems(lastReply(steps));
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
