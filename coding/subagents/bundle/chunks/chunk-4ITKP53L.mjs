// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  HANDBACK_WORDS,
  expandHome,
  readText,
  wordCount
} from "./chunk-K5L426HM.mjs";

// src/researcher/report.ts
var PROOF_LEVELS = /* @__PURE__ */ new Set(["probed", "read", "unproven"]);
var ABSENCE = /\b(?:does not exist|doesn't exist|do not exist|not supported|is ignored|are ignored|no (?:published |existing |maintained )?(?:package|library|tool|project)s? (?:that|which|keeps?|reads?|does))\b/i;
function findingRows(report) {
  const lines = report.split("\n");
  const header = lines.findIndex(
    (line) => line.trim().startsWith("|") && /\|\s*Proof\s*\|/i.test(line)
  );
  if (header === -1) return void 0;
  const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
  const column = cells(lines[header] ?? "").findIndex(
    (cell) => /^proof$/i.test(cell)
  );
  const rows = [];
  for (const line of lines.slice(header + 2)) {
    if (!line.trim().startsWith("|")) break;
    const values = cells(line);
    rows.push({
      finding: values[0] ?? "",
      proof: (values[column] ?? "").replaceAll("`", "").toLowerCase()
    });
  }
  return rows;
}
async function reportProblems(report) {
  const problems = [];
  if (!/^Verdict:/m.test(report))
    problems.push("The report has no `Verdict:` line.");
  const proofs = findingRows(report)?.map((row) => row.proof);
  if (proofs === void 0)
    problems.push("The report has no Findings table with a Proof column.");
  else {
    const bad = proofs.filter((cell) => !PROOF_LEVELS.has(cell));
    if (bad.length > 0)
      problems.push(
        `Proof cells must be probed, read or unproven; found: ${[...new Set(bad)].join(", ")}.`
      );
  }
  if (!/^## Searched\b/m.test(report))
    problems.push("The report has no `## Searched` section.");
  if (ABSENCE.test(report) && !/searched and absent/i.test(report))
    problems.push(
      'The report claims something is absent but has no "Searched and absent" line saying where and how you searched.'
    );
  const missing = [];
  for (const [cite, file, line] of report.matchAll(
    /(?<![\w/.-])((?:~|\/)[\w./@-]+\.\w+):(\d+)/g
  )) {
    if (file === void 0 || line === void 0) continue;
    const text = await readText(expandHome(file));
    if (text === void 0 || Number(line) > text.split("\n").length)
      missing.push(cite);
  }
  if (missing.length > 0)
    problems.push(
      `These path:line citations do not resolve (no such file or line): ${[...new Set(missing)].slice(0, 10).join(" ")}`
    );
  return problems;
}
var verdictLine = (report) => {
  const line = report.match(/^Verdict:.*$/m)?.[0];
  if (line === void 0)
    throw new Error("A hand-back needs a report that passes its checks.");
  return line;
};
var cut = (line, words, ending = "\u2026") => {
  const parts = line.split(/\s+/).filter(Boolean);
  return parts.length <= words ? line : `${parts.slice(0, words).join(" ")} ${ending}`;
};
var bullets = (report, title) => {
  const lines = report.split("\n");
  const start = lines.findIndex((line) => title.test(line));
  if (start === -1) return [];
  const found = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith("## ")) break;
    if (line.startsWith("- ")) found.push(line.slice(2).trim());
  }
  return found;
};
function researchHandback(report, path) {
  const rows = findingRows(report) ?? [];
  const count = (level) => rows.filter((row) => row.proof === level).length;
  const counts = `Findings: ${rows.length} (${count("probed")} probed, ${count("read")} read, ${count("unproven")} unproven).`;
  const where = `Report: ${path}`;
  const verdict = cut(
    verdictLine(report),
    100,
    "\u2026 (the rest is in the report)"
  );
  const lists = [
    {
      heading: "Unproven:",
      lines: rows.filter((row) => row.proof === "unproven").map((row) => cut(`- ${row.finding}`, 30))
    },
    {
      heading: "Gaps in Ezz\u2019s packages:",
      lines: bullets(report, /^## Gaps in Ezz's packages/).map(
        (gap) => cut(`- ${gap}`, 30)
      )
    }
  ].filter((list) => list.lines.length > 0);
  const more = (n) => `+${n} more in the report.`;
  let budget = HANDBACK_WORDS - wordCount([verdict, counts, where].join(" ")) - lists.reduce(
    (total, list) => total + wordCount(list.heading) + wordCount(more(list.lines.length)),
    0
  );
  const body = lists.flatMap((list) => {
    const shown = [];
    for (const line of list.lines) {
      if (wordCount(line) > budget) break;
      shown.push(line);
      budget -= wordCount(line);
    }
    const hidden = list.lines.length - shown.length;
    return [list.heading, ...shown, ...hidden > 0 ? [more(hidden)] : []];
  });
  return [verdict, ...body, counts, where].join("\n");
}

export {
  reportProblems,
  researchHandback
};
