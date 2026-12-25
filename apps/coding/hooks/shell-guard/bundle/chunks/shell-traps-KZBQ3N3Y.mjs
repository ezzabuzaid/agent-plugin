// Built from block-git-mutation.ts by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  FOLDER_MOVES,
  ShellSyntaxError,
  assumedFolder,
  commandCwd,
  isAndOr,
  isObject,
  isPipe,
  shell,
  spelled,
  statementText,
  texts,
  untestedCd,
  walkLine,
  wordText
} from "./chunk-ZN3NZZWG.mjs";
import {
  BinCmdOperator,
  walk
} from "./chunk-TE27HRC3.mjs";
import "./chunk-JFBSJDY3.mjs";

// shell-traps.ts
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve
} from "node:path";
import { parseArgs } from "node:util";
var isOneOf = (word, names) => names.some((name) => name === word);
function firstOf(stmts, find) {
  let found;
  walk(stmts, (node, parent, prop) => {
    if (found !== void 0) return false;
    found = find(node, parent, prop);
    return found === void 0;
  });
  return found;
}
function literal(script, node) {
  if (!node) return null;
  const word = script.word(node);
  return word.kind === "known" ? word.value : null;
}
var ZSH_MODIFIER = /^(?:[fgw]?[aAcehlPQq-u]|F[^A-Za-z0-9\s])/;
function modifiedVariable({ stmts }) {
  const found = firstOf(stmts, (node) => {
    if (node.type !== "Word" && node.type !== "DblQuoted") return void 0;
    for (const [i, part] of node.parts.entries()) {
      const next = node.parts[i + 1];
      const name2 = part.type === "ParamExp" && part.short ? part.param?.value : void 0;
      if (name2 === void 0 || !/^(?:[a-z_]\w*|\d)$/i.test(name2) || next?.type !== "Lit")
        continue;
      const word = next.value.match(/^:([a-z]\S*)/i)?.[1];
      const modifier2 = word?.match(ZSH_MODIFIER)?.[0];
      if (word !== void 0 && modifier2 !== void 0)
        return {
          name: name2,
          suffix: word.match(/^[a-z][\w.-]*/i)?.[0] ?? word,
          modifier: modifier2
        };
    }
    return void 0;
  });
  if (!found) return null;
  const { name, suffix, modifier } = found;
  return `Blocked: zsh reads \`$${name}:${suffix}\` as \`$${name}\` with the \`:${modifier}\` modifier, so the value changes before the command runs. Write \`\${${name}}:${suffix}\`.`;
}
var ZSH_RESERVED = /* @__PURE__ */ new Set(["status", "path"]);
var ZSH_DECLARATIONS = /* @__PURE__ */ new Set(["integer", "float"]);
function assignedNames(node, script) {
  if (node.type === "Assign") return [node.name?.value ?? null];
  if (node.type === "WordIter")
    return [node.name, ...node.names].map((name) => name?.value ?? null);
  if (node.type !== "CallExpr") return [];
  const [program, ...rest] = node.args.map((word) => literal(script, word));
  if (ZSH_DECLARATIONS.has(program ?? ""))
    return rest.map((word) => word?.match(/^([a-z_]\w*)(?:=|$)/i)?.[1] ?? null);
  if (program !== "read") return [];
  const names = [];
  for (let i = 0; i < rest.length; i += 1) {
    const word = rest[i];
    if (word === "-d" || word === "-u") i += 1;
    else if (!word?.startsWith("-")) names.push(word?.split("?")[0] ?? null);
  }
  return names;
}
function reservedAssignment(script) {
  const name = firstOf(
    script.stmts,
    (node) => assignedNames(node, script).find((name2) => ZSH_RESERVED.has(name2 ?? ""))
  );
  if (name === void 0 || name === null) return null;
  return name === "status" ? "Blocked: zsh keeps `status` for the last exit code and makes it read-only, so this assignment fails. Use another name, such as `run_state`." : "Blocked: zsh ties `path` to PATH, so this assignment replaces PATH and the commands after it are not found. Use another name, such as `file_path`.";
}
var BACKTICK_IN_HEREDOC = "Blocked: in an unquoted heredoc (<<EOF) zsh runs each `...` as a command before cat or the program reads the text. Quote the delimiter: <<'EOF'. If you do need a value in the text, use $( ) and escape every backtick as \\`.";
var BACKTICK_IN_QUOTES = "Blocked: inside double quotes zsh runs each `...` as a command, and the text then holds its output. For text with code spans, use single quotes, or D=$(cat <<'EOF' on one line, the text, then EOF and ) on their own lines. If you meant to run it, use \"$( )\".";
function holder(node, prop) {
  if (node.type === "DblQuoted") return "double";
  if (node.type === "CmdSubst" || node.type === "ProcSubst") return "script";
  return prop === "hdoc" ? "heredoc" : void 0;
}
function backtick({ stmts }) {
  const holders = [];
  const found = /* @__PURE__ */ new Set();
  walk(stmts, {
    enter(node, _parent, prop) {
      if (node.type === "CmdSubst" && node.backquotes) {
        if (holders.includes("heredoc")) found.add("heredoc");
        else if (holders.findLast(Boolean) === "double") found.add("double");
      }
      holders.push(holder(node, prop));
      return !found.has("heredoc");
    },
    exit() {
      holders.pop();
      return !found.has("heredoc");
    }
  });
  if (found.has("heredoc")) return BACKTICK_IN_HEREDOC;
  return found.has("double") ? BACKTICK_IN_QUOTES : null;
}
var OTHER_PIPESTATUS = {
  zsh: {
    name: "PIPESTATUS",
    reason: "Blocked: PIPESTATUS is bash; in zsh it is always empty, so the check reads as success. Write $pipestatus[1] (1-based), or set -o pipefail. In a bash script, use a quoted heredoc so that zsh does not expand it first."
  },
  bash: {
    name: "pipestatus",
    reason: "Blocked: pipestatus is zsh; in bash it is always empty, so the check reads as success. Write ${PIPESTATUS[0]} (0-based), or set -o pipefail. In a zsh script, use a quoted heredoc so that bash does not expand it first."
  }
};
function pipestatus({ stmts, variant }) {
  if (variant !== "bash" && variant !== "zsh") return null;
  const { name, reason } = OTHER_PIPESTATUS[variant];
  return firstOf(
    stmts,
    (node) => node.type === "ParamExp" && node.param?.value === name ? reason : void 0
  ) ?? null;
}
var QUALIFIER = /^[-./@=%*^:[\],+0-9AD-GIL-OR-UW-Yacdfgl-pr-uwx]+$/;
var OPTION_COMMANDS = /* @__PURE__ */ new Set(["setopt", "unsetopt", "emulate"]);
function optionSetBefore(script, at, option) {
  return firstOf(script.stmts, (node) => {
    if (node.type !== "CallExpr" || node.start >= at) return void 0;
    const [name, ...words] = node.args.map(
      (word) => literal(script, word)?.toLowerCase().replaceAll("_", "") ?? ""
    );
    if (!OPTION_COMMANDS.has(name ?? "")) return void 0;
    return name === "emulate" || words.includes(name === "setopt" ? option : `no${option}`) ? true : void 0;
  }) ?? false;
}
function bareQualifier(script) {
  const remedy = "the word matches nothing, and a loop runs once on the literal pattern. Use find <dir> -maxdepth 1, or ls -A <dir> | while read -r n.";
  return firstOf(script.stmts, (node, parent, prop) => {
    if (node.type !== "Word" || parent?.type === "Assign" && prop === "value")
      return void 0;
    const last = node.parts.at(-1);
    const before = node.parts.at(-2);
    if (last?.type !== "Lit" || before?.type !== "Lit") return void 0;
    const qualifier = last.value.match(/^\(([^)]*)\)$/)?.[1];
    const globbed = node.parts.some(
      (part) => part !== last && part.type === "Lit" && /[*?\]]/.test(part.value.replaceAll(/\\./gs, ""))
    );
    if (qualifier === void 0 || !globbed) return void 0;
    const prefix = spelled(script, { start: node.start, end: last.start });
    if (qualifier.startsWith("#q"))
      return optionSetBefore(script, last.start, "extendedglob") ? void 0 : `Blocked: \`${prefix}(${qualifier})\` needs extendedglob, which is off here, so ${remedy}`;
    if (!QUALIFIER.test(qualifier) || optionSetBefore(script, last.start, "bareglobqual"))
      return void 0;
    return `Blocked: the Bash tool's zsh runs with NO_BARE_GLOB_QUAL, so \`(${qualifier})\` in \`${prefix}(${qualifier})\` is not a glob qualifier: ${remedy}`;
  }) ?? null;
}
function isOwnText({ source }) {
  return "in" in source ? isOwnText(source.in) : source.kind === "line";
}
function trap(script) {
  const zsh = script.variant === "zsh";
  const checks = [
    ...zsh ? [modifiedVariable, reservedAssignment] : [],
    backtick,
    pipestatus,
    ...zsh && script.depth === 0 ? [bareQualifier] : []
  ];
  for (const check of checks) {
    const reason = check(script);
    if (reason !== null) return reason;
  }
  return null;
}
var SED_IN_PLACE = "Blocked: sed -i differs between GNU sed (Linux) and BSD sed (macOS). Write `sed -i.bak 's/a/b/' file && rm file.bak`, which both read the same way, or edit the file with the Edit tool.";
var isSed = (word) => /^(?:\/usr\/bin\/)?sed$/.test(word);
function sedAt(words) {
  if (words[0]?.split("/").at(-1) === "fd") return words.findIndex(isSed);
  return words[0] !== void 0 && isSed(words[0]) ? 0 : -1;
}
function sedInPlace(call) {
  if (call.place.kind === "remote") return void 0;
  const words = texts(call);
  const at = sedAt(words);
  if (at === -1) return void 0;
  const operands = words.values().drop(at + 1);
  for (const word of operands) {
    if (word === "-e" || word === "-f") {
      operands.next();
      continue;
    }
    if (word.startsWith("--in-place")) return SED_IN_PLACE;
    if (!word.startsWith("-")) return void 0;
    if (/^-[A-Za-dg-z]*i$/.test(word)) return SED_IN_PLACE;
  }
  return void 0;
}
function runs(call, node, test) {
  let found = false;
  walk(node, (child) => {
    if (found) return false;
    found = child.type === "Stmt" && test(statementWords(call, child));
    return !found;
  });
  return found;
}
var frameStmt = (frame) => frame.kind === "list" ? frame.list[frame.index] : frame.side === "x" ? frame.cmd.x : frame.cmd.y;
function loopsAround(call) {
  const loops = [];
  const paths = [call.path];
  for (let around = call.substitution; around; around = around.outer)
    paths.push(around.path);
  for (const path of paths)
    for (const [i, frame] of path.entries()) {
      const outer = path[i - 1];
      if (outer === void 0 || frame.kind !== "list") continue;
      let holder2 = frameStmt(outer)?.cmd;
      if (holder2?.type === "TimeClause" || holder2?.type === "CoprocClause")
        holder2 = holder2.stmt?.cmd;
      else if (holder2?.type === "FuncDecl") holder2 = holder2.body?.cmd;
      if (holder2?.type === "WhileClause" && (holder2.cond === frame.list || holder2.do === frame.list))
        loops.push(holder2);
      else if (holder2?.type === "ForClause" && holder2.do === frame.list)
        loops.push(holder2);
    }
  return loops;
}
function piped(call, side) {
  const top = pipeTop(call);
  if (top === null) return [];
  return call.path.slice(top).flatMap((frame) => {
    if (frame.kind !== "binary" || !isPipe(frame.cmd)) return [];
    if (side === "after")
      return frame.side === "x" && frame.cmd.y ? [frame.cmd.y] : [];
    return frame.side === "y" && frame.cmd.x ? [frame.cmd.x] : [];
  });
}
var PGREP_VALUE_FLAGS = /* @__PURE__ */ new Set([
  "-d",
  "-F",
  "-G",
  "-g",
  "-J",
  "-M",
  "-N",
  "-P",
  "-t",
  "-U",
  "-u",
  "-L"
]);
function pgrepCall(call) {
  const words = call.args.values();
  let flags = "";
  for (const word of words) {
    const text = wordText(word);
    if (!text.startsWith("-") || text.length === 1)
      return { flags, pattern: word };
    flags += text.slice(1);
    if (PGREP_VALUE_FLAGS.has(text)) words.next();
  }
  return { flags, pattern: void 0 };
}
function pgrepWatcher(call) {
  if (call.program.value !== "pgrep") return void 0;
  const { flags, pattern } = pgrepCall(call);
  if (!flags.includes("f") || pattern === void 0) return void 0;
  if (!loopsAround(call).some(({ type }) => type === "WhileClause"))
    return void 0;
  if (pattern.kind === "unknown") return void 0;
  const source = pattern.value;
  let matcher;
  try {
    matcher = new RegExp(source);
  } catch {
    return void 0;
  }
  return matcher.test(call.script.text) ? "Blocked: this loop waits on a `pgrep -f` pattern that matches its own text, so a second such shell keeps it alive for ever. Wait on the PID (`while kill -0 <pid> 2>/dev/null; do sleep 5; done`), or with no PID bracket one letter: `pgrep -f '[n]x run a:test'`." : void 0;
}
var KILL_BY_PATTERN = "Blocked: this kill picks targets by a pattern, so it can hit other sessions' runs and any shell holding that text. List them with `pgrep -fl <pattern>`, then run `kill <pids you started>` in its own call (for children of your own PID use `pgrep -P <pid>`).";
var KILL_TIMEOUT = "Blocked: `timeout -s KILL` around nx leaves its test running: nx starts the test runner in a process group of its own, which the KILL never reaches, so it runs on as an orphan. Use the default signal (`gtimeout 900 npx nx run \u2026`): nx stops its tasks on TERM. Add `-k 30` to kill what is left 30 s after the TERM.";
var NX_LAUNCHERS = ["npx", "pnpm", "pnpx", "yarn", "bunx"];
var KILL_SIGNAL = /^(?:SIG)?KILL$|^9$/;
function killTimeoutIn(words) {
  const at = words.findIndex(
    (word) => /^g?timeout$/.test(word.split("/").at(-1) ?? "")
  );
  if (at < 0) return false;
  const options = words.values().drop(at + 1);
  for (const word of options) {
    if (!word.startsWith("-")) return false;
    if (word === "-s" || word === "--signal") {
      if (KILL_SIGNAL.test(options.next().value ?? "")) return true;
    } else if (word.startsWith("--signal="))
      return KILL_SIGNAL.test(word.slice("--signal=".length));
    else if (word.startsWith("-s") && KILL_SIGNAL.test(word.slice(2)))
      return true;
    else if (word === "-k" || word === "--kill-after") options.next();
  }
  return false;
}
function killTimeoutAroundRunner(call) {
  const [program, ...args] = texts(call);
  const nx = program === "nx" || NX_LAUNCHERS.includes(program ?? "") && args.find((word) => !word.startsWith("-")) === "nx";
  if (!nx) return void 0;
  const wrappers = call.wrappers.flatMap(({ name, words }) => [
    name,
    ...words.map(wordText)
  ]);
  return killTimeoutIn(wrappers) ? KILL_TIMEOUT : void 0;
}
function killProbe(words) {
  const [first, second] = words.slice(1);
  return first === "-0" || first === "-s" && second === "0";
}
var kills = (words) => words[0] === "kill" && !killProbe(words);
function selectsByPattern(call) {
  const [name, ...args] = texts(call);
  if (name === "pgrep")
    return !(args.at(-1) ?? "").endsWith("$") && (args.some((arg) => /^-[a-zA-Z]*f/.test(arg)) || !args.some((arg) => /^-[a-zA-Z]*[Px]/.test(arg)));
  return name === "ps" && !args.some((arg) => /^-p\b/.test(arg)) && piped(call, "after").some(
    (stmt) => runs(call, stmt, ([program]) => program === "grep")
  );
}
function selectionKilled(call, chosen) {
  for (let around = call.substitution; around; around = around.outer) {
    const cmd = around.stmt.cmd;
    if (cmd?.type === "CallExpr" && cmd.args.length > 0) {
      if (kills(statementWords(call, around.stmt))) return true;
    } else if (cmd?.type === "CallExpr" || cmd?.type === "DeclClause") {
      for (const assign of cmd.type === "CallExpr" ? cmd.assigns : cmd.args)
        if (assign.name && holdsSubstitution(assign.value))
          chosen.add(assign.name.value);
    } else if (cmd?.type === "ForClause" && cmd.loop?.type === "WordIter") {
      if (cmd.loop.name) chosen.add(cmd.loop.name.value);
    }
  }
  let killed = false;
  walk(piped(call, "after"), (node) => {
    if (killed) return false;
    if (node.type === "Stmt") {
      const words = statementWords(call, node);
      const at = words[0] === "xargs" ? words.indexOf("kill") : -1;
      killed = at !== -1 && kills(words.slice(at));
    } else if (node.type === "WhileClause") {
      const [name, ...operands] = statementWords(call, node.cond[0] ?? null);
      const variable = operands.find((word) => !word.startsWith("-"));
      if (name === "read" && variable !== void 0 && variable !== "")
        chosen.add(variable);
    }
    return !killed;
  });
  return killed;
}
function holdsSubstitution(word) {
  let found = false;
  walk(word, (node) => {
    found ||= node.type === "CmdSubst";
    return !found;
  });
  return found;
}
function readsVariable(word, names) {
  let found = false;
  walk(word, (node) => {
    found ||= node.type === "ParamExp" && names.has(node.param?.value ?? "");
    return !found;
  });
  return found;
}
function killByPattern(call, chosen) {
  const names = chosen.get(call.script) ?? /* @__PURE__ */ new Set();
  chosen.set(call.script, names);
  if (selectsByPattern(call) && selectionKilled(call, names))
    return KILL_BY_PATTERN;
  if (!kills(texts(call))) return void 0;
  return call.args.some(({ node }) => readsVariable(node, names)) ? KILL_BY_PATTERN : void 0;
}
var REGISTRY_READS = /* @__PURE__ */ new Set(["view", "info", "show", "v"]);
function readsZukhrufRelease(words) {
  const [subcommand, ...rest] = words.slice(1).filter((word) => !word.startsWith("-"));
  return REGISTRY_READS.has(subcommand ?? "") && rest.some((word) => word.startsWith("@zukhruf/"));
}
var RELEASE_WAIT = 'Blocked: this Bash loop polls npm for a zukhruf release. Watch the release with the Monitor tool instead: its watch is time-capped (`timeout_ms`, 30 minutes at most) and tells the session when npm has the version. To pick the work up later, file the consumer\'s pin as an agent-backlog item with `--published "@zukhruf/<pkg>@>=<next>"`, which marks the item ready when npm has it but notifies no session. See memory no-waiting-on-releases.';
function zukhrufReleaseWait(call) {
  const words = texts(call);
  if (words[0] !== "npm" || !readsZukhrufRelease(words)) return void 0;
  if (call.repeated) return RELEASE_WAIT;
  return loopsAround(call).some(
    (loop) => loop.type === "WhileClause" || runs(call, loop.do, ([program]) => program === "sleep")
  ) ? RELEASE_WAIT : void 0;
}
var LAUNCHERS = /* @__PURE__ */ new Set(["pnpm", "yarn"]);
function programWords(words) {
  let i = 0;
  if (LAUNCHERS.has(words[0] ?? ""))
    for (i = 1; words[i]?.startsWith("-"); i += 1) ;
  return words.slice(i).map((word) => word.slice(word.lastIndexOf("/") + 1));
}
function testOrBuild(words) {
  const [first, second] = words;
  if (first === "nx") {
    if (isOneOf(second, [
      "run",
      "run-many",
      "affected",
      "test",
      "build",
      "lint",
      "typecheck",
      "e2e"
    ]))
      return "nx";
    return second !== void 0 && /^[@\w./-]+:[\w:-]+$/.test(second) ? "nx" : null;
  }
  if (first === "node" && words.includes("--test")) return "node --test";
  if (first === "cargo" && isOneOf(second, ["test", "build", "check", "clippy", "nextest", "run"]))
    return "cargo";
  if (first === "gh" && second === "run" && words[2] === "watch" && words.includes("--exit-status"))
    return "gh run watch";
  return null;
}
function verification(words) {
  if (testOrBuild(words) !== null) return true;
  const [first, second] = words;
  if (first === "tsc" || first === "eslint") return true;
  if (first === "prettier") return words.includes("--check");
  return first === "npm" && (second === "test" || second === "run" && /^(?:test|build|lint|typecheck)/.test(words[2] ?? ""));
}
function gitSubcommand(words) {
  if (words[0] !== "git") return null;
  const subcommand = words.find(
    (word, i) => i > 0 && !word.startsWith("-") && !isOneOf(words[i - 1], ["-C", "-c"])
  );
  return subcommand ?? null;
}
function mutation(words) {
  const [first, second, third] = words;
  if (first === "git") {
    const subcommand = gitSubcommand(words);
    return isOneOf(subcommand, ["push", "commit", "pull", "merge", "rebase"]) ? `git ${subcommand}` : null;
  }
  if (first === "gh" && (second === "pr" && isOneOf(third, ["merge", "create", "close", "edit"]) || second === "release" && third === "create" || second === "workflow" && third === "run"))
    return `gh ${second} ${third}`;
  if (first === "npm" && second === "publish") return "npm publish";
  if (first === "pulumi" && isOneOf(second, ["up", "destroy", "refresh"]))
    return `pulumi ${second}`;
  if (first === "gcloud" && words.some(
    (word) => ["deploy", "create", "delete", "update"].includes(word)
  ))
    return "gcloud";
  if (first === "docker" && isOneOf(second, ["push", "build", "compose"]))
    return `docker ${second}`;
  if (first === "kubectl" && isOneOf(second, ["apply", "delete"]))
    return `kubectl ${second}`;
  if (first === "terraform" && isOneOf(second, ["apply", "destroy"]))
    return `terraform ${second}`;
  return null;
}
var binaryOf = (stmt) => stmt?.cmd?.type === "BinaryCmd" ? stmt.cmd : null;
var pipeFrame = (frame) => frame?.kind === "binary" && isPipe(frame.cmd);
var andOrFrame = (frame) => frame?.kind === "binary" && isAndOr(frame.cmd);
function rawWords(call, stmt) {
  const [command] = (stmt && call.commands.get(stmt)) ?? [];
  return command ? texts(command) : [];
}
var statementWords = (call, stmt) => programWords(rawWords(call, stmt));
function firstCommand(stmt) {
  let at = stmt;
  for (; ; ) {
    const cmd = at?.cmd;
    if (cmd?.type === "BinaryCmd") at = cmd.x;
    else if ((cmd?.type === "Subshell" || cmd?.type === "Block") && cmd.stmts[0] !== void 0)
      at = cmd.stmts[0];
    else return at;
  }
}
function lastCommand(stmt) {
  let at = stmt;
  for (let cmd = binaryOf(at); cmd && isPipe(cmd); cmd = binaryOf(at))
    at = cmd.y;
  return at;
}
function pipeTop(call) {
  const { path } = call;
  let at = path.length - 1;
  while (path[at]?.kind === "list") at -= 1;
  if (!pipeFrame(path[at])) return null;
  while (pipeFrame(path[at - 1])) at -= 1;
  return at;
}
function headedPipe(call) {
  const top = pipeTop(call);
  const frame = top === null ? void 0 : call.path[top];
  return frame?.kind === "binary" && firstCommand(frame.cmd.x) === call.stmt ? top : null;
}
function statementAt(call, at) {
  const { path } = call;
  const frame = path[at];
  if (frame === void 0) return call.stmt;
  const parent = path[at - 1];
  let stmt = parent?.kind === "list" ? parent.list[parent.index] ?? null : parent?.side === "x" ? parent.cmd.x : parent?.cmd.y ?? null;
  const holder2 = stmt?.cmd;
  if (holder2?.type === "FuncDecl") stmt = holder2.body;
  else if (holder2?.type === "TimeClause" || holder2?.type === "CoprocClause")
    stmt = holder2.stmt;
  const cmd = stmt?.cmd;
  if (frame.kind === "binary") return cmd === frame.cmd ? stmt : null;
  return (cmd?.type === "Subshell" || cmd?.type === "Block") && cmd.stmts === frame.list ? stmt : null;
}
function andOrSteps(stmt) {
  if (stmt === null) return [];
  const body = stmt.cmd?.type === "FuncDecl" ? stmt.cmd.body : null;
  const chained = binaryOf(body);
  if (chained && isAndOr(chained))
    return andOrSteps(body).map(
      (step, i) => i === 0 ? { stmt, op: step.op } : step
    );
  const cmd = binaryOf(stmt);
  if (!cmd || !isAndOr(cmd)) return [{ stmt, op: null }];
  const left = andOrSteps(cmd.x);
  const last = left.at(-1);
  if (last) last.op = cmd.op === BinCmdOperator.AndStmt ? "&&" : "||";
  return [...left, ...andOrSteps(cmd.y)];
}
function place(call, at) {
  const unit = statementAt(call, at);
  let root = at;
  while (andOrFrame(call.path[root - 1])) root -= 1;
  const steps = andOrSteps(root === at ? unit : statementAt(call, root));
  const index = steps.findIndex(({ stmt }) => stmt === unit);
  return unit === null || index === -1 ? null : { steps, index, outer: root - 1 };
}
function following(call, at) {
  const where = place(call, at);
  if (where === null) return null;
  const { steps, index, outer } = where;
  const step = steps[index];
  const after = steps[index + 1];
  if (step?.op && after) return { op: step.op, next: after.stmt };
  const frame = call.path[outer];
  if (frame?.kind !== "list") return { op: "end" };
  if (frame.list[frame.index]?.background === true) return { op: "&" };
  const next = frame.list[frame.index + 1];
  if (next) return { op: ";", next };
  return statementAt(call, outer) ? following(call, outer) : { op: "end" };
}
function preceding(call, at) {
  const where = place(call, at);
  if (where?.index !== 0) return null;
  const frame = call.path[where.outer];
  if (frame?.kind !== "list") return null;
  if (frame.index > 0) return frame;
  return statementAt(call, where.outer) ? preceding(call, where.outer) : null;
}
function lastPipeline(stmt) {
  let at = stmt;
  for (; ; ) {
    const cmd = at.cmd;
    if (cmd?.type === "BinaryCmd" && isAndOr(cmd) && cmd.y) {
      at = cmd.y;
      continue;
    }
    let last;
    if (cmd?.type === "Subshell" || cmd?.type === "Block")
      last = cmd.stmts.at(-1);
    else if (cmd?.type === "CallExpr" && cmd.args.length === 0 && cmd.assigns.length === 1) {
      const part = cmd.assigns[0]?.value?.parts[0];
      if (part?.type === "CmdSubst") last = part.stmts.at(-1);
    }
    if (last === void 0) return at;
    at = last;
  }
}
function firstStep(stmt) {
  const first = firstCommand(stmt);
  const cmd = first?.cmd;
  if (cmd?.type === "IfClause" || cmd?.type === "WhileClause")
    return firstStep(cmd.cond[0] ?? null);
  if (cmd?.type === "ForClause") return cmd.loop;
  if (cmd?.type === "CaseClause") return cmd.word;
  return first;
}
function later(call, at) {
  const out = [];
  for (const frame of call.path.slice(0, at).toReversed()) {
    if (frame.kind === "list") out.push(...frame.list.slice(frame.index + 1));
    else if (frame.side === "x" && frame.cmd.y) out.push(frame.cmd.y);
  }
  return out;
}
function readsPipestatusIn(stmts) {
  let found = false;
  walk(stmts, (node) => {
    if (found) return false;
    found = node.type === "ParamExp" && /^pipestatus$/i.test(node.param?.value ?? "");
    return !found;
  });
  return found;
}
function readsStatus(node) {
  let found = false;
  walk(node, (node2) => {
    if (found || node2.type === "CmdSubst") return false;
    found = node2.type === "ParamExp" && node2.param?.value === "?";
    return !found;
  });
  return found;
}
var optionName = (word) => word.toLowerCase().replaceAll("_", "");
function setsPipefail(words) {
  if (words[0] === "setopt")
    return words.slice(1).some((word) => optionName(word) === "pipefail");
  return words[0] === "set" && words.some(
    (word, i) => i > 1 && optionName(word) === "pipefail" && /^-\w*o$/.test(words[i - 1] ?? "")
  );
}
var PIPEFAIL_SHELLS = /* @__PURE__ */ new Set(["bash", "zsh", "ksh", "mksh", "sh", "dash"]);
function startsWithPipefail(command) {
  const words = texts(command);
  return PIPEFAIL_SHELLS.has(basename(command.program.value)) && words.some(
    (word, i) => i > 1 && optionName(word) === "pipefail" && /^-\w*o$/.test(words[i - 1] ?? "")
  );
}
function hiddenFailure(call, pipefail) {
  const words = programWords(texts(call));
  if (setsPipefail(words)) {
    pipefail.add(call.script);
    return void 0;
  }
  const head = headedPipe(call);
  const piped2 = head !== null && !pipefail.has(call.script) ? head : null;
  const unread = piped2 !== null && !readsPipestatusIn(later(call, piped2)) ? piped2 : null;
  if (unread !== null) {
    const gated = gatedOnPipedRun(call, words, unread) ?? gatedOnPipedMutation(call, words, unread);
    if (gated !== void 0) return gated;
  }
  return commitAfterVerification(call, words) ?? mutationThenSemicolon(call, words) ?? (piped2 === null ? void 0 : exitAfterPipe(call, words, piped2)) ?? privateIndexGate(call, words) ?? (unread === null ? void 0 : pipedWatch(call, words, unread));
}
function statusPlace(call, head) {
  const holder2 = call.substitution;
  const cmd = holder2?.stmt.cmd;
  const part = cmd?.type === "CallExpr" && cmd.args.length === 0 ? cmd.assigns.flatMap((assign) => assign.value?.parts ?? []).flatMap((p) => p.type === "DblQuoted" ? p.parts : [p]).findLast((p) => p.type === "CmdSubst") : void 0;
  const scope = call.path[0];
  const last = part?.type === "CmdSubst" && scope?.kind === "list" && part.stmts === scope.list ? part.stmts.at(-1) : void 0;
  if (!holder2 || !last || following(call, head)?.op !== "end" || lastPipeline(last) !== statementAt(call, head))
    return { call, at: head };
  const { stmt, path, outer } = holder2;
  return {
    call: { ...call, stmt, path, substitution: outer },
    at: path.length
  };
}
function gatedOnPipedRun(call, words, head) {
  if (testOrBuild(words) === null || words.includes("--help")) return void 0;
  const pipe = call.path[head];
  const status = statusPlace(call, head);
  if (pipe?.kind !== "binary" || following(status.call, status.at)?.op !== "&&")
    return void 0;
  const filter = rawWords(call, lastCommand(pipe.cmd.y));
  if (/^(?:grep|rg|egrep)$/.test(filter[0] ?? "")) {
    if (filter.some((word) => /^-[a-zA-Z]*q/.test(word) || word === "--quiet"))
      return void 0;
    const pattern = filter.slice(1).filter((word) => !word.startsWith("-")).join(" ");
    if (pattern && !/err|fail|✖|warn/i.test(pattern)) return void 0;
  }
  return "Blocked: a pipe after a test or build hides its exit status, so the `&&` step runs after a failure. Write `cmd > <scratch>/x.log 2>&1 && next`, or put `set -o pipefail;` first and drop any `| head`, which then fails with 141.";
}
function laterMutation(words) {
  const [first, second, third] = words;
  if (first === "git")
    return ["commit", "push", "merge", "rebase", "cherry-pick"].includes(
      gitSubcommand(words) ?? ""
    );
  if (first === "echo" || first === "printf" || first === "print")
    return /\b(?:pushed|committed|merged|deployed|released|published|done|ok|success\w*|landed)\b/i.test(
      words.slice(1).join(" ")
    );
  return first === "agent-backlog" && second === "items" && third === "complete" || first === "npm" && second === "publish" || first === "gh" && (second === "pr" && isOneOf(third, ["merge", "create"]) || second === "release" && third === "create") || first === "pulumi" && isOneOf(second, ["up", "destroy"]) || first === "nx" && second === "release";
}
function gatedOnPipedMutation(call, words, head) {
  const changed = mutation(words);
  if (changed === null || changed === "git commit") return void 0;
  if (words.includes("--dry-run") || words.includes("-n") && changed.startsWith("git "))
    return void 0;
  const status = statusPlace(call, head);
  const at = place(status.call, status.at);
  if (!at) return void 0;
  for (let i = at.index; at.steps[i]?.op === "&&"; i += 1) {
    const next = at.steps[i + 1]?.stmt ?? null;
    const step = statementWords(call, firstCommand(next));
    if (laterMutation(step))
      return `Blocked: the pipe hides the exit status of \`${changed}\`, so the next step runs after a failure. Drop the pipe, or put \`set -o pipefail;\` first.`;
  }
  return void 0;
}
function nextMutation(words) {
  const [first, second, third] = words;
  if (first === "git")
    return ["commit", "push", "merge"].includes(gitSubcommand(words) ?? "");
  return first === "agent-backlog" && second === "items" && third === "complete" || first === "npm" && second === "publish" || first === "gh" && (second === "pr" && third === "merge" || second === "release" && third === "create");
}
function mutationThenSemicolon(call, words) {
  if (!["commit", "push", "merge", "pull"].includes(gitSubcommand(words) ?? ""))
    return void 0;
  if (words.includes("--dry-run") || words.includes("--help")) return void 0;
  const next = following(call, pipeTop(call) ?? call.path.length);
  return next?.op === ";" && nextMutation(statementWords(call, firstCommand(next.next))) ? "Blocked: a commit can be refused, and `;` runs the next step anyway. Chain with `&&`, or use one Bash call per commit and read each result." : void 0;
}
var ECHO_STEPS = /* @__PURE__ */ new Set(["echo", "printf", ":", "true"]);
function commitAfterVerification(call, words) {
  if (gitSubcommand(words) !== "commit" || words.includes("--dry-run"))
    return void 0;
  const top = pipeTop(call);
  if (top !== null && headedPipe(call) === null) return void 0;
  const before = preceding(call, top ?? call.path.length);
  if (before === null) return void 0;
  for (const stmt of before.list.slice(0, before.index).toReversed()) {
    if (stmt.background) return void 0;
    const last = lastPipeline(stmt);
    const echo = ECHO_STEPS.has(rawWords(call, lastCommand(last))[0] ?? "");
    if (echo && last === stmt && binaryOf(stmt) === null) continue;
    if (echo || !verification(statementWords(call, firstCommand(last))))
      return void 0;
    return "Blocked: a verification followed by `;` does not stop the commit. Write `verify && git commit \u2026`.";
  }
  return void 0;
}
var FIRST_STATUS = {
  zsh: "${pipestatus[1]}",
  bash: "${PIPESTATUS[0]}",
  posix: null
};
function exitAfterPipe(call, words, head) {
  if (mutation(words) === null && !verification(words)) return void 0;
  const next = following(call, head);
  if (next?.op !== ";" || !readsStatus(firstStep(next.next))) return void 0;
  const firstStatus = FIRST_STATUS[call.script.variant];
  const advice = firstStatus === null ? "Redirect the run to a file." : `Write \`${firstStatus}\`, or redirect to a file.`;
  return `Blocked: \`$?\` here is the status of the last filter, not of the run. ${advice}`;
}
function pipedWatch(call, words, head) {
  if (testOrBuild(words) !== "gh run watch" || words.includes("--help"))
    return void 0;
  const viewed = later(call, head).some(
    (stmt) => runs(
      call,
      stmt,
      ([gh, run, view]) => gh === "gh" && run === "run" && view === "view"
    )
  );
  return viewed ? void 0 : "Blocked: `--exit-status` exists only for its exit code, and a pipe replaces it. Drop the pipe, or use `gh run view <id> --json status,conclusion`.";
}
function fastWatch(call) {
  const words = programWords(texts(call));
  const [gh, run, watch, ...args] = words;
  if (gh !== "gh" || run !== "run" || watch !== "watch") return void 0;
  const { values: values2 } = parseArgs({
    args,
    options: {
      interval: { type: "string", short: "i" },
      help: { type: "boolean" }
    },
    strict: false,
    allowPositionals: true
  });
  if (values2.help === true || Number(values2.interval) >= 60) return void 0;
  return "Blocked: `gh run watch` polls every 3 s unless told otherwise, and those polls spend the account's shared 5,000/hour GitHub REST quota (#7598). Add `--interval 60` or more.";
}
function privateIndexGate(call, words) {
  if (words[0] !== "nx" || !isOneOf(words[1], ["affected", "run-many"]))
    return void 0;
  const targets = words.flatMap(
    (word, i) => word === "-t" || word === "--target" || word === "--targets" ? [words[i + 1] ?? ""] : word.startsWith("--target") ? [word.split("=")[1] ?? ""] : []
  );
  if (!targets.some((target) => target.split(",").includes("test")))
    return void 0;
  const index = call.place.kind === "local" ? call.place.environment.variables.get("GIT_INDEX_FILE") : void 0;
  return index !== void 0 && index.kind !== "unset" ? "Blocked: GIT_INDEX_FILE reaches a whole-suite test run, and every git process the tests start inherits it, their temp repos too, so tests fail falsely (4 false failures on 2026-11-28, #6392). Run the gate on the normal index; set GIT_INDEX_FILE only on the one test that must read the private index: nx run <project>:test -- <file>." : void 0;
}
var RELEASE_ROUTE = "push the package (a push to its main releases it), then `npm install` the published version (`npm view <pkg> version` shows when npm has it)";
var SCRATCH_ROOTS = [
  tmpdir(),
  "/tmp",
  "/private/tmp",
  "/var/folders",
  "/private/var/folders",
  join(homedir(), ".claude/scratch")
].filter((root) => Boolean(root)).map((root) => resolve(root));
var inScratch = (folder) => `${folder}/`.includes("/scratchpad/") || SCRATCH_ROOTS.some(
  (root) => folder === root || folder.startsWith(`${root}/`)
);
var UnknownFolder = class extends Error {
  path;
  constructor(path) {
    super(`the folder that resolves ${path} is not known`);
    this.path = path;
  }
};
function within(cwd, path) {
  if (isAbsolute(path)) return resolve(path);
  if (cwd === null) throw new UnknownFolder(path);
  return resolve(cwd, path);
}
function values(call) {
  return [
    call.program.value,
    ...call.args.map((word) => word.kind === "known" ? word.value : null)
  ];
}
function linkDestination(words) {
  let symbolic = false;
  let folder;
  const operands = [];
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i] ?? null;
    if (word === null) operands.push(word);
    else if (word === "--") {
      operands.push(...words.slice(i + 1));
      break;
    } else if (word.startsWith("--")) {
      if (word === "--symbolic") symbolic = true;
      else if (word.startsWith("--target-directory="))
        folder = word.slice("--target-directory=".length);
      else if (word === "--target-directory") folder = words[i += 1];
      else if (word === "--suffix") i += 1;
    } else if (word.startsWith("-") && word.length > 1) {
      for (let k = 1; k < word.length; k += 1) {
        if (word[k] === "s") symbolic = true;
        if (word[k] !== "t" && word[k] !== "S") continue;
        const value = word.slice(k + 1) || words[i += 1];
        if (word[k] === "t") folder = value;
        break;
      }
    } else operands.push(word);
  }
  if (!symbolic) return null;
  if (folder !== void 0)
    return operands.length > 0 ? { word: folder, folder: true } : null;
  const last = operands.at(-1);
  return last !== void 0 && operands.length > 1 ? { word: last, folder: operands.length > 2 } : null;
}
function nodeModulesSymlink(call, cwd) {
  if (call.program.value !== "ln" || cwd === null) return void 0;
  const destination = linkDestination(values(call).slice(1));
  if (typeof destination?.word !== "string") return void 0;
  const resolved = resolve(cwd, destination.word);
  const holder2 = destination.folder || destination.word.endsWith("/") ? resolved : dirname(resolved);
  const segments = holder2.split("/");
  const nodeModules = segments.indexOf("node_modules");
  if (nodeModules === -1 || inScratch(segments.slice(0, nodeModules).join("/") || "/"))
    return void 0;
  return `Blocked: this \`ln -s\` makes a link by hand in ${holder2}; npm never records it and the next \`npm install\` deletes it. Run \`npm install\` at the repo root for this repo's own workspaces, and \`npm rebuild <pkg>\` for a \`.bin\` link. For another checkout's package, ${RELEASE_ROUTE}. Links in a scratch folder are allowed.`;
}
var BACKUP_NAME = /\.(?:bak|orig|keep)$/;
function trackedFile(file) {
  if (inScratch(dirname(file))) return false;
  return spawnSync("git", ["ls-files", "--error-unmatch", "--", file], {
    cwd: dirname(file),
    stdio: "ignore"
  }).status === 0;
}
function backupOfTrackedFile(call, cwd) {
  const name = call.program.value;
  if (name !== "cp" && name !== "mv") return void 0;
  const operands = call.args.filter(
    (word) => word.kind !== "known" || !word.value.startsWith("-")
  );
  const backup = operands.at(-1);
  if (operands.length < 2 || !backup || !BACKUP_NAME.test(wordText(backup)))
    return void 0;
  for (const source of operands.slice(0, -1)) {
    if (source.kind !== "known") continue;
    const file = within(cwd, source.value);
    if (!trackedFile(file)) continue;
    return `Blocked: this saves a backup of ${file}, a file git tracks, to rewrite it in place. In a shared checkout every peer's build, test and commit sees the rewritten file, and an interrupted restore leaves it there. Git already holds the original (\`git show HEAD:<path>\`). To break code for a test, use write-test's mutate.mjs, which breaks it in memory; to trace, use a test or a debugger, not a write into the shared file. A backup in a scratch folder is allowed.`;
  }
  return void 0;
}
var UNRELEASED = `Blocked: this consumes an unreleased package from another checkout (\`npm link <pkg>\`, or \`npm install\` of a path outside this repo). Instead, ${RELEASE_ROUTE}.`;
var NPM_LINK = /* @__PURE__ */ new Set(["link", "ln"]);
var NPM_INSTALL = /* @__PURE__ */ new Set([
  "install",
  "i",
  "add",
  "in",
  "ins",
  "inst",
  "insta",
  "instal",
  "isnt",
  "isnta",
  "isntal",
  "isntall",
  "install-test",
  "it"
]);
var NPM_VALUE_OPTIONS = /* @__PURE__ */ new Set([
  "-w",
  "--workspace",
  "-C",
  "--prefix",
  "-L",
  "--location",
  "--tag",
  "--registry",
  "--omit",
  "--include",
  "--install-strategy",
  "--loglevel",
  "--cache",
  "--userconfig",
  "--globalconfig",
  "--save-prefix",
  "--before",
  "--min-release-age",
  "--allow-scripts",
  "--cpu",
  "--os",
  "--libc",
  "--lockfile-version",
  "--script-shell",
  "--otp"
]);
function npmCall(words) {
  const operands = [];
  let prefix;
  let global = false;
  for (let i = 1; i < words.length; i += 1) {
    const word = words[i] ?? null;
    if (word === null) operands.push(word);
    else if (NPM_VALUE_OPTIONS.has(word)) {
      const value = words[i += 1];
      if (word === "-C" || word === "--prefix") prefix = value;
      if ((word === "-L" || word === "--location") && value === "global")
        global = true;
    } else if (word.startsWith("--prefix="))
      prefix = word.slice("--prefix=".length);
    else if (word === "-g" || word === "--global" || word === "--location=global")
      global = true;
    else if (!word.startsWith("-")) operands.push(word);
  }
  const [subcommand, ...rest] = operands;
  return { subcommand, operands: rest, prefix, global };
}
function checkoutRoot(folder) {
  for (let dir = folder; ; dir = dirname(dir)) {
    if (existsSync(join(dir, ".git"))) return dir;
    if (dirname(dir) === dir) return null;
  }
}
function installPath(operand, pwd) {
  const spec = operand.replace(/^file:(?:\/\/(?=\/))?/, "");
  if (spec === operand && !/^(?:[./]|~\/)/.test(spec)) return null;
  return within(
    pwd,
    spec.startsWith("~/") ? join(homedir(), spec.slice(2)) : spec
  );
}
function unreleasedPackage(call, cwd) {
  if (call.program.value !== "npm") return void 0;
  const npm = npmCall(values(call));
  const { subcommand } = npm;
  if (subcommand === void 0 || subcommand === null) return void 0;
  if (NPM_LINK.has(subcommand) && npm.operands.length > 0) return UNRELEASED;
  if (!NPM_INSTALL.has(subcommand) || npm.global || npm.prefix === null)
    return void 0;
  const paths = npm.operands.flatMap((operand) => {
    const path = operand === null ? null : installPath(operand, cwd);
    return path === null ? [] : [path];
  });
  if (paths.length === 0) return void 0;
  const root = checkoutRoot(within(cwd, npm.prefix ?? "."));
  if (root === null) return void 0;
  return paths.some((path) => path !== root && !path.startsWith(`${root}/`)) ? UNRELEASED : void 0;
}
var CLOSE_CHECK = /(?:^|\/)housekeeping\/scripts\/close-check\.mjs$/;
var CLOSE_CHECK_FILTERED = "Blocked: close-check prints every duty: read it whole. Run it without a pipe, redirect or capture; the default prints the open lines and a count per section, and --all lists every line.";
var NODE_VALUE_OPTIONS = /* @__PURE__ */ new Set([
  "-r",
  "--require",
  "--import",
  "--loader",
  "--experimental-loader",
  "-C",
  "--conditions",
  "--env-file",
  "--env-file-if-exists",
  "--input-type",
  "--title"
]);
var NODE_NO_SCRIPT = /* @__PURE__ */ new Set([
  "-e",
  "--eval",
  "-p",
  "--print",
  "-c",
  "--check"
]);
function scriptOf(words, from = 0) {
  const [name, option, code] = words.slice(from);
  if (name?.split("/").at(-1) === "perl" && option === "-e" && /\bexec\s+@ARGV\b/.test(code ?? ""))
    return scriptOf(words, from + 3);
  if (name === void 0) return null;
  if (name.split("/").at(-1) !== "node") return from;
  const options = words.entries().drop(from + 1);
  for (const [i, word] of options) {
    if (NODE_NO_SCRIPT.has(word)) return null;
    if (NODE_VALUE_OPTIONS.has(word)) options.next();
    else if (!word.startsWith("-")) return i;
  }
  return null;
}
function closeCheckFiltered(call, cwd) {
  if (call.stdout !== "redirected") return void 0;
  const words = texts(call);
  const at = scriptOf(words);
  const script = at === null ? void 0 : words[at];
  if (at === null || script === void 0 || !/(?:^|\/)close-check\.mjs$/.test(script))
    return void 0;
  if (CLOSE_CHECK.test(script)) return CLOSE_CHECK_FILTERED;
  if (cwd === null && at > 0 && call.args[at - 1]?.kind !== "known")
    return void 0;
  return CLOSE_CHECK.test(within(cwd, script)) ? CLOSE_CHECK_FILTERED : void 0;
}
var NODE_TEST_VALUE_OPTIONS = /* @__PURE__ */ new Set([
  ...NODE_VALUE_OPTIONS,
  "--disable-warning",
  "--experimental-test-tag-filter",
  "--experimental-test-isolation",
  "--test-concurrency",
  "--test-coverage-branches",
  "--test-coverage-exclude",
  "--test-coverage-functions",
  "--test-coverage-include",
  "--test-coverage-lines",
  "--test-global-setup",
  "--test-isolation",
  "--test-name-pattern",
  "--test-random-seed",
  "--test-reporter",
  "--test-reporter-destination",
  "--test-rerun-failures",
  "--test-shard",
  "--test-skip-pattern",
  "--test-timeout",
  "--watch-path"
]);
var NODE_TEST_FILTERS = /* @__PURE__ */ new Set([
  "--test-name-pattern",
  "--test-skip-pattern",
  "--test-only",
  "--experimental-test-tag-filter"
]);
function nodeTestRun(call) {
  if (call.program.value.split("/").at(-1) !== "node") return null;
  const run = { paths: [], filters: [] };
  let test = false;
  let options = true;
  const args = call.args.values();
  for (const word of args) {
    if (word.kind !== "known") continue;
    const { value } = word;
    if (!options || !value.startsWith("-")) {
      if (!test) return null;
      run.paths.push(value);
      continue;
    }
    if (value === "--") {
      options = false;
      continue;
    }
    if (value === "--test") test = true;
    if (NODE_NO_SCRIPT.has(value)) return null;
    const name = value.replace(/=.*/s, "");
    const takesNext = !value.includes("=") && NODE_TEST_VALUE_OPTIONS.has(name);
    const spelling = [spelled(call.script, word.node)];
    const next = takesNext ? args.next().value : void 0;
    if (next !== void 0) spelling.push(spelled(call.script, next.node));
    if (NODE_TEST_FILTERS.has(name)) run.filters.push(spelling.join(" "));
  }
  return test ? run : null;
}
function nxWorkspace(folder) {
  for (let dir = folder; ; dir = dirname(dir)) {
    if (existsSync(join(dir, "nx.json"))) return dir;
    if (dirname(dir) === dir) return null;
  }
}
function nxTestProject(path) {
  const workspace = nxWorkspace(path);
  if (workspace === null) return null;
  const file = join(workspace, ".nx/workspace-data/project-graph.json");
  let graph;
  try {
    graph = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    if (error instanceof SyntaxError || Error.isError(error) && "code" in error && error.code === "ENOENT")
      return null;
    throw error;
  }
  if (!isObject(graph) || !("nodes" in graph) || !isObject(graph.nodes))
    throw new Error(`the Nx project graph ${file} has no \`nodes\``);
  const nodes = Object.entries(graph.nodes);
  const inside = relative(workspace, path);
  let found = null;
  for (const [name, node] of nodes) {
    if (!isObject(node) || !("data" in node) || !isObject(node.data))
      throw new Error(
        `the node ${name} of the Nx project graph ${file} has no \`data\``
      );
    const { data } = node;
    if (!("root" in data) || typeof data.root !== "string")
      throw new Error(
        `the \`root\` of the node ${name} in the Nx project graph ${file} is not text`
      );
    const { root } = data;
    if (root === "." || inside !== root && !inside.startsWith(`${root}/`))
      continue;
    if (!("targets" in data)) continue;
    if (!isObject(data.targets))
      throw new Error(
        `the \`targets\` of the node ${name} in the Nx project graph ${file} is no object`
      );
    if ("test" in data.targets && (found === null || root.length > found.root.length))
      found = { name, root, workspace };
  }
  return found;
}
var shellWord = (word) => /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
function literalPath(path) {
  const glob = path.search(/[*?[{]/);
  return glob === -1 ? path : dirname(`${path.slice(0, glob)}x`);
}
function bareNodeTest(call, moves) {
  if (call.place.kind !== "local") return void 0;
  const run = nodeTestRun(call);
  if (run === null) return void 0;
  const cwd = commandCwd(call) ?? assumedFolder(call, moves);
  const projects = /* @__PURE__ */ new Map();
  for (const path of run.paths.length > 0 ? run.paths : ["."]) {
    if (!isAbsolute(path) && cwd === null) continue;
    const project = nxTestProject(within(cwd, literalPath(path)));
    if (project === null) continue;
    const entry = projects.get(project.name) ?? { project, files: [] };
    const file = relative(
      join(project.workspace, project.root),
      within(cwd, path)
    );
    if (file !== "") entry.files.push(file);
    projects.set(project.name, entry);
  }
  if (projects.size === 0) return void 0;
  const commands = [...projects.values()].map(({ project, files }) => {
    const args = [...files.map(shellWord), ...run.filters];
    return `\`npx nx run ${project.name}:test${args.length > 0 ? ` -- ${args.join(" ")}` : ""}\``;
  });
  const roots = [...projects.values()].map(({ project }) => `${project.name} (${project.root})`).join(" and ");
  return `Blocked: this node --test runs the tests of the Nx project ${roots} bare, which skips the build of its dependencies and the project's own test flags. Run ${commands.join(" and ")}: the target runs node --test in the project's folder and passes the words after -- to it, so test files go there relative to that folder, with filters such as --test-name-pattern. To prove a test against a mutant, use write-test's mutate.mjs. A test file in no Nx project, such as a probe in a scratch folder, may run bare.`;
}
var FOLDER_CHECKS = [
  closeCheckFiltered,
  nodeModulesSymlink,
  unreleasedPackage,
  backupOfTrackedFile
];
function pipelineText({ script, stmt, path }) {
  let pipeline = stmt;
  for (const frame of path.toReversed()) {
    if (frame.kind !== "binary" || !isPipe(frame.cmd)) break;
    pipeline = frame.cmd;
  }
  return pipeline === stmt ? statementText(script, stmt) : spelled(script, pipeline);
}
function folderCheck(call, cwd) {
  let unknown;
  for (const check of FOLDER_CHECKS) {
    try {
      const reason = check(call, cwd);
      if (reason !== void 0) return reason;
    } catch (error) {
      if (!(error instanceof UnknownFolder)) throw error;
      unknown ??= error;
    }
  }
  return unknown;
}
function folderRefusal(call, moves) {
  const verdict = folderCheck(call, commandCwd(call));
  if (typeof verdict === "string") return verdict;
  const cd = untestedCd(call, moves);
  if (cd !== null) {
    const reason = folderCheck(call, cd.folder);
    return reason === void 0 ? void 0 : `${reason} ${cd.hint}`;
  }
  if (verdict === void 0 || call.place.kind !== "local") return void 0;
  const command = pipelineText(call);
  return `Blocked: the shell guard cannot tell which folder this runs in (a cd to one of two folders, or to a value it cannot know), and it needs the folder to read ${verdict.path}: ${command}; run it in one known folder (\`cd <folder> && ${command}\`), or write ${verdict.path} as an absolute path.`;
}
function sourceAfterUntestedCd(item, moves) {
  const { by } = item;
  const [file] = by.args;
  if (by.name !== "." && by.name !== "source" || file?.kind !== "known" || file.value.startsWith("/"))
    return null;
  return untestedCd(by, moves)?.hint ?? null;
}
function unreadable(error, dialect) {
  const start = "Blocked: the shell guard cannot read this command";
  if (!(error instanceof ShellSyntaxError))
    return `${start} (${Error.isError(error) ? `${error.name}: ${error.message}` : String(error)}); split it or quote it.`;
  if (dialect === "bash" && error.variant === "bash" && readsAsZsh(error.text))
    return `${start}: it is zsh syntax, but bash runs it.`;
  return `${start} (line ${error.line}:${error.column}: ${error.reason}); split it or quote it.`;
}
function readsAsZsh(text) {
  try {
    shell.parse(text, "zsh");
    return true;
  } catch (error) {
    if (error instanceof ShellSyntaxError) return false;
    throw error;
  }
}
function runnerText({ script, stmt, path }) {
  const frame = path.at(-1);
  return frame?.kind === "binary" && frame.side === "y" && isPipe(frame.cmd) ? spelled(script, frame.cmd) : statementText(script, stmt);
}
function unwalked(item) {
  if (item.kind === "unknown-program") {
    const command = statementText(item.script, item.stmt);
    return /[$`]/.test(item.program.text) ? `Blocked: the shell guard cannot tell which program this runs (its name comes from a value the guard cannot know): ${command}; write the program name out.` : `Blocked: the shell guard cannot tell which program this runs (brace expansion, a glob or a split by an IFS the command sets could change its name): ${command}; write the program name out.`;
  }
  const by = runnerText(item.by);
  switch (item.reason) {
    case "depth":
      return `Blocked: the shell guard cannot read a script this command runs (it is nested more than 4 shells deep): ${by}; write the command out.`;
    case "unknown-text":
      return `Blocked: the shell guard cannot read a script this command runs (its text depends on a value the guard cannot know): ${by}; write the command out.`;
    case "unknown-option":
      return `Blocked: the shell guard cannot tell which command this runs (a wrapper option it does not know, or a value that is not quoted or may be an option): ${by}; drop the option; quote the value (env A="$x" ls), with -- before it where the wrapper still reads options (timeout -- "$T" ls); or write the command out.`;
    case "npm-environment":
      return `Blocked: the shell guard cannot tell which command this runs (its environment may set a config key of the package runner: npm's script-shell or node-options, pnpm's node-options): ${by}; run it in a command of its own.`;
    case "unread-shell":
      return `Blocked: the shell guard cannot read a script this command runs (${item.by.name} is a shell whose language it does not read): ${by}; write the command out.`;
  }
}
async function shellTrap({
  command,
  tool,
  cwd,
  dialect
}) {
  const items = [];
  let failure = null;
  try {
    for await (const item of walkLine(command, dialect, cwd)) items.push(item);
  } catch (error) {
    failure = { error };
  }
  const commands = /* @__PURE__ */ new Map();
  for (const item of items)
    if (item.kind === "program")
      commands.set(item.stmt, [...commands.get(item.stmt) ?? [], item]);
  const pipefail = /* @__PURE__ */ new Set();
  const chosen = /* @__PURE__ */ new Map();
  const moves = /* @__PURE__ */ new Map();
  const scripts = [];
  let unread = null;
  let unreadHint = null;
  let runner = null;
  let bare;
  for (const item of items) {
    if (item.kind === "script") {
      scripts.push(item);
      if (runner !== null && item.depth === runner.script.depth + 1 && startsWithPipefail(runner))
        pipefail.add(item);
    } else if (item.kind === "program") {
      runner = item;
      const call = { ...item, commands };
      const reason = sedInPlace(call) ?? folderRefusal(call, moves.get(call.script) ?? []) ?? // Before the watcher, so a pgrep that feeds kill gets the kill's refusal.
      killByPattern(call, chosen) ?? pgrepWatcher(call) ?? (tool === "Bash" ? zukhrufReleaseWait(call) ?? hiddenFailure(call, pipefail) : void 0) ?? fastWatch(call) ?? // Last, so a more specific refusal of the same call speaks first.
      killTimeoutAroundRunner(call);
      if (reason !== void 0) return reason;
      bare ??= bareNodeTest(call, moves.get(call.script) ?? []);
      if (FOLDER_MOVES.has(item.name))
        moves.set(item.script, [...moves.get(item.script) ?? [], item]);
    } else if (unread === null) {
      unread = item;
      if (item.kind === "unwalked")
        unreadHint = sourceAfterUntestedCd(
          item,
          moves.get(item.by.script) ?? []
        );
    }
  }
  if (unread === null && failure !== null)
    return unreadable(failure.error, dialect);
  for (const script of scripts.filter(isOwnText)) {
    const reason = trap(script);
    if (reason !== null) return reason;
  }
  if (bare !== void 0) return bare;
  if (unread === null) return null;
  return unreadHint === null ? unwalked(unread) : `${unwalked(unread)} ${unreadHint}`;
}
export {
  shellTrap
};
