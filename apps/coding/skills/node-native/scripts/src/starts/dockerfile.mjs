// The RUN, ENTRYPOINT, CMD and HEALTHCHECK instructions of a Dockerfile, also behind ONBUILD.
import { basename } from 'node:path';

import { DockerfileParser } from 'dockerfile-ast';

import { argvText, shellText } from './commands.mjs';
import { findVariant, refuseShell } from './shell-files.mjs';

// The offsets of a text by dockerfile-ast's zero-based lines and characters.
class Positions {
  #text;
  #starts = [0];

  constructor(text) {
    this.#text = text;
    for (const { index } of text.matchAll(/\n/g)) this.#starts.push(index + 1);
  }

  slice({ start, end }) {
    return this.#text.slice(this.#offset(start), this.#offset(end));
  }

  #offset({ line, character }) {
    return this.#starts[line] + character;
  }
}

const isWithin = (inner, outer) =>
  (inner.start.line > outer.start.line ||
    (inner.start.line === outer.start.line &&
      inner.start.character >= outer.start.character)) &&
  (inner.end.line < outer.end.line ||
    (inner.end.line === outer.end.line &&
      inner.end.character <= outer.end.character));

// The text that Docker gives the shell, each byte in its place: Docker drops the comment lines
// and the empty lines of a continued instruction, and takes blanks after the escape character.
function continued(text, escape, commentLines) {
  const joined = text.replace(
    new RegExp(`${RegExp.escape(escape)}([ \\t]*)(\\r?)\\n`, 'g'),
    (_match, blanks, carriage) => `${blanks}${carriage && ' '}\\\n`,
  );
  return joined
    .split('\n')
    .map((line, index, lines) =>
      index > 0 &&
      index < lines.length - 1 &&
      (line.trim() === '' || commentLines.has(index))
        ? `${' '.repeat(Buffer.byteLength(line))} `
        : line + (index < lines.length - 1 ? '\n' : ''),
    )
    .join('');
}

// What the instructions of a stage have set so far.
const startStage = (name) => ({
  name,
  env: new Map(),
  shell: 'sh',
  shellWords: ['/bin/sh', '-c'],
  /** @type {import('dockerfile-ast').Instruction | null} */
  entrypoint: null,
  /** @type {import('dockerfile-ast').Instruction | null} */
  command: null,
  // The CMD of the HEALTHCHECK.
  /** @type {import('dockerfile-ast').Instruction | null} */
  healthcheck: null,
  // The instructions behind ONBUILD, which run in the build of an image that is made from this one.
  /** @type {import('dockerfile-ast').Instruction[]} */
  triggers: [],
});

