// coding:reviewer's report checks (study research/reviewer-agent-contract.md,
// approved 2026-12-04): they read only the report file and the checkout its
// findings cite, so the hand-back hook and the agent's own check-report.ts both
// run them. No package import, so check-report.mjs bundles small.
import { isAbsolute, join } from 'node:path';

import { expandHome, readText } from '../files.ts';
import { HANDBACK_WORDS, wordCount } from '../handback.ts';

const VERDICT =
  /^Verdict:\s*(?:correct|incorrect|needs-discussion|PASS|FAIL)\b/m;
const SEVERITIES = new Set(['important', 'pre_existing', 'nit']);
const VOTES = new Set(['CONFIRMED', 'PLAUSIBLE']);
const MAX_FINDINGS = 32;
// A CONFIRMED finding's quote may sit on its line or the two after it.
const QUOTE_REACH = 2;

type Finding = {
  n: string;
  severity: string;
  vote: string;
  cite: string;
  summary: string;
  scenario: string;
  proof: string;
};

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());

// The rows of the findings table: the first table whose header names the
// severity, verdict, file:line, failure_scenario and proof columns.
function findings(report: string): Finding[] | undefined {
  const lines = report.split('\n');
  for (const [index, line] of lines.entries()) {
    if (!line.trim().startsWith('|')) continue;
    const header = cells(line).map((cell) => cell.toLowerCase());
    const column = (name: RegExp) =>
      header.findIndex((cell) => name.test(cell));
    const at = {
      n: column(/^#$/),
      severity: column(/^severity$/),
      vote: column(/^verdict$/),
      cite: column(/^file:line$/),
      summary: column(/^summary$/),
      scenario: column(/^failure[_ ]scenario$/),
      proof: column(/^proof\b/),
    };
    if ([at.severity, at.vote, at.cite, at.scenario, at.proof].includes(-1))
      continue;
    const rows: Finding[] = [];
    for (const row of lines.slice(index + 2)) {
      if (!row.trim().startsWith('|')) break;
      const values = cells(row);
      const value = (i: number) => (i === -1 ? '' : (values[i] ?? ''));
      rows.push({
        n: value(at.n) || String(rows.length + 1),
        severity: value(at.severity).replaceAll('`', ''),
        vote: value(at.vote).replaceAll('`', ''),
        cite: value(at.cite).replaceAll('`', ''),
        summary: value(at.summary),
        scenario: value(at.scenario),
        proof: value(at.proof),
      });
    }
    return rows;
  }
  return undefined;
}

/** What the review report lacks, from the report and the checkout it cites. */
export async function reviewProblems(report: string): Promise<string[]> {
  const problems: string[] = [];
  if (!VERDICT.test(report))
    problems.push(
      'The report has no `Verdict:` line (correct, incorrect or needs-discussion for a change; PASS or FAIL for a claim).',
    );
  const repoPath = report.match(/^Repo:\s*(\S+)\s*$/m)?.[1];
  const repo = repoPath === undefined ? undefined : expandHome(repoPath);
  if (repo === undefined || !isAbsolute(repo))
    problems.push(
      'The report has no `Repo:` line with the absolute path of the checkout its findings cite.',
    );
  const rows = findings(report);
  if (rows === undefined) {
    problems.push(
      'The report has no findings table with the columns severity, verdict, file:line, failure_scenario and proof (an empty table is fine).',
    );
    return problems;
  }
  if (rows.length > MAX_FINDINGS)
    problems.push(
      `The report has ${rows.length} findings; keep the ${MAX_FINDINGS} that matter most.`,
    );
  const unresolved: string[] = [];
  for (const row of rows) {
    if (!SEVERITIES.has(row.severity))
      problems.push(
        `Finding #${row.n}: severity must be important, pre_existing or nit; found: ${row.severity || 'nothing'}.`,
      );
    if (!VOTES.has(row.vote))
      problems.push(
        `Finding #${row.n}: verdict must be CONFIRMED or PLAUSIBLE; found: ${row.vote || 'nothing'}. Drop a REFUTED one to the Refuted line.`,
      );
    if (!row.scenario)
      problems.push(
        `Finding #${row.n} has no failure scenario: name the input or sequence that triggers it.`,
      );
    if (row.vote === 'PLAUSIBLE' && !row.proof)
      problems.push(
        `Finding #${row.n} is PLAUSIBLE but says nothing that would confirm it.`,
      );
    const [, file, line] = row.cite.match(/^(.+):(\d+)$/) ?? [];
    if (repo === undefined || file === undefined || line === undefined) {
      unresolved.push(row.cite || `#${row.n}`);
      continue;
    }
    const lines = (await readText(join(repo, file)))?.split('\n');
    const at = Number(line);
    if (lines === undefined || at < 1 || at > lines.length) {
      unresolved.push(row.cite);
      continue;
    }
    if (row.vote !== 'CONFIRMED') continue;
    const quote = row.proof.match(/`([^`]+)`/)?.[1]?.trim();
    const near = lines.slice(at - 1, at + QUOTE_REACH);
    if (!quote || !near.some((text) => text.includes(quote)))
      problems.push(
        `Finding #${row.n} is CONFIRMED but quotes no line found at ${row.cite}: put the line in backticks in the proof cell.`,
      );
  }
  if (unresolved.length > 0)
    problems.push(
      `These file:line citations do not resolve at the Repo: ${[...new Set(unresolved)].slice(0, 10).join(' ')}`,
    );
  return problems;
}

