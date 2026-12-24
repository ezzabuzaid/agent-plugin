// coding:implementer's report checks (study research/implementer-agent-contract.md,
// approved 2026-12-05): they read only the report file, the checkout it names
// and the patch it names, so the hand-back hook and the agent's own
// check-report.ts both run them. No package import, so check-report.mjs
// bundles small.
import { execFile } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';

import { codeOf, expandHome, readText } from '../files.ts';
import { HANDBACK_WORDS, cut, wordCount } from '../handback.ts';

const git = promisify(execFile);

const RESULT = /^Result:\s*(?:(?:done|partial)\b|blocked:\s*\S).*$/m;

type Changed =
  | { kind: 'none' }
  | { kind: 'list'; items: { path: string; what: string | undefined }[] };

type CommitStatus =
  | { kind: 'uncommitted' }
  | { kind: 'patch'; path: string }
  | { kind: 'malformed' };

type Gate = { command: string; exit: string };

// `Changed: none`, or a `Changed:` line and the `- <path> — <what>` items under it.
export function changed(report: string): Changed | undefined {
  if (/^Changed:\s*none\s*$/m.test(report)) return { kind: 'none' };
  const list = report.match(/^Changed:\s*\n((?:[-*] .*(?:\n|$))+)/m)?.[1];
  if (list === undefined) return undefined;
  return {
    kind: 'list',
    items: list
      .split('\n')
      .filter(Boolean)
      .map((item) => {
        const [path = '', what] = item.slice(2).split(/\s+—\s+/, 2);
        return { path: path.trim().replaceAll('`', ''), what: what?.trim() };
      }),
  };
}

function commitStatus(report: string): CommitStatus {
  const line = report.match(/^Commit status:\s*(.*?)\s*$/m)?.[1];
  if (line === undefined) return { kind: 'malformed' };
  if (/^uncommitted\b/.test(line)) return { kind: 'uncommitted' };
  const patch = line.match(/^patch:\s*(\S+)$/)?.[1]?.replaceAll('`', '');
  return patch === undefined
    ? { kind: 'malformed' }
    : { kind: 'patch', path: expandHome(patch) };
}

// A table row's cells; `\|` is a pipe inside a cell, as in a command.
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||(?<!\\)\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll('\\|', '|').replaceAll('`', ''));

// The rows of the first table whose header names a command and an exit column.
function gates(report: string): Gate[] | undefined {
  const lines = report.split('\n');
  for (const [index, line] of lines.entries()) {
    if (!line.trim().startsWith('|')) continue;
    const header = cells(line).map((cell) => cell.toLowerCase());
    const command = header.indexOf('command');
    const exit = header.indexOf('exit');
    if (command === -1 || exit === -1) continue;
    const rows: Gate[] = [];
    for (const row of lines.slice(index + 2)) {
      if (!row.trim().startsWith('|')) break;
      const values = cells(row);
      rows.push({ command: values[command] ?? '', exit: values[exit] ?? '' });
    }
    return rows;
  }
  return undefined;
}

/** The top folder of the checkout `folder` is in; undefined outside one. */
export async function checkoutRoot(
  folder: string,
): Promise<string | undefined> {
  try {
    const { stdout } = await git('git', [
      '-C',
      folder,
      'rev-parse',
      '--show-toplevel',
    ]);
    return stdout.trim();
  } catch (error) {
    if (codeOf(error) === 128) return undefined;
    throw error;
  }
}

// The paths `git status` shows as changed in the checkout at `root` (modified,
// added, deleted, renamed from or to, untracked), relative to it.
async function statusPaths(root: string): Promise<Set<string>> {
  const { stdout } = await git('git', [
    '-C',
    root,
    'status',
    '--porcelain',
    '-z',
    '--untracked-files=all',
  ]);
  // -z: `XY path`, and a rename's or copy's source as its own entry after it.
  return new Set(
    stdout
      .split('\0')
      .filter(Boolean)
      .map((entry) =>
        /^[ MADRCU?!]{2} /.test(entry) ? entry.slice(3) : entry,
      ),
  );
}

/** The path on the report's `Repo:` line, with a leading ~ expanded. */
export function reportRepo(report: string): string | undefined {
  const repoPath = report.match(/^Repo:\s*(\S+)\s*$/m)?.[1];
  return repoPath === undefined
    ? undefined
    : expandHome(repoPath.replaceAll('`', ''));
}

