// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// src/files.ts
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
var codeOf = (error) => Error.isError(error) && "code" in error ? error.code : void 0;
var expandHome = (path) => path.startsWith("~/") ? `${homedir()}${path.slice(1)}` : path;
async function readText(path) {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    const code = codeOf(error);
    if (code === "ENOENT" || code === "EISDIR" || code === "ENOTDIR")
      return void 0;
    throw error;
  }
}

// src/researcher/report.ts
var PROOF_LEVELS = /* @__PURE__ */ new Set(["probed", "read", "unproven"]);
var ABSENCE = /\b(?:does not exist|doesn't exist|do not exist|not supported|is ignored|are ignored|no (?:published |existing |maintained )?(?:package|library|tool|project)s? (?:that|which|keeps?|reads?|does))\b/i;
function proofCells(report) {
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
    rows.push((cells(line)[column] ?? "").replaceAll("`", "").toLowerCase());
  }
  return rows;
}
async function reportProblems(report) {
  const problems = [];
  if (!/^Verdict:/m.test(report))
    problems.push("The report has no `Verdict:` line.");
  const proofs = proofCells(report);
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

export {
  codeOf,
  expandHome,
  readText,
  reportProblems
};
