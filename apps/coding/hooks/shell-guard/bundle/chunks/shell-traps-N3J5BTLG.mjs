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
  walk,
  wasm
} from "./chunk-GQMVU53T.mjs";
import "./chunk-JFBSJDY3.mjs";

// shell-traps.ts
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join as join2, resolve as resolve3 } from "node:path";
import { parseArgs } from "node:util";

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
    import("./lib-W3IAQBQN.mjs"),
    import("./definitions-SNBVEX3I.mjs"),
    import("./type-defs-GZG47H5B.mjs"),
    import("./nopt-LZGYYW5C.mjs")
  ]);
  const { definitions, nerfDarts } = npmDefinitions;
  return {
    nopt,
    definitions,
    nerfDarts,
    shorthands: Object.assign(/* @__PURE__ */ Object.create(null), npmDefinitions.shorthands),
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
  const base = key.split(":").at(-1);
  return !Object.hasOwn(npm.definitions, base) && !npm.nerfDarts.includes(base);
}
var PROGRAM_KEYS = ["script-shell", "node-options", "editor"];
var UNKNOWN = "\0";
function npmExec(npm, runs3, words) {
  const { args, origins } = runs3 === "npx" ? npxArgv(npm, words) : { args: [...words], origins: words.map((_, i) => i) };
  const unknown = (option) => ({ kind: "unknown-option", option });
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
  if (command3 === void 0 || !command3.startsWith(UNKNOWN) && !EXEC.has(command3))
    return null;
  const positional = [];
  let left = 0;
  for (let i = 0; i < args.length; i += 1) {
    const read2 = args[i];
    const open = parse(npm, [...args.slice(0, i), "-y"]).argv.remain.length === left;
    const remain = parse(npm, args.slice(0, i + 1)).argv.remain;
    if (remain.length > left) {
      const origin = origins[i];
      if (remain.at(-1) !== read2 || origin !== null && origin !== void 0 && words[origin] !== read2)
        return unknown((words[origin ?? -1] ?? read2).split("=")[0]);
      positional.push(i);
    }
    left = remain.length;
    const value = read2.startsWith(UNKNOWN) ? read2 : read2.slice(read2.indexOf(`=${UNKNOWN}`) + 1);
    if (value.startsWith(UNKNOWN) && open && positional.indexOf(i) !== 1 && parsed["call"] !== value)
      return unknown(read2.replace(UNKNOWN, ""));
  }
  if (parsed["versions"] || parsed["version"] || parsed["usage"])
    return null;
  const program2 = PROGRAM_KEYS.find((name) => parsed[name] !== void 0);
  if (program2 !== void 0)
    return unknown(`--${program2}`);
  const nodeGyp = parsed["node-gyp"] !== void 0;
  const call2 = parsed["call"];
  if (typeof call2 === "string" && call2 !== "") {
    if (rest.length > 0)
      return call2.startsWith(UNKNOWN) ? unknown("--call") : null;
    return nodeGyp ? unknown("--node-gyp") : { kind: "call", script: call2 };
  }
  if (rest.length === 0)
    return nodeGyp ? unknown("--node-gyp") : { kind: "stdin" };
  return {
    kind: "command",
    words: positional.slice(1).map((i) => origins[i]),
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
    const arg = args[i];
    if (arg === "--")
      break;
    if (!arg.startsWith("-")) {
      args.splice(i, 0, "--");
      origins.splice(i, 0, null);
      break;
    }
    const [key = "", ...v] = arg.replace(/^-+/, "").split("=");
    if (key === "p")
      args[i] = ["--package", ...v].join("=");
    else if (key === "shell")
      args[i] = ["--script-shell", ...v].join("=");
    else if (key === "no-install")
      args[i] = "--yes=false";
    else if (Object.hasOwn(npm.shorthands, key) && !REMOVED.has(key)) {
      replace(i, 1, ...npm.shorthands[key], ...v.length > 0 ? [v.join("=")] : []);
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

// ../../../../node_modules/@zukhruf/shell/dist/words.js
var ASSIGNMENT_SHAPE = /^[A-Za-z_]\w*(?:\[[^\]=]*\])?\+?=/;
var SUBSCRIPTED = /^[A-Za-z_]\w*\[/;
function tildes(word, known, role) {
  const { options } = known;
  const { variant } = options;
  if (variant === "mksh" || role === "any")
    return "unknown";
  if (role === "assignment")
    return "colons";
  if (role === "element")
    return variant === "zsh" ? "colons" : "none";
  if (variant === "zsh")
    return options.magicEqualSubst === false ? "none" : "unknown";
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
  if (options.variant !== "zsh" || options.equals === false)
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
var unescapeAnsiC = (text) => text.replaceAll(ANSI_C_ESCAPE, (escape, octal, hex, u4, u8, control, other) => {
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
}).split("\0")[0];
function paramValue(source, part, known) {
  const name = /^\$(?:([A-Za-z_]\w*)|\{([A-Za-z_]\w*)\})$/.exec(nodeText(source, part));
  const key = name?.[1] ?? name?.[2];
  if (key === void 0)
    return null;
  const value = known.variables.value(key);
  if (value !== void 0)
    return value;
  return null;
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
    const value2 = part.type === "ParamExp" ? paramValue(source, part, known) : part.type === "Lit" && /^[A-Za-z_]\w*$/.test(part.value) ? known.variables.value(part.value) ?? null : part.type === "Lit" ? part.value : null;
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
var PATTERN = /[*?]|\[.*\]/s;
var BRACES = /\{[^{}]*(?:,|\.\.)[^{}]*\}/;
var DEFAULT_IFS = " 	\n";
var IFS_WHITESPACE = new Set(DEFAULT_IFS);
function splitOnIfs(value, ifs) {
  const escaped = (chars2) => chars2.map((ch) => String.raw`\u{${ch.codePointAt(0).toString(16)}}`);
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
function wordFields(source, word, known, role) {
  const { variant } = known.options;
  const tilde = tildes(word, known, role);
  const unquoted = word.parts.map((part) => part.type === "Lit" ? part.value.replaceAll(/\\./gs, "_") : "_").join("");
  if (BRACES.test(unquoted) || PATTERN.test(unquoted))
    return null;
  let ifs = DEFAULT_IFS;
  const set = known.variables.value("IFS");
  if (set !== void 0) {
    ifs = variant === "zsh" && set !== DEFAULT_IFS ? null : set;
  }
  const fields = [];
  let field = "";
  let open = false;
  for (const [i, part] of word.parts.entries()) {
    const expands = part.type === "ParamExp" || part.type === "ArithmExp" && !part.unsigned;
    const last = i === word.parts.length - 1;
    const value = partValue(source, part, i, last, known, tilde);
    if (value === null)
      return null;
    if (!expands) {
      field += value;
      open = true;
      continue;
    }
    if (ifs === null || PATTERN.test(value))
      return null;
    if (variant === "zsh" && part.type === "ParamExp") {
      if (/[ \t\n]/.test(value))
        return null;
      field += value;
      if (value !== "")
        open = true;
      continue;
    }
    for (const [k, { piece, hard }] of splitOnIfs(value, ifs).entries()) {
      if (k > 0 && (open || hard)) {
        fields.push(field);
        field = "";
        open = false;
      }
      field += piece;
      if (piece !== "")
        open = true;
    }
  }
  if (open)
    fields.push(field);
  return fields;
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
function toWord(source, node, known, role) {
  const value = wordValue(source, node, known, role);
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
var literalHeredoc = (delimiter) => delimiter !== null && delimiter.parts.some((part) => part.type !== "Lit" || part.value.includes("\\"));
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
function stdinFed(source, stmt, known) {
  let fed = { kind: "none" };
  for (const redirect of stmt.redirs) {
    if (redirect.n !== null && redirect.n.value !== "0")
      continue;
    if ((redirect.op === RedirOperator.Hdoc || redirect.op === RedirOperator.DashHdoc) && redirect.hdoc) {
      if (literalHeredoc(redirect.word)) {
        fed = { kind: "text", text: heredocBody(source, redirect.hdoc) };
        continue;
      }
      const values4 = redirect.hdoc.parts.map((part) => part.type === "Lit" ? unescapeHeredoc(part.value) : part.type === "ParamExp" ? paramValue(source, part, known) : part.type === "ArithmExp" && !part.unsigned ? arithmValue(source, part.x, known)?.toString() ?? null : null);
      fed = values4.every((value) => value !== null) ? { kind: "text", text: values4.join("") } : UNKNOWN2;
    } else if (redirect.op === RedirOperator.WordHdoc && redirect.word) {
      const value = wordValue(source, redirect.word, known, "word");
      fed = value === null ? UNKNOWN2 : { kind: "text", text: `${value}
` };
    } else if (redirect.op === RedirOperator.DplIn)
      fed = redirect.word !== null && nodeText(source, redirect.word) === "-" ? { kind: "none" } : UNKNOWN2;
    else if (STDIN_FROM_FILE.has(redirect.op))
      fed = redirect.word !== null && wordValue(source, redirect.word, known, "word") === "/dev/null" ? { kind: "text", text: "" } : UNKNOWN2;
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
function integers(a, b, variant) {
  if (!DECIMAL.test(a) || !DECIMAL.test(b))
    return null;
  const [x, y] = [BigInt(a), BigInt(b)];
  const bits = variant === "mksh" ? 32 : 64;
  const fits = (n) => n === BigInt.asIntN(bits, n);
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
    const read2 = integers(a, b, variant);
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
var ttyDefault = (options) => options.variant === "zsh" && options.posixBuiltins !== true;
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
var caseless = (options) => options.variant === "bash" && options.nocasematch !== false;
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
      const name = INTEGER_OPERATORS.get(x.op);
      if (name === void 0)
        return null;
      const read2 = integers(a.value, b.value, options.variant);
      return read2 === null ? null : INTEGER.get(name)(...read2);
    }
  }
}

// ../../../../node_modules/@zukhruf/shell/dist/options.js
var isBashOptions = (options) => options.variant === "bash" || options.variant === "posix";
var BASH_FIELDS = [
  "allexport",
  "physical",
  "posix",
  "cdableVars",
  "lastpipe",
  "sourcepath",
  "nocasematch"
];
var ZSH_FIELDS = [
  "allexport",
  "chaseLinks",
  "chaseDots",
  "cdableVars",
  "magicEqualSubst",
  "localOptions",
  "shOptionLetters",
  "rcs",
  "posixBuiltins",
  "pathDirs",
  "equals"
];
var MKSH_FIELDS = ["allexport", "physical"];
var ALL_FIELDS = [
  ...BASH_FIELDS,
  ...ZSH_FIELDS,
  ...MKSH_FIELDS
];
var isBashField = (field) => BASH_FIELDS.some((each) => each === field);
var isZshField = (field) => ZSH_FIELDS.some((each) => each === field);
var isMkshField = (field) => MKSH_FIELDS.some((each) => each === field);
function stateOf(options, field) {
  if (options.variant === "zsh")
    return isZshField(field) ? options[field] : void 0;
  if (options.variant === "mksh")
    return isMkshField(field) ? options[field] : void 0;
  return isBashField(field) ? options[field] : void 0;
}
function write(options, field, state) {
  if (options.variant === "zsh")
    return isZshField(field) ? { ...options, [field]: state } : options;
  if (options.variant === "mksh")
    return isMkshField(field) ? { ...options, [field]: state } : options;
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
  chaseLinks: false,
  chaseDots: false,
  cdableVars: false,
  magicEqualSubst: false,
  localOptions: false,
  shOptionLetters: false,
  rcs: true,
  posixBuiltins: false,
  pathDirs: false,
  equals: true
};
function defaults(variant) {
  if (variant === "zsh")
    return ZSH_DEFAULTS;
  if (variant === "mksh")
    return { variant, allexport: false, physical: false };
  return {
    variant,
    allexport: false,
    physical: false,
    posix: variant === "posix",
    cdableVars: false,
    lastpipe: false,
    sourcepath: true,
    nocasematch: false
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
    physical: turns(shellopts("physical")),
    posix,
    cdableVars: turns(bashopts("cdable_vars")),
    lastpipe: turns(bashopts("lastpipe")),
    nocasematch: turns(bashopts("nocasematch"))
  };
}
function flagged(start, flags) {
  const options = flags(start);
  if (options.variant === "zsh" || options.variant === "mksh")
    return options;
  if (start.variant === "zsh" || start.variant === "mksh")
    return options;
  const keep = (given2, set) => {
    if (given2 === true)
      return true;
    return given2 === null && set !== true ? null : set;
  };
  return {
    ...options,
    allexport: keep(start.allexport, options.allexport),
    physical: keep(start.physical, options.physical),
    posix: keep(start.posix, options.posix),
    cdableVars: keep(start.cdableVars, options.cdableVars),
    lastpipe: keep(start.lastpipe, options.lastpipe),
    nocasematch: keep(start.nocasematch, options.nocasematch),
    sourcepath: options.sourcepath === start.sourcepath ? start.sourcepath : null
  };
}
var given = (value, rest) => value === void 0 ? rest === "unknown" : value.kind === "unknown" || value.kind === "maybe-unset";
var LETTERS = {
  bash: { a: "allexport", P: "physical" },
  posix: { a: "allexport", P: "physical" },
  mksh: { a: "allexport" },
  zsh: {
    a: "allexport",
    w: "chaseLinks",
    T: "cdableVars",
    f: "rcs",
    Q: "pathDirs"
  },
  "zsh-sh": { a: "allexport" }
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
  const field = variant === "mksh" && kind !== "set" ? void 0 : table[name];
  if (field === void 0 || variant === "mksh" && field === "posix")
    return void 0;
  return { field, on: true };
}
var BASH_SET = {
  allexport: "allexport",
  physical: "physical",
  posix: "posix"
};
var BASH_SHOPT = {
  cdable_vars: "cdableVars",
  lastpipe: "lastpipe",
  sourcepath: "sourcepath",
  nocasematch: "nocasematch"
};
var ZSH_NAMES = {
  allexport: "allexport",
  chaselinks: "chaseLinks",
  physical: "chaseLinks",
  shoptionletters: "shOptionLetters",
  chasedots: "chaseDots",
  cdablevars: "cdableVars",
  magicequalsubst: "magicEqualSubst",
  localoptions: "localOptions",
  rcs: "rcs",
  posixbuiltins: "posixBuiltins",
  pathdirs: "pathDirs",
  equals: "equals"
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
    sourcepath: null,
    nocasematch: null
  } : { ...options, allexport: null, physical: null, posix: null };
}
function restored(saved, now) {
  if (isBashOptions(saved) && isBashOptions(now))
    return {
      ...saved,
      cdableVars: now.cdableVars,
      lastpipe: now.lastpipe,
      sourcepath: now.sourcepath,
      nocasematch: now.nocasematch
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
var cdableVars = (options) => options.variant === "mksh" ? false : options.cdableVars;

// ../../../../node_modules/@zukhruf/shell/dist/maintained.js
var START_RULES = [
  "kept",
  "own",
  "dynamic",
  "dropped",
  "unset",
  "exported",
  "given"
];
function maintained(starts2, facts) {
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
  return rows;
}
var BASH_STARTS = {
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
  own: [
    "BASH",
    "BASH_EXECUTION_STRING",
    "BASH_VERSION",
    "EPOCHREALTIME",
    "EPOCHSECONDS",
    "LINENO",
    "OPTERR",
    "OPTIND",
    "SECONDS"
  ],
  dynamic: [
    "BASHPID",
    "BASH_ARGV0",
    "BASH_COMMAND",
    "BASH_MONOSECONDS",
    "BASH_SUBSHELL",
    "COMP_WORDBREAKS",
    "HISTCMD",
    "RANDOM",
    "SRANDOM"
  ],
  dropped: ["BASH_VERSINFO", "PPID"],
  unset: ["PS1", "PS2"],
  // bash starts with OLDPWD exported, unset where its environment gives none (variables.c
  // initialize_shell_variables binds it with att_exported and att_invisible).
  exported: ["PWD", "SHLVL", "OLDPWD"]
};
var BASH_REPLACED = [
  "BASHPID",
  "BASH_COMMAND",
  "BASH_MONOSECONDS",
  "BASH_VERSINFO",
  "EPOCHREALTIME",
  "EPOCHSECONDS",
  "EUID",
  "GROUPS",
  "HISTCMD",
  "LINENO",
  "PPID",
  "RANDOM",
  "SECONDS",
  "SRANDOM",
  "UID",
  "_"
];
var BASH = maintained(BASH_STARTS, {
  replaced: BASH_REPLACED,
  passed: { "forked-program": ["_"], level: ["SHLVL"] }
});
var DASH = maintained({
  kept: ["LINENO", "PATH", "PS1", "PS2", "PS4"],
  own: ["OPTIND", "PPID"],
  exported: ["PWD"],
  given: ["OLDPWD"]
}, { moved: { exported: ["PWD", "OLDPWD"] } });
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
  own: [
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
  ],
  exported: ["PWD", "OLDPWD", "SHLVL", "_", "HOME", "LOGNAME"]
}, {
  // PM_READONLY (ARGC, HISTCMD, LINENO, PPID, TTYIDLE, ZSH_EVAL_CONTEXT, ZSH_SUBSHELL,
  // `_`), and those whose setter computes or refuses (RANDOM and SECONDS seed; UID,
  // EUID, GID, EGID and USERNAME change the user, which fails for one not root). Probed:
  // `export LINENO=7` fails as read-only; `export USERNAME=7` passes the user's name.
  replaced: [
    "ARGC",
    "EGID",
    "EUID",
    "GID",
    "HISTCMD",
    "LINENO",
    "PPID",
    "RANDOM",
    "SECONDS",
    "TTYIDLE",
    "UID",
    "USERNAME",
    "ZSH_EVAL_CONTEXT",
    "ZSH_SUBSHELL",
    "_"
  ],
  passed: { program: ["_"], level: ["SHLVL"] },
  moved: { exported: ["PWD", "OLDPWD"] }
});
var MAINTAINED = {
  bash: [BASH],
  posix: [BASH, DASH],
  zsh: [ZSH],
  mksh: []
};
var replaced = (variant, name) => MAINTAINED[variant].some((rows) => rows.get(name)?.written === "replaced");
function movedExport(variant, name) {
  const shells = MAINTAINED[variant];
  const exports = shells.filter((rows) => rows.get(name)?.moved === "exported").length;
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
    text: a.set !== void 0 && b.set !== void 0 && a.set.text === b.set.text ? a.set.text : null,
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
    case "own":
      return plainVariable(own, givenExport(given2));
    case "dynamic":
      return plainVariable(own, given2 === void 0 ? void 0 : "some");
    case "dropped":
      return plainVariable(own, void 0);
    case "unset":
      return UNSET;
  }
}
function startExports(variant, values4, exports) {
  if (variant === "mksh")
    return;
  const unknown = { kind: "unknown" };
  exports.set("PWD", unknown);
  for (const name of variant === "zsh" ? ["SHLVL", "_"] : ["SHLVL"]) {
    const given2 = exports.get(name);
    const value = variant !== "posix" || given2 !== void 0 && given2.kind !== "maybe-unset" ? unknown : { kind: "maybe-unset" };
    values4.set(name, value);
    exports.set(name, value);
  }
  if (variant !== "zsh")
    return;
  values4.set("OLDPWD", values4.get("PWD"));
  exports.set("OLDPWD", unknown);
  for (const name of ["HOME", "LOGNAME"]) {
    const given2 = exports.get(name);
    if (given2 === void 0 || given2.kind === "maybe-unset") {
      values4.set(name, unknown);
      exports.set(name, unknown);
    }
  }
}
function startScope(cwd, environment, variant) {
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
  const values4 = new Map(exports);
  values4.set("IFS", ifs !== void 0 && variant === "mksh" ? { kind: "unknown" } : { kind: "set", value: DEFAULT_IFS });
  if (ifs !== void 0 && imports)
    exports.set("IFS", ifs);
  const environmentPwd = exports.get("PWD");
  const keeps = environmentPwd === void 0 ? environment.rest === "unset" || unset2.includes("PWD") : environmentPwd.kind === "set" && environmentPwd.value === cwd;
  values4.set("PWD", cwd === null || !keeps ? { kind: "unknown" } : { kind: "set", value: cwd });
  const options = startOptions(variant, environment);
  if (isBashOptions(options) && options.posix !== false && !exports.has("POSIXLY_CORRECT") && (environment.rest === "unset" || unset2.includes("POSIXLY_CORRECT")))
    values4.set("POSIXLY_CORRECT", options.posix === true && variant === "bash" ? { kind: "set", value: "y" } : { kind: "maybe-unset" });
  if (variant === "bash" || variant === "posix")
    for (const mirror of ["SHELLOPTS", "BASHOPTS"])
      values4.set(mirror, variant === "bash" || exports.has(mirror) ? { kind: "unknown" } : { kind: "maybe-unset" });
  if (exports.has("OLDPWD")) {
    values4.set("OLDPWD", { kind: "maybe-unset" });
    exports.set("OLDPWD", { kind: "maybe-unset" });
  }
  startExports(variant, values4, exports);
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
    ...[...values4].filter(([name]) => !starts2.has(name)).map(([name, value]) => {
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
    cwd,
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
    passedIFS: ifs === void 0 || imports ? void 0 : variant === "zsh" ? ifs : { kind: "maybe-unset" }
  };
}
var clone = (scope) => ({
  cwd: scope.cwd,
  variables: scope.variables.clone(),
  aliases: new Map(scope.aliases),
  functions: new Map(scope.functions),
  exportedFunctions: new Map(scope.exportedFunctions),
  exit: new Set(scope.exit),
  locals: scope.locals.map((frame) => ({
    hidden: new Map(frame.hidden),
    unnamed: frame.unnamed,
    restores: frame.restores
  })),
  shadowed: scope.shadowed,
  unaliased: new Map(scope.unaliased),
  unknownAliases: scope.unknownAliases,
  options: scope.options,
  importsAny: scope.importsAny,
  passedIFS: scope.passedIFS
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
var sameFrame = (a, b) => sameRestores(a.restores, b.restores) && sameEach(a.hidden, b.hidden, sameHidden) && (a.unnamed === null || b.unnamed === null ? a.unnamed === b.unnamed : sameEach(a.unnamed, b.unnamed, sameHidden));
var sameTraps = (a, b) => [...a].every((x) => [...b].some((y) => sameTrap(x, y))) && [...b].every((y) => [...a].some((x) => sameTrap(x, y)));
var same = (a, b) => a.cwd === b.cwd && a.variables.same(b.variables) && sameEach(a.aliases, b.aliases, sameAlias) && sameEach(a.functions, b.functions, sameFunction) && sameEach(a.exportedFunctions, b.exportedFunctions, (x, y) => x === y) && sameTraps(a.exit, b.exit) && a.locals.length === b.locals.length && a.locals.every((frame, i) => sameFrame(frame, b.locals[i])) && ("since" in a.shadowed || "since" in b.shadowed ? "since" in a.shadowed && "since" in b.shadowed && sameReady(a.shadowed.since, b.shadowed.since) : sameSet(a.shadowed, b.shadowed)) && sameEach(a.unaliased, b.unaliased, sameReady) && (a.unknownAliases === null || b.unknownAliases === null ? a.unknownAliases === b.unknownAliases : sameReady(a.unknownAliases, b.unknownAliases)) && sameOptions(a.options, b.options) && a.importsAny === b.importsAny && samePassed(a.passedIFS, b.passedIFS);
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
    restores: joinRestores(a.restores, b?.restores ?? null)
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
  return x === void 0 || y === void 0 || sameDeclaration(x.declaration, y.declaration) ? { kind: "maybe", declaration: declared.declaration } : { kind: "unknown", paths };
}
function join(a, b) {
  if (a === void 0)
    return b;
  if (b === void 0)
    return a;
  return {
    cwd: a.cwd === b.cwd ? a.cwd : null,
    variables: a.variables.join(b.variables),
    aliases: joinEach(a.aliases, b.aliases, sameAlias, (x, y) => x === void 0 || y === void 0 ? x ?? y : {
      text: x.text === y.text ? x.text : null,
      ready: joinReady(x.ready, y.ready)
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
    passedIFS: samePassed(a.passedIFS, b.passedIFS) ? a.passedIFS : { kind: "maybe-unset" }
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
  ...scope.locals.toReversed().flatMap((frame) => frame.hidden.has(name) ? [{ held: frame.hidden.get(name), maybe: false }] : frame.unnamed === null ? [] : [{ held: frame.unnamed.get(name) ?? UNSET, maybe: true }])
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
  const names = new Set(shells.flatMap((rows) => [...rows].flatMap(([name, row]) => row.passed === "scope" ? [] : [name])));
  for (const name of names) {
    const scoped = variables.get(name);
    const value = shells.map((rows) => {
      switch (rows.get(name)?.passed ?? "scope") {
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
function target(scope, name) {
  const seen = /* @__PURE__ */ new Set();
  let at = name;
  for (let named2 = scope.variables.get(at).nameref; named2 !== void 0; named2 = scope.variables.get(at).nameref) {
    if (named2 === null || seen.has(at))
      return null;
    seen.add(at);
    at = named2;
  }
  return at;
}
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
  const element = /^([A-Za-z_]\w*)\[(.*)\]$/s.exec(word ?? "");
  return element === null ? null : { name: element[1], index: element[2] };
}
var NAME_DEPTH = 16;
function holdsNoWrite(scope, text, depth = 0) {
  const value = text.trim();
  if (value === "" || /^(?:0[Xx][\dA-Fa-f]+|\d+(?:#[\w@]+)?)$/.test(value))
    return true;
  if (!/^[A-Za-z_]\w*$/.test(value) || depth === NAME_DEPTH)
    return false;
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
function assignElements(scope, name, values4, how) {
  const variable = target(scope, name);
  if (variable === null) {
    forgetAll(scope);
    return;
  }
  markWritten(scope, variable);
  writeElements(scope, variable, values4.map((value) => writtenValue(scope, variable, value, void 0, false)), how);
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
function globally(scope, names, unnamed, clause) {
  if (unnamed)
    for (const frame of scope.locals)
      for (const name of frame.hidden.keys())
        frame.hidden.set(name, null);
  const moved2 = names.flatMap((name) => {
    const frame = scope.locals.find((call2) => call2.hidden.has(name));
    if (frame === void 0)
      return [];
    const local = scope.variables.get(name);
    reveal(scope, name, frame.hidden.get(name));
    return [{ name, frame, local }];
  });
  clause();
  for (const { name, frame, local } of moved2) {
    frame.hidden.set(name, scope.variables.get(name));
    reveal(scope, name, local);
  }
  if (scope.locals.some((frame) => frame.unnamed !== null)) {
    for (const name of names)
      if (!moved2.some((global) => global.name === name))
        scope.variables.update(name, (variable) => withText(variable, null));
  }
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
  const assignment = /^([A-Za-z_]\w*)=/.exec(head.value);
  if (assignment === null) {
    if (tail.length === 0 && /^[A-Za-z_]\w*$/.test(head.value))
      return { ...arg, naked: true, name: head, value: null };
    return { ...arg, naked: true, name: null, value: word };
  }
  const name = assignment[1];
  const after = name.length + 1;
  const parts = head.value.length === after ? tail : [litFrom(head, after, head.value.slice(after)), ...tail];
  return {
    ...arg,
    naked: false,
    name: litFrom(head, 0, name),
    value: parts.length === 0 ? null : { type: "Word", start: parts[0].start, end: word.end, parts }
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
    globally(scope, declNames(cmd, written), written === null, () => declareVariables(walker, cmd, scope, written));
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
        name: assignment[1],
        value: assignment[3],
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
  if (!/^[A-Za-z_]\w*$/.test(name))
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
      nameref: named2 !== null && /^[A-Za-z_]\w*$/.test(named2) ? named2 : null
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
function oldFolder(shell2) {
  const { variant } = shell2.options;
  if (variant === "zsh" || variant === "posix")
    return logical(shell2);
  if (variant === "mksh")
    return null;
  const { set } = shell2.variables.get("PWD");
  return set?.paths === "all" ? set.text : null;
}
var unknownMove = (shell2) => ({
  kind: "moves",
  folder: null,
  pwd: null,
  oldpwd: oldFolder(shell2)
});
function mayHold(variables, name) {
  const { set } = variables.get(name);
  if (set === void 0)
    return !variables.surelyUnset(name);
  if (set.elements !== void 0)
    return set.elements === null || set.elements.length > 0;
  return set.text !== "";
}
function mayLookElsewhere(shell2) {
  if (cdableVars(shell2.options) !== false)
    return true;
  return mayHold(shell2.variables, "CDPATH") || shell2.options.variant === "zsh" && mayHold(shell2.variables, "cdpath");
}
function cdOptions(shell2, words) {
  const { variant } = shell2.options;
  let letters = null;
  if (variant === "zsh")
    letters = /^-[qsLP]+$/;
  else if (variant === "mksh")
    letters = /^-[LP]+$/;
  const chased = chases(shell2.options);
  let physical = chased.links;
  let flag;
  const read2 = () => {
    if (shell2.options.variant !== "zsh")
      return { links: physical, dots: physical };
    if (flag === "P")
      return { links: true, dots: true };
    if (flag === "L")
      return { links: false, dots: shell2.options.chaseDots };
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
        if (flag === void 0)
          flag = "L";
      } else if (letters === null && letter !== "e")
        return "fails";
    }
  }
  return { ...read2(), operands: [] };
}
function cd(shell2, words) {
  const read2 = cdOptions(shell2, words);
  if (read2 === "fails")
    return STAYS;
  if (read2 === "unknown")
    return unknownMove(shell2);
  const { operands: operands2 } = read2;
  const { variant } = shell2.options;
  if (variant === "bash" && operands2.length > 1)
    return STAYS;
  if (!isBashOptions(shell2.options)) {
    if (operands2.length > 2)
      return STAYS;
    if (operands2.length === 2)
      return unknownMove(shell2);
  }
  const [operand] = operands2;
  if (operand === void 0)
    return home(shell2, read2);
  if (operand === null || operand === "-" || /^[+-]\d+$/.test(operand))
    return unknownMove(shell2);
  if (operand === "")
    return variant === "bash" ? STAYS : to(shell2, ".", read2);
  return to(shell2, operand, read2);
}
function home(shell2, resolving) {
  const { set } = shell2.variables.get("HOME");
  if (shell2.variables.surelyUnset("HOME"))
    return shell2.options.variant === "mksh" ? unknownMove(shell2) : STAYS;
  if (set?.paths !== "all" || set.text === null)
    return unknownMove(shell2);
  return to(shell2, set.text === "" ? "." : set.text, resolving);
}
function to(shell2, operand, { links, dots }) {
  const absolute = isAbsolute(operand);
  const parts = operand.split("/");
  const [first2] = parts;
  if (!absolute && first2 !== "." && first2 !== ".." && mayLookElsewhere(shell2))
    return unknownMove(shell2);
  const at = parts.indexOf("..");
  const dotDot = at !== -1;
  if (dots !== false && dotDot)
    return unknownMove(shell2);
  if (dotDot && parts.slice(at).some((part) => part !== ".." && part !== "." && part !== ""))
    return unknownMove(shell2);
  let base = shell2.cwd;
  if (absolute)
    base = "/";
  else if (dotDot)
    base = logical(shell2);
  if (base === null)
    return unknownMove(shell2);
  const folder = resolve(base, operand);
  const named2 = absolute || dotDot || logical(shell2) !== null;
  const { variant } = shell2.options;
  let text = folder;
  if (/^\/\/(?!\/)/.test(operand) && variant !== "zsh")
    text = variant === "mksh" ? null : `/${folder}`;
  return {
    kind: "moves",
    folder,
    pwd: links !== false || !named2 ? null : text,
    oldpwd: oldFolder(shell2)
  };
}
function pushd(shell2, words) {
  const { variant } = shell2.options;
  if (variant === "zsh") {
    const read2 = cdOptions(shell2, words);
    return typeof read2 !== "string" && read2.operands.length === 1 ? cd(shell2, words) : unknownMove(shell2);
  }
  if (variant === "mksh" || words.includes(null))
    return unknownMove(shell2);
  const end = words.findIndex((word) => word === "--" || !/^-./.test(word));
  const flags = end === -1 ? words : words.slice(0, end);
  if (flags.includes("-n"))
    return STAYS;
  const operands2 = end === -1 ? [] : words.slice(words[end] === "--" ? end + 1 : end);
  const [operand] = operands2;
  return operands2.length === 1 && typeof operand === "string" && (words[end] === "--" || !/^[+-]/.test(operand)) ? cd(shell2, ["--", operand]) : unknownMove(shell2);
}
function popd(shell2, words) {
  return isBashOptions(shell2.options) && words.includes("-n") ? STAYS : unknownMove(shell2);
}

// ../../../../node_modules/@zukhruf/shell/dist/getopt.js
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
function readOptions(grammar, words, from) {
  const options = [];
  const operands2 = [];
  const startsOption = grammar.plus === true ? /^[-+]/ : /^-/;
  let j = from;
  for (; j < words.length; j += 1) {
    const word = unquote(words[j].written);
    if (word === "--") {
      j += 1;
      break;
    }
    const start = j;
    const value = (cut, next2) => cut < word.length ? words[start].value?.slice(cut) ?? null : next2 ? words[j += 1]?.value ?? null : null;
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
      const name = word.slice(2).split("=")[0];
      const option = grammar.long.find((long) => long.name === name);
      const attached = word.includes("=");
      if (option === void 0 || option.arg === "none" && attached)
        return { kind: "unknown-option", option: `--${name}` };
      const given2 = option.arg === "none" ? null : value(attached ? name.length + 3 : word.length, option.arg === "required");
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
      const letter = word[k];
      const arg = arguments_(grammar.short, letter);
      if (arg === void 0)
        return { kind: "unknown-option", option: `-${letter}` };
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
      const given2 = arg === "unless-option" && k + 1 === word.length && startsOption.test(words[j + 1]?.value ?? "-") ? null : value(k + 1, arg !== "optional");
      options.push({ ...option, value: given2, next: j + 1 });
      break;
    }
  }
  return { kind: "options", options, operands: operands2, at: j };
}

// ../../../../node_modules/@zukhruf/shell/dist/option-commands.js
function read(grammar, words) {
  const tokens = words.map((value) => ({ written: value ?? "", value }));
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
      if (option.name === "-a")
        changed = setLetter(changed, "a", on);
      continue;
    }
    if (option.value === null) {
      if (words[option.at + 1] === void 0)
        continue;
      return forgetNamed(changed, "set");
    }
    if (!DASH_SET_NAMES.has(option.value))
      return "refused";
    if (option.value === "allexport")
      changed = setLetter(changed, "a", on);
  }
  return changed;
}
function setCommand(options, words) {
  if (options.variant === "zsh")
    return zshSet(options, words);
  if (options.variant === "mksh")
    return mkshSet(options, words);
  const bash = bashSet(options, words);
  if (options.variant === "bash")
    return bash === "refused" ? options : bash;
  const dash = dashSet(options, words);
  if (bash === "refused")
    return dash === "refused" ? options : dash;
  return bash;
}
function mkshSet(options, words) {
  let changed = options;
  for (let at = 1; at < words.length; at += 1) {
    const word = words[at];
    if (word === null)
      return forgetOptions(changed);
    if (word === void 0 || !/^[-+][^-+]/.test(word))
      break;
    const on = word.startsWith("-");
    for (const letter of word.slice(1)) {
      changed = setLetter(changed, letter, on);
      if (letter !== "o")
        continue;
      at += 1;
      const name = words[at];
      if (name !== void 0)
        changed = setNamed(changed, name, on);
    }
  }
  return changed;
}
var SHOPT = { short: "psuoq", long: [], permute: false };
function shoptCommand(options, words) {
  if (options.variant === "zsh" || options.variant === "mksh")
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
var ZSH_SETOPT = {
  short: `${ZSH_LETTERS.replace("m", "")}o:m`,
  long: [],
  permute: false,
  plus: true
};
function setoptCommand(options, words, setopt) {
  const flags = read(ZSH_SETOPT, words);
  if (flags === "unknown" || flags.kind === "unknown-option")
    return forgetOptions(options);
  let changed = options;
  let patterns = false;
  for (const option of flags.options) {
    if (option.name === "-m")
      patterns = true;
    else
      changed = zshOption(changed, option, option.sign === "-" === setopt, words);
  }
  for (const name of words.slice(flags.at))
    changed = patterns ? forgetOptions(changed) : setNamed(changed, name, setopt);
  return changed;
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
  const tokens = words.map((value) => ({ written: value ?? "", value }));
  const texts2 = /* @__PURE__ */ new Map();
  for (let from = 1; from < words.length; from += 1) {
    const read2 = readOptions(EMULATE_OPTIONS, tokens, from);
    if (read2.kind !== "options")
      continue;
    for (const option of read2.options)
      if (option.name === "-c" && option.next <= words.length)
        texts2.set(option.at, option.value);
  }
  const [first2, ...more] = texts2.values();
  return first2 === void 0 ? { kind: "sets", options: forgotten } : { kind: "may-run", options: forgotten, texts: [first2, ...more] };
}
function emulateCommand(options, words) {
  const sets = (after2) => ({
    kind: "sets",
    options: after2
  });
  const flags = read(EMULATE_FLAGS, words);
  if (flags === "unknown")
    return laterCommands(options, words);
  if (flags.kind === "unknown-option")
    return sets(options);
  const mode = words[flags.at];
  const has = (flag) => flags.options.some(({ name }) => name === flag);
  if (mode === void 0 || has("-l"))
    return sets(options);
  if (mode === null)
    return laterCommands(options, words);
  const after = words.slice(flags.at);
  const rest = read(EMULATE_OPTIONS, after);
  if (rest === "unknown")
    return laterCommands(options, words);
  if (rest.kind === "unknown-option")
    return sets(forgetOptions(options));
  if (rest.at < after.length)
    return sets(forgetOptions(options));
  const live = options.shOptionLetters;
  let emulated = {
    ...ZSH_DEFAULTS,
    localOptions: has("-L") || mode === "ksh",
    shOptionLetters: mode === "sh" || mode === "ksh",
    posixBuiltins: mode === "sh" || mode === "ksh",
    equals: mode === "zsh",
    // Without -R emulate changes only the options of portability, not rcs; with -R it
    // resets the rest too, which the walk has not probed for rcs.
    rcs: has("-R") ? null : options.rcs
  };
  const named2 = ["sh", "ksh", "csh", "zsh"].includes(mode);
  let unknown = false;
  for (const option of rest.options) {
    if (option.name === "-c")
      continue;
    const on = option.sign === "-";
    if (option.name === "-o") {
      const changed2 = zshOption(emulated, option, on, after);
      if (changed2.variant === "zsh")
        emulated = changed2;
      continue;
    }
    const letter = option.name.slice(1);
    const zsh = EMULATE_ZSH_LETTERS.includes(letter);
    const ksh = EMULATE_KSH_LETTERS.includes(letter);
    const takes = live === null ? zsh === ksh ? zsh : null : live ? ksh : zsh;
    if (takes === false)
      return sets(options);
    if (takes === null)
      unknown = true;
    const changed = setLetter({ ...emulated, shOptionLetters: live }, letter, on);
    if (changed.variant === "zsh")
      emulated = { ...changed, shOptionLetters: emulated.shOptionLetters };
  }
  const command3 = rest.options.find(({ name }) => name === "-c");
  if (command3 !== void 0)
    return {
      kind: "runs",
      options: unknown || !named2 ? forgetOptions(emulated) : emulated,
      text: unknown ? null : command3.value
    };
  return sets(unknown || !named2 ? forgetOptions(options) : emulated);
}
function starts(variant, shell2, privileged, bash) {
  switch (variant) {
    case "bash":
      return { variant, ...shell2, privileged, ...bash };
    case "posix":
      return { variant, ...shell2, privileged, noprofile: bash.noprofile };
    case "zsh":
      return { variant, ...shell2, privileged };
    case "mksh":
      return { variant, ...shell2 };
  }
}
var BASH_VALUE_OPTIONS = /* @__PURE__ */ new Set([
  "--rcfile",
  "--init-file"
]);
function shellFlags(variant, words) {
  const changes = [];
  let runsString = false;
  let readsStdin = false;
  let unknown = false;
  let login = false;
  let interactive = false;
  let privileged = false;
  let noprofile = false;
  let norc = false;
  let rcfile;
  let operand;
  let emulation = "zsh";
  let i = 1;
  const named2 = (name, on) => {
    if (name === void 0)
      return;
    const zshOn = on && variant === "zsh";
    if (name === null) {
      privileged = null;
      if (zshOn) {
        login = null;
        interactive = null;
      }
      return;
    }
    const plain = name.toLowerCase().replaceAll("_", "");
    if (plain === "privileged")
      privileged = on;
    if (zshOn && plain === "login")
      login = true;
    if (zshOn && plain === "interactive")
      interactive = true;
  };
  if (variant === "zsh" && words[1] === "--emulate") {
    const mode = words[2];
    emulation = mode ?? null;
    changes.push((options) => options.variant === "zsh" ? emulateCommand(options, ["emulate", mode ?? null]).options : options);
    i = 3;
  }
  for (; i < words.length; i += 1) {
    const word = words[i];
    if (word === null || word === void 0) {
      if (runsString || word === void 0) {
        operand = i;
        break;
      }
      unknown = true;
      login = null;
      interactive = null;
      privileged = null;
      readsStdin = true;
      emulation = null;
      changes.push(forgetOptions);
      continue;
    }
    if (word === "--" || word === "-") {
      operand = i + 1;
      break;
    }
    if (BASH_VALUE_OPTIONS.has(word)) {
      if (variant === "bash")
        rcfile = words[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (/^(?:--|\+-)[A-Za-z]/.test(word)) {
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
      const letter = word[k + 1];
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
        if (letter === "p")
          privileged = on;
        changes.push((options) => setLetter(options, letter, on));
      }
    }
    i += taken;
  }
  return {
    runsString,
    readsStdin,
    operand,
    emulation,
    unknown,
    starts: starts(variant, { login, interactive }, privileged, {
      noprofile,
      norc,
      rcfile
    }),
    options: (start) => changes.reduce((options, change) => change(options), start)
  };
}
function arraySet(variant, words) {
  if (variant !== "zsh" && variant !== "mksh")
    return null;
  let array = null;
  let sorted = false;
  let at = 1;
  for (; at < words.length; at += 1) {
    const word = words[at] ?? null;
    if (array !== null && variant === "zsh")
      break;
    if (word === null)
      return "unknown";
    if (word === "--" && variant === "mksh") {
      at += 1;
      break;
    }
    if (!/^[-+]./.test(word))
      break;
    for (let i = 1; i < word.length; i += 1) {
      const letter = word[i];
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
  const values4 = words.slice(at);
  return {
    name: array.name,
    how: array.how,
    values: sorted ? values4.map(() => null) : values4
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
  forgetAll(scope);
  for (const [name, alias] of scope.aliases)
    scope.aliases.set(name, { text: null, ready: joinReady(alias.ready, now) });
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
  for (const name of scope.functions.keys())
    scope.functions.set(name, { kind: "unknown", paths: "some" });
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
var baseName = (path) => path.split("/").at(-1);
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
    short: "rcF:",
    long: [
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
    command(ENV, {
      ...GNU,
      "-C": "folder",
      "-S": "split",
      "-i": "clear-environment",
      "-": "clear-environment",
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
    }, { kind: "assignments", pattern: /^[^=]+=/ })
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
  [
    "pnpm",
    {
      kind: "subcommands",
      // pnpm's options before its subcommand.
      grammar: {
        short: "rwC:F:",
        long: [
          { name: "recursive", arg: "none", alias: "r" },
          { name: "workspace-root", arg: "none", alias: "w" },
          { name: "dir", arg: "required", alias: "C" },
          { name: "filter", arg: "required", alias: "F" }
        ],
        permute: false
      },
      // -r, -w and --filter run the subcommand in the folder of each package they select.
      meanings: {
        "-C": "folder",
        "-r": "unknown-folder",
        "-w": "unknown-folder",
        "-F": "unknown-folder"
      },
      subcommands: /* @__PURE__ */ new Map([
        ["exec", PNPM_EXEC],
        ["dlx", PNPM_DLX]
      ])
    }
  ],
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
function unwrap(wrapper, words, from, source) {
  return wrapper.kind === "subcommands" ? unwrapSubcommand(wrapper, words, from, source).next : commandOptions(wrapper, words, from, source);
}
function npmRunner(npm, { runs: runs3 }, words, from) {
  const given2 = words.slice(from);
  const texts2 = [];
  for (const { value, written } of given2) {
    const text = unquote(written);
    if (value !== null)
      texts2.push(value);
    else if (!text.startsWith("-"))
      texts2.push(`${UNKNOWN}${text}`);
    else if (/^--?[\w.:@/-]+=/.test(text)) {
      const at = text.indexOf("=") + 1;
      texts2.push(`${text.slice(0, at)}${UNKNOWN}${text.slice(at)}`);
    } else
      return { kind: "unknown-option", option: text };
  }
  const exec = npmExec(npm, runs3, texts2);
  if (exec === null)
    return null;
  if (exec.kind === "unknown-option")
    return exec;
  const folders = [null];
  if (exec.kind === "stdin")
    return { kind: "stdin", folders };
  if (exec.kind === "call")
    return {
      kind: "call",
      script: exec.script.includes(UNKNOWN) ? null : exec.script,
      folders
    };
  const command3 = new Set(exec.words);
  const own = given2.filter((_, i) => !command3.has(i));
  return {
    kind: "reordered",
    at: from + own.length,
    folders,
    words: [
      ...words.slice(0, from),
      ...own,
      ...exec.words.map((i) => given2[i])
    ],
    // npm exports a key its command line gives as npm_config_* (@npmcli/config
    // set-envs.js).
    edits: exec.nodeGyp ? [{ kind: "vary", names: ["npm_config_node_gyp"] }] : []
  };
}
var ended = (words, at) => at > 0 && unquote(words[at - 1].written) === "--";
function preservedBy(option, words) {
  if (option.value !== null)
    return { kind: "names", names: option.value.split(",") };
  if (unquote(words[option.at].written).includes("="))
    return { kind: "unknown" };
  return { kind: "all" };
}
function meant(wrapper, words, from, source) {
  let at = from;
  if (wrapper.kind === "command" && wrapper.legacy !== void 0)
    while (at < words.length && wrapper.legacy.test(unquote(words[at].written)))
      at += 1;
  const options = [];
  const assigned = [];
  for (; ; ) {
    const read2 = readOptions(wrapper.grammar, words, at);
    if (read2.kind === "unknown-option")
      return read2;
    options.push(...read2.options);
    at = read2.at;
    const among = wrapper.kind === "command" && wrapper.operands.kind === "assignments-among-options" ? wrapper.operands.pattern : null;
    if (among === null || at >= words.length || ended(words, at) || !among.test(unquote(words[at].written)))
      break;
    assigned.push({ kind: "set", at });
    at += 1;
  }
  const folders = [];
  const edits = [];
  let preserved = NOTHING_PRESERVED;
  let call2 = null;
  let shell2 = false;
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
      case "split":
        return {
          kind: "split",
          options: [
            ...Array.from({ length: option.at - from }, (_, i) => source(from + i)),
            ...option.cluster ? [`-${option.cluster}`] : []
          ],
          string: option.value,
          at: option.next
        };
      case "call":
        call2 = { script: option.value };
        break;
      case "shell":
        shell2 = true;
        break;
      case "alone":
        alone = true;
        break;
      case "alone-without-value":
        if (option.value === null)
          alone = true;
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
    shell: shell2,
    stay
  };
}
function unwrapSubcommand(wrapper, words, from, source) {
  const before = meant(wrapper, words, from, source);
  const ends = (next2) => ({ subcommand: null, next: next2 });
  if (before.kind === "unknown-option")
    return ends(words.slice(from).some(({ written }) => wrapper.subcommands.has(unquote(written))) ? before : null);
  if (before.kind === "alone")
    return ends(null);
  if (before.kind !== "options")
    return ends(before);
  if (before.call !== null)
    return ends({
      kind: "call",
      script: before.call.script,
      folders: before.folders
    });
  const subcommand = words[before.at] === void 0 ? void 0 : unquote(words[before.at].written);
  const then = subcommand === void 0 ? void 0 : wrapper.subcommands.get(subcommand);
  if (subcommand === void 0 || then === void 0)
    return ends(null);
  const after = unwrap(then, words, before.at + 1, source);
  if (after === null || after.kind === "split" || after.kind === "unknown-option")
    return { subcommand, next: after };
  return {
    subcommand,
    next: after.kind === "next" ? {
      ...after,
      folders: [...before.folders, ...after.folders],
      options: [...before.options, ...after.options],
      edits: [...before.edits, ...after.edits]
    } : { ...after, folders: [...before.folders, ...after.folders] }
  };
}
var DURATION = /^(?:\s*\+?(?:(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|0x(?:[\da-f]+\.?[\da-f]*|\.[\da-f]+)(?:p[+-]?\d+)?|inf(?:inity)?)[smhd]?|\$\{?[A-Za-z_]\w*\}?)$/i;
var optionAfterOperand = (words, at) => {
  for (let i = at; i < words.length; i += 1) {
    const word = unquote(words[i].written);
    if (word === "--")
      return null;
    if (/^-./.test(word))
      return word;
  }
  return null;
};
function commandOptions(wrapper, words, from, source) {
  const options = meant(wrapper, words, from, source);
  if (options.kind === "alone")
    return null;
  if (options.kind !== "options")
    return options;
  let j = options.at;
  const written = (i) => unquote(words[i]?.written ?? "");
  const folders = [...options.folders];
  const edits = [...options.edits];
  const operands2 = wrapper.operands;
  switch (operands2.kind) {
    case "none":
      break;
    case "assignments":
      for (; j < words.length && operands2.pattern.test(written(j)); j += 1)
        edits.push({ kind: "set", at: j });
      break;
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
        folders.push(words[j].value);
      j += 1;
      break;
    case "lock-file":
      if (j >= words.length)
        return null;
      j += 1;
      if (written(j) === "-c" || written(j) === "--command")
        return { kind: "call", script: words[j + 1]?.value ?? null, folders };
      break;
    case "one":
    case "optional": {
      if (operands2.kind === "one" && j >= words.length)
        return null;
      const at = Math.min(j + 1, words.length);
      if (!operands2.again || at === j || ended(words, j)) {
        j = at;
        break;
      }
      const after = commandOptions({ ...wrapper, operands: NONE, edits: NO_EDITS }, words, at, source);
      if (after === null || after.kind === "unknown-option")
        return after;
      if (after.kind === "next" && options.call !== null)
        return {
          kind: "call",
          script: options.call.script,
          folders: [...folders, ...after.folders]
        };
      if (after.kind === "next")
        return {
          ...after,
          folders: [...folders, ...after.folders],
          options: [...options.options, ...after.options],
          edits: [...edits, ...after.edits]
        };
      if (after.kind === "split")
        return after;
      return { ...after, folders: [...folders, ...after.folders] };
    }
  }
  if (wrapper.grammar.permute === "owners-differ" && !ended(words, j)) {
    const option = optionAfterOperand(words, j);
    if (option !== null)
      return { kind: "unknown-option", option };
  }
  if (options.call !== null)
    return { kind: "call", script: options.call.script, folders };
  return options.shell ? { kind: "shell", at: j, folders } : { kind: "next", at: j, folders, options: options.options, edits };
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
var aliased = (options, aliases) => options.map((option) => aliases[option.name] === void 0 ? option : { ...option, alias: aliases[option.name] });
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
  const written = (at2) => words[at2].written;
  const compose = baseName(words[0]?.written ?? "") === "docker-compose";
  let i = 1;
  if (!compose) {
    const global = meant(DOCKER_GLOBAL, words, 1, written);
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
  if (grammar === void 0)
    return null;
  const end = readOptions(grammar, words, i + 1);
  if (end.kind === "unknown-option")
    return end;
  const at = end.at + 1;
  if (words[i]?.written === "exec")
    return at < words.length ? { kind: "exec", at } : null;
  if (end.at >= words.length)
    return null;
  const entrypoint = end.options.findLast(({ name }) => name === "--entrypoint");
  return entrypoint === void 0 ? { kind: "image", at } : { kind: "entrypoint", entrypoint, at };
}

// ../../../../node_modules/@zukhruf/shell/dist/walk.js
function* atExit(walker, scope) {
  if (scope === void 0)
    return;
  for (const { action, by, filtered } of scope.exit)
    yield* reread(walker, action, clone(scope), filtered, by);
}
var NESTED_DEPTH = 4;
var SHELL_LANGUAGES = /* @__PURE__ */ new Map([
  ["bash", "bash"],
  ["sh", "posix"],
  ["dash", "posix"],
  ["ash", "posix"],
  ["zsh", "zsh"],
  ["ksh", "mksh"],
  ["mksh", "mksh"],
  ["fish", "bash"]
]);
function* walkLine(parser, file, text, variant, start) {
  yield* walkScript(file, text, startScope(start.cwd, start.environment, variant), {
    parser,
    files: start.read === void 0 ? null : { read: start.read, trees: /* @__PURE__ */ new Map() },
    npm: { parser: null },
    // The host runs the line in a shell with no terminal.
    interactive: false,
    depth: 0,
    filtered: false,
    remote: null,
    entrypoint: false,
    repeated: false,
    rereads: 0,
    outer: null,
    oneRead: false,
    calls: 0,
    silent: false,
    memo: null
  });
}
function* walkScript(file, text, scope, { parser, files, npm, interactive, depth, filtered, remote, entrypoint, repeated, rereads, outer, oneRead, calls, silent, memo }) {
  const source = Buffer.from(text);
  const { variant } = scope.options;
  const known = {
    cwd: scope.cwd,
    variables: scope.variables.clone(),
    options: scope.options
  };
  const script = {
    kind: "script",
    stmts: file.stmts,
    text,
    variant,
    depth,
    place: remote ?? localPlace(scope.cwd, exportedEnvironment(scope), scope),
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
    entrypoint,
    repeated,
    script,
    timed: /* @__PURE__ */ new Set(),
    tested: /* @__PURE__ */ new Set(),
    piped: /* @__PURE__ */ new Map(),
    path: [],
    substitution: null,
    reach: outer?.reach ?? OUTSIDE,
    calls,
    silent,
    expands: null,
    memo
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
  for (const edge of ["failed", "passed"]) {
    const known = take(ends, edge);
    if (known !== void 0)
      add(ends, "next", known);
  }
  return ends;
}
var redirectsOnlyToDevNull = (walker, stmt, scope) => stmt.redirs.every((node) => {
  const { target: target2 } = redirection(walker, node, scope);
  return target2?.kind === "known" && target2.value === "/dev/null";
});
function* statementEnds(walker, stmt, scope, filtered) {
  if (stmt === null)
    return next(scope);
  const stdoutRedirected = filtered || stmt.redirs.some((r) => stdoutToFile(walker.source, r));
  for (const redirect of stmt.redirs)
    yield* substitutions(walker, stmt, redirect, scope);
  if (!stmt.cmd)
    return next(scope);
  if (!stmt.background) {
    const before = optionVariables(scope);
    const ends = yield* command2(walker, stmt, scope, stdoutRedirected);
    for (const at of ends.values())
      optionsWritten(before, at);
    return ends;
  }
  yield* subshell(walker, scope, (own) => command2(walker, stmt, own, stdoutRedirected));
  return next(scope);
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
  if (options.variant === "mksh")
    return false;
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
  const name = assigned === null ? void 0 : /^[A-Za-z_]\w*(?=\[|$)/.exec(nodeText(walker.source, assigned))?.[0];
  if (name === void 0)
    forgetAll(scope);
  else
    forgetNumber(scope, name);
}
var isPlainArithm = (expr) => expr.parts.length === 1 && expr.parts[0].type === "Lit";
function arithmeticAssignments(walker, exprs, scope) {
  for (const expr of exprs) {
    if (expr?.type !== "BinaryArithm")
      continue;
    if (expr.op === BinAritOperator.Comma) {
      arithmeticAssignments(walker, [expr.x, expr.y], scope);
      continue;
    }
    const [part, ...others] = expr.x?.type === "Word" ? expr.x.parts : [];
    if (expr.op !== BinAritOperator.Assgn || part?.type !== "Lit" || others.length > 0 || !/^[A-Za-z_]\w*$/.test(part.value))
      continue;
    const value = arithmValue(walker.source, expr.y, scope);
    if (value !== null)
      setVariable(scope, part.value, value.toString());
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
      const index = node.index?.type === "Word" && node.index.parts.length === 1 && node.index.parts[0].type === "Lit" && /^[@*]$/.test(node.index.parts[0].value) ? null : node.index;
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
function* substitutions(walker, stmt, node, scope) {
  const found = [];
  walk(node, (child) => {
    if (child.type !== "CmdSubst" && child.type !== "ProcSubst") {
      if (hidesWrites(walker, arithmeticOf(child), scope) || testedElementHidesWrites(walker, child, scope))
        forgetAll(scope);
      expansionWrite(walker, child, scope);
      return;
    }
    found.push(child);
    return false;
  });
  for (const child of found) {
    const { path, substitution } = walker;
    walker.substitution = { stmt, path: [...path], outer: substitution };
    walker.path = [];
    yield* subshell(walker, scope, (own) => statements(walker, child.stmts, own, true));
    walker.path = path;
    walker.substitution = substitution;
  }
}
function* subshell(walker, scope, steps) {
  const own = clone(scope);
  own.exit.clear();
  const ends = yield* within(walker, { ...walker.reach, loops: 0 }, () => steps(own));
  yield* atExit(walker, joined(ends));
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
          walker.piped.set(cmd.y, yield* literalOutput(walker, cmd.x, scope));
        yield* framed(walker, { kind: "binary", cmd, side: "x" }, () => subshell(walker, scope, (own) => statement(walker, cmd.x, own, true)));
        const lastpipe = lastpipeState(scope.options);
        if (lastpipe !== false) {
          const before = clone(scope);
          const ends = yield* framed(walker, { kind: "binary", cmd, side: "y" }, () => statement(walker, cmd.y, scope, filtered));
          return lastpipe === true ? ends : merge(ends, next(before));
        }
        yield* framed(walker, { kind: "binary", cmd, side: "y" }, () => subshell(walker, scope, (own) => statement(walker, cmd.y, own, filtered)));
        return next(scope);
      }
      const { passed, failed, jumped } = yield* andOr(walker, cmd, scope, filtered);
      return falling(jumped, join(passed, failed));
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
        const [runs3, stops] = cmd.until ? [status.failed, status.passed] : [status.passed, status.failed];
        if (runs3 === void 0)
          return { ...checked, stops };
        const body = yield* round(walker, runs3, (at) => statements(walker, cmd.do, at, filtered));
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
      if (over === null || over.values === null) {
        const names = over?.names ?? [];
        return yield* mayRepeat(walker, scope, (at2) => {
          for (const name of names)
            forget(at2, name);
          return statements(walker, cmd.do, at2, filtered);
        });
      }
      const ends = /* @__PURE__ */ new Map();
      let at = scope;
      for (const value of over.values) {
        if (at === void 0)
          return ends;
        for (const name of over.names)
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
        return yield* functionBody(walker, stmt, declaration, [], scope, filtered, walker.calls);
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
      if (!redirectsOnlyToDevNull(walker, stmt, scope))
        return next(scope);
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
  const left = yield* framed(walker, { kind: "binary", cmd, side: "x" }, () => tested(walker, cmd.x, scope, filtered));
  const and = cmd.op === BinCmdOperator.AndStmt;
  const through = and ? left.passed : left.failed;
  if (through === void 0)
    return and ? { ...left, passed: void 0 } : { ...left, failed: void 0 };
  const right = yield* framed(walker, { kind: "binary", cmd, side: "y" }, () => tested(walker, cmd.y, through, filtered));
  const jumped = merge(left.jumped, right.jumped);
  return and ? { passed: right.passed, failed: join(left.failed, right.failed), jumped } : { passed: join(left.passed, right.passed), failed: right.failed, jumped };
}
function* tested(walker, stmt, scope, filtered) {
  if (stmt?.cmd?.type === "BinaryCmd" && (stmt.cmd.op === BinCmdOperator.AndStmt || stmt.cmd.op === BinCmdOperator.OrStmt) && stmt.redirs.length === 0 && !stmt.background) {
    passStdin(walker, stmt, [stmt.cmd.x, stmt.cmd.y]);
    const list = yield* andOr(walker, stmt.cmd, scope, filtered);
    return stmt.negated ? { passed: list.failed, failed: list.passed, jumped: list.jumped } : list;
  }
  const cwd = scope.cwd;
  const folderVariables = ["PWD", "OLDPWD"].map((name) => [name, scope.variables.get(name)]);
  if (stmt !== null)
    walker.tested.add(stmt);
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
      const status = yield* framed(walker, frame, () => tested(walker, stmt, at, filtered));
      return { ...status, jumped: merge(jumped, status.jumped) };
    }
    const out = yield* framed(walker, frame, () => statement(walker, stmt, at, filtered));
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
var matchesAll = (pattern) => pattern.parts.length === 1 && pattern.parts[0].type === "Lit" && pattern.parts[0].value === "*";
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
  const fed = stdinScript(walker, stmt, known);
  if (fed.kind === "none")
    return;
  for (const each of inside)
    walker.piped.set(each, fed.kind === "text" ? fed.text : null);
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
  return { node, value, written: value ?? nodeText(source, node) };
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
  let words = given2;
  const written = (i) => nodeText(walker.source, words[i].node);
  const wrappers = [];
  const runners = [];
  let at = 0;
  let cwd = scope.cwd;
  let npm = false;
  const found = (runs3, folder = cwd) => ({
    at,
    wrappers,
    runners,
    cwd: folder,
    runs: runs3,
    words,
    reads: npm ? words.length : at + 1
  });
  if (timed) {
    const options = unwrap(TIME2, words, 0, written);
    if (options?.kind === "next" && options.at < words.length) {
      wrappers.push({ name: "time", from: 0, to: options.at, edits: [] });
      at = options.at;
    }
  }
  for (; ; ) {
    const name = baseName(words[at].written);
    const wrapper = table.get(name);
    if (wrapper === void 0 || name !== words[at].written && !onPath(wrapper))
      break;
    if (wrapper.kind === "npm")
      npm = true;
    let runner2 = null;
    let next2;
    if (wrapper.kind === "npm") {
      runner2 = "npm";
      next2 = npmRunner(yield* npmParser(walker), wrapper, words, at + 1);
    } else if (wrapper.kind === "subcommands") {
      const taken = unwrapSubcommand(wrapper, words, at + 1, written);
      if (name === "pnpm" && taken.subcommand === "exec")
        runner2 = "pnpm exec";
      next2 = taken.next;
    } else
      next2 = unwrap(wrapper, words, at + 1, written);
    if (next2 === null)
      break;
    if (runner2 !== null && !((next2.kind === "next" || next2.kind === "reordered") && next2.at >= words.length))
      runners.push(runner2);
    if (next2.kind === "unknown-option")
      return found({ kind: "unknown-option" });
    if (next2.kind === "split")
      return found({
        kind: "split",
        script: next2.string === null ? null : [
          "env",
          ...next2.options,
          next2.string,
          ...words.slice(next2.at).map((_, i) => written(next2.at + i))
        ].join(" ")
      });
    if (next2.kind === "call")
      return found({ kind: "sh", script: next2.script }, moved(cwd, next2.folders));
    if (next2.kind === "shell")
      return found({
        kind: "sh",
        script: next2.at < words.length ? joinedScript(walker, words.slice(next2.at), scope) : null
      }, moved(cwd, next2.folders));
    if (next2.kind === "stdin")
      return found({ kind: "stdin" }, moved(cwd, next2.folders));
    if (next2.at >= words.length)
      break;
    cwd = moved(cwd, next2.folders);
    if (next2.kind === "reordered")
      words = next2.words;
    wrappers.push({
      name,
      from: at + 1,
      to: next2.at,
      edits: next2.kind === "next" || next2.kind === "reordered" ? next2.edits : []
    });
    at = next2.at;
  }
  return found(null);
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
  const word = (lexeme) => toWord(walker.source, lexeme.node, scope, "word");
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
  const environment = processEnvironment(exportedEnvironment(scope), assigns.map((assign) => {
    const name = assign.name?.value ?? null;
    if (assign.append || assign.index !== null || assign.array !== null)
      return { name, value: null };
    return {
      name,
      value: assign.value ? wordValue(walker.source, assign.value, scope, "assignment") : ""
    };
  }), (variables) => passMaintained(variables, scope.options.variant, found.wrappers[0]?.name === "exec"), found.wrappers.flatMap(({ edits }) => edits.map((edit) => {
    if (edit.kind !== "set")
      return edit;
    const { node, value } = words[edit.at];
    return {
      kind: "set",
      setting: operandSetting(value, scriptText(walker.source, node))
    };
  })));
  const shared = {
    script: walker.script,
    stmt,
    depth: walker.depth,
    place: walker.remote ?? localPlace(found.cwd, environment, scope),
    assignments,
    wrappers,
    args: words.slice(found.at + 1).map(word),
    redirects: stmt.redirs.map((node) => redirection(walker, node, scope)),
    stdin: stdinText(walker.source, stmt),
    stdout: filtered ? "redirected" : "inherited",
    repeated: walker.repeated,
    path: [...walker.path],
    substitution: walker.substitution
  };
  const program2 = word(words[found.at]);
  if (program2.kind === "unknown")
    return { ...shared, kind: "unknown-program", program: program2 };
  const fields = wordFields(walker.source, program2.node, scope, "word");
  return fields?.length === 1 && fields[0] === program2.value ? {
    ...shared,
    kind: "program",
    program: program2,
    name: baseName(program2.value),
    mayBeShadowed: mayBeShadowed || walker.entrypoint
  } : {
    ...shared,
    kind: "unknown-program",
    program: { kind: "unknown", text: program2.text, node: program2.node }
  };
}
var quote = (text) => `'${text.replaceAll("'", String.raw`'\''`)}'`;
function joinedScript(walker, words, known) {
  const parts = words.map(({ node }) => wordFields(walker.source, node, known, "word")?.join(" ") ?? null);
  return parts.every((part) => part !== null) ? parts.join(" ") : null;
}
function splitCommand(walker, words, found, assigns, scope) {
  const written = (node) => nodeText(walker.source, node);
  let split = false;
  const head = words.slice(0, found.reads).map((lexeme) => {
    const fields = wordFields(walker.source, lexeme.node, scope, "word");
    if (lexeme.value === null || fields === null || fields.length === 1 && fields[0] === lexeme.value)
      return written(lexeme.node);
    split = true;
    return fields.map(quote).join(" ");
  });
  return split ? [
    ...assigns.map(written),
    ...head,
    ...words.slice(found.reads).map(({ node }) => written(node))
  ].join(" ") : null;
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
  const by = simpleCommand(walker, stmt, words, {
    at: 0,
    wrappers: [],
    runners: [],
    cwd: scope.cwd,
    runs: null,
    words,
    reads: 1
  }, assigns, scope, filtered, false);
  if (typeof respelled === "string")
    return yield* reread(walker, respelled, scope, filtered, by);
  const expanded = clone(scope);
  const written = yield* programCall(walker, stmt, words, assigns, scope, filtered, false);
  const alias = expanded.aliases.get(respelled.name);
  expanded.aliases.delete(respelled.name);
  let read2;
  if (respelled.command !== null)
    read2 = yield* reread(walker, respelled.command, expanded, filtered, by);
  else {
    yield by.kind === "program" ? { kind: "unwalked", reason: "unknown-text", by } : by;
    read2 = unreadEnds(walker, expanded, walker.reach);
  }
  for (const end of read2.values())
    if (alias !== void 0 && !end.aliases.has(respelled.name))
      end.aliases.set(respelled.name, alias);
  return merge(written, read2);
}
function* programCall(walker, stmt, given2, assigns, scope, filtered, shadowed) {
  const timed = walker.timed.has(stmt);
  const found = yield* program(walker, given2, scope, WRAPPERS, timed);
  const { words } = found;
  const split = splitCommand(walker, words, found, assigns, scope);
  if (split !== null) {
    const unsplit = simpleCommand(walker, stmt, words, found, assigns, scope, filtered, shadowed);
    return yield* reread(walker, split, scope, filtered, unsplit);
  }
  const lookup = functionAt(walker, words, timed, scope);
  if (lookup === void 0)
    return yield* programRuns(walker, stmt, words, found, assigns, scope, filtered, shadowed);
  const other = clone(scope);
  const { called } = lookup;
  if (called.kind === "any" || called.kind === "imported") {
    const ran2 = yield* programRuns(walker, stmt, words, found, assigns, scope, filtered, true);
    return merge(ran2, unreadEnds(walker, other, OUTSIDE));
  }
  const command3 = simpleCommand(walker, stmt, words, lookup.found, assigns, scope, filtered, shadowed || called.kind === "unknown");
  yield command3;
  if (command3.kind === "unknown-program")
    return unreadEnds(walker, scope, walker.reach);
  const ran = yield* functionRuns(walker, stmt, called, command3, assigns, scope, filtered);
  if (called.kind === "declared")
    return ran;
  return merge(ran, lookup.found.at === found.at && found.runs === null ? yield* builtinCall(walker, stmt, words, found, command3, assigns, other, filtered) : yield* programRuns(walker, stmt, words, found, assigns, other, filtered, shadowed));
}
function* programRuns(walker, stmt, words, found, assigns, scope, filtered, mayBeShadowed) {
  if (found.runs?.kind === "split" && found.runs.script !== null) {
    const env = simpleCommand(walker, stmt, words, found, assigns, scope, filtered, false);
    yield* reread(walker, found.runs.script, clone(scope), filtered, env);
    return next(scope);
  }
  const command3 = simpleCommand(walker, stmt, words, found, assigns, scope, filtered, mayBeShadowed);
  yield command3;
  if (command3.kind === "unknown-program")
    return found.wrappers.every(({ name }) => SHELL_PRECOMMANDS.has(name)) ? unreadEnds(walker, scope, walker.reach) : next(scope);
  const runs3 = configuredRuns(found, command3);
  if (runs3 !== null) {
    yield* npmShimmed(found, command3, runner(walker, stmt, runs3, command3, scope, filtered));
    return next(scope);
  }
  return yield* npmShimmed(found, command3, builtinCall(walker, stmt, words, found, command3, assigns, scope, filtered));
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
var BUILTINS_FIRST = /* @__PURE__ */ new Map([
  ["bash", /* @__PURE__ */ new Set()],
  ["posix", new Set(POSIX_SPECIAL)],
  ["mksh", /* @__PURE__ */ new Set([...POSIX_SPECIAL, "local"])],
  ["zsh", /* @__PURE__ */ new Set(["export", "readonly", "typeset", "local", "declare"])]
]);
var POSIX_EITHER = /* @__PURE__ */ new Set(["source", "local"]);
function lookupFunction(name, scope) {
  if (name.includes("/") || BUILTINS_FIRST.get(scope.options.variant)?.has(name))
    return void 0;
  const declared = scope.functions.get(name);
  if (declared === void 0) {
    if ("since" in scope.shadowed)
      return { kind: "any" };
    return scope.importsAny ? { kind: "imported" } : void 0;
  }
  return declared.kind === "declared" && scope.options.variant === "posix" && POSIX_EITHER.has(name) ? { kind: "maybe", declaration: declared.declaration } : declared;
}
function functionAt(walker, words, timed, scope) {
  const written = (i) => nodeText(walker.source, words[i].node);
  const wrappers = [];
  let at = 0;
  if (timed) {
    const options = unwrap(TIME2, words, 0, written);
    if (options?.kind === "next" && options.at < words.length) {
      wrappers.push({ name: "time", from: 0, to: options.at, edits: [] });
      at = options.at;
    }
  }
  for (; at < words.length; at += 1) {
    const name = words[at].value;
    if (name === null)
      return void 0;
    const called = lookupFunction(name, scope);
    if (called !== void 0)
      return {
        found: {
          at,
          wrappers,
          runners: [],
          cwd: scope.cwd,
          runs: null,
          words,
          reads: at + 1
        },
        called
      };
    if (!FUNCTION_PRECOMMANDS.has(name))
      return void 0;
    wrappers.push({ name, from: at + 1, to: at + 1, edits: [] });
  }
  return void 0;
}
function* functionRuns(walker, stmt, called, by, assigns, scope, filtered) {
  if (called.kind === "unknown")
    return yield* unknownCall(walker, by, scope);
  return yield* functionCall(walker, stmt, called.declaration, by, assigns, scope, filtered);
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
  const command3 = simpleCommand(walker, stmt, words, {
    at: 0,
    wrappers: [],
    runners: [],
    cwd: scope.cwd,
    runs: null,
    words,
    reads: 1
  }, assigns, scope, filtered, called.kind === "unknown" || called.kind === "imported");
  yield command3;
  if (called.kind === "imported")
    return merge(clause(scope), unreadEnds(walker, other, OUTSIDE));
  const ran = command3.kind === "program" ? yield* functionRuns(walker, stmt, called, command3, assigns, scope, filtered) : unreadEnds(walker, scope, walker.reach);
  return called.kind === "declared" ? ran : merge(ran, clause(other));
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
function* functionCall(walker, stmt, declaration, by, assigns, scope, filtered) {
  if (walker.calls >= CALL_DEPTH) {
    yield { kind: "unwalked", reason: "depth", by };
    return unreadEnds(walker, scope, OUTSIDE);
  }
  return yield* functionBody(walker, stmt, declaration, assigns, scope, filtered, walker.calls + 1);
}
function* functionBody(walker, stmt, declaration, assigns, scope, filtered, calls) {
  const stdin = stdinScript(walker, stmt, scope);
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
    entrypoint: walker.entrypoint,
    repeated: walker.repeated,
    script: declaration.script,
    timed: /* @__PURE__ */ new Set(),
    tested: /* @__PURE__ */ new Set(),
    piped: new Map(stdin.kind === "none" ? [] : [[declaration.body, stdin.kind === "text" ? stdin.text : null]]),
    path: [...declaration.path],
    substitution: walker.substitution,
    reach: { loops: 0, function: true },
    calls,
    silent: walker.silent,
    expands: declaration.aliases,
    memo: walker.memo
  };
  const frame = {
    hidden: /* @__PURE__ */ new Map(),
    unnamed: null,
    restores: scope.options.variant === "zsh" ? { saved: scope.options, paths: "all" } : null
  };
  scope.locals.push(frame);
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
  const runs3 = (prefixed) => builtinRuns(walker, stmt, words, found, builtin, command3, prefixed, scope, filtered, kept.wrappers);
  if (keeps !== false) {
    const after = keepPrefix(walker, assigns, keeps, scope);
    return merge(after(yield* runs3([])), skipped);
  }
  return merge(yield* posixlyPrefixed(prefix, scope, () => runs3(assigns)), skipped);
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
function* posixlyPrefixed(prefix, scope, runs3) {
  if (prefix === void 0 || !isBashOptions(scope.options))
    return yield* runs3();
  const held = scope.variables.get("POSIXLY_CORRECT");
  exportPrefix(prefix, scope);
  const during = scope.variables.get("POSIXLY_CORRECT");
  const ends = yield* runs3();
  for (const end of ends.values()) {
    const now = end.variables.get("POSIXLY_CORRECT");
    end.variables.put("POSIXLY_CORRECT", sameVariable(now, during) ? held : joinVariable(held, now));
    posixFollows(end);
  }
  return ends;
}
function* builtinRuns(walker, stmt, words, found, builtin, command3, assigns, scope, filtered, wrappers) {
  const name = builtin[0]?.written ?? "";
  if ((name === "test" || name === "[") && redirectsOnlyToDevNull(walker, stmt, scope)) {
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
    return next(changeFolder(walker, stmt, builtin, folder, command3, scope));
  }
  if (name === "unset")
    unset(builtin, scope);
  else if (WRITERS.has(name))
    writeVariables(walker, stmt, builtin, scope);
  else if (name === "alias")
    defineAliases(walker, builtin, scope);
  else if (name === "unalias")
    unalias(walker, builtin, scope);
  else if (name === "set") {
    setShellOptions(scope, setCommand(scope.options, values2(builtin)));
    writeArraySet(scope, arraySet(scope.options.variant, values2(builtin)));
  } else if (name === "local" && scope.options.variant === "posix")
    saveOptions(scope, builtin.slice(1).some(({ value }) => value === null) ? null : builtin.slice(1).map(({ value }) => value));
  else if (name === "shopt")
    setShellOptions(scope, shoptCommand(scope.options, values2(builtin)));
  else if (scope.options.variant === "zsh" && (name === "setopt" || name === "unsetopt"))
    setShellOptions(scope, setoptCommand(scope.options, values2(builtin), name === "setopt"));
  else if (scope.options.variant === "zsh" && name === "emulate") {
    const emulated = emulateCommand(scope.options, values2(builtin));
    if (emulated.kind === "sets")
      scope.options = emulated.options;
    else {
      const runs3 = emulated.kind === "runs";
      const texts2 = runs3 ? [emulated.text] : emulated.texts;
      const after = runs3 ? scope.options : emulated.options;
      const ends = runs3 ? /* @__PURE__ */ new Map() : next(clone(scope));
      for (const text of texts2) {
        const at = clone(scope);
        at.options = emulated.options;
        if (text === null) {
          yield { kind: "unwalked", reason: "unknown-text", by: command3 };
          merge(ends, unreadEnds(walker, at, walker.reach));
        } else
          merge(ends, yield* reread(walker, text, at, filtered, command3));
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
    const values4 = builtin.slice(builtin[1]?.written === "--" ? 2 : 1).map(({ value }) => value);
    if (values4.every((value) => value !== null))
      return yield* reread(walker, values4.join(" "), scope, filtered, command3);
    yield { kind: "unwalked", reason: "unknown-text", by: command3 };
    return unreadEnds(walker, scope, walker.reach);
  }
  yield* runs(walker, stmt, words.slice(found.at), command3, scope, filtered);
  return next(scope);
}
function unset(words, scope) {
  let at = 1;
  let only = "";
  for (; at < words.length; at += 1) {
    const flags = words[at].value;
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
  const values4 = words.slice(1).flatMap(({ value }) => value === null ? [] : [value]);
  if (values4.length < words.length - 1) {
    unread(walker, scope);
    return;
  }
  let at = 0;
  let options = "";
  for (; at < values4.length; at += 1) {
    const value = values4[at];
    if (value === "--") {
      at += 1;
      break;
    }
    if (!/^-[adfnps]+$/.test(value))
      break;
    options += value;
    if (value.includes("f"))
      at += 1;
  }
  const names = values4.slice(at);
  if (/[dfn]/.test(options))
    shadow(scope, names);
  else if (options === "" && !("since" in scope.shadowed))
    scope.shadowed = scope.shadowed.difference(new Set(names));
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
function configMaySet(by, name) {
  if (by.place.kind === "remote")
    return true;
  const { variables, rest } = by.place.environment;
  if (rest !== "unset")
    return true;
  return [...variables].some(([variable, value]) => name.test(variable) && value.kind !== "unset" && !(value.kind === "set" && value.value === ""));
}
var npmConfigMaySet = (by, key) => configMaySet(by, new RegExp(`^npm_config_${key.replaceAll("-", "[-_]")}$`, "i"));
var PNPM_NODE_OPTIONS = /^(?:pnpm_config_node_options|PNPM_CONFIG_NODE_OPTIONS)$/;
function configuredRuns(found, by) {
  if (found.runs?.kind === "unknown-option")
    return found.runs;
  const npm = found.runners.includes("npm") && (PROGRAM_KEYS.some((key) => npmConfigMaySet(by, key)) || found.runs?.kind === "stdin" && npmConfigMaySet(by, "call") || by.name === "node-gyp" && npmConfigMaySet(by, "node-gyp"));
  const pnpm = found.runners.includes("pnpm exec") && configMaySet(by, PNPM_NODE_OPTIONS);
  return npm || pnpm ? { kind: "npm-environment" } : found.runs;
}
function* npmShimmed(found, by, steps) {
  if (!found.runners.includes("npm") || !npmConfigMaySet(by, "node-gyp"))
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
function* runner(walker, stmt, runs3, by, known, filtered) {
  if (runs3.kind === "unknown-option" || runs3.kind === "npm-environment") {
    yield { kind: "unwalked", reason: runs3.kind, by };
    return;
  }
  if (runs3.kind === "stdin") {
    const script = stdinScript(walker, stmt, known);
    if (script.kind === "unknown")
      yield { kind: "unwalked", reason: "unknown-text", by };
    else if (script.kind === "text")
      yield* nested(walker, script.text, "posix", shellStart(walker, by), filtered, by);
    return;
  }
  if (runs3.script === null) {
    yield { kind: "unwalked", reason: "unknown-text", by };
    return;
  }
  yield* nested(walker, runs3.script, "posix", shellStart(walker, by), filtered, by);
}
function shellStart(walker, by) {
  return by.place.kind === "local" ? {
    cwd: by.place.cwd,
    environment: by.place.environment,
    remote: null,
    entrypoint: false,
    repeated: false,
    oneRead: false
  } : {
    ...ELSEWHERE,
    remote: walker.remote,
    entrypoint: walker.entrypoint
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
  const [first2, ...rest] = words;
  const extra = WRITERS.get(first2.written) ?? [];
  const printfTarget = /^-v(.*)$/s.exec(rest[0]?.written ?? "");
  if (first2.written === "printf" && printfTarget === null)
    return;
  if (rest.some(({ value }) => value === null)) {
    forgetAll(scope);
    return;
  }
  const values4 = rest.map(({ value }) => value);
  for (const name of [...extra, ...values4]) {
    const element = elementName(name);
    if (element !== null && !holdsNoWrite(scope, element.index))
      forgetAll(scope);
    if (/^[A-Za-z_]/.test(name))
      forget(scope, /^\w+/.exec(name)[0]);
  }
  if (printfTarget !== null) {
    const [name, ...printed] = printfTarget[1] ? [printfTarget[1], ...values4.slice(1)] : values4.slice(1);
    const output = printfOutput(printed);
    if (name !== void 0 && output !== null)
      setVariable(scope, name, output);
    return;
  }
  const fed = stdinFed(walker.source, stmt, scope);
  const named2 = values4.at(-1);
  if (first2.written === "read" && fed.kind === "text" && (scope.variables.value("IFS") ?? DEFAULT_IFS) === DEFAULT_IFS && scope.variables.value("IFS") !== null && (values4.length === 1 || values4.length === 2 && values4[0] === "-r") && /^[A-Za-z_]\w*$/.test(named2)) {
    const line = fed.text.split("\n")[0].replaceAll(/^[ \t]+|[ \t]+$/g, "");
    if (values4[0] === "-r" || !line.includes("\\"))
      setVariable(scope, named2, line);
  }
}
function printfOutput(values4) {
  const [format, ...rest] = values4;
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
    scope.aliases.set(definition[1], {
      text: definition[2],
      ready: readyNow(walker)
    });
    scope.unaliased.delete(definition[1]);
  }
}
function unalias(walker, words, scope) {
  const values4 = words.slice(1).map(({ value }) => value);
  const names = values4[0] === "-a" ? [...scope.aliases.keys()] : values4.filter((value) => value !== null && value !== "--");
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
    scope.exit.add({ action: action.value, by, filtered });
  if (signals.some((exits) => exits === false))
    yield* reread(walker, action.value, clone(scope), filtered, by);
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
      return isReady(walker, alias.ready) && (walker.expands !== null || !isRemoved(walker, scope, part.value)) ? { kind: "alias", name: part.value, text: alias.text } : null;
    if (scope.unknownAliases !== null && isReady(walker, scope.unknownAliases))
      return { kind: "alias", name: part.value, text: null };
    return "since" in scope.shadowed && isReady(walker, scope.shadowed.since) ? { kind: "unseen" } : null;
  };
  const first2 = readyAlias(args[0]);
  if (first2 === null || first2.kind === "unseen")
    return first2;
  let command3 = first2.text;
  let at = 1;
  for (let following2 = readyAlias(args[at]); command3 !== null && following2?.kind === "alias" && /[ \t]$/.test(command3); following2 = readyAlias(args[at])) {
    command3 = following2.text === null ? null : command3 + following2.text;
    at += 1;
  }
  return {
    kind: "alias",
    name: first2.name,
    command: command3 === null ? null : [
      command3,
      ...args.slice(at).map((word) => nodeText(walker.source, word))
    ].join(" ")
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
function* reread(walker, script, scope, filtered, by, path = null) {
  if (walker.rereads >= NESTED_DEPTH) {
    yield by.kind === "program" ? { kind: "unwalked", reason: "depth", by } : by;
    return unreadEnds(walker, scope, walker.reach);
  }
  return yield* walkScript(parsedFile(walker, path, script, scope.options.variant), script, scope, {
    parser: walker.parser,
    files: walker.files,
    npm: walker.npm,
    interactive: walker.interactive,
    depth: walker.depth,
    filtered,
    remote: walker.remote,
    entrypoint: walker.entrypoint,
    repeated: walker.repeated,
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
function sourceTries(builtin, scope) {
  const { options } = scope;
  const words = builtin.map(({ value }) => value);
  const unknown = [{ path: null, searched: false }];
  let at = 1;
  let list;
  if (options.variant === "bash" && words[at] === "-p") {
    list = words[at + 1] ?? null;
    at += 2;
  }
  if (words[at] === "--")
    at += 1;
  const name = words[at];
  if (name === void 0 || name === null || name === "" || name.startsWith("-") || options.variant === "mksh")
    return unknown;
  const here = fromFolder(scope.cwd, name);
  if (name.includes("/")) {
    const plain = /^\.{0,2}\//.test(name);
    if (options.variant === "zsh" && options.pathDirs !== false && !plain)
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
    const unreadable2 = UNREADABLE.find((each) => each === code);
    if (unreadable2 === void 0)
      throw error;
    return { kind: "unreadable", code: unreadable2 };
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
  const after = sourcePrefix(walker, name, assigns, scope, wrappers);
  const { options } = scope;
  const reach = options.variant === "zsh" ? { loops: 0, function: true } : { ...walker.reach, function: true };
  const unwalked2 = function* () {
    yield { kind: "unwalked", reason: "unknown-text", by: command3 };
    return after(unreadEnds(walker, scope, { ...reach, function: false }));
  };
  if (walker.remote !== null)
    return yield* unwalked2();
  let folder = false;
  for (const { path, searched } of sourceTries(builtin, scope)) {
    if (path === null || walker.files === null)
      return yield* unwalked2();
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
      return yield* unwalked2();
    }
    if (fileTree(walker, path, read2.text, options.variant) === null)
      return yield* unwalked2();
    const ends = yield* within(walker, reach, () => reread(walker, read2.text, scope, filtered, command3, path));
    const out = /* @__PURE__ */ new Map();
    for (const [edge, at] of ends)
      add(out, edge === "return" ? "next" : edge, at);
    return after(out);
  }
  if (folder)
    return after(options.variant === "bash" ? /* @__PURE__ */ new Map([["failed", scope]]) : next(scope));
  return after(sourceFailed(walker, name, scope, wrappers));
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
  } else if (options.variant === "zsh") {
    if (options.posixBuiltins === null)
      ends = "both";
    else if (options.posixBuiltins)
      ends = byCommand ? "both" : "exit";
  }
  if (ends === "next")
    return /* @__PURE__ */ new Map([["failed", scope]]);
  const out = /* @__PURE__ */ new Map([["exit", scope]]);
  if (ends === "both")
    out.set("failed", clone(scope));
  return out;
}
function sourcePrefix(walker, name, assigns, scope, wrappers) {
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
  const { options } = scope;
  let posix = true;
  if (options.variant === "bash")
    posix = options.posix;
  else if (options.variant === "zsh")
    posix = options.posixBuiltins;
  let keeps = null;
  if (posix === false)
    keeps = false;
  else if (posix === true && name === ".")
    keeps = !wrappedBy(wrappers, "command", "builtin");
  return (ends) => {
    if (keeps === true)
      return ends;
    for (const at of ends.values())
      for (const [written, was] of held)
        at.variables.put(written, keeps === false ? was : joinVariable(was, at.variables.get(written)));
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
var zdotFile = (at) => {
  const rcs = at.options.variant === "zsh" ? at.options.rcs : null;
  if (rcs === false)
    return first();
  const zdotdir = variableText(at, "ZDOTDIR");
  const folder = zdotdir === void 0 ? variableText(at, "HOME") : zdotdir;
  return first(rcs === null || typeof folder !== "string" ? null : fromFolder(at.cwd, `${folder}/.zshenv`));
};
var namedUnknown = (file) => (at) => {
  const tries = file(at);
  return tries.kind === "first" && tries.paths.length === 0 ? tries : first(null);
};
var fixedFile = (tries) => () => tries;
var NO_FLAGS = (start) => start;
function* nested(walker, script, variant, start, filtered, by, startup = { files: NO_FILES, options: NO_FLAGS, interactive: false }) {
  if (walker.silent)
    return;
  if (walker.depth >= NESTED_DEPTH) {
    yield { kind: "unwalked", reason: "depth", by };
    return;
  }
  const scope = startScope(start.cwd, start.environment, variant);
  const pwd = start.environment.variables.get("PWD");
  if (pwd === void 0 || pwd.kind === "unset")
    setVariable(scope, "PWD", null);
  setShellOptions(scope, flagged(scope.options, startup.options));
  const started2 = yield* startupFiles(walker, startup, scope, start, filtered, by);
  if (scope.options.allexport !== false)
    started2.variables.unlisted = "exported";
  yield* walkScript(walker.parser.parse(script, variant).file, script, started2, {
    parser: walker.parser,
    files: walker.files,
    npm: walker.npm,
    interactive: startup.interactive,
    depth: walker.depth + 1,
    filtered,
    remote: start.remote,
    entrypoint: start.entrypoint,
    repeated: walker.repeated || start.repeated,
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
  if (tries.kind === "not-followed")
    return { scope: unreadFrom(/* @__PURE__ */ new Map(), at), hidden: true };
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
  const texts2 = there.flatMap(({ path, read: read2 }) => read2.kind === "text" ? [{ path, text: read2.text }] : []);
  const [file] = texts2;
  if (file === void 0)
    return none;
  if (tries.kind === "build" && there.length === 1)
    return yield* walked(file.path, file.text);
  return null;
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
    parser: walker.parser,
    files: walker.files,
    npm: walker.npm,
    interactive: startup.interactive,
    depth: walker.depth + 1,
    filtered,
    remote: start.remote,
    entrypoint: start.entrypoint,
    repeated: walker.repeated || start.repeated,
    rereads: 0,
    outer: walker,
    oneRead: false,
    calls: 0,
    silent: false,
    memo: null
  })));
  return { scope: joined(ends) ?? scope, hidden: hidden2 };
}
function* runs(walker, stmt, words, by, scope, filtered) {
  const name = by.name;
  const cwd = by.place.kind === "local" ? by.place.cwd : null;
  const shell2 = SHELL_LANGUAGES.get(name);
  if (shell2 !== void 0) {
    yield* nestedShell(walker, stmt, words, shell2, shellStart(walker, by), scope, filtered, by);
    return;
  }
  const written = (i) => nodeText(walker.source, words[i].node);
  if (name === "find") {
    for (let i = 1; i < words.length; i += 1) {
      const where = FIND_RUNS.get(words[i].written);
      if (where === void 0)
        continue;
      const end = words.findIndex(({ written: written2 }, j) => j > i && (written2 === ";" || written2 === "+"));
      const command3 = words.slice(i + 1, end === -1 ? words.length : end);
      yield* started(walker, stmt, command3, where === "here" ? cwd : null, scope, filtered);
      if (end === -1)
        return;
      i = end;
    }
  } else if (name === "xargs") {
    const after = unwrap(XARGS2, words, 1, written);
    if (after?.kind === "unknown-option")
      yield { kind: "unwalked", reason: "unknown-option", by };
    else if (after?.kind === "next")
      yield* started(walker, stmt, words.slice(after.at), cwd, scope, filtered);
  } else if (name === "ssh") {
    const after = unwrap(SSH2, words, 1, written);
    if (after?.kind === "unknown-option") {
      yield { kind: "unwalked", reason: "unknown-option", by };
      return;
    }
    if (after?.kind !== "next")
      return;
    let remoteCommand;
    for (const { name: option, value } of after.options) {
      if (option === "-F" && value !== "none") {
        yield { kind: "unwalked", reason: "unknown-text", by };
        continue;
      }
      if (option !== "-o")
        continue;
      if (value === null) {
        yield { kind: "unwalked", reason: "unknown-text", by };
        continue;
      }
      const [, keyword, text] = /^(ProxyCommand|LocalCommand|KnownHostsCommand|RemoteCommand)\s*[=\s]\s*(.*)$/is.exec(value) ?? [];
      if (keyword === void 0 || text === void 0)
        continue;
      if (/^RemoteCommand$/i.test(keyword)) {
        remoteCommand ??= text === "none" ? null : text;
        continue;
      }
      if (text === "none")
        continue;
      yield* nested(walker, text, "bash", shellStart(walker, by), filtered, by, { files: UNKNOWN_FILES, options: NO_FLAGS, interactive: false });
    }
    const remote = {
      ...ELSEWHERE,
      remote: { kind: "remote", via: "ssh" },
      entrypoint: walker.entrypoint
    };
    const command3 = words.slice(after.at);
    const script = command3.length > 0 ? fedText(joinedScript(walker, command3, scope)) : typeof remoteCommand === "string" ? { kind: "text", text: remoteCommand } : stdinScript(walker, stmt, scope);
    if (script.kind === "unknown")
      yield { kind: "unwalked", reason: "unknown-text", by };
    else if (script.kind === "text")
      yield* nested(walker, script.text, "bash", remote, filtered, by);
  } else if (name === "watch") {
    const after = unwrap(WATCH2, words, 1, written);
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
    const script = joinedScript(walker, words.slice(after.at), scope);
    if (script === null)
      yield { kind: "unwalked", reason: "unknown-text", by };
    else
      yield* nested(walker, script, "posix", { ...shellStart(walker, by), repeated: true }, filtered, by);
  } else if (name === "su") {
    const after = unwrap(SU2, words, 1, written);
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
      yield* nested(walker, after.script, "posix", user, filtered, by, {
        files: UNKNOWN_FILES,
        options: NO_FLAGS,
        interactive: false
      });
    } else if (after.kind === "next")
      yield* nestedShell(walker, stmt, [words[0], ...words.slice(after.at)], "posix", user, scope, filtered, by, "login");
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
    if (inside.length === 0) {
      if (start.kind === "image")
        yield { kind: "unwalked", reason: "unknown-text", by };
      return;
    }
    const found = yield* program(walker, inside, scope);
    const command3 = found.words.slice(found.at);
    const variant = SHELL_LANGUAGES.get(baseName(command3[0]?.written ?? ""));
    const container = {
      ...ELSEWHERE,
      remote: { kind: "remote", via: "docker" },
      entrypoint: walker.entrypoint || start.kind === "image"
    };
    if (variant !== void 0)
      yield* nestedShell(walker, stmt, command3, variant, container, scope, filtered, by);
    else
      yield* startedFrom({
        ...walker,
        remote: container.remote,
        entrypoint: container.entrypoint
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
  return [words[entrypoint.at + 1], ...command3];
}
function* started(walker, stmt, given2, cwd, scope, filtered) {
  if (given2.length === 0)
    return;
  const child = { ...clone(scope), cwd };
  const found = yield* program(walker, given2, child);
  yield* startedFrom(walker, stmt, found, child, filtered);
}
function* startedFrom(walker, stmt, found, child, filtered) {
  const { words } = found;
  const split = splitCommand(walker, words, found, [], child);
  if (split !== null) {
    const unsplit = simpleCommand(walker, stmt, words, found, [], child, filtered, false);
    yield* reread(walker, split, child, filtered, unsplit);
    return;
  }
  if (found.runs?.kind === "split" && found.runs.script !== null) {
    const env = simpleCommand(walker, stmt, words, found, [], child, filtered, false);
    yield* reread(walker, found.runs.script, child, filtered, env);
    return;
  }
  const command3 = simpleCommand(walker, stmt, words, found, [], child, filtered, false);
  yield command3;
  if (command3.kind === "unknown-program")
    return;
  const configured = configuredRuns(found, command3);
  yield* npmShimmed(found, command3, configured === null ? runs(walker, stmt, words.slice(found.at), command3, child, filtered) : runner(walker, stmt, configured, command3, child, filtered));
}
var FOLDER_BUILTINS = /* @__PURE__ */ new Map([
  ["cd", cd],
  ["pushd", pushd],
  ["popd", popd]
]);
function changeFolder(walker, stmt, builtin, change, command3, scope) {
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
    return scope;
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
  return walker.tested.has(stmt) ? moved2 : join(scope, moved2);
}
function* literalOutput(walker, stmt, scope) {
  if (stmt?.cmd?.type !== "CallExpr" || stmt.cmd.args.length === 0)
    return null;
  const words = lexemes(walker.source, stmt.cmd.args, scope);
  const found = yield* program(walker, words, scope);
  if (found.runs !== null)
    return null;
  const [name, ...operands2] = found.words.slice(found.at);
  if (name?.written === "cat") {
    const fed = stdinFed(walker.source, stmt, scope);
    return operands2.length === 0 && fed.kind === "text" ? fed.text : null;
  }
  const values4 = operands2.map(({ value }) => value);
  if (!values4.every((value) => value !== null))
    return null;
  if (name?.written === "echo")
    return values4.some((value) => value.startsWith("-")) ? null : `${values4.join(" ")}
`;
  return name?.written === "printf" ? printfOutput(values4) : null;
}
var fedText = (text) => text === null ? { kind: "unknown" } : { kind: "text", text };
function stdinScript(walker, stmt, known) {
  const fed = stdinFed(walker.source, stmt, known);
  if (fed.kind !== "none" || !walker.piped.has(stmt))
    return fed;
  return fedText(walker.piped.get(stmt) ?? null);
}
function* nestedShell(walker, stmt, words, variant, start, known, filtered, by, shell2 = "named") {
  const flags = argv0(shellFlags(variant, values2(words)), by);
  const { runsString, readsStdin } = flags;
  if (flags.unknown)
    yield { kind: "unwalked", reason: "unknown-option", by };
  const operand = flags.operand === void 0 ? void 0 : words[flags.operand];
  if (runsString) {
    if (operand === void 0)
      return;
    const fields = wordFields(walker.source, operand.node, known, "word");
    if (fields === null) {
      yield { kind: "unwalked", reason: "unknown-text", by };
      return;
    }
    const [script2] = fields;
    if (script2 === void 0)
      return;
    yield* nested(walker, script2, variant, { ...start, oneRead: variant === "zsh" }, filtered, by, {
      files: readsAtStart(start, flags, shell2),
      options: flags.options,
      interactive: flags.starts.interactive
    });
    return;
  }
  if (operand !== void 0 && !readsStdin)
    return;
  const script = stdinScript(walker, stmt, known);
  if (script.kind === "unknown")
    yield { kind: "unwalked", reason: "unknown-text", by };
  else if (script.kind === "text") {
    yield* nested(walker, script.text, variant, start, filtered, by, {
      files: readsAtStart(start, flags, shell2),
      options: flags.options,
      interactive: flags.starts.interactive
    });
  }
}
function argv0(flags, by) {
  const wrapper = by.wrappers.at(-1);
  if (wrapper?.name !== "exec")
    return flags;
  const read2 = readOptions({ short: "cla:", long: [], permute: false }, wrapper.words.map((word) => ({
    written: word.text,
    value: word.kind === "known" ? word.value : null
  })), 0);
  let login = false;
  if (read2.kind === "unknown-option")
    login = null;
  else
    for (const option of read2.options)
      if (option.name === "-l")
        login = true;
      else if (option.name === "-a" && login === false)
        login = option.value === null ? null : option.value.startsWith("-");
  if (login === false || flags.starts.login === true)
    return flags;
  const starts2 = { ...flags.starts, login };
  return { ...flags, starts: starts2 };
}
var ZSHENV_PATHS = [
  "/etc/zshenv",
  "/etc/zsh/zshenv",
  "/opt/homebrew/etc/zshenv",
  "/usr/local/etc/zshenv"
];
function readsAtStart(start, flags, shell2) {
  const { starts: starts2 } = flags;
  const { login, interactive } = starts2;
  if (shell2 === "login" || login === null || interactive === null)
    return UNKNOWN_FILES;
  const notFollowed = fixedFile({ kind: "not-followed" });
  const files = (...each) => ({
    kind: "files",
    files: each
  });
  const profiles = (noprofile, ...names) => login && !noprofile ? [fixedFile(first("/etc/profile")), homeFile(...names)] : [];
  const unprivileged = (file) => {
    if (!("privileged" in starts2) || starts2.privileged === false)
      return [file];
    if (starts2.privileged)
      return [];
    return [namedUnknown(file)];
  };
  switch (starts2.variant) {
    case "mksh":
      return login || interactive ? files(notFollowed) : NO_FILES;
    case "zsh": {
      if (flags.emulation === null)
        return UNKNOWN_FILES;
      if (flags.emulation === "sh" || flags.emulation === "ksh")
        return login || interactive ? files(notFollowed) : NO_FILES;
      const zshenv = fixedFile({ kind: "build", paths: ZSHENV_PATHS });
      return files(zshenv, ...unprivileged(zdotFile), ...login || interactive ? [notFollowed] : []);
    }
    case "posix":
      return files(...profiles(starts2.noprofile, ".profile"), ...interactive ? unprivileged(variableFile("ENV", "unknown")) : []);
    case "bash":
      break;
  }
  const options = flagged(startOptions("bash", start.environment), flags.options);
  const posix = isBashOptions(options) ? options.posix : null;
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
  mksh: LangVariant.LangMirBSDKorn,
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
  const place2 = PLACE.exec(error.message);
  if (place2 === null || !(error instanceof ParseError) && error.code !== ErrorCode.Language)
    return null;
  return new ShellSyntaxError({
    text,
    variant,
    line: Number(place2[1]),
    column: Number(place2[2]),
    reason: place2[3]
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

// shell-traps.ts
var shell = new ShellParser(await WebAssembly.compile(wasm()));
var HOOK_ENVIRONMENT = {
  variables: new Map([
    ...Object.entries(process.env).flatMap(
      ([name, value]) => value === void 0 || name === "PWD" ? [] : [[name, { kind: "set", value }]]
    ),
    ["HOME", { kind: "set", value: homedir() }]
  ]),
  rest: "unset"
};
var wordText = (word) => word.kind === "known" ? word.value : word.text;
var texts = (command3) => [
  command3.program.value,
  ...command3.args.map(wordText)
];
var commandCwd = (command3) => command3.place.kind === "local" ? command3.place.cwd : null;
function firstOf(stmts, find) {
  let found;
  walk(stmts, (node, parent, prop) => {
    if (found !== void 0) return false;
    found = find(node, parent, prop);
    return found === void 0;
  });
  return found;
}
function literal(script, node) {
  if (!node) return null;
  const word = script.word(node);
  return word.kind === "known" ? word.value : null;
}
var ZSH_MODIFIER = /^(?:[fgw]?[aAcehlPqQrstu]|F[^A-Za-z0-9\s])/;
function modifiedVariable({ stmts }) {
  const found = firstOf(stmts, (node) => {
    if (node.type !== "Word" && node.type !== "DblQuoted") return void 0;
    for (const [i, part] of node.parts.entries()) {
      const next2 = node.parts[i + 1];
      const name2 = part.type === "ParamExp" && part.short && part.param?.value;
      if (!name2 || !/^(?:[A-Za-z_]\w*|\d)$/.test(name2) || next2?.type !== "Lit")
        continue;
      const word = next2.value.match(/^:([A-Za-z]\S*)/)?.[1];
      const modifier2 = word?.match(ZSH_MODIFIER)?.[0];
      if (word && modifier2)
        return {
          name: name2,
          suffix: word.match(/^[A-Za-z][\w.-]*/)?.[0] ?? word,
          modifier: modifier2
        };
    }
    return void 0;
  });
  if (!found) return null;
  const { name, suffix, modifier } = found;
  return `Blocked: zsh reads \`$${name}:${suffix}\` as \`$${name}\` with the \`:${modifier}\` modifier, so the value changes before the command runs. Write \`\${${name}}:${suffix}\`.`;
}
var ZSH_RESERVED = /* @__PURE__ */ new Set(["status", "path"]);
var ZSH_DECLARATIONS = /* @__PURE__ */ new Set(["integer", "float"]);
function assignedNames(node, script) {
  if (node.type === "Assign") return [node.name?.value ?? null];
  if (node.type === "WordIter")
    return [node.name, ...node.names].map((name) => name?.value ?? null);
  if (node.type !== "CallExpr") return [];
  const [program2, ...rest] = node.args.map((word) => literal(script, word));
  if (ZSH_DECLARATIONS.has(program2 ?? ""))
    return rest.map(
      (word) => word?.match(/^([A-Za-z_]\w*)(?:=|$)/)?.[1] ?? null
    );
  if (program2 !== "read") return [];
  const names = [];
  for (let i = 0; i < rest.length; i += 1) {
    const word = rest[i];
    if (word === "-d" || word === "-u") i += 1;
    else if (!word?.startsWith("-")) names.push(word?.split("?")[0] ?? null);
  }
  return names;
}
function reservedAssignment(script) {
  const name = firstOf(
    script.stmts,
    (node) => assignedNames(node, script).find((name2) => ZSH_RESERVED.has(name2 ?? ""))
  );
  if (!name) return null;
  return name === "status" ? "Blocked: zsh keeps `status` for the last exit code and makes it read-only, so this assignment fails. Use another name, such as `run_state`." : "Blocked: zsh ties `path` to PATH, so this assignment replaces PATH and the commands after it are not found. Use another name, such as `file_path`.";
}
var BACKTICK_IN_HEREDOC = "Blocked: in an unquoted heredoc (<<EOF) zsh runs each `...` as a command before cat or the program reads the text. Quote the delimiter: <<'EOF'. If you do need a value in the text, use $( ) and escape every backtick as \\`.";
var BACKTICK_IN_QUOTES = "Blocked: inside double quotes zsh runs each `...` as a command, and the text then holds its output. For text with code spans, use single quotes, or D=$(cat <<'EOF' on one line, the text, then EOF and ) on their own lines. If you meant to run it, use \"$( )\".";
function holder(node, prop) {
  if (node.type === "DblQuoted") return "double";
  if (node.type === "CmdSubst" || node.type === "ProcSubst") return "script";
  return prop === "hdoc" ? "heredoc" : void 0;
}
function backtick({ stmts }) {
  const holders = [];
  let quoted = false;
  let heredoc = false;
  walk(stmts, {
    enter(node, _parent, prop) {
      if (node.type === "CmdSubst" && node.backquotes) {
        if (holders.includes("heredoc")) heredoc = true;
        else if (holders.findLast(Boolean) === "double") quoted = true;
      }
      holders.push(holder(node, prop));
      return !heredoc;
    },
    exit() {
      holders.pop();
      return !heredoc;
    }
  });
  if (heredoc) return BACKTICK_IN_HEREDOC;
  return quoted ? BACKTICK_IN_QUOTES : null;
}
var OTHER_PIPESTATUS = {
  zsh: {
    name: "PIPESTATUS",
    reason: "Blocked: PIPESTATUS is bash; in zsh it is always empty, so the check reads as success. Write $pipestatus[1] (1-based), or set -o pipefail. In a bash script, use a quoted heredoc so that zsh does not expand it first."
  },
  bash: {
    name: "pipestatus",
    reason: "Blocked: pipestatus is zsh; in bash it is always empty, so the check reads as success. Write ${PIPESTATUS[0]} (0-based), or set -o pipefail. In a zsh script, use a quoted heredoc so that bash does not expand it first."
  }
};
function pipestatus({ stmts, variant }) {
  if (variant !== "bash" && variant !== "zsh") return null;
  const { name, reason } = OTHER_PIPESTATUS[variant];
  return firstOf(
    stmts,
    (node) => node.type === "ParamExp" && node.param?.value === name ? reason : void 0
  ) ?? null;
}
var QUALIFIER = /^[-./@=p%*rwxAIERWXsStfugUGoOnLlmacdNDFMTY^:[\],+0-9]+$/;
var OPTION_COMMANDS = /* @__PURE__ */ new Set(["setopt", "unsetopt", "emulate"]);
function optionSetBefore(script, at, option) {
  return firstOf(script.stmts, (node) => {
    if (node.type !== "CallExpr" || node.start >= at) return void 0;
    const [name, ...words] = node.args.map(
      (word) => literal(script, word)?.toLowerCase().replaceAll("_", "") ?? ""
    );
    if (!OPTION_COMMANDS.has(name ?? "")) return void 0;
    return name === "emulate" || words.includes(name === "setopt" ? option : `no${option}`) ? true : void 0;
  }) ?? false;
}
function bareQualifier(script) {
  const remedy = "the word matches nothing, and a loop runs once on the literal pattern. Use find <dir> -maxdepth 1, or ls -A <dir> | while read -r n.";
  return firstOf(script.stmts, (node, parent, prop) => {
    if (node.type !== "Word" || parent?.type === "Assign" && prop === "value")
      return void 0;
    const last = node.parts.at(-1);
    const before = node.parts.at(-2);
    if (last?.type !== "Lit" || before?.type !== "Lit") return void 0;
    const qualifier = last.value.match(/^\(([^)]*)\)$/)?.[1];
    const globbed = node.parts.some(
      (part) => part !== last && part.type === "Lit" && /[*?\]]/.test(part.value.replaceAll(/\\./gs, ""))
    );
    if (qualifier === void 0 || !globbed) return void 0;
    const prefix = spelled(script, { start: node.start, end: last.start });
    if (qualifier.startsWith("#q"))
      return optionSetBefore(script, last.start, "extendedglob") ? void 0 : `Blocked: \`${prefix}(${qualifier})\` needs extendedglob, which is off here, so ${remedy}`;
    if (!QUALIFIER.test(qualifier) || optionSetBefore(script, last.start, "bareglobqual"))
      return void 0;
    return `Blocked: the Bash tool's zsh runs with NO_BARE_GLOB_QUAL, so \`(${qualifier})\` in \`${prefix}(${qualifier})\` is not a glob qualifier: ${remedy}`;
  }) ?? null;
}
function trap2(script) {
  const zsh = script.variant === "zsh";
  const checks = [
    ...zsh ? [modifiedVariable, reservedAssignment] : [],
    backtick,
    pipestatus,
    ...zsh && script.depth === 0 ? [bareQualifier] : []
  ];
  for (const check of checks) {
    const reason = check(script);
    if (reason) return reason;
  }
  return null;
}
var SED_IN_PLACE = "Blocked: sed -i differs between GNU sed (Linux) and BSD sed (macOS). Write `sed -i.bak 's/a/b/' file && rm file.bak`, which both read the same way, or edit the file with the Edit tool.";
var isSed = (word) => /^(?:\/usr\/bin\/)?sed$/.test(word);
function sedAt(words) {
  if (words[0]?.split("/").at(-1) === "fd") return words.findIndex(isSed);
  return words[0] !== void 0 && isSed(words[0]) ? 0 : -1;
}
function sedInPlace(call2) {
  if (call2.place.kind === "remote") return void 0;
  const words = texts(call2);
  const at = sedAt(words);
  if (at === -1) return void 0;
  for (let k = at + 1; k < words.length; k += 1) {
    const word = words[k];
    if (word === "-e" || word === "-f") {
      k += 1;
      continue;
    }
    if (word.startsWith("--in-place")) return SED_IN_PLACE;
    if (!word.startsWith("-")) return void 0;
    if (/^-[A-Za-dg-z]*i$/.test(word)) return SED_IN_PLACE;
  }
  return void 0;
}
function runs2(call2, node, test) {
  let found = false;
  walk(node, (child) => {
    if (found) return false;
    found = child.type === "Stmt" && test(statementWords(call2, child));
    return !found;
  });
  return found;
}
var frameStmt = (frame) => frame.kind === "list" ? frame.list[frame.index] : frame.side === "x" ? frame.cmd.x : frame.cmd.y;
function loopsAround(call2) {
  const loops = [];
  const paths = [call2.path];
  for (let around = call2.substitution; around; around = around.outer)
    paths.push(around.path);
  for (const path of paths)
    for (const [i, frame] of path.entries()) {
      if (i === 0 || frame.kind !== "list") continue;
      let holder2 = frameStmt(path[i - 1])?.cmd;
      if (holder2?.type === "TimeClause" || holder2?.type === "CoprocClause")
        holder2 = holder2.stmt?.cmd;
      else if (holder2?.type === "FuncDecl") holder2 = holder2.body?.cmd;
      if (holder2?.type === "WhileClause" && (holder2.cond === frame.list || holder2.do === frame.list))
        loops.push(holder2);
      else if (holder2?.type === "ForClause" && holder2.do === frame.list)
        loops.push(holder2);
    }
  return loops;
}
function piped2(call2, side) {
  const top = pipeTop(call2);
  if (top === null) return [];
  return call2.path.slice(top).flatMap((frame) => {
    if (frame.kind !== "binary" || !isPipe(frame.cmd)) return [];
    if (side === "after")
      return frame.side === "x" && frame.cmd.y ? [frame.cmd.y] : [];
    return frame.side === "y" && frame.cmd.x ? [frame.cmd.x] : [];
  });
}
var PGREP_VALUE_FLAGS = /* @__PURE__ */ new Set([
  "-d",
  "-F",
  "-G",
  "-g",
  "-J",
  "-M",
  "-N",
  "-P",
  "-t",
  "-U",
  "-u",
  "-L"
]);
function pgrepCall(call2) {
  const words = call2.args;
  let flags = "";
  for (let i = 0; i < words.length; i += 1) {
    const text = wordText(words[i]);
    if (!text.startsWith("-") || text.length === 1)
      return { flags, pattern: words[i] };
    flags += text.slice(1);
    if (PGREP_VALUE_FLAGS.has(text)) i += 1;
  }
  return { flags, pattern: void 0 };
}
function pgrepWatcher(call2) {
  if (call2.program.value !== "pgrep") return void 0;
  const { flags, pattern } = pgrepCall(call2);
  if (!flags.includes("f") || pattern === void 0) return void 0;
  if (!loopsAround(call2).some(({ type }) => type === "WhileClause"))
    return void 0;
  if (pattern.kind === "unknown") return void 0;
  const source = pattern.value;
  let matcher;
  try {
    matcher = new RegExp(source);
  } catch {
    return void 0;
  }
  return matcher.test(call2.script.text) ? "Blocked: this loop waits on a `pgrep -f` pattern that matches its own text, so a second such shell keeps it alive for ever. Wait on the PID (`while kill -0 <pid> 2>/dev/null; do sleep 5; done`), or with no PID bracket one letter: `pgrep -f '[n]x run a:test'`." : void 0;
}
var KILL_BY_PATTERN = "Blocked: this kill picks targets by a pattern, so it can hit other sessions' runs and any shell holding that text. List them with `pgrep -fl <pattern>`, then run `kill <pids you started>` in its own call (for children of your own PID use `pgrep -P <pid>`).";
var KILL_TIMEOUT = "Blocked: `timeout -s KILL` around nx leaves its test running: nx starts the test runner in a process group of its own, which the KILL never reaches, so it runs on as an orphan. Use the default signal (`gtimeout 900 npx nx run \u2026`): nx stops its tasks on TERM. Add `-k 30` to kill what is left 30 s after the TERM.";
var NX_LAUNCHERS = ["npx", "pnpm", "pnpx", "yarn", "bunx"];
var KILL_SIGNAL = /^(?:SIG)?KILL$|^9$/;
function killTimeoutIn(words) {
  const at = words.findIndex(
    (word) => /^g?timeout$/.test(word.split("/").at(-1) ?? "")
  );
  if (at < 0) return false;
  for (let i = at + 1; i < words.length && words[i].startsWith("-"); i += 1) {
    const word = words[i];
    if (word === "-s" || word === "--signal") {
      if (KILL_SIGNAL.test(words[i + 1] ?? "")) return true;
      i += 1;
    } else if (word.startsWith("--signal="))
      return KILL_SIGNAL.test(word.slice("--signal=".length));
    else if (word.startsWith("-s") && KILL_SIGNAL.test(word.slice(2)))
      return true;
    else if (word === "-k" || word === "--kill-after") i += 1;
  }
  return false;
}
function killTimeoutAroundRunner(call2) {
  const [program2, ...args] = texts(call2);
  const nx = program2 === "nx" || NX_LAUNCHERS.includes(program2 ?? "") && args.find((word) => !word.startsWith("-")) === "nx";
  if (!nx) return void 0;
  const wrappers = call2.wrappers.flatMap(({ name, words }) => [
    name,
    ...words.map(wordText)
  ]);
  return killTimeoutIn(wrappers) ? KILL_TIMEOUT : void 0;
}
function killProbe(words) {
  const [first2, second] = words.slice(1);
  return first2 === "-0" || first2 === "-s" && second === "0";
}
var kills = (words) => words[0] === "kill" && !killProbe(words);
function selectsByPattern(call2) {
  const [name, ...args] = texts(call2);
  if (name === "pgrep")
    return !(args.at(-1) ?? "").endsWith("$") && (args.some((arg) => /^-[a-zA-Z]*f/.test(arg)) || !args.some((arg) => /^-[a-zA-Z]*[Px]/.test(arg)));
  return name === "ps" && !args.some((arg) => /^-p\b/.test(arg)) && piped2(call2, "after").some(
    (stmt) => runs2(call2, stmt, ([program2]) => program2 === "grep")
  );
}
function selectionKilled(call2, chosen) {
  for (let around = call2.substitution; around; around = around.outer) {
    const cmd = around.stmt.cmd;
    if (cmd?.type === "CallExpr" && cmd.args.length > 0) {
      if (kills(statementWords(call2, around.stmt))) return true;
    } else if (cmd?.type === "CallExpr" || cmd?.type === "DeclClause") {
      for (const assign of cmd.type === "CallExpr" ? cmd.assigns : cmd.args)
        if (assign.name && holdsSubstitution(assign.value))
          chosen.add(assign.name.value);
    } else if (cmd?.type === "ForClause" && cmd.loop?.type === "WordIter") {
      if (cmd.loop.name) chosen.add(cmd.loop.name.value);
    }
  }
  let killed = false;
  walk(piped2(call2, "after"), (node) => {
    if (killed) return false;
    if (node.type === "Stmt") {
      const words = statementWords(call2, node);
      const at = words[0] === "xargs" ? words.indexOf("kill") : -1;
      killed = at !== -1 && kills(words.slice(at));
    } else if (node.type === "WhileClause") {
      const [name, ...operands2] = statementWords(call2, node.cond[0] ?? null);
      const variable = operands2.find((word) => !word.startsWith("-"));
      if (name === "read" && variable) chosen.add(variable);
    }
    return !killed;
  });
  return killed;
}
function holdsSubstitution(word) {
  let found = false;
  walk(word, (node) => {
    found ||= node.type === "CmdSubst";
    return !found;
  });
  return found;
}
function readsVariable(word, names) {
  let found = false;
  walk(word, (node) => {
    found ||= node.type === "ParamExp" && names.has(node.param?.value ?? "");
    return !found;
  });
  return found;
}
function killByPattern(call2, chosen) {
  const names = chosen.get(call2.script) ?? /* @__PURE__ */ new Set();
  chosen.set(call2.script, names);
  if (selectsByPattern(call2) && selectionKilled(call2, names))
    return KILL_BY_PATTERN;
  if (!kills(texts(call2))) return void 0;
  return call2.args.some(({ node }) => readsVariable(node, names)) ? KILL_BY_PATTERN : void 0;
}
var REGISTRY_READS = /* @__PURE__ */ new Set(["view", "info", "show", "v"]);
function readsZukhrufRelease(words) {
  const [subcommand, ...rest] = words.slice(1).filter((word) => !word.startsWith("-"));
  return REGISTRY_READS.has(subcommand ?? "") && rest.some((word) => word.startsWith("@zukhruf/"));
}
var RELEASE_WAIT = 'Blocked: this Bash loop polls npm for a zukhruf release. Watch the release with the Monitor tool instead: its watch is time-capped (`timeout_ms`, 30 minutes at most) and tells the session when npm has the version. To pick the work up later, file the consumer\'s pin as an agent-backlog item with `--published "@zukhruf/<pkg>@>=<next>"`, which marks the item ready when npm has it but notifies no session. See memory no-waiting-on-releases.';
function zukhrufReleaseWait(call2) {
  const words = texts(call2);
  if (words[0] !== "npm" || !readsZukhrufRelease(words)) return void 0;
  if (call2.repeated) return RELEASE_WAIT;
  return loopsAround(call2).some(
    (loop2) => loop2.type === "WhileClause" || runs2(call2, loop2.do, ([program2]) => program2 === "sleep")
  ) ? RELEASE_WAIT : void 0;
}
var LAUNCHERS = /* @__PURE__ */ new Set(["pnpm", "yarn"]);
function programWords(words) {
  let i = 0;
  if (LAUNCHERS.has(words[0] ?? ""))
    for (i = 1; words[i]?.startsWith("-"); i += 1) ;
  return words.slice(i).map((word) => word.split("/").pop());
}
function testOrBuild(words) {
  const [first2, second] = words;
  if (first2 === "nx") {
    if ([
      "run",
      "run-many",
      "affected",
      "test",
      "build",
      "lint",
      "typecheck",
      "e2e"
    ].includes(second))
      return "nx";
    return second && /^[@\w./-]+:[\w:-]+$/.test(second) ? "nx" : null;
  }
  if (first2 === "node" && words.includes("--test")) return "node --test";
  if (first2 === "cargo" && ["test", "build", "check", "clippy", "nextest", "run"].includes(second))
    return "cargo";
  if (first2 === "gh" && second === "run" && words[2] === "watch" && words.includes("--exit-status"))
    return "gh run watch";
  return null;
}
function verification(words) {
  if (testOrBuild(words)) return true;
  const [first2, second] = words;
  if (first2 === "tsc" || first2 === "eslint") return true;
  if (first2 === "prettier") return words.includes("--check");
  return first2 === "npm" && (second === "test" || second === "run" && /^(test|build|lint|typecheck)/.test(words[2] ?? ""));
}
function gitSubcommand(words) {
  if (words[0] !== "git") return null;
  let i = 1;
  while (i < words.length && (words[i].startsWith("-") || words[i - 1] === "-C" || words[i - 1] === "-c"))
    i += 1;
  return words[i] ?? null;
}
function mutation(words) {
  const [first2, second, third] = words;
  if (first2 === "git") {
    const subcommand = gitSubcommand(words);
    return subcommand && ["push", "commit", "pull", "merge", "rebase"].includes(subcommand) ? `git ${subcommand}` : null;
  }
  if (first2 === "gh" && (second === "pr" && ["merge", "create", "close", "edit"].includes(third) || second === "release" && third === "create" || second === "workflow" && third === "run"))
    return `gh ${second} ${third}`;
  if (first2 === "npm" && second === "publish") return "npm publish";
  if (first2 === "pulumi" && ["up", "destroy", "refresh"].includes(second))
    return `pulumi ${second}`;
  if (first2 === "gcloud" && words.some(
    (word) => ["deploy", "create", "delete", "update"].includes(word)
  ))
    return "gcloud";
  if (first2 === "docker" && ["push", "build", "compose"].includes(second))
    return `docker ${second}`;
  if (first2 === "kubectl" && ["apply", "delete"].includes(second))
    return `kubectl ${second}`;
  if (first2 === "terraform" && ["apply", "destroy"].includes(second))
    return `terraform ${second}`;
  return null;
}
var isPipe = (cmd) => cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll;
var isAndOr = (cmd) => cmd.op === BinCmdOperator.AndStmt || cmd.op === BinCmdOperator.OrStmt;
var binaryOf = (stmt) => stmt?.cmd?.type === "BinaryCmd" ? stmt.cmd : null;
var pipeFrame = (frame) => frame?.kind === "binary" && isPipe(frame.cmd);
var andOrFrame = (frame) => frame?.kind === "binary" && isAndOr(frame.cmd);
function rawWords(call2, stmt) {
  const [command3] = (stmt && call2.commands.get(stmt)) ?? [];
  return command3 ? texts(command3) : [];
}
var statementWords = (call2, stmt) => programWords(rawWords(call2, stmt));
function firstCommand(stmt) {
  let at = stmt;
  for (; ; ) {
    const cmd = at?.cmd;
    if (cmd?.type === "BinaryCmd") at = cmd.x;
    else if ((cmd?.type === "Subshell" || cmd?.type === "Block") && cmd.stmts.length > 0)
      at = cmd.stmts[0];
    else return at;
  }
}
function lastCommand(stmt) {
  let at = stmt;
  for (let cmd = binaryOf(at); cmd && isPipe(cmd); cmd = binaryOf(at))
    at = cmd.y;
  return at;
}
function pipeTop(call2) {
  const { path } = call2;
  let at = path.length - 1;
  while (at >= 0 && path[at].kind === "list") at -= 1;
  if (!pipeFrame(path[at])) return null;
  while (pipeFrame(path[at - 1])) at -= 1;
  return at;
}
function headedPipe(call2) {
  const top = pipeTop(call2);
  const frame = top === null ? void 0 : call2.path[top];
  return frame?.kind === "binary" && firstCommand(frame.cmd.x) === call2.stmt ? top : null;
}
function statementAt(call2, at) {
  const { path } = call2;
  if (at === path.length) return call2.stmt;
  const frame = path[at];
  const parent = path[at - 1];
  let stmt = parent?.kind === "list" ? parent.list[parent.index] : parent?.side === "x" ? parent.cmd.x : parent?.cmd.y ?? null;
  const holder2 = stmt?.cmd;
  if (holder2?.type === "FuncDecl") stmt = holder2.body;
  else if (holder2?.type === "TimeClause" || holder2?.type === "CoprocClause")
    stmt = holder2.stmt;
  const cmd = stmt?.cmd;
  if (frame.kind === "binary") return cmd === frame.cmd ? stmt : null;
  return (cmd?.type === "Subshell" || cmd?.type === "Block") && cmd.stmts === frame.list ? stmt : null;
}
function andOrSteps(stmt) {
  if (stmt === null) return [];
  const body = stmt.cmd?.type === "FuncDecl" ? stmt.cmd.body : null;
  const chained = binaryOf(body);
  if (chained && isAndOr(chained)) {
    const [definition, ...rest] = andOrSteps(body);
    return [{ stmt, op: definition.op }, ...rest];
  }
  const cmd = binaryOf(stmt);
  if (!cmd || !isAndOr(cmd)) return [{ stmt, op: null }];
  const left = andOrSteps(cmd.x);
  const last = left.at(-1);
  if (last) last.op = cmd.op === BinCmdOperator.AndStmt ? "&&" : "||";
  return [...left, ...andOrSteps(cmd.y)];
}
function place(call2, at) {
  const unit = statementAt(call2, at);
  let root = at;
  while (andOrFrame(call2.path[root - 1])) root -= 1;
  const steps = andOrSteps(root === at ? unit : statementAt(call2, root));
  const index = steps.findIndex(({ stmt }) => stmt === unit);
  return unit === null || index === -1 ? null : { steps, index, outer: root - 1 };
}
function following(call2, at) {
  const where = place(call2, at);
  if (where === null) return null;
  const { steps, index, outer } = where;
  const step = steps[index];
  if (step.op) return { op: step.op, next: steps[index + 1].stmt };
  const frame = call2.path[outer];
  if (frame?.kind !== "list") return { op: "end" };
  if (frame.list[frame.index].background) return { op: "&" };
  const next2 = frame.list[frame.index + 1];
  if (next2) return { op: ";", next: next2 };
  return statementAt(call2, outer) ? following(call2, outer) : { op: "end" };
}
function preceding(call2, at) {
  const where = place(call2, at);
  if (where === null || where.index !== 0) return null;
  const frame = call2.path[where.outer];
  if (frame?.kind !== "list") return null;
  if (frame.index > 0) return frame;
  return statementAt(call2, where.outer) ? preceding(call2, where.outer) : null;
}
function lastPipeline(stmt) {
  let at = stmt;
  for (; ; ) {
    const cmd = at.cmd;
    if (cmd?.type === "BinaryCmd" && isAndOr(cmd) && cmd.y) at = cmd.y;
    else if ((cmd?.type === "Subshell" || cmd?.type === "Block") && cmd.stmts.length > 0)
      at = cmd.stmts.at(-1);
    else if (cmd?.type === "CallExpr" && cmd.args.length === 0 && cmd.assigns.length === 1) {
      const part = cmd.assigns[0].value?.parts[0];
      if (part?.type !== "CmdSubst" || part.stmts.length === 0) return at;
      at = part.stmts.at(-1);
    } else return at;
  }
}
function firstStep(stmt) {
  const first2 = firstCommand(stmt);
  const cmd = first2?.cmd;
  if (cmd?.type === "IfClause" || cmd?.type === "WhileClause")
    return firstStep(cmd.cond[0] ?? null);
  if (cmd?.type === "ForClause") return cmd.loop;
  if (cmd?.type === "CaseClause") return cmd.word;
  return first2;
}
function later(call2, at) {
  const out = [];
  for (let i = at - 1; i >= 0; i -= 1) {
    const frame = call2.path[i];
    if (frame.kind === "list") out.push(...frame.list.slice(frame.index + 1));
    else if (frame.side === "x" && frame.cmd.y) out.push(frame.cmd.y);
  }
  return out;
}
function readsPipestatusIn(stmts) {
  let found = false;
  walk(stmts, (node) => {
    if (found) return false;
    found = node.type === "ParamExp" && /^pipestatus$/i.test(node.param?.value ?? "");
    return !found;
  });
  return found;
}
function readsStatus(node) {
  let found = false;
  walk(node, (node2) => {
    if (found || node2.type === "CmdSubst") return false;
    found = node2.type === "ParamExp" && node2.param?.value === "?";
    return !found;
  });
  return found;
}
var optionName2 = (word) => word.toLowerCase().replaceAll("_", "");
function setsPipefail(words) {
  if (words[0] === "setopt")
    return words.slice(1).some((word) => optionName2(word) === "pipefail");
  return words[0] === "set" && words.some(
    (word, i) => i > 1 && optionName2(word) === "pipefail" && /^-\w*o$/.test(words[i - 1])
  );
}
var PIPEFAIL_SHELLS = /* @__PURE__ */ new Set(["bash", "zsh", "ksh", "mksh", "sh", "dash"]);
function startsWithPipefail(command3) {
  const words = texts(command3);
  return PIPEFAIL_SHELLS.has(basename(words[0])) && words.some(
    (word, i) => i > 1 && optionName2(word) === "pipefail" && /^-\w*o$/.test(words[i - 1])
  );
}
function hiddenFailure(call2, pipefail) {
  const words = programWords(texts(call2));
  if (setsPipefail(words)) {
    pipefail.add(call2.script);
    return void 0;
  }
  const head = headedPipe(call2);
  const piped3 = head !== null && !pipefail.has(call2.script) ? head : null;
  const unread2 = piped3 !== null && !readsPipestatusIn(later(call2, piped3)) ? piped3 : null;
  if (unread2 !== null) {
    const gated = gatedOnPipedRun(call2, words, unread2) ?? gatedOnPipedMutation(call2, words, unread2);
    if (gated !== void 0) return gated;
  }
  return commitAfterVerification(call2, words) ?? mutationThenSemicolon(call2, words) ?? (piped3 === null ? void 0 : exitAfterPipe(call2, words, piped3)) ?? privateIndexGate(call2, words) ?? (unread2 === null ? void 0 : pipedWatch(call2, words, unread2));
}
function statusPlace(call2, head) {
  const holder2 = call2.substitution;
  const cmd = holder2?.stmt.cmd;
  const part = cmd?.type === "CallExpr" && cmd.args.length === 0 ? cmd.assigns.flatMap((assign) => assign.value?.parts ?? []).flatMap((p) => p.type === "DblQuoted" ? p.parts : [p]).findLast((p) => p.type === "CmdSubst") : void 0;
  const scope = call2.path[0];
  const last = part?.type === "CmdSubst" && scope?.kind === "list" && part.stmts === scope.list ? part.stmts.at(-1) : void 0;
  if (!holder2 || !last || following(call2, head)?.op !== "end" || lastPipeline(last) !== statementAt(call2, head))
    return { call: call2, at: head };
  const { stmt, path, outer } = holder2;
  return {
    call: { ...call2, stmt, path, substitution: outer },
    at: path.length
  };
}
function gatedOnPipedRun(call2, words, head) {
  if (!testOrBuild(words) || words.includes("--help")) return void 0;
  const pipe = call2.path[head];
  const status = statusPlace(call2, head);
  if (pipe?.kind !== "binary" || following(status.call, status.at)?.op !== "&&")
    return void 0;
  const filter = rawWords(call2, lastCommand(pipe.cmd.y));
  if (/^(grep|rg|egrep)$/.test(filter[0] ?? "")) {
    if (filter.some((word) => /^-[a-zA-Z]*q/.test(word) || word === "--quiet"))
      return void 0;
    const pattern = filter.slice(1).filter((word) => !word.startsWith("-")).join(" ");
    if (pattern && !/err|fail|✖|warn/i.test(pattern)) return void 0;
  }
  return "Blocked: a pipe after a test or build hides its exit status, so the `&&` step runs after a failure. Write `cmd > <scratch>/x.log 2>&1 && next`, or put `set -o pipefail;` first and drop any `| head`, which then fails with 141.";
}
function laterMutation(words) {
  const [first2, second, third] = words;
  if (first2 === "git")
    return ["commit", "push", "merge", "rebase", "cherry-pick"].includes(
      gitSubcommand(words) ?? ""
    );
  if (first2 === "echo" || first2 === "printf" || first2 === "print")
    return /\b(pushed|committed|merged|deployed|released|published|done|ok|success\w*|landed)\b/i.test(
      words.slice(1).join(" ")
    );
  return first2 === "agent-backlog" && second === "items" && third === "complete" || first2 === "npm" && second === "publish" || first2 === "gh" && (second === "pr" && ["merge", "create"].includes(third) || second === "release" && third === "create") || first2 === "pulumi" && ["up", "destroy"].includes(second) || first2 === "nx" && second === "release";
}
function gatedOnPipedMutation(call2, words, head) {
  const changed = mutation(words);
  if (!changed || changed === "git commit") return void 0;
  if (words.includes("--dry-run") || words.includes("-n") && changed.startsWith("git "))
    return void 0;
  const status = statusPlace(call2, head);
  const at = place(status.call, status.at);
  if (!at) return void 0;
  for (let i = at.index; at.steps[i].op === "&&"; i += 1) {
    const step = statementWords(call2, firstCommand(at.steps[i + 1].stmt));
    if (laterMutation(step))
      return `Blocked: the pipe hides the exit status of \`${changed}\`, so the next step runs after a failure. Drop the pipe, or put \`set -o pipefail;\` first.`;
  }
  return void 0;
}
function nextMutation(words) {
  const [first2, second, third] = words;
  if (first2 === "git")
    return ["commit", "push", "merge"].includes(gitSubcommand(words) ?? "");
  return first2 === "agent-backlog" && second === "items" && third === "complete" || first2 === "npm" && second === "publish" || first2 === "gh" && (second === "pr" && third === "merge" || second === "release" && third === "create");
}
function mutationThenSemicolon(call2, words) {
  if (!["commit", "push", "merge", "pull"].includes(gitSubcommand(words) ?? ""))
    return void 0;
  if (words.includes("--dry-run") || words.includes("--help")) return void 0;
  const next2 = following(call2, pipeTop(call2) ?? call2.path.length);
  return next2?.op === ";" && nextMutation(statementWords(call2, firstCommand(next2.next))) ? "Blocked: a commit can be refused, and `;` runs the next step anyway. Chain with `&&`, or use one Bash call per commit and read each result." : void 0;
}
var ECHO_STEPS = /* @__PURE__ */ new Set(["echo", "printf", ":", "true"]);
function commitAfterVerification(call2, words) {
  if (gitSubcommand(words) !== "commit" || words.includes("--dry-run"))
    return void 0;
  const top = pipeTop(call2);
  if (top !== null && headedPipe(call2) === null) return void 0;
  const before = preceding(call2, top ?? call2.path.length);
  if (before === null) return void 0;
  for (let i = before.index - 1; i >= 0; i -= 1) {
    const stmt = before.list[i];
    if (stmt.background) return void 0;
    const last = lastPipeline(stmt);
    const echo = ECHO_STEPS.has(rawWords(call2, lastCommand(last))[0] ?? "");
    if (echo && last === stmt && binaryOf(stmt) === null) continue;
    if (echo || !verification(statementWords(call2, firstCommand(last))))
      return void 0;
    return "Blocked: a verification followed by `;` does not stop the commit. Write `verify && git commit \u2026`.";
  }
  return void 0;
}
var FIRST_STATUS = {
  zsh: "${pipestatus[1]}",
  bash: "${PIPESTATUS[0]}",
  mksh: "${PIPESTATUS[0]}",
  posix: null
};
function exitAfterPipe(call2, words, head) {
  if (!testOrBuild(words) && !mutation(words) && !verification(words))
    return void 0;
  const next2 = following(call2, head);
  if (next2?.op !== ";" || !readsStatus(firstStep(next2.next))) return void 0;
  const firstStatus = FIRST_STATUS[call2.script.variant];
  const advice = firstStatus === null ? "Redirect the run to a file." : `Write \`${firstStatus}\`, or redirect to a file.`;
  return `Blocked: \`$?\` here is the status of the last filter, not of the run. ${advice}`;
}
function pipedWatch(call2, words, head) {
  if (testOrBuild(words) !== "gh run watch" || words.includes("--help"))
    return void 0;
  const viewed = later(call2, head).some(
    (stmt) => runs2(
      call2,
      stmt,
      ([gh, run, view]) => gh === "gh" && run === "run" && view === "view"
    )
  );
  return viewed ? void 0 : "Blocked: `--exit-status` exists only for its exit code, and a pipe replaces it. Drop the pipe, or use `gh run view <id> --json status,conclusion`.";
}
function fastWatch(call2) {
  const words = programWords(texts(call2));
  const [gh, run, watch, ...args] = words;
  if (gh !== "gh" || run !== "run" || watch !== "watch") return void 0;
  const { values: values4 } = parseArgs({
    args,
    options: {
      interval: { type: "string", short: "i" },
      help: { type: "boolean" }
    },
    strict: false,
    allowPositionals: true
  });
  if (values4.help === true || Number(values4.interval) >= 60) return void 0;
  return "Blocked: `gh run watch` polls every 3 s unless told otherwise, and those polls spend the account's shared 5,000/hour GitHub REST quota (#7598). Add `--interval 60` or more.";
}
function privateIndexGate(call2, words) {
  if (words[0] !== "nx" || !["affected", "run-many"].includes(words[1]))
    return void 0;
  const targets = words.flatMap(
    (word, i) => word === "-t" || word === "--target" || word === "--targets" ? [words[i + 1] ?? ""] : word.startsWith("--target") ? [word.split("=")[1] ?? ""] : []
  );
  if (!targets.some((target2) => target2.split(",").includes("test")))
    return void 0;
  const index = call2.place.kind === "local" ? call2.place.environment.variables.get("GIT_INDEX_FILE") : void 0;
  return index !== void 0 && index.kind !== "unset" ? "Blocked: GIT_INDEX_FILE reaches a whole-suite test run, and every git process the tests start inherits it, their temp repos too, so tests fail falsely (4 false failures on 2026-11-28, #6392). Run the gate on the normal index; set GIT_INDEX_FILE only on the one test that must read the private index: nx run <project>:test -- <file>." : void 0;
}
var RELEASE_ROUTE = "push the package (a push to its main releases it), then `npm install` the published version (`npm view <pkg> version` shows when npm has it)";
var SCRATCH_ROOTS = [
  tmpdir(),
  "/tmp",
  "/private/tmp",
  "/var/folders",
  "/private/var/folders",
  join2(homedir(), ".claude/scratch")
].filter((root) => Boolean(root)).map((root) => resolve3(root));
var inScratch = (folder) => `${folder}/`.includes("/scratchpad/") || SCRATCH_ROOTS.some(
  (root) => folder === root || folder.startsWith(`${root}/`)
);
function values3(call2) {
  return [
    call2.program.value,
    ...call2.args.map((word) => word.kind === "known" ? word.value : null)
  ];
}
function linkDestination(words) {
  let symbolic = false;
  let folder;
  const operands2 = [];
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i] ?? null;
    if (word === null) operands2.push(word);
    else if (word === "--") {
      operands2.push(...words.slice(i + 1));
      break;
    } else if (word.startsWith("--")) {
      if (word === "--symbolic") symbolic = true;
      else if (word.startsWith("--target-directory="))
        folder = word.slice("--target-directory=".length);
      else if (word === "--target-directory") folder = words[i += 1];
      else if (word === "--suffix") i += 1;
    } else if (word.startsWith("-") && word.length > 1) {
      for (let k = 1; k < word.length; k += 1) {
        if (word[k] === "s") symbolic = true;
        if (word[k] !== "t" && word[k] !== "S") continue;
        const value = word.slice(k + 1) || words[i += 1];
        if (word[k] === "t") folder = value;
        break;
      }
    } else operands2.push(word);
  }
  if (!symbolic) return null;
  if (folder !== void 0)
    return operands2.length > 0 ? { word: folder, folder: true } : null;
  return operands2.length > 1 ? { word: operands2.at(-1), folder: operands2.length > 2 } : null;
}
function nodeModulesSymlink(call2, cwd) {
  if (call2.program.value !== "ln" || cwd === null) return void 0;
  const destination = linkDestination(values3(call2).slice(1));
  if (!destination || destination.word === null) return void 0;
  const resolved = resolve3(cwd, destination.word);
  const holder2 = destination.folder || destination.word.endsWith("/") ? resolved : dirname(resolved);
  const segments = holder2.split("/");
  const nodeModules = segments.indexOf("node_modules");
  if (nodeModules === -1 || inScratch(segments.slice(0, nodeModules).join("/") || "/"))
    return void 0;
  return `Blocked: this \`ln -s\` makes a link by hand in ${holder2}; npm never records it and the next \`npm install\` deletes it. Run \`npm install\` at the repo root for this repo's own workspaces, and \`npm rebuild <pkg>\` for a \`.bin\` link. For another checkout's package, ${RELEASE_ROUTE}. Links in a scratch folder are allowed.`;
}
var BACKUP_NAME = /\.(?:bak|orig|keep)$/;
function trackedFile(file) {
  if (inScratch(dirname(file))) return false;
  return spawnSync("git", ["ls-files", "--error-unmatch", "--", file], {
    cwd: dirname(file),
    stdio: "ignore"
  }).status === 0;
}
function backupOfTrackedFile(call2, cwd) {
  const name = call2.program.value;
  if (name !== "cp" && name !== "mv" || cwd === null) return void 0;
  const operands2 = values3(call2).slice(1).filter((word) => !word?.startsWith("-"));
  const backup = operands2.at(-1);
  if (operands2.length < 2 || !backup || !BACKUP_NAME.test(backup))
    return void 0;
  for (const source of operands2.slice(0, -1)) {
    if (source === null) continue;
    const file = resolve3(cwd, source);
    if (!trackedFile(file)) continue;
    return `Blocked: this saves a backup of ${file}, a file git tracks, to rewrite it in place. In a shared checkout every peer's build, test and commit sees the rewritten file, and an interrupted restore leaves it there. Git already holds the original (\`git show HEAD:<path>\`). To break code for a test, use write-test's mutate.mjs, which breaks it in memory; to trace, use a test or a debugger, not a write into the shared file. A backup in a scratch folder is allowed.`;
  }
  return void 0;
}
var UNRELEASED = `Blocked: this consumes an unreleased package from another checkout (\`npm link <pkg>\`, or \`npm install\` of a path outside this repo). Instead, ${RELEASE_ROUTE}.`;
var NPM_LINK = /* @__PURE__ */ new Set(["link", "ln"]);
var NPM_INSTALL = /* @__PURE__ */ new Set([
  "install",
  "i",
  "add",
  "in",
  "ins",
  "inst",
  "insta",
  "instal",
  "isnt",
  "isnta",
  "isntal",
  "isntall",
  "install-test",
  "it"
]);
var NPM_VALUE_OPTIONS = /* @__PURE__ */ new Set([
  "-w",
  "--workspace",
  "-C",
  "--prefix",
  "-L",
  "--location",
  "--tag",
  "--registry",
  "--omit",
  "--include",
  "--install-strategy",
  "--loglevel",
  "--cache",
  "--userconfig",
  "--globalconfig",
  "--save-prefix",
  "--before",
  "--min-release-age",
  "--allow-scripts",
  "--cpu",
  "--os",
  "--libc",
  "--lockfile-version",
  "--script-shell",
  "--otp"
]);
function npmCall(words) {
  const operands2 = [];
  let prefix;
  let global = false;
  for (let i = 1; i < words.length; i += 1) {
    const word = words[i] ?? null;
    if (word === null) operands2.push(word);
    else if (NPM_VALUE_OPTIONS.has(word)) {
      const value = words[i += 1];
      if (word === "-C" || word === "--prefix") prefix = value;
      if ((word === "-L" || word === "--location") && value === "global")
        global = true;
    } else if (word.startsWith("--prefix="))
      prefix = word.slice("--prefix=".length);
    else if (word === "-g" || word === "--global" || word === "--location=global")
      global = true;
    else if (!word.startsWith("-")) operands2.push(word);
  }
  const [subcommand, ...rest] = operands2;
  return { subcommand, operands: rest, prefix, global };
}
function checkoutRoot(folder) {
  for (let dir = folder; ; dir = dirname(dir)) {
    if (existsSync(join2(dir, ".git"))) return dir;
    if (dirname(dir) === dir) return null;
  }
}
function installPath(operand, pwd) {
  const file = operand.match(/^file:(?:\/\/(?=\/))?(.*)$/s);
  const spec = file ? file[1] : operand;
  if (!file && !/^(?:[./]|~\/)/.test(spec)) return null;
  return resolve3(
    pwd,
    spec.startsWith("~/") ? join2(homedir(), spec.slice(2)) : spec
  );
}
function unreleasedPackage(call2, cwd) {
  if (call2.program.value !== "npm") return void 0;
  const npm = npmCall(values3(call2));
  const { subcommand } = npm;
  if (subcommand === void 0 || subcommand === null) return void 0;
  if (NPM_LINK.has(subcommand) && npm.operands.length > 0) return UNRELEASED;
  if (!NPM_INSTALL.has(subcommand) || npm.global || cwd === null)
    return void 0;
  const prefix = npm.prefix === void 0 ? cwd : npm.prefix;
  if (prefix === null) return void 0;
  const root = checkoutRoot(resolve3(cwd, prefix));
  if (root === null) return void 0;
  for (const operand of npm.operands) {
    const path = operand === null ? null : installPath(operand, cwd);
    if (path !== null && path !== root && !path.startsWith(`${root}/`))
      return UNRELEASED;
  }
  return void 0;
}
var CLOSE_CHECK = /(?:^|\/)housekeeping\/scripts\/close-check\.mjs$/;
var CLOSE_CHECK_FILTERED = "Blocked: close-check prints every duty: read it whole. Run it without a pipe, redirect or capture; the default prints the open lines and a count per section, and --all lists every line.";
var NODE_VALUE_OPTIONS = /* @__PURE__ */ new Set([
  "-r",
  "--require",
  "--import",
  "--loader",
  "--experimental-loader",
  "-C",
  "--conditions",
  "--env-file",
  "--env-file-if-exists",
  "--input-type",
  "--title"
]);
var NODE_NO_SCRIPT = /* @__PURE__ */ new Set([
  "-e",
  "--eval",
  "-p",
  "--print",
  "-c",
  "--check"
]);
function scriptOf(words) {
  const [name, option, code] = words;
  if (name?.split("/").at(-1) === "perl" && option === "-e" && /\bexec\s+@ARGV\b/.test(code ?? ""))
    return scriptOf(words.slice(3));
  if (name === void 0) return null;
  if (name.split("/").at(-1) !== "node") return name;
  for (let i = 1; i < words.length; i += 1) {
    const word = words[i];
    if (NODE_NO_SCRIPT.has(word)) return null;
    if (NODE_VALUE_OPTIONS.has(word)) i += 1;
    else if (!word.startsWith("-")) return word;
  }
  return null;
}
function closeCheckFiltered(call2, cwd) {
  if (call2.stdout !== "redirected") return void 0;
  const script = scriptOf(texts(call2));
  if (script === null || !/(?:^|\/)close-check\.mjs$/.test(script))
    return void 0;
  const named2 = CLOSE_CHECK.test(script) || cwd !== null && CLOSE_CHECK.test(resolve3(cwd, script));
  return named2 ? CLOSE_CHECK_FILTERED : void 0;
}
var FOLDER_CHECKS = [
  closeCheckFiltered,
  nodeModulesSymlink,
  unreleasedPackage,
  backupOfTrackedFile
];
var folderCheck = (call2, cwd) => {
  for (const check of FOLDER_CHECKS) {
    const reason = check(call2, cwd);
    if (reason) return reason;
  }
  return void 0;
};
var FOLDER_MOVES = /* @__PURE__ */ new Set(["cd", "pushd", "popd"]);
function untested(cd2, call2, moves) {
  const at = cd2.path.findLastIndex(
    (frame) => frame.kind === "list" && call2.path.some(
      (outer) => outer.kind === "list" && outer.list === frame.list && outer.index > frame.index
    )
  );
  const statement2 = cd2.path[at];
  return statement2?.kind === "list" && cd2.path.slice(at + 1).every((frame) => frame.kind === "binary" && isAndOr(frame.cmd)) && !moves.some(
    (other) => other !== cd2 && other.path.some(
      (frame) => frame.kind === "list" && frame.list === statement2.list && frame.index === statement2.index
    )
  );
}
function untestedCd(command3, moves) {
  const move = moves.at(-1);
  if (move?.name !== "cd" || command3.place.kind !== "local" || command3.place.cwd !== null)
    return null;
  const from = commandCwd(move);
  const [operand, ...more] = move.args;
  if (from === null || operand?.kind !== "known" || operand.value.startsWith("-") || more.length > 0 || !untested(move, command3, moves))
    return null;
  return {
    text: statementText(move.script, move.stmt),
    folder: resolve3(from, operand.value)
  };
}
var cdHint = (cd2, command3) => `Bash runs it in the old folder when \`${cd2}\` fails, as a \`;\` or a newline comes between them: write \`${cd2} && ${command3}\`.`;
function afterUntestedCd(call2, moves) {
  const cd2 = untestedCd(call2, moves);
  if (cd2 === null) return void 0;
  const reason = folderCheck(call2, cd2.folder);
  return reason && `${reason} ${cdHint(cd2.text, statementText(call2.script, call2.stmt))}`;
}
function sourceAfterUntestedCd(item, moves) {
  const { by } = item;
  const [file] = by.args;
  if (by.name !== "." && by.name !== "source" || file?.kind !== "known" || file.value.startsWith("/"))
    return null;
  const cd2 = untestedCd(by, moves);
  return cd2 && cdHint(cd2.text, runnerText(by));
}
function unreadable(error, dialect) {
  const start = "Blocked: the shell guard cannot read this command";
  if (!(error instanceof ShellSyntaxError))
    return `${start} (${Error.isError(error) ? `${error.name}: ${error.message}` : String(error)}); split it or quote it.`;
  if (dialect === "bash" && error.variant === "bash" && readsAsZsh(error.text))
    return `${start}: it is zsh syntax, but bash runs it.`;
  return `${start} (line ${error.line}:${error.column}: ${error.reason}); split it or quote it.`;
}
function readsAsZsh(text) {
  try {
    shell.parse(text, "zsh");
    return true;
  } catch (error) {
    if (error instanceof ShellSyntaxError) return false;
    throw error;
  }
}
var spelled = (script, node) => Buffer.from(script.text).subarray(node.start, node.end).toString();
var statementText = (script, stmt) => spelled(script, stmt).replace(/\s*;$/, "");
function runnerText({ script, stmt, path }) {
  const frame = path.at(-1);
  return frame?.kind === "binary" && frame.side === "y" && isPipe(frame.cmd) ? spelled(script, frame.cmd) : statementText(script, stmt);
}
function unwalked(item) {
  if (item.kind === "unknown-program") {
    const command3 = statementText(item.script, item.stmt);
    return /[$`]/.test(item.program.text) ? `Blocked: the shell guard cannot tell which program this runs (its name comes from a value the guard cannot know): ${command3}; write the program name out.` : `Blocked: the shell guard cannot tell which program this runs (brace expansion, a glob or a split by an IFS the command sets could change its name): ${command3}; write the program name out.`;
  }
  const by = runnerText(item.by);
  switch (item.reason) {
    case "depth":
      return `Blocked: the shell guard cannot read a script this command runs (it is nested more than 4 shells deep): ${by}; write the command out.`;
    case "unknown-text":
      return `Blocked: the shell guard cannot read a script this command runs (its text depends on a value the guard cannot know): ${by}; write the command out.`;
    case "unknown-option":
      return `Blocked: the shell guard cannot tell which command this runs (a wrapper option it does not know): ${by}; drop the option or write the command out.`;
    case "npm-environment":
      return `Blocked: the shell guard cannot tell which command this runs (its environment may set a config key of the package runner: npm's script-shell or node-options, pnpm's node-options): ${by}; run it in a command of its own.`;
  }
}
async function shellTrap({
  command: command3,
  tool,
  cwd,
  dialect
}) {
  const items = [];
  let failure = null;
  try {
    for await (const item of shell.parse(command3, dialect).walk({
      cwd,
      environment: HOOK_ENVIRONMENT,
      read: (path) => readFileSync(path, "utf8")
    }))
      items.push(item);
  } catch (error) {
    failure = { error };
  }
  const commands = /* @__PURE__ */ new Map();
  for (const item of items)
    if (item.kind === "program")
      commands.set(item.stmt, [...commands.get(item.stmt) ?? [], item]);
  const pipefail = /* @__PURE__ */ new Set();
  const chosen = /* @__PURE__ */ new Map();
  const moves = /* @__PURE__ */ new Map();
  const scripts = [];
  let unread2 = null;
  let unreadHint = null;
  let runner2 = null;
  for (const item of items) {
    if (item.kind === "script") {
      scripts.push(item);
      if (runner2 !== null && item.depth === runner2.script.depth + 1 && startsWithPipefail(runner2))
        pipefail.add(item);
    } else if (item.kind === "program") {
      runner2 = item;
      const call2 = { ...item, commands };
      const cwd2 = commandCwd(call2);
      const reason = sedInPlace(call2) ?? folderCheck(call2, cwd2) ?? (cwd2 === null ? afterUntestedCd(call2, moves.get(call2.script) ?? []) : void 0) ?? // Before the watcher, so a pgrep that feeds kill gets the kill's refusal.
      killByPattern(call2, chosen) ?? pgrepWatcher(call2) ?? (tool === "Bash" ? zukhrufReleaseWait(call2) ?? hiddenFailure(call2, pipefail) : void 0) ?? fastWatch(call2) ?? // Last, so a more specific refusal of the same call speaks first.
      killTimeoutAroundRunner(call2);
      if (reason) return reason;
      if (FOLDER_MOVES.has(item.name))
        moves.set(item.script, [...moves.get(item.script) ?? [], item]);
    } else if (unread2 === null) {
      unread2 = item;
      if (item.kind === "unwalked")
        unreadHint = sourceAfterUntestedCd(
          item,
          moves.get(item.by.script) ?? []
        );
    }
  }
  if (unread2 === null && failure !== null)
    return unreadable(failure.error, dialect);
  for (const script of scripts) {
    const reason = trap2(script);
    if (reason) return reason;
  }
  if (unread2 === null) return null;
  return unreadHint === null ? unwalked(unread2) : `${unwalked(unread2)} ${unreadHint}`;
}
export {
  shellTrap
};
