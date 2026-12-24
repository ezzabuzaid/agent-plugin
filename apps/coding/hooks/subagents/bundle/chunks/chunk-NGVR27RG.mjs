// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  expandHome
} from "./chunk-TLF5LZ7F.mjs";
import {
  __commonJS,
  __toESM
} from "./chunk-KTVEKAIS.mjs";

// ../../../../node_modules/shell-quote/quote.js
var require_quote = __commonJS({
  "../../../../node_modules/shell-quote/quote.js"(exports, module) {
    "use strict";
    var OPS = (
      /** @type {const} */
      [
        "||",
        "&&",
        ";;&",
        ";;",
        ";&",
        "|&",
        "<(",
        ">(",
        "<<<",
        "<<-",
        "<<",
        ">>",
        ">&",
        ">|",
        "&>>",
        "&>",
        "<&",
        "<>",
        "&",
        ";",
        "(",
        ")",
        "|",
        "<",
        ">"
      ]
    );
    var LINE_TERMINATORS = /[\n\r\u2028\u2029]/;
    var GLOB_SHELL_SPECIAL = /[\s#!"$&'():;<=>@\\^`|~]/g;
    module.exports = function quote(xs) {
      var sawComment = false;
      return xs.map(function(s) {
        if (sawComment && typeof s === "string" && LINE_TERMINATORS.test(s)) {
          throw new TypeError("a token after a `comment` must not contain line terminators");
        }
        if (s === "") {
          return (
            /** @type {const} */
            "''"
          );
        }
        if (s && typeof s === "object") {
          if ("op" in s && s.op === "glob") {
            if (typeof s.pattern !== "string") {
              throw new TypeError("glob token requires a string `pattern`");
            }
            if (LINE_TERMINATORS.test(s.pattern)) {
              throw new TypeError("glob `pattern` must not contain line terminators");
            }
            if (s.pattern === "") {
              return (
                /** @type {const} */
                "''"
              );
            }
            return s.pattern.replace(GLOB_SHELL_SPECIAL, "\\$&");
          }
          if ("op" in s && typeof s.op === "string") {
            if (OPS.indexOf(s.op) < 0) {
              throw new TypeError("invalid `op` value: " + JSON.stringify(s.op));
            }
            return s.op.replace(/[\s\S]/g, "\\$&");
          }
          if ("comment" in s && typeof s.comment === "string") {
            if (LINE_TERMINATORS.test(s.comment)) {
              throw new TypeError("`comment` must not contain line terminators");
            }
            sawComment = true;
            return "#" + s.comment;
          }
          throw new TypeError("unrecognized object token shape");
        }
        if (/'/.test(s) && /!/.test(s)) {
          return "'" + s.replace(/'/g, `'"'"'`) + "'";
        }
        if (/["\s\\]/.test(s) && !/'/.test(s)) {
          return "'" + s + "'";
        }
        if (/["'\s]/.test(s)) {
          return '"' + s.replace(/(["\\$`])/g, "\\$1") + '"';
        }
        return String(s).replace(/([A-Za-z]:)?([#!"$&'()*,:;<=>?@[\\\]^`{|}~])/g, "$1\\$2");
      }).join(" ");
    };
  }
});

// ../../../../node_modules/shell-quote/parse.js
var require_parse = __commonJS({
  "../../../../node_modules/shell-quote/parse.js"(exports, module) {
    "use strict";
    var CONTROL = (
      /** @type {const} */
      "(?:" + /** @type {const} */
      [
        "\\|\\|",
        "\\&(?:\\&|>>?)",
        // `&&`, `&>`, and `&>>`
        ";;\\&?",
        // `;;` and `;;&`
        "[;|]\\&",
        // `;&` and `|&`
        "\\<\\(",
        "\\<\\<\\<",
        "\\<\\<-",
        "\\<\\<(?!\\()",
        // `<<(` stays `<` and `<(`, as zsh reads it; other shells reject it
        ">>",
        ">[&|(]",
        // `>&`, `>|`, and `>(`
        "<[&>]",
        // `<&` and `<>`
        "[&;()|<>]"
      ].join(
        /** @type {const} */
        "|"
      ) + /** @type {const} */
      ")"
    );
    var controlRE = new RegExp("^" + CONTROL + "$");
    var META = (
      /** @type {const} */
      "|&;()<> \\t"
    );
    var SINGLE_QUOTE = (
      /** @type {const} */
      "'([^']*?)'"
    );
    var ANSI_C_BODY = "(?:\\\\[\\s\\S]|[^\\\\'])*?";
    var ANSI_C_QUOTE = "\\$'" + ANSI_C_BODY + "'";
    var ansiCAt = new RegExp("\\$'" + ANSI_C_BODY + "(?:(')|\\\\?$)", "g");
    var ANSI_C_LETTERS = "abeEfnrtv";
    var ANSI_C_CHARS = "\x07\b\x1B\x1B\f\n\r	\v";
    var hash = /^#$/;
    var SQ = (
      /** @type {const} */
      "'"
    );
    var DQ = (
      /** @type {const} */
      '"'
    );
    var DS = (
      /** @type {const} */
      "$"
    );
    var TOKEN = "";
    var mult = (
      /** @type {const} */
      4294967296
    );
    for (i = 0; i < 4; i++) {
      TOKEN += (mult * Math.random()).toString(16);
    }
    var i;
    var startsWithToken = new RegExp("^" + TOKEN);
    function matchAll(s, r) {
      var origIndex = r.lastIndex;
      var matches = [];
      var matchObj;
      while (matchObj = r.exec(s)) {
        matches[matches.length] = matchObj;
        if (r.lastIndex === matchObj.index) {
          r.lastIndex += 1;
        }
      }
      r.lastIndex = origIndex;
      return matches;
    }
    function getVar(env, pre, key) {
      var r = typeof env === "function" ? env(key) : env[key];
      if (typeof r === "undefined" && key != "") {
        r = "";
      } else if (typeof r === "undefined") {
        r = "$";
      }
      if (typeof r === "object") {
        return pre + TOKEN + JSON.stringify(r) + TOKEN;
      }
      return pre + r;
    }
    var ansiCEscape = /\\([0-7]{1,3}|x[\dA-Fa-f]{1,2}|u[\dA-Fa-f]{1,4}|U[\dA-Fa-f]{1,8}|c(?:\\\\|[\s\S])|[abeEfnrtv\\'"?])/g;
    function expandAnsiCEscape(m, escape) {
      var kind = escape.charAt(0);
      if (kind === "c") {
        var ctrl = escape.charAt(1);
        return ctrl === "?" ? "\x7F" : String.fromCharCode(ctrl.charCodeAt(0) & 31);
      }
      if (kind === "x" || kind === "u" || kind === "U") {
        var cp = parseInt(escape.slice(1), 16);
        if (cp > 1114111) {
          return m;
        }
        return String.fromCharCode.apply(null, cp > 65535 ? [55232 + (cp >> 10), 56320 + (cp & 1023)] : [cp]);
      }
      if (kind >= "0" && kind <= "7") {
        return String.fromCharCode(parseInt(escape, 8) & 255);
      }
      var letter = ANSI_C_LETTERS.indexOf(escape);
      return letter < 0 ? escape : ANSI_C_CHARS.charAt(letter);
    }
    function expandAnsiC(body) {
      return body.replace(ansiCEscape, expandAnsiCEscape).split("\0")[0];
    }
    function closesAnsiC(s, i2) {
      ansiCAt.lastIndex = i2;
      return !!/** @type {RegExpExecArray} */
      ansiCAt.exec(s)[1];
    }
    function parseInternal(string, env, opts) {
      if (!opts) {
        opts = {};
      }
      var BS = opts.escape || "\\";
      var ifs = opts.splitUnquoted === true ? " 	\n" : typeof opts.splitUnquoted === "string" ? opts.splitUnquoted : "";
      var BAREWORD = "(\\" + BS + `['"$\\` + BS + META + "]|\\$\\$|\\$(?!" + ANSI_C_QUOTE.slice(2) + `)|[^\\s'"$` + META + "])+";
      var DOUBLE_QUOTE = '"(?:\\' + BS + '[\\s\\S]|[^"\\' + BS + '])*"';
      var chunker = new RegExp([
        "(" + CONTROL + ")",
        // control chars
        "(" + ANSI_C_QUOTE + "|" + BAREWORD + "|" + DOUBLE_QUOTE + "|" + SINGLE_QUOTE + ")+"
      ].join("|"), "g");
      var matches = matchAll(string, chunker);
      if (matches.length === 0) {
        return [];
      }
      if (!env) {
        env = {};
      }
      var commented = false;
      return matches.map(function(match) {
        var s = match[0];
        if (!s || commented) {
          return void 0;
        }
        if (controlRE.test(s)) {
          return (
            /** @type {ControlOperator} */
            { op: s }
          );
        }
        var quote = false;
        var esc = false;
        var out = "";
        var words = [];
        var sawQuote = false;
        var pendingNw = null;
        var isGlob = false;
        var i2;
        function parseEnvVar() {
          i2 += 1;
          var varend;
          var varname;
          var char = s.charAt(i2);
          if (char === "{") {
            i2 += 1;
            if (s.charAt(i2) === "}") {
              throw new Error("Bad substitution: " + s.slice(i2 - 2, i2 + 1));
            }
            var depth = 1;
            varend = i2;
            while (depth > 0 && varend < s.length) {
              if (s.charAt(varend) === "{" && s.charAt(varend - 1) === "$") {
                depth += 1;
              } else if (s.charAt(varend) === "}") {
                depth -= 1;
              }
              varend += 1;
            }
            if (depth !== 0) {
              throw new Error("Bad substitution: " + s.slice(i2));
            }
            varend -= 1;
            varname = s.slice(i2, varend);
            i2 = varend;
          } else if (/[*@#?$!-]/.test(char)) {
            varname = char;
          } else {
            var slicedFromI = s.slice(i2);
            varend = slicedFromI.match(/[^\w\d_]/);
            if (!varend) {
              varname = slicedFromI;
              i2 = s.length;
            } else {
              varname = slicedFromI.slice(0, varend.index);
              i2 += /** @type {number} */
              varend.index - 1;
            }
          }
          return getVar(
            /** @type {NonNullable<typeof env>} */
            env,
            "",
            varname
          );
        }
        function flushRun() {
          if (pendingNw === null) {
            return;
          }
          if (pendingNw === 0) {
            if (out !== "") {
              words[words.length] = out;
              out = "";
            }
          } else {
            words[words.length] = out;
            out = "";
            for (var fe = 1; fe < pendingNw; fe += 1) {
              words[words.length] = "";
            }
          }
          pendingNw = null;
        }
        for (i2 = 0; i2 < s.length; i2++) {
          var c = s.charAt(i2);
          if (ifs && c !== DS) {
            flushRun();
          }
          isGlob = isGlob || !quote && (c === "*" || c === "?");
          if (esc) {
            out += c;
            esc = false;
          } else if (quote) {
            if (c === quote) {
              quote = false;
            } else if (quote == SQ) {
              out += c;
            } else {
              if (c === BS) {
                i2 += 1;
                c = s.charAt(i2);
                if (c === DQ || c === BS || c === DS) {
                  out += c;
                } else {
                  out += BS + c;
                }
              } else if (c === DS) {
                out += parseEnvVar();
              } else {
                out += c;
              }
            }
          } else if (c === DQ || c === SQ) {
            quote = c;
            sawQuote = true;
          } else if (controlRE.test(c)) {
            return (
              /** @type {ControlOperator} */
              { op: s }
            );
          } else if (hash.test(c)) {
            commented = true;
            var commentObj = { comment: string.slice(match.index + i2 + 1) };
            if (out.length) {
              return (
                /** @type {const} */
                [out, commentObj]
              );
            }
            return (
              /** @type {const} */
              [commentObj]
            );
          } else if (c === BS) {
            esc = true;
          } else if (c === DS && s.charAt(i2 + 1) === SQ && closesAnsiC(s, i2)) {
            flushRun();
            sawQuote = true;
            out += expandAnsiC(s.slice(i2 + 2, ansiCAt.lastIndex - 1));
            i2 = ansiCAt.lastIndex - 1;
          } else if (c === DS) {
            var value = parseEnvVar();
            if (!ifs) {
              out += value;
            } else {
              for (var vi = 0; vi < value.length; vi += 1) {
                var vc = value.charAt(vi);
                if (ifs.indexOf(vc) < 0) {
                  flushRun();
                  out += vc;
                } else if (pendingNw === null) {
                  pendingNw = vc === " " || vc === "	" || vc === "\n" ? 0 : 1;
                } else if (vc !== " " && vc !== "	" && vc !== "\n") {
                  pendingNw += 1;
                }
              }
            }
          } else {
            out += c;
          }
        }
        if (isGlob) {
          return (
            /** @type {GlobPattern} */
            { op: "glob", pattern: out }
          );
        }
        if (ifs) {
          if (pendingNw !== null && pendingNw > 0) {
            words[words.length] = out;
            out = "";
            for (var te = 1; te < pendingNw; te += 1) {
              words[words.length] = "";
            }
          }
          if (out !== "" || sawQuote && words.length === 0) {
            words[words.length] = out;
          }
          return words;
        }
        return out;
      }).reduce(
        function(prev, arg) {
          if (typeof arg === "undefined") {
            return prev;
          }
          [].concat(arg).forEach(function(entry) {
            prev[prev.length] = entry;
          });
          return prev;
        },
        /** @type {ParseEntry[]} */
        []
      );
    }
    module.exports = function parse2(s, env, opts) {
      var mapped = parseInternal(s, env, opts);
      if (typeof env !== "function") {
        return mapped;
      }
      return mapped.reduce(
        function(acc, s2) {
          if (typeof s2 === "object") {
            acc[acc.length] = s2;
            return acc;
          }
          var xs = s2.split(RegExp("(" + TOKEN + ".*?" + TOKEN + ")", "g"));
          if (xs.length === 1) {
            acc[acc.length] = xs[0];
            return acc;
          }
          xs.filter(Boolean).forEach(function(x) {
            acc[acc.length] = startsWithToken.test(x) ? JSON.parse(x.split(TOKEN)[1]) : x;
          });
          return acc;
        },
        /** @type {ParseEntry[]} */
        []
      );
    };
  }
});

// ../../../../node_modules/shell-quote/index.js
var require_shell_quote = __commonJS({
  "../../../../node_modules/shell-quote/index.js"(exports) {
    "use strict";
    exports.quote = require_quote();
    exports.parse = require_parse();
  }
});

// src/shell.ts
var import_shell_quote = __toESM(require_shell_quote(), 1);
import { homedir } from "node:os";
import { resolve } from "node:path";
var UnreadableCommand = class extends Error {
};
var assignment = (word) => /^\w+=/.test(word);
function afterOptions(args, valued) {
  let i = 0;
  for (; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "--") return args.slice(i + 1);
    if (!arg.startsWith("-") || arg === "-") break;
    if (valued.has(arg)) i++;
  }
  return args.slice(i);
}
var timeout = (args) => afterOptions(args, /* @__PURE__ */ new Set(["-k", "--kill-after", "-s", "--signal"])).slice(
  1
);
var npx = (args) => afterOptions(args, /* @__PURE__ */ new Set(["-p", "--package", "-c", "--call"]));
var WRAPPERS = {
  env: (args) => afterOptions(args, /* @__PURE__ */ new Set(["-u", "--unset", "-C", "--chdir", "-P", "-S"])),
  command: (args) => args.some((arg) => arg === "-v" || arg === "-V") ? void 0 : afterOptions(args, /* @__PURE__ */ new Set()),
  exec: (args) => afterOptions(args, /* @__PURE__ */ new Set(["-a"])),
  nohup: (args) => args,
  time: (args) => afterOptions(args, /* @__PURE__ */ new Set(["-f", "-o"])),
  nice: (args) => afterOptions(args, /* @__PURE__ */ new Set(["-n", "--adjustment"])),
  timeout,
  gtimeout: timeout,
  npx,
  pnpx: npx,
  builtin: (args) => args,
  sudo: (args) => afterOptions(
    args,
    /* @__PURE__ */ new Set([
      "-u",
      "-g",
      "-h",
      "-p",
      "-C",
      "-D",
      "-r",
      "-t",
      "-U",
      "-T",
      "-R"
    ])
  ),
  xargs: (args) => afterOptions(
    args,
    /* @__PURE__ */ new Set([
      "-I",
      "-L",
      "-n",
      "-P",
      "-s",
      "-E",
      "-d",
      "-a",
      "-J",
      "-R",
      "-S"
    ])
  )
};
var SHELLS = /* @__PURE__ */ new Set(["sh", "bash", "zsh", "dash", "ksh"]);
var programName = (word) => word.split("/").at(-1) ?? word;
function unwrap(words) {
  let rest = words;
  for (; ; ) {
    while (rest.length > 0 && assignment(rest[0] ?? "")) rest = rest.slice(1);
    const wrapper = WRAPPERS[programName(rest[0] ?? "")];
    if (!wrapper) return rest;
    rest = wrapper(rest.slice(1)) ?? [];
  }
}
function shellStrings(words) {
  const name = programName(words[0] ?? "");
  if (name === "eval") return [words.slice(1).join(" ")];
  if (name === "npx" || name === "pnpx") {
    const call = words.findIndex((word) => word === "-c" || word === "--call");
    return call === -1 ? [] : [words[call + 1] ?? ""];
  }
  if (!SHELLS.has(name)) return [];
  let command = false;
  for (let i = 1; i < words.length; i++) {
    const arg = words[i] ?? "";
    if (arg === "-o" || arg === "+o") i++;
    else if (/^-[a-z]+$/i.test(arg)) command ||= arg.includes("c");
    else return command ? [arg] : [];
  }
  return [];
}
function findCommands(words) {
  if (programName(words[0] ?? "") !== "find") return [];
  const commands = [];
  for (let i = 1; i < words.length; i++) {
    if (!["-exec", "-execdir", "-ok", "-okdir"].includes(words[i] ?? ""))
      continue;
    const end = words.findIndex(
      (word, j) => j > i && (word === ";" || word === "+")
    );
    commands.push(words.slice(i + 1, end === -1 ? void 0 : end));
    i = end === -1 ? words.length : end;
  }
  return commands;
}
function substitutions(command, quotes = true) {
  const found = [];
  let double = false;
  for (let i = 0; i < command.length; i++) {
    if (command[i] === "\\") i++;
    else if (quotes && command[i] === '"') double = !double;
    else if (quotes && !double && command[i] === "'") {
      const end = command.indexOf("'", i + 1);
      if (end === -1) break;
      i = end;
    } else if (command[i] === "`") {
      const end = command.indexOf("`", i + 1);
      if (end === -1) break;
      found.push(command.slice(i + 1, end));
      i = end;
    } else if (command.startsWith("$(", i)) {
      let depth = 0;
      let j = i + 1;
      for (; j < command.length; j++) {
        if (command[j] === "(") depth++;
        else if (command[j] === ")" && --depth === 0) break;
      }
      found.push(command.slice(i + 2, j));
      i = j;
    }
  }
  return found;
}
var HEREDOC_MARK = /^__heredoc_(\d+)__$/;
var NEWLINE = " ; ";
function cutHeredocs(command) {
  const heredocs = [];
  let pending = [];
  let text = "";
  let quote;
  for (let i = 0; i < command.length; i++) {
    const char = command[i] ?? "";
    if (char === "\\" && quote !== "'") {
      text += command.slice(i, i + 2);
      i++;
    } else if (quote !== void 0) {
      if (char === quote) quote = void 0;
      text += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      text += char;
    } else if (command.startsWith("<<", i) && !command.startsWith("<<<", i)) {
      const operator = /^<<(?:(-)(?=[ \t]*[^\s;&|<>()]))?[ \t]*(?:'([^']*)'|"([^"]*)"|([^\s;&|<>()]+))/.exec(
        command.slice(i)
      );
      if (operator === null) {
        text += char;
        continue;
      }
      const [whole, dash, single, double, word] = operator;
      const escaped = word !== void 0 && /^\\./s.test(word);
      const bare = escaped ? word.slice(1) : word;
      text += ` < __heredoc_${heredocs.length + pending.length}__ `;
      pending.push({
        delimiter: single ?? double ?? bare ?? "",
        dash: dash === "-",
        quoted: bare === void 0 || escaped
      });
      i += whole.length - 1;
    } else if (char === "#" && (text === "" || /[\s;&|()]$/.test(text))) {
      const newline = command.indexOf("\n", i);
      if (newline === -1) break;
      i = newline - 1;
    } else if (char === "\n" && pending.length > 0) {
      text += NEWLINE;
      let rest = command.slice(i + 1);
      for (const { delimiter, dash, quoted } of pending) {
        const lines = rest.split("\n");
        const end = lines.findIndex(
          (line) => (dash ? line.replace(/^\t+/, "") : line) === delimiter
        );
        heredocs.push({
          body: (end === -1 ? lines : lines.slice(0, end)).join("\n"),
          quoted
        });
        rest = end === -1 ? "" : lines.slice(end + 1).join("\n");
      }
      pending = [];
      i = command.length - rest.length - 1;
    } else text += char === "\n" ? NEWLINE : char;
  }
  return { text, heredocs };
}
var variables = (key) => key === "HOME" ? homedir() : `$${key}`;
function cdTarget(args, cwd, previous) {
  const target = args.find((arg) => !arg.startsWith("-") || arg === "-");
  if (target === "-") return previous;
  return target === void 0 ? homedir() : resolve(cwd, expandHome(target));
}
function readsStdin(words) {
  if (!SHELLS.has(programName(words[0] ?? ""))) return false;
  for (let i = 1; i < words.length; i++) {
    const arg = words[i] ?? "";
    if (arg === "-o" || arg === "+o") i++;
    else if (/^-[a-zA-Z]*c/.test(arg)) return false;
    else if (!arg.startsWith("-")) return false;
  }
  return true;
}
var REDIRECTS = /* @__PURE__ */ new Set([">", ">>", ">|", "&>", "&>>", ">&", "<"]);
function simpleCommands(command, cwd) {
  const { text, heredocs } = cutHeredocs(command);
  const commands = [];
  for (const nested of [
    ...substitutions(text),
    ...heredocs.flatMap(
      ({ body, quoted }) => quoted ? [] : substitutions(body, false)
    )
  ])
    commands.push(...simpleCommands(nested, cwd));
  let folder = cwd;
  let previous = cwd;
  const pushed = [];
  const outer = [];
  let current = {
    words: [],
    redirects: [],
    stdin: []
  };
  const moveTo = (target) => {
    previous = folder;
    folder = target;
  };
  const close = () => {
    const words = unwrap(current.words);
    commands.push({ words, redirects: current.redirects, cwd: folder });
    const strings = /* @__PURE__ */ new Set([
      ...shellStrings(current.words),
      ...shellStrings(words)
    ]);
    if (readsStdin(words))
      for (const { body } of current.stdin) strings.add(body);
    for (const nested of strings)
      commands.push(...simpleCommands(nested, folder));
    for (const found of findCommands(words))
      commands.push({ words: unwrap(found), redirects: [], cwd: folder });
    const [program = "", ...args] = words;
    const name = programName(program);
    if (name === "cd") moveTo(cdTarget(args, folder, previous));
    else if (name === "pushd" && args.some((arg) => !/^[-+]/.test(arg))) {
      pushed.push(folder);
      moveTo(cdTarget(args, folder, previous));
    } else if (name === "popd") moveTo(pushed.pop() ?? folder);
    current = { words: [], redirects: [], stdin: [] };
  };
  let tokens;
  try {
    tokens = (0, import_shell_quote.parse)(text, variables);
  } catch (error) {
    throw new UnreadableCommand(
      Error.isError(error) ? error.message : String(error)
    );
  }
  let next = "word";
  for (const token of tokens) {
    if (typeof token === "string") {
      const heredoc = next === "input" ? HEREDOC_MARK.exec(token) : null;
      if (heredoc !== null) {
        const found = heredocs[Number(heredoc[1])];
        if (found !== void 0) current.stdin.push(found);
      } else if (next === "output") current.redirects.push(token);
      else if (next === "duplicate" && !/^(?:\d+|-)$/.test(token))
        current.redirects.push(token);
      else if (next === "word") current.words.push(token);
      next = "word";
    } else if ("op" in token && token.op === "glob")
      current.words.push(token.pattern);
    else if ("op" in token && REDIRECTS.has(token.op)) {
      if (token.op !== "<" && /^\d+$/.test(current.words.at(-1) ?? ""))
        current.words.pop();
      next = token.op === "<" ? "input" : token.op === ">&" ? "duplicate" : "output";
    } else if ("op" in token) {
      close();
      if (token.op === "(") outer.push(folder);
      else if (token.op === ")") folder = outer.pop() ?? folder;
    }
  }
  close();
  return commands;
}
var GIT_VALUED = /* @__PURE__ */ new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--super-prefix",
  "--config-env"
]);
function gitSubcommand(args) {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (GIT_VALUED.has(arg)) i++;
    else if (!arg.startsWith("-"))
      return { name: arg, args: args.slice(i + 1) };
  }
  return void 0;
}

// src/readable.ts
function readableBash({
  agent,
  id,
  unseen
}) {
  const why = (input) => {
    const command = input.tool_input?.command;
    if (input.tool_name !== "Bash" || typeof command !== "string")
      return void 0;
    let commands;
    try {
      commands = simpleCommands(command, input.cwd ?? "/");
    } catch (error) {
      if (!(error instanceof UnreadableCommand)) throw error;
      return `${agent}'s hooks cannot read this command (${error.message}). To run it, write the script with Write, then run the file.`;
    }
    for (const { words } of commands) {
      const program = words[0] ?? "";
      if (/^\$[\w{]/.test(program))
        return `${agent}'s hooks cannot tell which program \`${program}\` runs. Name the program, or write the script with Write, then run the file.`;
      const hidden = unseen?.(words);
      if (hidden !== void 0) return hidden;
    }
    return void 0;
  };
  const found = /* @__PURE__ */ new WeakMap();
  return {
    id: `${id}-readable-bash`,
    when: (input) => {
      if (input.agent_type !== agent) return false;
      const reason = why(input);
      if (reason !== void 0) found.set(input, reason);
      return reason !== void 0;
    },
    deny: (input) => found.get(input) ?? ""
  };
}

export {
  programName,
  simpleCommands,
  gitSubcommand,
  readableBash
};
