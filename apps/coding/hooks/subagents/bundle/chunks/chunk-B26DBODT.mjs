// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  changed,
  checkoutRoot,
  implementerProblems,
  reportRepo
} from "./chunk-EIZYTEXW.mjs";
import {
  gitSubcommand,
  programName,
  readableBash,
  simpleCommands
} from "./chunk-NGVR27RG.mjs";
import {
  WRITES,
  claudeCodeRoot,
  committable,
  handbackRules,
  isFolder,
  subagentSteps
} from "./chunk-TYACXVZP.mjs";
import {
  git
} from "./chunk-MZOW7UA7.mjs";
import {
  codeOf,
  expandHome,
  handbackReport
} from "./chunk-TLF5LZ7F.mjs";

// src/implementer/checks.ts
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  matchesGlob,
  resolve,
  sep
} from "node:path";
var AGENT = "coding:implementer";
var GIT_READS = /* @__PURE__ */ new Set([
  "status",
  "diff",
  "log",
  "show",
  "blame",
  "grep",
  "shortlog",
  "describe",
  "rev-parse",
  "rev-list",
  "ls-files",
  "ls-tree",
  "cat-file",
  "show-ref",
  "for-each-ref",
  "merge-base",
  "name-rev",
  "check-ignore",
  "check-attr",
  "count-objects",
  "var",
  "version",
  "help",
  "ls-remote",
  "range-diff",
  "cherry",
  "show-branch",
  "whatchanged",
  "diff-tree",
  "diff-index",
  "diff-files",
  "annotate",
  "verify-commit"
]);
var optionName = (arg) => /^-n\d+$/.test(arg) ? "-n" : arg.split("=")[0] ?? arg;
function listForm(args, reads, listing) {
  const options = args.filter((arg) => arg.startsWith("-")).map(optionName);
  return options.every((option) => reads.includes(option)) && (options.length === args.length || options.some((option) => listing.includes(option)));
}
var FILTERS = [
  "--contains",
  "--no-contains",
  "--merged",
  "--no-merged",
  "--points-at"
];
var SHARED_READS = [
  ...FILTERS,
  "--format",
  "--sort",
  "--column",
  "--no-column",
  "--color",
  "--no-color",
  "-i",
  "--ignore-case",
  "--omit-empty"
];
var BRANCH_LISTING = ["-l", "--list", ...FILTERS];
var BRANCH_READS = [
  ...BRANCH_LISTING,
  ...SHARED_READS,
  "-a",
  "--all",
  "-r",
  "--remotes",
  "-v",
  "-vv",
  "--verbose",
  "--show-current",
  "--abbrev",
  "--no-abbrev"
];
var TAG_LISTING = ["-l", "--list", "-n", ...FILTERS];
var TAG_READS = [...TAG_LISTING, ...SHARED_READS];
var CONFIG_READS = [
  "--get",
  "--get-all",
  "--get-regexp",
  "--get-urlmatch",
  "--get-color",
  "--get-colorbool",
  "--list",
  "-l"
];
var CONFIG_WRITES = [
  "--add",
  "--unset",
  "--unset-all",
  "--replace-all",
  "--rename-section",
  "--remove-section",
  "-e",
  "--edit"
];
var CONFIG_VALUED = /* @__PURE__ */ new Set([
  "-f",
  "--file",
  "--blob",
  "--type",
  "--default"
]);
var firstOperand = (args, valued = /* @__PURE__ */ new Set()) => operands(args, valued)[0];
var READ_FORMS = {
  branch: (args) => listForm(args, BRANCH_READS, BRANCH_LISTING),
  tag: (args) => listForm(args, TAG_READS, TAG_LISTING),
  stash: (args) => args[0] === "list" || args[0] === "show",
  worktree: (args) => args[0] === "list",
  // `git notes` with no subcommand lists; --ref names the notes ref.
  notes: (args) => {
    const sub = firstOperand(args, /* @__PURE__ */ new Set(["--ref"]));
    return sub === void 0 || sub === "list" || sub === "show";
  },
  // `git reflog [show|list] [<ref>]` reads; expire, delete and drop change
  // it, in any place git reads them as the subcommand.
  reflog: (args) => !args.some((arg) => ["expire", "delete", "drop"].includes(arg)),
  remote: (args) => {
    const sub = args.find((arg) => !arg.startsWith("-"));
    return sub === void 0 ? args.every((arg) => arg === "-v" || arg === "--verbose") : sub === "show" || sub === "get-url";
  },
  // A read flag (--show-origin and --show-scope only with one), the
  // `git config get` and `git config list` forms, or the legacy get form
  // `git config <key>`: one operand and no writing option.
  config: (args) => !args.some((arg) => CONFIG_WRITES.includes(optionName(arg))) && (args.some((arg) => CONFIG_READS.includes(optionName(arg))) || args[0] === "get" || args[0] === "list" || operands(args, CONFIG_VALUED).length === 1),
  // A fetch updates remote-tracking refs only, unless a refspec names a local
  // ref to write (`main:main`, `+a:b`) or --refmap maps them.
  fetch: (args) => !args.some(
    (arg) => !arg.startsWith("-") && arg.includes(":") || optionName(arg) === "--refmap"
  ),
  // A plain apply changes only the work tree: the contract's patch route.
  // These options change the index too.
  apply: (args) => !args.some(
    (arg) => ["--index", "--cached", "-3", "--3way", "-N", "--intent-to-add"].includes(
      arg
    )
  )
};
function setsRemote(globals) {
  return globals.some((arg, i) => {
    let value;
    if (arg === "-c" || arg === "--config-env") value = globals[i + 1];
    else if (arg.startsWith("--config-env="))
      value = arg.slice("--config-env=".length);
    else if (arg.startsWith("-c")) value = arg.slice(2);
    return value?.toLowerCase().startsWith("remote.") ?? false;
  });
}
var gitReads = (name, args) => !args.some((arg) => optionName(arg) === "--output") && (GIT_READS.has(name) || (READ_FORMS[name]?.(args) ?? false));
function gitWrite(input) {
  const command = input.tool_input?.command;
  if (input.tool_name !== "Bash" || typeof command !== "string")
    return void 0;
  for (const { words } of simpleCommands(command, input.cwd ?? "/")) {
    const [program = "", ...rest] = words;
    const name = programName(program);
    const verb = name.startsWith("git-") ? name.slice("git-".length) : void 0;
    if (name !== "git" && verb === void 0) continue;
    const sub = verb === void 0 ? gitSubcommand(rest) : { name: verb, args: rest };
    const globals = sub === void 0 ? rest : rest.slice(0, rest.length - sub.args.length);
    if (!setsRemote(globals) && (sub === void 0 || gitReads(sub.name, sub.args)))
      continue;
    return ["git", ...rest].join(" ").slice(0, 80);
  }
  return void 0;
}
function operands(args, valued = /* @__PURE__ */ new Set()) {
  const found = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--") return [...found, ...args.slice(i + 1)];
    if (valued.has(arg)) i++;
    else if (!arg.startsWith("-") || arg === "-") found.push(arg);
  }
  return found;
}
function sedInPlace(args) {
  if (!args.some(
    (arg) => /^-[a-zA-Z]*i/.test(arg) || arg.startsWith("--in-place")
  ))
    return [];
  const scripted = args.some(
    (arg) => arg === "-e" || arg === "-f" || arg.startsWith("--expression") || arg.startsWith("--file")
  );
  const files = operands(
    args.filter((arg, i) => !(arg === "" && args[i - 1] === "-i")),
    /* @__PURE__ */ new Set(["-e", "-f", "-l"])
  );
  return scripted ? files : files.slice(1);
}
var prettierWrites = (args) => args.includes("--write") || args.includes("-w") ? operands(
  args,
  /* @__PURE__ */ new Set([
    "--config",
    "--ignore-path",
    "--plugin",
    "--parser",
    "--log-level",
    "--cache-location",
    "--cache-strategy",
    "--stdin-filepath",
    "--config-precedence"
  ])
) : [];
async function copied(args, cwd) {
  const words = operands(
    args,
    /* @__PURE__ */ new Set(["-t", "--target-directory", "-S", "--suffix"])
  );
  const flag = args.findIndex(
    (arg) => arg === "-t" || arg === "--target-directory"
  );
  const attached = args.find((arg) => arg.startsWith("--target-directory="))?.slice("--target-directory=".length);
  const folder = flag === -1 ? attached : args[flag + 1];
  const sources = folder === void 0 ? words.slice(0, -1) : words;
  const destination = folder ?? words.at(-1);
  if (destination === void 0) return { written: [], sources };
  const into = folder !== void 0 || destination.endsWith("/") || await isFolder(resolve(cwd, expandHome(destination)));
  const written = into ? sources.map((source) => join(destination, basename(source))) : [destination];
  return { written, sources };
}
var ESLINT_VALUED = /* @__PURE__ */ new Set([
  "-c",
  "--config",
  "--ext",
  "--ignore-path",
  "--ignore-pattern",
  "--rulesdir",
  "--parser",
  "--parser-options",
  "--plugin",
  "--rule",
  "--env",
  "--global",
  "-f",
  "--format",
  "-o",
  "--output-file",
  "--resolve-plugins-relative-to",
  "--max-warnings",
  "--cache-location",
  "--cache-strategy",
  "--fix-type",
  "--stdin-filename"
]);
function eslintWrites(args) {
  if (!args.includes("--fix")) return [];
  const paths = operands(args, ESLINT_VALUED);
  return paths.length === 0 ? ["."] : paths;
}
function nxFormatWrites(args) {
  const [target = "", ...rest] = args;
  if (target !== "format" && target !== "format:write") return [];
  const files = [];
  let whole = false;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] ?? "";
    const [name = arg, value] = arg.split(/=(.*)/s);
    if (name === "--files") {
      const listed = value ?? rest[++i] ?? "";
      files.push(...listed.split(",").filter(Boolean));
    } else if ([
      "--projects",
      "--all",
      "--base",
      "--head",
      "--uncommitted",
      "--untracked"
    ].includes(name))
      whole = true;
  }
  return whole || files.length === 0 ? ["."] : files;
}
var APPLY_VALUED = /* @__PURE__ */ new Set([
  "--exclude",
  "--include",
  "--directory",
  "--whitespace",
  "--build-fake-ancestor"
]);
var APPLY_READS = ["--check", "--stat", "--numstat", "--summary"];
var applyReports = (args) => args.some((arg) => APPLY_READS.includes(arg)) && !args.includes("--apply");
var applyReadsStdin = (args) => {
  const patches = operands(args, APPLY_VALUED);
  return patches.length === 0 || patches.includes("-");
};
function renamedFrom(names) {
  const close = names.lastIndexOf("}");
  const arrow = names.slice(0, Math.max(close, 0)).lastIndexOf(" => ");
  const open = names.slice(0, Math.max(arrow, 0)).lastIndexOf("{");
  if (open === -1) return names.split(" => ")[0] ?? names;
  return `${names.slice(0, open)}${names.slice(open + 1, arrow)}${names.slice(close + 1)}`.replaceAll(
    "//",
    "/"
  );
}
async function patched(globals, args, cwd) {
  if (applyReports(args) || applyReadsStdin(args)) return [];
  let stdout;
  try {
    stdout = await git(
      [
        ...globals,
        "apply",
        "--numstat",
        "-z",
        "--summary",
        ...args.filter((arg) => arg !== "--apply")
      ],
      cwd
    );
  } catch (error) {
    if (typeof codeOf(error) === "number") return [];
    throw error;
  }
  let folder = cwd;
  for (let i = 0; i < globals.length; i++)
    if (globals[i] === "-C") folder = resolve(folder, globals[++i] ?? "");
  const root = await checkoutRoot(folder) ?? folder;
  const pieces = stdout.split("\0");
  const summary = pieces.pop() ?? "";
  const paths = pieces.flatMap(
    (piece) => /^(?:\d+|-)\t(?:\d+|-)\t(.*)$/s.exec(piece)?.[1] ?? []
  );
  for (const line of summary.split("\n")) {
    const rename = /^ (?:rename|copy) (.*) \(\d+%\)$/.exec(line);
    if (rename?.[1] !== void 0) paths.push(renamedFrom(rename[1]));
  }
  return paths.map((path) => resolve(root, path));
}
async function writeTargets(input) {
  const start = input.cwd ?? "/";
  if (WRITES.has(input.tool_name ?? "")) {
    const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
    return typeof target === "string" && target !== "" ? [{ path: resolve(start, expandHome(target)), kind: "write" }] : [];
  }
  const command = input.tool_input?.command;
  if (input.tool_name !== "Bash" || typeof command !== "string") return [];
  const targets = [];
  for (const { words, redirects, cwd } of simpleCommands(command, start)) {
    const add = (kind, paths, from = cwd) => targets.push(
      ...paths.map((path) => ({
        path: resolve(from, expandHome(path)),
        kind
      }))
    );
    const [program = "", ...args] = words;
    const name = programName(program);
    add("write", redirects);
    if (name === "tee") add("write", operands(args));
    if (name === "rm") add("remove", operands(args));
    if (name === "sed") add("write", sedInPlace(args));
    if (name === "prettier") add("write", prettierWrites(args));
    if (name === "eslint") add("write", eslintWrites(args));
    if (name === "nx")
      add("write", nxFormatWrites(args), await checkoutRoot(cwd) ?? cwd);
    if (name === "cp" || name === "mv") {
      const { written, sources } = await copied(args, cwd);
      add("write", written);
      if (name === "mv") add("remove", sources);
    }
    const sub = name === "git" ? gitSubcommand(args) : void 0;
    if (sub?.name === "apply")
      add(
        "patch",
        await patched(
          args.slice(0, args.length - sub.args.length - 1),
          sub.args,
          cwd
        )
      );
  }
  return targets;
}
var inside = (path, folder) => path === folder || path.startsWith(folder.endsWith(sep) ? folder : `${folder}${sep}`);
async function canonical(path) {
  const rest = [];
  let current = path;
  for (; ; ) {
    try {
      return join(await realpath(current), ...rest);
    } catch (error) {
      const code = codeOf(error);
      if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
      if (dirname(current) === current) return path;
      rest.unshift(basename(current));
      current = dirname(current);
    }
  }
}
function fixedPrefix(path) {
  const parts = path.split(sep);
  const glob = parts.findIndex((part) => /[*?[]/.test(part));
  return glob === -1 ? path : parts.slice(0, glob).join(sep) || sep;
}
var targetPath = async ({ path, kind }) => kind === "remove" ? join(await canonical(dirname(path)), basename(path)) : canonical(path);
function claudeOwnIn(path, claude, removes) {
  const [file, folder] = [path.toLowerCase(), claude.toLowerCase()];
  return inside(file, join(folder, "projects")) || dirname(file) === folder && /^settings.*\.json$/.test(basename(file)) || removes && inside(folder, file);
}
async function claudeOwn({ path, kind }) {
  if (kind === "patch") return false;
  const claude = claudeCodeRoot({ ...process.env, HOME: homedir() });
  const removes = kind === "remove";
  const judged = removes ? fixedPrefix(path) : path;
  const real = await targetPath({ path: judged, kind });
  return claudeOwnIn(judged, claude, removes) || claudeOwnIn(real, await canonical(claude), removes);
}
var briefLine = (brief, label) => brief.match(
  new RegExp(
    `^[ \\t]*(?:[-*][ \\t]+)?(?:\\*\\*)?${label}:(?:\\*\\*)?[ \\t]*(.*?)[ \\t\\r]*$`,
    "m"
  )
)?.[1];
var withoutNotes = (value) => value.replace(/\([^)]*\)/g, "");
var pathTokens = (value) => value.matchAll(/`([^`]*)`|[^\s`]+/g).map((match) => (match[1] ?? match[0]).trim()).map((token) => expandHome(token.replace(/(?<=[^.,;:])[.,;:]+$/, ""))).filter(Boolean).toArray();
async function repoFolder(repo) {
  try {
    return await realpath(`${repo}${sep}`);
  } catch (error) {
    const code = codeOf(error);
    if (code === "ENOENT" || code === "ENOTDIR") return void 0;
    throw error;
  }
}
var mainSessionMessages = (steps) => steps.flatMap(
  (step) => step.source === "user" && typeof step.message === "string" ? [step.message] : []
);
function latestLine(messages, label) {
  for (const [index, message] of messages.entries().toArray().toReversed()) {
    const value = briefLine(message, label);
    if (value !== void 0)
      return {
        value,
        source: index === 0 ? "the first brief" : "a later message of the main session"
      };
  }
  return void 0;
}
var EXCLUDING = /* @__PURE__ */ new Set(["outside", "except", "excluding", "not"]);
var isGlob = (entry) => /[*?[{]/.test(entry);
var pathLike = (word) => /[/*?[{~.]/.test(word);
function touchTokens(value) {
  const tokens = [];
  let word = "";
  const endWord = () => {
    if (word !== "") tokens.push(word);
    word = "";
  };
  for (let i = 0; i < value.length; i++) {
    const char = value.charAt(i);
    if (char === "{") {
      const brace = /^\{[^}`]*\}/.exec(value.slice(i))?.[0] ?? char;
      word += brace;
      i += brace.length - 1;
    } else if (/[\s`,;]/.test(char)) {
      endWord();
      if (char === "," || char === ";") tokens.push(char);
      const close = char === "`" ? value.indexOf("`", i + 1) : -1;
      if (close !== -1) {
        tokens.push(value.slice(i, close + 1));
        i = close;
      }
    } else word += char;
  }
  endWord();
  return tokens;
}
function touchEntries(value) {
  const includes = [];
  const excludes = [];
  const unread = [];
  let excluding = false;
  let words = [];
  const end = () => {
    const [first, ...rest] = words;
    if (first !== void 0) {
      const path = pathTokens(first)[0]?.replace(
        /\{[^}]*\}/g,
        (brace) => brace.replace(/,\s+/g, ",")
      );
      if (path !== void 0 && (first.startsWith("`") || pathLike(path) || rest.length === 0))
        (excluding ? excludes : includes).push(path);
      else unread.push({ written: words.join(" "), excludes: excluding });
    }
    words = [];
  };
  const tokens = touchTokens(withoutNotes(value));
  for (const [index, token] of tokens.entries()) {
    const word = token.toLowerCase();
    if (token === ",") end();
    else if (token === ";") {
      end();
      excluding = false;
    } else if (EXCLUDING.has(word)) {
      end();
      excluding = true;
    } else if (word === "but" && EXCLUDING.has(tokens[index + 1]?.toLowerCase() ?? "") || token === "and" && words.length <= 1)
      end();
    else words.push(token);
  }
  end();
  return { includes, excludes, unread };
}
async function placeEntry(root, written) {
  if (!isGlob(written))
    return { written, path: await canonical(resolve(root, written)) };
  const rooted = written.includes("/") ? written : `**/${written}`;
  return { written, path: resolve(root, rooted) };
}
async function scopeOf(steps) {
  const messages = mainSessionMessages(steps);
  const touch = latestLine(messages, "Touch only");
  if (touch === void 0) return { kind: "anywhere" };
  const { value, source } = touch;
  const line = `Touch only: ${value}`;
  if (value === "" || /^[-*]\s/.test(value))
    return { kind: "not-one-line", line, source };
  const { includes, excludes, unread } = touchEntries(value);
  const repoValue = latestLine(messages, "Repo")?.value ?? "";
  const repo = pathTokens(withoutNotes(repoValue)).find(isAbsolute) ?? "";
  if ([...includes, ...excludes].some((entry) => !isAbsolute(entry)) && !isAbsolute(repo))
    return { kind: "no-repo", line, source };
  const root = isAbsolute(repo) ? await repoFolder(repo) : repo;
  if (root === void 0)
    return { kind: "missing-repo", repoLine: `Repo: ${repoValue}` };
  return {
    kind: "listed",
    line,
    source,
    repo: isAbsolute(repo) ? root : void 0,
    includes: await Promise.all(
      includes.map((entry) => placeEntry(root, entry))
    ),
    excludes: await Promise.all(
      excludes.map((entry) => placeEntry(root, entry))
    ),
    unread
  };
}
function refusalOf(scope, tool, path) {
  switch (scope.kind) {
    case "not-one-line":
      return `${AGENT} cannot read the paths of \`${scope.line.trimEnd()}\` (from ${scope.source}): a Touch only line lists its paths on that one line, comma-separated (\`Touch only: a, b, c\`), not as a list below it. Report that in Open; the main session resends the brief.`;
    case "no-repo":
      return `${AGENT} cannot place ${path} against \`${scope.line}\` (from ${scope.source}): its paths are relative and the main session sent no \`Repo:\` line. Report that in Open; the main session resends the brief.`;
    case "missing-repo":
      return `${AGENT} cannot place ${path}: \`${scope.repoLine}\` names no folder. Report that in Open; the main session resends the brief.`;
    case "listed":
      return `${AGENT} writes only the paths in \`${scope.line}\`, from ${scope.source} (refused: ${tool} ${path}). ${readAs(scope)} A change it needs elsewhere goes into Open.`;
  }
}
function readAs({ includes, excludes, unread }) {
  const quoted = (entries) => entries.map(({ written }) => `\`${written}\``).join(", ");
  return [
    `It reads the line as ${includes.length === 0 ? "no path" : quoted(includes)}`,
    excludes.length === 0 ? "" : `, outside ${quoted(excludes)}`,
    unread.length === 0 ? "." : `; it reads no path from ${unread.map(({ written }) => `"${written}"`).join(", ")}.`
  ].join("");
}
function touches(path, entry) {
  if (!isGlob(entry)) return inside(path, entry);
  for (let at = path; ; at = dirname(at)) {
    if (matchesGlob(at, entry)) return true;
    if (dirname(at) === at) return false;
  }
}
function holds(path, entry) {
  if (!isGlob(entry)) return inside(entry, path);
  const globs = entry.split(sep);
  return path.split(sep).every((part, index) => {
    const glob = globs[index];
    return glob !== void 0 && (globs.slice(0, index).includes("**") || matchesGlob(part, glob));
  });
}
function judgePath(scope, path) {
  if (scope.excludes.some(
    (entry) => touches(path, entry.path) || holds(path, entry.path)
  ))
    return "excluded";
  const included = scope.includes.some((entry) => touches(path, entry.path));
  const unread = scope.unread.some(({ excludes }) => excludes === included);
  return unread ? "unchecked" : included ? "inside" : "outside";
}
async function changedOutsideScope(report, steps) {
  const scope = await scopeOf(steps);
  const list = changed(report);
  const repo = reportRepo(report);
  if (scope.kind !== "listed" || list?.kind !== "list" || repo === void 0 || !isAbsolute(repo))
    return [];
  const outside = [];
  const unchecked2 = [];
  for (const { path } of list.items) {
    const verdict = judgePath(
      scope,
      await canonical(resolve(repo, expandHome(path)))
    );
    if (verdict === "excluded" || verdict === "outside") outside.push(path);
    if (verdict === "unchecked") unchecked2.push(path);
  }
  const line = `\`${scope.line}\` (from ${scope.source})`;
  return [
    ...outside.length === 0 ? [] : [
      `These Changed paths are outside ${line}, whatever wrote them (a script, an interpreter or a tool): ${outside.join(" ")}. ${readAs(scope)} Name each in Open with why it changed; the main session keeps or restores it.`
    ],
    ...unchecked2.length === 0 ? [] : [
      `The guard could not check these Changed paths against ${line}: ${unchecked2.join(" ")}. ${readAs(scope)} Say in Open which part of the line allows each.`
    ]
  ];
}
var handback = handbackRules({
  agent: AGENT,
  id: "implementer",
  problems: async (message, steps) => {
    const { problems, report } = await handbackReport(message);
    return report === void 0 ? problems : [
      ...problems,
      ...await implementerProblems(report),
      ...await changedOutsideScope(report, steps)
    ];
  }
});
var unchecked = /* @__PURE__ */ new WeakMap();
var refused = /* @__PURE__ */ new WeakMap();
var refuse = (input, text) => {
  refused.set(input, text);
  return true;
};
var denial = (input) => {
  const text = refused.get(input);
  if (text === void 0)
    throw new Error("deny() runs only for an input its when() refused.");
  return text;
};
function applyFromStdin(words) {
  const [program = "", ...args] = words;
  const sub = programName(program) === "git" ? gitSubcommand(args) : void 0;
  return sub?.name === "apply" && !applyReports(sub.args) && applyReadsStdin(sub.args) ? `${AGENT}'s hooks cannot see the paths of a patch git apply reads from stdin. Save the patch to your scratch folder, then run \`git apply <file>\`.` : void 0;
}
var implementerGuards = [
  readableBash({ agent: AGENT, id: "implementer", unseen: applyFromStdin }),
  {
    // The sourcing's costliest failure: a worker's commit, stash or checkout
    // in a checkout other sessions build from. An allowlist of reads, so an
    // alias or a verb nobody listed is refused too.
    id: "implementer-no-git-writes",
    when: (input) => {
      if (input.agent_type !== AGENT) return false;
      const write = gitWrite(input);
      return write !== void 0 && refuse(
        input,
        [
          `${AGENT} only reads git (refused: ${write}): the main session reviews your change and commits it.`,
          "Allowed: status, diff, log, show, blame, grep, fetch and the other read verbs; branch, tag, stash, worktree, remote, config and notes in their list forms; and a plain `git apply <patch>`.",
          "Restore a file you edited with `git show HEAD:<path> > <path>`; keep work that does not compile yet as a patch: `git diff -- <paths> > <scratch>/wip.patch`."
        ].join("\n")
      );
    },
    deny: denial
  },
  {
    id: "implementer-protected-paths",
    when: async (input) => {
      const { agent_type: agent, tool_name: tool } = input;
      if (agent !== AGENT || tool === void 0) return false;
      for (const target of await writeTargets(input))
        if (await claudeOwn(target))
          return refuse(
            input,
            `${AGENT} never writes Claude Code\u2019s own memories and settings (refused: ${tool} ${target.path}). Name the change in Open; the main session makes it.`
          );
      return false;
    },
    deny: denial
  },
  {
    // Only a file git could commit: the report and probes go to scratch.
    // An unreadable brief or transcript lets the write through, as the shared
    // hand-back rules do: a hook that cannot read its input never traps the agent.
    id: "implementer-touch-only",
    when: async (input) => {
      const { agent_type: agent, tool_name: tool } = input;
      if (agent !== AGENT || tool === void 0) return false;
      const targets = await writeTargets(input);
      if (targets.length === 0) return false;
      const scope = await scopeOf(await subagentSteps(input) ?? []);
      if (scope.kind === "anywhere") return false;
      const checkouts = [
        scope.kind === "listed" ? scope.repo : void 0,
        await checkoutRoot(input.cwd ?? "/")
      ].filter((root) => root !== void 0);
      const letThrough = [];
      for (const target of targets) {
        const path = await targetPath(target);
        const verdict = scope.kind === "listed" ? judgePath(scope, path) : void 0;
        if (verdict === "inside") continue;
        if (!await committable(path) && !checkouts.some((root) => inside(root, path)))
          continue;
        if (verdict === "unchecked") {
          letThrough.push(path);
          continue;
        }
        return refuse(input, refusalOf(scope, tool, path));
      }
      if (scope.kind === "listed" && letThrough.length > 0)
        unchecked.set(input, { scope, tool, paths: letThrough });
      return false;
    },
    deny: denial
  },
  handback.guard
];
var implementerReminders = [
  handback.reminder,
  {
    // A Touch only line in prose: the guard reads no path from some of its
    // words, so it lets a write they may allow through and says so, instead
    // of reading the words as paths and refusing a write the line allows.
    id: "implementer-touch-only-unchecked",
    target: "tool-result",
    events: ["PreToolUse"],
    when: (input) => unchecked.has(input),
    message: (input) => {
      const write = unchecked.get(input);
      if (write === void 0)
        throw new Error("message() runs only for an input its when() matched.");
      const { scope, tool, paths } = write;
      return `${AGENT}'s guard let ${tool} ${paths.join(" ")} through unchecked against \`${scope.line}\` (from ${scope.source}). ${readAs(scope)} If the line allows it, say in Open which part; if not, restore it and name the change in Open.`;
    }
  }
];

export {
  AGENT,
  gitWrite,
  applyReadsStdin,
  implementerGuards,
  implementerReminders
};
