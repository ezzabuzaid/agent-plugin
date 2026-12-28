// The shebang of a file, and the commands of a shell script.
import { basename } from 'node:path';

import { shellText } from './commands.mjs';

const VARIANTS = new Map([
  ['sh', 'posix'],
  ['dash', 'posix'],
  ['ash', 'posix'],
  ['bash', 'bash'],
  ['zsh', 'zsh'],
]);

// The language that a shell runs a script in; undefined for a shell no parser here reads.
export const findVariant = (shell) => VARIANTS.get(shell);

// The reason of a script whose shell has no variant; `shell` is null when its shebang names none.
export const refuseShell = (shell) =>
  shell === null
    ? 'the shebang names no program'
    : `the shell is ${shell}, which no parser here reads`;

// A Rust file may start with an inner attribute (`#![…]`), which is no shebang.
export const isShebang = (start) =>
  start.startsWith('#!') && !start.startsWith('#![');

export async function scriptFileRows(context, file, text) {
  const { reader, unread } = context;
  const rows = [];
  let shell = 'bash';
  if (isShebang(text)) {
    const [first] = text.split(/\r?\n/, 1);
    shell = await reader.readProgram(first.slice(2));
    // The kernel runs the shebang's program with the path of the file after its words.
    const starts = await reader.rows(
      shellText({
        written: first.slice(2).trim(),
        variant: 'posix',
        lineOf: () => 1,
      }),
      { common: { file, form: 'shebang' }, script: file },
    );
    rows.push(...starts.map((row) => ({ ...row, command: first })));
  }
  const isNamed = file.endsWith('.sh');
  if (!isNamed && shell !== 'sh' && shell !== 'bash') return rows;
  if (!isNamed && !isShebang(text)) return rows;

  const common = { file, form: 'shell-script', name: basename(file) };
  const variant = findVariant(shell);
  if (variant)
    rows.push(
      ...(await reader.rows(
        shellText({ written: text, variant, lineOf: (index) => index + 1 }),
        { common },
      )),
    );
  else
    rows.push(
      unread({
        ...common,
        line: 1,
        reason: refuseShell(shell),
      }),
    );
  return rows;
}
