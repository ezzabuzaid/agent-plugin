import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { promisify } from 'node:util';

import type {
  ClaudeHookInput,
  GuardRule,
} from '@deepagents/experimental/coding-agent-reminders';

const git = promisify(execFile);

// The errno string of a failed fs call, or the exit code of a failed execFile.
const codeOf = (error: unknown): unknown =>
  Error.isError(error) && 'code' in error ? error.code : undefined;

async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    const code = codeOf(error);
    if (code === 'ENOENT' || code === 'ENOTDIR') return false;
    throw error;
  }
}

// A path git could commit: inside a work tree and not ignored there. A new
// file's folder may not exist yet, so git runs from its nearest existing
// ancestor.
async function committable(path: string): Promise<boolean> {
  let folder = dirname(path);
  while (!(await isFolder(folder))) {
    if (dirname(folder) === folder) return false;
    folder = dirname(folder);
  }
  // check-ignore exits 0 for an ignored path, 1 for a path git would commit
  // and 128 outside any work tree.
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

const RESEARCHER_WRITES = new Set(['Edit', 'Write', 'NotebookEdit']);

export const subagentGuards: GuardRule[] = [
  {
    // Ezz 2026-12-03: the researcher reads and reports; it never changes a file
    // a repo could commit. November's research runs wrote 142 files: 129
    // outside any repo, 8 git-ignored, 5 committable (3 of them mutex source
    // and docs). Its report goes to scratch; the main session copies it.
    id: 'researcher-writes-uncommittable-only',
    when: async (input: ClaudeHookInput) => {
      if (input.agent_type !== 'coding:researcher') return false;
      if (!RESEARCHER_WRITES.has(input.tool_name ?? '')) return false;
      const target =
        input.tool_input?.file_path ?? input.tool_input?.notebook_path;
      if (typeof target !== 'string' || target === '') return false;
      return committable(resolve(input.cwd ?? '/', target));
    },
    deny: [
      'coding:researcher writes only files git cannot commit: it reads and reports, and never changes a repo.',
      'Write the report to ~/.claude/scratch/research/<slug>.md, or to the scratch path the brief names. The main session copies a report into a repo and files the backlog items.',
    ].join('\n'),
  },
  {
    id: 'subagent-effort-named',
    // The library denies when a guard throws; this guard must fail open, and
    // an input that is not an object is the tool's to reject, not this guard's.
    when: (input) => {
      try {
        const agent = input.tool_input;
        if (
          input.tool_name !== 'Agent' ||
          typeof agent !== 'object' ||
          agent === null
        )
          return false;
        // The Agent tool ignores effort for a fork and for a remote agent.
        if (agent.subagent_type === 'fork' || agent.isolation === 'remote')
          return false;
        return (
          agent.effort == null ||
          (typeof agent.effort === 'string' && agent.effort.trim() === '')
        );
      } catch {
        return false;
      }
    },
    deny: [
      "This Agent call names no effort, so the subagent inherits the session's. Pick it from the brief, unless the user, CLAUDE.md, a skill or a memory names a level:",
      '- `low`: the brief names the target and the result can be checked against the brief alone (find call sites, grep and report, fetch a page, run a command and report, apply a spelled-out edit, simplify named files).',
      '- `medium`: the agent decides what matters (debug an unknown cause, review or verify adversarially, design, write tests).',
      'Call Agent again with `effort` set; "lower" and "higher" are the relative forms the tool also accepts.',
    ].join('\n'),
  },
];
