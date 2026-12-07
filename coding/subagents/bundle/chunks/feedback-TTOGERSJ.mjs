// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  AGENT
} from "./chunk-3AZKL2WK.mjs";
import "./chunk-WBBPD3PX.mjs";
import "./chunk-57VZSD4G.mjs";
import {
  subagentSteps,
  toolArguments
} from "./chunk-ZNH6NXRJ.mjs";
import "./chunk-UXUP327H.mjs";
import "./chunk-HFXJQWYZ.mjs";
import "./chunk-KTVEKAIS.mjs";

// src/implementer/feedback.ts
import { spawn } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";

// node_modules/strip-json-comments/index.js
var singleComment = /* @__PURE__ */ Symbol("singleComment");
var multiComment = /* @__PURE__ */ Symbol("multiComment");
var stripWithoutWhitespace = () => "";
var stripWithWhitespace = (string, start, end) => string.slice(start, end).replaceAll(/[^\t\n\r ]/g, " ");
var isEscaped = (jsonString, quotePosition) => {
  let index = quotePosition - 1;
  let backslashCount = 0;
  while (jsonString[index] === "\\") {
    index -= 1;
    backslashCount += 1;
  }
  return Boolean(backslashCount % 2);
};
function stripJsonComments(jsonString, { whitespace = true, trailingCommas = false } = {}) {
  if (typeof jsonString !== "string") {
    throw new TypeError(`Expected argument \`jsonString\` to be a \`string\`, got \`${typeof jsonString}\``);
  }
  const strip = whitespace ? stripWithWhitespace : stripWithoutWhitespace;
  let isInsideString = false;
  let isInsideComment = false;
  let offset = 0;
  let buffer = "";
  let result = "";
  let commaIndex = -1;
  for (let index = 0; index < jsonString.length; index++) {
    const currentCharacter = jsonString[index];
    const nextCharacter = jsonString[index + 1];
    if (!isInsideComment && currentCharacter === '"') {
      const escaped = isEscaped(jsonString, index);
      if (!escaped) {
        isInsideString = !isInsideString;
      }
    }
    if (isInsideString) {
      continue;
    }
    if (!isInsideComment && currentCharacter === "/" && (nextCharacter === "/" || nextCharacter === "*")) {
      buffer += jsonString.slice(offset, index);
      offset = index;
      isInsideComment = nextCharacter === "/" ? singleComment : multiComment;
      index++;
    } else if (isInsideComment === singleComment && (currentCharacter === "\n" || currentCharacter === "\r")) {
      isInsideComment = false;
      buffer += strip(jsonString, offset, index);
      offset = index;
    } else if (isInsideComment === multiComment && currentCharacter === "*" && nextCharacter === "/") {
      index++;
      isInsideComment = false;
      buffer += strip(jsonString, offset, index + 1);
      offset = index + 1;
    } else if (trailingCommas && !isInsideComment) {
      if (commaIndex !== -1) {
        if (currentCharacter === "}" || currentCharacter === "]") {
          buffer += jsonString.slice(offset, index);
          result += strip(buffer, 0, 1) + buffer.slice(1);
          buffer = "";
          offset = index;
          commaIndex = -1;
        } else if (currentCharacter !== " " && currentCharacter !== "	" && currentCharacter !== "\r" && currentCharacter !== "\n") {
          buffer += jsonString.slice(offset, index);
          offset = index;
          commaIndex = -1;
        }
      } else if (currentCharacter === ",") {
        result += buffer + jsonString.slice(offset, index);
        buffer = "";
        offset = index;
        commaIndex = index;
      }
    }
  }
  const remaining = isInsideComment === singleComment ? strip(jsonString, offset) : jsonString.slice(offset);
  return result + buffer + remaining;
}

