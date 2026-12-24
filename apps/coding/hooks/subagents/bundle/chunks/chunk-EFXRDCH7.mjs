// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  HANDBACK_WORDS,
  codeOf,
  cut,
  expandHome,
  readText,
  wordCount
} from "./chunk-HFXJQWYZ.mjs";

// src/implementer/report.ts
import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { promisify } from "node:util";
var git = promisify(execFile);
var RESULT = /^Result:\s*(?:(?:done|partial)\b|blocked:\s*\S).*$/m;
function changed(report) {
  if (/^Changed:\s*none\s*$/m.test(report)) return { kind: "none" };
  const list = report.match(/^Changed:\s*\n((?:[-*] .*(?:\n|$))+)/m)?.[1];
  if (list === void 0) return void 0;
  return {
    kind: "list",
    items: list.split("\n").filter(Boolean).map((item) => {
      const [path = "", what] = item.slice(2).split(/\s+—\s+/, 2);
      return { path: path.trim().replaceAll("`", ""), what: what?.trim() };
    })
  };
}
function commitStatus(report) {
  const line2 = report.match(/^Commit status:\s*(.*?)\s*$/m)?.[1];
  if (line2 === void 0) return { kind: "malformed" };
  if (/^uncommitted\b/.test(line2)) return { kind: "uncommitted" };
  const patch = line2.match(/^patch:\s*(\S+)$/)?.[1]?.replaceAll("`", "");
  return patch === void 0 ? { kind: "malformed" } : { kind: "patch", path: expandHome(patch) };
}
var cells = (line2) => line2.trim().replace(/^\||(?<!\\)\|$/g, "").split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll("\\|", "|").replaceAll("`", ""));
function gates(report) {
  const lines = report.split("\n");
  for (const [index, line2] of lines.entries()) {
    if (!line2.trim().startsWith("|")) continue;
    const header = cells(line2).map((cell) => cell.toLowerCase());
    const command = header.indexOf("command");
    const exit = header.indexOf("exit");
    if (command === -1 || exit === -1) continue;
    const rows = [];
    for (const row of lines.slice(index + 2)) {
      if (!row.trim().startsWith("|")) break;
      const values = cells(row);
      rows.push({ command: values[command] ?? "", exit: values[exit] ?? "" });
    }
    return rows;
  }
  return void 0;
}
async function checkoutRoot(folder) {
  try {
    const { stdout } = await git("git", [
      "-C",
      folder,
      "rev-parse",
      "--show-toplevel"
    ]);
    return stdout.trim();
  } catch (error) {
    if (codeOf(error) === 128) return void 0;
    throw error;
  }
}
async function statusPaths(root) {
  const { stdout } = await git("git", [
    "-C",
    root,
    "status",
    "--porcelain",
    "-z",
    "--untracked-files=all"
  ]);
  return new Set(
    stdout.split("\0").filter(Boolean).map(
      (entry) => /^[ MADRCU?!]{2} /.test(entry) ? entry.slice(3) : entry
    )
  );
}
function reportRepo(report) {
  const repoPath = report.match(/^Repo:\s*(\S+)\s*$/m)?.[1];
  return repoPath === void 0 ? void 0 : expandHome(repoPath.replaceAll("`", ""));
}
async function implementerProblems(report) {
  const problems = [];
  if (!RESULT.test(report))
    problems.push(
      "The report has no `Result:` line (done, partial, or blocked: <why>)."
    );
  const repo = reportRepo(report);
  let root;
  if (repo === void 0 || !isAbsolute(repo))
    problems.push(
      "The report has no `Repo:` line with the absolute path of the checkout."
    );
  else {
    const top = await checkoutRoot(repo);
    if (top === void 0)
      problems.push(`The Repo ${repo} is not a git checkout.`);
    else if (await realpath(repo) !== top)
      problems.push(
        `The Repo ${repo} is not the checkout root; name ${top} instead.`
      );
    else root = top;
  }
  const status = commitStatus(report);
  if (status.kind === "malformed")
    problems.push(
      "The report has no `Commit status:` line (uncommitted, or patch: <absolute path>)."
    );
  else if (status.kind === "patch") {
    if (!isAbsolute(status.path))
      problems.push(
        `The patch ${status.path} in Commit status is not an absolute path.`
      );
    else if (await readText(status.path) === void 0)
      problems.push(
        `The patch ${status.path} in Commit status does not exist; write it, or say uncommitted.`
      );
  }
  const list = changed(report);
  if (list === void 0)
    problems.push(
      "The report has no `Changed:` list (`- <path> \u2014 <what changed>` per file, or `Changed: none`)."
    );
  else if (list.kind === "list") {
    const absolute = list.items.filter(
      ({ path }) => isAbsolute(expandHome(path))
    );
    if (absolute.length > 0)
      problems.push(
        `Changed paths must be relative to the Repo line: ${absolute.map(({ path }) => path).join(" ")}`
      );
    const unnamed = list.items.filter(({ what }) => !what);
    if (unnamed.length > 0)
      problems.push(
        `These Changed items do not say what changed (\`- <path> \u2014 <what changed>\`): ${unnamed.map(({ path }) => path).join(" ")}`
      );
    if (root !== void 0 && status.kind !== "patch") {
      const shown = await statusPaths(root);
      const missing = list.items.map(({ path }) => path).filter((path) => !isAbsolute(path) && !shown.has(path));
      if (missing.length > 0)
        problems.push(
          `git status shows no change to these Changed paths; list only files you edited: ${missing.slice(0, 10).join(" ")}`
        );
    }
  }
  const rows = gates(report);
  if (rows === void 0)
    problems.push(
      "The report has no `Gates` table with a command and an exit column."
    );
  else if (rows.length === 0 && /^Result:\s*done\b/m.test(report))
    problems.push(
      "The Gates table has no rows: a done result names the gates it ran."
    );
  else
    for (const [index, row] of rows.entries()) {
      if (!row.command)
        problems.push(`Gate row ${index + 1} names no command.`);
      if (!/^\d+$/.test(row.exit))
        problems.push(
          `Gate row ${index + 1}: exit must be a number; found: ${row.exit || "nothing"}.`
        );
    }
  if (!/^Open:\s*\S/m.test(report))
    problems.push(
      "The report has no `Open:` line (what is left, problems seen elsewhere, tests that look wrong, what slowed you down, or none)."
    );
  return problems;
}
var line = (report, label) => {
  const found = report.match(new RegExp(`^${label}:.*$`, "m"))?.[0];
  if (found === void 0)
    throw new Error("A hand-back needs a report that passes its checks.");
  return found.trim();
};
function fit(lines, budget) {
  const shown = [];
  for (const text of lines) {
    if (wordCount(text) > budget) break;
    shown.push(text);
    budget -= wordCount(text);
  }
  return [shown, lines.length - shown.length];
}
function implementerHandback(report, path) {
  const result = cut(line(report, "Result"), 40);
  const commit = cut(line(report, "Commit status"), 20);
  const open = cut(line(report, "Open"), 40);
  const where = `Report: ${path}`;
  const rows = gates(report) ?? [];
  const failing = rows.filter((row) => row.exit !== "0").map((row) => cut(`- ${row.command}: exit ${row.exit}`, 20));
  const gatesLine = failing.length === 0 ? `Gates: ${rows.length} run, all exit 0.` : `Gates: ${rows.length} run, ${failing.length} non-zero:`;
  const list = changed(report);
  const paths = list?.kind === "list" ? list.items.map((item) => cut(`- ${item.path}`, 10)) : [];
  const changedLine = list?.kind === "list" ? `Changed (${paths.length}):` : "Changed: none";
  const more = (n) => `+${n} more in the report.`;
  let budget = HANDBACK_WORDS - wordCount([result, changedLine, gatesLine, commit, open, where].join(" ")) - 2 * wordCount(more(paths.length + failing.length));
  const [gatesShown, gatesHidden] = fit(failing, budget);
  budget -= wordCount(gatesShown.join(" "));
  const [pathsShown, pathsHidden] = fit(paths, budget);
  return [
    result,
    changedLine,
    ...pathsShown,
    ...pathsHidden > 0 ? [more(pathsHidden)] : [],
    gatesLine,
    ...gatesShown,
    ...gatesHidden > 0 ? [more(gatesHidden)] : [],
    commit,
    open,
    where
  ].join("\n");
}

export {
  changed,
  checkoutRoot,
  reportRepo,
  implementerProblems,
  implementerHandback
};