// The report's Verdict line. Only a report that passes its checks gets a
// hand-back, and those checks require the line, so its absence is a caller bug.
const verdictLine = (report: string) => {
  const line = report.match(/^Verdict:.*$/m)?.[0];
  if (line === undefined)
    throw new Error('A hand-back needs a report that passes its checks.');
  return line;
};

// A line cut to `words` words, marked when cut.
const cut = (line: string, words: number) => {
  const parts = line.split(/\s+/).filter(Boolean);
  return parts.length <= words ? line : `${parts.slice(0, words).join(' ')} …`;
};

/**
 * The hand-back for a report that passes its checks: its Verdict line, the
 * important findings that fit in HANDBACK_WORDS, the counts and the report's
 * path. The agent hands it back as it is, so it never overruns the hook's limit.
 */
export function reviewHandback(report: string, path: string): string {
  const verdict = cut(verdictLine(report), 40);
  const rows = findings(report) ?? [];
  const count = (pick: (row: Finding) => string, value: string) =>
    rows.filter((row) => pick(row) === value).length;
  const counts = `Counts: ${rows.length} findings (${count((row) => row.severity, 'important')} important, ${count((row) => row.severity, 'pre_existing')} pre_existing, ${count((row) => row.severity, 'nit')} nit; ${count((row) => row.vote, 'CONFIRMED')} CONFIRMED, ${count((row) => row.vote, 'PLAUSIBLE')} PLAUSIBLE).`;
  const where = `Report: ${path}`;
  const important = rows
    .filter((row) => row.severity === 'important')
    .map((row) => cut(`- #${row.n} ${row.cite}: ${row.summary}`, 30));
  const heading = 'Important findings:';
  const more = (n: number) =>
    `+${n} more important finding${n === 1 ? '' : 's'} in the report.`;
  let budget =
    HANDBACK_WORDS -
    wordCount([verdict, counts, where, heading].join(' ')) -
    wordCount(more(important.length));
  const shown: string[] = [];
  for (const line of important) {
    if (wordCount(line) > budget) break;
    shown.push(line);
    budget -= wordCount(line);
  }
  const hidden = important.length - shown.length;
  return [
    verdict,
    ...(important.length > 0 ? [heading, ...shown] : []),
    ...(hidden > 0 ? [more(hidden)] : []),
    counts,
    where,
  ].join('\n');
}
