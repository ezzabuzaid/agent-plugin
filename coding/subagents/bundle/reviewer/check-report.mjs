// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  reviewHandback,
  reviewProblems
} from "../chunks/chunk-Y642ROEQ.mjs";
import "../chunks/chunk-K5L426HM.mjs";
import "../chunks/chunk-KTVEKAIS.mjs";

// src/reviewer/check-report.ts
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
var path = process.argv[2];
if (!path) {
  process.stderr.write("usage: check-report.mjs <report.md>\n");
  process.exit(2);
}
var report = await readFile(path, "utf8");
var problems = await reviewProblems(report);
for (const problem of problems) process.stdout.write(`- ${problem}
`);
process.stdout.write(
  `${problems.length === 0 ? "The report passes its checks." : `${problems.length} to fix.`} The hand-back also checks its length (at most 300 words) and that it names this report.
`
);
if (problems.length === 0)
  process.stdout.write(
    `Hand back the text between the lines as it is:
---
${reviewHandback(report, resolve(path))}
---
`
  );
process.exitCode = problems.length === 0 ? 0 : 1;
