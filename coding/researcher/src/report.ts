// coding:researcher's report checks: they read only the report file, so the
// hand-back hook (checks.ts) and the agent's own check-report.ts both run them.
// No package import, so check-report.mjs bundles small.
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';

const PROOF_LEVELS = new Set(['probed', 'read', 'unproven']);
const ABSENCE =
  /\b(?:does not exist|doesn't exist|do not exist|not supported|is ignored|are ignored|no (?:published |existing |maintained )?(?:package|library|tool|project)s? (?:that|which|keeps?|reads?|does))\b/i;

// The errno string of a failed fs call, or the exit code of a failed execFile.
export const codeOf = (error: unknown): unknown =>
  Error.isError(error) && 'code' in error ? error.code : undefined;

export const expandHome = (path: string) =>
  path.startsWith('~/') ? `${homedir()}${path.slice(1)}` : path;

export async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    const code = codeOf(error);
    if (code === 'ENOENT' || code === 'EISDIR' || code === 'ENOTDIR')
      return undefined;
    throw error;
  }
}

// The Proof cell of each row of the report's first table that has a Proof column.
function proofCells(report: string): string[] | undefined {
  const lines = report.split('\n');
  const header = lines.findIndex(
    (line) => line.trim().startsWith('|') && /\|\s*Proof\s*\|/i.test(line),
  );
  if (header === -1) return undefined;
  const cells = (line: string) =>
    line
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((cell) => cell.trim());
  const column = cells(lines[header] ?? '').findIndex((cell) =>
    /^proof$/i.test(cell),
  );
  const rows: string[] = [];
  for (const line of lines.slice(header + 2)) {
    if (!line.trim().startsWith('|')) break;
    rows.push((cells(line)[column] ?? '').replaceAll('`', '').toLowerCase());
  }
  return rows;
}

/** What the report itself lacks, from the report file alone. */
export async function reportProblems(report: string): Promise<string[]> {
  const problems: string[] = [];
  if (!/^Verdict:/m.test(report))
    problems.push('The report has no `Verdict:` line.');
  const proofs = proofCells(report);
  if (proofs === undefined)
    problems.push('The report has no Findings table with a Proof column.');
  else {
    const bad = proofs.filter((cell) => !PROOF_LEVELS.has(cell));
    if (bad.length > 0)
      problems.push(
        `Proof cells must be probed, read or unproven; found: ${[...new Set(bad)].join(', ')}.`,
      );
  }
  if (!/^## Searched\b/m.test(report))
    problems.push('The report has no `## Searched` section.');
  if (ABSENCE.test(report) && !/searched and absent/i.test(report))
    problems.push(
      'The report claims something is absent but has no "Searched and absent" line saying where and how you searched.',
    );
  const missing: string[] = [];
  for (const [cite, file, line] of report.matchAll(
    /(?<![\w/.-])((?:~|\/)[\w./@-]+\.\w+):(\d+)/g,
  )) {
    if (file === undefined || line === undefined) continue;
    const text = await readText(expandHome(file));
    if (text === undefined || Number(line) > text.split('\n').length)
      missing.push(cite);
  }
  if (missing.length > 0)
    problems.push(
      `These path:line citations do not resolve (no such file or line): ${[...new Set(missing)].slice(0, 10).join(' ')}`,
    );
  return problems;
}