// src/implementer/feedback.ts
var BOUND_SECONDS = 20;
var SHOWN_LINES = 30;
var TYPESCRIPT_FILE = /\.(?:ts|tsx|mts|cts)$/;
var NX_FILES = /* @__PURE__ */ new Set(["package.json", "project.json"]);
var SHOWN_OTHER_FILES = 5;
var DIAGNOSTIC = /^(.+?)\((\d+),(\d+)\): error TS\d+: /;
function run(command, args, cwd) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, {
      cwd,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
    let output = "";
    let timedOut = false;
    child.stdout.setEncoding("utf8").on("data", (chunk) => output += chunk);
    child.stderr.setEncoding("utf8").on("data", (chunk) => output += chunk);
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch (error) {
        if (errnoCode(error) !== "ESRCH") throw error;
      }
    }, BOUND_SECONDS * 1e3);
    child.once("error", (error) => {
      clearTimeout(timer);
      fail(error);
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      done({ code, output, timedOut });
    });
  });
}
var errnoCode = (error) => typeof error === "object" && error !== null && "code" in error ? error.code : void 0;
async function exists(path) {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (errnoCode(error) === "ENOENT" || errnoCode(error) === "ENOTDIR")
      return false;
    throw error;
  }
}
async function nearest(from, root, name) {
  for (let dir = from; ; dir = dirname(dir)) {
    if (await exists(join(dir, name))) return join(dir, name);
    if (dir === root || dirname(dir) === dir) return void 0;
  }
}
async function checkoutOf(file) {
  const outcome = await run(
    "git",
    ["rev-parse", "--show-toplevel"],
    dirname(file)
  );
  return outcome.code === 0 ? resolve(outcome.output.trim()) : void 0;
}
async function readJson(path) {
  try {
    return JSON.parse(
      stripJsonComments(await readFile(path, "utf8"), { trailingCommas: true })
    );
  } catch (error) {
    if (errnoCode(error) === "ENOENT" || error instanceof SyntaxError)
      return {};
    throw error;
  }
}
async function programs(tsconfig) {
  const pkg = dirname(tsconfig);
  const config = await readJson(tsconfig);
  const empty = (value) => value === void 0 || Array.isArray(value) && value.length === 0;
  const solution = Array.isArray(config["files"]) && config["files"].length === 0 && empty(config["include"]);
  const references = config["references"];
  if (!solution || !Array.isArray(references)) return [tsconfig];
  const paths = references.map(
    (reference) => typeof reference?.path === "string" ? resolve(pkg, reference.path) : ""
  ).map(
    (path) => path.endsWith(".json") ? path : join(path, "tsconfig.json")
  ).filter((path) => path.startsWith(pkg + sep));
  const found2 = await Promise.all(paths.map(exists));
  return paths.filter((_, index) => found2[index]);
}
async function compilerOf(project, root) {
  let name = "tsc";
  for (let dir = project; ; dir = dirname(dir)) {
    const pkg = await readJson(join(dir, "package.json"));
    const declared = [pkg["dependencies"], pkg["devDependencies"]].some(
      (deps) => typeof deps === "object" && deps !== null && "@typescript/native-preview" in deps
    );
    if (declared) name = "tsgo";
    if (declared || dir === root || dirname(dir) === dir) break;
  }
  return nearest(project, root, join("node_modules", ".bin", name));
}
var NO_ISSUES = { failures: [], others: { count: 0, files: [] } };
function split(output, program, yours) {
  const own = [];
  const others = [];
  let mine = true;
  for (const line of output.trimEnd().split("\n")) {
    const match = DIAGNOSTIC.exec(line);
    if (match) {
      const path = resolve(dirname(program), match[1] ?? "");
      mine = yours.has(path);
      if (!mine) others.push(path);
    } else if (!/^\s/.test(line)) mine = true;
    if (mine) own.push(line);
  }
  return { own, others };
}
async function typecheck(file, root, yours) {
  const tsconfig = await nearest(dirname(file), root, "tsconfig.json");
  if (!tsconfig) return NO_ISSUES;
  const compiler = await compilerOf(dirname(tsconfig), root);
  if (!compiler) return NO_ISSUES;
  const results = await Promise.all(
    (await programs(tsconfig)).map(async (program) => {
      const check = `${basename(compiler)} --noEmit -p ${relative(root, program)}`;
      const outcome = await run(
        compiler,
        [
          "--noEmit",
          "--composite",
          "false",
          "--incremental",
          "false",
          "--pretty",
          "false",
          "-p",
          program
        ],
        dirname(program)
      );
      if (outcome.code === 0 || outcome.timedOut)
        return {
          failure: outcome.timedOut ? { kind: "typecheck", check, outcome } : void 0,
          others: []
        };
      const { own, others: others2 } = split(outcome.output, program, yours);
      const errors = own.filter((line) => /error TS\d+:/.test(line)).length;
      return {
        failure: own.length === 0 ? void 0 : {
          kind: "typecheck",
          check,
          outcome: { ...outcome, output: own.join("\n") },
          count: `${errors} error${errors === 1 ? "" : "s"}`
        },
        others: others2
      };
    })
  );
  const others = results.flatMap((result) => result.others);
  return {
    failures: results.flatMap(({ failure }) => failure ? [failure] : []),
    others: {
      count: others.length,
      files: [...new Set(others.map((path) => relative(root, path)))]
    }
  };
}
async function yoursOf(input, file) {
  const steps = await subagentSteps(input) ?? [];
  return new Set(
    [
      file,
      ...["Edit", "Write"].flatMap(
        (name) => toolArguments(steps, name).map(({ file_path: path }) => path)
      )
    ].flatMap((path) => typeof path === "string" ? [resolve(path)] : [])
  );
}
async function formatCheck(file, root) {
  const prettier = await nearest(
    dirname(file),
    root,
    join("node_modules", ".bin", "prettier")
  );
  if (!prettier) return [];
  const outcome = await run(
    prettier,
    ["--check", "--ignore-unknown", file],
    root
  );
  return outcome.code === 0 && !outcome.timedOut ? [] : [
    {
      kind: "format",
      check: `prettier --check ${relative(root, file)}`,
      outcome
    }
  ];
}
async function syncCheck(file, root) {
  if (!NX_FILES.has(basename(file)) || !await exists(join(root, "nx.json")))
    return [];
  const nx = join(root, "node_modules", ".bin", "nx");
  if (!await exists(nx)) return [];
  const outcome = await run(nx, ["sync:check"], root);
  return outcome.code === 0 && !outcome.timedOut ? [] : [{ kind: "sync", check: "nx sync:check", outcome }];
}
function describe({ check, outcome, count }) {
  if (outcome.timedOut)
    return `\`${check}\` timed out after ${BOUND_SECONDS} s; its result is unknown. Run it yourself before you go on.`;
  const lines = outcome.output.trimEnd().split("\n");
  const shown = lines.slice(0, SHOWN_LINES);
  if (lines.length > SHOWN_LINES)
    shown.push(`\u2026 and ${lines.length - SHOWN_LINES} more lines`);
  return [
    `\`${check}\` failed (exit ${outcome.code}${count ? `, ${count}` : ""}):`,
    ...shown
  ].join("\n");
}
var ROUTE = {
  typecheck: "Fix the errors before your next step. A step that cannot compile yet goes to a patch in your scratch folder: `git diff -- <paths> > <scratch>/wip.patch` (a new file: `git diff --no-index /dev/null <new> >> <scratch>/wip.patch`, then remove it), `git show HEAD:<path> > <path>` for each of your files, and `git apply <scratch>/wip.patch` when it compiles.",
  format: "Format the file with the repo\u2019s prettier (`npx prettier --write <file>`) before your next step.",
  sync: "Never run `nx sync` yourself: name the out-of-sync files in Open, or make the change that brings them in sync if they are in your Touch only line."
};
function othersBlock({ count, files }) {
  const shown = files.slice(0, SHOWN_OTHER_FILES).join(", ");
  const more = files.length > SHOWN_OTHER_FILES ? `, and ${files.length - SHOWN_OTHER_FILES} more files` : "";
  return `The project has ${count} type error${count === 1 ? "" : "s"} in files you did not edit (${shown}${more}). If your change caused them (a caller of what you changed), fix them as part of your step; if not, they are another session\u2019s: do not touch them, and name them in your report\u2019s Open.`;
}
var found = /* @__PURE__ */ new WeakMap();
var implementerFeedback = [
  {
    id: "implementer-after-edit",
    target: "tool-result",
    events: ["PostToolUse"],
    when: async (input) => {
      const file = input.tool_input?.["file_path"];
      if (input.agent_type !== AGENT || input.tool_name !== "Edit" && input.tool_name !== "Write" || typeof file !== "string")
        return false;
      const root = await checkoutOf(file);
      if (!root) return false;
      const [types, format, sync] = await Promise.all([
        TYPESCRIPT_FILE.test(file) ? typecheck(file, root, await yoursOf(input, file)) : NO_ISSUES,
        formatCheck(file, root),
        syncCheck(file, root)
      ]);
      const result = {
        failures: [...types.failures, ...format, ...sync],
        others: types.others
      };
      found.set(input, result);
      return result.failures.length > 0 || result.others.count > 0;
    },
    message: (input) => {
      const { failures, others } = found.get(input) ?? NO_ISSUES;
      const kinds = new Set(failures.map(({ kind }) => kind));
      const own = failures.length === 0 ? [] : [
        `Your ${input.tool_name} of ${String(input.tool_input?.["file_path"])} left the checkout unsound for the sessions that build from it:`,
        ...failures.map(describe),
        ...[...kinds].map((kind) => ROUTE[kind])
      ];
      return [...own, ...others.count > 0 ? [othersBlock(others)] : []].join(
        "\n\n"
      );
    }
  }
];
export {
  implementerFeedback
};
