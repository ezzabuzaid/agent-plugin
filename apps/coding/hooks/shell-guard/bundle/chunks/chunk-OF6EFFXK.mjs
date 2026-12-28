// Built from block-git-mutation.ts by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  BinAritOperator,
  BinCmdOperator,
  BinTestOperator,
  CaseOperator,
  ErrorCode,
  LangVariant,
  ParExpOperator,
  ParseError,
  RedirOperator,
  ShSyntaxError,
  UnAritOperator,
  UnTestOperator,
  getProcessor,
  walk
} from "./chunk-TE27HRC3.mjs";

// ../../../../node_modules/@zukhruf/shell/dist/nth.js
function nth(list, index) {
  const entry = list[index];
  if (entry === void 0)
    throw new RangeError(`The index ${index} is outside a list of ${list.length} entries.`);
  return entry;
}

// ../../../../node_modules/@zukhruf/shell/dist/npm-exec.js
var NPM_LOAD = { kind: "npm-load" };
var loaded = {};
function loadNpm() {
  loaded.parser ??= load().catch((error) => {
    delete loaded.parser;
    throw error;
  });
  return loaded.parser;
}
async function load() {
  const [{ default: Config }, { default: npmDefinitions }, { default: typeDefs }, { default: nopt }] = await Promise.all([
    import("./lib-PXUFBYBW.mjs"),
    import("./definitions-SNBVEX3I.mjs"),
    import("./type-defs-GZG47H5B.mjs"),
    import("./nopt-LZGYYW5C.mjs")
  ]);
  const { definitions, nerfDarts } = npmDefinitions;
  const shorthands = { ...npmDefinitions.shorthands };
  Object.setPrototypeOf(shorthands, null);
  return {
    nopt,
    definitions,
    nerfDarts,
    shorthands,
    types: Config.getTypesFromDefinitions(definitions).types,
    typeDefs,
    npxSwitches: /* @__PURE__ */ new Set([
      ...REMOVED_SWITCHES,
      ...Object.entries(definitions).filter(([, { type }]) => type === Boolean || Array.isArray(type) && type.includes(Boolean)).map(([key]) => key),
      "no-install",
      "quiet",
      "q",
      "version",
      "v",
      "help",
      "h"
    ])
  };
}
var INTERNAL = /* @__PURE__ */ new Set(["npm-version", "global-prefix", "local-prefix"]);
var EXEC = /* @__PURE__ */ new Set(["exec", "exe", "x"]);
var Abbreviation = class extends Error {
};
function parse(npm, args) {
  return npm.nopt.lib.nopt([...args], {
    types: npm.types,
    shorthands: npm.shorthands,
    typeDefs: npm.typeDefs,
    invalidHandler: () => {
    },
    unknownHandler: () => {
    },
    abbrevHandler: (short) => {
      throw new Abbreviation(short);
    }
  });
}
function unknownKey(npm, key) {
  if (Object.hasOwn(npm.definitions, key) || INTERNAL.has(key))
    return false;
  if (!key.includes(":"))
    return true;
  const base = key.slice(key.lastIndexOf(":") + 1);
  return !Object.hasOwn(npm.definitions, base) && !npm.nerfDarts.includes(base);
}
var PROGRAM_KEYS = ["script-shell", "node-options", "editor"];
var UNKNOWN = "\0";
function npmExec(npm, runs2, words) {
  const { args, origins } = runs2 === "npx" ? npxArgv(npm, words) : { args: [...words], origins: words.map((_, i) => i) };
  const unknown = (option) => ({ kind: "unknown-option", option });
  const none = { kind: "none", reads: words.length };
  const short = Object.keys(npm.shorthands).find((key2) => key2.length > 1 && args.includes(`-${key2}`));
  if (short !== void 0)
    return unknown(`-${short}`);
  let parsed;
  try {
    parsed = parse(npm, args);
  } catch (error) {
    if (error instanceof Abbreviation)
      return unknown(`--${error.message}`);
    throw error;
  }
  const key = Object.keys(parsed).find((name) => name !== "argv" && unknownKey(npm, name));
  if (key !== void 0)
    return unknown(`--${key}`);
  const [command3, ...rest] = parsed.argv.remain;
  if (command3 === void 0)
    return none;
  if (!command3.startsWith(UNKNOWN) && !EXEC.has(command3))
    return {
      kind: "none",
      reads: args.findIndex((_, i) => parse(npm, args.slice(0, i + 1)).argv.remain.length > 0) + 1
    };
  const positional = [];
  let left = 0;
  for (let i = 0; i < args.length; i += 1) {
    const read2 = nth(args, i);
    const open = parse(npm, [...args.slice(0, i), "-y"]).argv.remain.length === left;
    const remain = parse(npm, args.slice(0, i + 1)).argv.remain;
    if (remain.length > left) {
      const origin = origins[i];
      if (remain.at(-1) !== read2 || origin !== null && origin !== void 0 && words[origin] !== read2)
        return unknown((words[origin ?? -1] ?? read2).replace(/=.*/s, ""));
      positional.push(i);
    }
    left = remain.length;
    const value = read2.startsWith(UNKNOWN) ? read2 : read2.slice(read2.indexOf(`=${UNKNOWN}`) + 1);
    if (value.startsWith(UNKNOWN) && open && positional.indexOf(i) !== 1 && parsed["call"] !== value)
      return unknown(read2.replace(UNKNOWN, ""));
  }
  if (["versions", "version", "usage"].some((name) => Boolean(parsed[name])))
    return none;
  const program2 = PROGRAM_KEYS.find((name) => parsed[name] !== void 0);
  if (program2 !== void 0)
    return unknown(`--${program2}`);
  const nodeGyp = parsed["node-gyp"] !== void 0;
  const call2 = parsed["call"];
  if (typeof call2 === "string" && call2 !== "") {
    if (rest.length > 0)
      return call2.startsWith(UNKNOWN) ? unknown("--call") : none;
    return nodeGyp ? unknown("--node-gyp") : { kind: "call", script: call2 };
  }
  if (rest.length === 0)
    return nodeGyp ? unknown("--node-gyp") : { kind: "stdin" };
  return {
    kind: "command",
    words: positional.slice(1).map((i) => {
      const origin = nth(origins, i);
      if (origin === null)
        throw new Error(`npm exec runs the word ${nth(args, i)}, which the line does not hold`);
      return origin;
    }),
    nodeGyp
  };
}
var REMOVED_SWITCHES = /* @__PURE__ */ new Set([
  "always-spawn",
  "ignore-existing",
  "shell-auto-fallback"
]);
var REMOVED_OPTS = /* @__PURE__ */ new Set(["npm", "node-arg", "n"]);
var REMOVED = REMOVED_SWITCHES.union(REMOVED_OPTS);
var NPX_OPTS = /* @__PURE__ */ new Set([
  ...REMOVED_OPTS,
  "package",
  "p",
  "cache",
  "userconfig",
  "call",
  "c",
  "shell",
  "npm",
  "node-arg",
  "n"
]);
function npxArgv(npm, words) {
  const args = ["exec", ...words];
  const origins = [null, ...words.map((_, i) => i)];
  const replace = (at, count, ...added) => {
    origins.splice(at, count, ...added.map(() => origins[at] ?? null));
    args.splice(at, count, ...added);
  };
  for (let i = 1; i < args.length; i += 1) {
    const arg = nth(args, i);
    if (arg === "--")
      break;
    if (!arg.startsWith("-")) {
      args.splice(i, 0, "--");
      origins.splice(i, 0, null);
      break;
    }
    const [key = "", ...v] = arg.replace(/^-+/, "").split("=");
    const shorthand = npm.shorthands[key];
    if (key === "p")
      args[i] = ["--package", ...v].join("=");
    else if (key === "shell")
      args[i] = ["--script-shell", ...v].join("=");
    else if (key === "no-install")
      args[i] = "--yes=false";
    else if (shorthand !== void 0 && !REMOVED.has(key)) {
      replace(i, 1, ...shorthand, ...v.length > 0 ? [v.join("=")] : []);
      i -= 1;
      continue;
    }
    if (REMOVED.has(key)) {
      replace(i, 1);
      i -= 1;
    }
    if (v.length === 0 && !npm.npxSwitches.has(key) && (NPX_OPTS.has(key) || !(args[i + 1]?.startsWith("-") ?? false))) {
      if (REMOVED.has(key))
        replace(i + 1, 1);
      else
        i += 1;
    }
  }
  return { args, origins };
}

// ../../../../node_modules/@zukhruf/shell/dist/walk.js
import { isAbsolute as isAbsolute2, resolve as resolve2 } from "node:path/posix";

