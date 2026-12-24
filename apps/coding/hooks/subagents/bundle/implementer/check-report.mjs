// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  implementerHandback,
  implementerProblems
} from "../chunks/chunk-EIZYTEXW.mjs";
import "../chunks/chunk-MZOW7UA7.mjs";
import "../chunks/chunk-TLF5LZ7F.mjs";
import "../chunks/chunk-KTVEKAIS.mjs";

// src/implementer/check-report.ts
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
var {
  positionals: [path]
} = parseArgs({ allowPositionals: true });
if (path === void 0 || path === "") {
  process.stderr.write("usage: check-report.mjs <report.md>\n");
  process.exit(2);
}
var report = await readFile(path, "utf8");
var problems = await implementerProblems(report);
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
${implementerHandback(report, resolve(path))}
---
`
  );
process.exitCode = problems.length === 0 ? 0 : 1;
