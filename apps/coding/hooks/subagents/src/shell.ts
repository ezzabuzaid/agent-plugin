// How the named agents' guards read a Bash command: its simple commands and
// their words, parsed with shell-quote.
import { homedir } from 'node:os';
import { resolve } from 'node:path';

import { parse } from 'shell-quote';

import { expandHome } from './files.ts';

type SimpleCommand = { words: string[]; redirects: string[]; cwd: string };

/**
 * A command line shell-quote cannot read, such as `${a b}` outside a heredoc.
 * A guard refuses it with its own route instead of the library's bare
 * "failed to evaluate".
 */
export class UnreadableCommand extends Error {}

const assignment = (word: string) => /^\w+=/.test(word);

// Skips a wrapper's options: `valued` options take the next word unless the
// value is attached (-n5, --user=x); `--` ends them.
function afterOptions(args: string[], valued: Set<string>): string[] {
  let i = 0;
  for (; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '--') return args.slice(i + 1);
    if (!arg.startsWith('-') || arg === '-') break;
    if (valued.has(arg)) i++;
  }
  return args.slice(i);
}

// timeout [options] DURATION command: the duration is not the command.
const timeout = (args: string[]) =>
  afterOptions(args, new Set(['-k', '--kill-after', '-s', '--signal'])).slice(
    1,
  );

// npx runs a package's binary: `npx git commit` is git. Its -c string is
// shell code, read by shellStrings.
const npx = (args: string[]) =>
  afterOptions(args, new Set(['-p', '--package', '-c', '--call']));

// Programs that run the rest of their words as a command, each with what it
// skips before that command (undefined: it runs none, as `command -v`).
const WRAPPERS: Record<string, (args: string[]) => string[] | undefined> = {
  env: (args) =>
    afterOptions(args, new Set(['-u', '--unset', '-C', '--chdir', '-P', '-S'])),
  command: (args) =>
    args.some((arg) => arg === '-v' || arg === '-V')
      ? undefined
      : afterOptions(args, new Set()),
  exec: (args) => afterOptions(args, new Set(['-a'])),
  nohup: (args) => args,
  time: (args) => afterOptions(args, new Set(['-f', '-o'])),
  nice: (args) => afterOptions(args, new Set(['-n', '--adjustment'])),
  timeout,
  gtimeout: timeout,
  npx,
  pnpx: npx,
  builtin: (args) => args,
  sudo: (args) =>
    afterOptions(
      args,
      new Set([
        '-u',
        '-g',
        '-h',
        '-p',
        '-C',
        '-D',
        '-r',
        '-t',
        '-U',
        '-T',
        '-R',
      ]),
    ),
  xargs: (args) =>
    afterOptions(
      args,
      new Set([
        '-I',
        '-L',
        '-n',
        '-P',
        '-s',
        '-E',
        '-d',
        '-a',
        '-J',
        '-R',
        '-S',
      ]),
    ),
};

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);

/** A program's name without its folder: /usr/bin/git is git. */
export const programName = (word: string) => word.split('/').at(-1) ?? word;

// The words a command runs once its wrappers (env, sudo, timeout, xargs, npx
// …) and their leading VAR=value assignments are taken off.
function unwrap(words: string[]): string[] {
  let rest = words;
  for (;;) {
    while (rest.length > 0 && assignment(rest[0] ?? '')) rest = rest.slice(1);
    const wrapper = WRAPPERS[programName(rest[0] ?? '')];
    if (!wrapper) return rest;
    rest = wrapper(rest.slice(1)) ?? [];
  }
}

// The strings the words run as shell code: a shell's -c string (bash -c "…",
// sh -lc "…"), npx -c "…" and eval's words. `words` are still wrapped, so
// npx is seen before unwrap takes it off.
function shellStrings(words: string[]): string[] {
  const name = programName(words[0] ?? '');
  if (name === 'eval') return [words.slice(1).join(' ')];
  if (name === 'npx' || name === 'pnpx') {
    const call = words.findIndex((word) => word === '-c' || word === '--call');
    return call === -1 ? [] : [words[call + 1] ?? ''];
  }
  if (!SHELLS.has(name)) return [];
  let command = false;
  for (let i = 1; i < words.length; i++) {
    const arg = words[i] ?? '';
    if (arg === '-o' || arg === '+o') i++;
    else if (/^-[a-z]+$/i.test(arg)) command ||= arg.includes('c');
    else return command ? [arg] : [];
  }
  return [];
}

// The commands find runs for each file: the words after -exec, -execdir, -ok
// or -okdir, up to the `;` or `+` that ends them.
function findCommands(words: string[]): string[][] {
  if (programName(words[0] ?? '') !== 'find') return [];
  const commands: string[][] = [];
  for (let i = 1; i < words.length; i++) {
    if (!['-exec', '-execdir', '-ok', '-okdir'].includes(words[i] ?? ''))
      continue;
    const end = words.findIndex(
      (word, j) => j > i && (word === ';' || word === '+'),
    );
    commands.push(words.slice(i + 1, end === -1 ? undefined : end));
    i = end === -1 ? words.length : end;
  }
  return commands;
}