// ../../../../node_modules/@zukhruf/shell/dist/getopt.js
var MASK = "\0";
var unquote = (word) => word.replace(/^(['"])(.*)\1$/s, "$2");
var arguments_ = (short, letter) => {
  const at = short.indexOf(letter);
  if (at === -1 || letter === ":" || letter === ";")
    return void 0;
  if (short[at + 1] === ";")
    return "unless-option";
  if (short[at + 1] !== ":")
    return "none";
  return short[at + 2] === ":" ? "optional" : "required";
};
var NO_OPTION = /^(?:\{\}|[^-+$`"'\\*?[{])/;
var mayBeOption = ({ value, written }) => value === null && !NO_OPTION.test(unquote(written));
var mayBeEmpty = (attached) => attached.replaceAll(MASK, "") === "";
function readOptions(grammar, words, from) {
  const options = [];
  const operands2 = [];
  const startsOption = grammar.plus === true ? /^[-+]/ : /^-/;
  let j = from;
  for (; j < words.length; j += 1) {
    const token = nth(words, j);
    const word = unquote(token.written);
    if (word === "--") {
      j += 1;
      break;
    }
    const start = j;
    const value = (cut, next2) => cut < word.length ? token.value?.slice(cut) ?? null : next2 ? words[j += 1]?.value ?? null : null;
    if (word === "-" && arguments_(grammar.short, "-") === "none") {
      options.push({
        name: "-",
        sign: "-",
        value: null,
        at: start,
        cluster: "",
        next: start + 1
      });
      continue;
    }
    if (word.startsWith("--")) {
      const name = word.slice(2).replace(/=.*/s, "");
      const option = grammar.long.find((long) => long.name === name);
      const attached = word.includes("=");
      if (option === void 0 || option.arg === "none" && attached)
        return { kind: "unknown-option", option: `--${name}`, options };
      const given2 = attached ? token.value?.slice(name.length + 3) ?? null : value(word.length, option.arg === "required");
      options.push({
        name: option.alias === void 0 ? `--${name}` : `-${option.alias}`,
        sign: "-",
        value: given2,
        at: start,
        cluster: "",
        next: j + 1
      });
      continue;
    }
    if (!startsOption.test(word) || word.length < 2) {
      if (grammar.permute !== true)
        break;
      operands2.push(j);
      continue;
    }
    for (let k = 1; k < word.length; k += 1) {
      const letter = word.charAt(k);
      const arg = arguments_(grammar.short, letter);
      if (arg === void 0)
        return { kind: "unknown-option", option: `-${letter}`, options };
      const option = {
        name: `-${letter}`,
        sign: word.startsWith("+") ? "+" : "-",
        at: start,
        cluster: word.slice(1, k)
      };
      if (arg === "none") {
        options.push({ ...option, value: null, next: start + 1 });
        continue;
      }
      if (arg !== "optional" && k + 1 < word.length && token.value === null && mayBeEmpty(token.masked.slice(k + 1)))
        return { kind: "unknown-option", option: `-${letter}`, options };
      const given2 = arg === "unless-option" && k + 1 === word.length && startsOption.test(words[j + 1]?.value ?? "-") ? null : value(k + 1, arg !== "optional");
      options.push({ ...option, value: given2, next: j + 1 });
      break;
    }
  }
  return { kind: "options", options, operands: operands2, at: j };
}

// ../../../../node_modules/@zukhruf/shell/dist/words.js
var ASSIGNMENT_SHAPE = /^[a-z_]\w*(?:\[[^\]=]*\])?\+?=/i;
var SUBSCRIPTED = /^[a-z_]\w*\[/i;
function tildes(word, known, role) {
  const { options } = known;
  const { variant } = options;
  if (role === "any")
    return "unknown";
  if (role === "assignment")
    return "colons";
  if (role === "element")
    return variant === "zsh" ? "colons" : "none";
  if (variant === "zsh")
    return "unknown";
  const [first2] = word.parts;
  if (first2?.type !== "Lit")
    return "none";
  const end = word.parts.findIndex((part) => part.type !== "Lit");
  const head = word.parts.slice(0, end === -1 ? void 0 : end).map((part) => part.type === "Lit" ? part.value : "").join("");
  if (!ASSIGNMENT_SHAPE.test(head))
    return SUBSCRIPTED.test(head) ? "unknown" : "none";
  if (!ASSIGNMENT_SHAPE.test(first2.value))
    return "unknown";
  if (options.posix === true)
    return "none";
  return options.posix === false && variant === "bash" ? "equals" : "unknown";
}
function literalValue(raw, i, last, tildes2, known) {
  if (equalsExpands(raw, i, last, tildes2, known.options))
    return null;
  const marks = [];
  for (const { index } of raw.matchAll(/~/g)) {
    if (index === 0) {
      if (i === 0)
        marks.push(index);
      continue;
    }
    const before = raw[index - 1];
    if (before !== ":" && before !== "=")
      continue;
    if (tildes2 === "unknown")
      return null;
    const expands = before === ":" ? tildes2 !== "none" : tildes2 === "equals" && i === 0 && raw.indexOf("=") === index - 1;
    if (!expands)
      continue;
    if (raw[index - 2] === "\\")
      return null;
    marks.push(index);
  }
  if (marks.length === 0)
    return unescape(raw);
  const home2 = homeFolder(known.variables);
  if (home2 === null)
    return null;
  const ends = tildes2 === "colons" || tildes2 === "equals" ? /[/:]/ : /\//;
  let out = "";
  let from = 0;
  for (const mark of marks) {
    const rest = raw.slice(mark + 1);
    const end = rest.search(ends);
    if (end > 0 || end === -1 && (rest !== "" || !last))
      return null;
    out += unescape(raw.slice(from, mark)) + home2;
    from = mark + 1;
  }
  return out + unescape(raw.slice(from));
}
function equalsExpands(raw, i, last, tildes2, options) {
  if (options.variant !== "zsh")
    return false;
  for (const { index } of raw.matchAll(/=/g)) {
    const named2 = index + 1 < raw.length || !last;
    if (!named2)
      continue;
    if (index === 0) {
      if (i === 0)
        return true;
      continue;
    }
    const before = raw[index - 1];
    if (before !== ":" && before !== "=")
      continue;
    if (tildes2 === "unknown" || before === ":" && tildes2 === "colons")
      return true;
  }
  return false;
}
function homeFolder(variables) {
  const { set } = variables.get("HOME");
  return set?.paths === "all" ? set.text : null;
}
var nodeText = (source, node) => source.subarray(node.start, node.end).toString();
var unescape = (text) => text.replaceAll(/\\(.)/gs, (_, ch) => ch === "\n" ? "" : ch);
var unescapeDouble = (text) => text.replaceAll(/\\([$`"\\\n])/g, (_, ch) => ch === "\n" ? "" : ch);
var ANSI_C = {
  a: "\x07",
  b: "\b",
  e: "\x1B",
  E: "\x1B",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "	",
  v: "\v",
  "\\": "\\",
  "'": "'",
  '"': '"',
  "?": "?"
};
var ANSI_C_ESCAPE = /\\(?:([0-7]{1,3})|x([\dA-Fa-f]{1,2})|u([\dA-Fa-f]{1,4})|U([\dA-Fa-f]{1,8})|c(.)|(.))/gs;
var unescapeAnsiC = (text) => (
  // An argument is a C string: bash cuts it at a decoded NUL, `$'a\0b'` is `a`.
  nth(text.replaceAll(ANSI_C_ESCAPE, (escape, octal, hex, u4, u8, control, other) => {
    if (octal !== void 0)
      return String.fromCharCode(Number.parseInt(octal, 8) & 255);
    if (hex !== void 0)
      return String.fromCharCode(Number.parseInt(hex, 16));
    const point = u4 ?? u8;
    if (point !== void 0) {
      const code = Number.parseInt(point, 16);
      return code <= 1114111 ? String.fromCodePoint(code) : escape;
    }
    if (control !== void 0)
      return control === "?" ? "\x7F" : String.fromCharCode(control.charCodeAt(0) & 31);
    return ANSI_C[other ?? ""] ?? escape;
  }).split("\0"), 0)
);
function parameterName(source, part) {
  const name = /^\$(?:([a-z_]\w*|[1-9#@*])|\{[=~]*([a-z_]\w*|\d+|[#@*])\})$/i.exec(nodeText(source, part));
  return name?.[1] ?? name?.[2] ?? null;
}
function joiner(known) {
  const ifs = known.variables.value("IFS");
  if (ifs === void 0)
    return " ";
  if (ifs === null)
    return null;
  const first2 = ifs.codePointAt(0);
  return first2 === void 0 ? "" : String.fromCodePoint(first2);
}
function positionalValue(key, known) {
  const { positional } = known;
  if (positional === null)
    return null;
  if (key === "#")
    return String(positional.length);
  if (key === "@")
    return positional.length === 1 ? nth(positional, 0) : null;
  if (key === "*") {
    const between = joiner(known);
    return between === null || positional.includes(null) ? null : positional.join(between);
  }
  const at = Number(key);
  if (at === 0)
    return null;
  return at > positional.length ? "" : nth(positional, at - 1);
}
function paramValue(source, part, known) {
  const key = parameterName(source, part);
  if (key === null)
    return null;
  if (!/^[a-z_]/i.test(key))
    return positionalValue(key, known);
  return known.variables.value(key) ?? null;
}
var DECIMAL = /^-?(?:0|[1-9]\d*)$/;
function arithmValue(source, x, known) {
  if (x === null)
    return null;
  if (x.type === "ParenArithm")
    return arithmValue(source, x.x, known);
  if (x.type === "Word") {
    const [part, ...others] = x.parts;
    if (part === void 0 || others.length > 0)
      return null;
    const value2 = part.type === "ParamExp" ? paramValue(source, part, known) : part.type === "Lit" && /^[a-z_]\w*$/i.test(part.value) ? known.variables.value(part.value) ?? null : part.type === "Lit" ? part.value : null;
    return value2 !== null && DECIMAL.test(value2) ? BigInt.asIntN(64, BigInt(value2)) : null;
  }
  if (x.type === "UnaryArithm") {
    const value2 = arithmValue(source, x.x, known);
    if (value2 === null || x.post)
      return null;
    if (x.op === UnAritOperator.Plus)
      return value2;
    return x.op === UnAritOperator.Minus ? BigInt.asIntN(64, -value2) : null;
  }
  if (x.type !== "BinaryArithm")
    return null;
  const left = arithmValue(source, x.x, known);
  const right = arithmValue(source, x.y, known);
  if (left === null || right === null)
    return null;
  const divides = x.op === BinAritOperator.Quo || x.op === BinAritOperator.Rem;
  if (divides && right === 0n)
    return null;
  const value = x.op === BinAritOperator.Add ? left + right : x.op === BinAritOperator.Sub ? left - right : x.op === BinAritOperator.Mul ? left * right : x.op === BinAritOperator.Quo ? left / right : x.op === BinAritOperator.Rem ? left % right : null;
  return value === null ? null : BigInt.asIntN(64, value);
}
function partValue(source, part, i, last, known, tildes2) {
  if (part.type === "Lit")
    return tildes2 === "quoted" ? unescapeDouble(part.value) : literalValue(part.value, i, last, tildes2, known);
  if (part.type === "SglQuoted")
    return part.dollar ? unescapeAnsiC(part.value) : part.value;
  if (part.type === "DblQuoted")
    return quotedValue(source, part, known);
  if (part.type === "ParamExp")
    return paramValue(source, part, known);
  if (part.type === "ArithmExp" && !part.unsigned)
    return arithmValue(source, part.x, known)?.toString() ?? null;
  return null;
}
function wordValue(source, word, known, role) {
  return partsValue(source, word, known, tildes(word, known, role));
}
var quotedValue = (source, word, known) => partsValue(source, word, known, "quoted");
function partsValue(source, word, known, tildes2) {
  let out = "";
  for (const [i, part] of word.parts.entries()) {
    const last = i === word.parts.length - 1;
    const value = partValue(source, part, i, last, known, tildes2);
    if (value === null)
      return null;
    out += value;
  }
  return out;
}
var PATTERN = /[*?]|\[.*\]|[@+!]\(/s;
var ZSH_EXPANDS = /[*(|<[?^#]|^[~=]/;
var unquotedLiteral = (value) => value.replaceAll(/\\./gs, "_");
function expandsBraces(text) {
  for (const { index } of text.matchAll(/\{/g)) {
    let depth = 0;
    let separated = false;
    for (const [mark] of text.slice(index + 1).matchAll(/[{},]|\.\./g))
      if (mark === "{")
        depth += 1;
      else if (depth > 0)
        depth -= mark === "}" ? 1 : 0;
      else if (mark !== "}")
        separated = true;
      else if (separated)
        return true;
  }
  return false;
}
var DEFAULT_IFS = " 	\n";
var IFS_WHITESPACE = new Set(DEFAULT_IFS);
function splitOnIfs(value, ifs) {
  const escaped = (chars2) => chars2.map((ch) => RegExp.escape(ch));
  const chars = [...new Set(ifs)];
  const white = escaped(chars.filter((ch) => IFS_WHITESPACE.has(ch))).join("");
  const hard = escaped(chars.filter((ch) => !IFS_WHITESPACE.has(ch))).join("");
  const delimiters = [
    ...hard === "" ? [] : [white === "" ? `[${hard}]` : `[${white}]*[${hard}][${white}]*`],
    ...white === "" ? [] : [`[${white}]+`]
  ];
  if (delimiters.length === 0)
    return [{ piece: value, hard: false }];
  const pieces = [];
  let from = 0;
  let hardBefore = false;
  for (const match of value.matchAll(new RegExp(delimiters.join("|"), "gu"))) {
    pieces.push({ piece: value.slice(from, match.index), hard: hardBefore });
    from = match.index + match[0].length;
    hardBefore = /[^ \t\n]/.test(match[0]);
  }
  pieces.push({ piece: value.slice(from), hard: hardBefore });
  return pieces;
}
function separators(known) {
  const set = known.variables.value("IFS");
  if (set === void 0)
    return DEFAULT_IFS;
  return known.options.variant === "zsh" && set !== DEFAULT_IFS ? null : set;
}
function quotedMany(source, part, { variables }) {
  if (part.type !== "ParamExp")
    return false;
  const text = nodeText(source, part);
  const indirect = /^\$\{!([a-z_]\w*)\}$/i.exec(text)?.[1];
  if (indirect !== void 0) {
    const { set, nameref } = variables.get(indirect);
    const names = set?.paths === "all" && nameref === void 0 ? set.text : null;
    if (names !== null && /^[a-z_]\w*$/i.test(names))
      return variables.target(names) === null;
  }
  return part.flags !== null || part.split === 1 || /@|\$\{!(?!#\}|\w+(?:\*|\[\*\])\})/.test(text) || !part.length && text.matchAll(/[a-z_]\w*/gi).some(([name]) => variables.target(name) === null);
}
var isEachParameter = (source, part) => part.type === "ParamExp" && parameterName(source, part) === "@";
var holdsEachParameter = (source, part) => part.type === "DblQuoted" && part.parts.some((inner) => isEachParameter(source, inner));
var splitsInQuotes = (source, part) => part.type === "ArithmExp" || part.type === "ParamExp" && /^\$(?:[?#$!-]|\{(?:[?#$-]|![:}]))/.test(nodeText(source, part));
var SPLIT = /* @__PURE__ */ new Set([
  "ArithmExp",
  "CmdSubst",
  "ParamExp"
]);
var isSplit = (source, word) => word.parts.some((part) => SPLIT.has(part.type) || holdsEachParameter(source, part));
var READONLY_NUMBERS = /* @__PURE__ */ new Set(["EUID", "PPID", "UID"]);
function isOneWord(source, word, part, { options }, ifs) {
  if (part.type === "ProcSubst")
    return ifs === DEFAULT_IFS || ifs === "" || !isSplit(source, word);
  if (ifs === null)
    return false;
  if (part.type === "ArithmExp")
    return !part.unsigned && !/[-\d]/.test(ifs);
  return part.type === "ParamExp" && !/\d/.test(ifs) && (part.length || /^\$(?:[?$#]|\{[?$#]\})$/.test(nodeText(source, part)) || options.variant === "bash" && READONLY_NUMBERS.has(parameterName(source, part) ?? ""));
}
var zshSetting = (flag, option) => flag === 0 ? option : flag === 1;
function argumentFields(source, word, known, role) {
  const { options, positional } = known;
  const tilde = tildes(word, known, role);
  const ifs = separators(known);
  const fields = [];
  let field = "";
  let open = false;
  let unquoted = "";
  let matched = false;
  const add2 = (value, text) => {
    field = field === null || value === null ? null : field + value;
    unquoted += text;
  };
  const end = () => {
    fields.push(field);
    matched ||= PATTERN.test(unquoted);
    field = "";
    unquoted = "";
    open = false;
  };
  for (const [i, part] of word.parts.entries()) {
    const last = i === word.parts.length - 1;
    if (part.type === "DblQuoted") {
      if ((ifs === null || /[-\w]/.test(ifs)) && holdsEachParameter(source, part) && part.parts.some((inner) => splitsInQuotes(source, inner)))
        return null;
      if (positional?.length === 0 && holdsEachParameter(source, part)) {
        const others = part.parts.filter((inner) => !isEachParameter(source, inner));
        if (others.length === 0)
          continue;
        if (others.some((inner) => quotedMany(source, inner, known)))
          return null;
        const values4 = others.map((inner) => partValue(source, inner, i, last, known, "quoted"));
        if (values4.every((value) => value === null || value === ""))
          return null;
        for (const value of values4)
          add2(value, "_");
        open = true;
        continue;
      }
      open = true;
      for (const inner of part.parts) {
        if (isEachParameter(source, inner)) {
          if (positional === null)
            return null;
          for (const [k, value] of positional.entries()) {
            if (k > 0)
              end();
            add2(value, "_");
            open = true;
          }
          continue;
        }
        if (quotedMany(source, inner, known))
          return null;
        add2(partValue(source, inner, i, last, known, "quoted"), "_");
      }
      continue;
    }
    if (part.type === "Lit" || part.type === "SglQuoted") {
      const value = partValue(source, part, i, last, known, tilde);
      if (value === null && i === 0 && nodeText(source, part).startsWith("~") && (ifs === null || ifs.includes("~")) && isSplit(source, word))
        return null;
      add2(value, part.type === "Lit" ? unquotedLiteral(part.value).split(PATTERN).join("_") : "_");
      open = true;
      continue;
    }
    if (isOneWord(source, word, part, known, ifs) && partValue(source, part, i, last, known, tilde) === null) {
      add2(null, "_");
      open = true;
      continue;
    }
    if (part.type !== "ParamExp" && !(part.type === "ArithmExp" && !part.unsigned))
      return null;
    const name = part.type === "ParamExp" ? parameterName(source, part) : null;
    const values3 = name === "@" || name === "*" ? positional : [partValue(source, part, i, last, known, tilde)];
    if (values3 === null)
      return null;
    if (values3.length > 1 && ifs !== DEFAULT_IFS && ifs !== null && ifs !== "" && values3.some((value) => value !== null && (ifs.includes(value.slice(0, 1)) || ifs.includes(value.slice(-1)))))
      return null;
    let splits = true;
    let globs = true;
    if (options.variant === "zsh" && part.type === "ParamExp") {
      splits = zshSetting(part.split, options.shWordSplit);
      globs = zshSetting(part.globSubst, options.globSubst);
    }
    for (const [k, value] of values3.entries()) {
      if (value === null)
        return null;
      if (k > 0 && open)
        end();
      let pieces = [{ piece: value, hard: false }];
      if (splits !== false) {
        if (ifs === null)
          return null;
        const split = splitOnIfs(value, ifs);
        if (splits === null && split.length > 1)
          return null;
        if (splits === true)
          pieces = split;
      }
      for (const [j, { piece, hard }] of pieces.entries()) {
        if (j > 0 && (open || hard))
          end();
        add2(piece, globs === false ? "_" : piece);
        if (options.variant === "zsh" && globs !== false)
          matched ||= ZSH_EXPANDS.test(piece);
        if (piece !== "")
          open = true;
      }
    }
  }
  if (open)
    end();
  return matched ? null : fields;
}
var wordFields = (source, word, known, role) => knownFields(word, argumentFields(source, word, known, role));
function knownFields(word, fields) {
  if (holdsPattern(word))
    return null;
  return fields?.every((value) => value !== null) ? fields : null;
}
function holdsPattern(word) {
  const unquoted = word.parts.map((part) => part.type === "Lit" ? unquotedLiteral(part.value) : "_").join("");
  return expandsBraces(unquoted) || PATTERN.test(unquoted);
}
function positionalFrom(words) {
  const all = [];
  for (const { node, fields } of words) {
    if (holdsPattern(node) || fields === null)
      return null;
    all.push(...fields);
  }
  return all;
}
function maskedText(source, word, known) {
  const masked = (part, quoted) => {
    if (part.type === "Lit")
      return quoted ? unescapeDouble(part.value) : unescape(part.value);
    if (part.type === "SglQuoted")
      return part.dollar ? unescapeAnsiC(part.value) : part.value;
    if (part.type === "DblQuoted")
      return part.parts.map((inner) => masked(inner, true)).join("");
    return isOneWord(source, word, part, known, "") ? "0" : MASK;
  };
  return word.parts.map((part) => masked(part, false)).join("");
}
function scriptText(source, word) {
  return word.parts.map((part) => {
    if (part.type === "Lit")
      return unescape(part.value);
    if (part.type === "SglQuoted")
      return part.dollar ? unescapeAnsiC(part.value) : part.value;
    if (part.type === "DblQuoted")
      return unescapeDouble(nodeText(source, part).slice(1, -1));
    return nodeText(source, part);
  }).join("");
}
var commandWords = (source, node, fields) => (fields ?? [null]).map((value) => valueWord(source, node, value));
var toWord = (source, node, known, role) => valueWord(source, node, wordValue(source, node, known, role));
function valueWord(source, node, value) {
  const text = scriptText(source, node);
  return value === null ? { kind: "unknown", text, node } : { kind: "known", value, text, node };
}
function assignedWord(source, assign, known) {
  if (assign.value)
    return toWord(source, assign.value, known, "assignment");
  return {
    kind: "known",
    value: "",
    text: "",
    node: { type: "Word", start: assign.end, end: assign.end, parts: [] }
  };
}
function heredocBody(source, word) {
  return word.parts.map((part) => part.type === "Lit" ? part.value : nodeText(source, part)).join("");
}
function stdinText(source, stmt) {
  const redirect = stmt.redirs.findLast((redirect2) => (redirect2.n === null || redirect2.n.value === "0") && (STDIN_TEXT.has(redirect2.op) || STDIN_FROM_FILE.has(redirect2.op)));
  if (redirect?.hdoc)
    return heredocBody(source, redirect.hdoc);
  if (redirect?.op === RedirOperator.WordHdoc && redirect.word)
    return scriptText(source, redirect.word);
  return null;
}
var unescapeHeredoc = (text) => text.replaceAll(/\\([$`\\\n])/g, (_, ch) => ch === "\n" ? "" : ch);
var literalHeredoc = (delimiter) => delimiter?.parts.some((part) => part.type !== "Lit" || part.value.includes("\\")) ?? false;
var UNKNOWN2 = { kind: "unknown" };
var STDIN_FROM_FILE = /* @__PURE__ */ new Set([
  RedirOperator.RdrIn,
  RedirOperator.RdrInOut,
  RedirOperator.DplIn
]);
var STDIN_TEXT = /* @__PURE__ */ new Set([
  RedirOperator.Hdoc,
  RedirOperator.DashHdoc,
  RedirOperator.WordHdoc
]);
function stdinFed(source, script, stmt, known) {
  let fed = { kind: "none" };
  for (const redirect of stmt.redirs) {
    if (redirect.n !== null && redirect.n.value !== "0")
      continue;
    if ((redirect.op === RedirOperator.Hdoc || redirect.op === RedirOperator.DashHdoc) && redirect.hdoc) {
      if (literalHeredoc(redirect.word)) {
        fed = {
          kind: "text",
          text: heredocBody(source, redirect.hdoc),
          source: { kind: "heredoc", in: script }
        };
        continue;
      }
      const values3 = redirect.hdoc.parts.map((part) => part.type === "Lit" ? unescapeHeredoc(part.value) : part.type === "ParamExp" ? paramValue(source, part, known) : part.type === "ArithmExp" && !part.unsigned ? arithmValue(source, part.x, known)?.toString() ?? null : null);
      fed = values3.every((value) => value !== null) ? {
        kind: "text",
        text: values3.join(""),
        source: { kind: "heredoc", in: script }
      } : UNKNOWN2;
    } else if (redirect.op === RedirOperator.WordHdoc && redirect.word) {
      const value = wordValue(source, redirect.word, known, "word");
      fed = value === null ? UNKNOWN2 : {
        kind: "text",
        text: `${value}
`,
        source: { kind: "here-string", in: script }
      };
    } else if (redirect.op === RedirOperator.DplIn)
      fed = redirect.word !== null && nodeText(source, redirect.word) === "-" ? { kind: "none" } : UNKNOWN2;
    else if (STDIN_FROM_FILE.has(redirect.op))
      fed = redirect.word !== null && wordValue(source, redirect.word, known, "word") === "/dev/null" ? {
        kind: "text",
        text: "",
        source: { kind: "file", path: "/dev/null" }
      } : UNKNOWN2;
  }
  return fed;
}
var STDOUT_TO_FILE = /* @__PURE__ */ new Set([
  RedirOperator.RdrOut,
  RedirOperator.AppOut,
  RedirOperator.RdrClob,
  RedirOperator.AppClob
]);
var ALL_TO_FILE = /* @__PURE__ */ new Set([
  RedirOperator.RdrAll,
  RedirOperator.RdrAllClob,
  RedirOperator.AppAll,
  RedirOperator.AppAllClob
]);
function stdoutToFile(source, redirect) {
  if (ALL_TO_FILE.has(redirect.op))
    return true;
  const fd = redirect.n?.value ?? "";
  if (fd !== "" && fd !== "1")
    return false;
  if (STDOUT_TO_FILE.has(redirect.op))
    return true;
  return redirect.op === RedirOperator.DplOut && redirect.word !== null && !/^(?:\d+|-)$/.test(nodeText(source, redirect.word));
}

// ../../../../node_modules/@zukhruf/shell/dist/conditional.js
var not = (status) => status === null ? null : !status;
function integers(a, b) {
  if (!DECIMAL.test(a) || !DECIMAL.test(b))
    return null;
  const [x, y] = [BigInt(a), BigInt(b)];
  const fits = (n) => n === BigInt.asIntN(64, n);
  return fits(x) && fits(y) ? [x, y] : null;
}
var INTEGER = /* @__PURE__ */ new Map([
  ["-eq", (x, y) => x === y],
  ["-ne", (x, y) => x !== y],
  ["-lt", (x, y) => x < y],
  ["-le", (x, y) => x <= y],
  ["-gt", (x, y) => x > y],
  ["-ge", (x, y) => x >= y]
]);
var INTEGER_OPERATORS = /* @__PURE__ */ new Map([
  [BinTestOperator.TsEql, "-eq"],
  [BinTestOperator.TsNeq, "-ne"],
  [BinTestOperator.TsLss, "-lt"],
  [BinTestOperator.TsLeq, "-le"],
  [BinTestOperator.TsGtr, "-gt"],
  [BinTestOperator.TsGeq, "-ge"]
]);
function binary(a, op, b, variant) {
  if (op === "=" || op === "==" && variant === "bash")
    return a === b;
  if (op === "!=")
    return a !== b;
  if (op === "-a")
    return a !== "" && b !== "";
  if (op === "-o")
    return a !== "" || b !== "";
  const compare = INTEGER.get(op);
  if (compare !== void 0) {
    const read2 = integers(a, b);
    return read2 === null ? null : compare(...read2);
  }
  if (["==", "<", ">", "-ef", "-nt", "-ot"].includes(op))
    return null;
  return void 0;
}
var operatorFirst = (a) => a === "!" || a === "(" || a.startsWith("-") && a.length > 1;
function operands(args, variant) {
  const [a = "", b = "", c = "", d = ""] = args;
  switch (args.length) {
    case 0:
      return false;
    case 1:
      return a !== "";
    case 2:
      if (a === "!")
        return b === "";
      if (a === "-n")
        return b !== "";
      if (a === "-z")
        return b === "";
      return null;
    case 3: {
      if (variant !== "bash" && (b === "-a" || b === "-o") && operatorFirst(a))
        return null;
      const tested2 = binary(a, b, c, variant);
      if (tested2 !== void 0)
        return tested2;
      if (a === "!")
        return not(operands([b, c], variant));
      if (a === "(" && c === ")")
        return b !== "";
      return null;
    }
    case 4:
      if (a === "!")
        return not(operands([b, c, d], variant));
      if (a === "(" && d === ")")
        return operands([b, c], variant);
      return null;
    default:
      return null;
  }
}
var ttyDefault = (options) => options.variant === "zsh";
function testStatus(name, args, options) {
  const given2 = name === "[" ? args.slice(0, -1) : args;
  if (name === "[" && args.at(-1) !== "]")
    return null;
  const known = given2.filter((arg) => arg !== null);
  if (known.length !== given2.length)
    return null;
  if (ttyDefault(options) && known.includes("-t"))
    return null;
  return operands(known, options.variant);
}
var caseless = (options) => options.variant === "bash";
function conditionalStatus(x, options, word) {
  if (x === null)
    return null;
  const status = (y) => conditionalStatus(y, options, word);
  switch (x.type) {
    case "Word": {
      const { value } = word(x);
      return value === null ? null : value !== "";
    }
    case "ParenTest":
      return status(x.x);
    case "UnaryTest": {
      if (x.op === UnTestOperator.TsNot)
        return not(status(x.x));
      if (x.x?.type !== "Word")
        return null;
      const { value } = word(x.x);
      if (value === null)
        return null;
      if (x.op === UnTestOperator.TsEmpStr)
        return value === "";
      if (x.op === UnTestOperator.TsNempStr)
        return value !== "";
      return null;
    }
    case "BinaryTest": {
      if (x.op === BinTestOperator.AndTest) {
        const left = status(x.x);
        if (left === false)
          return false;
        const right = status(x.y);
        if (right === false)
          return false;
        return left === true ? right : null;
      }
      if (x.op === BinTestOperator.OrTest) {
        const left = status(x.x);
        if (left === true)
          return true;
        const right = status(x.y);
        if (right === true)
          return true;
        return left === false ? right : null;
      }
      if (x.x?.type !== "Word" || x.y?.type !== "Word")
        return null;
      const a = word(x.x);
      const b = word(x.y);
      if (a.value === null || b.value === null)
        return null;
      if (x.op === BinTestOperator.TsMatch || x.op === BinTestOperator.TsMatchShort || x.op === BinTestOperator.TsNoMatch) {
        if (!b.literal)
          return null;
        if (a.value !== b.value && caseless(options))
          return null;
        return a.value === b.value === (x.op !== BinTestOperator.TsNoMatch);
      }
      const compare = INTEGER.get(INTEGER_OPERATORS.get(x.op) ?? "");
      if (compare === void 0)
        return null;
      const read2 = integers(a.value, b.value);
      return read2 === null ? null : compare(...read2);
    }
  }
}

// ../../../../node_modules/@zukhruf/shell/dist/options.js
function substituted(options) {
  if (options.variant === "zsh" || options.errexit === false)
    return options;
  if (options.posix === true)
    return options;
  return { ...options, errexit: options.posix === false ? false : null };
}
var isBashOptions = (options) => options.variant === "bash" || options.variant === "posix";
var BASH_FIELDS = [
  "allexport",
  "errexit",
  "physical",
  "posix",
  "cdableVars",
  "lastpipe",
  "sourcepath",
  "privileged"
];
var ZSH_FIELDS = [
  "allexport",
  "errexit",
  "chaseLinks",
  "chaseDots",
  "cdableVars",
  "localOptions",
  "shOptionLetters",
  "rcs",
  "shWordSplit",
  "globSubst",
  "privileged"
];
var ALL_FIELDS = [...BASH_FIELDS, ...ZSH_FIELDS];
var isBashField = (field) => BASH_FIELDS.some((each) => each === field);
var isZshField = (field) => ZSH_FIELDS.some((each) => each === field);
function stateOf(options, field) {
  if (options.variant === "zsh")
    return isZshField(field) ? options[field] : void 0;
  return isBashField(field) ? options[field] : void 0;
}
function write(options, field, state) {
  if (options.variant === "zsh")
    return isZshField(field) ? { ...options, [field]: state } : options;
  return isBashField(field) ? { ...options, [field]: state } : options;
}
function zip(a, b, state) {
  let options = a;
  for (const field of ALL_FIELDS) {
    const x = stateOf(a, field);
    const y = stateOf(b, field);
    if (x !== void 0 && y !== void 0)
      options = write(options, field, state(x, y));
  }
  return options;
}
var sameOptions = (a, b) => a.variant === b.variant && ALL_FIELDS.every((field) => stateOf(a, field) === stateOf(b, field));
var joinOptions = (a, b) => zip(a, b, (x, y) => x === y ? x : null);
var forgetOptions = (options) => zip(options, options, () => null);
var ZSH_DEFAULTS = {
  variant: "zsh",
  allexport: false,
  errexit: false,
  chaseLinks: false,
  chaseDots: false,
  cdableVars: false,
  localOptions: false,
  shOptionLetters: false,
  rcs: true,
  shWordSplit: false,
  globSubst: false,
  privileged: false
};
function defaults(variant) {
  if (variant === "zsh")
    return ZSH_DEFAULTS;
  return {
    variant,
    allexport: false,
    errexit: false,
    physical: false,
    posix: variant === "posix",
    cdableVars: false,
    lastpipe: false,
    sourcepath: true,
    privileged: false
  };
}
function startOptions(variant, environment) {
  const options = defaults(variant);
  if (!isBashOptions(options))
    return options;
  const read2 = (name) => {
    const value = environment.variables.get(name);
    if (value?.kind === "unset" || value === void 0 && environment.rest === "unset")
      return () => false;
    if (value?.kind !== "set")
      return () => null;
    const names = value.value.split(":");
    return (option) => names.includes(option);
  };
  const shellopts = read2("SHELLOPTS");
  const bashopts = read2("BASHOPTS");
  const posixly = environment.variables.get("POSIXLY_CORRECT");
  const turns = (on) => {
    if (on === false)
      return false;
    return on === true && variant === "bash" ? true : null;
  };
  const posixSet = turns(shellopts("posix"));
  let posix = false;
  if (variant === "posix" || posixSet === true || posixly?.kind === "set")
    posix = true;
  else if (posixSet === null || given(posixly, environment.rest))
    posix = null;
  return {
    ...options,
    allexport: turns(shellopts("allexport")),
    errexit: turns(shellopts("errexit")),
    physical: turns(shellopts("physical")),
    posix,
    cdableVars: turns(bashopts("cdable_vars")),
    lastpipe: turns(bashopts("lastpipe")),
    privileged: turns(shellopts("privileged"))
  };
}
function flagged(start, flags) {
  const options = flags(start);
  if (options.variant === "zsh")
    return options;
  if (start.variant === "zsh")
    return options;
  const own = flags(defaults(start.variant));
  if (!isBashOptions(own))
    return options;
  const plain = (given2, set) => {
    if (given2 === true)
      return true;
    return given2 === null && set !== true ? null : set;
  };
  const privileged = plain(start.privileged, options.privileged);
  const keep = (field) => {
    const given2 = start[field];
    if (given2 === false || privileged === false)
      return plain(given2, options[field]);
    return own[field] === true ? true : null;
  };
  return {
    ...options,
    privileged,
    allexport: keep("allexport"),
    errexit: keep("errexit"),
    physical: keep("physical"),
    posix: keep("posix"),
    cdableVars: keep("cdableVars"),
    lastpipe: keep("lastpipe"),
    sourcepath: options.sourcepath === start.sourcepath ? start.sourcepath : null
  };
}
var given = (value, rest) => value === void 0 ? rest === "unknown" : value.kind === "unknown" || value.kind === "maybe-unset";
var LETTERS = {
  bash: { a: "allexport", e: "errexit", P: "physical", p: "privileged" },
  posix: { a: "allexport", e: "errexit", P: "physical", p: "privileged" },
  zsh: {
    a: "allexport",
    e: "errexit",
    w: "chaseLinks",
    T: "cdableVars",
    f: "rcs",
    y: "shWordSplit",
    p: "privileged"
  },
  "zsh-sh": { a: "allexport", e: "errexit", p: "privileged" }
};
function named(variant, name, kind) {
  if (variant === "zsh") {
    const plain = name.toLowerCase().replaceAll("_", "");
    const field2 = ZSH_NAMES[plain];
    if (field2 !== void 0)
      return { field: field2, on: true };
    const negated = plain.startsWith("no") ? ZSH_NAMES[plain.slice(2)] : void 0;
    return negated === void 0 ? void 0 : { field: negated, on: false };
  }
  const table = kind === "shopt" ? BASH_SHOPT : BASH_SET;
  const field = table[name];
  return field === void 0 ? void 0 : { field, on: true };
}
var BASH_SET = {
  allexport: "allexport",
  errexit: "errexit",
  physical: "physical",
  posix: "posix",
  privileged: "privileged"
};
var BASH_SHOPT = {
  cdable_vars: "cdableVars",
  lastpipe: "lastpipe",
  sourcepath: "sourcepath"
};
var ZSH_NAMES = {
  allexport: "allexport",
  errexit: "errexit",
  chaselinks: "chaseLinks",
  physical: "chaseLinks",
  shoptionletters: "shOptionLetters",
  chasedots: "chaseDots",
  cdablevars: "cdableVars",
  localoptions: "localOptions",
  rcs: "rcs",
  shwordsplit: "shWordSplit",
  globsubst: "globSubst",
  privileged: "privileged"
};
var setLetter = (options, letter, on) => {
  if (options.variant !== "zsh") {
    const field = LETTERS[options.variant][letter];
    return field === void 0 ? options : write(options, field, on);
  }
  const zsh = LETTERS.zsh[letter];
  const ksh = LETTERS["zsh-sh"][letter];
  const { shOptionLetters } = options;
  if (zsh === ksh || shOptionLetters !== null) {
    const field = shOptionLetters === true ? ksh : zsh;
    return field === void 0 ? options : write(options, field, field === "rcs" ? !on : on);
  }
  let changed = options;
  for (const field of [zsh, ksh])
    if (field !== void 0)
      changed = write(changed, field, null);
  return changed;
};
function setNamed(options, name, on, kind = "set") {
  if (name === null)
    return forgetNamed(options, kind);
  const found = named(options.variant, name, kind);
  if (found === void 0)
    return options;
  const state = found.on === on;
  const dashLacks = options.variant === "posix" && kind !== "set";
  return write(options, found.field, dashLacks && stateOf(options, found.field) !== state ? null : state);
}
function forgetNamed(options, kind) {
  if (!isBashOptions(options))
    return forgetOptions(options);
  return kind === "shopt" ? {
    ...options,
    cdableVars: null,
    lastpipe: null,
    sourcepath: null
  } : {
    ...options,
    allexport: null,
    errexit: null,
    physical: null,
    posix: null,
    privileged: null
  };
}
function restored(saved, now) {
  if (isBashOptions(saved) && isBashOptions(now))
    return {
      ...saved,
      cdableVars: now.cdableVars,
      lastpipe: now.lastpipe,
      sourcepath: now.sourcepath
    };
  return saved;
}
function chases(options) {
  if (options.variant !== "zsh")
    return { links: options.physical, dots: options.physical };
  const { chaseLinks, chaseDots } = options;
  let dots = null;
  if (chaseLinks === true || chaseDots === true)
    dots = true;
  else if (chaseLinks === false && chaseDots === false)
    dots = false;
  return { links: chaseLinks, dots };
}

// ../../../../node_modules/@zukhruf/shell/dist/maintained.js
var UNTRACKED = { start: "unknown" };
function tracked(rows, name) {
  const row = rows.get(name);
  return row?.start === "unknown" ? void 0 : row;
}
var START_RULES = [
  "kept",
  "exported",
  "given"
];
function maintained(starts2, untracked, facts) {
  const rows = /* @__PURE__ */ new Map();
  for (const start of START_RULES)
    for (const name of starts2[start] ?? [])
      rows.set(name, {
        start,
        written: "stored",
        passed: "scope",
        moved: "kept"
      });
  const change = (name, fact) => {
    const row = rows.get(name);
    if (row === void 0)
      throw new Error(`${name} has no StartRule`);
    rows.set(name, { ...row, ...fact });
  };
  for (const name of facts.replaced ?? [])
    change(name, { written: "replaced" });
  for (const passed of ["program", "forked-program", "level"])
    for (const name of facts.passed?.[passed] ?? [])
      change(name, { passed });
  for (const name of facts.moved?.exported ?? [])
    change(name, { moved: "exported" });
  return new Map([
    ...untracked.map((name) => [name, UNTRACKED]),
    ...rows
  ]);
}
var BASH = maintained({
  kept: [
    "BASH_ALIASES",
    "BASH_ARGC",
    "BASH_ARGV",
    "BASH_CMDS",
    "BASH_LINENO",
    "BASH_LOADABLES_PATH",
    "BASH_SOURCE",
    "DIRSTACK",
    "EUID",
    "GROUPS",
    "HOSTNAME",
    "HOSTTYPE",
    "MACHTYPE",
    "OSTYPE",
    "PATH",
    "PS4",
    "SHELL",
    "TERM",
    "UID",
    // bash's `_` is its own path where its environment gives none, and exported only as
    // given: each command it runs gets the program's path (see Passed), `exec` the
    // exported `_` (probed: `env -i _=/g bash -c 'exec env'` prints `_=/g`, `env -i bash
    // -c 'exec env'` none).
    "_"
  ],
  // bash starts with OLDPWD exported, unset where its environment gives none (variables.c
  // initialize_shell_variables binds it with att_exported and att_invisible).
  exported: ["PWD", "SHLVL", "OLDPWD"]
}, [
  "BASH",
  "BASHPID",
  "BASH_ARGV0",
  "BASH_COMMAND",
  "BASH_EXECUTION_STRING",
  "BASH_MONOSECONDS",
  "BASH_SUBSHELL",
  "BASH_VERSINFO",
  "BASH_VERSION",
  "COMP_WORDBREAKS",
  "EPOCHREALTIME",
  "EPOCHSECONDS",
  "HISTCMD",
  "LINENO",
  "OPTERR",
  "OPTIND",
  "PPID",
  "PS1",
  "PS2",
  "RANDOM",
  "SECONDS",
  "SRANDOM"
], {
  replaced: ["EUID", "GROUPS", "UID", "_"],
  passed: { "forked-program": ["_"], level: ["SHLVL"] }
});
var DASH = maintained({
  kept: ["LINENO", "PATH", "PS1", "PS2", "PS4"],
  exported: ["PWD"],
  given: ["OLDPWD"]
}, ["OPTIND", "PPID"], { moved: { exported: ["PWD", "OLDPWD"] } });
var ZSH = maintained({
  kept: [
    "CDPATH",
    "COLUMNS",
    "FIGNORE",
    "FPATH",
    "FUNCNEST",
    "HISTSIZE",
    "HOST",
    "KEYTIMEOUT",
    "LINES",
    "LISTMAX",
    "MAILCHECK",
    "MAILPATH",
    "MANPATH",
    "NULLCMD",
    "OPTARG",
    "PATH",
    "PROMPT",
    "PROMPT2",
    "PROMPT3",
    "PROMPT4",
    "PS1",
    "PS2",
    "PS3",
    "PS4",
    "PSVAR",
    "READNULLCMD",
    "SAVEHIST",
    "SPROMPT",
    "TIMEFMT",
    "TMPPREFIX",
    "WATCH",
    "WORDCHARS",
    "cdpath",
    "fignore",
    "fpath",
    "histchars",
    "mailpath",
    "manpath",
    "module_path",
    "path",
    "pipestatus",
    "prompt",
    "psvar",
    "signals",
    "status",
    "watch",
    "zsh_eval_context"
  ],
  exported: ["PWD", "OLDPWD", "SHLVL", "_", "HOME", "LOGNAME"]
}, [
  "ARGC",
  "CPUTYPE",
  "EGID",
  "EUID",
  "GID",
  "HISTCHARS",
  "HISTCMD",
  "KEYBOARD_HACK",
  "LINENO",
  "MACHTYPE",
  "MODULE_PATH",
  "OPTIND",
  "OSTYPE",
  "PPID",
  "RANDOM",
  "SECONDS",
  "TRY_BLOCK_ERROR",
  "TRY_BLOCK_INTERRUPT",
  "TTY",
  "TTYIDLE",
  "UID",
  "USERNAME",
  "VENDOR",
  "ZSH_ARGZERO",
  "ZSH_EVAL_CONTEXT",
  "ZSH_EXECUTION_STRING",
  "ZSH_NAME",
  "ZSH_PATCHLEVEL",
  "ZSH_SUBSHELL",
  "ZSH_VERSION"
], {
  // `_` is PM_READONLY (Src/params.c special_params).
  replaced: ["_"],
  passed: { program: ["_"], level: ["SHLVL"] },
  moved: { exported: ["PWD", "OLDPWD"] }
});
var MAINTAINED = {
  bash: [BASH],
  posix: [BASH, DASH],
  zsh: [ZSH]
};
var replaced = (variant, name) => MAINTAINED[variant].some((rows) => {
  const row = rows.get(name);
  return row !== void 0 && (row.start === "unknown" || row.written === "replaced");
});
function movedExport(variant, name) {
  const shells = MAINTAINED[variant];
  const exports = shells.filter((rows) => tracked(rows, name)?.moved === "exported").length;
  if (exports === 0)
    return void 0;
  return exports === shells.length ? "all" : "some";
}

// ../../../../node_modules/@zukhruf/shell/dist/variables.js
var UNSET = {
  set: void 0,
  exported: void 0,
  integer: void 0,
  nameref: void 0
};
var UNLISTED_ORDER = ["unset", "set", "exported"];
var weaker = (a, b) => UNLISTED_ORDER.indexOf(a) > UNLISTED_ORDER.indexOf(b) ? a : b;
var sameList = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);
var sameElements = (a, b) => a === void 0 || b === void 0 ? a === b : sameList(a, b);
var sameSetting = (a, b) => a === void 0 || b === void 0 ? a === b : a.paths === b.paths && a.text === b.text && sameElements(a.elements, b.elements);
var sameVariable = (a, b) => sameSetting(a.set, b.set) && a.exported === b.exported && a.integer === b.integer && a.nameref === b.nameref;
var joinExported = (a, b) => a === b ? a : "some";
function joinVariable(a, b) {
  const set = a.set === void 0 && b.set === void 0 ? void 0 : {
    paths: a.set?.paths === "all" && b.set?.paths === "all" ? "all" : "some",
    text: a.set !== void 0 && a.set.text === b.set?.text ? a.set.text : null,
    elements: a.set?.elements !== void 0 && b.set?.elements !== void 0 && sameList(a.set.elements, b.set.elements) ? a.set.elements : void 0
  };
  return {
    set,
    exported: joinExported(a.exported, b.exported),
    integer: a.integer === b.integer ? a.integer : "some",
    nameref: a.nameref === b.nameref ? a.nameref : null
  };
}
var isUnset = (variable) => variable.set === void 0 && variable.exported === void 0 && variable.integer === void 0 && variable.nameref === void 0;
var Variables = class _Variables {
  #listed;
  #unset;
  unlisted;
  constructor(listed, unlisted, unset2 = []) {
    this.#listed = /* @__PURE__ */ new Map();
    this.#unset = /* @__PURE__ */ new Set();
    this.unlisted = unlisted;
    for (const name of unset2)
      this.unset(name);
    for (const [name, variable] of listed)
      this.put(name, variable);
  }
  // What the walk knows of the variable `name`: UNSET when it holds no fact of it.
  get(name) {
    return this.#listed.get(name) ?? UNSET;
  }
  // The text of `name` where a path sets it (null when the walk does not know it), or
  // undefined when no path sets it.
  value(name) {
    return this.#listed.get(name)?.set?.text;
  }
  // The variable that a read of or a write to `name` reaches: the one a nameref names, past a
  // nameref that names another (`declare -n r=x` makes `r=git` write x). Null when the walk
  // does not know it: a nameref of unknown target, or a loop of namerefs.
  target(name) {
    const seen = /* @__PURE__ */ new Set();
    let at = name;
    for (let named2 = this.get(at).nameref; named2 !== void 0; named2 = this.get(at).nameref) {
      if (named2 === null || seen.has(at))
        return null;
      seen.add(at);
      at = named2;
    }
    return at;
  }
  // Whether some path may export `name`: by its name, or through the rest where a name
  // the walk does not know may have been exported.
  mayExport(name) {
    return this.#listed.get(name)?.exported !== void 0 || this.unlisted === "exported";
  }
  // Whether no path sets `name` and nothing the walk did not read may have: unset on every
  // path where `unlisted` is `unset`, or unset by name since.
  surelyUnset(name) {
    return this.#listed.get(name)?.set === void 0 && (this.unlisted === "unset" || this.#unset.has(name));
  }
  // The names unset by name where any other may be set (see #unset).
  unsetNames() {
    return [...this.#unset];
  }
  put(name, variable) {
    this.#unset.delete(name);
    if (isUnset(variable))
      this.#listed.delete(name);
    else
      this.#listed.set(name, variable);
  }
  // Removes the variable `name`, with its export and attributes: it is unset on every path.
  unset(name) {
    this.#listed.delete(name);
    if (this.unlisted !== "unset")
      this.#unset.add(name);
  }
  // A write the walk cannot name may have set any variable, those unset by name too.
  forgetUnset() {
    this.#unset.clear();
  }
  update(name, change) {
    this.put(name, change(this.get(name)));
  }
  // Each name the walk holds a fact of.
  names() {
    return [...this.#listed.keys()];
  }
  // The text of each variable some path sets, as a place gives its shell variables.
  texts() {
    return new Map([...this.#listed].flatMap(([name, { set }]) => set === void 0 ? [] : [[name, set.text]]));
  }
  clone() {
    return new _Variables(this.#listed, this.unlisted, this.#unset);
  }
  same(other) {
    return this.unlisted === other.unlisted && this.#unset.size === other.#unset.size && [...this.#unset].every((name) => other.#unset.has(name)) && this.#listed.size === other.#listed.size && [...this.#listed].every(([name, variable]) => {
      const theirs = other.#listed.get(name);
      return theirs !== void 0 && sameVariable(variable, theirs);
    });
  }
  // The variables where the paths of `this` and `other` meet: each joined (see
  // joinVariable), what every other name is the weaker of the two, and unset by name each
  // that both paths leave surely unset.
  join(other) {
    const surelyAbsent = (variables, name) => !variables.#listed.has(name) && variables.surelyUnset(name);
    return new _Variables([.../* @__PURE__ */ new Set([...this.#listed.keys(), ...other.#listed.keys()])].map((name) => [name, joinVariable(this.get(name), other.get(name))]), weaker(this.unlisted, other.unlisted), [.../* @__PURE__ */ new Set([...this.#unset, ...other.#unset])].filter((name) => surelyAbsent(this, name) && surelyAbsent(other, name)));
  }
};

// ../../../../node_modules/@zukhruf/shell/dist/scope.js
var exportedFunction = (name) => `BASH_FUNC_${name}%%`;
var exportedName = (variable) => /^BASH_FUNC_(.+)%%$/s.exec(variable)?.[1];
var plainVariable = (set, exported) => ({
  set,
  exported,
  integer: void 0,
  nameref: void 0
});
function givenExport(given2) {
  if (given2 === void 0)
    return void 0;
  return given2.kind === "maybe-unset" ? "some" : "all";
}
var givenVariable = (given2) => plainVariable({
  paths: given2.kind === "maybe-unset" ? "some" : "all",
  text: given2.kind === "set" ? given2.value : null,
  elements: void 0
}, givenExport(given2));
function startVariable(rule, given2, own) {
  switch (rule) {
    case void 0:
    case "given":
      return given2 === void 0 ? UNSET : givenVariable(given2);
    case "kept":
      if (given2 === void 0)
        return plainVariable(own, void 0);
      return given2.kind === "maybe-unset" ? plainVariable({ paths: "all", text: null, elements: void 0 }, "some") : givenVariable(given2);
    case "unknown":
      return plainVariable(own, given2 === void 0 ? void 0 : "some");
  }
}
function startExports(variant, values3, exports) {
  const unknown = { kind: "unknown" };
  exports.set("PWD", unknown);
  for (const name of variant === "zsh" ? ["SHLVL", "_"] : ["SHLVL"]) {
    const given2 = exports.get(name);
    const value = variant !== "posix" || given2 !== void 0 && given2.kind !== "maybe-unset" ? unknown : { kind: "maybe-unset" };
    values3.set(name, value);
    exports.set(name, value);
  }
  if (variant !== "zsh")
    return;
  const pwd = values3.get("PWD");
  if (pwd === void 0)
    throw new Error("zsh sets OLDPWD to PWD, which has no value");
  values3.set("OLDPWD", pwd);
  exports.set("OLDPWD", unknown);
  for (const name of ["HOME", "LOGNAME"]) {
    const given2 = exports.get(name);
    if (given2 === void 0 || given2.kind === "maybe-unset") {
      values3.set(name, unknown);
      exports.set(name, unknown);
    }
  }
}
function startScope(cwd, environment, variant, parent) {
  const imports = variant === "bash" || variant === "posix";
  const imported = /* @__PURE__ */ new Map();
  const exports = /* @__PURE__ */ new Map();
  const unset2 = [];
  for (const [variable, value] of environment.variables) {
    if (value.kind === "unset") {
      unset2.push(variable);
      continue;
    }
    const name = imports ? exportedName(variable) : void 0;
    if (name === void 0)
      exports.set(variable, value);
    else
      imported.set(name, value.kind === "maybe-unset" ? "some" : "all");
  }
  const ifs = exports.get("IFS");
  exports.delete("IFS");
  const values3 = new Map(exports);
  values3.set("IFS", { kind: "set", value: DEFAULT_IFS });
  if (ifs !== void 0 && imports)
    exports.set("IFS", ifs);
  const environmentPwd = exports.get("PWD");
  const keeps = environmentPwd === void 0 ? environment.rest === "unset" || unset2.includes("PWD") : environmentPwd.kind === "set" && environmentPwd.value === cwd;
  values3.set("PWD", cwd === null || !keeps ? { kind: "unknown" } : { kind: "set", value: cwd });
  const options = startOptions(variant, environment);
  if (isBashOptions(options) && options.posix !== false && !exports.has("POSIXLY_CORRECT") && (environment.rest === "unset" || unset2.includes("POSIXLY_CORRECT")))
    values3.set("POSIXLY_CORRECT", options.posix === true && variant === "bash" ? { kind: "set", value: "y" } : { kind: "maybe-unset" });
  if (variant === "bash" || variant === "posix")
    for (const mirror of ["SHELLOPTS", "BASHOPTS"])
      values3.set(mirror, variant === "bash" || exports.has(mirror) ? { kind: "unknown" } : { kind: "maybe-unset" });
  if (exports.has("OLDPWD")) {
    values3.set("OLDPWD", { kind: "maybe-unset" });
    exports.set("OLDPWD", { kind: "maybe-unset" });
  }
  startExports(variant, values3, exports);
  const empty = variant === "zsh" && environment.rest === "unset";
  const own = (name) => ({
    paths: "all",
    text: empty && name === "CDPATH" ? "" : null,
    elements: empty && name === "cdpath" ? [] : void 0
  });
  const shells = MAINTAINED[variant];
  const exported = (rows, name) => rows.get(name)?.start === "exported";
  const starts2 = new Set(shells.flatMap((rows) => [...rows.keys()].filter((name) => !shells.some((other) => exported(other, name)))));
  const variables = new Variables([
    ...[...values3].filter(([name]) => !starts2.has(name)).map(([name, value]) => {
      const given2 = exports.get(name);
      return [
        name,
        {
          ...givenVariable(value),
          exported: givenExport(given2)
        }
      ];
    }),
    ...[...starts2].map((name) => [
      name,
      shells.map((rows) => {
        const rule = rows.get(name)?.start;
        return startVariable(rule === "exported" ? void 0 : rule, exports.get(name), own(name));
      }).reduce(joinVariable)
    ])
  ], environment.rest === "unknown" ? "exported" : "unset", unset2);
  if (variant === "bash" || variant === "posix")
    variables.update("OLDPWD", (variable) => ({
      ...variable,
      exported: variant === "bash" || variable.exported === "all" ? "all" : "some"
    }));
  return {
    environment: { parent },
    cwd,
    positional: null,
    variables,
    aliases: /* @__PURE__ */ new Map(),
    functions: new Map([...imported].map(([name, paths]) => [name, { kind: "unknown", paths }])),
    exportedFunctions: imported,
    exit: /* @__PURE__ */ new Set(),
    locals: [],
    shadowed: /* @__PURE__ */ new Set(),
    unaliased: /* @__PURE__ */ new Map(),
    unknownAliases: null,
    options,
    importsAny: imports && environment.rest === "unknown",
    passedIFS: imports ? void 0 : ifs,
    execStdin: false
  };
}
var clone = (scope) => ({
  environment: scope.environment,
  cwd: scope.cwd,
  positional: scope.positional,
  variables: scope.variables.clone(),
  aliases: new Map(scope.aliases),
  functions: new Map(scope.functions),
  exportedFunctions: new Map(scope.exportedFunctions),
  exit: new Set(scope.exit),
  locals: scope.locals.map((frame) => ({
    hidden: new Map(frame.hidden),
    unnamed: frame.unnamed,
    restores: frame.restores,
    positional: frame.positional
  })),
  shadowed: scope.shadowed,
  unaliased: new Map(scope.unaliased),
  unknownAliases: scope.unknownAliases,
  options: scope.options,
  importsAny: scope.importsAny,
  passedIFS: scope.passedIFS,
  execStdin: scope.execStdin
});
var sameEach = (a, b, same2) => a.size === b.size && [...a].every(([name, x]) => {
  const y = b.get(name);
  return y !== void 0 && same2(x, y);
});
var sameReady = (a, b) => sameEach(a, b, (x, y) => x === y);
var sameAlias = (a, b) => a.text === b.text && sameReady(a.ready, b.ready);
var sameTrap = (a, b) => a.action === b.action && a.filtered === b.filtered;
var sameDeclaration = (a, b) => a === b || a.script.variant === b.script.variant && a.source.equals(b.source) && a.body.start === b.body.start && a.body.end === b.body.end && sameEach(a.aliases, b.aliases, sameAlias);
var sameFunction = (a, b) => a.kind === "unknown" || b.kind === "unknown" ? a.kind === "unknown" && b.kind === "unknown" && a.paths === b.paths : a.kind === b.kind && sameDeclaration(a.declaration, b.declaration);
var sameHidden = (a, b) => a === null || b === null ? a === b : sameVariable(a, b);
var sameSet = (a, b) => a.size === b.size && a.isSubsetOf(b);
var joinHidden = (a, b) => a === null || b === null ? null : joinVariable(a, b);
var sameRestores = (a, b) => a === null || b === null ? a === b : a.paths === b.paths && sameOptions(a.saved, b.saved);
var sameFrame = (a, b) => samePositional(a.positional, b.positional) && sameRestores(a.restores, b.restores) && sameEach(a.hidden, b.hidden, sameHidden) && (a.unnamed === null || b.unnamed === null ? a.unnamed === b.unnamed : sameEach(a.unnamed, b.unnamed, sameHidden));
var sameTraps = (a, b) => [...a].every((x) => [...b].some((y) => sameTrap(x, y))) && [...b].every((y) => [...a].some((x) => sameTrap(x, y)));
var samePositional = (a, b) => a === null || b === null ? a === b : a.length === b.length && a.every((value, i) => value === b[i]);
var joinPositional = (a, b) => b === null || a?.length !== b.length ? null : samePositional(a, b) ? a : a.map((value, i) => value === b[i] ? value : null);
var same = (a, b) => a.cwd === b.cwd && samePositional(a.positional, b.positional) && a.variables.same(b.variables) && sameEach(a.aliases, b.aliases, sameAlias) && sameEach(a.functions, b.functions, sameFunction) && sameEach(a.exportedFunctions, b.exportedFunctions, (x, y) => x === y) && sameTraps(a.exit, b.exit) && a.locals.length === b.locals.length && a.locals.every((frame, i) => sameFrame(frame, nth(b.locals, i))) && ("since" in a.shadowed || "since" in b.shadowed ? "since" in a.shadowed && "since" in b.shadowed && sameReady(a.shadowed.since, b.shadowed.since) : sameSet(a.shadowed, b.shadowed)) && sameEach(a.unaliased, b.unaliased, sameReady) && (a.unknownAliases === null || b.unknownAliases === null ? a.unknownAliases === b.unknownAliases : sameReady(a.unknownAliases, b.unknownAliases)) && sameOptions(a.options, b.options) && a.importsAny === b.importsAny && samePassed(a.passedIFS, b.passedIFS) && a.execStdin === b.execStdin;
var samePassed = (a, b) => a === void 0 || b === void 0 ? a === b : a.kind === b.kind && (a.kind !== "set" || b.kind === "set" && a.value === b.value);
function joinEach(a, b, same2, differ) {
  const joined2 = /* @__PURE__ */ new Map();
  for (const name of /* @__PURE__ */ new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(name);
    const y = b.get(name);
    const value = x !== void 0 && y !== void 0 && same2(x, y) ? x : differ(x, y);
    if (value !== void 0)
      joined2.set(name, value);
  }
  return joined2;
}
function joinRestores(a, b) {
  if (a === null || b === null) {
    const saved = a ?? b;
    return saved && { saved: saved.saved, paths: "some" };
  }
  return {
    saved: joinOptions(a.saved, b.saved),
    paths: a.paths === "all" && b.paths === "all" ? "all" : "some"
  };
}
function joinFrame(a, b) {
  const unnamed = a.unnamed === null || b?.unnamed == null ? a.unnamed ?? b?.unnamed ?? null : joinEach(a.unnamed, b.unnamed, sameHidden, (x, y) => joinHidden(x ?? UNSET, y ?? UNSET));
  return {
    hidden: joinEach(a.hidden, b?.hidden ?? /* @__PURE__ */ new Map(), sameHidden, () => null),
    unnamed,
    restores: joinRestores(a.restores, b?.restores ?? null),
    positional: b === void 0 ? a.positional : joinPositional(a.positional, b.positional)
  };
}
function joinReady(a, b) {
  return new Map([...a].flatMap(([script, line]) => {
    const other = b.get(script);
    return other === void 0 ? [] : [[script, Math.min(line, other)]];
  }));
}
function joinRemoved(a, b) {
  return new Map([.../* @__PURE__ */ new Set([...a.keys(), ...b.keys()])].map((script) => [
    script,
    Math.max(a.get(script) ?? -Infinity, b.get(script) ?? -Infinity)
  ]));
}
function joinShadowed(a, b) {
  if ("since" in a && "since" in b)
    return { since: joinReady(a.since, b.since) };
  if ("since" in a)
    return a;
  if ("since" in b)
    return b;
  return a.union(b);
}
var everyPath = (f) => f !== void 0 && (f.kind === "declared" || f.kind === "unknown" && f.paths === "all");
function joinFunction(x, y) {
  const paths = everyPath(x) && everyPath(y) ? "all" : "some";
  if (x?.kind === "unknown" || y?.kind === "unknown")
    return { kind: "unknown", paths };
  const declared = x ?? y;
  if (declared === void 0)
    throw new Error("two paths join a function that neither declares");
  if (x !== void 0 && y !== void 0 && !sameDeclaration(x.declaration, y.declaration))
    return { kind: "unknown", paths };
  return {
    kind: x?.kind === "redefinable" || y?.kind === "redefinable" ? "redefinable" : "maybe",
    declaration: declared.declaration
  };
}
function join(a, b) {
  if (a === void 0)
    return b;
  if (b === void 0)
    return a;
  return {
    // Paths that meet run in one shell.
    environment: a.environment,
    cwd: a.cwd === b.cwd ? a.cwd : null,
    positional: joinPositional(a.positional, b.positional),
    variables: a.variables.join(b.variables),
    aliases: joinEach(a.aliases, b.aliases, sameAlias, (x, y) => x === void 0 || y === void 0 ? x ?? y : {
      text: x.text === y.text ? x.text : null,
      ready: joinReady(x.ready, y.ready),
      definedIn: x.definedIn
    }),
    functions: joinEach(a.functions, b.functions, sameFunction, joinFunction),
    exportedFunctions: joinEach(a.exportedFunctions, b.exportedFunctions, (x, y) => x === y, () => "some"),
    exit: /* @__PURE__ */ new Set([
      ...a.exit,
      ...[...b.exit].filter((y) => ![...a.exit].some((x) => sameTrap(x, y)))
    ]),
    locals: a.locals.map((frame, i) => joinFrame(frame, b.locals[i])),
    shadowed: joinShadowed(a.shadowed, b.shadowed),
    unaliased: joinEach(a.unaliased, b.unaliased, sameReady, (x, y) => x === void 0 || y === void 0 ? void 0 : joinRemoved(x, y)),
    unknownAliases: a.unknownAliases === null || b.unknownAliases === null ? a.unknownAliases ?? b.unknownAliases : joinReady(a.unknownAliases, b.unknownAliases),
    options: joinOptions(a.options, b.options),
    importsAny: a.importsAny || b.importsAny,
    // Both paths start from one environment: they pass on its IFS, or one stopped.
    passedIFS: samePassed(a.passedIFS, b.passedIFS) ? a.passedIFS : { kind: "maybe-unset" },
    execStdin: a.execStdin || b.execStdin
  };
}

// ../../../../node_modules/@zukhruf/shell/dist/environment.js
var UNKNOWN3 = { kind: "unknown" };
var MAYBE_UNSET = { kind: "maybe-unset" };
var UNSET_VALUE = { kind: "unset" };
function joinValues(a, b) {
  if (a === void 0 && b === void 0)
    return void 0;
  if (a?.kind === "set" && b?.kind === "set" && a.value === b.value)
    return a;
  const kinds = [a?.kind ?? "unset", b?.kind ?? "unset"];
  if (kinds.every((kind) => kind === "unset"))
    return UNSET_VALUE;
  return kinds.some((kind) => kind === "unset" || kind === "maybe-unset") ? MAYBE_UNSET : UNKNOWN3;
}
var textValue = (text) => text === null ? UNKNOWN3 : { kind: "set", value: text };
var contexts = (scope, name) => scope.options.variant === "zsh" ? [
  {
    held: scope.variables.get(name),
    maybe: scope.locals.some((frame) => frame.unnamed !== null && !frame.hidden.has(name))
  }
] : [
  { held: scope.variables.get(name), maybe: false },
  ...scope.locals.toReversed().flatMap((frame) => {
    const held = frame.hidden.get(name);
    if (held !== void 0)
      return [{ held, maybe: false }];
    return frame.unnamed === null ? [] : [{ held: frame.unnamed.get(name) ?? UNSET, maybe: true }];
  })
];
function contextValue([context, ...outer], unlisted) {
  if (context === void 0)
    return void 0;
  const below = () => contextValue(outer, unlisted);
  const { held, maybe } = context;
  const own = () => {
    if (held === null)
      return MAYBE_UNSET;
    if (held.exported === void 0) {
      const inherited = below();
      return held.set === void 0 || unlisted !== "exported" || inherited === void 0 ? inherited : joinValues(textValue(held.set.text), inherited);
    }
    if (held.set === void 0) {
      const inherited = below();
      return unlisted === "unset" || unlisted === "exported" && inherited === void 0 ? inherited : joinValues(UNKNOWN3, inherited);
    }
    const value = textValue(held.set.text);
    return held.exported === "all" && held.set.paths === "all" ? value : joinValues(value, below());
  };
  return maybe ? joinValues(below(), own()) : own();
}
function exportedEnvironment(scope) {
  const variables = /* @__PURE__ */ new Map();
  const names = /* @__PURE__ */ new Set([
    ...scope.variables.names(),
    ...scope.locals.flatMap((frame) => [
      ...frame.hidden.keys(),
      ...frame.unnamed?.keys() ?? []
    ])
  ]);
  for (const name of names) {
    const value = contextValue(contexts(scope, name), scope.variables.unlisted);
    if (value !== void 0)
      variables.set(name, value);
  }
  if (scope.variables.unlisted === "exported")
    for (const name of scope.variables.unsetNames()) {
      const value = contextValue(contexts(scope, name), scope.variables.unlisted);
      variables.set(name, value ?? UNSET_VALUE);
    }
  for (const [name, paths] of scope.exportedFunctions)
    variables.set(exportedFunction(name), paths === "all" ? UNKNOWN3 : MAYBE_UNSET);
  if (isBashOptions(scope.options)) {
    for (const mirror of ["SHELLOPTS", "BASHOPTS"])
      if (variables.get(mirror)?.kind === "set")
        variables.set(mirror, UNKNOWN3);
  }
  if (scope.passedIFS !== void 0)
    variables.set("IFS", !scope.variables.mayExport("IFS") ? scope.passedIFS : MAYBE_UNSET);
  return {
    variables,
    rest: scope.variables.unlisted === "exported" ? "unknown" : "unset"
  };
}
function passMaintained(variables, variant, exec) {
  const shells = MAINTAINED[variant];
  const names = new Set(shells.flatMap((rows) => [...rows].flatMap(([name, row]) => row.start === "unknown" || row.passed === "scope" ? [] : [name])));
  for (const name of names) {
    const scoped = variables.get(name);
    const value = shells.map((rows) => {
      const row = tracked(rows, name);
      if (row === void 0)
        return scoped;
      switch (row.passed) {
        case "scope":
          return scoped;
        case "program":
          return UNKNOWN3;
        case "forked-program":
          return exec ? scoped : UNKNOWN3;
        case "level":
          return exec ? UNKNOWN3 : joinValues(UNKNOWN3, scoped);
      }
    }).reduce(joinValues);
    if (value === void 0)
      variables.delete(name);
    else
      variables.set(name, value);
  }
}
function localPlace(cwd, environment, scope) {
  return {
    kind: "local",
    cwd,
    environment,
    variables: scope.variables.texts()
  };
}

// ../../../../node_modules/@zukhruf/shell/dist/variable-writes.js
var target = (scope, name) => scope.variables.target(name);
function setVariable(scope, name, value) {
  storeVariable(scope, name, (variable) => stored(scope, variable, value, () => integerValue(scope, value)));
}
function stored(scope, variable, value, number) {
  const { integer } = scope.variables.get(variable);
  if (integer === void 0)
    return value;
  const evaluated = number();
  return integer === "all" || evaluated === value ? evaluated : null;
}
function storeVariable(scope, name, stored2) {
  const variable = target(scope, name);
  if (variable === null) {
    forgetAll(scope);
    return;
  }
  const written = stored2(variable);
  const text = replaced(scope.options.variant, variable) ? null : written;
  scope.variables.update(variable, (held) => ({
    ...held,
    set: { paths: "all", text, elements: void 0 },
    exported: writtenExport(held.exported, scope.options.allexport, scope.variables.unlisted)
  }));
}
var writtenExport = (exported, allexport, unlisted = "unset") => allexport === true ? "all" : allexport === null && exported === void 0 && unlisted !== "exported" ? "some" : exported;
var anyExport = (exported, unexport) => (unexport ? exported !== void 0 : exported !== "all") ? "some" : exported;
var anyUnexport = (exported) => exported && "some";
function exportWritten(exported, name, allexport) {
  const paths = writtenExport(exported.get(name), allexport);
  if (paths !== void 0)
    exported.set(name, paths);
}
function exportAny(exported, names, unexport) {
  for (const name of names) {
    const paths = anyExport(exported.get(name), unexport);
    if (paths !== void 0)
      exported.set(name, paths);
  }
}
var withText = (variable, text) => ({
  ...variable,
  set: {
    paths: variable.set?.paths ?? "all",
    text,
    elements: variable.set?.elements
  }
});
function forget(scope, name) {
  setVariable(scope, name, null);
}
function forgetNumber(scope, name) {
  storeVariable(scope, name, () => null);
}
function elementName(word) {
  const element = /^([a-z_]\w*)\[(.*)\]$/is.exec(word ?? "");
  return element === null ? null : { name: nth(element, 1), index: nth(element, 2) };
}
var NAME_DEPTH = 16;
function holdsNoWrite(scope, text, depth = 0) {
  const value = text.trim();
  if (value === "" || /^(?:0x[\da-f]+|\d+(?:#[\w@]+)?)$/i.test(value))
    return true;
  if (!/^[a-z_]\w*$/i.test(value) || depth === NAME_DEPTH)
    return false;
  if (scope.variables.surelyUnset(value))
    return true;
  const named2 = scope.variables.value(value) ?? null;
  return named2 !== null && holdsNoWrite(scope, named2, depth + 1);
}
function integerValue(scope, value) {
  const text = value?.trim() ?? null;
  if (text === "")
    return "0";
  if (text !== null && DECIMAL.test(text))
    return BigInt.asIntN(64, BigInt(text)).toString();
  if (text === null || !holdsNoWrite(scope, text))
    forgetAll(scope);
  return null;
}
function forgetAll(scope) {
  const { variables } = scope;
  const exports = scope.options.allexport !== false;
  for (const name of variables.names())
    variables.update(name, (variable) => ({
      ...variable,
      set: variable.set && { ...variable.set, text: null, elements: void 0 }
    }));
  variables.unlisted = exports ? "exported" : weaker(variables.unlisted, "set");
  variables.forgetUnset();
}
function writtenValue(scope, name, text, old, append) {
  const value = !append ? text : old == null || text === null ? null : old + text;
  return stored(scope, name, value, () => {
    const number = integerValue(scope, text);
    if (!append)
      return number;
    const before = integerValue(scope, old ?? null);
    return before === null || number === null ? null : BigInt.asIntN(64, BigInt(before) + BigInt(number)).toString();
  });
}
function appendedTo(variables, name) {
  const held = variables.get(name).set;
  if (held !== void 0)
    return held.elements;
  return variables.surelyUnset(name) ? [] : void 0;
}
function assignElements(scope, name, values3, how) {
  const variable = target(scope, name);
  if (variable === null) {
    forgetAll(scope);
    return;
  }
  markWritten(scope, variable);
  writeElements(scope, variable, values3.map((value) => writtenValue(scope, variable, value, void 0, false)), how);
  forgetReplaced(scope, variable);
}
function writeElements(scope, name, stored2, how) {
  const { variables } = scope;
  const held = how === "replace" ? [] : appendedTo(variables, name);
  const elements = held !== void 0 && stored2.every((value) => value !== null) ? how === "append" ? [...held, ...stored2] : [...stored2, ...held.slice(stored2.length)] : void 0;
  variables.update(name, (variable) => {
    const set = how === "append" && variable.set !== void 0 ? variable.set : { paths: "all", text: null, elements: void 0 };
    return { ...variable, set: { ...set, elements } };
  });
}
function markWritten(scope, name) {
  scope.variables.update(name, (variable) => ({
    ...variable,
    set: variable.set && { ...variable.set, paths: "all" },
    exported: writtenExport(variable.exported, scope.options.allexport, scope.variables.unlisted)
  }));
}
function forgetReplaced(scope, name) {
  if (replaced(scope.options.variant, name))
    scope.variables.update(name, (variable) => ({
      ...variable,
      set: variable.set && { ...variable.set, text: null, elements: void 0 }
    }));
}
function assignVariable(walker, assign, scope) {
  if (assign.name === null)
    return;
  const name = target(scope, assign.name.value);
  if (name === null) {
    forgetAll(scope);
    return;
  }
  markWritten(scope, name);
  writeVariable(walker, assign, scope, name);
  forgetReplaced(scope, name);
}
function writeVariable(walker, assign, scope, name) {
  const { variables } = scope;
  if (assign.array !== null) {
    writeElements(scope, name, assign.array.elems.map((element) => {
      const value2 = writtenValue(scope, name, element.value ? wordValue(walker.source, element.value, scope, "element") : "", void 0, false);
      return element.index === null ? value2 : null;
    }), assign.append ? "append" : "replace");
    return;
  }
  const text = assign.value ? wordValue(walker.source, assign.value, scope, "assignment") : "";
  if (assign.index === null) {
    const value2 = writtenValue(scope, name, text, variables.value(name), assign.append);
    variables.update(name, (variable) => ({
      ...variable,
      set: { paths: "all", text: value2, elements: void 0 }
    }));
    return;
  }
  const written = nodeText(walker.source, assign.index);
  if (scope.options.variant === "zsh" || !/^(?:0|[1-9]\d*)$/.test(written)) {
    writtenValue(scope, name, text, void 0, false);
    variables.update(name, (variable) => ({
      ...variable,
      set: { paths: "all", text: null, elements: void 0 }
    }));
    return;
  }
  const index = Number(written);
  const elements = variables.get(name).set?.elements;
  const value = writtenValue(scope, name, text, elements === void 0 ? index === 0 ? variables.value(name) : void 0 : elements[index], assign.append);
  variables.update(name, (variable) => {
    const set = index === 0 ? withText(variable, value).set : variable.set;
    if (elements === void 0)
      return { ...variable, set };
    const kept = value === null || index > elements.length ? void 0 : index < elements.length ? elements.with(index, value) : [...elements, value];
    return { ...variable, set: set && { ...set, elements: kept } };
  });
}
function exportVariable(scope, name) {
  scope.variables.update(name, (variable) => ({
    ...variable,
    exported: "all"
  }));
}
function keepPrefix(walker, assigns, keeps, scope) {
  const held = /* @__PURE__ */ new Map();
  for (const assign of assigns) {
    const name = assign.name === null ? null : target(scope, assign.name.value);
    if (name === null) {
      forgetAll(scope);
      continue;
    }
    if (!held.has(name))
      held.set(name, scope.variables.get(name));
    assignVariable(walker, assign, scope);
    if (keeps.exported !== false)
      scope.variables.update(name, (variable) => ({
        ...variable,
        exported: keeps.exported === true || variable.exported === "all" ? "all" : "some"
      }));
  }
  const posixly = held.has("POSIXLY_CORRECT");
  if (posixly)
    posixFollows(scope);
  if (keeps.kept === true)
    return (ends) => ends;
  return (ends) => {
    for (const at of ends.values()) {
      for (const [name, was] of held)
        at.variables.put(name, joinVariable(was, at.variables.get(name)));
      if (posixly)
        posixFollows(at);
    }
    return ends;
  };
}
function unexportVariable(scope, name) {
  if (name === "IFS" && scope.passedIFS !== void 0 && scope.variables.mayExport(name))
    scope.passedIFS = MAYBE_UNSET;
  scope.variables.update(name, (variable) => ({
    ...variable,
    exported: void 0
  }));
}
function setShellOptions(scope, options) {
  const was = scope.options;
  scope.options = options;
  if (!isBashOptions(options))
    return;
  const before = isBashOptions(was) ? was.posix : void 0;
  if (before === options.posix)
    return;
  if (options.posix === true)
    setVariable(scope, "POSIXLY_CORRECT", "y");
  else
    scope.variables.update("POSIXLY_CORRECT", (variable) => ({
      ...variable,
      set: options.posix === false ? void 0 : { paths: "some", text: null, elements: void 0 }
    }));
}
function posixFollows(scope) {
  const { options } = scope;
  if (!isBashOptions(options))
    return;
  const { set } = scope.variables.get("POSIXLY_CORRECT");
  let bash = null;
  if (set === void 0) {
    if (scope.variables.surelyUnset("POSIXLY_CORRECT"))
      bash = false;
  } else if (set.paths === "all")
    bash = true;
  scope.options = {
    ...options,
    posix: options.variant === "posix" && bash !== true ? null : bash
  };
}

// ../../../../node_modules/@zukhruf/shell/dist/frames.js
function globally(scope, names, clause) {
  for (const frame of scope.locals)
    for (const name of frame.hidden.keys())
      frame.hidden.set(name, null);
  clause();
  for (const name of names)
    scope.variables.update(name, (variable) => withText(variable, null));
}
function hidden(frame, scope, name) {
  const now = scope.variables.get(name);
  return frame.unnamed === null ? now : joinHidden(now, frame.unnamed.get(name) ?? UNSET);
}
function returned(at, gives) {
  const scope = clone(at);
  const frame = scope.locals.pop();
  if (!gives || frame === void 0)
    return scope;
  scope.positional = frame.positional;
  if (frame.restores !== null) {
    const { saved, paths } = frame.restores;
    const { options } = scope;
    const restores = options.variant === "zsh" ? options.localOptions : true;
    const back = restored(saved, options);
    if (restores === true && paths === "all")
      setShellOptions(scope, back);
    else if (restores !== false)
      setShellOptions(scope, joinOptions(back, options));
  }
  for (const [name, was] of frame.hidden)
    reveal(scope, name, was);
  const { unnamed } = frame;
  if (unnamed === null) {
    if (frame.hidden.has("POSIXLY_CORRECT"))
      posixFollows(scope);
    return scope;
  }
  for (const name of /* @__PURE__ */ new Set([...unnamed.keys(), ...scope.variables.names()]))
    if (!frame.hidden.has(name))
      reveal(scope, name, joinHidden(scope.variables.get(name), unnamed.get(name) ?? UNSET));
  posixFollows(scope);
  return scope;
}
function reveal(scope, name, was) {
  if (was === null) {
    scope.variables.update(name, (variable) => ({
      set: { paths: "some", text: null, elements: void 0 },
      exported: "some",
      integer: variable.integer && "some",
      nameref: variable.nameref === void 0 ? void 0 : null
    }));
    return;
  }
  if (was.exported === void 0)
    unexportVariable(scope, name);
  scope.variables.put(name, was);
}

// ../../../../node_modules/@zukhruf/shell/dist/declarations.js
var POSIX_DECLARATIONS = /* @__PURE__ */ new Set([
  "export",
  "readonly",
  "local"
]);
function posixDeclaration(cmd) {
  const [first2, ...words] = cmd.args;
  const variant = first2?.parts.length === 1 ? first2.parts[0] : void 0;
  if (variant?.type !== "Lit" || !POSIX_DECLARATIONS.has(variant.value))
    return null;
  return {
    type: "DeclClause",
    start: cmd.start,
    end: cmd.end,
    variant,
    args: words.map(declarationArg),
    assigns: cmd.assigns
  };
}
function declarationArg(word) {
  const arg = {
    type: "Assign",
    start: word.start,
    end: word.end,
    append: false,
    index: null,
    array: null
  };
  const [head, ...tail] = word.parts;
  if (head?.type !== "Lit")
    return { ...arg, naked: true, name: null, value: word };
  const assignment = /^([a-z_]\w*)=/i.exec(head.value);
  if (assignment === null) {
    if (tail.length === 0 && /^[a-z_]\w*$/i.test(head.value))
      return { ...arg, naked: true, name: head, value: null };
    return { ...arg, naked: true, name: null, value: word };
  }
  const name = nth(assignment, 1);
  const after = name.length + 1;
  const parts = head.value.length === after ? tail : [litFrom(head, after, head.value.slice(after)), ...tail];
  const [part] = parts;
  return {
    ...arg,
    naked: false,
    name: litFrom(head, 0, name),
    value: part === void 0 ? null : { type: "Word", start: part.start, end: word.end, parts }
  };
}
function litFrom(lit, offset, value) {
  const start = lit.start + offset;
  const end = start + Buffer.byteLength(value);
  const at = (to2) => ({
    offset: to2,
    line: lit.valuePos.line,
    column: lit.valuePos.column + to2 - lit.start
  });
  return {
    type: "Lit",
    start,
    end,
    valuePos: at(start),
    valueEnd: at(end),
    value
  };
}
function declare(walker, cmd, scope) {
  if (cmd.variant?.value === "local" && scope.locals.length === 0 && isBashOptions(scope.options))
    return scope;
  const written = writtenArgs(walker, cmd, scope);
  if (cmd.variant?.value === "local")
    saveOptions(scope, written === null ? null : declFlags(walker, cmd, scope));
  if (declaresFunctions(walker, cmd, scope)) {
    exportFunctions(walker, cmd, scope, written);
    return scope;
  }
  if (declares(walker, cmd, scope, /^-\w*g/) && scope.locals.length > 0)
    globally(scope, declNames(cmd, written), () => declareVariables(walker, cmd, scope, written));
  else
    declareVariables(walker, cmd, scope, written);
  return scope;
}
function saveOptions(scope, flags) {
  const frame = scope.locals.at(-1);
  if (frame === void 0 || !isBashOptions(scope.options) || frame.restores?.paths === "all")
    return;
  if (flags === null)
    frame.restores ??= { saved: scope.options, paths: "some" };
  else if (flags.includes("-"))
    frame.restores = { saved: scope.options, paths: "all" };
}
function declareVariables(walker, cmd, scope, written) {
  if (written === null)
    forgetAll(scope);
  localize(walker, cmd, scope, written);
  setIntegers(walker, cmd, scope, written);
  if (declares(walker, cmd, scope, /^-\w*n/))
    defineNamerefs(walker, cmd, scope, written);
  else {
    for (const assign of cmd.args)
      if (!assign.naked)
        assignVariable(walker, assign, scope);
    for (const word of written ?? [])
      assignWritten(scope, word);
    if (declares(walker, cmd, scope, /^\+\w*n/))
      dropNamerefs(cmd, scope);
  }
  exportVariables(walker, cmd, scope, written);
}
function writtenArgs(walker, cmd, scope) {
  const written = [];
  for (const { name, value } of cmd.args) {
    if (name !== null || value === null)
      continue;
    const fields = wordFields(walker.source, value, scope, "word");
    if (fields === null)
      return null;
    for (const text of fields) {
      if (/^[-+]/.test(text))
        continue;
      const assignment = /^([^=]*?)(\+?)=(.*)$/s.exec(text);
      written.push(assignment === null ? { name: text, value: void 0, append: false } : {
        name: nth(assignment, 1),
        value: nth(assignment, 3),
        append: assignment[2] === "+"
      });
    }
  }
  return written;
}
var declNames = (cmd, written) => [
  ...cmd.args.flatMap(({ name }) => name === null ? [] : [name.value]),
  ...(written ?? []).map(({ name }) => name)
];
function assignWritten(scope, { name, value, append }) {
  if (value === void 0)
    return;
  const element = elementName(name);
  if (element !== null) {
    if (!holdsNoWrite(scope, element.index))
      forgetAll(scope);
    forgetNumber(scope, element.name);
    return;
  }
  if (!/^[a-z_]\w*$/i.test(name))
    return;
  storeVariable(scope, name, (variable) => writtenValue(scope, variable, value, scope.variables.value(variable), append));
}
var declFlags = (walker, cmd, scope) => cmd.args.flatMap(({ name, value }) => name === null && value ? [wordValue(walker.source, value, scope, "word") ?? ""] : []);
function declares(walker, cmd, scope, option) {
  const variant = cmd.variant?.value;
  return (variant === "declare" || variant === "typeset" || variant === "local") && declFlags(walker, cmd, scope).some((flag) => option.test(flag));
}
function setIntegers(walker, cmd, scope, written) {
  const gives = declares(walker, cmd, scope, /^-\w*i/);
  if (!gives && !declares(walker, cmd, scope, /^\+\w*i/))
    return;
  for (const name of declNames(cmd, written)) {
    const variable = target(scope, name);
    if (variable === null)
      continue;
    scope.variables.update(variable, (held) => ({
      ...held,
      integer: gives ? "all" : void 0
    }));
  }
}
function dropNamerefs(cmd, scope) {
  for (const { name } of cmd.args) {
    if (name === null)
      continue;
    const variable = scope.variables.get(name.value);
    if (variable.nameref === void 0)
      continue;
    scope.variables.put(name.value, {
      ...variable,
      set: { paths: "all", text: variable.nameref, elements: void 0 },
      nameref: void 0
    });
  }
}
function defineNamerefs(walker, cmd, scope, written) {
  const refs = [
    ...cmd.args.flatMap(({ name, value, naked }) => name === null ? [] : [
      {
        name: name.value,
        named: naked || value === null ? null : wordValue(walker.source, value, scope, "assignment")
      }
    ]),
    ...(written ?? []).map(({ name, value }) => ({
      name,
      named: value ?? null
    }))
  ];
  for (const { name, named: named2 } of refs)
    scope.variables.update(name, (variable) => ({
      ...variable,
      set: { paths: "all", text: null, elements: void 0 },
      nameref: named2 !== null && /^[a-z_]\w*$/i.test(named2) ? named2 : null
    }));
}
function exportVariables(walker, cmd, scope, written) {
  const flags = declFlags(walker, cmd, scope);
  const variant = cmd.variant?.value;
  const declares2 = variant === "declare" || variant === "typeset" || variant === "local";
  const exports = variant === "export" || declares2 && flags.some((flag) => /^[-+]\w*x/.test(flag));
  if (!exports)
    return;
  const unexport = variant === "export" && flags.some((flag) => /^-\w*n/.test(flag)) || declares2 && flags.some((flag) => /^\+\w*x/.test(flag));
  for (const name of declNames(cmd, written)) {
    const variable = target(scope, name);
    if (variable === null)
      continue;
    if (unexport)
      unexportVariable(scope, variable);
    else
      exportVariable(scope, variable);
  }
  if (written === null) {
    const { variables } = scope;
    if (unexport)
      for (const name of variables.names())
        variables.update(name, (variable) => ({
          ...variable,
          exported: anyUnexport(variable.exported)
        }));
    else
      variables.unlisted = "exported";
  }
}
var declaresFunctions = (walker, cmd, scope) => ["export", "declare", "typeset"].includes(cmd.variant?.value ?? "") && declFlags(walker, cmd, scope).some((flag) => /^[-+]\w*f/.test(flag));
function exportFunctions(walker, cmd, scope, written) {
  const flags = declFlags(walker, cmd, scope);
  const variant = cmd.variant?.value;
  const unexport = variant === "export" ? flags.some((flag) => /^-\w*n/.test(flag)) : flags.some((flag) => /^\+\w*x/.test(flag));
  if (variant !== "export" && !unexport && !flags.some((flag) => /^-\w*x/.test(flag)))
    return;
  for (const name of declNames(cmd, written)) {
    const declared = scope.functions.get(name);
    if (unexport)
      scope.exportedFunctions.delete(name);
    else if (everyPath(declared))
      scope.exportedFunctions.set(name, "all");
    else if (scope.functions.has(name) || "since" in scope.shadowed)
      exportAny(scope.exportedFunctions, [name], false);
  }
  if (written === null)
    exportAny(scope.exportedFunctions, unexport ? scope.exportedFunctions.keys() : scope.functions.keys(), unexport);
}
function localize(walker, cmd, scope, written) {
  const frame = scope.locals.at(-1);
  const variant = cmd.variant?.value;
  const flags = declFlags(walker, cmd, scope);
  const zsh = scope.options.variant === "zsh";
  if (frame === void 0 || variant !== "local" && variant !== "declare" && variant !== "typeset" && !(zsh && variant === "readonly") || flags.some((flag) => /^-\w*[gpF]/.test(flag)))
    return;
  const naked = /* @__PURE__ */ new Set([
    ...cmd.args.flatMap(({ name, naked: naked2 }) => name !== null && naked2 ? [name.value] : []),
    ...(written ?? []).flatMap(({ name, value }) => value === void 0 ? [name] : [])
  ]);
  const bash = scope.options.variant === "bash";
  if (written === null)
    frame.unnamed ??= new Map(scope.variables.names().map((name) => [name, scope.variables.get(name)]));
  for (const name of declNames(cmd, written)) {
    if (written === null) {
      frame.hidden.set(name, null);
      continue;
    }
    if (!frame.hidden.has(name))
      frame.hidden.set(name, hidden(frame, scope, name));
    scope.variables.update(name, (variable) => {
      const local = {
        ...variable,
        exported: zsh ? void 0 : variable.exported,
        integer: void 0,
        nameref: void 0
      };
      if (!naked.has(name))
        return local;
      if (bash)
        return { ...local, set: void 0 };
      return {
        ...local,
        set: {
          paths: variable.set?.paths ?? "all",
          text: null,
          elements: void 0
        }
      };
    });
  }
}

// ../../../../node_modules/@zukhruf/shell/dist/folder.js
import { isAbsolute, resolve } from "node:path/posix";
var STAYS = { kind: "stays" };
function logical({ cwd, variables }) {
  const { set } = variables.get("PWD");
  return cwd !== null && set?.paths === "all" && set.text === cwd ? cwd : null;
}
function oldFolder(shell) {
  const { variant } = shell.options;
  if (variant === "zsh" || variant === "posix")
    return logical(shell);
  const { set } = shell.variables.get("PWD");
  return set?.paths === "all" ? set.text : null;
}
var unknownMove = (shell) => ({
  kind: "moves",
  folder: null,
  pwd: null,
  oldpwd: oldFolder(shell)
});
function mayHold(variables, name) {
  const { set } = variables.get(name);
  if (set === void 0)
    return !variables.surelyUnset(name);
  if (set.elements !== void 0)
    return set.elements.length > 0;
  return set.text !== "";
}
function mayLookElsewhere(shell) {
  if (shell.options.cdableVars !== false)
    return true;
  return mayHold(shell.variables, "CDPATH") || shell.options.variant === "zsh" && mayHold(shell.variables, "cdpath");
}
function cdOptions(shell, words) {
  const letters = shell.options.variant === "zsh" ? /^-[qsLP]+$/ : null;
  const chased = chases(shell.options);
  let physical = chased.links;
  let flag;
  const read2 = () => {
    if (shell.options.variant !== "zsh")
      return { links: physical, dots: physical };
    if (flag === "P")
      return { links: true, dots: true };
    if (flag === "L")
      return { links: false, dots: shell.options.chaseDots };
    return chased;
  };
  for (const [at, word] of words.entries()) {
    if (word === null)
      return "unknown";
    if (word === "--")
      return { ...read2(), operands: words.slice(at + 1) };
    if (!/^-./.test(word))
      return { ...read2(), operands: words.slice(at) };
    if (letters !== null && !letters.test(word))
      return { ...read2(), operands: words.slice(at) };
    for (const letter of word.slice(1)) {
      if (letter === "P") {
        physical = true;
        flag = "P";
      } else if (letter === "L") {
        physical = false;
        flag ??= "L";
      } else if (letters === null && letter !== "e")
        return "fails";
    }
  }
  return { ...read2(), operands: [] };
}
function cd(shell, words) {
  const read2 = cdOptions(shell, words);
  if (read2 === "fails")
    return STAYS;
  if (read2 === "unknown")
    return unknownMove(shell);
  const { operands: operands2 } = read2;
  const { variant } = shell.options;
  if (variant === "bash" && operands2.length > 1)
    return STAYS;
  if (!isBashOptions(shell.options)) {
    if (operands2.length > 2)
      return STAYS;
    if (operands2.length === 2)
      return unknownMove(shell);
  }
  const [operand] = operands2;
  if (operand === void 0)
    return home(shell, read2);
  if (operand === null || operand === "-" || /^[+-]\d+$/.test(operand))
    return unknownMove(shell);
  if (operand === "")
    return variant === "bash" ? STAYS : to(shell, ".", read2);
  return to(shell, operand, read2);
}
function home(shell, resolving) {
  const { set } = shell.variables.get("HOME");
  if (shell.variables.surelyUnset("HOME"))
    return STAYS;
  if (set?.paths !== "all" || set.text === null)
    return unknownMove(shell);
  return to(shell, set.text === "" ? "." : set.text, resolving);
}
function to(shell, operand, { links, dots }) {
  const absolute = isAbsolute(operand);
  const parts = operand.split("/");
  const [first2] = parts;
  if (!absolute && first2 !== "." && first2 !== ".." && mayLookElsewhere(shell))
    return unknownMove(shell);
  const at = parts.indexOf("..");
  const dotDot = at !== -1;
  if (dots !== false && dotDot)
    return unknownMove(shell);
  if (dotDot && parts.slice(at).some((part) => part !== ".." && part !== "." && part !== ""))
    return unknownMove(shell);
  let base = shell.cwd;
  if (absolute)
    base = "/";
  else if (dotDot)
    base = logical(shell);
  if (base === null)
    return unknownMove(shell);
  const folder = resolve(base, operand);
  const named2 = absolute || dotDot || logical(shell) !== null;
  const { variant } = shell.options;
  let text = folder;
  if (/^\/\/(?!\/)/.test(operand) && variant !== "zsh")
    text = `/${folder}`;
  return {
    kind: "moves",
    folder,
    pwd: links !== false || !named2 ? null : text,
    oldpwd: oldFolder(shell)
  };
}

// ../../../../node_modules/@zukhruf/shell/dist/grammars.generated.js
var ENV = {
  short: "a:C:iS:u:v0 	\n\v\f\r-P:",
  long: [
    { name: "argv0", arg: "required", alias: "a" },
    { name: "block-signal", arg: "optional" },
    { name: "chdir", arg: "required", alias: "C" },
    { name: "debug", arg: "none", alias: "v" },
    { name: "default-signal", arg: "optional" },
    { name: "env0-from", arg: "required" },
    { name: "help", arg: "none" },
    { name: "ignore-environment", arg: "none", alias: "i" },
    { name: "ignore-signal", arg: "optional" },
    { name: "list-signal-handling", arg: "none" },
    { name: "null", arg: "none", alias: "0" },
    { name: "quoting-style", arg: "required" },
    { name: "split-string", arg: "required", alias: "S" },
    { name: "unset", arg: "required", alias: "u" },
    { name: "version", arg: "none" }
  ],
  permute: false
};
var NICE = {
  short: "n:",
  long: [
    { name: "adjustment", arg: "required", alias: "n" },
    { name: "help", arg: "none" },
    { name: "version", arg: "none" }
  ],
  permute: false
};
var TIMEOUT = {
  short: "fk:pqs:v",
  long: [
    { name: "foreground", arg: "none", alias: "f" },
    { name: "help", arg: "none" },
    { name: "kill-after", arg: "required", alias: "k" },
    { name: "preserve-status", arg: "none", alias: "p" },
    { name: "quiet", arg: "none", alias: "q" },
    { name: "signal", arg: "required", alias: "s" },
    { name: "verbose", arg: "none", alias: "v" },
    { name: "version", arg: "none" }
  ],
  permute: false
};
var STDBUF = {
  short: "i:o:e:",
  long: [
    { name: "error", arg: "required", alias: "e" },
    { name: "help", arg: "none" },
    { name: "input", arg: "required", alias: "i" },
    { name: "output", arg: "required", alias: "o" },
    { name: "version", arg: "none" }
  ],
  permute: false
};
var CHROOT = {
  short: "G:g:u:",
  long: [
    { name: "groups", arg: "required" },
    { name: "help", arg: "none" },
    { name: "skip-chdir", arg: "none" },
    { name: "userspec", arg: "required" },
    { name: "version", arg: "none" }
  ],
  permute: false
};
var NOHUP = {
  short: "",
  long: [
    { name: "help", arg: "none" },
    { name: "version", arg: "none" }
  ],
  permute: false
};
var SETSID = {
  short: "Vhcfw",
  long: [
    { name: "ctty", arg: "none", alias: "c" },
    { name: "fork", arg: "none", alias: "f" },
    { name: "help", arg: "none", alias: "h" },
    { name: "version", arg: "none", alias: "V" },
    { name: "wait", arg: "none", alias: "w" }
  ],
  permute: false
};
var FLOCK = {
  short: "sexnoFuw:E:hV?",
  long: [
    { name: "close", arg: "none", alias: "o" },
    { name: "conflict-exit-code", arg: "required", alias: "E" },
    { name: "exclusive", arg: "none", alias: "x" },
    { name: "fcntl", arg: "none" },
    { name: "help", arg: "none", alias: "h" },
    { name: "length", arg: "required" },
    { name: "nb", arg: "none", alias: "n" },
    { name: "no-fork", arg: "none", alias: "F" },
    { name: "nonblocking", arg: "none", alias: "n" },
    { name: "shared", arg: "none", alias: "s" },
    { name: "start", arg: "required" },
    { name: "timeout", arg: "required", alias: "w" },
    { name: "unlock", arg: "none", alias: "u" },
    { name: "verbose", arg: "none" },
    { name: "version", arg: "none", alias: "V" },
    { name: "wait", arg: "required", alias: "w" }
  ],
  permute: false
};
var IONICE = {
  short: "n:c:p:P:u:tVh",
  long: [
    { name: "class", arg: "required", alias: "c" },
    { name: "classdata", arg: "required", alias: "n" },
    { name: "help", arg: "none", alias: "h" },
    { name: "ignore", arg: "none", alias: "t" },
    { name: "pgid", arg: "required", alias: "P" },
    { name: "pid", arg: "required", alias: "p" },
    { name: "uid", arg: "required", alias: "u" },
    { name: "version", arg: "none", alias: "V" }
  ],
  permute: false
};
var SCRIPT = {
  short: "aB:c:eE:fI:O:o:qm:T:VhdFkpr",
  long: [
    { name: "append", arg: "none", alias: "a" },
    { name: "command", arg: "required", alias: "c" },
    { name: "echo", arg: "required", alias: "E" },
    { name: "flush", arg: "none", alias: "f" },
    { name: "force", arg: "none" },
    { name: "help", arg: "none", alias: "h" },
    { name: "log-in", arg: "required", alias: "I" },
    { name: "log-io", arg: "required", alias: "B" },
    { name: "log-out", arg: "required", alias: "O" },
    { name: "log-timing", arg: "required", alias: "T" },
    { name: "logging-format", arg: "required", alias: "m" },
    { name: "output-limit", arg: "required", alias: "o" },
    { name: "quiet", arg: "none", alias: "q" },
    { name: "return", arg: "none", alias: "e" },
    { name: "timing", arg: "optional", alias: "t" },
    { name: "version", arg: "none", alias: "V" }
  ],
  permute: "owners-differ"
};
var SU = {
  short: "c:fg:G:lmpPTs:u:hVw:-",
  long: [
    { name: "command", arg: "required", alias: "c" },
    { name: "fast", arg: "none", alias: "f" },
    { name: "group", arg: "required", alias: "g" },
    { name: "help", arg: "none", alias: "h" },
    { name: "login", arg: "none", alias: "l" },
    { name: "no-pty", arg: "none", alias: "T" },
    { name: "preserve-environment", arg: "none", alias: "p" },
    { name: "pty", arg: "none", alias: "P" },
    { name: "session-command", arg: "required", alias: "C" },
    { name: "shell", arg: "required", alias: "s" },
    { name: "supp-group", arg: "required", alias: "G" },
    { name: "user", arg: "required", alias: "u" },
    { name: "version", arg: "none", alias: "V" },
    { name: "whitelist-environment", arg: "required", alias: "w" }
  ],
  permute: "owners-differ"
};
var SUDO = {
  short: "Aa:BbC:c:D:Eeg:Hh::iKklNnPp:R:r:SsT:t:U:u:Vv",
  long: [
    { name: "askpass", arg: "none", alias: "A" },
    { name: "auth-type", arg: "required", alias: "a" },
    { name: "background", arg: "none", alias: "b" },
    { name: "bell", arg: "none", alias: "B" },
    { name: "chdir", arg: "required", alias: "D" },
    { name: "chroot", arg: "required", alias: "R" },
    { name: "close-from", arg: "required", alias: "C" },
    { name: "command-timeout", arg: "required", alias: "T" },
    { name: "edit", arg: "none", alias: "e" },
    { name: "group", arg: "required", alias: "g" },
    { name: "help", arg: "none", alias: "h" },
    { name: "host", arg: "required" },
    { name: "list", arg: "none", alias: "l" },
    { name: "login", arg: "none", alias: "i" },
    { name: "login-class", arg: "required", alias: "c" },
    { name: "no-update", arg: "none", alias: "N" },
    { name: "non-interactive", arg: "none", alias: "n" },
    { name: "other-user", arg: "required", alias: "U" },
    { name: "preserve-env", arg: "optional", alias: "E" },
    { name: "preserve-groups", arg: "none", alias: "P" },
    { name: "prompt", arg: "required", alias: "p" },
    { name: "remove-timestamp", arg: "none", alias: "K" },
    { name: "reset-timestamp", arg: "none", alias: "k" },
    { name: "role", arg: "required", alias: "r" },
    { name: "set-home", arg: "none", alias: "H" },
    { name: "shell", arg: "none", alias: "s" },
    { name: "stdin", arg: "none", alias: "S" },
    { name: "type", arg: "required", alias: "t" },
    { name: "user", arg: "required", alias: "u" },
    { name: "validate", arg: "none", alias: "v" },
    { name: "version", arg: "none", alias: "V" }
  ],
  permute: false
};
var XARGS = {
  short: "0a:E:e::i::I:l::L:n:oprs:txP:d:J:R:S:",
  long: [
    { name: "arg-file", arg: "required", alias: "a" },
    { name: "delimiter", arg: "required", alias: "d" },
    { name: "eof", arg: "optional", alias: "e" },
    { name: "exit", arg: "none", alias: "x" },
    { name: "help", arg: "none", alias: "h" },
    { name: "interactive", arg: "none", alias: "p" },
    { name: "max-args", arg: "required", alias: "n" },
    { name: "max-chars", arg: "required", alias: "s" },
    { name: "max-lines", arg: "optional", alias: "l" },
    { name: "max-procs", arg: "required", alias: "P" },
    { name: "no-run-if-empty", arg: "none", alias: "r" },
    { name: "null", arg: "none", alias: "0" },
    { name: "open-tty", arg: "none", alias: "o" },
    { name: "process-slot-var", arg: "required" },
    { name: "replace", arg: "optional", alias: "I" },
    { name: "show-limits", arg: "none", alias: "S" },
    { name: "verbose", arg: "none", alias: "t" },
    { name: "version", arg: "none", alias: "v" }
  ],
  permute: false
};
var WATCH = {
  short: "bCcefd::ghq:n:prs:twvx",
  long: [
    { name: "beep", arg: "none", alias: "b" },
    { name: "chgexit", arg: "none", alias: "g" },
    { name: "color", arg: "none", alias: "c" },
    { name: "differences", arg: "optional", alias: "d" },
    { name: "equexit", arg: "required", alias: "q" },
    { name: "errexit", arg: "none", alias: "e" },
    { name: "exec", arg: "none", alias: "x" },
    { name: "follow", arg: "none", alias: "f" },
    { name: "help", arg: "none", alias: "h" },
    { name: "interval", arg: "required", alias: "n" },
    { name: "no-color", arg: "none", alias: "C" },
    { name: "no-rerun", arg: "none", alias: "r" },
    { name: "no-title", arg: "none", alias: "t" },
    { name: "no-wrap", arg: "none", alias: "w" },
    { name: "precise", arg: "none", alias: "p" },
    { name: "shotsdir", arg: "required", alias: "s" },
    { name: "version", arg: "none", alias: "v" }
  ],
  permute: false
};
var SSH = {
  short: "1246ACGKMNTVXYZafgknqstvxyB:D:E:F:I:J:L:O:P:Q:R:S:W:b:c:e:i:l:m:o:p:w:",
  long: [],
  permute: false
};
var TIME = {
  short: "af:o:pqvVhl",
  long: [
    { name: "append", arg: "none", alias: "a" },
    { name: "format", arg: "required", alias: "f" },
    { name: "help", arg: "none" },
    { name: "output-file", arg: "required", alias: "o" },
    { name: "portability", arg: "none", alias: "p" },
    { name: "quiet", arg: "none", alias: "q" },
    { name: "verbose", arg: "none", alias: "v" },
    { name: "version", arg: "none", alias: "V" }
  ],
  permute: false
};
var DOAS = {
  short: "a:C:Lnsu:",
  long: [],
  permute: false
};
var CAFFEINATE = {
  short: "mdhisut:w:",
  long: [],
  permute: false
};

// ../../../../node_modules/@zukhruf/shell/dist/wrappers.js
var mayShift = ({ node, value, fields }) => holdsPattern(node) || fields?.length !== 1 || value !== null && fields[0] !== value;
var baseName = (path) => path.slice(path.lastIndexOf("/") + 1);
var NOTHING_PRESERVED = { kind: "none" };
function joinPreserved(a, b) {
  if (a.kind === "none")
    return b;
  if (b.kind === "none")
    return a;
  if (a.kind === "all" || b.kind === "all")
    return { kind: "all" };
  if (a.kind === "unknown" || b.kind === "unknown")
    return { kind: "unknown" };
  return { kind: "names", names: [...a.names, ...b.names] };
}
var NO_EDITS = () => [];
var onPath = (wrapper) => wrapper.kind !== "command" || wrapper.path;
var NONE = { kind: "none" };
var REST = { kind: "rest" };
function command(grammar, meanings, operands2 = NONE, more = {}) {
  return {
    kind: "command",
    grammar,
    meanings,
    operands: operands2,
    path: more.path ?? true,
    ...more.legacy === void 0 ? {} : { legacy: more.legacy },
    edits: more.edits ?? NO_EDITS
  };
}
var GNU = { "--help": "alone", "--version": "alone" };
var UTIL_LINUX = { "-h": "alone", "-V": "alone" };
var DOAS_POLICY = () => [
  { kind: "unknown", keep: [] }
];
var SUDO_SETS = [
  "HOME",
  "LOGNAME",
  "MAIL",
  "PATH",
  "PS1",
  "SHELL",
  "USER",
  "USERNAME",
  "SUDO_COMMAND",
  "SUDO_GID",
  "SUDO_HOME",
  "SUDO_UID",
  "SUDO_USER"
];
var SUDO_DELETES = [
  "BASHOPTS",
  "CDPATH",
  "FPATH",
  "GLOBIGNORE",
  "HOSTALIASES",
  "IFS",
  "JAVA_TOOL_OPTIONS",
  "LOCALDOMAIN",
  "NLSPATH",
  "NULLCMD",
  "PATH_LOCALE",
  "PERL5DB",
  "PERL5LIB",
  "PERL5OPT",
  "PERLIO_DEBUG",
  "PERLLIB",
  "PS4",
  "PYTHONHOME",
  "PYTHONINSPECT",
  "PYTHONPATH",
  "PYTHONUSERBASE",
  "READNULLCMD",
  "RES_OPTIONS",
  "RUBYLIB",
  "RUBYOPT",
  "SHELLOPTS",
  "TERMCAP",
  "TERMINFO",
  "TERMINFO_DIRS",
  "TERMPATH",
  "TMPPREFIX",
  "ZDOTDIR"
];
function sudoPolicy(preserved) {
  if (preserved.kind === "all")
    return [
      { kind: "vary", names: SUDO_SETS },
      { kind: "may-set" },
      { kind: "unset-functions" },
      { kind: "unset", name: "BASH_ENV" },
      { kind: "unset", name: "ENV" },
      { kind: "may-unset", names: SUDO_DELETES }
    ];
  const keep = preserved.kind === "names" ? preserved.names : [];
  return [
    { kind: "unknown", keep },
    { kind: "unset-functions" },
    ...preserved.kind === "unknown" ? [] : ["BASH_ENV", "ENV"].filter((name) => !keep.includes(name)).map((name) => ({ kind: "unset", name }))
  ];
}
var PRELOAD = [
  "LD_PRELOAD",
  "DYLD_INSERT_LIBRARIES",
  "DYLD_FORCE_FLAT_NAMESPACE"
];
var EMPTY = { short: "", long: [], permute: false };
var PRECOMMANDS = [
  [
    "command",
    command({ short: "pvV", long: [], permute: false }, { "-p": "inert", "-v": "alone", "-V": "alone" }, NONE, { path: false })
  ],
  ["builtin", command(EMPTY, {}, NONE, { path: false })],
  ["noglob", command(EMPTY, {}, NONE, { path: false })],
  ["nocorrect", command(EMPTY, {}, NONE, { path: false })]
];
var SHELL_PRECOMMANDS = new Map([
  ...PRECOMMANDS,
  ["time", command(EMPTY, {}, NONE, { path: false })]
]);
var TIME2 = command(TIME, {
  ...GNU,
  "-V": "alone",
  "-a": "inert",
  "-f": "inert",
  "-o": "inert",
  "-p": "inert",
  "-q": "inert",
  "-v": "inert",
  "-h": "inert",
  "-l": "inert"
});
var TIME_KEYWORD = { ...TIME2, operands: REST };
var timeout = command(TIMEOUT, {
  ...GNU,
  "-f": "inert",
  "-k": "inert",
  "-p": "inert",
  "-q": "inert",
  "-s": "inert",
  "-v": "inert"
}, { kind: "duration" });
var PNPM_EXEC = command(
  {
    short: "rcF:y",
    long: [
      { name: "yes", arg: "none", alias: "y" },
      { name: "env-file", arg: "required" },
      { name: "registry", arg: "required" },
      { name: "recursive", arg: "none", alias: "r" },
      { name: "parallel", arg: "none" },
      { name: "no-reporter-hide-prefix", arg: "none" },
      { name: "report-summary", arg: "none" },
      { name: "shell-mode", arg: "none", alias: "c" },
      { name: "resume-from", arg: "required" },
      { name: "filter", arg: "required", alias: "F" }
    ],
    permute: false
  },
  // -r and --filter run the command in the folder of each package they select.
  {
    "-c": "shell",
    "-r": "unknown-folder",
    "-F": "unknown-folder",
    "-y": "inert",
    "--env-file": "read-environment",
    "--registry": "inert",
    "--parallel": "inert",
    "--no-reporter-hide-prefix": "inert",
    "--report-summary": "inert",
    "--resume-from": "inert"
  }
);
var PNPM_DLX = command({
  short: "cs",
  long: [
    { name: "shell-mode", arg: "none", alias: "c" },
    { name: "silent", arg: "none", alias: "s" },
    { name: "package", arg: "required" },
    { name: "allow-build", arg: "required" }
  ],
  permute: false
}, {
  "-c": "shell",
  "-s": "inert",
  "--package": "inert",
  "--allow-build": "inert"
});
var PNPM_BUILTINS = /* @__PURE__ */ new Set([
  "access",
  "add",
  "adduser",
  "approve",
  "approve-builds",
  "audit",
  "bin",
  "bugs",
  "c",
  "cache",
  "cat-file",
  "cat-index",
  "catalog",
  "change",
  "ci",
  "clean",
  "clean-install",
  "completion",
  "completion-server",
  "config",
  "create",
  "dedupe",
  "deploy",
  "deprecate",
  "dislink",
  "dist-tag",
  "dist-tags",
  "docs",
  "doctor",
  "edit",
  "env",
  "fetch",
  "find",
  "find-hash",
  "fund",
  "get",
  "help",
  "home",
  "i",
  "ic",
  "ignored-builds",
  "import",
  "info",
  "init",
  "install",
  "install-clean",
  "install-test",
  "issues",
  "it",
  "la",
  "lane",
  "licences",
  "licenses",
  "link",
  "list",
  "ll",
  "ln",
  "login",
  "logout",
  "ls",
  "m",
  "multi",
  "outdated",
  "owner",
  "owners",
  "pack",
  "pack-app",
  "patch",
  "patch-commit",
  "patch-remove",
  "peers",
  "permissions",
  "ping",
  "pipeline",
  "pkg",
  "prefix",
  "profile",
  "prune",
  "publish",
  "purge",
  "rb",
  "rebuild",
  "recursive",
  "remove",
  "repo",
  "restart",
  "rm",
  "root",
  "rt",
  "run",
  "run-script",
  "runtime",
  "s",
  "sbom",
  "se",
  "search",
  "self-update",
  "set",
  "set-script",
  "setup",
  "shim",
  "show",
  "ss",
  "stage",
  "star",
  "stars",
  "start",
  "stop",
  "store",
  "t",
  "tasks",
  "team",
  "test",
  "token",
  "tst",
  "un",
  "undeprecate",
  "uni",
  "uninstall",
  "unlink",
  "unpublish",
  "unstar",
  "up",
  "update",
  "upgrade",
  "v",
  "version",
  "view",
  "whoami",
  "why",
  "with"
]);
var PNPM = {
  kind: "subcommands",
  grammar: {
    short: "rwC:F:svhy",
    long: [
      { name: "recursive", arg: "none", alias: "r" },
      { name: "workspace-root", arg: "none", alias: "w" },
      { name: "dir", arg: "required", alias: "C" },
      { name: "filter", arg: "required", alias: "F" },
      { name: "filter-prod", arg: "required" },
      { name: "silent", arg: "none", alias: "s" },
      { name: "version", arg: "none", alias: "v" },
      { name: "help", arg: "none", alias: "h" },
      { name: "yes", arg: "none", alias: "y" },
      { name: "env-file", arg: "required" },
      { name: "store-dir", arg: "required" },
      { name: "state-dir", arg: "required" },
      { name: "npmrc-auth-file", arg: "required" },
      { name: "workspace-packages", arg: "required" },
      { name: "registry", arg: "required" },
      { name: "https-proxy", arg: "required" },
      { name: "http-proxy", arg: "required" },
      { name: "no-proxy", arg: "required" },
      { name: "color", arg: "optional" },
      { name: "reporter", arg: "required" },
      { name: "loglevel", arg: "required" },
      { name: "test-pattern", arg: "required" },
      { name: "changed-files-ignore-pattern", arg: "required" },
      { name: "workspace-concurrency", arg: "required" },
      { name: "ignore-workspace", arg: "none" },
      { name: "no-progress", arg: "none" },
      { name: "stream", arg: "none" },
      { name: "aggregate-output", arg: "none" },
      { name: "use-stderr", arg: "none" },
      { name: "fail-if-no-match", arg: "none" },
      { name: "no-fail-if-no-match", arg: "none" },
      { name: "include-workspace-root", arg: "none" },
      { name: "no-include-workspace-root", arg: "none" },
      { name: "sort", arg: "none" },
      { name: "no-sort", arg: "none" },
      { name: "reverse", arg: "none" },
      { name: "parallel", arg: "none" }
    ],
    permute: false
  },
  meanings: {
    "-C": "folder",
    "-r": "unknown-folder",
    "-w": "unknown-folder",
    "-F": "unknown-folder",
    "--filter-prod": "unknown-folder",
    "--env-file": "read-environment",
    "-v": "alone",
    "-h": "alone",
    "-s": "inert",
    "-y": "inert",
    "--store-dir": "inert",
    "--state-dir": "inert",
    "--npmrc-auth-file": "inert",
    "--workspace-packages": "inert",
    "--registry": "inert",
    "--https-proxy": "inert",
    "--http-proxy": "inert",
    "--no-proxy": "inert",
    "--color": "inert",
    "--reporter": "inert",
    "--loglevel": "inert",
    "--test-pattern": "inert",
    "--changed-files-ignore-pattern": "inert",
    "--workspace-concurrency": "inert",
    "--ignore-workspace": "inert",
    "--no-progress": "inert",
    "--stream": "inert",
    "--aggregate-output": "inert",
    "--use-stderr": "inert",
    "--fail-if-no-match": "inert",
    "--no-fail-if-no-match": "inert",
    "--include-workspace-root": "inert",
    "--no-include-workspace-root": "inert",
    "--sort": "inert",
    "--no-sort": "inert",
    "--reverse": "inert",
    "--parallel": "inert"
  },
  subcommands: /* @__PURE__ */ new Map([
    ["exec", PNPM_EXEC],
    ["dlx", PNPM_DLX]
  ]),
  scripts: /* @__PURE__ */ new Map(),
  builtins: PNPM_BUILTINS,
  paths: "program"
};
var YARN = {
  kind: "subcommands",
  grammar: {
    short: "vh",
    long: [
      { name: "cwd", arg: "required" },
      { name: "version", arg: "none", alias: "v" },
      { name: "help", arg: "none", alias: "h" },
      { name: "silent", arg: "none" },
      { name: "offline", arg: "none" },
      { name: "prefer-offline", arg: "none" },
      { name: "json", arg: "none" },
      { name: "verbose", arg: "none" },
      { name: "no-progress", arg: "none" },
      { name: "non-interactive", arg: "none" }
    ],
    permute: false
  },
  meanings: {
    "--cwd": "folder",
    "-v": "alone",
    "-h": "alone",
    "--silent": "inert",
    "--offline": "inert",
    "--prefer-offline": "inert",
    "--json": "inert",
    "--verbose": "inert",
    "--no-progress": "inert",
    "--non-interactive": "inert"
  },
  subcommands: /* @__PURE__ */ new Map(),
  // yarn 4's run: --require preloads a module in the binary's node, code the walk does
  // not read.
  scripts: /* @__PURE__ */ new Map([
    [
      "run",
      command({
        short: "TB",
        long: [
          { name: "inspect", arg: "optional" },
          { name: "inspect-brk", arg: "optional" },
          { name: "top-level", arg: "none", alias: "T" },
          { name: "binaries-only", arg: "none", alias: "B" },
          { name: "require", arg: "required" },
          { name: "silent", arg: "none" }
        ],
        permute: false
      }, {
        "--inspect": "inert",
        "--inspect-brk": "inert",
        "-T": "inert",
        "-B": "inert",
        "--require": "refused",
        "--silent": "inert"
      })
    ]
  ]),
  builtins: /* @__PURE__ */ new Set([
    "access",
    "add",
    "audit",
    "autoclean",
    "bin",
    "cache",
    "check",
    "config",
    "constraints",
    "create",
    "dedupe",
    "dlx",
    "exec",
    "explain",
    "generate-lock-entry",
    "generateLockEntry",
    "global",
    "help",
    "import",
    "info",
    "init",
    "install",
    "licenses",
    "link",
    "list",
    "lockfile",
    "login",
    "logout",
    "node",
    "npm",
    "outdated",
    "owner",
    "pack",
    "patch",
    "patch-commit",
    "plugin",
    "policies",
    "prune",
    "publish",
    "rebuild",
    "remove",
    "search",
    "set",
    "stage",
    "tag",
    "team",
    "unlink",
    "unplug",
    "up",
    "upgrade",
    "upgrade-interactive",
    "upgradeInteractive",
    "version",
    "versions",
    "why",
    "workspace",
    "workspaces"
  ]),
  paths: "folder"
};
var WRAPPERS = new Map([
  ...PRECOMMANDS,
  [
    "exec",
    // bash's exec -c runs the command with an empty environment.
    command({ short: "cla:", long: [], permute: false }, { "-c": "clear-environment", "-l": "inert", "-a": "inert" }, NONE, { path: false })
  ],
  ["time", TIME2],
  ["timeout", timeout],
  ["gtimeout", timeout],
  // GNU nice reads -N and --N before its options (nice.c).
  [
    "nice",
    command(NICE, { ...GNU, "-n": "inert" }, NONE, { legacy: /^--?\d+$/ })
  ],
  [
    "env",
    command(
      ENV,
      {
        ...GNU,
        "-C": "folder",
        "-S": "split",
        "-i": "clear-environment",
        "-": "clear-environment-and-may-end",
        "-u": "unset",
        "--env0-from": "read-environment",
        "-a": "inert",
        "-v": "inert",
        "-0": "inert",
        // Apple's -P searches its value for the program, as PATH does.
        "-P": "inert",
        "--block-signal": "inert",
        "--default-signal": "inert",
        "--ignore-signal": "inert",
        "--list-signal-handling": "inert",
        "--quoting-style": "inert",
        // GNU env takes a blank as an option only to stop with a usage error, as a
        // shebang line with options and no -S gives it.
        "- ": "alone",
        "-	": "alone",
        "-\n": "alone",
        "-\v": "alone",
        "-\f": "alone",
        "-\r": "alone"
      },
      // GNU env takes any word that holds a `=` (env.c main). Apple's env stops with an error
      // at one with an empty name, which setenv refuses, so it starts no program there.
      { kind: "assignments", pattern: /=/ }
    )
  ],
  [
    "caffeinate",
    command(CAFFEINATE, {
      "-h": "alone",
      "-m": "inert",
      "-d": "inert",
      "-i": "inert",
      "-s": "inert",
      "-u": "inert",
      "-t": "inert",
      "-w": "inert"
    })
  ],
  ["nohup", command(NOHUP, GNU)],
  // busybox runs the applet its next word names, by its name or a path to it (applets.c
  // busybox_main, 1.37.0). It reads an option only as that word, and each one prints or
  // installs, and runs no applet; -s is of --install.
  [
    "busybox",
    command({
      short: "s",
      long: [
        { name: "help", arg: "none" },
        { name: "install", arg: "none" },
        { name: "list", arg: "none" },
        { name: "list-full", arg: "none" },
        { name: "show", arg: "none" }
      ],
      permute: false
    }, {
      "--help": "alone",
      "--install": "alone",
      "--list": "alone",
      "--list-full": "alone",
      "--show": "alone",
      "-s": "alone"
    })
  ],
  // sudo(8): -e edits files, -l lists, -v, -V and -K run no command, and -h with no
  // value prints the help. -i starts the command in the target user's home and -R in
  // another root. sudo reads a VAR=value among its options, as parse_args.c's is_envar
  // says: a word with a `=` that starts with neither `/` nor `=`.
  [
    "sudo",
    command(SUDO, {
      "-D": "folder",
      "-i": "unknown-folder",
      "-R": "unknown-folder",
      "-e": "alone",
      "-l": "alone",
      "-K": "alone",
      "-V": "alone",
      "-v": "alone",
      "-h": "alone-without-value",
      "-A": "inert",
      "-a": "inert",
      "-B": "inert",
      "-b": "inert",
      "-C": "inert",
      "-c": "inert",
      "-E": "preserve-environment",
      "-g": "inert",
      "-H": "inert",
      "-k": "inert",
      "-N": "inert",
      "-n": "inert",
      "-P": "inert",
      "-p": "inert",
      "-r": "inert",
      "-S": "inert",
      "-s": "inert",
      "-T": "inert",
      "-t": "inert",
      "-U": "inert",
      "-u": "inert",
      "--host": "inert"
    }, { kind: "assignments-among-options", pattern: /^[^/=][^=]*=/ }, { edits: sudoPolicy })
  ],
  // OpenBSD doas(1): -C checks a config, -L clears a login, -s runs a shell.
  [
    "doas",
    command(DOAS, {
      "-C": "alone",
      "-L": "alone",
      "-s": "alone",
      "-a": "inert",
      "-n": "inert",
      "-u": "inert"
    }, NONE, { edits: DOAS_POLICY })
  ],
  [
    "setsid",
    command(SETSID, {
      ...UTIL_LINUX,
      "-c": "inert",
      "-f": "inert",
      "-w": "inert"
    })
  ],
  // stdbuf puts its library in the preload variable of the system and gives it the modes
  // in _STDBUF_I, _STDBUF_O and _STDBUF_E (stdbuf.c set_LD_PRELOAD).
  [
    "stdbuf",
    command(STDBUF, {
      ...GNU,
      "-i": { sets: ["_STDBUF_I", ...PRELOAD] },
      "-o": { sets: ["_STDBUF_O", ...PRELOAD] },
      "-e": { sets: ["_STDBUF_E", ...PRELOAD] }
    })
  ],
  // flock -? stops with a usage error, as any letter it does not know.
  [
    "flock",
    command(FLOCK, {
      ...UTIL_LINUX,
      "-?": "alone",
      "-s": "inert",
      "-e": "inert",
      "-x": "inert",
      "-n": "inert",
      "-o": "inert",
      "-F": "inert",
      "-u": "inert",
      "-w": "inert",
      "-E": "inert",
      "--fcntl": "inert",
      "--length": "inert",
      "--start": "inert",
      "--verbose": "inert"
    }, { kind: "lock-file" })
  ],
  // util-linux ionice(1): -p, -P and -u act on running processes, not on a command.
  [
    "ionice",
    command(IONICE, {
      ...UTIL_LINUX,
      "-p": "alone",
      "-P": "alone",
      "-u": "alone",
      "-c": "inert",
      "-n": "inert",
      "-t": "inert"
    })
  ],
  // GNU chroot(1): the command starts in the new root, or with --skip-chdir in the
  // caller's folder, which chroot.c allows only when the new root is the old one.
  [
    "chroot",
    command(CHROOT, {
      ...GNU,
      "--skip-chdir": "stay",
      "-G": "inert",
      "-g": "inert",
      "-u": "inert",
      "--groups": "inert",
      "--userspec": "inert"
    }, { kind: "root" })
  ],
  // script(1): util-linux `script [options] [FILE] -c COMMAND` and BSD
  // `script [-aeFkqr] [FILE [COMMAND…]]`, whose -p plays a recorded session back.
  [
    "script",
    command(SCRIPT, {
      ...UTIL_LINUX,
      "-c": "call",
      "-p": "alone",
      "-a": "inert",
      "-B": "inert",
      "-e": "inert",
      "-E": "inert",
      "-f": "inert",
      "-I": "inert",
      "-O": "inert",
      "-o": "inert",
      "-q": "inert",
      "-m": "inert",
      "-T": "inert",
      "-t": "inert",
      "-d": "inert",
      "-F": "inert",
      "-k": "inert",
      "-r": "inert",
      "--force": "inert"
    }, { kind: "optional", again: true })
  ],
  ["npx", { kind: "npm", runs: "npx" }],
  ["npm", { kind: "npm", runs: "npm" }],
  ["pnpx", PNPM_DLX],
  ["pnpm", PNPM],
  ["pn", PNPM],
  ["yarn", YARN],
  // bun.com/docs/pm/bunx.
  [
    "bunx",
    command({
      short: "p:",
      long: [
        { name: "bun", arg: "none" },
        { name: "no-install", arg: "none" },
        { name: "verbose", arg: "none" },
        { name: "silent", arg: "none" },
        { name: "package", arg: "required", alias: "p" }
      ],
      permute: false
    }, {
      "-p": "inert",
      "--bun": "inert",
      "--no-install": "inert",
      "--verbose": "inert",
      "--silent": "inert"
    })
  ]
]);
function unwrap(wrapper, words, from) {
  const read2 = (reading) => wrapper.kind === "subcommands" ? unwrapSubcommand(wrapper, words, from, reading) : {
    subcommand: null,
    script: false,
    next: commandOptions(wrapper, words, from, reading)
  };
  const taken = read2("again");
  return taken.next?.kind === "next" && taken.next.at < words.length ? taken : read2("once");
}
var programOptions = (program2, words) => commandOptions(program2, words, 1, "once");
function npmRunner(npm, { runs: runs2 }, words, from) {
  const given2 = words.slice(from);
  const texts = [];
  for (const { value, written } of given2) {
    const text = unquote(written);
    if (value !== null)
      texts.push(value);
    else if (!text.startsWith("-"))
      texts.push(`${UNKNOWN}${text}`);
    else if (/^-[\w.:@/-]+=/.test(text)) {
      const at = text.indexOf("=") + 1;
      texts.push(`${text.slice(0, at)}${UNKNOWN}${text.slice(at)}`);
    } else
      return { kind: "unknown-option", option: text };
  }
  const exec = npmExec(npm, runs2, texts);
  if (exec.kind === "none")
    return shifting(given2.slice(0, exec.reads), "again");
  if (exec.kind === "unknown-option")
    return exec;
  const run = exec.kind === "command" ? exec.words : [];
  const command3 = new Set(run);
  const own = given2.filter((_, i) => !command3.has(i));
  const shifted2 = shifting(own, "again");
  if (shifted2 !== null)
    return shifted2;
  const [first2] = run;
  if (first2 !== void 0) {
    const word = nth(given2, first2);
    const open = !given2.slice(0, first2).some(({ value }) => value === "--");
    if (open && mayBeOption(word))
      return { kind: "unknown-option", option: word.written };
  }
  const folders = [null];
  if (exec.kind === "stdin")
    return { kind: "stdin", folders };
  if (exec.kind === "call")
    return {
      kind: "call",
      script: exec.script.includes(UNKNOWN) ? null : exec.script,
      folders
    };
  return {
    kind: "reordered",
    at: from + own.length,
    folders,
    words: [
      ...words.slice(0, from),
      ...own,
      ...exec.words.map((i) => nth(given2, i))
    ],
    // npm exports a key its command line gives as npm_config_* (@npmcli/config
    // set-envs.js).
    edits: exec.nodeGyp ? [{ kind: "vary", names: ["npm_config_node_gyp"] }] : []
  };
}
function ended(words, at) {
  const before = words[at - 1];
  return before !== void 0 && unquote(before.written) === "--";
}
function shifting(read2, reading) {
  const word = read2.find((word2) => mayShift(word2) && (reading === "once" || word2.value === null || word2.fields === null || holdsPattern(word2.node)));
  return word === void 0 ? null : { kind: "unknown-option", option: word.written };
}
function unreadOption(words, read2) {
  const word = words[read2.at];
  const over = ended(words, read2.at) && read2.options.at(-1)?.next !== read2.at;
  return word === void 0 || over || !mayBeOption(word) ? null : { kind: "unknown-option", option: word.written };
}
var unreadAssignment = (word) => word?.value === null ? { kind: "unknown-option", option: word.written } : null;
function preservedBy(option, words) {
  if (option.value !== null)
    return {
      kind: "names",
      names: option.value.split(",").filter((name) => name !== "")
    };
  if (unquote(nth(words, option.at).written).includes("="))
    return { kind: "unknown" };
  return { kind: "all" };
}
function atSplit(wrapper, words, from, options, reading) {
  const split = options.find(({ name }) => wrapper.meanings[name] === "split");
  if (split === void 0)
    return null;
  const { value, at, cluster, next: next2 } = split;
  const shifted2 = shifting(words.slice(from, next2), reading);
  if (shifted2 !== null)
    return shifted2;
  const before = options.slice(0, options.indexOf(split));
  if (value === null || before.some(({ name }) => name === "-"))
    return { kind: "unknown-text" };
  return {
    kind: "split",
    string: value,
    at,
    cluster,
    next: next2,
    edits: before.filter(({ name }) => wrapper.meanings[name] === "unset").map(({ value: name }) => ({ kind: "unset", name }))
  };
}
function meant(wrapper, words, from, reading) {
  let at = from;
  let unread2 = null;
  if (wrapper.kind === "command" && wrapper.legacy !== void 0)
    while (at < words.length && wrapper.legacy.test(unquote(nth(words, at).written)))
      at += 1;
  const options = [];
  const assigned = [];
  for (; ; ) {
    const read2 = readOptions(wrapper.grammar, words, at);
    const split = atSplit(wrapper, words, from, read2.options, reading);
    if (split !== null)
      return split;
    if (read2.kind === "unknown-option")
      return read2;
    options.push(...read2.options);
    at = read2.at;
    if (wrapper.kind !== "command" || wrapper.operands.kind !== "rest")
      unread2 = unreadOption(words, read2);
    if (unread2 !== null)
      break;
    const among = wrapper.kind === "command" && wrapper.operands.kind === "assignments-among-options" ? wrapper.operands.pattern : null;
    if (among === null || at >= words.length || ended(words, at))
      break;
    const word = nth(words, at);
    if (!among.test(word.masked)) {
      if (!word.masked.startsWith("/"))
        unread2 = unreadAssignment(word);
      break;
    }
    assigned.push({ kind: "set", at });
    at += 1;
  }
  const shifted2 = shifting(words.slice(from, at), reading);
  if (shifted2 !== null)
    return shifted2;
  const folders = [];
  const edits = [];
  let preserved = NOTHING_PRESERVED;
  let call2 = null;
  let shell = false;
  let alone = false;
  let stay = false;
  let lost = false;
  for (const option of options) {
    const effect = wrapper.meanings[option.name];
    if (typeof effect === "object") {
      edits.push({ kind: "vary", names: effect.sets });
      continue;
    }
    switch (effect) {
      case "folder":
        folders.push(option.value);
        break;
      case "call":
        call2 = { script: option.value };
        break;
      case "shell":
        shell = true;
        break;
      case "alone":
        alone = true;
        break;
      case "alone-without-value":
        if (option.value === null)
          alone = true;
        break;
      case "clear-environment-and-may-end":
        if (!alone && option.next !== at)
          return { kind: "unknown-option", option: option.name };
        edits.push({ kind: "clear" });
        break;
      case "clear-environment":
        edits.push({ kind: "clear" });
        break;
      case "unset":
        edits.push({ kind: "unset", name: option.value });
        break;
      case "read-environment":
        edits.push({ kind: "unknown", keep: [] });
        break;
      case "preserve-environment":
        preserved = joinPreserved(preserved, preservedBy(option, words));
        break;
      case "unknown-folder":
        lost = true;
        break;
      case "stay":
        stay = true;
        break;
      // atSplit returned at the first one.
      case "split":
      case "inert":
      case "walked":
        break;
      case "refused":
      case void 0:
        return { kind: "unknown-option", option: option.name };
    }
  }
  if (lost)
    folders.push(null);
  if (alone)
    return { kind: "alone" };
  if (unread2 !== null)
    return unread2;
  return {
    kind: "options",
    at,
    options,
    folders,
    edits: [
      ...wrapper.kind === "command" ? wrapper.edits(preserved) : [],
      ...edits,
      ...assigned
    ],
    call: call2,
    shell,
    stay
  };
}
function unwrapSubcommand(wrapper, words, from, reading) {
  const before = meant(wrapper, words, from, reading);
  const ends = (next2) => ({
    subcommand: null,
    script: false,
    next: next2
  });
  if (before.kind === "unknown-option")
    return ends(words.slice(from).some((word2) => {
      const name2 = unquote(word2.written);
      return mayShift(word2) || !name2.startsWith("-") && !wrapper.builtins.has(name2);
    }) ? before : null);
  if (before.kind === "alone")
    return ends(null);
  if (before.kind !== "options")
    return ends(before);
  const word = words[before.at];
  if (word === void 0)
    return ends(null);
  const name = unquote(word.written);
  if (wrapper.builtins.has(name))
    return ends(null);
  const joined2 = (after) => {
    if (after === null || !("folders" in after))
      return after;
    const folders = [...before.folders, ...after.folders];
    if (after.kind === "call")
      return { ...after, folders };
    const edits = [...before.edits, ...after.edits];
    return after.kind === "next" ? {
      ...after,
      folders,
      options: [...before.options, ...after.options],
      edits
    } : { ...after, folders, edits };
  };
  const then = wrapper.subcommands.get(name);
  if (then !== void 0)
    return {
      subcommand: name,
      script: false,
      next: joined2(commandOptions(then, words, before.at + 1, reading))
    };
  const scripts = wrapper.scripts.get(name);
  if (scripts !== void 0) {
    const after = commandOptions(scripts, words, before.at + 1, reading);
    return {
      subcommand: name,
      script: after?.kind === "next",
      next: joined2(after)
    };
  }
  if (wrapper.paths === "folder" && /[\\/]/.test(name) && !/^@[^/]+\/[^/]+$/.test(name)) {
    const shifted2 = shifting([word], reading);
    if (shifted2 !== null)
      return ends(shifted2);
    const again = unwrapSubcommand(wrapper, words, before.at + 1, reading);
    const after = again.next;
    if (after === null || !("folders" in after))
      return again;
    return {
      ...again,
      next: joined2({ ...after, folders: [word.value, ...after.folders] })
    };
  }
  return {
    subcommand: null,
    script: true,
    next: {
      kind: "next",
      at: before.at,
      folders: before.folders,
      options: before.options,
      edits: before.edits
    }
  };
}
var DURATION = /^(?:\s*\+?(?:(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|0x(?:[\da-f]+(?:\.[\da-f]*)?|\.[\da-f]+)(?:p[+-]?\d+)?|inf(?:inity)?)[smhd]?|\$\{?[A-Z_]\w*\}?)$/i;
var optionAfterOperand = (words, at) => {
  for (let i = at; i < words.length; i += 1) {
    const word = unquote(nth(words, i).written);
    if (word === "--")
      return null;
    if (/^-./.test(word))
      return word;
  }
  return null;
};
function commandOptions(wrapper, words, from, reading) {
  const options = meant(wrapper, words, from, reading);
  if (options.kind === "alone")
    return null;
  if (options.kind !== "options")
    return options;
  let j = options.at;
  const written = (i) => unquote(words[i]?.written ?? "");
  const folders = [...options.folders];
  const edits = [...options.edits];
  const operands2 = wrapper.operands;
  const shifted2 = () => shifting(words.slice(options.at, j), reading);
  switch (operands2.kind) {
    case "none":
    case "rest":
      break;
    case "assignments": {
      if (written(j) === "-")
        return { kind: "unknown-option", option: "-" };
      while (j < words.length && operands2.pattern.test(nth(words, j).masked)) {
        edits.push({ kind: "set", at: j });
        j += 1;
      }
      const unread2 = unreadAssignment(words[j]);
      if (unread2 !== null)
        return unread2;
      break;
    }
    case "assignments-among-options":
      break;
    case "duration":
      if (j >= words.length)
        return null;
      if (!DURATION.test(written(j)))
        return { kind: "unknown-option", option: written(j) };
      j += 1;
      break;
    case "root":
      if (j >= words.length)
        return null;
      if (!options.stay)
        folders.push(nth(words, j).value);
      j += 1;
      break;
    case "lock-file": {
      if (j >= words.length)
        return null;
      j += 1;
      const command3 = words[j];
      if (command3 !== void 0 && mayBeOption(command3))
        return { kind: "unknown-option", option: command3.written };
      if (written(j) === "-c" || written(j) === "--command") {
        const script = words[j + 1];
        return shifted2() ?? {
          kind: "call",
          script: script === void 0 || mayShift(script) ? null : script.value,
          folders
        };
      }
      break;
    }
    case "one":
    case "optional": {
      if (operands2.kind === "one" && j >= words.length)
        return null;
      const at = Math.min(j + 1, words.length);
      const over = !operands2.again || at === j || ended(words, j);
      j = at;
      if (over)
        break;
      const after = shifted2() ?? commandOptions({
        ...wrapper,
        operands: operands2.kind === "one" ? REST : NONE,
        edits: NO_EDITS
      }, words, at, reading);
      if (after === null || !("folders" in after))
        return after;
      folders.push(...after.folders);
      if (after.kind === "next" && options.call !== null)
        return { kind: "call", script: options.call.script, folders };
      if (after.kind === "call")
        return { ...after, folders };
      edits.push(...after.edits);
      return after.kind === "next" ? {
        ...after,
        folders,
        options: [...options.options, ...after.options],
        edits
      } : { ...after, folders, edits };
    }
  }
  const refused = shifted2();
  if (refused !== null)
    return refused;
  if (wrapper.grammar.permute === "owners-differ" && !ended(words, j)) {
    const option = optionAfterOperand(words, j);
    if (option !== null)
      return { kind: "unknown-option", option };
  }
  if (options.call !== null)
    return { kind: "call", script: options.call.script, folders };
  return options.shell ? { kind: "shell", at: j, folders, edits } : { kind: "next", at: j, folders, options: options.options, edits };
}
var XARGS2 = command(XARGS, {
  "-h": "alone",
  "-v": "alone",
  "--process-slot-var": "refused",
  "-0": "inert",
  "-a": "inert",
  "-E": "inert",
  "-e": "inert",
  "-i": "inert",
  "-I": "inert",
  "-l": "inert",
  "-L": "inert",
  "-n": "inert",
  "-o": "inert",
  "-p": "inert",
  "-r": "inert",
  "-s": "inert",
  "-t": "inert",
  "-x": "inert",
  "-P": "inert",
  "-d": "inert",
  "-J": "inert",
  "-R": "inert",
  "-S": "inert"
});
var SSH2 = command(SSH, {
  "-V": "alone",
  "-G": "alone",
  "-Q": "alone",
  "-Z": "alone",
  "-o": "walked",
  "-F": "walked",
  "-1": "inert",
  "-2": "inert",
  "-4": "inert",
  "-6": "inert",
  "-A": "inert",
  "-C": "inert",
  "-K": "inert",
  "-M": "inert",
  "-N": "inert",
  "-T": "inert",
  "-X": "inert",
  "-Y": "inert",
  "-a": "inert",
  "-f": "inert",
  "-g": "inert",
  "-k": "inert",
  "-n": "inert",
  "-q": "inert",
  "-s": "inert",
  "-t": "inert",
  "-v": "inert",
  "-x": "inert",
  "-y": "inert",
  "-B": "inert",
  "-D": "inert",
  "-E": "inert",
  "-I": "inert",
  "-J": "inert",
  "-L": "inert",
  "-O": "inert",
  "-P": "inert",
  "-R": "inert",
  "-S": "inert",
  "-W": "inert",
  "-b": "inert",
  "-c": "inert",
  "-e": "inert",
  "-i": "inert",
  "-l": "inert",
  "-m": "inert",
  "-p": "inert",
  "-w": "inert"
}, { kind: "one", again: true });
var SU2 = command(SU, {
  ...UTIL_LINUX,
  "-c": "call",
  "-C": "call",
  "-l": "unknown-folder",
  "-": "unknown-folder",
  "-f": "inert",
  "-g": "inert",
  "-G": "inert",
  "-m": "inert",
  "-p": "inert",
  "-P": "inert",
  "-T": "inert",
  "-s": "inert",
  "-u": "inert",
  "-w": "inert"
}, { kind: "optional", again: true });
var WATCH2 = command(WATCH, {
  "-h": "alone",
  "-v": "alone",
  "-x": "walked",
  "-b": "inert",
  "-C": "inert",
  "-c": "inert",
  "-e": "inert",
  "-f": "inert",
  "-d": "inert",
  "-g": "inert",
  "-q": "inert",
  "-n": "inert",
  "-p": "inert",
  "-r": "inert",
  "-s": "inert",
  "-t": "inert",
  "-w": "inert"
});
var FIND_RUNS = /* @__PURE__ */ new Map([
  ["-exec", "here"],
  ["-ok", "here"],
  ["-execdir", "file"],
  ["-okdir", "file"]
]);
var switches = (...names) => names.map((name) => ({ name, arg: "optional" }));
var values = (...names) => names.map((name) => ({ name, arg: "required" }));
var aliased = (options, aliases) => options.map((option) => {
  const alias = aliases[option.name];
  return alias === void 0 ? option : { ...option, alias };
});
var DOCKER_GLOBAL = command({
  short: "Dc:H:l:hv",
  long: aliased([
    ...switches("debug", "help", "tls", "tlsverify", "version"),
    ...values("config", "context", "host", "log-level", "tlscacert", "tlscert", "tlskey")
  ], {
    debug: "D",
    context: "c",
    host: "H",
    "log-level": "l",
    help: "h",
    version: "v"
  }),
  permute: false
}, {
  "-h": "alone",
  "-v": "alone",
  "-D": "inert",
  "-c": "inert",
  "-H": "inert",
  "-l": "inert",
  "--tls": "inert",
  "--tlsverify": "inert",
  "--config": "inert",
  "--tlscacert": "inert",
  "--tlscert": "inert",
  "--tlskey": "inert"
});
var DOCKER_RUN = {
  short: "ditPqa:c:e:h:l:m:p:u:v:w:",
  long: [
    ...switches("detach", "disable-content-trust", "help", "init", "interactive", "no-healthcheck", "oom-kill-disable", "privileged", "publish-all", "quiet", "read-only", "rm", "sig-proxy", "tty", "use-api-socket"),
    ...values("add-host", "annotation", "attach", "blkio-weight", "blkio-weight-device", "cap-add", "cap-drop", "cgroup-parent", "cgroupns", "cidfile", "cpu-period", "cpu-quota", "cpu-rt-period", "cpu-rt-runtime", "cpu-shares", "cpus", "cpuset-cpus", "cpuset-mems", "detach-keys", "device", "device-cgroup-rule", "device-read-bps", "device-read-iops", "device-write-bps", "device-write-iops", "dns", "dns-option", "dns-search", "domainname", "entrypoint", "env", "env-file", "expose", "gpus", "group-add", "health-cmd", "health-interval", "health-retries", "health-start-interval", "health-start-period", "health-timeout", "hostname", "ip", "ip6", "ipc", "isolation", "label", "label-file", "link", "link-local-ip", "log-driver", "log-opt", "mac-address", "memory", "memory-reservation", "memory-swap", "memory-swappiness", "mount", "name", "network", "network-alias", "oom-score-adj", "pid", "pids-limit", "platform", "publish", "pull", "restart", "runtime", "security-opt", "shm-size", "stop-signal", "stop-timeout", "storage-opt", "sysctl", "tmpfs", "ulimit", "umask", "user", "userns", "uts", "volume", "volume-driver", "volumes-from", "workdir")
  ],
  permute: false
};
var COMPOSE = {
  short: "vf:p:",
  long: [
    ...switches("all-resources", "compatibility", "dry-run", "help", "verbose", "version"),
    ...values("ansi", "env-file", "file", "parallel", "profile", "progress", "project-directory", "project-name")
  ],
  permute: false
};
var COMPOSE_COMMANDS = /* @__PURE__ */ new Map([
  [
    "exec",
    {
      short: "ditTe:u:w:",
      long: [
        ...switches("detach", "dry-run", "help", "interactive", "no-TTY", "no-tty", "privileged", "tty"),
        ...values("env", "index", "user", "workdir")
      ],
      permute: false
    }
  ],
  [
    "run",
    {
      short: "diqtPTe:l:p:u:v:w:",
      long: [
        ...switches("build", "detach", "dry-run", "help", "interactive", "no-TTY", "no-deps", "no-tty", "quiet", "quiet-build", "quiet-pull", "remove-orphans", "rm", "service-ports", "tty", "use-aliases"),
        ...values("cap-add", "cap-drop", "entrypoint", "env", "env-from-file", "label", "name", "publish", "pull", "user", "volume", "workdir")
      ],
      permute: false
    }
  ]
]);
function dockerCommand(words) {
  const compose = baseName(words[0]?.written ?? "") === "docker-compose";
  let i = 1;
  if (!compose) {
    const global = meant(DOCKER_GLOBAL, words, 1, "once");
    if (global.kind === "unknown-option")
      return global;
    if (global.kind !== "options")
      return null;
    i = global.at;
  }
  let grammar = DOCKER_RUN;
  if (compose || words[i]?.written === "compose") {
    const end2 = readOptions(COMPOSE, words, compose ? i : i + 1);
    if (end2.kind === "unknown-option")
      return end2;
    i = end2.at;
    grammar = COMPOSE_COMMANDS.get(words[i]?.written ?? "");
  } else {
    if (words[i]?.written === "container")
      i += 1;
    const verb = words[i]?.written;
    if (verb !== "run" && verb !== "exec")
      grammar = void 0;
  }
  if (grammar === void 0) {
    const subcommand = words[i];
    return subcommand?.value === null ? { kind: "unknown-option", option: subcommand.written } : shifting(words.slice(1, i + 1), "once");
  }
  const end = readOptions(grammar, words, i + 1);
  if (end.kind === "unknown-option")
    return end;
  const unread2 = unreadOption(words, end);
  if (unread2 !== null)
    return unread2;
  const at = end.at + 1;
  const shifted2 = shifting(words.slice(1, at), "once");
  if (shifted2 !== null)
    return shifted2;
  if (words[i]?.written === "exec")
    return at < words.length ? { kind: "exec", at } : null;
  if (end.at >= words.length)
    return null;
  const entrypoint = end.options.findLast(({ name }) => name === "--entrypoint");
  return entrypoint === void 0 ? { kind: "image", at } : { kind: "entrypoint", entrypoint, at };
}

// ../../../../node_modules/@zukhruf/shell/dist/option-commands.js
function read(grammar, words) {
  const tokens = words.map((value) => ({
    written: value ?? "",
    masked: value ?? "",
    value
  }));
  const options = readOptions(grammar, tokens, 1);
  if (options.kind !== "options")
    return options;
  const ended2 = words[options.at - 1] === "--" && options.at - 1 >= 1;
  return words[options.at] === null && !ended2 ? "unknown" : options;
}
var BASH_LETTERS = "abefhkmnprtuvxBCEHPT";
var BASH_SET2 = {
  short: `${BASH_LETTERS}o;`,
  long: [],
  permute: false,
  plus: true
};
var BASH_SET_NAMES = /* @__PURE__ */ new Set([
  "allexport",
  "braceexpand",
  "emacs",
  "errexit",
  "errtrace",
  "functrace",
  "hashall",
  "histexpand",
  "history",
  "ignoreeof",
  "interactive-comments",
  "keyword",
  "monitor",
  "noclobber",
  "noexec",
  "noglob",
  "nolog",
  "notify",
  "nounset",
  "onecmd",
  "physical",
  "pipefail",
  "posix",
  "privileged",
  "verbose",
  "vi",
  "xtrace"
]);
function bashSet(options, words) {
  const checked = read(BASH_SET2, words);
  if (checked === "unknown")
    return forgetNamed(options, "set");
  if (checked.kind === "unknown-option")
    return "refused";
  let changed = options;
  for (let at = 1; at < words.length; at += 1) {
    const word = words[at];
    if (word === null)
      return forgetNamed(changed, "set");
    if (word === void 0 || word === "-" || word === "--")
      break;
    if (!/^[-+]/.test(word))
      break;
    const on = word.startsWith("-");
    for (const letter of word.slice(1)) {
      if (letter !== "o") {
        if (!BASH_LETTERS.includes(letter))
          return changed;
        changed = setLetter(changed, letter, on);
        continue;
      }
      const name = words[at + 1];
      if (name === null)
        return forgetNamed(changed, "set");
      if (name === void 0 || name === "" || /^[-+]/.test(name))
        continue;
      at += 1;
      if (!BASH_SET_NAMES.has(name))
        return changed;
      changed = setNamed(changed, name, on);
    }
  }
  return changed;
}
var DASH_SET = {
  short: "abefimsuvxCEIVo:",
  long: [],
  permute: false,
  plus: true
};
var DASH_SET_NAMES = /* @__PURE__ */ new Set([
  "errexit",
  "noglob",
  "ignoreeof",
  "interactive",
  "monitor",
  "noexec",
  "stdin",
  "xtrace",
  "verbose",
  "vi",
  "emacs",
  "noclobber",
  "allexport",
  "notify",
  "nounset",
  "nolog",
  "pipefail",
  "debug"
]);
function dashSet(options, words) {
  const checked = read(DASH_SET, words);
  if (checked === "unknown")
    return forgetNamed(options, "set");
  if (checked.kind === "unknown-option")
    return "refused";
  let changed = options;
  for (const option of checked.options) {
    const on = option.sign === "-";
    if (option.name !== "-o") {
      if (option.name === "-a" || option.name === "-e")
        changed = setLetter(changed, option.name.slice(1), on);
      continue;
    }
    if (option.value === null) {
      if (words[option.at + 1] === void 0)
        continue;
      return forgetNamed(changed, "set");
    }
    if (!DASH_SET_NAMES.has(option.value))
      return "refused";
    if (option.value === "allexport" || option.value === "errexit")
      changed = setNamed(changed, option.value, on);
  }
  return changed;
}
function setCommand(options, words) {
  if (options.variant === "zsh")
    return zshSet(options, words);
  const bash = bashSet(options, words);
  if (options.variant === "bash")
    return bash === "refused" ? options : bash;
  const dash = dashSet(options, words);
  if (bash === "refused")
    return dash === "refused" ? options : dash;
  return bash;
}
var SHOPT = { short: "psuoq", long: [], permute: false };
function shoptCommand(options, words) {
  if (options.variant === "zsh")
    return options;
  const flags = read(SHOPT, words);
  if (flags === "unknown")
    return forgetOptions(options);
  if (flags.kind === "unknown-option")
    return options;
  const has = (flag) => flags.options.some(({ name }) => name === flag);
  if (has("-s") === has("-u"))
    return options;
  const kind = has("-o") ? "shopt-o" : "shopt";
  let changed = options;
  for (const name of words.slice(flags.at))
    changed = setNamed(changed, name, has("-s"), kind);
  return changed;
}
var ZSH_LETTERS = "0123456789BCDEFGHIJKLMNOPQRSTUVWXYZabdefghiklmnprtuvwxy";
var optionName = (option, words) => option.value ?? (words[option.at + 1] === void 0 ? "lists" : null);
var ZSH_SET = {
  short: `${ZSH_LETTERS.replace("A", "").replace("s", "")}o:A:s`,
  long: [],
  permute: false,
  plus: true
};
function zshSet(options, words) {
  const parsed = read(ZSH_SET, words);
  if (parsed === "unknown" || parsed.kind === "unknown-option")
    return forgetOptions(options);
  let changed = options;
  for (const option of parsed.options) {
    if (option.name === "-A")
      break;
    changed = zshOption(changed, option, option.sign === "-", words);
  }
  return changed;
}
function zshOption(options, option, on, words) {
  if (option.name !== "-o")
    return setLetter(options, option.name.slice(1), on);
  const name = optionName(option, words);
  return name === "lists" ? options : setNamed(options, name, on);
}
var EMULATE_FLAGS = { short: "lLR", long: [], permute: false };
var EMULATE_OPTIONS = {
  short: `${ZSH_LETTERS.replace("c", "")}o:c:`,
  long: [],
  permute: false,
  plus: true
};
var EMULATE_ZSH_LETTERS = "0123456789BCDEFGHIJKLMNOPQRSTUVWXYZabdefghiklmnprstuvwxy";
var EMULATE_KSH_LETTERS = "CTXabefilmnprstuvx";
function laterCommands(options, words) {
  const forgotten = forgetOptions(options);
  const tokens = words.map((value) => ({
    written: value ?? "",
    masked: value ?? "",
    value
  }));
  const texts = /* @__PURE__ */ new Map();
  for (let from = 1; from < words.length; from += 1) {
    const read2 = readOptions(EMULATE_OPTIONS, tokens, from);
    if (read2.kind !== "options")
      continue;
    for (const option of read2.options)
      if (option.name === "-c" && option.next <= words.length)
        texts.set(option.at, option.value);
  }
  const [first2, ...more] = texts.values();
  return first2 === void 0 ? { kind: "sets", options: forgotten } : { kind: "may-run", options: forgotten, texts: [first2, ...more] };
}
function emulateCommand(options, words) {
  const sets = { kind: "sets", options: forgetOptions(options) };
  const flags = read(EMULATE_FLAGS, words);
  if (flags === "unknown")
    return laterCommands(options, words);
  if (flags.kind === "unknown-option")
    return sets;
  const mode = words[flags.at];
  if (mode === void 0 || flags.options.some(({ name }) => name === "-l"))
    return sets;
  if (mode === null)
    return laterCommands(options, words);
  const after = words.slice(flags.at);
  const rest = read(EMULATE_OPTIONS, after);
  if (rest === "unknown")
    return laterCommands(options, words);
  if (rest.kind === "unknown-option" || rest.at < after.length)
    return sets;
  const live = options.shOptionLetters;
  let unknown = false;
  for (const option of rest.options) {
    if (option.name === "-c" || option.name === "-o")
      continue;
    const letter = option.name.slice(1);
    const zsh = EMULATE_ZSH_LETTERS.includes(letter);
    const ksh = EMULATE_KSH_LETTERS.includes(letter);
    const takes = live === null ? zsh === ksh ? zsh : null : live ? ksh : zsh;
    if (takes === false)
      return sets;
    if (takes === null)
      unknown = true;
  }
  const command3 = rest.options.find(({ name }) => name === "-c");
  return command3 === void 0 ? sets : {
    kind: "runs",
    options: sets.options,
    text: unknown ? null : command3.value
  };
}
function starts(variant, shell, bash) {
  switch (variant) {
    case "bash":
      return { variant, ...shell, actsLikeSh: false, ...bash };
    case "posix":
      return {
        variant,
        ...shell,
        actsLikeSh: true,
        noprofile: bash.noprofile
      };
    case "zsh":
      return { variant, ...shell };
  }
}
var BASH_VALUE_OPTIONS = /* @__PURE__ */ new Set([
  "--rcfile",
  "--init-file"
]);
function shellFlags(variant, tokens) {
  const words = tokens.map((token) => mayShift(token) ? null : token.value);
  const changes = [];
  let runsString = false;
  let readsStdin = false;
  let unknown = false;
  let login = false;
  let interactive = false;
  let noprofile = false;
  let norc = false;
  let rcfile;
  let operand;
  let emulation = "zsh";
  let i = 1;
  const named2 = (name, on) => {
    if (name === void 0 || !on || variant !== "zsh")
      return;
    if (name === null) {
      login = null;
      interactive = null;
      return;
    }
    const plain = name.toLowerCase().replaceAll("_", "");
    if (plain === "login")
      login = true;
    if (plain === "interactive")
      interactive = true;
  };
  const anyOption = () => {
    unknown = true;
    login = null;
    interactive = null;
    readsStdin = true;
    emulation = null;
    changes.push(forgetOptions);
  };
  const takeValues = (count) => {
    if (tokens.slice(i + 1, i + 1 + count).some(mayShift))
      anyOption();
    i += count;
  };
  if (variant === "zsh" && words[1] === "--emulate") {
    const mode = words[2];
    emulation = mode ?? null;
    changes.push((options) => options.variant === "zsh" ? emulateCommand(options, ["emulate", mode ?? null]).options : options);
    takeValues(1);
    i += 1;
  }
  for (; i < words.length; i += 1) {
    const word = words[i];
    if (word === null || word === void 0) {
      if (runsString || word === void 0 || // The fields of a value that holds a pattern start past its leading blanks.
      NO_OPTION.test(nth(tokens, i).written.trimStart())) {
        operand = i;
        break;
      }
      anyOption();
      continue;
    }
    if (word === "--" || word === "-") {
      operand = i + 1;
      break;
    }
    if (BASH_VALUE_OPTIONS.has(word)) {
      if (variant === "bash")
        rcfile = words[i + 1] ?? null;
      takeValues(1);
      continue;
    }
    if (/^(?:--|\+-)[a-z]/i.test(word)) {
      if (word === "--posix" && variant !== "zsh")
        changes.push((options) => setNamed(options, "posix", true));
      if (word === "--login" && variant !== "zsh")
        login = true;
      if (word === "--noprofile" && variant !== "zsh")
        noprofile = true;
      if (word === "--norc" && variant !== "zsh")
        norc = true;
      if (variant === "zsh") {
        const name = word.slice(2).replaceAll("-", "_");
        named2(name, word.startsWith("--"));
        changes.push((options) => setNamed(options, name, word.startsWith("--")));
      }
      continue;
    }
    if (!/^[-+]./.test(word)) {
      operand = i;
      break;
    }
    const on = word.startsWith("-");
    let taken = 0;
    for (let k = 0; k < word.length - 1; k += 1) {
      const letter = word.charAt(k + 1);
      if (letter === "c" && on)
        runsString = true;
      else if (letter === "s" && on)
        readsStdin = true;
      else if (letter === "o" && variant === "zsh") {
        const rest = word.slice(k + 2);
        const name = rest === "" ? words[i + 1 + taken] : rest;
        if (rest === "")
          taken += 1;
        named2(name, on);
        if (name !== void 0)
          changes.push((options) => setNamed(options, name, on));
        break;
      } else if (letter === "o" || letter === "O" && variant !== "zsh") {
        const name = words[i + 1 + taken];
        taken += 1;
        if (letter === "o")
          named2(name, on);
        if (name !== void 0)
          changes.push((options) => setNamed(options, name, on, letter === "O" ? "shopt" : "set"));
      } else {
        if (letter === "l" && on)
          login = true;
        if (letter === "i" && on)
          interactive = true;
        changes.push((options) => setLetter(options, letter, on));
      }
    }
    takeValues(taken);
  }
  return {
    runsString,
    readsStdin,
    operand,
    emulation,
    unknown,
    starts: starts(variant, { login, interactive }, {
      noprofile,
      norc,
      rcfile
    }),
    options: (start) => changes.reduce((options, change) => change(options), start)
  };
}
function arraySet(variant, words) {
  if (variant !== "zsh")
    return null;
  let array = null;
  let sorted = false;
  let at = 1;
  for (; at < words.length; at += 1) {
    const word = words[at] ?? null;
    if (array !== null)
      break;
    if (word === null)
      return "unknown";
    if (!/^[-+]./.test(word))
      break;
    for (let i = 1; i < word.length; i += 1) {
      const letter = word.charAt(i);
      if (letter === "s")
        sorted = true;
      else if (letter === "o") {
        if (i + 1 === word.length)
          at += 1;
        break;
      } else if (letter === "A") {
        const rest = word.slice(i + 1);
        const name = rest === "" ? words[at += 1] : rest;
        if (name === void 0)
          return null;
        array = { name, how: word.startsWith("-") ? "replace" : "initial" };
        break;
      }
    }
  }
  if (array === null)
    return null;
  if (array.name === null)
    return "unknown";
  const values3 = words.slice(at);
  return {
    name: array.name,
    how: array.how,
    values: sorted ? values3.map(() => null) : values3
  };
}

// ../../../../node_modules/@zukhruf/shell/dist/shell-syntax-error.js
var ShellSyntaxError = class extends Error {
  /** Tells this error from other errors in a log. */
  name = "ShellSyntaxError";
  /** The text that did not parse: the line, or a nested script. */
  text;
  /** The language the text was parsed in. */
  variant;
  /** From 1. */
  line;
  /** From 1. */
  column;
  /** mvdan/sh's message, without its place: ``reached EOF without closing quote `"` ``. */
  reason;
  /** `reason` is mvdan/sh's message; `cause` is the error of sh-syntax. */
  constructor(where, options) {
    super(`${where.variant} ${where.line}:${where.column}: ${where.reason}`, options);
    this.text = where.text;
    this.variant = where.variant;
    this.line = where.line;
    this.column = where.column;
    this.reason = where.reason;
  }
};

// ../../../../node_modules/@zukhruf/shell/dist/split-string.js
import { isDeepStrictEqual } from "node:util";
var BLANK = /[ \t\n\v\f\r]/;
var ESCAPES = /* @__PURE__ */ new Map([
  ['"', '"'],
  ["#", "#"],
  ["$", "$"],
  ["'", "'"],
  ["\\", "\\"],
  ["f", "\f"],
  ["n", "\n"],
  ["r", "\r"],
  ["t", "	"],
  ["v", "\v"]
]);
function splitAs(owner, text, variable) {
  const words = [];
  let word = null;
  let quote2 = null;
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    const next2 = text.charAt(i + 1);
    let piece = char;
    if (char === quote2) {
      quote2 = null;
      continue;
    } else if (quote2 === "'") {
      if (char === "\\" && (next2 === "\\" || next2 === "'")) {
        piece = next2;
        i += 1;
      }
    } else if (char === '"' || char === "'" && quote2 === null) {
      quote2 = char;
      piece = "";
    } else if (char === "\\") {
      if (next2 === "c" && quote2 === null)
        break;
      const escaped = ESCAPES.get(next2);
      if (escaped !== void 0)
        piece = escaped;
      else if (next2 === "_")
        piece = quote2 === null ? null : " ";
      else if (owner === "apple" && BLANK.test(next2))
        piece = next2;
      else
        return { kind: "refused" };
      i += 1;
    } else if (char === "$") {
      const name = /^\$\{([a-z_]\w*)\}/i.exec(text.slice(i))?.[1];
      if (name === void 0)
        return { kind: "refused" };
      piece = variable(name);
      if (piece === null)
        return { kind: "unknown" };
      i += "${}".length + name.length - 1;
      if (owner === "apple" && piece === "" && word === null)
        continue;
    } else if (quote2 === null && BLANK.test(char))
      piece = null;
    else if (char === "#" && word === null)
      break;
    if (piece !== null)
      word = word === null ? piece : word + piece;
    else if (word !== null) {
      words.push(word);
      word = null;
    }
  }
  if (quote2 !== null)
    return { kind: "refused" };
  if (word !== null)
    words.push(word);
  return { kind: "words", words };
}
function splitString(text, variable) {
  const gnu = splitAs("gnu", text, variable);
  const apple = splitAs("apple", text, variable);
  return isDeepStrictEqual(gnu, apple) ? gnu : { kind: "unknown" };
}

// ../../../../node_modules/@zukhruf/shell/dist/walker.js
var next = (scope) => /* @__PURE__ */ new Map([["next", scope]]);
function add(ends, edge, scope) {
  ends.set(edge, join(ends.get(edge), scope));
  return ends;
}
function merge(ends, more) {
  for (const [edge, scope] of more)
    add(ends, edge, scope);
  return ends;
}
function take(ends, edge) {
  const taken = ends.get(edge);
  ends.delete(edge);
  return taken;
}
var joined = (ends) => [...ends.values()].reduce(join, void 0);
var falling = (ends, scope) => scope === void 0 ? ends : merge(ends, next(scope));
var OUTSIDE = { loops: 0, function: false };
var lineNumber = (source, offset) => source.subarray(0, offset).toString().split("\n").length;
function readyNow(walker) {
  const ready = /* @__PURE__ */ new Map();
  for (let at = walker; at !== null; at = at.outer)
    if (at.top !== null)
      ready.set(at.script, at.oneRead ? Infinity : lineNumber(at.source, at.top.end));
  return ready;
}
function isReady(walker, ready) {
  const line = ready.get(walker.script);
  return line === void 0 || walker.top !== null && lineNumber(walker.source, walker.top.start) > line;
}

// ../../../../node_modules/@zukhruf/shell/dist/unread.js
function unread(walker, scope) {
  return unreadFrom(readyNow(walker), scope);
}
function unreadFrom(now, scope) {
  scope.cwd = null;
  scope.positional = null;
  forgetAll(scope);
  for (const [name, alias] of scope.aliases)
    scope.aliases.set(name, { ...alias, ready: joinReady(alias.ready, now) });
  scope.unaliased.clear();
  scope.options = forgetOptions(scope.options);
  const { variables } = scope;
  for (const name of variables.names())
    variables.update(name, (variable) => ({
      set: variable.set && { ...variable.set, paths: "some" },
      exported: variable.exported && "some",
      integer: variable.integer && "some",
      nameref: variable.nameref === void 0 ? void 0 : null
    }));
  variables.unlisted = "exported";
  for (const [name, declared] of scope.functions)
    scope.functions.set(name, declared.kind === "unknown" ? { kind: "unknown", paths: "some" } : { kind: "redefinable", declaration: declared.declaration });
  for (const name of scope.exportedFunctions.keys())
    scope.exportedFunctions.set(name, "some");
  for (const frame of scope.locals) {
    for (const name of frame.hidden.keys())
      frame.hidden.set(name, null);
    frame.unnamed = new Map([...variables.names(), ...frame.unnamed?.keys() ?? []].map((name) => [
      name,
      null
    ]));
  }
  if (!("since" in scope.shadowed))
    scope.shadowed = { since: now };
  return scope;
}
function unreadEnds(walker, scope, reach) {
  const at = unread(walker, scope);
  const ends = /* @__PURE__ */ new Map([
    ["next", at],
    ["exit", clone(at)]
  ]);
  if (reach.function)
    ends.set("return", clone(at));
  for (let level = 1; level <= reach.loops; level += 1) {
    ends.set(`break ${level}`, clone(at));
    ends.set(`continue ${level}`, clone(at));
  }
  return ends;
}

// ../../../../node_modules/@zukhruf/shell/dist/walk.js
function* atExit(walker, scope) {
  if (scope === void 0)
    return;
  for (const { action, by, filtered, in: set } of scope.exit)
    yield* reread(walker, action, { kind: "trap", in: set }, clone(scope), filtered, by);
}
var NESTED_DEPTH = 4;
var SHELL_LANGUAGES = /* @__PURE__ */ new Map([
  ["bash", "bash"],
  ["sh", "posix"],
  ["dash", "posix"],
  ["ash", "posix"],
  ["zsh", "zsh"],
  ["fish", "bash"]
]);
var UNREAD_SHELLS = /* @__PURE__ */ new Set([
  "brush",
  "csh",
  "elvish",
  "es",
  "hush",
  "ion",
  "ksh",
  "ksh88",
  "ksh93",
  "loksh",
  "mksh",
  "mrsh",
  "murex",
  "nsh",
  "nu",
  "oh",
  "oksh",
  "osh",
  "pwsh",
  "rbash",
  "rc",
  "rksh",
  "rush",
  "rzsh",
  "sush",
  "tcsh",
  "xonsh",
  "yash",
  "ysh"
]);
function* walkLine(parser, file, text, variant, start) {
  yield* walkScript(file, text, startScope(start.cwd, start.environment, variant, null), {
    source: { kind: "line" },
    parser,
    files: start.read === void 0 ? null : { read: start.read, trees: /* @__PURE__ */ new Map() },
    npm: { parser: null },
    // The host runs the line in a shell with no terminal.
    interactive: false,
    depth: 0,
    filtered: false,
    remote: null,
    unseenLayer: false,
    repeated: false,
    rewritten: false,
    rereads: 0,
    outer: null,
    oneRead: false,
    calls: 0,
    silent: false,
    memo: null
  });
}
function* walkScript(file, text, scope, { source: scriptSource, parser, files, npm, interactive, depth, filtered, remote, unseenLayer, repeated, rewritten, rereads, outer, oneRead, calls, silent, memo }) {
  const source = Buffer.from(text);
  const { variant } = scope.options;
  const known = {
    cwd: scope.cwd,
    variables: scope.variables.clone(),
    positional: scope.positional,
    options: scope.options
  };
  const script = {
    kind: "script",
    stmts: file.stmts,
    text,
    variant,
    depth,
    place: remote ?? localPlace(scope.cwd, exportedEnvironment(scope), scope),
    source: scriptSource,
    word: (node) => toWord(source, node, known, "any")
  };
  yield script;
  const walker = {
    parser,
    files,
    npm,
    interactive,
    source,
    depth,
    rereads,
    outer,
    oneRead,
    top: null,
    remote,
    unseenLayer,
    repeated,
    rewritten,
    script,
    timed: /* @__PURE__ */ new Set(),
    piped: /* @__PURE__ */ new Map(),
    path: [],
    substitution: null,
    reach: outer?.reach ?? OUTSIDE,
    calls,
    silent,
    expands: null,
    memo,
    ignoresErrexit: outer?.ignoresErrexit ?? false
  };
  const ends = yield* statements(walker, file.stmts, scope, filtered);
  if (outer !== null)
    return ends;
  walker.top = null;
  yield* atExit(walker, joined(ends));
  return /* @__PURE__ */ new Map();
}
function* framed(walker, frame, steps) {
  walker.path.push(frame);
  const result = yield* steps();
  walker.path.pop();
  return result;
}
function* ignoringErrexit(walker, steps) {
  const around = walker.ignoresErrexit;
  walker.ignoresErrexit = true;
  const result = yield* steps();
  walker.ignoresErrexit = around;
  return result;
}
function addFailed(walker, ends, failed) {
  const errexit = !walker.ignoresErrexit && failed.options.errexit;
  if (errexit !== false)
    add(ends, "exit", clone(failed));
  return errexit === true ? ends : add(ends, "next", failed);
}
function* within(walker, reach, steps) {
  const around = walker.reach;
  walker.reach = reach;
  const result = yield* steps();
  walker.reach = around;
  return result;
}
function* statements(walker, list, scope, filtered) {
  const ends = /* @__PURE__ */ new Map();
  let at = scope;
  for (const [index, stmt] of list.entries()) {
    if (list === walker.script.stmts)
      walker.top = stmt;
    const out = yield* framed(walker, { kind: "list", list, index }, () => statement(walker, stmt, at, filtered));
    const fallen = take(out, "next");
    merge(ends, out);
    if (fallen === void 0)
      return ends;
    at = fallen;
  }
  return merge(ends, next(at));
}
function* statement(walker, stmt, scope, filtered) {
  const ends = yield* statementEnds(walker, stmt, scope, filtered);
  const passed = take(ends, "passed");
  if (passed !== void 0)
    add(ends, "next", passed);
  const failed = take(ends, "failed");
  if (failed === void 0)
    return ends;
  return stmt?.negated === true ? add(ends, "next", failed) : addFailed(walker, ends, failed);
}
var PIPE_BYTES = 512;
function redirectionsHold(source, stmt, variant) {
  const outputs = /* @__PURE__ */ new Set();
  for (const node of stmt.redirs) {
    const input = source[node.opPos.offset] === "<".charCodeAt(0);
    const fd = node.n?.value ?? (input ? "0" : "1");
    if (!/^\d$/.test(fd))
      return false;
    if (!redirectionOpens(source, node, fd, variant, outputs))
      return false;
    if (input)
      outputs.delete(fd);
    else
      outputs.add(fd);
  }
  return true;
}
function isShortText(word) {
  const parts = word.parts.flatMap((part) => part.type === "DblQuoted" && !part.dollar ? part.parts : [part]);
  return parts.every((part) => part.type === "Lit" || part.type === "SglQuoted") && Buffer.byteLength(parts.map(({ value }) => value).join("")) < PIPE_BYTES;
}
function redirectionOpens(source, node, fd, variant, outputs) {
  if (node.word === null)
    return false;
  const target2 = scriptText(source, node.word);
  switch (node.op) {
    // bash feeds a here-document and a here-string alike (redir.c here_document_to_fd): a
    // short text through a pipe, an empty one from /dev/null and a long one from a temporary
    // file. zsh writes each to a temporary file.
    case RedirOperator.Hdoc:
    case RedirOperator.DashHdoc:
      return variant === "bash" && (node.hdoc === null || isShortText(node.hdoc));
    // bash expands a `~` that starts a here-string or stands after a `:` in it (probed).
    case RedirOperator.WordHdoc:
      return variant === "bash" && !target2.includes("~") && isShortText(node.word);
    // A copy fails where the line closed the descriptor it copies, and `<&FILE` is an
    // ambiguous redirect.
    case RedirOperator.DplIn:
      return false;
    // `>&FILE` opens the file on descriptor 1 alone: `2>&FILE` is an ambiguous redirect.
    // POSIX leaves it unspecified (XCU 2.7.6), and dash refuses it.
    case RedirOperator.DplOut:
      return outputs.has(target2) || variant !== "posix" && fd === "1" && target2 === "/dev/null";
    default:
      return target2 === "/dev/null";
  }
}
function forgetDescriptor(redirect, scope) {
  const name = /^\{([a-z_]\w*)/i.exec(redirect.n?.value ?? "")?.[1];
  if (name === void 0)
    return;
  const written = target(scope, name);
  if (written === null) {
    forgetAll(scope);
    return;
  }
  const was = scope.variables.get(written);
  forgetNumber(scope, written);
  scope.variables.update(written, (now) => joinVariable(was, now));
}
function* statementEnds(walker, stmt, scope, filtered) {
  if (stmt === null)
    return next(scope);
  const stdoutRedirected = filtered || stmt.redirs.some((r) => stdoutToFile(walker.source, r));
  for (const redirect of stmt.redirs) {
    yield* substitutions(walker, stmt, redirect, scope);
    forgetDescriptor(redirect, scope);
  }
  const refused = stmt.background || redirectionsHold(walker.source, stmt, scope.options.variant) ? void 0 : refusedScope(walker, stmt.cmd, scope);
  if (!stmt.cmd)
    return refused === void 0 ? next(scope) : next(scope).set("failed", refused);
  if (!stmt.background) {
    const before = optionVariables(scope);
    const ends = stmt.negated ? yield* ignoringErrexit(walker, () => command2(walker, stmt, scope, stdoutRedirected)) : yield* command2(walker, stmt, scope, stdoutRedirected);
    if (refused !== void 0)
      merge(ends, refusedEnds(walker, stmt.cmd, refused, joined(ends), stmt.negated));
    for (const at of ends.values())
      optionsWritten(before, at);
    return ends;
  }
  yield* subshell(walker, scope, (own) => command2(walker, stmt, own, stdoutRedirected));
  return next(scope);
}
var isSimple = (cmd) => cmd?.type === "CallExpr" || cmd?.type === "DeclClause" || cmd?.type === "LetClause";
function refusedScope(walker, cmd, scope) {
  const refused = clone(scope);
  if (isSimple(cmd))
    forgetExpansionWrites(walker, cmd, refused);
  return refused;
}
function surelyNamed(walker, cmd, scope) {
  let words;
  if (cmd.type === "CallExpr")
    words = cmd.args;
  else if (cmd.type === "LetClause")
    words = [letWord(cmd)];
  else
    words = cmd.variant === null ? [] : [litWord(cmd.variant)];
  return aliasCommand(walker, words, scope) === null && lexemes(walker.source, words, scope).some((word) => {
    const fields = positionalFrom([word]);
    return fields !== null && fields.length > 0;
  });
}
function refusedEnds(walker, cmd, before, after, negated) {
  if (!isSimple(cmd))
    return /* @__PURE__ */ new Map([[negated ? "next" : "failed", before]]);
  const failed = surelyNamed(walker, cmd, before) ? before : join(before, after);
  const ends = /* @__PURE__ */ new Map([["failed", failed]]);
  if (cmd.type === "CallExpr" && cmd.args.length === 0)
    return ends;
  if (isBashOptions(before.options) && before.options.posix !== false)
    ends.set("exit", clone(failed));
  return ends;
}
var optionVariables = (scope) => ({
  options: scope.options,
  posixly: scope.variables.get("POSIXLY_CORRECT"),
  zsh: scope.variables.get("options"),
  path: scope.variables.get("path")
});
function lastpipeState(options) {
  if (options.variant === "zsh")
    return true;
  return options.lastpipe;
}
function optionsWritten(before, scope) {
  const { options } = scope;
  if (options.variant === "zsh") {
    if (scope.variables.get("path") !== before.path)
      forget(scope, "PATH");
    if (sameOptions(before.options, options) && scope.variables.get("options") !== before.zsh)
      scope.options = forgetOptions(options);
    return;
  }
  if (scope.variables.get("POSIXLY_CORRECT") !== before.posixly)
    posixFollows(scope);
}
function writeBesideMode(scope, write2) {
  const was = scope.variables.get("POSIXLY_CORRECT");
  write2();
  const now = scope.variables.get("POSIXLY_CORRECT");
  if (now !== was)
    scope.variables.put("POSIXLY_CORRECT", joinVariable(was, now));
}
var ARITHMETIC_ASSIGNS = new Set(Object.entries(BinAritOperator).filter(([name]) => name.endsWith("Assgn")).map(([, op]) => op));
function expansionWrite(walker, node, scope) {
  if (node.type === "ParamExp") {
    const op = node.exp?.op;
    if (op !== ParExpOperator.AssignUnset && op !== ParExpOperator.AssignUnsetOrNull)
      return;
    if (node.excl || node.param === null) {
      forgetAll(scope);
      return;
    }
    const value = scope.variables.value(node.param.value) ?? null;
    const kept = node.index === null && value !== null && (value !== "" || op === ParExpOperator.AssignUnset);
    if (!kept)
      forget(scope, node.param.value);
    return;
  }
  const assigned = node.type === "BinaryArithm" && ARITHMETIC_ASSIGNS.has(node.op) ? node.x : node.type === "UnaryArithm" && (node.op === UnAritOperator.Inc || node.op === UnAritOperator.Dec) ? node.x : void 0;
  if (assigned === void 0)
    return;
  const name = assigned === null ? void 0 : /^[a-z_]\w*(?=\[|$)/i.exec(nodeText(walker.source, assigned))?.[0];
  if (name === void 0)
    forgetAll(scope);
  else
    forgetNumber(scope, name);
}
var isPlainArithm = (expr) => expr.parts.length === 1 && expr.parts[0]?.type === "Lit";
function arithmeticAssignments(walker, exprs, scope) {
  for (const expr of exprs) {
    if (expr?.type !== "BinaryArithm")
      continue;
    if (expr.op === BinAritOperator.Comma) {
      arithmeticAssignments(walker, [expr.x, expr.y], scope);
      continue;
    }
    const [part, ...others] = expr.x?.type === "Word" ? expr.x.parts : [];
    if (expr.op !== BinAritOperator.Assgn || part?.type !== "Lit" || others.length > 0 || !/^[a-z_]\w*$/i.test(part.value))
      continue;
    const value = arithmValue(walker.source, expr.y, scope);
    if (value !== null)
      writeBesideMode(scope, () => {
        setVariable(scope, part.value, value.toString());
      });
  }
}
var ARITHMETIC_TESTS = /* @__PURE__ */ new Set([
  BinTestOperator.TsEql,
  BinTestOperator.TsNeq,
  BinTestOperator.TsLss,
  BinTestOperator.TsLeq,
  BinTestOperator.TsGtr,
  BinTestOperator.TsGeq
]);
function arithmeticOf(node) {
  switch (node.type) {
    case "ArithmExp":
    case "ArithmCmd":
      return [node.x];
    case "LetClause":
      return node.exprs;
    case "CStyleLoop":
      return [node.init, node.cond, node.post];
    case "Assign":
    case "ArrayElem":
      return [node.index];
    case "ParamExp": {
      const index = node.index?.type === "Word" && node.index.parts.length === 1 && node.index.parts[0]?.type === "Lit" && /^[@*]$/.test(node.index.parts[0].value) ? null : node.index;
      return [index, node.slice?.offset ?? null, node.slice?.length ?? null];
    }
    case "BinaryTest":
      return ARITHMETIC_TESTS.has(node.op) ? [node.x, node.y].map((side) => side?.type === "Word" ? side : null) : [];
    default:
      return [];
  }
}
function testedElementHidesWrites(walker, node, scope) {
  if (node.type !== "UnaryTest" || node.op !== UnTestOperator.TsVarSet || node.x?.type !== "Word")
    return false;
  const value = wordValue(walker.source, node.x, scope, "any");
  const element = elementName(value);
  return value === null || element !== null && !holdsNoWrite(scope, element.index);
}
function hidesWrites(walker, exprs, scope) {
  return exprs.some((expr) => {
    if (expr === null)
      return false;
    switch (expr.type) {
      case "Word": {
        const value = wordValue(walker.source, expr, scope, "any");
        return value === null || !holdsNoWrite(scope, value);
      }
      case "ParenArithm":
      case "UnaryArithm":
        return hidesWrites(walker, [expr.x], scope);
      case "BinaryArithm":
        return hidesWrites(walker, expr.op === BinAritOperator.Assgn ? [expr.y] : [expr.x, expr.y], scope);
      default:
        return true;
    }
  });
}
function forgetExpansionWrites(walker, node, scope) {
  const found = [];
  walk(node, (child) => {
    if (child.type !== "CmdSubst" && child.type !== "ProcSubst") {
      if (hidesWrites(walker, arithmeticOf(child), scope) || testedElementHidesWrites(walker, child, scope))
        forgetAll(scope);
      writeBesideMode(scope, () => {
        expansionWrite(walker, child, scope);
      });
      return;
    }
    found.push(child);
    return false;
  });
  return found;
}
function* substitutions(walker, stmt, node, scope) {
  for (const child of forgetExpansionWrites(walker, node, scope)) {
    const { path, substitution } = walker;
    walker.substitution = { stmt, path: [...path], outer: substitution };
    walker.path = [];
    yield* subshell(walker, scope, (own) => {
      own.options = substituted(own.options);
      return statements(walker, child.stmts, own, true);
    });
    walker.path = path;
    walker.substitution = substitution;
  }
}
function* subshell(walker, scope, steps) {
  const own = {
    ...clone(scope),
    environment: { parent: scope.environment }
  };
  own.exit.clear();
  const ends = yield* within(walker, { ...walker.reach, loops: 0 }, () => steps(own));
  yield* atExit(walker, joined(ends));
}
function* leftOfPipe(walker, stmt, scope) {
  const cmd = stmt?.cmd;
  if (stmt === null || cmd?.type !== "BinaryCmd" || cmd.op !== BinCmdOperator.Pipe && cmd.op !== BinCmdOperator.PipeAll) {
    yield* subshell(walker, scope, (own) => statement(walker, stmt, own, true));
    return;
  }
  passStdin(walker, stmt, [cmd.x]);
  if (cmd.y)
    walker.piped.set(cmd.y, pipedText(walker, yield* literalOutput(walker, cmd.x, scope)));
  yield* framed(walker, { kind: "binary", cmd, side: "x" }, () => leftOfPipe(walker, cmd.x, scope));
  yield* framed(walker, { kind: "binary", cmd, side: "y" }, () => subshell(walker, scope, (own) => {
    own.execStdin = false;
    return statement(walker, cmd.y, own, true);
  }));
}
function* command2(walker, stmt, scope, filtered) {
  const cmd = stmt.cmd;
  if (cmd === null)
    return next(scope);
  feedGroup(walker, stmt, compoundLists(cmd), scope);
  switch (cmd.type) {
    case "CallExpr": {
      const clause = scope.options.variant === "posix" ? posixDeclaration(cmd) : null;
      if (clause !== null)
        return yield* declClause(walker, stmt, clause, scope, filtered);
      yield* substitutions(walker, stmt, cmd.assigns, scope);
      yield* substitutions(walker, stmt, cmd.args, scope);
      if (cmd.args.length === 0) {
        for (const assign of cmd.assigns)
          assignVariable(walker, assign, scope);
        return next(scope);
      }
      return yield* call(walker, stmt, cmd.args, cmd.assigns, scope, filtered);
    }
    case "BinaryCmd": {
      const pipe = cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll;
      passStdin(walker, stmt, pipe ? [cmd.x] : [cmd.x, cmd.y]);
      if (pipe) {
        if (cmd.y)
          walker.piped.set(cmd.y, pipedText(walker, yield* literalOutput(walker, cmd.x, scope)));
        yield* framed(walker, { kind: "binary", cmd, side: "x" }, () => leftOfPipe(walker, cmd.x, scope));
        const lastpipe = lastpipeState(scope.options);
        if (lastpipe !== false) {
          const before = clone(scope);
          const ends = yield* framed(walker, { kind: "binary", cmd, side: "y" }, () => statement(walker, cmd.y, scope, filtered));
          return lastpipe === true ? ends : merge(ends, next(before));
        }
        yield* framed(walker, { kind: "binary", cmd, side: "y" }, () => subshell(walker, scope, (own) => {
          own.execStdin = false;
          return statement(walker, cmd.y, own, filtered);
        }));
        return next(scope);
      }
      const { passed, failedBefore, failedLast, jumped } = yield* andOr(walker, cmd, scope, filtered);
      for (const at of [passed, failedBefore])
        if (at !== void 0)
          add(jumped, "next", at);
      if (failedLast === void 0)
        return jumped;
      return cmd.y?.negated === true ? add(jumped, "next", failedLast) : addFailed(walker, jumped, failedLast);
    }
    case "Subshell":
      yield* subshell(walker, scope, (own) => statements(walker, cmd.stmts, own, filtered));
      return next(scope);
    case "Block":
      return yield* statements(walker, cmd.stmts, scope, filtered);
    case "IfClause":
      return yield* ifClause(walker, cmd, scope, filtered);
    case "WhileClause":
      return yield* loop(walker, scope, function* (head) {
        const status = yield* within(walker, inLoop(walker), () => condition(walker, cmd.cond, head, filtered));
        const checked = rounded(status.jumped);
        const [runs2, ends] = cmd.until ? [status.failed, status.passed] : [status.passed, status.failed];
        const stops = join(ends, checked.again);
        if (runs2 === void 0)
          return { ...checked, stops };
        const body = yield* round(walker, runs2, (at) => statements(walker, cmd.do, at, filtered));
        return {
          again: join(checked.again, body.again),
          out: merge(checked.out, body.out),
          stops
        };
      });
    case "ForClause": {
      if (cmd.loop?.type === "CStyleLoop") {
        const { init, cond, post } = cmd.loop;
        yield* arithmetic(walker, stmt, init, scope);
        return yield* loop(walker, scope, function* (head) {
          yield* arithmetic(walker, stmt, cond, head);
          const stops = clone(head);
          const pass = yield* round(walker, head, (at2) => statements(walker, cmd.do, at2, filtered));
          if (pass.again !== void 0)
            yield* arithmetic(walker, stmt, post, pass.again);
          return { ...pass, stops };
        });
      }
      yield* substitutions(walker, stmt, cmd.loop, scope);
      const over = loopValues(walker, cmd, scope);
      const names = over?.names ?? [];
      const values3 = over?.values ?? null;
      if (values3 === null)
        return yield* mayRepeat(walker, scope, (at2) => {
          for (const name of names)
            forget(at2, name);
          return statements(walker, cmd.do, at2, filtered);
        });
      const ends = /* @__PURE__ */ new Map();
      let at = scope;
      for (const value of values3) {
        if (at === void 0)
          return ends;
        for (const name of names)
          setVariable(at, name, value);
        const pass = yield* round(walker, at, (from) => statements(walker, cmd.do, from, filtered));
        merge(ends, pass.out);
        at = pass.again;
      }
      return falling(ends, at);
    }
    case "RepeatClause":
      yield* substitutions(walker, stmt, cmd.count, scope);
      return yield* mayRepeat(walker, scope, (at) => statements(walker, cmd.do, at, filtered));
    case "CaseClause":
      return yield* caseClause(walker, stmt, cmd, scope, filtered);
    case "TryClause": {
      const tried = cmd.try ? yield* statements(walker, cmd.try.stmts, scope, filtered) : next(scope);
      const all = joined(tried);
      if (!cmd.always || all === void 0)
        return tried;
      const always = yield* statements(walker, cmd.always.stmts, all, filtered);
      const after = take(always, "next");
      if (after !== void 0)
        for (const edge of tried.keys())
          add(always, edge, clone(after));
      return always;
    }
    case "TimeClause":
      if (cmd.stmt)
        walker.timed.add(cmd.stmt);
      return yield* statement(walker, cmd.stmt, scope, filtered);
    case "CoprocClause":
      yield* subshell(walker, scope, (own) => statement(walker, cmd.stmt, own, filtered));
      return next(scope);
    case "FuncDecl": {
      if (cmd.body === null)
        return next(scope);
      const declaration = {
        body: cmd.body,
        script: walker.script,
        source: walker.source,
        oneRead: walker.oneRead,
        top: walker.top,
        path: [...walker.path],
        aliases: new Map([...walker.expands ?? scope.aliases].filter(([name]) => !isRemoved(walker, scope, name)))
      };
      if (isAnonymous(cmd)) {
        yield* substitutions(walker, stmt, cmd.args, scope);
        return yield* functionBody(walker, stmt, declaration, [], scope, filtered, walker.calls, positionalFrom(lexemes(walker.source, cmd.args, scope)));
      }
      const exports = isBashOptions(scope.options);
      for (const name of [cmd.name, ...cmd.names]) {
        if (!name)
          continue;
        scope.functions.set(name.value, { kind: "declared", declaration });
        if (exports)
          exportWritten(scope.exportedFunctions, name.value, scope.options.allexport);
      }
      return next(scope);
    }
    case "DeclClause":
      return yield* declClause(walker, stmt, cmd, scope, filtered);
    case "ArithmCmd": {
      const hidden2 = hidesWrites(walker, [cmd.x], scope);
      yield* substitutions(walker, stmt, cmd, scope);
      if (!hidden2)
        arithmeticAssignments(walker, [cmd.x], scope);
      return next(scope);
    }
    case "LetClause": {
      const called = lookupFunction("let", scope);
      if (called !== void 0) {
        yield* substitutions(walker, stmt, cmd, scope);
        return yield* clauseCall(walker, stmt, [letWord(cmd), ...cmd.exprs.map(arithmWord)], [], called, scope, filtered, next);
      }
      const hidden2 = hidesWrites(walker, cmd.exprs, scope);
      yield* substitutions(walker, stmt, cmd, scope);
      if (cmd.exprs.some((expr) => expr.type === "Word" && !isPlainArithm(expr)))
        forgetAll(scope);
      else if (!hidden2)
        arithmeticAssignments(walker, cmd.exprs, scope);
      return next(scope);
    }
    case "TestClause": {
      yield* substitutions(walker, stmt, cmd, scope);
      const passed = conditionalStatus(cmd.x, scope.options, (word) => {
        const known = toWord(walker.source, word, scope, "word");
        return {
          value: known.kind === "known" ? known.value : null,
          literal: word.parts.every((part) => part.type === "SglQuoted" || part.type === "DblQuoted" || part.type === "Lit" && /^[\w./:@%,+=-]*$/.test(part.value))
        };
      });
      return passed === null ? next(scope) : /* @__PURE__ */ new Map([[passed ? "passed" : "failed", scope]]);
    }
    case "TestDecl":
      yield* substitutions(walker, stmt, cmd, scope);
      return next(scope);
  }
}
var isAnonymous = (cmd) => cmd.name === null && cmd.names.length === 0;
function* andOr(walker, cmd, scope, filtered) {
  const left = yield* framed(walker, { kind: "binary", cmd, side: "x" }, () => ignoringErrexit(walker, () => tested(walker, cmd.x, scope, filtered)));
  const and = cmd.op === BinCmdOperator.AndStmt;
  const through = and ? left.passed : left.failed;
  const failedBefore = and ? left.failed : void 0;
  if (through === void 0)
    return {
      passed: and ? void 0 : left.passed,
      failedBefore,
      failedLast: void 0,
      jumped: left.jumped
    };
  const right = yield* framed(walker, { kind: "binary", cmd, side: "y" }, () => tested(walker, cmd.y, through, filtered));
  return {
    passed: and ? right.passed : join(left.passed, right.passed),
    failedBefore,
    failedLast: right.failed,
    jumped: merge(left.jumped, right.jumped)
  };
}
function* tested(walker, stmt, scope, filtered) {
  if (stmt?.cmd?.type === "BinaryCmd" && (stmt.cmd.op === BinCmdOperator.AndStmt || stmt.cmd.op === BinCmdOperator.OrStmt) && stmt.redirs.length === 0 && !stmt.background) {
    passStdin(walker, stmt, [stmt.cmd.x, stmt.cmd.y]);
    const list = yield* andOr(walker, stmt.cmd, scope, filtered);
    const failed2 = join(list.failedBefore, list.failedLast);
    return stmt.negated ? { passed: failed2, failed: list.passed, jumped: list.jumped } : { passed: list.passed, failed: failed2, jumped: list.jumped };
  }
  const cwd = scope.cwd;
  const folderVariables = ["PWD", "OLDPWD"].map((name) => [name, scope.variables.get(name)]);
  const jumped = yield* statementEnds(walker, stmt, scope, filtered);
  const knownFailed = take(jumped, "failed");
  const knownPassed = take(jumped, "passed");
  const fallen = take(jumped, "next");
  const status = (passed, failed2) => stmt?.negated ? { passed: failed2, failed: passed, jumped } : { passed, failed: failed2, jumped };
  if (fallen === void 0)
    return status(knownPassed, knownFailed);
  if (stmt?.cmd?.type === "FuncDecl" && !isAnonymous(stmt.cmd))
    return status(join(fallen, knownPassed), knownFailed);
  const failed = clone(fallen);
  if (failed.cwd !== cwd)
    failed.cwd = null;
  for (const [name, was] of folderVariables)
    failed.variables.update(name, (now) => joinVariable(was, now));
  return status(join(fallen, knownPassed), join(failed, knownFailed));
}
function* condition(walker, list, scope, filtered) {
  const jumped = /* @__PURE__ */ new Map();
  let at = scope;
  for (const [index, stmt] of list.entries()) {
    const frame = { kind: "list", list, index };
    if (index === list.length - 1) {
      const status = yield* framed(walker, frame, () => ignoringErrexit(walker, () => tested(walker, stmt, at, filtered)));
      return { ...status, jumped: merge(jumped, status.jumped) };
    }
    const out = yield* framed(walker, frame, () => ignoringErrexit(walker, () => statement(walker, stmt, at, filtered)));
    const fallen = take(out, "next");
    merge(jumped, out);
    if (fallen === void 0)
      return { passed: void 0, failed: void 0, jumped };
    at = fallen;
  }
  return { passed: at, failed: clone(at), jumped };
}
function* ifClause(walker, cmd, scope, filtered) {
  const checked = yield* condition(walker, cmd.cond, scope, filtered);
  const ends = checked.jumped;
  if (checked.passed !== void 0)
    merge(ends, yield* statements(walker, cmd.then, checked.passed, filtered));
  if (checked.failed === void 0)
    return ends;
  return merge(ends, cmd.else === null ? next(checked.failed) : cmd.else.cond.length === 0 ? yield* statements(walker, cmd.else.then, checked.failed, filtered) : yield* ifClause(walker, cmd.else, checked.failed, filtered));
}
var matchesAll = (pattern) => pattern.parts.length === 1 && pattern.parts[0]?.type === "Lit" && pattern.parts[0].value === "*";
function* caseClause(walker, stmt, cmd, scope, filtered) {
  yield* substitutions(walker, stmt, cmd.word, scope);
  const ends = /* @__PURE__ */ new Map();
  let trying = scope;
  let fallen;
  for (const item of cmd.items) {
    let entry = fallen;
    fallen = void 0;
    if (trying !== void 0) {
      yield* substitutions(walker, stmt, item.patterns, trying);
      entry = join(entry, clone(trying));
      if (item.patterns.some(matchesAll))
        trying = void 0;
    }
    if (entry === void 0)
      continue;
    const ran = yield* statements(walker, item.stmts, entry, filtered);
    const after = take(ran, "next");
    merge(ends, ran);
    if (after === void 0)
      continue;
    if (item.op === CaseOperator.Fallthrough)
      fallen = after;
    else if (item.op === CaseOperator.Resume || item.op === CaseOperator.ResumeKorn)
      trying = join(trying, after);
    else
      add(ends, "next", after);
  }
  return falling(ends, join(trying, fallen));
}
function* round(walker, scope, steps) {
  return rounded(yield* within(walker, inLoop(walker), () => steps(scope)));
}
var inLoop = (walker) => ({
  ...walker.reach,
  loops: walker.reach.loops + 1
});
function rounded(ends) {
  const out = /* @__PURE__ */ new Map();
  let again;
  for (const [edge, at] of ends)
    if (edge === "next" || edge === "continue 1")
      again = join(again, at);
    else
      add(out, outOfLoop(edge), at);
  return { again, out };
}
function outOfLoop(edge) {
  if (edge.startsWith("break ")) {
    const levels = Number(edge.slice("break ".length));
    return levels === 1 ? "next" : `break ${levels - 1}`;
  }
  if (edge.startsWith("continue "))
    return `continue ${Number(edge.slice("continue ".length)) - 1}`;
  return edge;
}
function* mayRepeat(walker, scope, steps) {
  return yield* loop(walker, scope, function* (head) {
    const stops = clone(head);
    return { ...yield* round(walker, head, steps), stops };
  });
}
function* loop(walker, scope, lap) {
  const around = walker.memo;
  const memo = reached(around);
  walker.memo = memo;
  try {
    const head = yield* fixpoint(walker, memo, scope, function* (at) {
      return (yield* lap(at)).again;
    });
    memo.head = clone(head);
    memo.visits = 0;
    const last = yield* lap(head);
    return falling(last.out, last.stops);
  } finally {
    walker.memo = around;
  }
}
function reached(around) {
  const fresh = () => ({ head: void 0, inner: [], visits: 0 });
  if (around === null)
    return fresh();
  const memo = around.inner[around.visits] ??= fresh();
  around.visits += 1;
  return memo;
}
var LOOP_PASSES = 16;
function* fixpoint(walker, memo, entry, again) {
  const silent = walker.silent;
  walker.silent = true;
  try {
    let head = memo.head === void 0 ? entry : join(clone(memo.head), entry);
    if (memo.head !== void 0 && same(head, memo.head))
      return head;
    for (let pass = 1; ; pass += 1) {
      memo.visits = 0;
      const widened = join(head, yield* drain(again(clone(head))));
      if (same(widened, head))
        return head;
      head = pass < LOOP_PASSES ? widened : unread(walker, widened);
    }
  } finally {
    walker.silent = silent;
  }
}
function* drain(steps) {
  for (let step = steps.next(); ; ) {
    if (step.done)
      return step.value;
    step = step.value.kind === "npm-load" ? steps.next(yield step.value) : steps.next();
  }
}
function* arithmetic(walker, stmt, expr, scope) {
  if (expr === null)
    return;
  if (hidesWrites(walker, [expr], scope))
    forgetAll(scope);
  yield* substitutions(walker, stmt, expr, scope);
}
function loopValues(walker, cmd, scope) {
  const loop2 = cmd.loop;
  if (loop2?.type !== "WordIter" || loop2.name === null)
    return null;
  const names = [loop2.name, ...loop2.names].map(({ value }) => value);
  if (loop2.inPos.line === 0 && !cmd.select && names.length === 1) {
    const { positional } = scope;
    return {
      names,
      values: positional?.every((value) => value !== null) ? positional : null
    };
  }
  const fields = loop2.inPos.line === 0 || cmd.select || scope.options.variant === "zsh" ? null : loop2.items.map((item) => wordFields(walker.source, item, scope, "word"));
  return {
    names,
    values: fields?.every((field) => field !== null) ? fields.flat() : null
  };
}
function compoundLists(cmd) {
  switch (cmd.type) {
    case "Subshell":
    case "Block":
      return cmd.stmts;
    case "IfClause": {
      const lists = [];
      for (let clause = cmd; clause; clause = clause.else)
        lists.push(...clause.cond, ...clause.then);
      return lists;
    }
    case "WhileClause":
      return [...cmd.cond, ...cmd.do];
    case "ForClause":
    case "RepeatClause":
      return cmd.do;
    case "CaseClause":
      return cmd.items.flatMap((item) => item.stmts);
    case "TryClause":
      return [...cmd.try?.stmts ?? [], ...cmd.always?.stmts ?? []];
    case "TimeClause":
      return cmd.stmt === null ? [] : [cmd.stmt];
    default:
      return [];
  }
}
function feedGroup(walker, stmt, inside, known) {
  if (inside.length === 0)
    return;
  const fed = fedStdin(walker, stmt, known);
  if (fed.kind === "none")
    return;
  for (const each of inside)
    walker.piped.set(each, fed.kind === "text" ? fed : null);
}
function passStdin(walker, stmt, sides) {
  if (!walker.piped.has(stmt))
    return;
  const text = walker.piped.get(stmt) ?? null;
  for (const side of sides)
    if (side !== null)
      walker.piped.set(side, text);
}
function operandSetting(value, written) {
  if (value !== null) {
    const eq = value.indexOf("=");
    return { name: value.slice(0, eq), value: value.slice(eq + 1) };
  }
  return { name: /^([^=$`'"\\*?[{~\s]+)=/.exec(written)?.[1] ?? null, value };
}
var mayBeUnset = (value) => value.kind === "unset" ? value : MAYBE_UNSET;
function processEnvironment(base, assigns, passed, changes) {
  const environment = new Map(base.variables);
  let rest = base.rest;
  const assign = ({ name, value }) => {
    if (name === null) {
      for (const known of environment.keys())
        environment.set(known, UNKNOWN3);
      rest = "unknown";
    } else
      environment.set(name, textValue(value));
  };
  for (const word of assigns)
    assign(word);
  passed(environment);
  for (const change of changes)
    switch (change.kind) {
      case "set":
        assign(change.setting);
        break;
      case "unset":
        if (change.name !== null)
          environment.set(change.name, UNSET_VALUE);
        else
          for (const [name, value] of environment)
            environment.set(name, mayBeUnset(value));
        break;
      case "may-unset":
        for (const name of change.names) {
          const value = environment.get(name);
          if (value !== void 0)
            environment.set(name, mayBeUnset(value));
        }
        break;
      case "unset-functions":
        for (const name of environment.keys())
          if (exportedName(name) !== void 0)
            environment.set(name, UNSET_VALUE);
        break;
      case "may-set":
        for (const [name, value] of environment)
          if (value.kind === "unset")
            environment.set(name, MAYBE_UNSET);
        rest = "unknown";
        break;
      case "unknown": {
        const kept = new Map(change.keep.flatMap((name) => {
          const value = environment.get(name) ?? (rest === "unset" ? UNSET_VALUE : null);
          return value === null ? [] : [[name, value]];
        }));
        for (const name of environment.keys())
          environment.set(name, UNKNOWN3);
        for (const [name, value] of kept)
          environment.set(name, value);
        rest = "unknown";
        break;
      }
      case "vary":
        for (const name of change.names)
          environment.set(name, UNKNOWN3);
        break;
      case "clear":
        environment.clear();
        rest = "unset";
        break;
    }
  if (rest === "unset") {
    for (const [name, value] of environment)
      if (value.kind === "unset")
        environment.delete(name);
  }
  return { variables: environment, rest };
}
var lexemes = (source, args, known) => args.map((node) => {
  const value = wordValue(source, node, known, "word");
  return {
    node,
    value,
    written: value ?? nodeText(source, node),
    masked: value ?? maskedText(source, node, known),
    fields: argumentFields(source, node, known, "word")
  };
});
var foundAt = (words, at, wrappers, scope) => ({
  at,
  wrappers,
  runners: [],
  edits: [],
  script: false,
  rewritten: false,
  cwd: scope.cwd,
  runs: null,
  words,
  reads: at + 1
});
function moved(cwd, folders) {
  let at = cwd;
  for (const folder of folders) {
    if (folder === null)
      at = null;
    else if (isAbsolute2(folder))
      at = resolve2(folder);
    else if (at !== null)
      at = resolve2(at, folder);
  }
  return at;
}
function* npmParser(walker) {
  walker.npm.parser ??= yield NPM_LOAD;
  return walker.npm.parser;
}
function* program(walker, given2, scope, table = WRAPPERS, timed = false) {
  let start = foundAt(given2, 0, [], scope);
  if (timed) {
    const options = unwrap(TIME_KEYWORD, given2, 0).next;
    if (options?.kind === "unknown-option")
      return { ...start, runs: { kind: "unknown-option" } };
    if (options?.kind === "next" && options.at < given2.length) {
      const time = { name: "time", from: 0, to: options.at };
      start = foundAt(given2, options.at, [time], scope);
    }
  }
  return yield* pastWrappers(walker, start, table);
}
function* pastWrappers(walker, start, table) {
  let { words, at, cwd, script, rewritten } = start;
  const wrappers = [...start.wrappers];
  const runners = [...start.runners];
  const edits = [...start.edits];
  let npm = runners.includes("npm");
  const found = (runs2) => ({
    at,
    script,
    rewritten,
    wrappers,
    runners,
    edits,
    cwd,
    runs: runs2,
    words,
    reads: npm ? words.length : at + 1
  });
  for (; ; ) {
    const { written } = nth(words, at);
    const name = baseName(written);
    const wrapper = table.get(name);
    if (wrapper === void 0 || name !== written && !onPath(wrapper))
      break;
    let runner2 = null;
    let layered = false;
    let next2;
    if (wrapper.kind === "npm") {
      npm = true;
      runner2 = "npm";
      next2 = npmRunner(yield* npmParser(walker), wrapper, words, at + 1);
    } else {
      const taken = unwrap(wrapper, words, at + 1);
      if ((name === "pnpm" || name === "pn") && (taken.subcommand === "exec" || taken.script))
        runner2 = "pnpm exec";
      layered = taken.script;
      next2 = taken.next;
    }
    if (next2 === null)
      break;
    if ((next2.kind === "next" || next2.kind === "reordered") && next2.at >= words.length)
      break;
    if (runner2 !== null)
      runners.push(runner2);
    if (next2.kind === "unknown-option")
      return found({ kind: "unknown-option" });
    if (next2.kind === "split" || next2.kind === "unknown-text")
      return found(next2);
    cwd = moved(cwd, next2.folders);
    if (next2.kind === "call")
      return found({ kind: "sh", script: next2.script });
    if (next2.kind === "stdin")
      return found({ kind: "stdin" });
    edits.push(...next2.edits);
    if (next2.kind === "shell")
      return found({
        kind: "sh",
        script: next2.at < words.length ? joinedScript(words.slice(next2.at)) : null
      });
    script ||= layered;
    rewritten ||= name === "sudo" && next2.kind === "next" && next2.options.some((option) => option.name === "-s" || option.name === "-i");
    if (next2.kind === "reordered")
      words = next2.words;
    wrappers.push({ name, from: at + 1, to: next2.at });
    at = next2.at;
  }
  return found(null);
}
var startedBy = (walker, found) => found.rewritten ? { ...walker, rewritten: true } : walker;
var madeWord = (node, value) => ({
  node,
  value,
  written: value,
  masked: value,
  fields: [value]
});
function* pastSplits(walker, start, assigns, scope) {
  let found = start;
  for (let splits = 0; ; splits += 1) {
    const { words, runs: runs2 } = found;
    if (runs2?.kind !== "split")
      return { ...found, runs: runs2 };
    if (walker.rewritten || found.rewritten)
      return { ...found, runs: { kind: "unknown-text" } };
    if (splits >= NESTED_DEPTH)
      return { ...found, runs: { kind: "depth" } };
    const { variables } = commandEnvironment(walker, words, { ...found, edits: [...found.edits, ...runs2.edits] }, assigns, scope);
    const split = splitString(runs2.string, (name) => {
      const value = variables.get(name);
      return value?.kind === "set" ? value.value : null;
    });
    if (split.kind === "refused")
      return { ...found, runs: null };
    if (split.kind === "unknown")
      return { ...found, runs: { kind: "unknown-text" } };
    const { node } = nth(words, runs2.next - 1);
    found = yield* pastWrappers(walker, {
      ...found,
      words: [
        ...words.slice(0, runs2.at),
        ...runs2.cluster === "" ? [] : [madeWord(nth(words, runs2.at).node, `-${runs2.cluster}`)],
        ...split.words.map((word) => madeWord(node, word)),
        ...words.slice(runs2.next).flatMap(eachField)
      ]
    }, WRAPPERS);
  }
}
function redirection(walker, node, known) {
  const end = node.word?.start ?? node.end;
  return {
    fd: node.n === null ? null : Number(node.n.value),
    op: walker.source.subarray(node.opPos.offset, end).toString().trim(),
    target: node.word === null ? null : toWord(walker.source, node.word, known, "word"),
    node
  };
}
function simpleCommand(walker, stmt, words, found, assigns, scope, filtered, mayBeShadowed) {
  const word = ({ node, value }) => valueWord(walker.source, node, value);
  const wrappers = found.wrappers.map(({ name, from, to: to2 }) => ({
    name,
    words: words.slice(from, to2).map(word)
  }));
  const assignments = assigns.flatMap((assign) => assign.name === null || assign.array !== null ? [] : [
    {
      name: assign.name.value,
      value: assignedWord(walker.source, assign, scope)
    }
  ]);
  const environment = commandEnvironment(walker, words, found, assigns, scope);
  const shared = {
    script: walker.script,
    stmt,
    depth: walker.depth,
    place: walker.remote ?? localPlace(found.cwd, environment, scope),
    assignments,
    wrappers,
    args: words.slice(found.at + 1).flatMap(({ node, fields: fields2 }) => commandWords(walker.source, node, fields2)),
    redirects: stmt.redirs.map((node) => redirection(walker, node, scope)),
    stdin: stdinText(walker.source, stmt),
    stdout: filtered ? "redirected" : "inherited",
    repeated: walker.repeated,
    path: [...walker.path],
    substitution: walker.substitution,
    executionEnvironment: scope.environment
  };
  const named2 = nth(words, found.at);
  const program2 = word(named2);
  if (program2.kind === "unknown")
    return { ...shared, kind: "unknown-program", program: program2 };
  const fields = knownFields(named2.node, named2.fields);
  return fields?.length === 1 && fields[0] === program2.value ? {
    ...shared,
    kind: "program",
    program: program2,
    name: baseName(program2.value),
    mayBeShadowed: mayBeShadowed || found.script || walker.unseenLayer || walker.remote !== null && found.runners.length > 0
  } : {
    ...shared,
    kind: "unknown-program",
    program: { kind: "unknown", text: program2.text, node: program2.node }
  };
}
function commandEnvironment(walker, words, found, assigns, scope) {
  return processEnvironment(exportedEnvironment(scope), assigns.map((assign) => {
    const name = assign.name?.value ?? null;
    if (assign.append || assign.index !== null || assign.array !== null)
      return { name, value: null };
    return {
      name,
      value: assign.value ? wordValue(walker.source, assign.value, scope, "assignment") : ""
    };
  }), (variables) => passMaintained(variables, scope.options.variant, found.wrappers[0]?.name === "exec"), found.edits.map((edit) => {
    if (edit.kind !== "set")
      return edit;
    const { node, value } = nth(words, edit.at);
    return {
      kind: "set",
      setting: operandSetting(value, scriptText(walker.source, node))
    };
  }));
}
var quote = (text) => `'${text.replaceAll("'", String.raw`'\''`)}'`;
function joinedScript(words) {
  const parts = words.map(({ node, fields }) => knownFields(node, fields)?.join(" ") ?? null);
  return parts.every((part) => part !== null) ? parts.join(" ") : null;
}
function splitCommand(walker, words, found, assigns, refused) {
  const written = (node) => nodeText(walker.source, node);
  const split = words.map(({ node, value, fields: made }, i) => {
    const fields = knownFields(node, made);
    const respelled = value === null ? refused : i < found.reads;
    if (!respelled || fields === null || fields.length === 1 && fields[0] === value)
      return null;
    return fields.map(quote).join(" ");
  });
  if (split.every((text) => text === null))
    return null;
  return [
    ...assigns.map(written),
    ...words.map(({ node }, i) => split[i] ?? written(node))
  ].join(" ");
}
function isFed(walker, stmt, scope) {
  const fed = fedStdin(walker, stmt, scope);
  return !(fed.kind === "none" || fed.kind === "text" && fed.text === "");
}
function* execFeeds(walker, stmt, words, scope) {
  const fed = stdinFed(walker.source, walker.script, stmt, scope);
  const copied = stmt.redirs.some(({ op, n }) => op === RedirOperator.DplOut && n?.value === "0");
  const empty = fed.kind === "none" || fed.kind === "text" && fed.text === "";
  if (empty && !copied)
    return false;
  const fields = words.flatMap(eachField);
  if (fields.length === 0)
    return false;
  const timed = walker.timed.has(stmt);
  const found = yield* program(walker, fields, scope, WRAPPERS, timed);
  return nth(found.words, found.at).value === "exec";
}
function* fedShell(walker, stmt, words, assigns, scope, filtered) {
  if (!isFed(walker, stmt, scope))
    return null;
  const timed = walker.timed.has(stmt);
  const fields = words.flatMap(eachField);
  if (fields.length === 0)
    return null;
  const found = yield* pastSplits(walker, yield* program(walker, fields, scope, WRAPPERS, timed), assigns, scope);
  const command3 = simpleCommand(walker, stmt, found.words, found, assigns, scope, filtered, false);
  if (command3.kind !== "program")
    return null;
  const { name } = command3;
  return found.runs?.kind === "stdin" || name === "ssh" || SHELL_LANGUAGES.has(name) || UNREAD_SHELLS.has(name) ? command3 : null;
}
function* call(walker, stmt, args, assigns, scope, filtered) {
  const words = lexemes(walker.source, args, scope);
  const respelled = arrayCommand(walker, args, scope) ?? aliasCommand(walker, args, scope);
  if (respelled === null)
    return yield* programCall(walker, stmt, words, assigns, scope, filtered, false);
  if (typeof respelled !== "string" && respelled.kind === "unseen") {
    const other = clone(scope);
    const written2 = yield* programCall(walker, stmt, words, assigns, scope, filtered, true);
    return merge(written2, unreadEnds(walker, other, walker.reach));
  }
  const by = simpleCommand(walker, stmt, words, foundAt(words, 0, [], scope), assigns, scope, filtered, false);
  if (typeof respelled === "string")
    return yield* reread(walker, respelled, { kind: "array", in: walker.script }, scope, filtered, by);
  const expanded = clone(scope);
  const written = yield* programCall(walker, stmt, words, assigns, scope, filtered, false);
  const alias = expanded.aliases.get(respelled.name);
  expanded.aliases.delete(respelled.name);
  let read2;
  if (respelled.command !== null)
    read2 = yield* reread(walker, respelled.command, { kind: "alias", in: walker.script, definedIn: respelled.definedIn }, expanded, filtered, by);
  else {
    yield by.kind === "program" ? { kind: "unwalked", reason: "unknown-text", by } : by;
    read2 = unreadEnds(walker, expanded, walker.reach);
  }
  for (const end of read2.values())
    if (alias !== void 0 && !end.aliases.has(respelled.name))
      end.aliases.set(respelled.name, alias);
  return merge(written, read2);
}
var behindUnseenLayer = (walker) => ({
  ...walker,
  unseenLayer: true
});
function* programCall(walker, stmt, given2, assigns, scope, filtered, shadowed) {
  if (yield* execFeeds(walker, stmt, given2, scope))
    scope.execStdin = true;
  const timed = walker.timed.has(stmt);
  const found = yield* program(walker, given2, scope, WRAPPERS, timed);
  const { words } = found;
  const refused = found.runs?.kind === "unknown-option" && stmt.redirs.length === 0 && !isFed(walker, stmt, scope);
  const split = splitCommand(walker, words, found, assigns, refused);
  if (split !== null) {
    const unsplit = simpleCommand(walker, stmt, words, found, assigns, scope, filtered, shadowed);
    const by = yield* fedShell(walker, stmt, words, assigns, scope, filtered);
    const ends2 = yield* reread(walker, split, { kind: "split", in: walker.script }, scope, filtered, unsplit);
    if (by !== null)
      yield { kind: "unwalked", reason: "unknown-text", by };
    return ends2;
  }
  const started2 = yield* pastSplits(walker, found, assigns, scope);
  const lookup = functionAt(words, timed, scope);
  if (lookup === void 0)
    return yield* programRuns(walker, stmt, started2.words, started2, assigns, scope, filtered, shadowed);
  const other = clone(scope);
  const { called } = lookup;
  if (called.kind === "any" || called.kind === "imported") {
    const ran2 = yield* programRuns(walker, stmt, started2.words, started2, assigns, scope, filtered, true);
    return merge(ran2, unreadEnds(walker, other, OUTSIDE));
  }
  const command3 = simpleCommand(walker, stmt, words, lookup.found, assigns, scope, filtered, shadowed || called.kind === "unknown" || called.kind === "redefinable");
  const redefined = called.kind === "redefinable" ? unreadEnds(walker, clone(scope), OUTSIDE) : null;
  yield command3;
  if (command3.kind === "unknown-program")
    return unreadEnds(walker, scope, walker.reach);
  const ran = yield* functionRuns(walker, stmt, called, command3, assigns, scope, filtered, positionalFrom(words.slice(lookup.found.at + 1)));
  if (called.kind === "declared")
    return ran;
  const ends = merge(ran, lookup.found.at === started2.at && started2.runs === null ? yield* builtinCall(walker, stmt, started2.words, started2, command3, assigns, other, filtered) : yield* programRuns(walker, stmt, started2.words, started2, assigns, other, filtered, shadowed || redefined !== null));
  return redefined === null ? ends : merge(ends, redefined);
}
function* programRuns(walker, stmt, words, found, assigns, scope, filtered, mayBeShadowed) {
  const command3 = simpleCommand(walker, stmt, words, found, assigns, scope, filtered, mayBeShadowed);
  yield command3;
  if (command3.kind === "unknown-program")
    return found.wrappers.every(({ name }) => SHELL_PRECOMMANDS.has(name)) ? unreadEnds(walker, scope, walker.reach) : next(scope);
  const environment = configEnvironment(walker, command3, words, found, assigns, scope);
  const runs2 = configuredRuns(found, command3, environment);
  const inside = startedBy(walker, found);
  if (runs2 !== null) {
    yield* npmShimmed(found, environment, runner(inside, stmt, runs2, command3, scope, filtered));
    return runs2.kind === "unknown-option" && SHELL_PRECOMMANDS.has(command3.name) && found.wrappers.every(({ name }) => SHELL_PRECOMMANDS.has(name)) ? unreadEnds(walker, scope, walker.reach) : next(scope);
  }
  return yield* npmShimmed(found, environment, builtinCall(inside, stmt, words, found, command3, assigns, scope, filtered));
}
var FUNCTION_PRECOMMANDS = /* @__PURE__ */ new Set([
  "noglob",
  "nocorrect"
]);
var POSIX_SPECIAL = [
  "break",
  ":",
  ".",
  "continue",
  "eval",
  "exec",
  "exit",
  "export",
  "readonly",
  "return",
  "set",
  "shift",
  "times",
  "trap",
  "unset"
];
var BUILTINS_FIRST = {
  bash: /* @__PURE__ */ new Set([...POSIX_SPECIAL, "source"]),
  posix: new Set(POSIX_SPECIAL),
  zsh: /* @__PURE__ */ new Set(["export", "readonly", "typeset", "local", "declare"])
};
var POSIX_EITHER = /* @__PURE__ */ new Set(["source", "local"]);
function builtinFirst(name, { options }) {
  if (options.variant === "posix" && POSIX_EITHER.has(name))
    return null;
  if (!BUILTINS_FIRST[options.variant].has(name))
    return false;
  if (options.variant === "zsh")
    return true;
  if (options.variant === "posix")
    return options.posix === true ? true : null;
  return options.posix === false ? false : null;
}
function lookupFunction(name, scope) {
  if (name.includes("/"))
    return void 0;
  const first2 = builtinFirst(name, scope);
  if (first2 === true)
    return void 0;
  const declared = scope.functions.get(name);
  if (declared === void 0) {
    if ("since" in scope.shadowed)
      return { kind: "any" };
    return scope.importsAny ? { kind: "imported" } : void 0;
  }
  return declared.kind === "declared" && first2 === null ? { kind: "maybe", declaration: declared.declaration } : declared;
}
function functionAt(words, timed, scope) {
  const wrappers = [];
  let at = 0;
  if (timed) {
    const options = unwrap(TIME_KEYWORD, words, 0).next;
    if (options?.kind === "next" && options.at < words.length) {
      wrappers.push({ name: "time", from: 0, to: options.at });
      at = options.at;
    }
  }
  for (; at < words.length; at += 1) {
    const name = nth(words, at).value;
    if (name === null)
      return void 0;
    const called = lookupFunction(name, scope);
    if (called !== void 0)
      return {
        found: foundAt(words, at, wrappers, scope),
        called
      };
    if (!FUNCTION_PRECOMMANDS.has(name))
      return void 0;
    wrappers.push({ name, from: at + 1, to: at + 1 });
  }
  return void 0;
}
function* functionRuns(walker, stmt, called, by, assigns, scope, filtered, positional) {
  if (called.kind === "unknown")
    return yield* unknownCall(walker, by, scope);
  return yield* functionCall(called.kind === "redefinable" ? behindUnseenLayer(walker) : walker, stmt, called.declaration, by, assigns, scope, filtered, positional);
}
function* declClause(walker, stmt, cmd, scope, filtered) {
  yield* substitutions(walker, stmt, cmd.assigns, scope);
  yield* substitutions(walker, stmt, cmd.args, scope);
  const keeps = keptPrefix(scope.options, cmd.variant?.value ?? "", cmd.assigns.some((assign) => assign.name?.value === "POSIXLY_CORRECT"));
  const after = keeps === false ? (ends) => ends : keepPrefix(walker, cmd.assigns, keeps, scope);
  const called = cmd.variant === null ? void 0 : lookupFunction(cmd.variant.value, scope);
  if (called === void 0 || cmd.variant === null)
    return after(next(declare(walker, cmd, scope)));
  return after(yield* clauseCall(walker, stmt, [litWord(cmd.variant), ...cmd.args.map(assignWord)], cmd.assigns, called, scope, filtered, (other) => next(declare(walker, cmd, other))));
}
function* clauseCall(walker, stmt, args, assigns, called, scope, filtered, clause) {
  const other = clone(scope);
  if (called.kind === "any")
    return merge(clause(scope), unreadEnds(walker, other, OUTSIDE));
  const words = lexemes(walker.source, args, scope);
  const command3 = simpleCommand(walker, stmt, words, foundAt(words, 0, [], scope), assigns, scope, filtered, called.kind === "unknown" || called.kind === "imported" || called.kind === "redefinable");
  const redefined = called.kind === "redefinable" ? unreadEnds(walker, clone(scope), OUTSIDE) : null;
  yield command3;
  if (called.kind === "imported")
    return merge(clause(scope), unreadEnds(walker, other, OUTSIDE));
  const ran = command3.kind === "program" ? yield* functionRuns(walker, stmt, called, command3, assigns, scope, filtered, positionalFrom(words.slice(1))) : unreadEnds(walker, scope, walker.reach);
  if (called.kind === "declared")
    return ran;
  const ends = merge(ran, clause(other));
  return redefined === null ? ends : merge(ends, redefined);
}
var litWord = (lit) => ({
  type: "Word",
  start: lit.start,
  end: lit.end,
  parts: [lit]
});
var letWord = (cmd) => litWord({
  type: "Lit",
  start: cmd.let.offset,
  end: cmd.let.offset + "let".length,
  valuePos: cmd.let,
  valueEnd: { ...cmd.let, offset: cmd.let.offset + "let".length },
  value: "let"
});
var unspelled = (node) => {
  const at = { offset: node.start, line: 0, column: 0 };
  return {
    type: "Word",
    start: node.start,
    end: node.end,
    parts: [
      {
        type: "BraceExp",
        start: node.start,
        end: node.end,
        lbrace: at,
        rbrace: at,
        sequence: false,
        elems: []
      }
    ]
  };
};
function assignWord(assign) {
  if (assign.naked)
    return assign.value ?? (assign.name === null ? unspelled(assign) : litWord(assign.name));
  if (assign.name === null || assign.index !== null || assign.array !== null)
    return unspelled(assign);
  return {
    type: "Word",
    start: assign.start,
    end: assign.end,
    parts: [
      {
        ...assign.name,
        value: `${assign.name.value}${assign.append ? "+=" : "="}`
      },
      ...assign.value?.parts ?? []
    ]
  };
}
var arithmWord = (expr) => expr.type === "Word" ? expr : unspelled(expr);
var CALL_DEPTH = 8;
function* functionCall(walker, stmt, declaration, by, assigns, scope, filtered, positional) {
  if (walker.calls >= CALL_DEPTH) {
    yield { kind: "unwalked", reason: "depth", by };
    return unreadEnds(walker, scope, OUTSIDE);
  }
  return yield* functionBody(walker, stmt, declaration, assigns, scope, filtered, walker.calls + 1, positional);
}
function* functionBody(walker, stmt, declaration, assigns, scope, filtered, calls, positional) {
  const stdin = fedStdin(walker, stmt, scope);
  const body = {
    parser: walker.parser,
    files: walker.files,
    npm: walker.npm,
    interactive: walker.interactive,
    source: declaration.source,
    depth: walker.depth,
    rereads: walker.rereads,
    outer: walker,
    oneRead: declaration.oneRead,
    top: declaration.top,
    remote: walker.remote,
    unseenLayer: walker.unseenLayer,
    repeated: walker.repeated,
    rewritten: walker.rewritten,
    script: declaration.script,
    timed: /* @__PURE__ */ new Set(),
    piped: new Map(stdin.kind === "none" ? [] : [[declaration.body, stdin.kind === "text" ? stdin : null]]),
    path: [...declaration.path],
    substitution: walker.substitution,
    reach: { loops: 0, function: true },
    calls,
    silent: walker.silent,
    expands: declaration.aliases,
    memo: walker.memo,
    ignoresErrexit: walker.ignoresErrexit
  };
  const frame = {
    positional: scope.positional,
    hidden: /* @__PURE__ */ new Map(),
    unnamed: null,
    restores: scope.options.variant === "zsh" ? { saved: scope.options, paths: "all" } : null
  };
  scope.locals.push(frame);
  scope.positional = positional;
  for (const assign of assigns) {
    const name = assign.name === null ? null : target(scope, assign.name.value);
    if (name === null) {
      forgetAll(scope);
      continue;
    }
    if (!frame.hidden.has(name))
      frame.hidden.set(name, scope.variables.get(name));
    assignVariable(walker, assign, scope);
    exportVariable(scope, name);
  }
  if (frame.hidden.has("POSIXLY_CORRECT"))
    posixFollows(scope);
  const ends = yield* statement(body, declaration.body, scope, filtered);
  const out = /* @__PURE__ */ new Map();
  for (const [edge, at] of ends)
    if (edge === "exit")
      add(out, edge, returned(at, false));
    else
      add(out, edge === "return" ? "next" : edge, returned(at, true));
  return out;
}
function* unknownCall(walker, by, scope) {
  yield { kind: "unwalked", reason: "unknown-text", by };
  return unreadEnds(walker, scope, OUTSIDE);
}
function* builtinCall(walker, stmt, words, found, command3, assigns, scope, filtered) {
  const kept = yield* program(walker, words, scope, SHELL_PRECOMMANDS, walker.timed.has(stmt));
  const builtin = words.slice(kept.at);
  const name = builtin[0]?.written ?? "";
  const skipped = isShadowed(scope.shadowed, name) ? next(clone(scope)) : /* @__PURE__ */ new Map();
  const prefix = posixlyPrefix(command3.assignments);
  const keeps = wrappedBy(kept.wrappers, "command", "builtin") ? false : keptPrefix(scope.options, name, prefix !== void 0);
  const runs2 = (prefixed) => builtinRuns(walker, stmt, words, found, builtin, command3, prefixed, scope, filtered, kept.wrappers);
  if (keeps !== false) {
    const after = keepPrefix(walker, assigns, keeps, scope);
    return merge(after(yield* runs2([])), skipped);
  }
  return merge(yield* posixlyPrefixed(prefix, scope, () => runs2(assigns)), skipped);
}
function keptPrefix(options, name, posixly) {
  if (!isBashOptions(options))
    return false;
  const posix = posixly || options.posix;
  if (options.variant === "bash")
    return POSIX_SPECIAL.includes(name) && posix !== false ? { kept: posix, exported: true } : false;
  if (POSIX_SPECIAL.includes(name))
    return { kept: posix === true ? true : null, exported: null };
  return name === "local" ? { kept: null, exported: false } : false;
}
function* posixlyPrefixed(prefix, scope, runs2) {
  if (prefix === void 0 || !isBashOptions(scope.options))
    return yield* runs2();
  const held = scope.variables.get("POSIXLY_CORRECT");
  exportPrefix(prefix, scope);
  const during = scope.variables.get("POSIXLY_CORRECT");
  const ends = yield* runs2();
  for (const end of ends.values()) {
    const now = end.variables.get("POSIXLY_CORRECT");
    end.variables.put("POSIXLY_CORRECT", sameVariable(now, during) ? held : joinVariable(held, now));
    posixFollows(end);
  }
  return ends;
}
function* builtinRuns(walker, stmt, words, found, builtin, command3, assigns, scope, filtered, wrappers) {
  const name = builtin[0]?.written ?? "";
  if (name === "test" || name === "[") {
    const passed = testStatus(name, builtin.slice(1).map(({ value, node }) => {
      const fields = wordFields(walker.source, node, scope, "word");
      return fields?.length === 1 && fields[0] === value ? value : null;
    }), scope.options);
    if (passed !== null)
      return /* @__PURE__ */ new Map([[passed ? "passed" : "failed", scope]]);
  }
  const edges = jumps(walker, builtin);
  if (edges !== null)
    return new Map(edges.map((edge, i) => [edge, i === 0 ? scope : clone(scope)]));
  const folder = name === "chdir" && scope.options.variant === "zsh" ? cd : FOLDER_BUILTINS.get(name);
  if (folder !== void 0) {
    yield* runs(walker, stmt, words.slice(found.at), command3, scope, filtered);
    return changeFolder(builtin, folder, command3, scope);
  }
  if (name === "unset")
    unset(builtin, scope);
  else if (WRITERS.has(name))
    writeBesideMode(scope, () => {
      writeVariables(walker, stmt, builtin, scope);
    });
  else if (name === "alias")
    defineAliases(walker, builtin, scope);
  else if (name === "unalias")
    unalias(walker, builtin, scope);
  else if (name === "set") {
    setShellOptions(scope, setCommand(scope.options, values2(builtin)));
    writeArraySet(scope, arraySet(scope.options.variant, values2(builtin)));
    const given2 = setPositional(builtin, scope);
    if (given2 !== void 0)
      scope.positional = given2;
  } else if (name === "shift")
    scope.positional = shifted(builtin, scope);
  else if (name === "local" && scope.options.variant === "posix") {
    const given2 = builtin.slice(1).map(({ value }) => value);
    saveOptions(scope, given2.every((value) => value !== null) ? given2 : null);
  } else if (name === "shopt")
    setShellOptions(scope, shoptCommand(scope.options, values2(builtin)));
  else if (scope.options.variant === "zsh" && (name === "setopt" || name === "unsetopt"))
    setShellOptions(scope, forgetOptions(scope.options));
  else if (scope.options.variant === "zsh" && name === "emulate") {
    const emulated = emulateCommand(scope.options, values2(builtin));
    if (emulated.kind === "sets")
      scope.options = emulated.options;
    else {
      const runs2 = emulated.kind === "runs";
      const texts = runs2 ? [emulated.text] : emulated.texts;
      const after = runs2 ? scope.options : emulated.options;
      const ends = runs2 ? /* @__PURE__ */ new Map() : next(clone(scope));
      for (const text of texts) {
        const at = clone(scope);
        at.options = emulated.options;
        if (text === null) {
          yield { kind: "unwalked", reason: "unknown-text", by: command3 };
          merge(ends, unreadEnds(walker, at, walker.reach));
        } else
          merge(ends, yield* reread(walker, text, { kind: "emulate", in: walker.script }, at, filtered, command3));
      }
      for (const end of ends.values())
        end.options = after;
      return ends;
    }
  } else if (name === "enable")
    enable(walker, builtin, scope);
  else if (name === "source" || name === ".")
    return yield* sourceFile(walker, builtin, command3, assigns, scope, filtered, wrappers);
  else if (name === "trap") {
    yield* trap(walker, builtin, command3, scope, filtered);
    return next(scope);
  } else if (name === "eval") {
    const given2 = builtin.slice(1).flatMap(eachField);
    const script = joinedScript(given2[0]?.written === "--" ? given2.slice(1) : given2);
    if (script !== null)
      return yield* reread(walker, script, { kind: "eval", in: walker.script }, scope, filtered, command3);
    yield { kind: "unwalked", reason: "unknown-text", by: command3 };
    return unreadEnds(walker, scope, walker.reach);
  }
  yield* runs(walker, stmt, words.slice(found.at), command3, scope, filtered);
  return next(scope);
}
function setPositional(builtin, scope) {
  const zsh = scope.options.variant === "zsh";
  let sorted = false;
  for (let at = 1; at < builtin.length; at += 1) {
    const word = nth(builtin, at).value;
    if (word === null)
      return null;
    const ends = word === "--" || word === "-";
    if (ends || !/^[-+]./.test(word)) {
      const from = ends ? at + 1 : at;
      if (word === "-" && from === builtin.length)
        return void 0;
      if (sorted)
        return null;
      return positionalFrom(builtin.slice(from));
    }
    const letters = word.slice(1);
    if (zsh && letters.includes("A"))
      return void 0;
    if (zsh && letters.includes("s"))
      sorted = true;
    if (letters.endsWith("o"))
      at += 1;
  }
  return void 0;
}
function shifted(builtin, scope) {
  const { positional } = scope;
  const words = builtin.slice(1).map(({ value }) => value);
  const zsh = scope.options.variant === "zsh";
  const fromEnd = zsh && words[0] === "-p";
  const [count, ...names] = fromEnd ? words.slice(1) : words;
  if (zsh && names.length > 0)
    return positional;
  if (count === null || positional === null)
    return null;
  const n = count === void 0 ? 1 : DECIMAL.test(count) ? Number(count) : -1;
  if (n < 0 || n > positional.length)
    return positional;
  return fromEnd ? positional.slice(0, positional.length - n) : positional.slice(n);
}
function unset(words, scope) {
  let at = 1;
  let only = "";
  for (; at < words.length; at += 1) {
    const flags = nth(words, at).value;
    if (flags === "--") {
      at += 1;
      break;
    }
    if (flags === null || !/^-[fvn]+$/.test(flags))
      break;
    only += flags;
  }
  const functions = only.includes("f");
  for (const { value } of words.slice(at)) {
    if (value === null) {
      if (!functions) {
        forgetAll(scope);
        for (const name of scope.variables.names())
          scope.variables.update(name, (variable2) => ({
            ...variable2,
            set: variable2.set && { ...variable2.set, paths: "some" }
          }));
      }
      if (!only.includes("v"))
        maybeUnset(scope, [...scope.functions.keys()]);
      continue;
    }
    if (functions) {
      scope.functions.delete(value);
      scope.exportedFunctions.delete(value);
      continue;
    }
    const element = elementName(value);
    if (element !== null) {
      if (!holdsNoWrite(scope, element.index))
        forgetAll(scope);
      forgetNumber(scope, element.name);
      continue;
    }
    const variable = target(scope, value);
    if (variable === null) {
      forgetAll(scope);
      continue;
    }
    if ((scope.variables.value(variable) ?? null) === null && !only.includes("v"))
      maybeUnset(scope, [variable]);
    unexportVariable(scope, variable);
    scope.variables.update(variable, (held) => ({
      ...held,
      set: void 0,
      integer: void 0
    }));
    if (scope.variables.get(variable).nameref === void 0)
      scope.variables.unset(variable);
  }
}
function writeArraySet(scope, array) {
  if (array === null)
    return;
  if (array === "unknown")
    forgetAll(scope);
  else
    assignElements(scope, array.name, array.values, array.how);
}
function maybeUnset(scope, names) {
  for (const name of names) {
    const declared = scope.functions.get(name);
    if (declared?.kind === "declared")
      scope.functions.set(name, {
        kind: "maybe",
        declaration: declared.declaration
      });
    else if (declared?.kind === "unknown")
      scope.functions.set(name, { kind: "unknown", paths: "some" });
    if (scope.exportedFunctions.has(name))
      scope.exportedFunctions.set(name, "some");
  }
}
function enable(walker, words, scope) {
  const values3 = words.slice(1).flatMap(({ value }) => value === null ? [] : [value]);
  if (values3.length < words.length - 1)
    unread(walker, scope);
  else
    shadow(scope, values3);
}
var isShadowed = (shadowed, name) => "since" in shadowed || shadowed.has(name);
function shadow(scope, names) {
  if (!("since" in scope.shadowed))
    scope.shadowed = scope.shadowed.union(new Set(names));
}
function shadowEvery(walker, scope) {
  if (!("since" in scope.shadowed))
    scope.shadowed = { since: readyNow(walker) };
}
function jumps(walker, words) {
  const name = words[0]?.written;
  const { loops, function: inFunction } = walker.reach;
  const [operand, ...others] = words.slice(1).map(({ value }) => value);
  const count = operand === void 0 ? 1 : others.length === 0 && operand !== null && isIntmax(operand) ? Number(operand) : null;
  switch (name) {
    case "exit":
      return count === null ? ["exit", "next"] : ["exit"];
    case "return":
      if (!inFunction)
        return null;
      return count === null ? ["return", "exit"] : ["return"];
    case "break":
    case "continue":
      if (loops === 0)
        return null;
      if (count === null)
        return [
          "exit",
          "break 1",
          ...Array.from({ length: loops }, (_, i) => `${name} ${i + 1}`)
        ];
      if (count < 1)
        return ["break 1"];
      return [`${name} ${Math.min(count, loops)}`];
    default:
      return null;
  }
}
var isIntmax = (text) => DECIMAL.test(text) && BigInt.asIntN(64, BigInt(text)) === BigInt(text);
function configEnvironment(walker, command3, words, found, assigns, scope) {
  if (command3.place.kind === "local")
    return command3.place.environment;
  const { variables } = commandEnvironment(walker, words, found, assigns, scope);
  return { variables, rest: "unset" };
}
function configMaySet(environment, name) {
  const { variables, rest } = environment;
  if (rest !== "unset")
    return true;
  return [...variables].some(([variable, value]) => name.test(variable) && value.kind !== "unset" && !(value.kind === "set" && value.value === ""));
}
var npmConfigMaySet = (environment, key) => configMaySet(environment, new RegExp(`^npm_config_${key.replaceAll("-", "[-_]")}$`, "i"));
var PNPM_NODE_OPTIONS = /^(?:pnpm_config_node_options|PNPM_CONFIG_NODE_OPTIONS)$/;
var PNPM_NODE_GYP = /^npm_config_node_gyp$/;
var nodeGypMaySet = (found, environment) => found.runners.includes("npm") && npmConfigMaySet(environment, "node-gyp") || found.runners.includes("pnpm exec") && configMaySet(environment, PNPM_NODE_GYP);
function configuredRuns(found, by, environment) {
  if (found.runs?.kind === "unknown-option")
    return found.runs;
  const npm = found.runners.includes("npm") && (PROGRAM_KEYS.some((key) => npmConfigMaySet(environment, key)) || found.runs?.kind === "stdin" && npmConfigMaySet(environment, "call"));
  const pnpm = found.runners.includes("pnpm exec") && configMaySet(environment, PNPM_NODE_OPTIONS);
  const nodeGyp = by.name === "node-gyp" && nodeGypMaySet(found, environment);
  return npm || pnpm || nodeGyp ? { kind: "npm-environment" } : found.runs;
}
function* npmShimmed(found, environment, steps) {
  if (!nodeGypMaySet(found, environment))
    return yield* steps;
  let step = steps.next();
  while (step.done !== true) {
    const item = step.value;
    const answer = yield item;
    if (item.kind === "program" && item.name === "node-gyp" && item.place.kind === "local")
      yield { kind: "unwalked", reason: "npm-environment", by: item };
    step = steps.next(answer);
  }
  return step.value;
}
function* runner(walker, stmt, runs2, by, scope, filtered) {
  if (runs2.kind === "stdin") {
    const script = stdinScript(walker, stmt, scope);
    if (script.kind === "unknown")
      yield { kind: "unwalked", reason: "unknown-text", by };
    else if (script.kind === "text")
      yield* nested(walker, script, "posix", shellStart(walker, by), filtered, by);
    return;
  }
  if (runs2.kind !== "sh") {
    yield { kind: "unwalked", reason: runs2.kind, by };
    return;
  }
  if (runs2.script === null) {
    yield { kind: "unwalked", reason: "unknown-text", by };
    return;
  }
  yield* nested(walker, argument(walker, runs2.script), "posix", shellStart(walker, by), filtered, by);
}
function shellStart(walker, by) {
  return by.place.kind === "local" ? {
    cwd: by.place.cwd,
    environment: by.place.environment,
    remote: null,
    unseenLayer: false,
    repeated: false,
    oneRead: false
  } : {
    ...ELSEWHERE,
    remote: walker.remote,
    unseenLayer: walker.unseenLayer
  };
}
function exportPrefix(prefix, scope) {
  setVariable(scope, "POSIXLY_CORRECT", prefix.kind === "known" ? prefix.value : null);
  exportVariable(scope, "POSIXLY_CORRECT");
  posixFollows(scope);
}
var posixlyPrefix = (assignments) => assignments.findLast(({ name }) => name === "POSIXLY_CORRECT")?.value;
var WRITERS = /* @__PURE__ */ new Map([
  ["read", ["REPLY"]],
  ["mapfile", ["MAPFILE"]],
  ["readarray", ["MAPFILE"]],
  ["getopts", ["OPTARG", "OPTIND"]],
  ["printf", []]
]);
function writeVariables(walker, stmt, words, scope) {
  const first2 = nth(words, 0);
  const rest = words.slice(1);
  const extra = WRITERS.get(first2.written) ?? [];
  const printfTarget = /^-v(.*)$/s.exec(rest[0]?.written ?? "");
  if (first2.written === "printf" && printfTarget === null)
    return;
  const values3 = rest.map(({ value }) => value);
  if (!values3.every((value) => value !== null)) {
    forgetAll(scope);
    return;
  }
  for (const name of [...extra, ...values3]) {
    const element = elementName(name);
    if (element !== null && !holdsNoWrite(scope, element.index))
      forgetAll(scope);
    const plain = /^[a-z_]\w*/i.exec(name);
    if (plain !== null)
      forget(scope, plain[0]);
  }
  if (printfTarget !== null) {
    const attached = nth(printfTarget, 1);
    const [name, ...printed] = attached === "" ? values3.slice(1) : [attached, ...values3.slice(1)];
    const output = printfOutput(printed);
    if (name !== void 0 && output !== null)
      setVariable(scope, name, output);
    return;
  }
  const fed = stdinFed(walker.source, walker.script, stmt, scope);
  const named2 = values3.at(-1);
  if (first2.written === "read" && named2 !== void 0 && fed.kind === "text" && (scope.variables.value("IFS") ?? DEFAULT_IFS) === DEFAULT_IFS && scope.variables.value("IFS") !== null && (values3.length === 1 || values3.length === 2 && values3[0] === "-r") && /^[a-z_]\w*$/i.test(named2)) {
    const line = nth(fed.text.split("\n"), 0).replaceAll(/^[ \t]+|[ \t]+$/g, "");
    if (values3[0] === "-r" || !line.includes("\\"))
      setVariable(scope, named2, line);
  }
}
function printfOutput(values3) {
  const [format, ...rest] = values3;
  if (format === "%s")
    return rest.join("");
  if (format === String.raw`%s\n`)
    return rest.map((value) => `${value}
`).join("");
  return format !== void 0 && rest.length === 0 && !format.includes("%") ? unescapeAnsiC(format) : null;
}
function defineAliases(walker, words, scope) {
  for (const { value } of words.slice(1)) {
    if (value === null) {
      shadowEvery(walker, scope);
      scope.unknownAliases ??= readyNow(walker);
      continue;
    }
    const definition = /^([^=\s/$`'"]+)=(.*)$/s.exec(value);
    if (!definition)
      continue;
    scope.aliases.set(nth(definition, 1), {
      text: nth(definition, 2),
      ready: readyNow(walker),
      definedIn: walker.script
    });
    scope.unaliased.delete(nth(definition, 1));
  }
}
function unalias(walker, words, scope) {
  const values3 = words.slice(1).map(({ value }) => value);
  const names = values3[0] === "-a" ? [...scope.aliases.keys()] : values3.filter((value) => value !== null && value !== "--");
  for (const name of names)
    if (name !== null && scope.aliases.has(name))
      scope.unaliased.set(name, readyNow(walker));
}
function isRemoved(walker, scope, name) {
  const removed = scope.unaliased.get(name);
  return removed !== void 0 && isReady(walker, removed);
}
var values2 = (words) => words.map(({ value }) => value);
function* trap(walker, words, by, scope, filtered) {
  const operands2 = words.slice(words[1]?.written === "--" ? 2 : 1);
  const [action] = operands2;
  if (action === void 0 || /^-./.test(action.written))
    return;
  const resetsAll = operands2.length === 1 || action.value !== null && /^\d+$/.test(action.value);
  const resets = resetsAll || action.value !== null && /^-?$/.test(action.value);
  const signals = (resetsAll ? operands2 : operands2.slice(1)).map(({ value }) => value === null ? null : exitSignal(scope.options.variant, value));
  const namesExit = signals.some((exits) => exits === true);
  if (resets) {
    if (namesExit)
      scope.exit.clear();
    return;
  }
  if (action.value === null) {
    yield { kind: "unwalked", reason: "unknown-text", by };
    unread(walker, scope);
    return;
  }
  if (namesExit)
    scope.exit.clear();
  if (signals.some((exits) => exits !== false))
    scope.exit.add({ action: action.value, by, filtered, in: walker.script });
  if (signals.some((exits) => exits === false))
    yield* reread(walker, action.value, { kind: "trap", in: walker.script }, clone(scope), filtered, by);
}
function exitSignal(variant, signal) {
  if (signal === "EXIT" || signal === "0")
    return true;
  if (!/^(?:SIG)?EXIT$/i.test(signal))
    return false;
  if (variant === "bash")
    return !/^SIG/i.test(signal);
  if (variant === "zsh")
    return signal === "SIGEXIT";
  return null;
}
function aliasCommand(walker, args, scope) {
  const readyAlias = (word) => {
    const [part, ...others] = word?.parts ?? [];
    if (part?.type !== "Lit" || others.length > 0)
      return null;
    const alias = (walker.expands ?? scope.aliases).get(part.value);
    if (alias !== void 0)
      return isReady(walker, alias.ready) && (walker.expands !== null || !isRemoved(walker, scope, part.value)) ? {
        kind: "alias",
        name: part.value,
        text: alias.text,
        definedIn: alias.definedIn
      } : null;
    if (scope.unknownAliases !== null && isReady(walker, scope.unknownAliases))
      return { kind: "unknown", name: part.value };
    return "since" in scope.shadowed && isReady(walker, scope.shadowed.since) ? { kind: "unseen" } : null;
  };
  const first2 = readyAlias(args[0]);
  if (first2 === null || first2.kind === "unseen")
    return first2;
  if (first2.kind === "unknown")
    return { kind: "alias", name: first2.name, command: null };
  let command3 = first2.text;
  let at = 1;
  for (let following = readyAlias(args[at]); command3 !== null && (following?.kind === "alias" || following?.kind === "unknown") && /[ \t]$/.test(command3); following = readyAlias(args[at])) {
    command3 = following.kind === "alias" && following.text !== null ? command3 + following.text : null;
    at += 1;
  }
  if (command3 === null)
    return { kind: "alias", name: first2.name, command: null };
  return {
    kind: "alias",
    name: first2.name,
    command: [
      command3,
      ...args.slice(at).map((word) => nodeText(walker.source, word))
    ].join(" "),
    definedIn: first2.definedIn
  };
}
function arrayCommand(walker, args, scope) {
  const { source } = walker;
  const [first2, ...rest] = args;
  if (first2 === void 0)
    return null;
  const words = rest.map((word) => nodeText(source, word));
  const [part, ...others] = first2.parts;
  const expansion = part?.type === "DblQuoted" && part.parts.length === 1 ? part.parts[0] : part;
  if (others.length > 0 || expansion?.type !== "ParamExp")
    return null;
  const index = expansion.index;
  if (index?.type !== "Word" || nodeText(source, index) !== "@" || expansion.excl || expansion.length || expansion.slice !== null || expansion.repl !== null || expansion.exp !== null)
    return null;
  const elements = scope.variables.get(expansion.param?.value ?? "").set?.elements;
  if (elements === void 0)
    return null;
  return [...elements.map(quote), ...words].join(" ");
}
function* reread(walker, script, source, scope, filtered, by) {
  if (walker.rereads >= NESTED_DEPTH) {
    yield by.kind === "program" ? { kind: "unwalked", reason: "depth", by } : by;
    return unreadEnds(walker, scope, walker.reach);
  }
  return yield* walkScript(parsedFile(walker, source.kind === "file" ? source.path : null, script, scope.options.variant), script, scope, {
    source,
    parser: walker.parser,
    files: walker.files,
    npm: walker.npm,
    interactive: walker.interactive,
    depth: walker.depth,
    filtered,
    remote: walker.remote,
    unseenLayer: walker.unseenLayer,
    repeated: walker.repeated,
    rewritten: walker.rewritten,
    rereads: walker.rereads + 1,
    outer: walker,
    oneRead: false,
    calls: walker.calls,
    silent: walker.silent,
    memo: walker.memo
  });
}
var wrappedBy = (wrappers, ...names) => wrappers.some((wrapper) => names.includes(wrapper.name));
function parsedFile(walker, path, text, variant) {
  const trees = walker.files?.trees;
  const kept = path === null ? void 0 : trees?.get(path);
  if (kept?.text === text && kept.variant === variant)
    return kept.file;
  const { file } = walker.parser.parse(text, variant);
  if (path !== null)
    trees?.set(path, { text, variant, file });
  return file;
}
function fromFolder(cwd, name) {
  let full = name;
  if (!name.startsWith("/")) {
    if (cwd === null)
      return null;
    full = `${cwd}/${name}`;
  }
  const parts = full.split("/").filter((part) => part !== "" && part !== ".");
  return `/${parts.join("/")}`;
}
function variableText(scope, name) {
  const { set } = scope.variables.get(name);
  if (scope.variables.surelyUnset(name))
    return void 0;
  return set?.paths === "all" ? set.text : null;
}
function sourceOperand(words, options) {
  let at = 1;
  if (options.variant === "bash" && words[at] === "-p")
    at += 2;
  if (words[at] === "--")
    at += 1;
  return at;
}
function sourceTries(builtin, scope) {
  const { options } = scope;
  const words = builtin.map(({ value }) => value);
  const unknown = [{ path: null, searched: false }];
  const list = options.variant === "bash" && words[1] === "-p" ? words[2] ?? null : void 0;
  const name = words[sourceOperand(words, options)];
  if (name === void 0 || name === null || name === "" || name.startsWith("-"))
    return unknown;
  const here = fromFolder(scope.cwd, name);
  if (name.includes("/")) {
    const plain = /^\.{0,2}\//.test(name);
    if (options.variant === "zsh" && !plain)
      return unknown;
    return [{ path: here, searched: false }];
  }
  const tilde = (entry) => {
    if (!entry.startsWith("~") || !isBashOptions(options))
      return entry;
    if (options.variant === "posix" || options.posix === true)
      return entry;
    return options.posix === false ? tildeHome(scope, entry) : null;
  };
  const searched = (entries) => typeof entries === "string" && entries !== "" ? entries.split(":").map((entry) => {
    const folder = entry === "" ? "." : tilde(entry);
    return {
      path: folder === null ? null : fromFolder(scope.cwd, `${folder}/${name}`),
      searched: true
    };
  }) : [{ path: null, searched: true }];
  const path = searched(variableText(scope, "PATH"));
  if (options.variant === "zsh")
    return builtin[0]?.written === "source" ? [{ path: here, searched: true }, ...path] : path;
  if (list !== void 0)
    return searched(list);
  if (options.posix === true)
    return path;
  if (options.posix === null)
    return unknown;
  if (options.sourcepath === true)
    return [...path, { path: here, searched: false }];
  return options.sourcepath === false ? [{ path: here, searched: false }] : unknown;
}
var UNREADABLE = ["EACCES", "EISDIR", "ELOOP", "ENOTDIR"];
function readFile(files, path) {
  try {
    return { kind: "text", text: files.read(path) };
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : void 0;
    if (code === "ENOENT")
      return { kind: "missing" };
    const unreadable = UNREADABLE.find((each) => each === code);
    if (unreadable === void 0)
      throw error;
    return { kind: "unreadable", code: unreadable };
  }
}
function fileTree(walker, path, text, variant) {
  try {
    return parsedFile(walker, path, text, variant);
  } catch (error) {
    if (error instanceof ShellSyntaxError)
      return null;
    throw error;
  }
}
function* sourceFile(walker, builtin, command3, assigns, scope, filtered, wrappers) {
  const name = builtin[0]?.written ?? "";
  const after = sourcePrefix(walker, assigns, scope);
  const { options } = scope;
  const reach = options.variant === "zsh" ? { loops: 0, function: true } : { ...walker.reach, function: true };
  const unwalked = function* () {
    yield { kind: "unwalked", reason: "unknown-text", by: command3 };
    return after(unreadEnds(walker, scope, { ...reach, function: false }));
  };
  if (walker.remote !== null)
    return yield* unwalked();
  let folder = false;
  for (const { path, searched } of sourceTries(builtin, scope)) {
    if (path === null || walker.files === null)
      return yield* unwalked();
    const read2 = readFile(walker.files, path);
    if (read2.kind === "missing")
      continue;
    if (read2.kind === "unreadable") {
      if (!searched) {
        folder = read2.code === "EISDIR";
        break;
      }
      if (options.variant === "bash" || read2.code !== "EACCES")
        continue;
      return yield* unwalked();
    }
    if (fileTree(walker, path, read2.text, options.variant) === null)
      return yield* unwalked();
    const back = sourcePositional(builtin, scope);
    const ends = yield* within(walker, reach, () => reread(walker, read2.text, { kind: "file", path }, scope, filtered, command3));
    const out = /* @__PURE__ */ new Map();
    for (const [edge, at] of ends) {
      at.positional = back(at.positional);
      add(out, edge === "return" ? "next" : edge, at);
    }
    return after(out);
  }
  if (folder)
    return after(options.variant === "bash" ? /* @__PURE__ */ new Map([["failed", scope]]) : next(scope));
  return after(sourceFailed(walker, name, scope, wrappers));
}
function sourcePositional(builtin, scope) {
  const given2 = builtin.slice(sourceOperand(values2(builtin), scope.options) + 1);
  if (given2.length === 0)
    return (left) => left;
  scope.positional = null;
  return () => null;
}
function sourceFailed(walker, name, scope, wrappers) {
  const { options } = scope;
  const byCommand = wrappedBy(wrappers, "command");
  const { interactive } = walker;
  let ends = "next";
  if (options.variant === "bash") {
    if (options.posix === null)
      ends = byCommand ? "next" : "both";
    else if (options.posix && !byCommand && interactive !== true)
      ends = interactive === false ? "exit" : "both";
  } else if (options.variant === "posix") {
    if (byCommand)
      ends = "next";
    else if (name === "source" || interactive !== false)
      ends = "both";
    else
      ends = "exit";
  } else
    ends = "both";
  if (ends === "next")
    return /* @__PURE__ */ new Map([["failed", scope]]);
  const out = /* @__PURE__ */ new Map([["exit", scope]]);
  if (ends === "both")
    out.set("failed", clone(scope));
  return out;
}
function sourcePrefix(walker, assigns, scope) {
  const held = /* @__PURE__ */ new Map();
  for (const assign of assigns) {
    if (assign.name?.value === "POSIXLY_CORRECT")
      continue;
    const written = assign.name === null ? null : target(scope, assign.name.value);
    if (written === null) {
      forgetAll(scope);
      continue;
    }
    if (!held.has(written))
      held.set(written, scope.variables.get(written));
    assignVariable(walker, assign, scope);
    exportVariable(scope, written);
  }
  if (held.size === 0)
    return (ends) => ends;
  return (ends) => {
    for (const at of ends.values())
      for (const [written, was] of held)
        at.variables.put(written, joinVariable(was, at.variables.get(written)));
    return ends;
  };
}
var ELSEWHERE = {
  cwd: null,
  environment: {
    variables: /* @__PURE__ */ new Map(),
    rest: "unknown"
  },
  repeated: false,
  oneRead: false
};
var NO_FILES = { kind: "files", files: [] };
var UNKNOWN_FILES = { kind: "unknown" };
var first = (...paths) => ({
  kind: "first",
  paths
});
var homeFile = (...names) => (at) => {
  const home2 = variableText(at, "HOME");
  if (home2 === void 0)
    return PASSWD_HOME;
  return first(...names.map((name) => typeof home2 === "string" ? fromFolder(at.cwd, `${home2}/${name}`) : null));
};
function tildeHome(scope, text) {
  if (!text.startsWith("~"))
    return text;
  if (text !== "~" && !text.startsWith("~/"))
    return null;
  const home2 = variableText(scope, "HOME");
  return typeof home2 === "string" ? `${home2}${text.slice(1)}` : null;
}
var variableFile = (name, tilde) => (at) => {
  const value = variableText(at, name);
  if (value === void 0 || value === "")
    return first();
  if (value === null || /[$`\\]/.test(value))
    return first(null);
  let expanded = value;
  if (tilde === "home")
    expanded = tildeHome(at, value);
  else if (value.startsWith("~"))
    expanded = null;
  return first(expanded === null ? null : fromFolder(at.cwd, expanded));
};
var zdotFile = (passwd) => (at) => {
  const rcs = at.options.variant === "zsh" ? at.options.rcs : null;
  if (rcs === false)
    return first();
  const zdotdir = variableText(at, "ZDOTDIR");
  const folder = zdotdir === void 0 ? variableText(at, "HOME") : zdotdir;
  if (zdotdir === void 0 && passwd && rcs !== null && folder === null)
    return PASSWD_HOME;
  return first(rcs === null || typeof folder !== "string" ? null : fromFolder(at.cwd, `${folder}/.zshenv`));
};
var PASSWD_HOME = { kind: "not-followed" };
function givesNoHome({ variables, rest }) {
  const home2 = variables.get("HOME");
  return home2 === void 0 ? rest === "unset" : home2.kind === "unset";
}
var namedUnknown = (file) => (at) => {
  const tries = file(at);
  return tries.kind === "first" && tries.paths.length === 0 ? tries : first(null);
};
var fixedFile = (tries) => () => tries;
var NO_FLAGS = (start) => start;
function* nested(walker, script, variant, start, filtered, by, startup = {
  positional: [],
  files: NO_FILES,
  options: NO_FLAGS,
  afterFiles: NO_FLAGS,
  interactive: false
}) {
  if (walker.silent)
    return;
  if (walker.depth >= NESTED_DEPTH) {
    yield { kind: "unwalked", reason: "depth", by };
    return;
  }
  const scope = startScope(start.cwd, start.environment, variant, by.executionEnvironment);
  scope.positional = startup.positional;
  const pwd = start.environment.variables.get("PWD");
  if (pwd === void 0 || pwd.kind === "unset")
    setVariable(scope, "PWD", null);
  setShellOptions(scope, flagged(scope.options, startup.options));
  const started2 = yield* startupFiles(walker, startup, scope, start, filtered, by);
  setShellOptions(started2, startup.afterFiles(started2.options));
  if (scope.options.allexport !== false)
    started2.variables.unlisted = "exported";
  yield* walkScript(walker.parser.parse(script.text, variant).file, script.text, started2, {
    source: script.source,
    parser: walker.parser,
    files: walker.files,
    npm: walker.npm,
    interactive: startup.interactive,
    depth: walker.depth + 1,
    filtered,
    remote: start.remote,
    unseenLayer: start.unseenLayer,
    repeated: walker.repeated || start.repeated,
    rewritten: walker.rewritten,
    rereads: 0,
    outer: null,
    oneRead: start.oneRead,
    calls: 0,
    silent: false,
    memo: null
  });
}
function* startupFiles(walker, startup, scope, start, filtered, by) {
  const { files } = startup;
  if (start.remote !== null && (files.kind === "unknown" || files.files.length > 0))
    return unreadFrom(/* @__PURE__ */ new Map(), scope);
  if (files.kind === "unknown") {
    yield { kind: "unwalked", reason: "unknown-text", by };
    return unreadFrom(/* @__PURE__ */ new Map(), scope);
  }
  const unnamed = files.files.map((file) => {
    const tries = file(scope);
    return tries.kind !== "not-followed" && tries.paths.some((path) => path === null);
  });
  let at = scope;
  let hidden2 = false;
  for (const [i, file] of files.files.entries()) {
    const ran = yield* startupTries(walker, file(at), at, startup, start, filtered);
    if (ran === null) {
      if (!hidden2 || unnamed.slice(i).includes(true))
        yield { kind: "unwalked", reason: "unknown-text", by };
      return unreadFrom(/* @__PURE__ */ new Map(), at);
    }
    at = ran.scope;
    hidden2 ||= ran.hidden;
  }
  return at;
}
function* startupTries(walker, tries, at, startup, start, filtered) {
  const layer = () => ({ scope: unreadFrom(/* @__PURE__ */ new Map(), at), hidden: true });
  if (tries.kind === "not-followed")
    return layer();
  const none = { scope: at, hidden: false };
  if (tries.paths.length === 0)
    return none;
  const { files } = walker;
  if (files === null)
    return null;
  const walked = (path, text) => startupFile(walker, path, text, at, startup, start, filtered);
  if (tries.kind === "first") {
    for (const path of tries.paths) {
      if (path === null)
        return null;
      const read2 = readFile(files, path);
      if (read2.kind === "missing")
        continue;
      if (read2.kind === "unreadable")
        return none;
      return yield* walked(path, read2.text);
    }
    return none;
  }
  const there = tries.paths.flatMap((path) => {
    const read2 = readFile(files, path);
    return read2.kind === "missing" ? [] : [{ path, read: read2 }];
  });
  const texts = there.flatMap(({ path, read: read2 }) => read2.kind === "text" ? [{ path, text: read2.text }] : []);
  const [file] = texts;
  if (file === void 0)
    return none;
  if (tries.kind === "build" && there.length === 1)
    return yield* walked(file.path, file.text);
  return layer();
}
function* unseen(steps) {
  let hidden2 = false;
  let step = steps.next();
  while (step.done !== true)
    if (step.value.kind === "unwalked") {
      hidden2 = true;
      step = steps.next();
    } else
      step = steps.next(yield step.value);
  return { value: step.value, hidden: hidden2 };
}
function* startupFile(walker, path, text, scope, startup, start, filtered) {
  const tree = fileTree(walker, path, text, scope.options.variant);
  if (tree === null)
    return { scope: unreadFrom(/* @__PURE__ */ new Map(), scope), hidden: true };
  const { value: ends, hidden: hidden2 } = yield* within(walker, { loops: 0, function: true }, () => unseen(walkScript(tree, text, scope, {
    source: { kind: "startup-file", path },
    parser: walker.parser,
    files: walker.files,
    npm: walker.npm,
    interactive: startup.interactive,
    depth: walker.depth + 1,
    filtered,
    remote: start.remote,
    unseenLayer: start.unseenLayer,
    repeated: walker.repeated || start.repeated,
    rewritten: walker.rewritten,
    rereads: 0,
    outer: walker,
    oneRead: false,
    calls: 0,
    silent: false,
    memo: null
  })));
  return { scope: joined(ends) ?? scope, hidden: hidden2 };
}
function* runs(walker, stmt, given2, by, scope, filtered) {
  const words = given2.flatMap(eachField);
  const name = by.name;
  const cwd = by.place.kind === "local" ? by.place.cwd : null;
  const shell = SHELL_LANGUAGES.get(name);
  if (shell !== void 0) {
    yield* nestedShell(walker, stmt, words, shell, shellStart(walker, by), scope, filtered, by);
    return;
  }
  if (UNREAD_SHELLS.has(name)) {
    if (words.length > 1 || stdinScript(walker, stmt, scope).kind !== "none")
      yield { kind: "unwalked", reason: "unread-shell", by };
  } else if (name === "find") {
    for (let i = 1; i < words.length; i += 1) {
      const where = FIND_RUNS.get(nth(words, i).written);
      if (where === void 0)
        continue;
      const end = words.findIndex(({ written }, j) => j > i && (written === ";" || written === "+" && mayBePaths(nth(words, j - 1))));
      const last = words[end]?.written === "+" ? end - 1 : null;
      const command3 = words.slice(i + 1, end === -1 ? words.length : end).map((word, j) => withPaths(word, i + 1 + j === last));
      yield* started(walker, stmt, command3, where === "here" ? cwd : null, scope, filtered);
      if (end === -1)
        return;
      i = end;
    }
  } else if (name === "xargs") {
    const after = programOptions(XARGS2, words);
    if (after?.kind === "unknown-option")
      yield { kind: "unwalked", reason: "unknown-option", by };
    else if (after?.kind === "next")
      yield* started({ ...walker, rewritten: true }, stmt, words.slice(after.at), cwd, scope, filtered);
  } else if (name === "ssh") {
    const after = programOptions(SSH2, words);
    if (after?.kind === "unknown-option") {
      yield { kind: "unwalked", reason: "unknown-option", by };
      return;
    }
    if (after?.kind !== "next")
      return;
    for (const { name: option, value } of after.options)
      if (option === "-F" && value !== "none" || option === "-o" && (value === null || /^(?:ProxyCommand|LocalCommand|KnownHostsCommand|RemoteCommand)\s*[=\s]/i.test(value)))
        yield { kind: "unwalked", reason: "unknown-text", by };
    const remote = {
      ...ELSEWHERE,
      remote: { kind: "remote", via: "ssh" },
      unseenLayer: walker.unseenLayer
    };
    const command3 = words.slice(after.at);
    let script;
    if (command3.length === 0)
      script = stdinScript(walker, stmt, scope);
    else {
      const joined2 = joinedScript(command3);
      script = joined2 === null ? { kind: "unknown" } : argument(walker, joined2);
    }
    if (script.kind === "unknown")
      yield { kind: "unwalked", reason: "unknown-text", by };
    else if (script.kind === "text")
      yield* nested(walker, script, "bash", remote, filtered, by);
  } else if (name === "watch") {
    const after = programOptions(WATCH2, words);
    if (after?.kind === "unknown-option") {
      yield { kind: "unwalked", reason: "unknown-option", by };
      return;
    }
    if (after?.kind !== "next" || after.at >= words.length)
      return;
    if (after.options.some((option) => option.name === "-x")) {
      yield* started({ ...walker, repeated: true }, stmt, words.slice(after.at), cwd, scope, filtered);
      return;
    }
    const script = joinedScript(words.slice(after.at));
    if (script === null)
      yield { kind: "unwalked", reason: "unknown-text", by };
    else
      yield* nested(walker, argument(walker, script), "posix", { ...shellStart(walker, by), repeated: true }, filtered, by);
  } else if (name === "su") {
    const after = programOptions(SU2, words);
    if (after?.kind === "unknown-option") {
      yield { kind: "unwalked", reason: "unknown-option", by };
      return;
    }
    if (after?.kind !== "call" && after?.kind !== "next")
      return;
    const start = shellStart(walker, by);
    const user = {
      ...start,
      cwd: moved(start.cwd, after.folders),
      environment: {
        variables: new Map([...start.environment.variables.keys()].map((key) => [key, UNKNOWN3])),
        rest: "unknown"
      }
    };
    if (after.kind === "call" && after.script === null)
      yield { kind: "unwalked", reason: "unknown-text", by };
    else if (after.kind === "call" && after.script !== null) {
      yield* nested(walker, argument(walker, after.script), "posix", user, filtered, by, {
        positional: [],
        files: UNKNOWN_FILES,
        options: NO_FLAGS,
        afterFiles: NO_FLAGS,
        interactive: false
      });
    } else if (after.kind === "next")
      yield* nestedShell(walker, stmt, [nth(words, 0), ...words.slice(after.at)], "posix", user, scope, filtered, by, "login");
  } else if (name === "docker" || name === "docker-compose") {
    const start = dockerCommand(words);
    if (start === null)
      return;
    if (start.kind === "unknown-option") {
      yield { kind: "unwalked", reason: "unknown-option", by };
      return;
    }
    const inside = dockerArgv(words, start);
    if (inside === null) {
      yield { kind: "unwalked", reason: "unknown-text", by };
      return;
    }
    if (inside.length === 0)
      return;
    const found = yield* program(walker, inside, scope);
    const command3 = found.words.slice(found.at);
    const variant = SHELL_LANGUAGES.get(baseName(command3[0]?.written ?? ""));
    const container = {
      ...ELSEWHERE,
      remote: { kind: "remote", via: "docker" },
      unseenLayer: walker.unseenLayer || start.kind === "image"
    };
    if (variant !== void 0)
      yield* nestedShell(startedBy(walker, found), stmt, command3, variant, container, scope, filtered, by);
    else
      yield* startedFrom({
        ...walker,
        remote: container.remote,
        unseenLayer: container.unseenLayer
      }, stmt, found, { ...clone(scope), cwd: null }, filtered);
  }
}
function dockerArgv(words, start) {
  const command3 = words.slice(start.at);
  if (start.kind !== "entrypoint")
    return command3;
  const { entrypoint } = start;
  const { value } = entrypoint;
  if (value === "")
    return command3;
  if (value === null || /[\s'"\\]/.test(value) || entrypoint.next !== entrypoint.at + 2)
    return null;
  return [nth(words, entrypoint.at + 1), ...command3];
}
function eachField(word) {
  const { node, written, masked, fields } = word;
  if (fields === null)
    return [word];
  const first2 = fields.length === 1 ? masked : masked.slice(0, masked.indexOf(MASK) + 1);
  return fields.map((value, i) => ({
    node,
    value,
    written: value ?? (i === 0 ? written : "$@"),
    masked: value ?? (i === 0 ? first2 : MASK),
    fields: [value]
  }));
}
var mayBePaths = ({ node, fields }) => {
  const known = knownFields(node, fields);
  return known === null || known.at(-1) === "{}";
};
function withPaths(word, last) {
  if (last)
    return { ...word, value: null, fields: null };
  return word.value?.includes("{}") ? { ...word, value: null, fields: word.fields === null ? null : [null] } : word;
}
function* started(walker, stmt, given2, cwd, scope, filtered) {
  if (given2.length === 0)
    return;
  const child = { ...clone(scope), cwd };
  const found = yield* program(walker, given2, child);
  yield* startedFrom(walker, stmt, found, child, filtered);
}
function* startedFrom(walker, stmt, start, child, filtered) {
  const found = yield* pastSplits(walker, start, [], startScope(ELSEWHERE.cwd, ELSEWHERE.environment, child.options.variant, null));
  const { words } = found;
  const command3 = simpleCommand(walker, stmt, words, found, [], child, filtered, false);
  yield command3;
  if (command3.kind === "unknown-program")
    return;
  const environment = configEnvironment(walker, command3, words, found, [], child);
  const configured = configuredRuns(found, command3, environment);
  const inside = startedBy(walker, found);
  yield* npmShimmed(found, environment, configured === null ? runs(inside, stmt, words.slice(found.at), command3, child, filtered) : runner(inside, stmt, configured, command3, child, filtered));
}
var FOLDER_BUILTINS = /* @__PURE__ */ new Map([
  ["cd", cd],
  ["pushd", unknownMove],
  ["popd", unknownMove]
]);
function changeFolder(builtin, change, command3, scope) {
  const variables = scope.variables.clone();
  for (const { name, value } of command3.assignments)
    variables.put(name, {
      ...variables.get(name),
      set: {
        paths: "all",
        text: value.kind === "known" ? value.value : null,
        elements: void 0
      }
    });
  const changed = change({ cwd: scope.cwd, variables, options: scope.options }, builtin.slice(1).map(({ value }) => value));
  if (changed.kind === "stays")
    return next(scope);
  const moved2 = clone(scope);
  for (const [name, text] of [
    ["OLDPWD", changed.oldpwd],
    ["PWD", changed.pwd]
  ]) {
    setVariable(moved2, name, text);
    const exported = movedExport(moved2.options.variant, name);
    if (exported !== void 0)
      moved2.variables.update(name, (variable) => ({
        ...variable,
        exported: exported === "all" || variable.exported === "all" ? "all" : "some"
      }));
  }
  for (const { name } of command3.assignments)
    if (name === "PWD" || name === "OLDPWD")
      setVariable(moved2, name, null);
  moved2.cwd = changed.folder;
  return /* @__PURE__ */ new Map([
    ["failed", scope],
    ["passed", moved2]
  ]);
}
function* literalOutput(walker, stmt, scope) {
  if (stmt?.cmd?.type !== "CallExpr" || stmt.cmd.args.length === 0)
    return null;
  const words = lexemes(walker.source, stmt.cmd.args, scope);
  const found = yield* program(walker, words, scope);
  if (found.runs !== null || splitCommand(walker, found.words, found, [], false) !== null)
    return null;
  const [name, ...operands2] = found.words.slice(found.at);
  if (name?.written === "cat") {
    const fed = stdinFed(walker.source, walker.script, stmt, scope);
    return operands2.length === 0 && fed.kind === "text" ? fed.text : null;
  }
  const values3 = positionalFrom(operands2);
  if (!values3?.every((value) => value !== null))
    return null;
  if (name?.written === "echo")
    return values3.some((value) => value.startsWith("-")) ? null : `${values3.join(" ")}
`;
  return name?.written === "printf" ? printfOutput(values3) : null;
}
var argument = (walker, text) => ({
  kind: "text",
  text,
  source: { kind: "argument", in: walker.script }
});
var pipedText = (walker, text) => text === null ? null : { kind: "text", text, source: { kind: "pipe", in: walker.script } };
function stdinScript(walker, stmt, scope) {
  return scope.execStdin && stdinFed(walker.source, walker.script, stmt, scope).kind === "none" ? { kind: "unknown" } : fedStdin(walker, stmt, scope);
}
function fedStdin(walker, stmt, known) {
  const fed = stdinFed(walker.source, walker.script, stmt, known);
  if (fed.kind !== "none" || !walker.piped.has(stmt))
    return fed;
  return walker.piped.get(stmt) ?? { kind: "unknown" };
}
function* nestedShell(walker, stmt, words, variant, start, scope, filtered, by, shell = "named") {
  const flags = argv0(shellFlags(variant, words), by);
  const { runsString, readsStdin } = flags;
  if (flags.unknown)
    yield { kind: "unwalked", reason: "unknown-option", by };
  const at = flags.operand ?? words.length;
  const operand = words[at];
  const given2 = positionalFrom(words.slice(at));
  if (runsString) {
    if (operand === void 0)
      return;
    const fields = knownFields(operand.node, operand.fields);
    if (fields === null) {
      yield { kind: "unwalked", reason: "unknown-text", by };
      return;
    }
    const [script2] = fields;
    if (script2 === void 0)
      return;
    yield* nested(walker, argument(walker, script2), variant, { ...start, oneRead: variant === "zsh" }, filtered, by, {
      positional: given2?.slice(2) ?? null,
      files: readsAtStart(start, flags, shell),
      options: flags.options,
      afterFiles: afterFiles(flags.starts),
      interactive: flags.starts.interactive
    });
    return;
  }
  if (operand !== void 0 && !readsStdin)
    return;
  const script = stdinScript(walker, stmt, scope);
  if (script.kind === "unknown")
    yield { kind: "unwalked", reason: "unknown-text", by };
  else if (script.kind === "text") {
    yield* nested(walker, script, variant, start, filtered, by, {
      positional: given2,
      files: readsAtStart(start, flags, shell),
      options: flags.options,
      afterFiles: afterFiles(flags.starts),
      interactive: flags.starts.interactive
    });
  }
}
function givenName(by) {
  const wrapper = by.wrappers.at(-1);
  if (wrapper?.name !== "exec" && wrapper?.name !== "env")
    return void 0;
  const read2 = readOptions(wrapper.name === "exec" ? { short: "cla:", long: [], permute: false } : ENV, wrapper.words.map((word) => {
    const value = word.kind === "known" ? word.value : null;
    const text = value ?? word.text;
    return { written: text, masked: text, value };
  }), 0);
  if (read2.kind === "unknown-option")
    return null;
  let name;
  let login = false;
  for (const option of read2.options)
    if (option.name === "-a")
      name = option.value;
    else if (option.name === "-l" && wrapper.name === "exec")
      login = true;
  if (!login)
    return name;
  const named2 = name === void 0 ? by.name : name;
  return named2 === null ? null : `-${named2}`;
}
function zshEmulation(name) {
  const plain = baseName(name).replace(/^-/, "");
  const letter = plain.startsWith("r") ? plain[1] : plain[0];
  if (letter === "c")
    return "csh";
  if (letter === "k")
    return "ksh";
  return letter === "s" || letter === "b" ? "sh" : "zsh";
}
function argv0(flags, by) {
  const name = givenName(by);
  if (name === void 0)
    return flags;
  let { login } = flags.starts;
  if (login !== true)
    login = name === null ? null : name.startsWith("-") || login;
  const base = name === null ? null : baseName(name);
  const shell = base !== null && name?.startsWith("-") === true && base.startsWith("-") ? base.slice(1) : base;
  const actsLikeSh = shell === null ? null : shell === "sh";
  const { starts: starts2 } = flags;
  switch (starts2.variant) {
    case "bash":
    case "posix":
      return { ...flags, starts: { ...starts2, login, actsLikeSh } };
    case "zsh":
      return {
        ...flags,
        starts: { ...starts2, login },
        emulation: name !== null && zshEmulation(name) === "zsh" ? flags.emulation : null
      };
  }
}
function afterFiles(starts2) {
  if (starts2.variant !== "bash" || starts2.actsLikeSh === false)
    return NO_FLAGS;
  const { actsLikeSh } = starts2;
  return (options) => isBashOptions(options) ? {
    ...options,
    posix: actsLikeSh === true || options.posix === true ? true : null
  } : options;
}
var ZSHENV_PATHS = [
  "/etc/zshenv",
  "/etc/zsh/zshenv",
  "/opt/homebrew/etc/zshenv",
  "/usr/local/etc/zshenv"
];
function readsAtStart(start, flags, shell) {
  const { starts: starts2 } = flags;
  const { login, interactive } = starts2;
  if (shell === "login" || login === null || interactive === null)
    return UNKNOWN_FILES;
  const options = flagged(startOptions(starts2.variant, start.environment), flags.options);
  const notFollowed = fixedFile({ kind: "not-followed" });
  const files = (...each) => ({
    kind: "files",
    files: each
  });
  const profiles = (noprofile, ...names) => login && !noprofile ? [fixedFile(first("/etc/profile")), homeFile(...names)] : [];
  const unprivileged = (file) => {
    if (options.privileged === false)
      return [file];
    if (options.privileged)
      return [];
    return [namedUnknown(file)];
  };
  switch (starts2.variant) {
    case "zsh": {
      if (flags.emulation === null)
        return UNKNOWN_FILES;
      if (flags.emulation === "sh" || flags.emulation === "ksh")
        return login || interactive ? files(notFollowed) : NO_FILES;
      const zshenv = fixedFile({ kind: "build", paths: ZSHENV_PATHS });
      return files(zshenv, ...unprivileged(zdotFile(givesNoHome(start.environment))), ...login || interactive ? [notFollowed] : []);
    }
    case "posix":
      if (starts2.actsLikeSh !== true)
        return UNKNOWN_FILES;
      return files(...profiles(starts2.noprofile, ".profile"), ...interactive ? unprivileged(variableFile("ENV", "unknown")) : []);
    case "bash":
      break;
  }
  const posix = isBashOptions(options) ? options.posix : null;
  if (starts2.actsLikeSh === null)
    return UNKNOWN_FILES;
  if (starts2.actsLikeSh) {
    if (posix === null && login)
      return UNKNOWN_FILES;
    return files(...posix === false ? profiles(starts2.noprofile, ".profile") : [], ...interactive ? unprivileged(variableFile("ENV", "home")) : []);
  }
  if (posix === null) {
    if (login || interactive)
      return UNKNOWN_FILES;
    return files(...unprivileged(namedUnknown(variableFile("BASH_ENV", "home"))));
  }
  if (posix)
    return interactive ? files(...unprivileged(variableFile("ENV", "home"))) : NO_FILES;
  const { rcfile } = starts2;
  let rc = homeFile(".bashrc");
  if (rcfile === null)
    rc = fixedFile(first(null));
  else if (rcfile !== void 0)
    rc = (at) => {
      const path = tildeHome(at, rcfile);
      return first(path === null ? null : fromFolder(at.cwd, path));
    };
  return files(...profiles(starts2.noprofile, ".bash_profile", ".bash_login", ".profile"), ...interactive && !login && !starts2.norc ? [
    fixedFile({
      kind: "maybe-build",
      paths: ["/etc/bash.bashrc", "/etc/bashrc"]
    }),
    rc
  ] : [], ...interactive ? [] : unprivileged(variableFile("BASH_ENV", "home")));
}

// ../../../../node_modules/@zukhruf/shell/dist/shell-line.js
var bridge = {
  line: () => {
    throw new Error("shell: the ShellLine class has not loaded");
  }
};
function parsedLine(parser, text, variant, file) {
  return bridge.line(parser, text, variant, file);
}
var ShellLine = class _ShellLine {
  /** The line as the host gave it. */
  text;
  /** The language the line was parsed in. */
  variant;
  /**
   * mvdan/sh's tree of the line, through sh-syntax, as bash reads it: mvdan/sh reads
   * `f() { :; } && next` as a declaration whose body is `{ :; } && next`, and the tree
   * holds the `&&` list with the declaration as its first statement.
   */
  file;
  // Parses each script that the walk reads.
  #parser;
  static {
    bridge.line = (parser, text, variant, file) => new _ShellLine(parser, text, variant, file);
  }
  constructor(parser, text, variant, file) {
    this.#parser = parser;
    this.text = text;
    this.variant = variant;
    this.file = file;
  }
  /**
   * Yields each script and each simple command in the order the shell runs
   * them, and each script it runs that the walk does not read. A nested script
   * is parsed by the parser of the line; one not in its variant throws
   * `ShellSyntaxError` at the item where the walk meets it. `break` stops the
   * walk: no later script is parsed. The walk is asynchronous only to load npm's
   * option parser on the first npm or npx it reads (ADR 0013).
   */
  async *walk(start) {
    using steps = walkLine(this.#parser, this.file, this.text, this.variant, start);
    for (let step = steps.next(); !step.done; ) {
      if (step.value.kind === "npm-load")
        step = steps.next(await loadNpm());
      else {
        yield step.value;
        step = steps.next();
      }
    }
  }
};

// ../../../../node_modules/@zukhruf/shell/dist/shell-parser.js
import { readFile as readFile2 } from "node:fs/promises";
import { fileURLToPath } from "node:url";
var LANGUAGES = {
  bash: LangVariant.LangBash,
  posix: LangVariant.LangPOSIX,
  zsh: LangVariant.LangZsh
};
var PLACE = /^(\d+):(\d+): (.*)$/s;
function syntaxError(text, variant, error) {
  if (error instanceof ParseError && error.pos)
    return new ShellSyntaxError({
      text,
      variant,
      line: error.pos.line,
      column: error.pos.column + 1,
      reason: error.text
    }, { cause: error });
  const place = PLACE.exec(error.message);
  if (place === null || !(error instanceof ParseError) && error.code !== ErrorCode.Language)
    return null;
  return new ShellSyntaxError({
    text,
    variant,
    line: Number(place[1]),
    column: Number(place[2]),
    reason: nth(place, 3)
  }, { cause: error });
}
function swallows(stmt) {
  return stmt?.cmd?.type === "FuncDecl" && stmt.cmd.body?.cmd?.type === "BinaryCmd";
}
var piped = (cmd) => cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll;
function holdsSwallow(stmt) {
  return swallows(stmt) || stmt?.cmd?.type === "BinaryCmd" && (holdsSwallow(stmt.cmd.x) || holdsSwallow(stmt.cmd.y));
}
function declaredFirst(stmt, declaration) {
  const { cmd } = stmt;
  if (cmd?.type === "BinaryCmd" && cmd.x !== null)
    return { ...stmt, cmd: { ...cmd, x: declaredFirst(cmd.x, declaration) } };
  return {
    ...stmt,
    cmd: { ...declaration, body: stmt },
    redirs: [],
    negated: false,
    background: false,
    coprocess: false,
    disown: false
  };
}
function pipeline(stmt) {
  const { cmd } = stmt;
  if (cmd?.type === "BinaryCmd" && piped(cmd) && cmd.y !== null) {
    const right = pipeline(cmd.y);
    return {
      stmt: { ...stmt, cmd: { ...cmd, y: right.stmt } },
      rest: right.rest
    };
  }
  if (!swallows(stmt))
    return { stmt, rest: [] };
  const [first2, ...rest] = andOr2(stmt.cmd.body);
  return {
    stmt: { ...declaredFirst(first2, stmt.cmd), negated: stmt.negated },
    rest
  };
}
function andOr2(stmt) {
  const { cmd } = stmt;
  if (cmd?.type === "BinaryCmd" && !piped(cmd) && cmd.x !== null && cmd.y !== null) {
    const right = pipeline(cmd.y);
    return [...andOr2(cmd.x), { by: cmd, stmt: right.stmt }, ...right.rest];
  }
  const first2 = pipeline(stmt);
  return [first2.stmt, ...first2.rest];
}
function declarationsFirst(file) {
  walk(file, (node) => {
    if (node.type !== "Stmt" || !holdsSwallow(node))
      return;
    const [first2, ...links] = andOr2({
      ...node,
      redirs: [],
      background: false,
      coprocess: false,
      disown: false
    });
    const list = links.reduce((x, { by, stmt: y }) => ({
      ...x,
      cmd: { ...by, x, y, start: x.start, end: y.end },
      start: x.start,
      end: y.end,
      redirs: [],
      negated: false
    }), first2);
    node.cmd = list.cmd;
    node.negated = list.negated;
  });
}
var ShellParser = class _ShellParser {
  #module;
  // The runtime of the next parse: the one the last parse ran on, or a new one.
  #next;
  /**
   * Starts a Go runtime from `module`, sh-syntax's `main.wasm` compiled, as
   * `WebAssembly.compile(bytes)` gives it. A module that is not that program
   * throws here.
   */
  constructor(module) {
    this.#module = module;
    const first2 = getProcessor(module);
    this.#next = () => first2;
  }
  /**
   * A parser from the `main.wasm` of the sh-syntax installed beside this package, read
   * from the disk and compiled, as esbuild-wasm's `initialize()` and web-tree-sitter's
   * `Parser.init()` find their wasm by default. A bundle that ships no
   * `node_modules/sh-syntax` gives its own module to the constructor (ADR 0007).
   */
  static async load() {
    return new _ShellParser(await WebAssembly.compile(await readFile2(fileURLToPath(import.meta.resolve("sh-syntax/main.wasm")))));
  }
  /**
   * Parses `text` in `variant` with mvdan/sh. A text not in the variant throws
   * `ShellSyntaxError`; any other failure of the parser propagates unchanged
   * (ADR 0005), and the next parse starts a new Go runtime from the same
   * module.
   */
  parse(text, variant) {
    const processor = this.#next();
    this.#next = () => processor;
    let file;
    try {
      file = processor(text, { variant: LANGUAGES[variant] });
    } catch (error) {
      if (!(error instanceof ParseError || error instanceof ShSyntaxError)) {
        this.#next = () => getProcessor(this.#module);
        throw error;
      }
      throw syntaxError(text, variant, error) ?? error;
    }
    declarationsFirst(file);
    return parsedLine(this, text, variant, file);
  }
};

export {
  ShellSyntaxError,
  ShellLine,
  ShellParser
};
