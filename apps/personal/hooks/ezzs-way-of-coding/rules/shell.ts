// A heredoc body, up to its delimiter line (or the end, when it has none); the
// rest of the line that opens it stays, since it is still shell code.
const HEREDOC_BODY =
  /<<-?[ \t]*(['"]?)([\w.-]+)(?![\w.-])\1([^\n]*)\n(?:(?:[\s\S]*?\n)?[ \t]*\2[ \t]*(?=\n|$)|[\s\S]*$)/g;
const QUOTED = /'[^']*'|"(?:[^"\\]|\\[\s\S])*"/g;
const QUOTE_SLOT = /\0(\d+)\0/g;
// The code a shell runs from its -c argument: `timeout 900 bash -c "git add … && git commit …"`.
const SHELL_DASH_C =
  /\b(?:ba|z)?sh\s+-\w*c\s+(?:"((?:[^"\\]|\\[\s\S])*)"|'([^']*)')/g;
// Commands and shell keywords that run the command after them: timeout 1500,
// gtimeout -s KILL 900, caffeinate -dimsu, nohup, time, env, sudo, exec, if, then, do.
const COMMAND_WRAPPERS = String.raw`(?:(?:if|then|else|elif|do|while|until|!)\s+|g?timeout(?:\s+-[sk]\s+\S+|\s+-[\w-]+(?:=\S+)?)*\s+\d+[smhd]?\s+|caffeinate(?:\s+-\w+)*\s+|(?:nohup|time|sudo|exec|command)\s+|env(?:\s+\w+=\S*)*\s+)*`;
const LEAD = String.raw`^[\s({]*(?:\w+=\S*\s+)*${COMMAND_WRAPPERS}`;
const GIT_OPTIONS = String.raw`(?:\s+(?:-[Cc]\s+\S+|--[\w-]+(?:=\S+)?))*`;

// A command segment that runs git <subcommand>, after optional variable
// assignments, wrappers and git's own options (-C <dir>, -c <key=value>, --no-pager).
export const GIT_COMMIT_OR_PUSH = new RegExp(
  String.raw`${LEAD}git${GIT_OPTIONS}\s+(?:commit|push)\b`,
);
export const GIT_PUSH = new RegExp(
  String.raw`${LEAD}git${GIT_OPTIONS}\s+push\b`,
);

// One simple command of a command line. `code` has each quoted string emptied
// to '', so words inside quotes never look like a command; `words` are its
// words with their quoted text back, without the quotes.
export interface ShellSegment {
  code: string;
  words: string[];
}

// The simple commands a command line runs, in order: split where a command
// starts (at its start or after &&, ||, ;, |, & or a new line), and the
// commands inside a shell's -c argument before the command that runs them.
// Words in a heredoc body, in another quoted string or in another command's
// arguments are not a command (the blind judge, 2026-11-26: a python heredoc
// and a backlog description).
export function shellSegments(command: string): ShellSegment[] {
  const code = command.replaceAll(HEREDOC_BODY, '<<$3');
  const inner = [...code.matchAll(SHELL_DASH_C)].flatMap(
    ([, doubleQuoted, singleQuoted]) =>
      shellSegments(
        singleQuoted ?? (doubleQuoted ?? '').replaceAll(/\\(["\\$`])/g, '$1'),
      ),
  );
  const quoted: string[] = [];
  const slotted = code.replaceAll(
    QUOTED,
    (text) => `\0${quoted.push(text.slice(1, -1)) - 1}\0`,
  );
  return [
    ...inner,
    ...slotted.split(/&&|\|\||[;|&\n]/).map((segment) => ({
      code: segment.replaceAll(QUOTE_SLOT, "''"),
      words: segment
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((word) =>
          word.replaceAll(QUOTE_SLOT, (_, slot: string) => quoted[+slot] ?? ''),
        ),
    })),
  ];
}