// The contents of each `…` and $(…) in a command line, unquoted or in double
// quotes; single quotes make them text. In a heredoc body (`quotes` false)
// every quote is text, so each one is read.
function substitutions(command: string, quotes = true): string[] {
  const found: string[] = [];
  let double = false;
  for (let i = 0; i < command.length; i++) {
    if (command[i] === '\\') i++;
    else if (quotes && command[i] === '"') double = !double;
    else if (quotes && !double && command[i] === "'") {
      const end = command.indexOf("'", i + 1);
      if (end === -1) break;
      i = end;
    } else if (command[i] === '`') {
      const end = command.indexOf('`', i + 1);
      if (end === -1) break;
      found.push(command.slice(i + 1, end));
      i = end;
    } else if (command.startsWith('$(', i)) {
      let depth = 0;
      let j = i + 1;
      for (; j < command.length; j++) {
        if (command[j] === '(') depth++;
        else if (command[j] === ')' && --depth === 0) break;
      }
      found.push(command.slice(i + 2, j));
      i = j;
    }
  }
  return found;
}

// A heredoc's body and whether its delimiter was quoted, which leaves
// $(…) and `…` in it as text.
type Heredoc = { body: string; quoted: boolean };

const HEREDOC_MARK = /^__heredoc_(\d+)__$/;

// shell-quote reads a newline as a space, so an unquoted one becomes `;`,
// which ends a command as the newline does.
const NEWLINE = ' ; ';

// The command line with each heredoc body cut out (from `<<[-]WORD` to its
// terminator line) and its operator replaced by `< __heredoc_<n>__`, an input
// redirect that names the body, each unquoted newline replaced by `;`, each
// comment cut out up to its newline; and the bodies, in order.
function cutHeredocs(command: string): { text: string; heredocs: Heredoc[] } {
  const heredocs: Heredoc[] = [];
  let pending: { delimiter: string; dash: boolean; quoted: boolean }[] = [];
  let text = '';
  let quote: string | undefined;
  for (let i = 0; i < command.length; i++) {
    const char = command[i] ?? '';
    if (char === '\\' && quote !== "'") {
      text += command.slice(i, i + 2);
      i++;
    } else if (quote !== undefined) {
      if (char === quote) quote = undefined;
      text += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      text += char;
    } else if (command.startsWith('<<', i) && !command.startsWith('<<<', i)) {
      // A `-` with no word after it is the delimiter itself.
      const operator =
        /^<<(?:(-)(?=[ \t]*[^\s;&|<>()]))?[ \t]*(?:'([^']*)'|"([^"]*)"|([^\s;&|<>()]+))/.exec(
          command.slice(i),
        );
      if (operator === null) {
        text += char;
        continue;
      }
      const [whole, dash, single, double, word] = operator;
      const escaped = word !== undefined && /^\\./s.test(word);
      const bare = escaped ? word.slice(1) : word;
      text += ` < __heredoc_${heredocs.length + pending.length}__ `;
      pending.push({
        delimiter: single ?? double ?? bare ?? '',
        dash: dash === '-',
        quoted: bare === undefined || escaped,
      });
      i += whole.length - 1;
    } else if (char === '#' && (text === '' || /[\s;&|()]$/.test(text))) {
      // A comment runs to the end of its line, not of the whole string as
      // shell-quote reads it, so the next line is still read as a command.
      const newline = command.indexOf('\n', i);
      if (newline === -1) break;
      i = newline - 1;
    } else if (char === '\n' && pending.length > 0) {
      text += NEWLINE;
      let rest = command.slice(i + 1);
      for (const { delimiter, dash, quoted } of pending) {
        const lines = rest.split('\n');
        const end = lines.findIndex(
          (line) => (dash ? line.replace(/^\t+/, '') : line) === delimiter,
        );
        heredocs.push({
          body: (end === -1 ? lines : lines.slice(0, end)).join('\n'),
          quoted,
        });
        rest = end === -1 ? '' : lines.slice(end + 1).join('\n');
      }
      pending = [];
      i = command.length - rest.length - 1;
    } else text += char === '\n' ? NEWLINE : char;
  }
  return { text, heredocs };
}

// $HOME expands to the home folder; any other variable stays as written.
const variables = (key: string) => (key === 'HOME' ? homedir() : `$${key}`);

// The folder a `cd` or `pushd` moves to: the home folder with no operand, the
// operand otherwise; `-` is the previous folder.
function cdTarget(args: string[], cwd: string, previous: string): string {
  const target = args.find((arg) => !arg.startsWith('-') || arg === '-');
  if (target === '-') return previous;
  return target === undefined ? homedir() : resolve(cwd, expandHome(target));
}

