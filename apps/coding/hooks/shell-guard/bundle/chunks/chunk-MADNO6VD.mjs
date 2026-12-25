// Built from block-git-mutation.ts by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  ShellSyntaxError
} from "./chunk-5M35O5PD.mjs";
import {
  BinCmdOperator
} from "./chunk-TE27HRC3.mjs";

// ../../../../node_modules/@agent-plugin/shell-traps/src/shell-walk.ts
import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
var ShellWalk = class {
  #parser;
  #environment;
  constructor(parser, environment) {
    this.#parser = parser;
    this.#environment = environment;
  }
  // Each item of a text's walk, from the folder `cwd` (null when the host does not know it).
  // The walk reads the files that `source` and `.` name, and a nested shell's startup files,
  // as the agent's shell would. A text the parser cannot read throws ShellSyntaxError.
  line(text, variant, cwd) {
    return this.#parser.parse(text, variant).walk({
      cwd,
      environment: this.#environment,
      read: (path) => readFileSync(path, "utf8")
    });
  }
  // Whether the text is in the variant's syntax.
  parses(text, variant) {
    try {
      this.#parser.parse(text, variant);
      return true;
    } catch (error) {
      if (error instanceof ShellSyntaxError) return false;
      throw error;
    }
  }
};
var wordText = (word) => word.kind === "known" ? word.value : word.text;
var texts = (command) => [
  command.program.value,
  ...command.args.map(wordText)
];
var commandCwd = (command) => command.place.kind === "local" ? command.place.cwd : null;
var isPipe = (cmd) => cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll;
var isAndOr = (cmd) => cmd.op === BinCmdOperator.AndStmt || cmd.op === BinCmdOperator.OrStmt;
var spelled = (script, node) => Buffer.from(script.text).subarray(node.start, node.end).toString();
var statementText = (script, stmt) => spelled(script, stmt).replace(/\s*;$/, "");
var FOLDER_MOVES = /* @__PURE__ */ new Set(["cd", "pushd", "popd"]);
function untestedStatement(cd, call) {
  const at = cd.path.findLastIndex(
    (frame) => frame.kind === "list" && call.path.some(
      (outer) => outer.kind === "list" && outer.list === frame.list && outer.index > frame.index
    )
  );
  const statement = cd.path[at];
  const sides = cd.path.slice(at + 1);
  const side = sides.at(-1);
  if (statement?.kind !== "list" || !sides.every((frame) => frame.kind === "binary" && isAndOr(frame.cmd)) || side?.kind === "binary" && side.side === "y" && side.cmd.op === BinCmdOperator.OrStmt)
    return null;
  return statement.list[statement.index] ?? null;
}
function untestedCd(command, moves) {
  const move = moves.at(-1);
  if (move?.name !== "cd" || command.place.kind !== "local" || command.place.cwd !== null)
    return null;
  const from = commandCwd(move);
  const [operand, ...more] = move.args;
  if (from === null || operand?.kind !== "known" || operand.value.startsWith("-") || more.length > 0)
    return null;
  const statement = untestedStatement(move, command);
  return statement && {
    folder: resolve(from, operand.value),
    hint: cdHint(move, statement)
  };
}
function sameShell(move, later) {
  for (let shell = later.executionEnvironment; shell !== null; shell = shell.parent)
    if (shell === move.executionEnvironment) return true;
  return false;
}
var sameFrame = (a, b) => a.kind === "list" ? b.kind === "list" && a.list === b.list && a.index === b.index : b.kind === "binary" && a.cmd === b.cmd && a.side === b.side;
function chainedAfter(cd, later) {
  const at = cd.path.findIndex(
    (frame, index) => later.path[index] === void 0 || !sameFrame(frame, later.path[index])
  );
  const split = cd.path[at];
  const other = later.path[at];
  return split?.kind === "binary" && split.side === "x" && split.cmd.op === BinCmdOperator.AndStmt && other?.kind === "binary" && other.cmd === split.cmd && cd.path.slice(at + 1).every(
    (frame) => frame.kind === "binary" && frame.cmd.op === BinCmdOperator.AndStmt
  );
}
function assumedFolder(command, moves) {
  const folders = [];
  let later = command;
  for (const move of moves.toReversed()) {
    const [operand, ...more] = move.args;
    if (move.name !== "cd" || operand?.kind !== "known" || operand.value.startsWith("-") || more.length > 0 || !sameShell(move, later) || untestedStatement(move, later) === null && !chainedAfter(move, later))
      return null;
    folders.unshift(operand.value);
    const from = commandCwd(move);
    if (from !== null || isAbsolute(operand.value))
      return resolve(from ?? "/", ...folders);
    later = move;
  }
  return null;
}
function cdHint(cd, statement) {
  const { script } = cd;
  const move = spelled(script, {
    start: statement.start,
    end: cd.stmt.end
  }).replace(/\s*;$/, "");
  const rest = spelled(script, {
    start: cd.stmt.end,
    end: statement.end
  }).replace(/\s*;$/, "");
  const tested = `${move} || exit`;
  const reads = rest === "" || rest.includes("\n") ? "" : `, so the statement reads \`${tested}${rest}\``;
  return `Bash runs it in the old folder when \`${move}\` fails, as a \`;\` or a newline comes between them: write \`${tested}\` in place of \`${move}\`${reads}.`;
}

export {
  ShellWalk,
  wordText,
  texts,
  commandCwd,
  isPipe,
  isAndOr,
  spelled,
  statementText,
  FOLDER_MOVES,
  untestedCd,
  assumedFolder
};