/** What the implementer's report lacks, from the report, its checkout and its patch. */
export async function implementerProblems(report: string): Promise<string[]> {
  const problems: string[] = [];
  if (!RESULT.test(report))
    problems.push(
      'The report has no `Result:` line (done, partial, or blocked: <why>).',
    );
  const repo = reportRepo(report);
  // The checkout's top folder, when Repo names exactly that.
  let root: string | undefined;
  if (repo === undefined || !isAbsolute(repo))
    problems.push(
      'The report has no `Repo:` line with the absolute path of the checkout.',
    );
  else {
    const top = await checkoutRoot(repo);
    if (top === undefined)
      problems.push(`The Repo ${repo} is not a git checkout.`);
    else if ((await realpath(repo)) !== top)
      problems.push(
        `The Repo ${repo} is not the checkout root; name ${top} instead.`,
      );
    else root = top;
  }
  const status = commitStatus(report);
  if (status.kind === 'malformed')
    problems.push(
      'The report has no `Commit status:` line (uncommitted, or patch: <absolute path>).',
    );
  else if (status.kind === 'patch') {
    if (!isAbsolute(status.path))
      problems.push(
        `The patch ${status.path} in Commit status is not an absolute path.`,
      );
    else if ((await readText(status.path)) === undefined)
      problems.push(
        `The patch ${status.path} in Commit status does not exist; write it, or say uncommitted.`,
      );
  }
  const list = changed(report);
  if (list === undefined)
    problems.push(
      'The report has no `Changed:` list (`- <path> — <what changed>` per file, or `Changed: none`).',
    );
  else if (list.kind === 'list') {
    const absolute = list.items.filter(({ path }) =>
      isAbsolute(expandHome(path)),
    );
    if (absolute.length > 0)
      problems.push(
        `Changed paths must be relative to the Repo line: ${absolute.map(({ path }) => path).join(' ')}`,
      );
    const unnamed = list.items.filter(({ what }) => !what);
    if (unnamed.length > 0)
      problems.push(
        `These Changed items do not say what changed (\`- <path> — <what changed>\`): ${unnamed.map(({ path }) => path).join(' ')}`,
      );
    // Work kept in a patch is restored in the tree, so git shows none of it.
    if (root !== undefined && status.kind !== 'patch') {
      const shown = await statusPaths(root);
      const missing = list.items
        .map(({ path }) => path)
        .filter((path) => !isAbsolute(path) && !shown.has(path));
      if (missing.length > 0)
        problems.push(
          `git status shows no change to these Changed paths; list only files you edited: ${missing.slice(0, 10).join(' ')}`,
        );
    }
  }
  const rows = gates(report);
  if (rows === undefined)
    problems.push(
      'The report has no `Gates` table with a command and an exit column.',
    );
  else if (rows.length === 0 && /^Result:\s*done\b/m.test(report))
    problems.push(
      'The Gates table has no rows: a done result names the gates it ran.',
    );
  else
    for (const [index, row] of rows.entries()) {
      if (!row.command)
        problems.push(`Gate row ${index + 1} names no command.`);
      if (!/^\d+$/.test(row.exit))
        problems.push(
          `Gate row ${index + 1}: exit must be a number; found: ${row.exit || 'nothing'}.`,
        );
    }
  if (!/^Open:\s*\S/m.test(report))
    problems.push(
      'The report has no `Open:` line (what is left, problems seen elsewhere, tests that look wrong, what slowed you down, or none).',
    );
  return problems;
}

// A report line by its label. Only a report that passes its checks gets a
// hand-back, and those checks require the line, so its absence is a caller bug.
const line = (report: string, label: string) => {
  const found = report.match(new RegExp(`^${label}:.*$`, 'm'))?.[0];
  if (found === undefined)
    throw new Error('A hand-back needs a report that passes its checks.');
  return found.trim();
};

// The lines that fit in `budget` words, and how many did not.
function fit(lines: string[], budget: number): [string[], number] {
  const shown: string[] = [];
  for (const text of lines) {
    if (wordCount(text) > budget) break;
    shown.push(text);
    budget -= wordCount(text);
  }
  return [shown, lines.length - shown.length];
}

/**
 * The hand-back for a report that passes its checks: its Result line, the
 * Changed paths and non-zero gates that fit in HANDBACK_WORDS, the gate count,
 * Commit status, Open's first line and the report's path last. The agent hands
 * it back as it is, so it never overruns the hook's limit.
 */
export function implementerHandback(report: string, path: string): string {
  const result = cut(line(report, 'Result'), 40);
  const commit = cut(line(report, 'Commit status'), 20);
  const open = cut(line(report, 'Open'), 40);
  const where = `Report: ${path}`;
  const rows = gates(report) ?? [];
  const failing = rows
    .filter((row) => row.exit !== '0')
    .map((row) => cut(`- ${row.command}: exit ${row.exit}`, 20));
  const gatesLine =
    failing.length === 0
      ? `Gates: ${rows.length} run, all exit 0.`
      : `Gates: ${rows.length} run, ${failing.length} non-zero:`;
  const list = changed(report);
  const paths =
    list?.kind === 'list'
      ? list.items.map((item) => cut(`- ${item.path}`, 10))
      : [];
  const changedLine =
    list?.kind === 'list' ? `Changed (${paths.length}):` : 'Changed: none';
  const more = (n: number) => `+${n} more in the report.`;
  let budget =
    HANDBACK_WORDS -
    wordCount([result, changedLine, gatesLine, commit, open, where].join(' ')) -
    2 * wordCount(more(paths.length + failing.length));
  const [gatesShown, gatesHidden] = fit(failing, budget);
  budget -= wordCount(gatesShown.join(' '));
  const [pathsShown, pathsHidden] = fit(paths, budget);
  return [
    result,
    changedLine,
    ...pathsShown,
    ...(pathsHidden > 0 ? [more(pathsHidden)] : []),
    gatesLine,
    ...gatesShown,
    ...(gatesHidden > 0 ? [more(gatesHidden)] : []),
    commit,
    open,
    where,
  ].join('\n');
}