// Whether a shell reads its commands from stdin: no -c string and no script
// operand (`bash`, `sh -s`), so a heredoc fed to it is shell code.
function readsStdin(words: string[]): boolean {
  if (!SHELLS.has(programName(words[0] ?? ''))) return false;
  for (let i = 1; i < words.length; i++) {
    const arg = words[i] ?? '';
    if (arg === '-o' || arg === '+o') i++;
    else if (/^-[a-zA-Z]*c/.test(arg)) return false;
    else if (!arg.startsWith('-')) return false;
  }
  return true;
}

const REDIRECTS = new Set(['>', '>>', '>|', '&>', '&>>', '>&', '<']);

/**
 * The simple commands of a shell line (split at &&, ||, ;, |, parentheses and
 * newlines), each as the words it runs once its wrappers are taken off, the
 * files it redirects output into and the folder it runs in: `cwd`, moved by
 * each `cd`, `pushd` and `popd` before it (a subshell's ends at its
 * parenthesis). A shell's -c string or heredoc, eval's words, a substitution
 * and find's -exec add their own. A heredoc body is otherwise data: it is cut
 * out before parsing, and only an unquoted one's substitutions run.
 * Throws UnreadableCommand for a line shell-quote cannot parse.
 */
export function simpleCommands(command: string, cwd: string): SimpleCommand[] {
  const { text, heredocs } = cutHeredocs(command);
  const commands: SimpleCommand[] = [];
  for (const nested of [
    ...substitutions(text),
    ...heredocs.flatMap(({ body, quoted }) =>
      quoted ? [] : substitutions(body, false),
    ),
  ])
    commands.push(...simpleCommands(nested, cwd));
  let folder = cwd;
  let previous = cwd;
  const pushed: string[] = [];
  const outer: string[] = [];
  let current: { words: string[]; redirects: string[]; stdin: Heredoc[] } = {
    words: [],
    redirects: [],
    stdin: [],
  };
  const moveTo = (target: string) => {
    previous = folder;
    folder = target;
  };
  const close = () => {
    const words = unwrap(current.words);
    commands.push({ words, redirects: current.redirects, cwd: folder });
    const strings = new Set([
      ...shellStrings(current.words),
      ...shellStrings(words),
    ]);
    if (readsStdin(words))
      for (const { body } of current.stdin) strings.add(body);
    for (const nested of strings)
      commands.push(...simpleCommands(nested, folder));
    for (const found of findCommands(words))
      commands.push({ words: unwrap(found), redirects: [], cwd: folder });
    const [program = '', ...args] = words;
    const name = programName(program);
    if (name === 'cd') moveTo(cdTarget(args, folder, previous));
    else if (name === 'pushd' && args.some((arg) => !/^[-+]/.test(arg))) {
      pushed.push(folder);
      moveTo(cdTarget(args, folder, previous));
    } else if (name === 'popd') moveTo(pushed.pop() ?? folder);
    current = { words: [], redirects: [], stdin: [] };
  };
  let tokens: ReturnType<typeof parse>;
  try {
    tokens = parse(text, variables);
  } catch (error) {
    throw new UnreadableCommand(
      Error.isError(error) ? error.message : String(error),
    );
  }
  // The word after a redirect: a file written (>, >>, >|, &>, &>>, >& file),
  // or a descriptor or input file that is no word of the command (>&2, < in).
  let next: 'word' | 'output' | 'duplicate' | 'input' = 'word';
  for (const token of tokens) {
    if (typeof token === 'string') {
      const heredoc = next === 'input' ? HEREDOC_MARK.exec(token) : null;
      if (heredoc !== null) {
        const found = heredocs[Number(heredoc[1])];
        if (found !== undefined) current.stdin.push(found);
      } else if (next === 'output') current.redirects.push(token);
      else if (next === 'duplicate' && !/^(?:\d+|-)$/.test(token))
        current.redirects.push(token);
      else if (next === 'word') current.words.push(token);
      next = 'word';
    } else if ('op' in token && token.op === 'glob')
      current.words.push(token.pattern);
    else if ('op' in token && REDIRECTS.has(token.op)) {
      // 2>file: shell-quote splits the descriptor off as a word of its own.
      if (token.op !== '<' && /^\d+$/.test(current.words.at(-1) ?? ''))
        current.words.pop();
      next =
        token.op === '<' ? 'input' : token.op === '>&' ? 'duplicate' : 'output';
    } else if ('op' in token) {
      close();
      if (token.op === '(') outer.push(folder);
      else if (token.op === ')') folder = outer.pop() ?? folder;
    }
  }
  close();
  return commands;
}

// Global options of git whose value is the next word.
const GIT_VALUED = new Set([
  '-C',
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--super-prefix',
  '--config-env',
]);

/** A git call's subcommand and the words after it; undefined when it names none. */
export function gitSubcommand(
  args: string[],
): { name: string; args: string[] } | undefined {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (GIT_VALUED.has(arg)) i++;
    else if (!arg.startsWith('-'))
      return { name: arg, args: args.slice(i + 1) };
  }
  return undefined;
}
