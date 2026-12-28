// Turns the text of a start into rows: @zukhruf/shell walks the simple commands, and each one
// becomes a `node` or a `program` row; what the walk does not read becomes an `unread` row.
import { isAbsolute, relative } from 'node:path';

import { ShellParser, ShellSyntaxError } from '@zukhruf/shell';
import { BinCmdOperator } from 'sh-syntax/sync';

import {
  readNodeCommand,
  readOptions,
  splitNodeOptions,
} from './node-command.mjs';
import { wasm } from './sh-wasm.mjs';

// The text gives no environment, so every name is unknown. BASH_ENV and ENV name a file that a
// nested shell reads as it starts: no text of the repository sets them, and left unknown the walk
// adds an unread script to each `bash -c`, also where it reads the `-c` text.
const START = {
  variables: new Map([
    ['BASH_ENV', { kind: 'unset' }],
    ['ENV', { kind: 'unset' }],
  ]),
  rest: 'unknown',
};
// The variables that a shell sets by itself.
const SHELL_OWN = /^(?:PWD|OLDPWD|SHLVL|_|BASH_FUNC_.*)$/;
// A GitHub expression, whose strings (`'…'`) may hold `}}`.
const EXPRESSION = /\$\{\{(?:'[^']*'|[^'])*?\}\}/g;

export const hasExpression = (text) => text.search(EXPRESSION) !== -1;

// Node has this global, but neither @types/node nor the ESNext lib declare its functions (the DOM
// lib does), and a JavaScript file cannot declare a global.
const { WebAssembly } =
  /** @type {{ WebAssembly: { compile(bytes: Uint8Array): Promise<ConstructorParameters<typeof ShellParser>[0]> } }} */ (
    /** @type {unknown} */ (globalThis)
  );

const quote = (word) => `'${word.replaceAll("'", String.raw`'\''`)}'`;

const isPipe = (cmd) =>
  cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll;

const count = (text, char) => text.split(char).length - 1;

// The place of the nth (from 0) underscore of a text.
function nthUnderscore(text, nth) {
  let at = text.indexOf('_');
  for (let seen = 0; seen < nth; seen++) at = text.indexOf('_', at + 1);
  return at;
}

/**
 * A shell text as the walk reads it. `text` is what the parser gets and `written` what the file
 * holds, byte for byte in the same places: each GitHub expression is underscores in `text`.
 */
class ShellText {
  #bytes;
  #written;
  #lineOf;
  #expressions;
  #isGiven;

  // `written` is the file's text and `text` the same text with only blanks changed (a
  // Dockerfile's comment lines). `isGiven` says whether the file's text gives a word's value.
  constructor({
    written,
    text = written,
    variant,
    lineOf,
    expressions = false,
    isGiven = () => true,
  }) {
    this.variant = variant;
    this.#written = Buffer.from(written);
    this.#lineOf = lineOf;
    this.#isGiven = isGiven;
    this.#expressions = expressions
      ? [...text.matchAll(EXPRESSION)].map((match) => ({
          start: Buffer.byteLength(text.slice(0, match.index)),
          length: Buffer.byteLength(match[0]),
          source: match[0],
        }))
      : [];
    this.text = expressions
      ? text.replace(EXPRESSION, (source) =>
          '_'.repeat(Buffer.byteLength(source)),
        )
      : text;
    this.#bytes = Buffer.from(this.text);
  }

  // The place in this text of a nested script's text, from the command that runs it on; null
  // when quotes or expansions make the script differ from its spelling here.
  locate(script, base, from) {
    for (const start of [Math.max(base, from), base]) {
      const at = this.#bytes.indexOf(script.text, start);
      if (at !== -1) return at;
    }
    return null;
  }

  line(offset) {
    return this.#lineOf(
      count(this.#written.subarray(0, offset).toString(), '\n'),
    );
  }

  command(script, base, stmt) {
    const [bytes, at] =
      base === null ? [Buffer.from(script.text), 0] : [this.#written, base];
    return bytes
      .subarray(at + stmt.start, at + stmt.end)
      .toString()
      .replace(/\s*;$/, '');
  }

  // The line that does not parse: the file's own, or that of the command whose script it is.
  broken(error, last) {
    if (error.text !== this.text)
      return { line: this.line(last), command: error.text };
    const at = error.line - 1;
    return {
      line: this.#lineOf(at),
      command: (this.#written.toString().split('\n')[at] ?? '').trim(),
    };
  }

  holdsExpression(value) {
    return this.#expressions.some(({ length }) =>
      value.includes('_'.repeat(length)),
    );
  }

  word(word, base) {
    const value = word.kind === 'known' ? word.value : word.text;
    if (!this.holdsExpression(value))
      return {
        text: value,
        unknown: word.kind === 'unknown' || !this.#isGiven(value),
      };
    if (base === null) return { text: word.text, unknown: true };
    // Quote removal keeps every underscore, so the nth one of the spelling is the nth one of the
    // word.
    const start = base + word.node.start;
    const end = base + word.node.end;
    let { text } = word;
    for (const expression of this.#expressions.toReversed()) {
      if (expression.start < start || expression.start >= end) continue;
      const before = this.#bytes.subarray(start, expression.start).toString();
      const at = nthUnderscore(text, count(before, '_'));
      text =
        text.slice(0, at) +
        expression.source +
        text.slice(at + expression.length);
    }
    return { text, unknown: true };
  }
}

/**
 * The words of a start that runs in no shell (a Dockerfile's exec form, a compose command). The
 * walk takes a text only, so each word is quoted: it reads back as the same word, and the walk
 * finds the wrappers and the scripts (`sh -c`) among them.
 */
class ArgvText {
  variant = 'posix';
  #words = new Map();
  #written;
  #line;

