// Built from block-git-mutation.ts by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  quote
} from "./chunk-3WT3NKH2.mjs";
import {
  BinAritOperator,
  BinCmdOperator,
  ErrorCode,
  LangVariant,
  ParseError,
  RedirOperator,
  ShSyntaxError,
  UnAritOperator,
  getProcessor,
  processor,
  walk,
  wasm
} from "./chunk-GQMVU53T.mjs";
import "./chunk-JFBSJDY3.mjs";

// shell-lex.ts
import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";
var unquote = (word) => word.replace(/^(['"])(.*)\1$/s, "$2");
var noOperands = (_words, i) => i;
var assignments = (pattern) => (words, i) => {
  let j = i;
  while (j < words.length && pattern.test(unquote(words[j].text))) j += 1;
  return j;
};
var DURATION = /^(?:\d+(?:\.\d+)?[smhd]?|\$\{?[A-Za-z_]\w*\}?)$/;
var duration = (words, i) => i < words.length && DURATION.test(unquote(words[i].text)) ? i + 1 : null;
var plain = (path) => ({
  flags: "",
  values: "",
  optional: "",
  long: [],
  longValues: [],
  obsolete: /(?!)/,
  operands: noOperands,
  path,
  folder: [],
  split: [],
  none: [],
  call: [],
  shell: []
});
var PRECOMMANDS = [
  ["command", { ...plain(false), flags: "p", none: ["-v", "-V"] }],
  ["builtin", plain(false)],
  ["noglob", plain(false)],
  ["nocorrect", plain(false)]
];
var SHELL_PRECOMMANDS = new Map([
  ...PRECOMMANDS,
  ["time", plain(false)]
]);
var HELP = ["--help", "--version"];
var TIME = {
  ...plain(true),
  flags: "ahlpqv",
  values: "fo",
  long: ["--append", "--portability", "--quiet", "--verbose"],
  longValues: ["--format", "--output"],
  none: ["-V", ...HELP]
};
var timeout = {
  ...plain(true),
  flags: "fpv",
  values: "ks",
  long: ["--foreground", "--preserve-status", "--verbose"],
  longValues: ["--kill-after", "--signal"],
  operands: duration,
  none: HELP
};
var WRAPPERS = new Map([
  ...PRECOMMANDS,
  ["exec", { ...plain(false), flags: "cl", values: "a" }],
  ["time", TIME],
  ["timeout", timeout],
  ["gtimeout", timeout],
  // GNU and BSD nice: -n N, --adjustment=N and the old -N; GNU's nice.c also reads --N
  // and -+N, a sign and then digits.
  [
    "nice",
    {
      ...plain(true),
      values: "n",
      obsolete: /^-[-+]?\d+$/,
      longValues: ["--adjustment"],
      none: HELP
    }
  ],
  [
    "env",
    {
      ...plain(true),
      flags: "iv0",
      values: "uCPS",
      // GNU env's signal options take a value only after `=`.
      long: [
        "-",
        "--ignore-environment",
        "--null",
        "--debug",
        "--block-signal",
        "--default-signal",
        "--ignore-signal",
        "--list-signal-handling"
      ],
      longValues: ["--unset", "--chdir", "--split-string"],
      operands: assignments(/^[^=]+=/),
      folder: ["-C", "--chdir"],
      split: ["-S", "--split-string"],
      none: HELP
    }
  ],
  ["caffeinate", { ...plain(true), flags: "dimsu", values: "tw" }],
  ["nohup", plain(true)],
  [
    "sudo",
    {
      ...plain(true),
      flags: "AbBEHiknNPSs",
      values: "CDghpRrTtUu",
      long: [
        "--askpass",
        "--background",
        "--bell",
        "--login",
        "--no-update",
        "--non-interactive",
        "--preserve-env",
        "--preserve-groups",
        "--reset-timestamp",
        "--set-home",
        "--shell",
        "--stdin"
      ],
      longValues: [
        "--chdir",
        "--chroot",
        "--close-from",
        "--command-timeout",
        "--group",
        "--host",
        "--other-user",
        "--prompt",
        "--role",
        "--type",
        "--user"
      ],
      operands: assignments(/^[A-Za-z_]\w*=/),
      folder: ["-D", "--chdir"],
      // sudoedit's files, a list or a check of what may run, and a timestamp's removal.
      none: [
        "-e",
        "-K",
        "-l",
        "-V",
        "-v",
        "--edit",
        "--list",
        "--remove-timestamp",
        "--validate",
        ...HELP
      ]
    }
  ]
]);
function unwrap(wrapper, words, from, source) {
  const folders = [];
  let shellMode = { kind: "off" };
  let j = from;
  for (; j < words.length; j += 1) {
    const word = unquote(words[j].text);
    if (word === "--") {
      j += 1;
      break;
    }
    const start = j;
    const valueOf = (cut) => cut < word.length ? words[start].value?.slice(cut) ?? null : words[j += 1]?.value ?? null;
    let option;
    let value;
    let before = "";
    if (wrapper.long.includes(word.split("=")[0]) || wrapper.obsolete.test(word)) {
      if (wrapper.shell.includes(word)) shellMode = { kind: "words" };
      continue;
    }
    if (word.startsWith("--")) {
      option = word.split("=")[0];
      if (wrapper.none.includes(option)) return null;
      if (!wrapper.longValues.includes(option)) return { kind: "unknown" };
      value = valueOf(word.includes("=") ? option.length + 1 : word.length);
    } else {
      if (!/^-./.test(word)) break;
      const k = word.split("").findIndex((letter, i) => i > 0 && !wrapper.flags.includes(letter));
      if (word.slice(1, k === -1 ? word.length : k + 1).split("").some((letter) => wrapper.none.includes(`-${letter}`)))
        return null;
      if (word.slice(1, k === -1 ? word.length : k).split("").some((letter) => wrapper.shell.includes(`-${letter}`)))
        shellMode = { kind: "words" };
      if (k === -1 || wrapper.optional.includes(word[k])) continue;
      if (!wrapper.values.includes(word[k])) return { kind: "unknown" };
      option = `-${word[k]}`;
      before = word.slice(1, k);
      value = valueOf(k + 1);
    }
    if (wrapper.split.includes(option))
      return {
        kind: "split",
        options: [
          ...Array.from({ length: start - from }, (_, i) => source(from + i)),
          ...before ? [`-${before}`] : []
        ],
        string: value,
        at: j + 1
      };
    if (wrapper.folder.includes(option)) folders.push(value);
    if (wrapper.call.includes(option))
      shellMode = { kind: "call", script: value };
  }
  const at = wrapper.operands(words, j);
  return at === null ? null : { kind: "next", at, folders, shellMode };
}
function afterWrapper(words, i, wrappers, source) {
  const text = words[i].text;
  const name = text.split("/").at(-1);
  const wrapper = wrappers.get(name);
  if (wrapper === void 0 || name !== text && !wrapper.path) return null;
  return unwrap(wrapper, words, i + 1, source);
}
var XARGS = {
  ...plain(true),
  flags: "0oprtx",
  values: "EIJLnPRSsad",
  optional: "eil",
  long: [
    "--null",
    "--no-run-if-empty",
    "--verbose",
    "--interactive",
    "--exit",
    "--open-tty",
    "--show-limits",
    "--eof",
    "--replace",
    "--max-lines"
  ],
  longValues: [
    "--arg-file",
    "--delimiter",
    "--max-args",
    "--max-procs",
    "--max-chars",
    "--process-slot-var"
  ],
  none: HELP
};
var SSH = {
  ...plain(true),
  flags: "46AaCfGgKkMNnqsTtVvXxYy",
  values: "BbcDEeFIiJLlmOoPpQRSWw",
  operands: (words, i) => i < words.length ? i + 1 : null
};
var WATCH = {
  ...plain(true),
  flags: "bcdeghprtwxC",
  values: "nq",
  long: [
    "--beep",
    "--color",
    "--no-color",
    "--differences",
    "--errexit",
    "--chgexit",
    "--no-title",
    "--exec",
    "--precise",
    "--no-wrap",
    "--no-rerun"
  ],
  longValues: ["--interval", "--equexit"],
  none: HELP
};
var NPM_CONFIG = {
  flags: "sqd",
  long: [
    "--silent",
    "--quiet",
    "--prefer-offline",
    "--prefer-online",
    "--offline"
  ],
  longValues: ["--loglevel", "--registry", "--cache", "--userconfig"]
};
var NPM_OPTIONS = {
  flags: `y${NPM_CONFIG.flags}`,
  long: [
    "--yes",
    "--no",
    "--workspaces",
    "--include-workspace-root",
    ...NPM_CONFIG.long
  ]
};
var NPM_EXEC = {
  ...plain(true),
  ...NPM_OPTIONS,
  values: "pwc",
  longValues: ["--package", "--workspace", "--call", ...NPM_CONFIG.longValues],
  call: ["-c", "--call"]
};
var PNPM_EXEC = {
  ...plain(true),
  flags: "rc",
  values: "F",
  long: [
    "--recursive",
    "--parallel",
    "--no-reporter-hide-prefix",
    "--report-summary",
    "--shell-mode"
  ],
  longValues: ["--resume-from", "--filter"],
  shell: ["-c", "--shell-mode"]
};
var RUNNERS = /* @__PURE__ */ new Map([
  ["npx", [NPM_EXEC]],
  [
    "npm",
    [
      {
        ...plain(true),
        ...NPM_OPTIONS,
        values: "w",
        longValues: ["--workspace", ...NPM_CONFIG.longValues]
      },
      "exec",
      NPM_EXEC
    ]
  ],
  // pnpx is pnpm dlx (pnpm.io/cli/dlx).
  [
    "pnpx",
    [
      {
        ...plain(true),
        flags: "cs",
        long: ["--shell-mode", "--silent"],
        longValues: ["--package", "--allow-build"],
        shell: ["-c", "--shell-mode"]
      }
    ]
  ],
  [
    "pnpm",
    [
      {
        ...plain(true),
        flags: "rw",
        values: "CF",
        long: ["--recursive", "--workspace-root"],
        longValues: ["--dir", "--filter"],
        folder: ["-C", "--dir"]
      },
      "exec",
      PNPM_EXEC
    ]
  ]
]);
var SHELL_MODE_WORD = /^-[A-Za-z]*c|^--(?:call|shell-mode)(?:=|$)/;
var FIND_RUNS = /* @__PURE__ */ new Map([
  ["-exec", "here"],
  ["-ok", "here"],
  ["-execdir", "file"],
  ["-okdir", "file"]
]);
var DOCKER_RUN = {
  ...plain(true),
  flags: "dPiqt",
  values: "acehlmpuvw",
  long: [
    "--detach",
    "--disable-content-trust",
    "--init",
    "--interactive",
    "--no-healthcheck",
    "--oom-kill-disable",
    "--privileged",
    "--publish-all",
    "--quiet",
    "--read-only",
    "--rm",
    "--sig-proxy",
    "--tty",
    "--use-api-socket"
  ],
  longValues: [
    "--add-host",
    "--annotation",
    "--attach",
    "--blkio-weight",
    "--blkio-weight-device",
    "--cap-add",
    "--cap-drop",
    "--cgroup-parent",
    "--cgroupns",
    "--cidfile",
    "--cpu-count",
    "--cpu-percent",
    "--cpu-period",
    "--cpu-quota",
    "--cpu-rt-period",
    "--cpu-rt-runtime",
    "--cpu-shares",
    "--cpus",
    "--cpuset-cpus",
    "--cpuset-mems",
    "--detach-keys",
    "--device",
    "--device-cgroup-rule",
    "--device-read-bps",
    "--device-read-iops",
    "--device-write-bps",
    "--device-write-iops",
    "--dns",
    "--dns-option",
    "--dns-search",
    "--domainname",
    "--entrypoint",
    "--env",
    "--env-file",
    "--expose",
    "--gpus",
    "--group-add",
    "--health-cmd",
    "--health-interval",
    "--health-retries",
    "--health-start-interval",
    "--health-start-period",
    "--health-timeout",
    "--hostname",
    "--io-maxbandwidth",
    "--io-maxiops",
    "--ip",
    "--ip6",
    "--ipc",
    "--isolation",
    "--kernel-memory",
    "--label",
    "--label-file",
    "--link",
    "--link-local-ip",
    "--log-driver",
    "--log-opt",
    "--mac-address",
    "--memory",
    "--memory-reservation",
    "--memory-swap",
    "--memory-swappiness",
    "--mount",
    "--name",
    "--net",
    "--net-alias",
    "--network",
    "--network-alias",
    "--oom-score-adj",
    "--pid",
    "--pids-limit",
    "--platform",
    "--publish",
    "--pull",
    "--restart",
    "--runtime",
    "--security-opt",
    "--shm-size",
    "--stop-signal",
    "--stop-timeout",
    "--storage-opt",
    "--sysctl",
    "--tmpfs",
    "--ulimit",
    "--user",
    "--userns",
    "--uts",
    "--volume",
    "--volume-driver",
    "--volumes-from",
    "--workdir"
  ],
  operands: (words, i) => i < words.length ? i + 1 : null,
  none: ["--help"]
};
var DOCKER_GLOBAL_FLAGS = /* @__PURE__ */ new Set(["-D", "--debug", "--tls", "--tlsverify"]);
function dockerCommand(words, source) {
  let i = 1;
  while (i < words.length && words[i].text.startsWith("-"))
    i += words[i].text.includes("=") || DOCKER_GLOBAL_FLAGS.has(words[i].text) ? 1 : 2;
  if (words[i]?.text === "container") i += 1;
  if (words[i]?.text !== "run" && words[i]?.text !== "exec") return null;
  return unwrap(DOCKER_RUN, words, i + 1, source);
}
var LANGUAGES = {
  bash: LangVariant.LangBash,
  sh: LangVariant.LangPOSIX,
  zsh: LangVariant.LangZsh,
  ksh: LangVariant.LangMirBSDKorn
};
function unreadableCommand(command2, variant, error) {
  const unread = { kind: "unreadable", command: command2, variant };
  if (error instanceof ParseError)
    return {
      ...unread,
      cause: "syntax",
      message: error.pos ? `line ${error.pos.line}:${error.pos.column + 1}: ${error.text}` : error.text
    };
  if (error instanceof ShSyntaxError && error.code === ErrorCode.Language)
    return {
      ...unread,
      cause: "syntax",
      message: /^\d+:\d+: /.test(error.message) ? `line ${error.message}` : error.message
    };
  return {
    ...unread,
    cause: "failure",
    message: Error.isError(error) ? `${error.name}: ${error.message}` : String(error)
  };
}
var startRuntime = () => getProcessor(wasm());
var ShellParser = class {
  // The runtime of the next parse: the one the last parse ran on, or a new one.
  #next = () => processor;
  parse(text, variant) {
    const processor2 = this.#next();
    this.#next = () => processor2;
    try {
      return processor2(text, { variant: LANGUAGES[variant] });
    } catch (error) {
      if (!(error instanceof ParseError || error instanceof ShSyntaxError))
        this.#next = startRuntime;
      throw error;
    }
  }
};
var parser = new ShellParser();
function parseCommand(text, variant) {
  try {
    return {
      kind: "parsed",
      file: parser.parse(text, variant),
      source: Buffer.from(text),
      variant
    };
  } catch (error) {
    return unreadableCommand(text, variant, error);
  }
}
var sourceOf = (source, node) => source.subarray(node.start, node.end).toString();
var startScope = (cwd, environment) => ({
  cwd,
  vars: new Map(environment),
  exported: new Set(environment.keys()),
  aliases: /* @__PURE__ */ new Map(),
  lineAliases: /* @__PURE__ */ new Map(),
  arrays: /* @__PURE__ */ new Map(),
  movers: /* @__PURE__ */ new Set()
});
var inner = (scope) => ({
  cwd: scope.cwd,
  vars: new Map(scope.vars),
  exported: new Set(scope.exported),
  aliases: new Map(scope.aliases),
  lineAliases: new Map(scope.lineAliases),
  arrays: new Map(scope.arrays),
  movers: new Set(scope.movers)
});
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
var unescapeAnsiC = (text) => text.replaceAll(
  ANSI_C_ESCAPE,
  (escape, octal, hex, u4, u8, control, other) => {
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
  }
).split("\0")[0];
function paramValue(source, part, scope) {
  const name = /^\$(?:([A-Za-z_]\w*)|\{([A-Za-z_]\w*)\})$/.exec(
    sourceOf(source, part)
  );
  const key = name?.[1] ?? name?.[2];
  if (key === void 0) return null;
  if (scope.vars.has(key)) return scope.vars.get(key) ?? null;
  if (key === "HOME") return homedir();
  if (key === "PWD") return scope.cwd;
  return null;
}
function integer(text) {
  const trimmed = text.trim();
  if (/^(?:0[xX][\dA-Fa-f]+|[1-9]\d*)$/.test(trimmed)) return BigInt(trimmed);
  if (/^0[0-7]*$/.test(trimmed)) return BigInt(`0o${trimmed.slice(1) || "0"}`);
  return null;
}
var ARITHMETIC = /* @__PURE__ */ new Map([
  [BinAritOperator.Add, (x, y) => x + y],
  [BinAritOperator.Sub, (x, y) => x - y],
  [BinAritOperator.Mul, (x, y) => x * y],
  [BinAritOperator.Quo, (x, y) => y === 0n ? null : x / y],
  [BinAritOperator.Rem, (x, y) => y === 0n ? null : x % y],
  [BinAritOperator.Pow, power]
]);
function power(base, exponent) {
  if (exponent < 0n) return null;
  let result = 1n;
  let square = base;
  for (let rest = exponent; rest > 0n; rest >>= 1n) {
    if (rest & 1n) result = BigInt.asIntN(64, result * square);
    square = BigInt.asIntN(64, square * square);
  }
  return result;
}
function arithmValue(source, expr, scope) {
  if (expr === null) return null;
  switch (expr.type) {
    case "Word": {
      const [part, ...others] = expr.parts;
      const name = part?.type === "Lit" && others.length === 0 ? /^[A-Za-z_]\w*$/.exec(part.value)?.[0] : void 0;
      const text = name === void 0 ? wordValue(source, expr, scope) : scope.vars.get(name) ?? null;
      return text === null ? null : integer(text);
    }
    case "ParenArithm":
      return arithmValue(source, expr.x, scope);
    case "UnaryArithm": {
      const x = arithmValue(source, expr.x, scope);
      if (x === null) return null;
      if (expr.op === UnAritOperator.Plus) return x;
      if (expr.op === UnAritOperator.Minus) return BigInt.asIntN(64, -x);
      return null;
    }
    case "BinaryArithm": {
      const operate = ARITHMETIC.get(expr.op);
      const x = arithmValue(source, expr.x, scope);
      const y = arithmValue(source, expr.y, scope);
      if (operate === void 0 || x === null || y === null) return null;
      const value = operate(x, y);
      return value === null ? null : BigInt.asIntN(64, value);
    }
    default:
      return null;
  }
}
function arithmExpansion(source, part, scope) {
  if (part.type !== "ArithmExp" || part.unsigned) return null;
  const value = arithmValue(source, part.x, scope);
  return value === null ? null : String(value);
}
function wordValue(source, word, scope, quoted = false) {
  let out = "";
  for (const [i, part] of word.parts.entries()) {
    let value = null;
    if (part.type === "Lit") {
      value = quoted ? unescapeDouble(part.value) : unescape(part.value);
      if (!quoted && i === 0 && (value === "~" || value.startsWith("~/")))
        value = homedir() + value.slice(1);
      else if (!quoted && i === 0 && value.startsWith("~")) return null;
    } else if (part.type === "SglQuoted")
      value = part.dollar ? unescapeAnsiC(part.value) : part.value;
    else if (part.type === "DblQuoted")
      value = wordValue(source, part, scope, true);
    else if (part.type === "ParamExp") value = paramValue(source, part, scope);
    else if (part.type === "ArithmExp")
      value = arithmExpansion(source, part, scope);
    if (value === null) return null;
    out += value;
  }
  return out;
}
function scriptText(source, word) {
  return word.parts.map((part) => {
    if (part.type === "Lit") return unescape(part.value);
    if (part.type === "SglQuoted")
      return part.dollar ? unescapeAnsiC(part.value) : part.value;
    if (part.type === "DblQuoted")
      return unescapeDouble(sourceOf(source, part).slice(1, -1));
    return sourceOf(source, part);
  }).join("");
}
function joinedScript(source, words, scope) {
  const values = words.map(({ node }) => wordValue(source, node, scope));
  return values.every((value) => value !== null) ? values.join(" ") : unknownText(words.map(({ node }) => sourceOf(source, node)).join(" "));
}
function heredocBody(source, word) {
  return word.parts.map((part) => part.type === "Lit" ? part.value : sourceOf(source, part)).join("");
}
var unknownText = (script) => ({
  kind: "unwalked",
  reason: "unknown-text",
  script
});
var unknownOption = (script) => ({
  kind: "unwalked",
  reason: "unknown-option",
  script
});
var unknownProgram = (script) => ({
  kind: "unwalked",
  reason: "unknown-program",
  script
});
var NESTED_DEPTH = 4;
var SHELL_LANGUAGES = /* @__PURE__ */ new Map([
  ["bash", "bash"],
  ["sh", "sh"],
  ["dash", "sh"],
  ["ash", "sh"],
  ["zsh", "zsh"],
  ["ksh", "ksh"],
  ["mksh", "ksh"],
  ["fish", "bash"]
]);
function walkCommands(command2, variant, cwd, visit, onScript = () => {
}) {
  try {
    return walkScript(command2, variant, startScope(cwd, /* @__PURE__ */ new Map()), {
      visit,
      onScript,
      depth: 0,
      filtered: false,
      machine: "local",
      repeated: false,
      rereads: 0,
      loops: { walks: 0 }
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return unreadableCommand(command2, variant, error);
  }
}
function walkScript(command2, variant, scope, {
  visit,
  onScript,
  depth,
  filtered,
  machine,
  repeated,
  rereads,
  loops
}) {
  const parsed = parseCommand(command2, variant);
  if (parsed.kind === "unreadable") return parsed;
  onScript({
    stmts: parsed.file.stmts,
    source: parsed.source,
    variant,
    depth,
    cwd: scope.cwd
  });
  const walker = {
    source: parsed.source,
    variant,
    depth,
    visit,
    onScript,
    stop: void 0,
    machine,
    repeated,
    rereads,
    loops,
    timed: /* @__PURE__ */ new Set(),
    piped: /* @__PURE__ */ new Map(),
    path: [],
    substitution: null
  };
  const stmts = parsed.file.stmts;
  for (const [index, stmt] of stmts.entries()) {
    const previous = stmts[index - 1];
    if (previous !== void 0 && parsed.source.subarray(previous.end, stmt.start).includes("\n"))
      adoptAliases(scope);
    framed(
      walker,
      { kind: "list", list: stmts, index },
      () => statement(walker, stmt, scope, filtered)
    );
  }
  return walker.stop ?? { kind: "finished" };
}
function adoptAliases(scope) {
  for (const [name, value] of scope.lineAliases) scope.aliases.set(name, value);
  scope.lineAliases.clear();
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
  if (ALL_TO_FILE.has(redirect.op)) return true;
  const fd = redirect.n?.value ?? "";
  if (fd !== "" && fd !== "1") return false;
  if (STDOUT_TO_FILE.has(redirect.op)) return true;
  return redirect.op === RedirOperator.DplOut && redirect.word !== null && !/^(?:\d+|-)$/.test(sourceOf(source, redirect.word));
}
function statements(walker, list, scope, filtered) {
  for (const [index, stmt] of list.entries())
    framed(
      walker,
      { kind: "list", list, index },
      () => statement(walker, stmt, scope, filtered)
    );
}
function framed(walker, frame, walk2) {
  walker.path.push(frame);
  walk2();
  walker.path.pop();
}
function statement(walker, stmt, scope, filtered) {
  if (walker.stop || stmt === null) return;
  const stdoutFiltered = filtered || stmt.redirs.some((r) => stdoutToFile(walker.source, r));
  for (const redirect of stmt.redirs)
    substitutions(walker, stmt, redirect, scope);
  if (stmt.cmd) command(walker, stmt, scope, stdoutFiltered);
}
function substitutions(walker, stmt, node, scope) {
  walk(node, (child) => {
    if (walker.stop) return false;
    if (child.type !== "CmdSubst" && child.type !== "ProcSubst") return;
    const { path, substitution } = walker;
    walker.substitution = { stmt, path: [...path], outer: substitution };
    walker.path = [];
    statements(walker, child.stmts, inner(scope), true);
    walker.path = path;
    walker.substitution = substitution;
    return false;
  });
}
function command(walker, stmt, scope, filtered) {
  const cmd = stmt.cmd;
  if (cmd === null) return;
  switch (cmd.type) {
    case "CallExpr": {
      substitutions(walker, stmt, cmd.assigns, scope);
      substitutions(walker, stmt, cmd.args, scope);
      if (walker.stop) return;
      if (cmd.args.length === 0) {
        for (const assign of cmd.assigns) assignVariable(walker, assign, scope);
        return;
      }
      call(walker, stmt, cmd.args, scope, filtered);
      return;
    }
    case "BinaryCmd": {
      if (cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll) {
        if (cmd.x && cmd.y)
          walker.piped.set(
            cmd.y,
            literalOutput(walker, cmd.x, scope) ?? unknownText(sourceOf(walker.source, cmd.x))
          );
        framed(
          walker,
          { kind: "binary", cmd, side: "x" },
          () => statement(walker, cmd.x, inner(scope), true)
        );
        framed(
          walker,
          { kind: "binary", cmd, side: "y" },
          () => statement(walker, cmd.y, inner(scope), filtered)
        );
      } else if (cmd.op === BinCmdOperator.AndStmt) {
        let first;
        andList(walker, cmd, scope, filtered, () => {
          first ??= new Set(scope.exported);
        });
        for (const name of scope.exported)
          if (first && !first.has(name)) scope.exported.delete(name);
      } else {
        framed(
          walker,
          { kind: "binary", cmd, side: "x" },
          () => statement(walker, cmd.x, scope, filtered)
        );
        mayRun(
          scope,
          () => framed(
            walker,
            { kind: "binary", cmd, side: "y" },
            () => statement(walker, cmd.y, scope, filtered)
          )
        );
      }
      return;
    }
    case "Subshell":
      statements(walker, cmd.stmts, inner(scope), filtered);
      return;
    case "Block":
      statements(walker, cmd.stmts, scope, filtered);
      return;
    case "IfClause": {
      statements(walker, cmd.cond, scope, filtered);
      mayRun(scope, () => statements(walker, cmd.then, scope, filtered));
      let next = cmd.else;
      while (next) {
        const clause = next;
        mayRun(scope, () => {
          statements(walker, clause.cond, scope, filtered);
          statements(walker, clause.then, scope, filtered);
        });
        next = next.else;
      }
      return;
    }
    case "WhileClause":
      statements(walker, cmd.cond, scope, filtered);
      mayRun(scope, () => statements(walker, cmd.do, scope, filtered));
      return;
    case "ForClause":
      substitutions(walker, stmt, cmd.loop, scope);
      forLoop(walker, cmd, scope, filtered);
      return;
    case "RepeatClause":
      substitutions(walker, stmt, cmd.count, scope);
      mayRun(scope, () => statements(walker, cmd.do, scope, filtered));
      return;
    case "CaseClause":
      substitutions(walker, stmt, cmd.word, scope);
      for (const item of cmd.items) {
        substitutions(walker, stmt, item.patterns, scope);
        mayRun(scope, () => statements(walker, item.stmts, scope, filtered));
      }
      return;
    case "TryClause":
      if (cmd.try) statements(walker, cmd.try.stmts, scope, filtered);
      if (cmd.always) statements(walker, cmd.always.stmts, scope, filtered);
      return;
    case "TimeClause":
      if (cmd.stmt) walker.timed.add(cmd.stmt);
      statement(walker, cmd.stmt, scope, filtered);
      return;
    case "CoprocClause":
      statement(walker, cmd.stmt, scope, filtered);
      return;
    case "FuncDecl":
      if (changesFolder(walker, cmd.body, scope)) {
        for (const name of [cmd.name, ...cmd.names])
          if (name) scope.movers.add(name.value);
      }
      statement(walker, cmd.body, inner(scope), filtered);
      return;
    case "DeclClause":
      substitutions(walker, stmt, cmd.args, scope);
      for (const assign of cmd.args)
        if (!assign.naked) assignVariable(walker, assign, scope);
      exportVariables(walker, cmd, scope);
      return;
    case "TestClause":
    case "ArithmCmd":
    case "LetClause":
    case "TestDecl":
      substitutions(walker, stmt, cmd, scope);
      return;
  }
}
var LOOP_WALKS = 64;
var literalItem = (word) => word.parts.every(
  (part) => part.type === "SglQuoted" || part.type === "DblQuoted" || part.type === "Lit" && !/[*?[{]/.test(part.value)
);
function forLoop(walker, cmd, scope, filtered) {
  const loop = cmd.loop;
  const names = loop?.type === "WordIter" ? [loop.name, ...loop.names].flatMap((name) => name ? [name.value] : []) : [];
  const setAll = (value) => {
    for (const name of names) {
      scope.vars.set(name, value);
      scope.arrays.delete(name);
    }
  };
  const values = loop?.type === "WordIter" && !cmd.select && names.length === 1 && loop.items.length > 0 && loop.items.every(literalItem) ? loop.items.map((item) => wordValue(walker.source, item, scope)) : [null];
  const unrolled = values.every((value) => value !== null) && walker.loops.walks + values.length <= LOOP_WALKS;
  if (unrolled) walker.loops.walks += values.length;
  for (const value of unrolled ? values : [null]) {
    if (walker.stop) break;
    setAll(value);
    mayRun(scope, () => statements(walker, cmd.do, scope, filtered));
  }
  setAll(null);
}
function andList(walker, cmd, scope, filtered, afterFirst) {
  const left = cmd.x;
  framed(walker, { kind: "binary", cmd, side: "x" }, () => {
    if (left !== null && left.cmd?.type === "BinaryCmd" && left.cmd.op === BinCmdOperator.AndStmt && left.redirs.length === 0 && !left.negated)
      andList(walker, left.cmd, scope, filtered, afterFirst);
    else {
      statement(walker, left, scope, filtered);
      afterFirst();
    }
  });
  framed(
    walker,
    { kind: "binary", cmd, side: "y" },
    () => statement(walker, cmd.y, scope, filtered)
  );
}
function mayRun(scope, walk2) {
  const before = new Set(scope.exported);
  walk2();
  for (const name of scope.exported)
    if (!before.has(name)) scope.exported.delete(name);
}
function assignVariable(walker, assign, scope) {
  if (assign.name === null) return;
  const name = assign.name.value;
  scope.arrays.delete(name);
  if (assign.array === null) {
    scope.vars.set(
      name,
      assign.value ? wordValue(walker.source, assign.value, scope) : ""
    );
    return;
  }
  scope.vars.set(name, null);
  const elements = assign.array.elems.map(
    (element) => element.index === null && element.value ? wordValue(walker.source, element.value, scope) : null
  );
  if (elements.every((element) => element !== null))
    scope.arrays.set(name, elements);
}
function exportVariables(walker, cmd, scope) {
  const flags = cmd.args.flatMap(
    ({ name, value }) => name === null && value ? [wordValue(walker.source, value, scope) ?? ""] : []
  );
  const variant = cmd.variant?.value;
  const declares = variant === "declare" || variant === "typeset";
  const exports = variant === "export" || declares && flags.some((flag) => /^[-+]\w*x/.test(flag));
  if (!exports) return;
  const unexport = variant === "export" && flags.some((flag) => /^-\w*n/.test(flag)) || declares && flags.some((flag) => /^\+\w*x/.test(flag));
  for (const { name } of cmd.args)
    if (name)
      if (unexport) scope.exported.delete(name.value);
      else scope.exported.add(name.value);
}
function exportedEnvironment(scope) {
  return new Map([...scope.vars].filter(([name]) => scope.exported.has(name)));
}
var ENV_VALUE_FLAGS = "CPS";
function processEnvironment(base, words) {
  const environment = new Map(base);
  const assign = ({ text, value }) => {
    const name = /^([A-Za-z_]\w*)=/.exec(text)?.[1];
    if (name === void 0) return false;
    environment.set(name, value === null ? null : value.slice(name.length + 1));
    return true;
  };
  for (let i = 0; i < words.length; i += 1) {
    if (assign(words[i])) continue;
    if (words[i].text.split("/").at(-1) !== "env") continue;
    for (i += 1; i < words.length; i += 1) {
      const text = words[i].text;
      if (text === "--") break;
      if (text === "-" || text === "--ignore-environment") environment.clear();
      else if (text === "--unset")
        environment.delete(words[i += 1]?.text ?? "");
      else if (text.startsWith("--unset="))
        environment.delete(text.slice("--unset=".length));
      else if (/^-[^-]/.test(text)) {
        for (let k = 1; k < text.length; k += 1) {
          const flag = text[k];
          if (flag === "i") environment.clear();
          else if (flag === "u" || ENV_VALUE_FLAGS.includes(flag)) {
            const value = k === text.length - 1 ? words[i += 1]?.text ?? "" : text.slice(k + 1);
            if (flag === "u") environment.delete(value);
            break;
          }
        }
      } else if (!assign(words[i])) {
        i -= 1;
        break;
      }
    }
  }
  return environment;
}
function program(source, args, scope, wrappers = WRAPPERS, timed = false) {
  const words = args.map((node) => {
    const value = wordValue(source, node, scope);
    return { node, value, text: value ?? sourceOf(source, node) };
  });
  const written = (i) => sourceOf(source, args[i]);
  let cwd = scope.cwd;
  let next = timed ? unwrap(TIME, words, 0, written) : null;
  let at = 0;
  for (; ; ) {
    if (next?.kind === "unknown")
      return unknownOption(args.map((_, i) => written(i)).join(" "));
    if (next?.kind === "split") {
      const { options, string, at: after } = next;
      if (string === null)
        return {
          kind: "unwalked",
          reason: "unknown-text",
          script: args.map((_, i) => written(i)).join(" ")
        };
      return {
        kind: "split",
        script: [
          "env",
          ...options,
          string,
          ...args.slice(after).map((_, i) => written(after + i))
        ].join(" ")
      };
    }
    if (next) {
      cwd = moved(cwd, next.folders);
      at = next.at;
    }
    next = at < words.length ? afterWrapper(words, at, wrappers, written) : null;
    if (next === null) break;
  }
  return {
    kind: "words",
    words: words.slice(at).map(({ node, text }) => ({ node, text })),
    cwd
  };
}
function moved(cwd, folders) {
  let at = cwd;
  for (const folder of folders) {
    if (folder === null) at = null;
    else if (isAbsolute(folder)) at = resolve(folder);
    else if (at !== null) at = resolve(at, folder);
  }
  return at;
}
var programWords = (found) => found.kind === "words" ? found.words : [];
function call(walker, stmt, args, scope, filtered) {
  const array = arrayCommand(walker.source, args, scope);
  if (array !== null) {
    reread(walker, array, scope, filtered);
    return;
  }
  const alias = aliasCommand(walker.source, args, scope);
  if (alias === null) {
    programCall(walker, stmt, args, scope, filtered);
    return;
  }
  if (alias.kind === "unwalked") {
    walker.stop = alias;
    return;
  }
  const before = scope.cwd;
  programCall(walker, stmt, args, scope, filtered);
  if (walker.stop) return;
  const written = scope.cwd;
  scope.cwd = before;
  for (const name of alias.expanded.keys()) scope.aliases.delete(name);
  reread(walker, alias.command, scope, filtered);
  for (const [name, value] of alias.expanded) scope.aliases.set(name, value);
  if (scope.cwd !== written) scope.cwd = null;
}
function programCall(walker, stmt, args, scope, filtered) {
  const timed = walker.timed.has(stmt);
  const found = program(walker.source, args, scope, WRAPPERS, timed);
  if (found.kind === "unwalked") {
    walker.stop = found;
    return;
  }
  if (found.kind === "split") {
    reread(walker, found.script, inner(scope), filtered);
    return;
  }
  const cmd = stmt.cmd;
  const expanded = expandedProgram(
    walker,
    [
      ...timed ? ["time"] : [],
      ...(cmd?.type === "CallExpr" ? cmd.assigns : []).map(
        (assign) => sourceOf(walker.source, assign)
      ),
      ...args.slice(0, args.length - found.words.length).map((word) => sourceOf(walker.source, word))
    ],
    found.words,
    scope
  );
  if (typeof expanded === "string") {
    reread(walker, expanded, scope, filtered);
    return;
  }
  if (expanded !== null) {
    walker.stop = expanded;
    return;
  }
  if (!visited(walker, stmt, found.words, found.cwd, scope, filtered)) return;
  const builtin = programWords(
    program(walker.source, args, scope, SHELL_PRECOMMANDS, timed)
  );
  const name = builtin[0]?.text ?? "";
  if (name === "cd") changeFolder(walker, builtin, scope);
  else if (name === "unset" && !builtin.some(({ text }) => /^-\w*f/.test(text)))
    for (const { text } of builtin.slice(1)) scope.exported.delete(text);
  else if (FOLDER_STACK.has(name) || scope.movers.has(name)) scope.cwd = null;
  else if (name === "alias") defineAliases(walker, builtin, scope);
  else if (name === "trap") {
    trapAction(walker, builtin, scope, filtered);
    return;
  } else if (name === "eval") {
    const script = joinedScript(
      walker.source,
      builtin.slice(builtin[1]?.text === "--" ? 2 : 1),
      scope
    );
    if (typeof script === "string") {
      adoptAliases(scope);
      reread(walker, script, scope, filtered);
    } else walker.stop = script;
    return;
  }
  runs(walker, stmt, found.words, found.cwd, scope, filtered, true);
}
function trapAction(walker, words, scope, filtered) {
  const operands = words.slice(words[1]?.text === "--" ? 2 : 1);
  const [action] = operands;
  if (action === void 0 || operands.length < 2) return;
  if (/^-[lpP]$/.test(action.text)) return;
  const script = joinedScript(walker.source, [action], scope);
  if (typeof script !== "string") walker.stop = script;
  else if (script !== "" && script !== "-" && !/^\d+$/.test(script))
    reread(walker, script, inner(scope), filtered);
}
function visited(walker, stmt, words, cwd, scope, filtered) {
  const value = walker.visit({
    words,
    cwd,
    vars: scope.vars,
    environment: exportedEnvironment(scope),
    filtered,
    variant: walker.variant,
    depth: walker.depth,
    machine: walker.machine,
    repeated: walker.repeated,
    stmt,
    path: [...walker.path],
    substitution: walker.substitution,
    source: walker.source
  });
  if (value === void 0) return true;
  walker.stop = { kind: "stopped", value };
  return false;
}
function defineAliases(walker, words, scope) {
  for (const { node } of words.slice(1)) {
    const definition = /^([^=\s/$`'"]+)=(.*)$/s.exec(
      wordValue(walker.source, node, scope) ?? ""
    );
    if (definition) scope.lineAliases.set(definition[1], definition[2]);
  }
}
function aliasCommand(source, args, scope) {
  const name = (word) => {
    const [part, ...others] = word?.parts ?? [];
    return part?.type === "Lit" && others.length === 0 ? part.value : void 0;
  };
  const expanded = /* @__PURE__ */ new Map();
  let at = 0;
  for (; ; ) {
    const word = name(args[at]);
    const value = word === void 0 ? void 0 : scope.aliases.get(word);
    if (word === void 0 || value === void 0) break;
    if (expanded.has(word))
      return unknownText(args.map((arg) => sourceOf(source, arg)).join(" "));
    expanded.set(word, value);
    at += 1;
    if (!/[ \t]$/.test(value)) break;
  }
  if (expanded.size === 0) return null;
  return {
    kind: "alias",
    expanded,
    command: [
      ...expanded.values(),
      ...args.slice(at).map((word) => sourceOf(source, word))
    ].join(" ")
  };
}
function arrayCommand(source, args, scope) {
  const [first, ...rest] = args;
  if (first === void 0) return null;
  const words = rest.map((word) => sourceOf(source, word));
  const [part, ...others] = first.parts;
  const expansion = part?.type === "DblQuoted" && part.parts.length === 1 ? part.parts[0] : part;
  if (others.length > 0 || expansion?.type !== "ParamExp") return null;
  const index = expansion.index;
  if (index?.type !== "Word" || sourceOf(source, index) !== "@" || expansion.excl || expansion.length || expansion.slice !== null || expansion.repl !== null || expansion.exp !== null)
    return null;
  const elements = scope.arrays.get(expansion.param?.value ?? "");
  if (elements === void 0) return null;
  return [...elements.map(quote), ...words].join(" ");
}
var GLOB = /[*?]|\[.*\]/;
var BRACE_EXPANSION = /\{[^{}]*(?:,|\.\.)[^{}]*\}/;
var BLANKS = /[ \t\n]+/;
function programFields(source, word, scope, variant) {
  const fields = [];
  let field = "";
  let open = false;
  let split = false;
  for (const [i, part] of word.parts.entries()) {
    if (part.type === "Lit") {
      const bare = part.value.replaceAll(/\\./gs, "");
      if (GLOB.test(bare) || variant !== "sh" && BRACE_EXPANSION.test(bare))
        return "pattern";
      const value = i === 0 ? wordValue(source, { parts: [part] }, scope) : unescape(part.value);
      if (value === null) return null;
      field += value;
      open = true;
    } else if (part.type === "ExtGlob") return "pattern";
    else if (part.type === "SglQuoted" || part.type === "DblQuoted") {
      const value = wordValue(source, { parts: [part] }, scope);
      if (value === null) return null;
      field += value;
      open = true;
    } else if (variant !== "zsh" && (part.type === "ParamExp" || part.type === "ArithmExp")) {
      const value = wordValue(source, { parts: [part] }, scope);
      if (value === null) return null;
      if (scope.vars.has("IFS") || GLOB.test(value)) return "pattern";
      const [first = "", ...rest] = value.split(BLANKS);
      split ||= rest.length > 0 || value === "";
      field += first;
      open ||= first !== "";
      for (const piece of rest) {
        if (open) fields.push(field);
        field = piece;
        open = piece !== "";
      }
    } else return null;
  }
  if (open) fields.push(field);
  return split ? fields : null;
}
function expandedProgram(walker, before, words, scope) {
  const [program2, ...rest] = words;
  if (program2 === void 0) return null;
  const fields = programFields(
    walker.source,
    program2.node,
    scope,
    walker.variant
  );
  if (fields === null) return null;
  const operands = rest.map(({ node }) => sourceOf(walker.source, node));
  return fields === "pattern" ? unknownProgram(
    [...before, sourceOf(walker.source, program2.node), ...operands].join(
      " "
    )
  ) : [...before, ...fields.map(quote), ...operands].join(" ");
}
function reread(walker, script, scope, filtered) {
  if (walker.rereads >= NESTED_DEPTH) {
    walker.stop = { kind: "unwalked", reason: "depth", script };
    return;
  }
  const result = walkScript(script, walker.variant, scope, {
    visit: walker.visit,
    onScript: walker.onScript,
    depth: walker.depth,
    filtered,
    machine: walker.machine,
    repeated: walker.repeated,
    rereads: walker.rereads + 1,
    loops: walker.loops
  });
  if (result.kind !== "finished") walker.stop = result;
}
function nested(walker, script, variant, place, filtered) {
  if (typeof script !== "string") {
    walker.stop = script;
    return;
  }
  if (walker.depth >= NESTED_DEPTH) {
    walker.stop = { kind: "unwalked", reason: "depth", script };
    return;
  }
  const result = walkScript(
    script,
    variant,
    startScope(place.cwd, place.environment),
    {
      visit: walker.visit,
      onScript: walker.onScript,
      depth: walker.depth + 1,
      filtered,
      machine: place.machine,
      repeated: walker.repeated || place.repeated,
      rereads: 0,
      loops: walker.loops
    }
  );
  if (result.kind !== "finished") walker.stop = result;
}
var elsewhere = {
  cwd: null,
  environment: /* @__PURE__ */ new Map(),
  machine: "other",
  repeated: false
};
function runs(walker, stmt, words, cwd, scope, filtered, stdin) {
  const name = words[0]?.text.split("/").at(-1) ?? "";
  const shell = SHELL_LANGUAGES.get(name);
  if (shell !== void 0) {
    const environment = processEnvironment(
      exportedEnvironment(scope),
      prefixWords(walker.source, stmt, words[0]?.node, scope)
    );
    nestedShell(
      walker,
      stmt,
      words,
      shell,
      { cwd, environment, machine: walker.machine, repeated: false },
      scope,
      filtered,
      stdin
    );
    return;
  }
  const texts = words.map(({ node, text }) => ({
    text,
    value: wordValue(walker.source, node, scope)
  }));
  const written = (i) => sourceOf(walker.source, words[i].node);
  if (name === "find") {
    for (let i = 1; i < words.length; i += 1) {
      const where = FIND_RUNS.get(words[i].text);
      if (where === void 0) continue;
      const end = words.findIndex(
        ({ text }, j) => j > i && (text === ";" || text === "+")
      );
      const command2 = words.slice(i + 1, end === -1 ? words.length : end);
      started(
        walker,
        stmt,
        command2,
        where === "here" ? cwd : null,
        scope,
        filtered,
        stdin
      );
      if (walker.stop || end === -1) return;
      i = end;
    }
  } else if (name === "xargs") {
    const after = unwrap(XARGS, texts, 1, written);
    if (after?.kind === "unknown")
      walker.stop = unknownOption(words.map((_, i) => written(i)).join(" "));
    else if (after?.kind === "next")
      started(walker, stmt, words.slice(after.at), cwd, scope, filtered, false);
  } else if (name === "ssh") {
    const after = unwrap(SSH, texts, 1, written);
    if (after?.kind === "unknown")
      walker.stop = unknownOption(words.map((_, i) => written(i)).join(" "));
    if (after?.kind !== "next") return;
    const command2 = words.slice(after.at);
    const script = command2.length > 0 ? joinedScript(walker.source, command2, scope) : stdin ? shellStdin(walker.source, stmt, scope) ?? walker.piped.get(stmt) ?? null : null;
    if (script !== null) nested(walker, script, "bash", elsewhere, filtered);
  } else if (name === "watch") {
    const after = unwrap(WATCH, texts, 1, written);
    if (after?.kind === "unknown")
      walker.stop = unknownOption(words.map((_, i) => written(i)).join(" "));
    if (after?.kind !== "next" || after.at >= words.length) return;
    nested(
      walker,
      joinedScript(walker.source, words.slice(after.at), scope),
      "sh",
      {
        cwd,
        environment: exportedEnvironment(scope),
        machine: walker.machine,
        repeated: true
      },
      filtered
    );
  } else if (RUNNERS.has(name)) {
    if (!words.slice(1).some(({ text }) => SHELL_MODE_WORD.test(text))) return;
    const script = runnerScript(
      walker,
      words,
      texts,
      RUNNERS.get(name),
      cwd,
      scope
    );
    if (script.kind === "unwalked") walker.stop = script;
    else if (script.kind === "script")
      nested(
        walker,
        script.script,
        "sh",
        {
          cwd: script.cwd,
          environment: exportedEnvironment(scope),
          machine: walker.machine,
          repeated: false
        },
        filtered
      );
  } else if (name === "docker") {
    const after = dockerCommand(texts, written);
    if (after?.kind === "unknown") {
      walker.stop = unknownOption(words.map((_, i) => written(i)).join(" "));
      return;
    }
    if (after?.kind !== "next" || after.at >= words.length) return;
    const command2 = words.slice(after.at);
    const found = program(
      walker.source,
      command2.map(({ node }) => node),
      scope
    );
    if (found.kind === "unwalked") {
      walker.stop = found;
      return;
    }
    const shell2 = found.kind === "words" ? SHELL_LANGUAGES.get(found.words[0]?.text.split("/").at(-1) ?? "") : void 0;
    if (found.kind === "words" && shell2 !== void 0)
      nestedShell(
        walker,
        stmt,
        found.words,
        shell2,
        elsewhere,
        scope,
        filtered,
        stdin
      );
    else contained(walker, stmt, command2, scope, filtered, stdin);
  }
}
function runnerScript(walker, words, texts, [options, subcommand, exec], cwd, scope) {
  const written = (i) => sourceOf(walker.source, words[i].node);
  const command2 = () => words.map((_, i) => written(i)).join(" ");
  let after = unwrap(options, texts, 1, written);
  if (after?.kind === "unknown") return unknownOption(command2());
  if (after?.kind !== "next") return { kind: "none" };
  let folders = after.folders;
  if (subcommand !== void 0 && exec !== void 0) {
    if (texts[after.at]?.text !== subcommand) return { kind: "none" };
    after = unwrap(exec, texts, after.at + 1, written);
    if (after?.kind === "unknown") return unknownOption(command2());
    if (after?.kind !== "next") return { kind: "none" };
    folders = [...folders, ...after.folders];
  }
  const { shellMode, at } = after;
  const start = moved(cwd, folders);
  if (shellMode.kind === "call")
    return {
      kind: "script",
      script: shellMode.script ?? unknownText(command2()),
      cwd: start
    };
  if (shellMode.kind === "off" || at >= words.length) return { kind: "none" };
  return {
    kind: "script",
    script: joinedScript(walker.source, words.slice(at), scope),
    cwd: start
  };
}
function contained(walker, stmt, words, scope, filtered, stdin) {
  const { depth, machine } = walker;
  walker.depth = depth + 1;
  walker.machine = "other";
  started(
    walker,
    stmt,
    words,
    null,
    { ...inner(scope), exported: /* @__PURE__ */ new Set() },
    filtered,
    stdin
  );
  walker.depth = depth;
  walker.machine = machine;
}
function started(walker, stmt, words, cwd, scope, filtered, stdin) {
  const child = { ...inner(scope), cwd };
  const found = program(
    walker.source,
    words.map(({ node }) => node),
    child
  );
  if (found.kind === "unwalked") {
    walker.stop = found;
    return;
  }
  if (found.kind === "split") {
    reread(walker, found.script, child, filtered);
    return;
  }
  if (found.words.length === 0) return;
  const expanded = expandedProgram(
    walker,
    words.slice(0, words.length - found.words.length).map(({ node }) => sourceOf(walker.source, node)),
    found.words,
    child
  );
  if (typeof expanded === "string") {
    reread(walker, expanded, child, filtered);
    return;
  }
  if (expanded !== null) {
    walker.stop = expanded;
    return;
  }
  if (!visited(walker, stmt, found.words, found.cwd, child, filtered)) return;
  runs(walker, stmt, found.words, found.cwd, child, filtered, stdin);
}
var FOLDER_STACK = /* @__PURE__ */ new Set(["pushd", "popd"]);
function changesFolder(walker, body, scope) {
  let changes = false;
  walk(body, (child) => {
    if (changes) return false;
    if (child.type !== "CallExpr") return;
    const name = programWords(
      program(walker.source, child.args, { cwd: null, vars: /* @__PURE__ */ new Map() })
    )[0]?.text ?? "";
    changes = name === "cd" || FOLDER_STACK.has(name) || scope.movers.has(name);
    return;
  });
  return changes;
}
function changeFolder(walker, words, scope) {
  const target = words.slice(1).find((word) => word.text !== "--" && !/^-[qsLP]+$/.test(word.text));
  const folder = target ? wordValue(walker.source, target.node, scope) : homedir();
  if (folder === null || folder === "-") scope.cwd = null;
  else if (isAbsolute(folder)) scope.cwd = resolve(folder);
  else scope.cwd = scope.cwd === null ? null : resolve(scope.cwd, folder);
}
function literalOutput(walker, stmt, scope) {
  if (stmt?.cmd?.type !== "CallExpr") return null;
  const [name, ...operands] = programWords(
    program(walker.source, stmt.cmd.args, scope)
  );
  if (name?.text === "cat")
    return operands.length === 0 ? shellStdin(walker.source, stmt, scope) : null;
  const values = operands.map(
    (word) => wordValue(walker.source, word.node, scope)
  );
  if (!values.every((value) => value !== null)) return null;
  if (name?.text === "echo")
    return values.some((value) => value.startsWith("-")) ? null : `${values.join(" ")}
`;
  if (name?.text !== "printf") return null;
  const [format, ...rest] = values;
  if (format === "%s") return rest.join("");
  if (format === String.raw`%s\n`)
    return rest.map((value) => `${value}
`).join("");
  return format !== void 0 && rest.length === 0 && !format.includes("%") ? unescapeAnsiC(format) : null;
}
var STDIN_REDIRECTS = /* @__PURE__ */ new Set([
  RedirOperator.RdrIn,
  RedirOperator.RdrInOut,
  RedirOperator.DplIn,
  RedirOperator.Hdoc,
  RedirOperator.DashHdoc,
  RedirOperator.WordHdoc
]);
var stdinRedirect = (stmt) => stmt.redirs.findLast(
  (redirect) => STDIN_REDIRECTS.has(redirect.op) && (redirect.n === null || redirect.n.value === "0")
);
function stdinScript(source, stmt) {
  const redirect = stdinRedirect(stmt);
  if ((redirect?.op === RedirOperator.Hdoc || redirect?.op === RedirOperator.DashHdoc) && redirect.hdoc)
    return heredocBody(source, redirect.hdoc);
  if (redirect?.op === RedirOperator.WordHdoc && redirect.word)
    return scriptText(source, redirect.word);
  return null;
}
function shellStdin(source, stmt, scope) {
  const redirect = stdinRedirect(stmt);
  if (redirect === void 0) return null;
  if ((redirect.op === RedirOperator.Hdoc || redirect.op === RedirOperator.DashHdoc) && redirect.hdoc) {
    const body = heredocBody(source, redirect.hdoc);
    const quoted = redirect.word?.parts.some(
      (part) => part.type !== "Lit" || part.value.includes("\\")
    );
    return quoted ? body : heredocValue(source, redirect.hdoc, scope) ?? unknownText(body.trimEnd());
  }
  if (redirect.op === RedirOperator.WordHdoc && redirect.word)
    return wordValue(source, redirect.word, scope) ?? unknownText(sourceOf(source, redirect.word));
  return unknownText(sourceOf(source, redirect));
}
function heredocValue(source, word, scope) {
  let out = "";
  for (const part of word.parts) {
    const value = part.type === "Lit" ? part.value.replaceAll(
      /\\([$`\\\n])/g,
      (_, ch) => ch === "\n" ? "" : ch
    ) : part.type === "ParamExp" ? paramValue(source, part, scope) : arithmExpansion(source, part, scope);
    if (value === null) return null;
    out += value;
  }
  return out;
}
function prefixWords(source, stmt, program2, scope) {
  const cmd = stmt.cmd;
  if (cmd?.type !== "CallExpr") return [];
  const at = program2 === void 0 ? cmd.args.length : cmd.args.indexOf(program2);
  return [
    ...cmd.assigns.map((assign) => {
      const text = sourceOf(source, assign);
      if (assign.name === null || assign.array !== null)
        return { text, value: null };
      const value = assign.value ? wordValue(source, assign.value, scope) : "";
      return {
        text,
        value: value === null ? null : `${assign.name.value}=${value}`
      };
    }),
    ...cmd.args.slice(0, at).map((word) => ({
      text: wordValue(source, word, scope) ?? scriptText(source, word),
      value: wordValue(source, word, scope)
    }))
  ];
}
var SHELL_VALUE_OPTIONS = /* @__PURE__ */ new Set(["--rcfile", "--init-file", "--emulate"]);
var LONG_OPTION = /^(?:--|\+-)[A-Za-z][\w-]*$/;
function nestedShell(walker, stmt, words, variant, place, scope, filtered, stdin) {
  let runsString = false;
  let readsStdin = false;
  let pipefail = false;
  let operand;
  for (let i = 1; i < words.length; i += 1) {
    const text = words[i].text;
    if (text === "--" || text === "-") {
      operand = words[i + 1];
      break;
    }
    if (SHELL_VALUE_OPTIONS.has(text)) {
      i += 1;
      continue;
    }
    if (LONG_OPTION.test(text)) continue;
    if (/^[-+][A-Za-z]+$/.test(text)) {
      if (text.startsWith("-") && text.includes("c")) runsString = true;
      if (text.startsWith("-") && text.includes("s")) readsStdin = true;
      const names = words.slice(i + 1, i + 1 + (text.match(/[oO]/g)?.length ?? 0)).map((word) => word.text);
      if (text.startsWith("-") && names.includes("pipefail")) pipefail = true;
      i += names.length;
      continue;
    }
    operand = words[i];
    break;
  }
  if (runsString) {
    if (operand === void 0) return;
    const script2 = wordValue(walker.source, operand.node, scope);
    nested(
      walker,
      script2 === null ? unknownText(sourceOf(walker.source, operand.node)) : pipefail ? `set -o pipefail
${script2}` : script2,
      variant,
      place,
      filtered
    );
    return;
  }
  if (operand !== void 0 && !readsStdin || !stdin) return;
  const script = shellStdin(walker.source, stmt, scope) ?? walker.piped.get(stmt) ?? null;
  if (script !== null) nested(walker, script, variant, place, filtered);
}
export {
  parseCommand,
  processEnvironment,
  scriptText,
  stdinScript,
  walkCommands,
  wordValue
};
