// The hook's one reader of shell text: @zukhruf/shell's walk, on one parser, for the shell
// checks (shell-traps.ts) and the git guard (block-git-mutation.ts). It also holds what both
// read of a command the walk reached: its words, its folder, and the `cd X;` before it whose
// failure would leave it in the old folder.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';

import {
  type Environment,
  type ProgramCommand,
  type Reached,
  type Script,
  ShellParser,
  type ShellVariant,
  type Word,
} from '@zukhruf/shell';
import { BinCmdOperator, type BinaryCmd, type Stmt } from 'sh-syntax/sync';

import { wasm } from './sh-wasm.ts';

// Node has the WebAssembly global, but neither @types/node nor the ESNext lib declare its
// functions (the DOM lib does), so the one this file calls is declared here.
declare global {
  namespace WebAssembly {
    function compile(bytes: Uint8Array): Promise<Module>;
  }
}

// The hook's one parser, from the main.wasm that sh-wasm.ts reads (the copy beside the
// bundle, in the bundle). After a failure that breaks its Go runtime it starts a new one
// from this module, so it never looks for the package sh-syntax.
export const shell = new ShellParser(await WebAssembly.compile(wasm()));

// The Bash tool's shell starts from the environment the hook gets, so the walk starts from
// it too, and a name it does not hold is unset. PWD is the hook's own folder, and bash
// sets PWD to the folder it starts in, so it is left out: the walk gives $PWD from the
// command's folder and each cd. HOME is the user's home, which `~` reads.
const HOOK_ENVIRONMENT: Environment = {
  variables: new Map([
    ...Object.entries(process.env).flatMap(([name, value]) =>
      value === undefined || name === 'PWD'
        ? []
        : [[name, { kind: 'set', value }] as const],
    ),
    ['HOME', { kind: 'set', value: homedir() }],
  ]),
  rest: 'unset',
};

// Each item of a text's walk, from the folder `cwd` (null when the hook does not know it).
// The walk reads the files that `source` and `.` name, and a nested shell's startup files,
// as the agent's shell would. A text the parser cannot read throws ShellSyntaxError.
export const walkLine = (
  text: string,
  variant: ShellVariant,
  cwd: string | null,
): AsyncGenerator<Reached, void, undefined> =>
  shell.parse(text, variant).walk({
    cwd,
    environment: HOOK_ENVIRONMENT,
    read: (path) => readFileSync(path, 'utf8'),
  });

// A word's value when the walk knows it, else the word with its expansions as written.
export const wordText = (word: Word) =>
  word.kind === 'known' ? word.value : word.text;

// The words from the program on: the walk takes off the wrappers in front (sudo, env,
// timeout, npx…). A program word an unseen layer may shadow (mayBeShadowed) is read as the
// program it names (ADR 0014 of @zukhruf/shell): the checks judge what the words say.
export const texts = (command: ProgramCommand) => [
  command.program.value,
  ...command.args.map(wordText),
];

// The folder a command runs in; null when the walk does not know it, or on another machine.
export const commandCwd = (command: ProgramCommand) =>
  command.place.kind === 'local' ? command.place.cwd : null;

export const isPipe = (cmd: BinaryCmd) =>
  cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll;
export const isAndOr = (cmd: BinaryCmd) =>
  cmd.op === BinCmdOperator.AndStmt || cmd.op === BinCmdOperator.OrStmt;

// The text of a node of a script, as the script spells it: node offsets count the UTF-8
// bytes of the script's text.
export const spelled = (script: Script, node: { start: number; end: number }) =>
  Buffer.from(script.text).subarray(node.start, node.end).toString();

// A statement as the script spells it, without the `;` that ends it: the refusal's own `;`
// follows it.
export const statementText = (script: Script, stmt: Stmt) =>
  spelled(script, stmt).replace(/\s*;$/, '');

// ---- the folder after an untested cd ---------------------------------------------

// The commands that move a script's folder.
export const FOLDER_MOVES = new Set(['cd', 'pushd', 'popd']);