  constructor({ words, written, line }) {
    this.#written = written;
    this.#line = line;
    let at = 0;
    const quoted = [];
    for (const word of words) {
      this.#words.set(at, word);
      quoted.push(quote(word.text));
      at += Buffer.byteLength(quoted.at(-1)) + 1;
    }
    this.text = quoted.join(' ');
  }

  locate() {
    return null;
  }

  line() {
    return this.#line;
  }

  command(script, base, stmt) {
    return base === 0
      ? this.#written
      : Buffer.from(script.text).subarray(stmt.start, stmt.end).toString();
  }

  broken(error) {
    return { line: this.#line, command: error.text };
  }

  holdsExpression() {
    return false;
  }

  word(word, base) {
    const own = base === 0 ? this.#words.get(word.node.start) : undefined;
    if (own) return own;
    return word.kind === 'known'
      ? { text: word.value, unknown: false }
      : { text: word.text, unknown: true };
  }
}

export const shellText = (options) => new ShellText(options);
export const argvText = (options) => new ArgvText(options);

const UNWALKED = {
  depth: 'is nested deeper than the walk reads',
  'unknown-text': 'is not in the text',
  'unknown-option':
    'comes after an option or a word that the walk does not read',
  'npm-environment': 'is an option of npm that the walk does not read',
  'unread-shell': 'is in a shell language that no parser here reads',
};

export class CommandReader {
  #parser;
  #repo;
  #flags;
  #variables;

  constructor(parser, { repo, flags, variables }) {
    this.#parser = parser;
    this.#repo = repo;
    this.#flags = flags;
    this.#variables = variables;
  }

  static async load(options) {
    return new CommandReader(
      new ShellParser(await WebAssembly.compile(wasm())),
      options,
    );
  }

  #walk(text, variant, cwd) {
    return this.#parser.parse(text, variant).walk({ cwd, environment: START });
  }

