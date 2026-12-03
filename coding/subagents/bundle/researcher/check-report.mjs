// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  reportProblems
} from "../chunks/chunk-IQZ32DWF.mjs";
import "../chunks/chunk-ARTAVHBN.mjs";
import "../chunks/chunk-KTVEKAIS.mjs";

// src/researcher/check-report.ts
import { readFile } from "node:fs/promises";
var path = process.argv[2];
if (!path) {
  process.stderr.write("usage: check-report.mjs <report.md>\n");
  process.exit(2);
}
var problems = await reportProblems(await readFile(path, "utf8"));
for (const problem of problems) process.stdout.write(`- ${problem}
`);
process.stdout.write(
  `${problems.length === 0 ? "The report passes its checks." : `${problems.length} to fix.`} The hand-back also checks that you ran the memory recall and fetched every URL you cite.
`
);
process.exitCode = problems.length === 0 ? 0 : 1;
