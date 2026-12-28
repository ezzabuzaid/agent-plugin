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

// Negative when the position `a` is before `b`, zero when they are the same.
const compare = (a, b) => a.line - b.line || a.character - b.character;

const isWithin = (inner, outer) =>
  compare(inner.start, outer.start) >= 0 && compare(inner.end, outer.end) <= 0;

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

/**
 * An ENTRYPOINT or a CMD, with the SHELL that is set above it: Docker puts the words of that shell
 * into the image with it, so a later SHELL does not change it.
 *
 * @typedef {{ instruction: import('dockerfile-ast').Instruction, shell: string[] }} Startup
 */

// What the instructions of a stage have set so far. A stage made from an earlier stage of the file
// starts with what that one ends with.
const startStage = (name, base) => ({
  name,
  env: new Map(base?.env),
  shell: base?.shell ?? ['/bin/sh', '-c'],
  /** @type {Startup | null} */
  entrypoint: base?.entrypoint ?? null,
  /** @type {Startup | null} */
  command: base?.command ?? null,
  // The CMD that the stage has from the one it is made from.
  /** @type {Startup | null} */
  inherited: base?.command ?? null,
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

  // The text of an instruction's arguments as Docker gives it to the shell, each byte in its place.
  function shellInput(range) {
    const commentLines = new Set(
      comments
        .filter((comment) => isWithin(comment, range))
        .map((comment) => comment.start.line - range.start.line),
    );
    return continued(positions.slice(range), escape, commentLines);
  }

  // The words of an instruction's exec form, a JSON list of strings; null for its shell form, which
  // is any other text.
  function execWords(instruction) {
    const range = instruction.getArgumentsRange();
    if (!range) return null;
    let words;
    try {
      words = JSON.parse(shellInput(range).replaceAll('\\\n', ''));
    } catch (error) {
      if (error instanceof SyntaxError) return null;
      throw error;
    }
    return Array.isArray(words) &&
      words.every((word) => typeof word === 'string')
      ? words
      : null;
  }
  const firstLine = (instruction) => instruction.getRange().start.line + 1;

  const execRows = (words, instructions, common, env) =>
    reader.rows(
      argvText({
        words,
        written: instructions
          .map((instruction) => positions.slice(instruction.getRange()))
          .join('\n'),
        line: firstLine(instructions[0]),
        // Docker fills nothing in here: `$X` reaches the program as it is.
        isGiven: () => true,
      }),
      { common, env },
    );

  async function shellRows(instruction, common, { env, shell: shellWords }) {
    const range = instruction.getArgumentsRange();
    if (!range) return [];
    let written = positions.slice(range);
    let first = range.start.line;
    let shell = basename(shellWords[0]);
    const [heredoc] = instruction.getHeredocs?.() ?? [];
    let input = written;
    if (!heredoc) input = shellInput(range);
    else if (
      written.split('\n')[0].trim() === positions.slice(heredoc.getStartRange())
    ) {
      // `RUN <<EOF` with no command: the here-document is the script, in the shell or in the
      // program of its own shebang.
      const content = heredoc.getContentRange();
      if (!content) return [];
      written = positions.slice(content);
      input = written;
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
        text: input,
        variant,
        lineOf: (index) => first + index + 1,
      }),
      { common, env: [...env.values()] },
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
    const child = startStage(stage.name, stage);
    for (const trigger of stage.triggers) await apply(child, trigger);
    // It starts what this stage starts, unless a trigger says otherwise.
    if (
      child.entrypoint === stage.entrypoint &&
      child.command === stage.command
    ) {
      child.entrypoint = null;
      child.command = null;
    }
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
    const startupShellRows = ({ instruction, shell }) =>
      shellRows(instruction, common, { env: stage.env, shell });
    const program = entrypoint && execWords(entrypoint.instruction);
    // A shell-form ENTRYPOINT ignores CMD, and one with no words resets it.
    if (entrypoint && !program) {
      rows.push(...(await startupShellRows(entrypoint)));
      return;
    }
    const words = command && execWords(command.instruction);
    if (command && !words && !program?.length) {
      rows.push(...(await startupShellRows(command)));
      return;
    }
    const instructions = [entrypoint, command]
      .filter((startup) => startup !== null)
      .map(({ instruction }) => instruction);
    const all = [
      ...(program ?? []),
      ...(words ??
        (command
          ? [...command.shell, command.instruction.getArgumentsContent()]
          : [])),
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
      if (words?.length) stage.shell = words;
    } else if (keyword === 'ENTRYPOINT') {
      stage.entrypoint = { instruction, shell: stage.shell };
      // "If CMD is defined from the base image, setting ENTRYPOINT will reset CMD to an empty value"
      // (docs.docker.com/reference/dockerfile, "Understand how CMD and ENTRYPOINT interact"). A CMD
      // of the stage itself stays.
      if (stage.command === stage.inherited) stage.command = null;
    } else if (keyword === 'CMD')
      stage.command = { instruction, shell: stage.shell };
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
  // The stages that a later FROM can name; Docker does not look at the case of a name.
  /** @type {Map<string, ReturnType<typeof startStage>>} */
  const named = new Map();
  for (const instruction of dockerfile.getInstructions()) {
    if (instruction.getKeyword() === 'FROM') {
      if (stage) await endStage(stage);
      const from = /** @type {import('dockerfile-ast').From} */ (instruction);
      const name = from.getBuildStage();
      stage = startStage(
        name ?? String(stages),
        named.get(from.getImage()?.toLowerCase() ?? ''),
      );
      if (name) named.set(name.toLowerCase(), stage);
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