  // The base name of the first program of a shell text, such as the `shell:` of a workflow step
  // or the interpreter of a shebang; null when the text names none.
  async readProgram(text) {
    try {
      for await (const item of this.#walk(text, 'posix', null))
        if (item.kind === 'program') return item.name;
    } catch (error) {
      if (!(error instanceof ShellSyntaxError)) throw error;
    }
    return null;
  }

  // The words of a string that no shell runs, split as a shell splits them (Compose reads its
  // strings with go-shellwords); null when the string is more than words.
  async splitWords(text) {
    for await (const item of this.#walk(text, 'posix', null)) {
      if (item.kind !== 'script') continue;
      const [stmt, ...more] = item.stmts;
      if (!stmt) return [];
      return more.length === 0 &&
        stmt.cmd?.type === 'CallExpr' &&
        stmt.cmd.assigns.length === 0 &&
        stmt.redirs.length === 0 &&
        !stmt.background &&
        !stmt.negated
        ? stmt.cmd.args.map((node) => item.word(node).text)
        : null;
    }
    return [];
  }

  /**
   * The rows of one start. `common` is what every row of it has (`file`, `form`, `name`), `env`
   * and `envFiles` what its file sets around the command, `cwd` the absolute folder it starts in
   * (null when not known), and `script` the file that the kernel passes to a shebang's program.
   */
  async rows(source, { common, env = [], envFiles = [], cwd = null, script }) {
    const rows = [];
    const seen = new Set();
    // Where the text of each script starts in the source; null when it is not spelled there.
    const bases = new Map();
    let last = 0;
    const unread = (command, line, reason) => {
      const key = JSON.stringify([line, command, reason]);
      if (seen.has(key)) return;
      seen.add(key);
      rows.push({ ...common, line, command, kind: 'unread', reason });
    };
    try {
      for await (const item of this.#walk(source.text, source.variant, cwd)) {
        if (item.kind === 'script') {
          const parent =
            'in' in item.source ? (bases.get(item.source.in) ?? null) : 0;
          bases.set(
            item,
            item.source.kind === 'line' || parent === null
              ? parent
              : source.locate(item, parent, last),
          );
          continue;
        }
        const command = item.kind === 'unwalked' ? item.by : item;
        const base = bases.get(command.script) ?? null;
        if (base !== null) last = base + command.stmt.start;
        const line = source.line(
          base === null ? last : base + command.program.node.start,
        );
        const spelled = source.command(command.script, base, command.stmt);
        if (item.kind === 'unwalked') {
          // The walk cannot tell what npm's own configuration adds; it did give the command
          // behind the runner, which has its row.
          if (item.reason === 'npm-environment' && command.wrappers.length > 0)
            continue;
          unread(
            spelled,
            line,
            `what ${command.name} runs ${UNWALKED[item.reason]} (${item.reason})`,
          );
          continue;
        }
        const program = source.word(command.program, base);
        if (program.unknown) {
          unread(
            spelled,
            line,
            'the program is a word whose value the text does not give',
          );
          continue;
        }
        const words = command.args.map((word) => source.word(word, base));
        if (script !== undefined) words.push({ text: script, unknown: false });
        const wrappers = command.wrappers.map((wrapper) => ({
          name: wrapper.name,
          words: wrapper.words.map((word) => source.word(word, base)),
        }));
        // A loop or a function called again reaches the same statement again.
        const key = JSON.stringify([line, spelled, program, wrappers, words]);
        if (seen.has(key)) continue;
        seen.add(key);
        const start = {
          ...common,
          line,
          command: spelled,
          cwd: this.#folder(command.place),
          wrappers: wrappers.map((wrapper) => ({
            name: wrapper.name,
            words: wrapper.words.map(({ text }) => text),
          })),
          env: this.#environment(command, env, source),
          envFiles: command.place.kind === 'local' ? envFiles : [],
          unknown: [
            ...new Set(
              [...wrappers.flatMap((wrapper) => wrapper.words), ...words]
                .filter(({ unknown }) => unknown)
                .map(({ text }) => text),
            ),
          ],
        };
        if (command.name !== 'node') {
          rows.push({
            ...start,
            kind: 'program',
            program: program.text,
            arguments: words.map(({ text }) => text),
          });
          continue;
        }
        const node = readNodeCommand(words, this.#flags, isFed(command));
        const inherited = this.#nodeOptions(start.env);
        rows.push({
          ...start,
          kind: 'node',
          flags: [...inherited.options, ...node.options],
          ...node.target,
          arguments: node.arguments,
          unknown: [
            ...new Set([
              ...start.unknown,
              ...(node.unsure === undefined ? [] : [node.unsure]),
            ]),
          ],
        });
        if (inherited.error) unread(spelled, line, inherited.error);
      }
    } catch (error) {
      if (!(error instanceof ShellSyntaxError)) throw error;
      const { line, command } = source.broken(error, last);
      unread(
        command,
        line,
        `not in the language of the shell: ${error.reason} (${error.variant})`,
      );
    }
    return rows;
  }

  // The folder relative to the repository, or absolute outside it.
  #folder(place) {
    if (place.kind !== 'local' || place.cwd === null) return null;
    const path = relative(this.#repo, place.cwd);
    if (path === '') return '.';
    return path.startsWith('..') || isAbsolute(path) ? place.cwd : path;
  }

  // The environment that the file sets around the command, under the one the command sets.
  #environment(command, outer, source) {
    const entries = new Map();
    const { place } = command;
    if (place.kind === 'remote')
      for (const { name, value } of command.assignments)
        entries.set(name, {
          value: value.kind === 'known' ? value.value : null,
          from: 'command',
        });
    else {
      if (place.environment.rest === 'unknown')
        for (const { name, value, from } of outer)
          entries.set(name, { value, from });
      for (const [name, held] of place.environment.variables) {
        if (SHELL_OWN.test(name) || held === START.variables.get(name))
          continue;
        entries.delete(name);
        if (held.kind !== 'unset')
          entries.set(name, {
            value:
              held.kind === 'set' && !source.holdsExpression(held.value)
                ? held.value
                : null,
            from: 'command',
          });
      }
    }
    return [...entries].map(([name, { value, from }]) => ({
      name,
      value,
      from,
      node: this.#variables.has(name),
    }));
  }

  #nodeOptions(env) {
    const value = env.find(({ name }) => name === 'NODE_OPTIONS')?.value;
    if (value == null) return { options: [] };
    const { words, error } = splitNodeOptions(value);
    if (!words) return { options: [], error };
    const { options, rest } = readOptions(
      words.map((text) => ({ text })),
      this.#flags,
      'NODE_OPTIONS',
    );
    return {
      options,
      ...(rest.length > 0 && {
        error: `NODE_OPTIONS holds ${rest[0].text}, which is no option`,
      }),
    };
  }
}

// Whether the command line gives the command a stdin: a pipe, a file or a here-document.
const isFed = (command) =>
  command.stdin !== null ||
  command.redirects.some(({ op }) => op === '<') ||
  command.path.some(
    (frame) =>
      frame.kind === 'binary' && frame.side === 'y' && isPipe(frame.cmd),
  );