// The statement of a `cd` whose failure still lets the shell run the call in the old folder;
// null when the cd is not such. The statement comes before the call's in a list (`cd X;
// cmd`, `cd X` and a newline), and the cd stands in it through `&&` and `||` sides only (`cd
// X && a; cmd`, `cd X || echo no; cmd`): a failed cd skips the rest of its chain, not the
// statements after it. A cd on the right of a `||` (`a || cd X; cmd`) runs only when `a`
// fails, so the call runs in the old folder also when no cd fails.
function untestedStatement(
  cd: ProgramCommand,
  call: ProgramCommand,
): Stmt | null {
  const at = cd.path.findLastIndex(
    (frame) =>
      frame.kind === 'list' &&
      call.path.some(
        (outer) =>
          outer.kind === 'list' &&
          outer.list === frame.list &&
          outer.index > frame.index,
      ),
  );
  const statement = cd.path[at];
  const sides = cd.path.slice(at + 1);
  const side = sides.at(-1);
  if (
    statement?.kind !== 'list' ||
    !sides.every((frame) => frame.kind === 'binary' && isAndOr(frame.cmd)) ||
    (side?.kind === 'binary' &&
      side.side === 'y' &&
      side.cmd.op === BinCmdOperator.OrStmt)
  )
    return null;
  return statement.list[statement.index] ?? null;
}

// #8849: bash runs the command after `cd X;` (or `cd X` and a newline) in the old folder
// when the cd fails, so the walk does not know its folder. When the script's last move of
// its folder (of `moves`, in the order the walk met them) is such a `cd X`, this gives X,
// the folder of a cd that works, from the walk's folder at the cd: a check reads the call
// there, and a refusal that holds in X ends with `hint`. Moves joined by `&&` before the cd
// in its statement (`cd A && mkdir -p d && cd d; cmd`) give that folder step by step
// (#9131); beside a `||` (`cd A || true && cd b`) the walk does not know it. Null when the
// command's folder is known or the cd is not such.
export function untestedCd(
  command: ProgramCommand,
  moves: readonly ProgramCommand[],
): { readonly folder: string; readonly hint: string } | null {
  const move = moves.at(-1);
  if (
    move?.name !== 'cd' ||
    command.place.kind !== 'local' ||
    command.place.cwd !== null
  )
    return null;
  const from = commandCwd(move);
  const [operand, ...more] = move.args;
  if (
    from === null ||
    operand?.kind !== 'known' ||
    operand.value.startsWith('-') ||
    more.length > 0
  )
    return null;
  const statement = untestedStatement(move, command);
  return (
    statement && {
      folder: resolve(from, operand.value),
      hint: cdHint(move, statement),
    }
  );
}

// The end of a refusal of a command that runs after an untested `cd X`. It asks for
// ShellCheck's SC2164 form (#9143, Ezz 2026-12-17): `|| exit` right after the cd ends the
// script when the statement up to the cd fails (the cd, or a step before it that skips the
// cd), and otherwise leaves the statement's value as it was, so its other steps and the
// statements after it run as the script has them, and the walk reads the call in X. When
// steps follow the cd in its statement, the hint names the statement as it then reads, unless
// they span lines (a heredoc's body), which the hint would copy whole.
function cdHint(cd: ProgramCommand, statement: Stmt): string {
  const { script } = cd;
  const move = spelled(script, {
    start: statement.start,
    end: cd.stmt.end,
  }).replace(/\s*;$/, '');
  const rest = spelled(script, {
    start: cd.stmt.end,
    end: statement.end,
  }).replace(/\s*;$/, '');
  const tested = `${move} || exit`;
  const reads =
    rest === '' || rest.includes('\n')
      ? ''
      : `, so the statement reads \`${tested}${rest}\``;
  return `Bash runs it in the old folder when \`${move}\` fails, as a \`;\` or a newline comes between them: write \`${tested}\` in place of \`${move}\`${reads}.`;
}
