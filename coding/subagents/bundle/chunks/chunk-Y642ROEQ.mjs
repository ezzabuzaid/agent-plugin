// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  HANDBACK_WORDS,
  expandHome,
  readText,
  wordCount
} from "./chunk-K5L426HM.mjs";

// src/reviewer/report.ts
import { isAbsolute, join } from "node:path";
var VERDICT = /^Verdict:\s*(?:correct|incorrect|needs-discussion|PASS|FAIL)\b/m;
var SEVERITIES = /* @__PURE__ */ new Set(["important", "pre_existing", "nit"]);
var VOTES = /* @__PURE__ */ new Set(["CONFIRMED", "PLAUSIBLE"]);
var MAX_FINDINGS = 32;
var QUOTE_REACH = 2;
var cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
function findings(report) {
  const lines = report.split("\n");
  for (const [index, line] of lines.entries()) {
    if (!line.trim().startsWith("|")) continue;
    const header = cells(line).map((cell) => cell.toLowerCase());
    const column = (name) => header.findIndex((cell) => name.test(cell));
    const at = {
      n: column(/^#$/),
      severity: column(/^severity$/),
      vote: column(/^verdict$/),
      cite: column(/^file:line$/),
      summary: column(/^summary$/),
      scenario: column(/^failure[_ ]scenario$/),
      proof: column(/^proof\b/)
    };
    if ([at.severity, at.vote, at.cite, at.scenario, at.proof].includes(-1))
      continue;
    const rows = [];
    for (const row of lines.slice(index + 2)) {
      if (!row.trim().startsWith("|")) break;
      const values = cells(row);
      const value = (i) => i === -1 ? "" : values[i] ?? "";
      rows.push({
        n: value(at.n) || String(rows.length + 1),
        severity: value(at.severity).replaceAll("`", ""),
        vote: value(at.vote).replaceAll("`", ""),
        cite: value(at.cite).replaceAll("`", ""),
        summary: value(at.summary),
        scenario: value(at.scenario),
        proof: value(at.proof)
      });
    }
    return rows;
  }
  return void 0;
}
async function reviewProblems(report) {
  const problems = [];
  if (!VERDICT.test(report))
    problems.push(
      "The report has no `Verdict:` line (correct, incorrect or needs-discussion for a change; PASS or FAIL for a claim)."
    );
  const repoPath = report.match(/^Repo:\s*(\S+)\s*$/m)?.[1];
  const repo = repoPath === void 0 ? void 0 : expandHome(repoPath);
  if (repo === void 0 || !isAbsolute(repo))
    problems.push(
      "The report has no `Repo:` line with the absolute path of the checkout its findings cite."
    );
  const rows = findings(report);
  if (rows === void 0) {
    problems.push(
      "The report has no findings table with the columns severity, verdict, file:line, failure_scenario and proof (an empty table is fine)."
    );
    return problems;
  }
  if (rows.length > MAX_FINDINGS)
    problems.push(
      `The report has ${rows.length} findings; keep the ${MAX_FINDINGS} that matter most.`
    );
  const unresolved = [];
  for (const row of rows) {
    if (!SEVERITIES.has(row.severity))
      problems.push(
        `Finding #${row.n}: severity must be important, pre_existing or nit; found: ${row.severity || "nothing"}.`
      );
    if (!VOTES.has(row.vote))
      problems.push(
        `Finding #${row.n}: verdict must be CONFIRMED or PLAUSIBLE; found: ${row.vote || "nothing"}. Drop a REFUTED one to the Refuted line.`
      );
    if (!row.scenario)
      problems.push(
        `Finding #${row.n} has no failure scenario: name the input or sequence that triggers it.`
      );
    if (row.vote === "PLAUSIBLE" && !row.proof)
      problems.push(
        `Finding #${row.n} is PLAUSIBLE but says nothing that would confirm it.`
      );
    const [, file, line] = row.cite.match(/^(.+):(\d+)$/) ?? [];
    if (repo === void 0 || file === void 0 || line === void 0) {
      unresolved.push(row.cite || `#${row.n}`);
      continue;
    }
    const lines = (await readText(join(repo, file)))?.split("\n");
    const at = Number(line);
    if (lines === void 0 || at < 1 || at > lines.length) {
      unresolved.push(row.cite);
      continue;
    }
    if (row.vote !== "CONFIRMED") continue;
    const quote = row.proof.match(/`([^`]+)`/)?.[1]?.trim();
    const near = lines.slice(at - 1, at + QUOTE_REACH);
    if (!quote || !near.some((text) => text.includes(quote)))
      problems.push(
        `Finding #${row.n} is CONFIRMED but quotes no line found at ${row.cite}: put the line in backticks in the proof cell.`
      );
  }
  if (unresolved.length > 0)
    problems.push(
      `These file:line citations do not resolve at the Repo: ${[...new Set(unresolved)].slice(0, 10).join(" ")}`
    );
  return problems;
}
var verdictLine = (report) => {
  const line = report.match(/^Verdict:.*$/m)?.[0];
  if (line === void 0)
    throw new Error("A hand-back needs a report that passes its checks.");
  return line;
};
var cut = (line, words) => {
  const parts = line.split(/\s+/).filter(Boolean);
  return parts.length <= words ? line : `${parts.slice(0, words).join(" ")} \u2026`;
};
function reviewHandback(report, path) {
  const verdict = cut(verdictLine(report), 40);
  const rows = findings(report) ?? [];
  const count = (pick, value) => rows.filter((row) => pick(row) === value).length;
  const counts = `Counts: ${rows.length} findings (${count((row) => row.severity, "important")} important, ${count((row) => row.severity, "pre_existing")} pre_existing, ${count((row) => row.severity, "nit")} nit; ${count((row) => row.vote, "CONFIRMED")} CONFIRMED, ${count((row) => row.vote, "PLAUSIBLE")} PLAUSIBLE).`;
  const where = `Report: ${path}`;
  const important = rows.filter((row) => row.severity === "important").map((row) => cut(`- #${row.n} ${row.cite}: ${row.summary}`, 30));
  const heading = "Important findings:";
  const more = (n) => `+${n} more important finding${n === 1 ? "" : "s"} in the report.`;
  let budget = HANDBACK_WORDS - wordCount([verdict, counts, where, heading].join(" ")) - wordCount(more(important.length));
  const shown = [];
  for (const line of important) {
    if (wordCount(line) > budget) break;
    shown.push(line);
    budget -= wordCount(line);
  }
  const hidden = important.length - shown.length;
  return [
    verdict,
    ...important.length > 0 ? [heading, ...shown] : [],
    ...hidden > 0 ? [more(hidden)] : [],
    counts,
    where
  ].join("\n");
}

export {
  reviewProblems,
  reviewHandback
};
