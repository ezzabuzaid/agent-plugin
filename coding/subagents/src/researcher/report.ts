// coding:researcher's report checks: they read only the report file, so the
// hand-back hook (checks.ts) and the agent's own check-report.ts both run them.
// No package import, so check-report.mjs bundles small.
import { expandHome, readText } from '../files.ts';
import { HANDBACK_WORDS, wordCount } from '../handback.ts';

const PROOF_LEVELS = new Set(['probed', 'read', 'unproven']);
const ABSENCE =
  /\b(?:does not exist|doesn't exist|do not exist|not supported|is ignored|are ignored|no (?:published |existing |maintained )?(?:package|library|tool|project)s? (?:that|which|keeps?|reads?|does))\b/i;

// The Finding and Proof cells of each row of the report's first table that has
// a Proof column; the proof is lower case, without backticks.
function findingRows(
  report: string,
): { finding: string; proof: string }[] | undefined {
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
  const rows: { finding: string; proof: string }[] = [];
  for (const line of lines.slice(header + 2)) {
    if (!line.trim().startsWith('|')) break;
    const values = cells(line);
    rows.push({
      finding: values[0] ?? '',
      proof: (values[column] ?? '').replaceAll('`', '').toLowerCase(),
    });
  }
  return rows;
}

/** What the report itself lacks, from the report file alone. */
export async function reportProblems(report: string): Promise<string[]> {
  const problems: string[] = [];
  if (!/^Verdict:/m.test(report))
    problems.push('The report has no `Verdict:` line.');
  const proofs = findingRows(report)?.map((row) => row.proof);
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

// The report's Verdict line. Only a report that passes its checks gets a
// hand-back, and those checks require the line, so its absence is a caller bug.
const verdictLine = (report: string) => {
  const line = report.match(/^Verdict:.*$/m)?.[0];
  if (line === undefined)
    throw new Error('A hand-back needs a report that passes its checks.');
  return line;
};

// A line cut to `words` words, ended with `ending` when cut.
const cut = (line: string, words: number, ending = '…') => {
  const parts = line.split(/\s+/).filter(Boolean);
  return parts.length <= words
    ? line
    : `${parts.slice(0, words).join(' ')} ${ending}`;
};

// The bullets of a `## <title>` section.
const bullets = (report: string, title: RegExp) => {
  const lines = report.split('\n');
  const start = lines.findIndex((line) => title.test(line));
  if (start === -1) return [];
  const found: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('## ')) break;
    if (line.startsWith('- ')) found.push(line.slice(2).trim());
  }
  return found;
};

/**
 * The hand-back for a report that passes its checks: its Verdict line, each
 * unproven finding and each gap candidate that fit in HANDBACK_WORDS, the
 * findings counted by proof level, and the report's path. The agent hands it
 * back as it is, so it never overruns the hook's limit.
 */
export function researchHandback(report: string, path: string): string {
  const rows = findingRows(report) ?? [];
  const count = (level: string) =>
    rows.filter((row) => row.proof === level).length;
  const counts = `Findings: ${rows.length} (${count('probed')} probed, ${count('read')} read, ${count('unproven')} unproven).`;
  const where = `Report: ${path}`;
  const verdict = cut(
    verdictLine(report),
    100,
    '… (the rest is in the report)',
  );
  const lists = [
    {
      heading: 'Unproven:',
      lines: rows
        .filter((row) => row.proof === 'unproven')
        .map((row) => cut(`- ${row.finding}`, 30)),
    },
    {
      heading: 'Gaps in Ezz’s packages:',
      lines: bullets(report, /^## Gaps in Ezz's packages/).map((gap) =>
        cut(`- ${gap}`, 30),
      ),
    },
  ].filter((list) => list.lines.length > 0);
  const more = (n: number) => `+${n} more in the report.`;
  let budget =
    HANDBACK_WORDS -
    wordCount([verdict, counts, where].join(' ')) -
    lists.reduce(
      (total, list) =>
        total + wordCount(list.heading) + wordCount(more(list.lines.length)),
      0,
    );
  const body = lists.flatMap((list) => {
    const shown: string[] = [];
    for (const line of list.lines) {
      if (wordCount(line) > budget) break;
      shown.push(line);
      budget -= wordCount(line);
    }
    const hidden = list.lines.length - shown.length;
    return [list.heading, ...shown, ...(hidden > 0 ? [more(hidden)] : [])];
  });
  return [verdict, ...body, counts, where].join('\n');
}