export async function dockerfileRows(context, file, text) {
  const { reader, unread } = context;
  const dockerfile = DockerfileParser.parse(text);
  const positions = new Positions(text);
  const escape = dockerfile.getEscapeCharacter();
  const comments = dockerfile
    .getComments()
    .map((comment) => comment.getRange());
  const rows = [];

  // The words of an instruction's exec form (a JSON array); null for its shell form, which Docker
  // also takes for an array that is not JSON.
  const execWords = (instruction) =>
    instruction.getOpeningBracket() && instruction.getClosingBracket()
      ? instruction.getJSONStrings().map((word) => word.getJSONValue())
      : null;
  const firstLine = (instruction) => instruction.getRange().start.line + 1;

  const execRows = (words, instructions, common, env) =>
    reader.rows(
      argvText({
        words: words.map((word) => ({ text: word, unknown: false })),
        written: instructions
          .map((instruction) => positions.slice(instruction.getRange()))
          .join('\n'),
        line: firstLine(instructions[0]),
      }),
      { common, env },
    );

  async function shellRows(instruction, common, stage) {
    const range = instruction.getArgumentsRange();
    if (!range) return [];
    let written = positions.slice(range);
    let first = range.start.line;
    let { shell } = stage;
    const [heredoc] = instruction.getHeredocs?.() ?? [];
    let shellInput = written;
    if (!heredoc) {
      const commentLines = new Set(
        comments
          .filter((comment) => isWithin(comment, range))
          .map((comment) => comment.start.line - range.start.line),
      );
      shellInput = continued(written, escape, commentLines);
    } else if (
      written.split('\n')[0].trim() === positions.slice(heredoc.getStartRange())
    ) {
      // `RUN <<EOF` with no command: the here-document is the script, in the shell or in the
      // program of its own shebang.
      const content = heredoc.getContentRange();
      if (!content) return [];
      written = positions.slice(content);
      shellInput = written;
      first = content.start.line;
      if (written.startsWith('#!'))
        shell = await reader.readProgram(written.slice(2).split('\n')[0]);
    }
    const variant = findVariant(shell);
    if (!variant)
      return [
        unread({
          ...common,
          line: firstLine(instruction),
          command: positions.slice(instruction.getRange()),
          reason: refuseShell(shell),
        }),
      ];
    return reader.rows(
      shellText({
        written,
        text: shellInput,
        variant,
        lineOf: (index) => first + index + 1,
      }),
      { common, env: [...stage.env.values()] },
    );
  }

  // What follows HEALTHCHECK's options is a CMD instruction of its own, which dockerfile-ast reads
  // only at the start of a line: the text before it goes, and each character keeps its place.
  function readCheck(instruction) {
    const { start } = instruction.getSubcommand().getRange();
    const { end } = instruction.getRange();
    const [command] = DockerfileParser.parse(
      `# escape=${escape}${'\n'.repeat(start.line)}${' '.repeat(start.character)}${positions.slice({ start, end })}`,
    ).getInstructions();
    return command;
  }

  async function endStage(stage) {
    if (stage.healthcheck)
      rows.push(
        ...(await commandRows(stage.healthcheck, stage, {
          file,
          form: 'dockerfile-healthcheck',
          name: stage.name,
        })),
      );
    await joinedRows(stage);
    if (stage.triggers.length === 0) return;
    // The other image starts from all that this stage has set.
    const child = {
      ...startStage(stage.name),
      env: new Map(stage.env),
      shell: stage.shell,
      shellWords: stage.shellWords,
      entrypoint: stage.entrypoint,
    };
    for (const trigger of stage.triggers) await apply(child, trigger);
    // It starts what this stage starts, unless a trigger says otherwise.
    if (child.entrypoint === stage.entrypoint && !child.command)
      child.entrypoint = null;
    await endStage(child);
  }

  // An instruction in either form, exec or shell, that nothing is joined to.
  async function commandRows(instruction, stage, common) {
    const words = execWords(instruction);
    if (words === null) return shellRows(instruction, common, stage);
    return words.length === 0
      ? []
      : execRows(words, [instruction], common, [...stage.env.values()]);
  }

  async function joinedRows(stage) {
    const { entrypoint, command } = stage;
    const common = { file, form: 'dockerfile', name: stage.name };
    if (!entrypoint && !command) return;
    const env = [...stage.env.values()];
    const program = entrypoint && execWords(entrypoint);
    // A shell-form ENTRYPOINT ignores CMD, and one with no words resets it.
    if (entrypoint && !program) {
      rows.push(...(await shellRows(entrypoint, common, stage)));
      return;
    }
    const words = command && execWords(command);
    if (command && !words && !program?.length) {
      rows.push(...(await shellRows(command, common, stage)));
      return;
    }
    const instructions = [entrypoint, command].filter(Boolean);
    const all = [
      ...(program ?? []),
      ...(words ??
        (command ? [...stage.shellWords, command.getArgumentsContent()] : [])),
    ].filter((word) => word !== null);
    if (all.length > 0)
      rows.push(...(await execRows(all, instructions, common, env)));
  }

  // Brings one instruction into the stage.
  async function apply(stage, instruction) {
    const keyword = instruction.getKeyword();
    if (keyword === 'ENV') {
      const env = /** @type {import('dockerfile-ast').Env} */ (instruction);
      const variables = env
        .getVariables()
        .map((variable) => variable.getRange());
      for (const property of env.getProperties())
        stage.env.set(property.getName(), {
          name: property.getName(),
          value: variables.some((range) => isWithin(range, property.getRange()))
            ? null
            : property.getValue(),
          from: 'dockerfile',
        });
    } else if (keyword === 'SHELL') {
      const words = execWords(instruction);
      if (words?.length) {
        stage.shell = basename(words[0]);
        stage.shellWords = words;
      }
    } else if (keyword === 'ENTRYPOINT') stage.entrypoint = instruction;
    else if (keyword === 'CMD') stage.command = instruction;
    else if (keyword === 'RUN')
      rows.push(
        ...(await commandRows(instruction, stage, {
          file,
          form: 'dockerfile-run',
          name: stage.name,
        })),
      );
    else if (keyword === 'HEALTHCHECK') {
      const kind = instruction.getSubcommand()?.getValue().toUpperCase();
      stage.healthcheck = kind === 'CMD' ? readCheck(instruction) : null;
      if (kind !== 'CMD' && kind !== 'NONE')
        rows.push(
          unread({
            file,
            form: 'dockerfile-healthcheck',
            name: stage.name,
            line: firstLine(instruction),
            command: positions.slice(instruction.getRange()),
            reason: 'the HEALTHCHECK has no CMD',
          }),
        );
    } else if (keyword === 'ONBUILD') {
      const trigger = /** @type {import('dockerfile-ast').Onbuild} */ (
        instruction
      ).getTriggerInstruction();
      if (trigger) stage.triggers.push(trigger);
    }
  }

  /** @type {ReturnType<typeof startStage> | null} */
  let stage = null;
  let stages = 0;
  for (const instruction of dockerfile.getInstructions()) {
    if (instruction.getKeyword() === 'FROM') {
      if (stage) await endStage(stage);
      const from = /** @type {import('dockerfile-ast').From} */ (instruction);
      stage = startStage(from.getBuildStage() ?? String(stages));
      stages++;
    } else if (stage) await apply(stage, instruction);
  }
  if (stage) await endStage(stage);
  else
    rows.push(
      unread({
        file,
        form: 'dockerfile',
        line: 1,
        reason: 'the file has no FROM instruction',
      }),
    );
  return rows;
}
