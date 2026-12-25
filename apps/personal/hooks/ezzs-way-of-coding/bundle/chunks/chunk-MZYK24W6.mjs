// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/shell.ts
var HEREDOC_BODY = /<<-?[ \t]*(['"]?)([\w.-]+)(?![\w.-])\1([^\n]*)\n(?:(?:[\s\S]*?\n)?[ \t]*\2[ \t]*(?=\n|$)|[\s\S]*$)/g;
var QUOTED = /'[^']*'|"(?:[^"\\]|\\[\s\S])*"/g;
var QUOTE_SLOT = /\0(\d+)\0/g;
var SHELL_DASH_C = /\b(?:ba|z)?sh\s+-\w*c\s+(?:"((?:[^"\\]|\\[\s\S])*)"|'([^']*)')/g;
var COMMAND_WRAPPERS = String.raw`(?:(?:if|then|else|elif|do|while|until|!)\s+|g?timeout(?:\s+-[sk]\s+\S+|\s+-[\w-]+(?:=\S+)?)*\s+\d+[smhd]?\s+|caffeinate(?:\s+-\w+)*\s+|(?:nohup|time|sudo|exec|command)\s+|env(?:\s+\w+=\S*)*\s+)*`;
var LEAD = String.raw`^[\s({]*(?:\w+=\S*\s+)*${COMMAND_WRAPPERS}`;
var GIT_OPTIONS = String.raw`(?:\s+(?:-[Cc]\s+\S+|--[\w-]+(?:=\S+)?))*`;
var GIT_COMMIT_OR_PUSH = new RegExp(
  String.raw`${LEAD}git${GIT_OPTIONS}\s+(?:commit|push)\b`
);
var GIT_PUSH = new RegExp(
  String.raw`${LEAD}git${GIT_OPTIONS}\s+push\b`
);
function shellSegments(command) {
  const code = command.replaceAll(HEREDOC_BODY, "<<$3");
  const inner = [...code.matchAll(SHELL_DASH_C)].flatMap(
    ([, doubleQuoted, singleQuoted]) => shellSegments(
      singleQuoted ?? (doubleQuoted ?? "").replaceAll(/\\(["\\$`])/g, "$1")
    )
  );
  const quoted = [];
  const slotted = code.replaceAll(
    QUOTED,
    (text) => `\0${quoted.push(text.slice(1, -1)) - 1}\0`
  );
  return [
    ...inner,
    ...slotted.split(/&&|\|\||[;|&\n]/).map((segment) => ({
      code: segment.replaceAll(QUOTE_SLOT, "''"),
      words: segment.trim().split(/\s+/).filter(Boolean).map(
        (word) => word.replaceAll(QUOTE_SLOT, (_, slot) => quoted[+slot] ?? "")
      )
    }))
  ];
}

export {
  GIT_COMMIT_OR_PUSH,
  GIT_PUSH,
  shellSegments
};
