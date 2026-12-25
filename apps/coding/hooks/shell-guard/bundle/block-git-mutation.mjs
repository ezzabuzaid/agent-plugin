#!/usr/bin/env node
// Built from block-git-mutation.ts by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import "./chunks/chunk-JFBSJDY3.mjs";

// block-git-mutation.ts
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  readFileSync,
  realpathSync
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join as join2, relative, resolve } from "node:path";
import { stdin } from "node:process";
import { text } from "node:stream/consumers";

// node_modules/@deepagents/trajectory/dist/chunk-OK5SWKZH.js
import { join } from "node:path";
function claudeCodeRoot(env) {
  return env.CLAUDE_CONFIG_DIR || join(env.HOME, ".claude");
}

// block-git-mutation.ts
var CLAUDE = claudeCodeRoot({ ...process.env, HOME: homedir() });
var LOG_PATH = join2(CLAUDE, "hooks", "block-git-mutation.log");
async function loadWalk() {
  const [{ ShellWalk, ...reader }, { ShellParser }, { wasm }] = await Promise.all([
    import("./chunks/shell-walk-X5I4SQEN.mjs"),
    import("./chunks/dist-X3W36CU6.mjs"),
    import("./chunks/sh-wasm-CIUUCTSD.mjs")
  ]);
  const environment = {
    variables: new Map([
      ...Object.entries(process.env).flatMap(
        ([name, value]) => value === void 0 || name === "PWD" ? [] : [[name, { kind: "set", value }]]
      ),
      ["HOME", { kind: "set", value: homedir() }]
    ]),
    rest: "unset"
  };
  const parser = new ShellParser(await WebAssembly.compile(wasm()));
  return { ...reader, walk: new ShellWalk(parser, environment) };
}
var [
  { FOLDER_MOVES, commandCwd, statementText, texts, untestedCd, walk },
  { BinCmdOperator }
] = await Promise.all([loadWalk(), import("./chunks/sync-AKNUHNBD.mjs")]).catch(
  (err) => {
    logError("shell-walk", err);
    process.stderr.write(
      "Blocked: the git guard hook could not load shell-walk.ts, so it cannot check this command.\n"
    );
    process.exit(2);
  }
);
var READ_ONLY_COMMANDS = /* @__PURE__ */ new Set([
  "add",
  "apply",
  "blame",
  "cat-file",
  "check-ignore",
  "commit",
  "count-objects",
  "describe",
  "diff",
  "diff-index",
  "diff-tree",
  "clone",
  "fetch",
  "for-each-ref",
  "format-rev",
  // Checks the object store; --lost-found writes only under .git/lost-found.
  "fsck",
  "grep",
  "hash-object",
  "help",
  "init",
  "last-modified",
  "log",
  "ls-files",
  "ls-remote",
  "ls-tree",
  "merge-base",
  "merge-tree",
  "mv",
  "name-rev",
  "patch-id",
  "pull",
  "push",
  "remote",
  "repo",
  "rev-list",
  "rev-parse",
  "rm",
  "shortlog",
  "show",
  "status",
  "stripspace",
  "update-index",
  "url-parse",
  "version",
  "whatchanged",
  // Writes a tree object of the index and moves no ref, as hash-object writes a blob.
  "write-tree"
]);
var READ_ONLY_BRANCH_FLAGS = /* @__PURE__ */ new Set([
  "-a",
  "-r",
  "-v",
  "-vv",
  "--all",
  "--contains",
  "--list",
  "--merged",
  "--no-contains",
  "--no-merged",
  "--points-at",
  "--remotes",
  "--show-current",
  "--verbose"
]);
var VALUE_TAKING_BRANCH_FLAGS = /* @__PURE__ */ new Set([
  "--contains",
  "--no-contains",
  "--merged",
  "--no-merged",
  "--points-at",
  "--format",
  "--sort"
]);
var READ_ONLY_SUBCOMMANDS = /* @__PURE__ */ new Map(
  [
    ["stash", /* @__PURE__ */ new Set(["list", "show"])],
    ["refs", /* @__PURE__ */ new Set(["list", "exists"])],
    ["hook", /* @__PURE__ */ new Set(["list"])],
    ["worktree", /* @__PURE__ */ new Set(["list"])]
  ]
);
var READ_ONLY_REFLOG_SUBCOMMANDS = /* @__PURE__ */ new Set(["show", "exists"]);
var READ_ONLY_CONFIG_FLAGS = /* @__PURE__ */ new Set([
  "--get",
  "--get-all",
  "--get-regexp",
  "--get-urlmatch",
  "--get-color",
  "--get-colorbool",
  "--list",
  "-l"
]);
var WRITE_CONFIG_FLAGS = /* @__PURE__ */ new Set([
  "--add",
  "--unset",
  "--unset-all",
  "--replace-all",
  "--rename-section",
  "--remove-section",
  "--edit",
  "-e"
]);
function errorText(err) {
  return Error.isError(err) ? err.message : String(err);
}
function logError(stage, err) {
  const message = errorText(err);
  try {
    appendFileSync(
      LOG_PATH,
      `${(/* @__PURE__ */ new Date()).toISOString()} stage=${stage} error=${message}
`
    );
  } catch (logFailure) {
    process.stderr.write(
      `block-git-mutation: cannot write ${LOG_PATH} (${Error.isError(logFailure) ? logFailure.message : String(logFailure)}); stage=${stage} error=${message}
`
    );
  }
}
function pipeHidesFailure(call) {
  const pipe = (op) => op === BinCmdOperator.Pipe || op === BinCmdOperator.PipeAll;
  let at = call.path.length - 1;
  let piped = false;
  for (; at >= 0; at -= 1) {
    const frame = call.path[at];
    if (frame?.kind !== "binary" || !pipe(frame.cmd.op)) break;
    piped ||= frame.side === "x";
  }
  if (!piped) return false;
  for (; at >= 0; at -= 1) {
    const frame = call.path[at];
    if (frame?.kind !== "binary" || pipe(frame.cmd.op)) return false;
    if (frame.side === "x") return frame.cmd.op === BinCmdOperator.AndStmt;
  }
  return false;
}
var setsPipefail = (words) => (words[0] === "set" || words[0] === "setopt") && words.some((word) => /pipe_?fail/i.test(word));
function beforeDashes(args) {
  const at = args.indexOf("--");
  return at === -1 ? args : args.slice(0, at);
}
function skipGitGlobalOptions(tokens, index) {
  let i = index;
  for (let token = tokens[i]; token !== void 0; token = tokens[i]) {
    if (token === "-C" || token === "-c") {
      i += 2;
      continue;
    }
    if (token === "--config-env" || token === "--git-dir" || token === "--work-tree" || token === "--namespace" || token === "--exec-path" || token === "--super-prefix") {
      i += 2;
      continue;
    }
    if (token.startsWith("--git-dir=") || token.startsWith("--work-tree=") || token.startsWith("--namespace=") || token.startsWith("--exec-path=") || token.startsWith("--super-prefix=") || token.startsWith("-c")) {
      i += 1;
      continue;
    }
    if (token.startsWith("-")) {
      i += 1;
      continue;
    }
    return i;
  }
  return i;
}
function readOnlyBranch(tokens) {
  if (tokens.length === 0) return true;
  const listing = tokens.some((token) => ["--list", "-l"].includes(token));
  const words = tokens.values();
  for (const token of words) {
    if (READ_ONLY_BRANCH_FLAGS.has(token)) {
      if (VALUE_TAKING_BRANCH_FLAGS.has(token)) words.next();
      continue;
    }
    if (token.startsWith("--format=")) continue;
    if (token.startsWith("--sort=")) continue;
    if (token.startsWith("--contains=")) continue;
    if (token.startsWith("--no-contains=")) continue;
    if (token.startsWith("--merged=")) continue;
    if (token.startsWith("--no-merged=")) continue;
    if (token.startsWith("--points-at=")) continue;
    if (listing && (token === "-l" || !token.startsWith("-"))) continue;
    return false;
  }
  return true;
}
function upstreamBranch(tokens) {
  const [first, ...rest] = tokens;
  if (first === void 0) return false;
  const upstream = first === "-u" || first === "--set-upstream-to" || first === "--unset-upstream" || first.startsWith("--set-upstream-to=");
  return upstream && rest.every((token) => !token.startsWith("-"));
}
function helpRequest(tokens) {
  const first = tokens[0];
  return first !== void 0 && ["--help", "-h"].includes(first);
}
function readOnlyCommit(tokens) {
  for (const token of tokens) {
    if (token === "--") return true;
    if (token.length >= 4 && "--amend".startsWith(token)) return false;
  }
  return true;
}
function skipsHooks(subcommand, args) {
  const options = beforeDashes(args);
  if (subcommand === "commit" && isDryRun(args)) return false;
  for (const token of options) {
    if (token.length >= "--no-v".length && "--no-verify".startsWith(token))
      return true;
    if (subcommand !== "commit" || !/^-[a-z]+$/i.test(token)) continue;
    for (const letter of token.slice(1)) {
      if ("mFcCt".includes(letter)) break;
      if (letter === "n") return true;
    }
  }
  return false;
}
var HOOK_SWITCH = /^hook\..+\.enabled$/i;
var HOOK_DEFINITION = /^hook\.(.+)\.(?:command|event)$/i;
var COMMAND_HOOKS = {
  commit: ["pre-commit", "commit-msg"],
  push: ["pre-push"]
};
function changesHooks(environment, subcommand, options, cwd2, folder) {
  if (environment.variables.entries().some(
    ([name, value]) => /^GIT_CONFIG_(?:KEY_\d+|PARAMETERS)$/.test(name) && value.kind !== "unset" && (value.kind !== "set" || /core\.hookspath|\bhook\./i.test(value.value))
  ))
    return true;
  let configured;
  const words = options.values();
  for (const option of words) {
    const fromEnvironment = option.startsWith("--config-env");
    let setting;
    if (option === "-c" || option === "--config-env") {
      setting = words.next().value;
    } else if (option.startsWith("--config-env=")) {
      setting = option.slice("--config-env=".length);
    } else if (option.startsWith("-c")) {
      setting = option.slice(2);
    }
    if (setting === void 0) continue;
    const [key = "", ...value] = setting.split("=");
    if (HOOK_SWITCH.test(key)) return true;
    const defined = HOOK_DEFINITION.exec(key)?.[1];
    if (defined !== void 0) {
      configured ??= configuredHooks(options, cwd2);
      if (configured === void 0 || configured.has(defined)) return true;
      continue;
    }
    if (key.toLowerCase() !== "core.hookspath") continue;
    if (fromEnvironment || !repoHookFolder(
      COMMAND_HOOKS[subcommand] ?? [],
      options,
      folder,
      value.join("=")
    ))
      return true;
  }
  return false;
}
function gitLocation(globalOptions) {
  const location = [];
  const words = globalOptions.entries();
  for (const [i, option] of words) {
    if (option === "-c" || option === "--config-env") words.next();
    else if (option.startsWith("-c") || option.startsWith("--config-env="))
      continue;
    else if (globalOptions[i - 1] === "-C")
      location.push(option.replace(/^~(?=\/|$)/, homedir()));
    else location.push(option);
  }
  return location;
}
function configuredHooks(globalOptions, cwd2) {
  const { status, stdout } = spawnSync(
    "git",
    [
      ...gitLocation(globalOptions),
      "config",
      "--name-only",
      "--get-regexp",
      "^hook\\."
    ],
    { cwd: cwd2, encoding: "utf8" }
  );
  if (status !== 0 && status !== 1) return void 0;
  return new Set(
    stdout.split("\n").flatMap((name) => /^hook\.(.+)\.[^.]+$/.exec(name)?.[1] ?? [])
  );
}
function repoHookFolder(hooks, globalOptions, folder, hooksPath) {
  if (folder === null) return false;
  if (!hooksPath || isAbsolute(hooksPath) || /^~|[$`]/.test(hooksPath))
    return false;
  const top = spawnSync(
    "git",
    [...gitLocation(globalOptions), "rev-parse", "--show-toplevel"],
    { cwd: folder, encoding: "utf8" }
  );
  if (top.status !== 0) return false;
  try {
    const root = realpathSync(top.stdout.trim());
    const hookFolder = realpathSync(resolve(root, hooksPath));
    const inside = relative(root, hookFolder);
    if (inside.startsWith("..") || isAbsolute(inside)) return false;
    return hooks.some((hook) => existsSync(join2(hookFolder, hook)));
  } catch (error) {
    if (UNREADABLE_FILE.has(errorCode(error))) return false;
    throw error;
  }
}
var TRAILER = /\b(?:co-authored-by|claude-session)\s*:/i;
var UNREADABLE_FILE = /* @__PURE__ */ new Set([
  "ENOENT",
  "ENOTDIR",
  "EISDIR",
  "EACCES",
  "EPERM"
]);
function errorCode(error) {
  return Error.isError(error) && "code" in error ? error.code : void 0;
}
function carriesTrailer(command2, args, cwd2) {
  if (TRAILER.test(command2)) return true;
  for (const [i, token] of args.entries()) {
    const file = token === "-F" || token === "--file" ? args[i + 1] : token.startsWith("--file=") ? token.slice("--file=".length) : token.startsWith("-F") && token.length > 2 ? token.slice(2) : void 0;
    if (file === void 0 || file === "" || file === "-") continue;
    try {
      if (TRAILER.test(readFileSync(resolve(cwd2, file), "utf8"))) return true;
    } catch (error) {
      if (!UNREADABLE_FILE.has(errorCode(error))) throw error;
    }
  }
  return false;
}
function isPrivateIndex(index) {
  const path = index.replace(/\/+$/, "");
  return path !== "" && !path.endsWith(".git/index");
}
var variable = (environment, name) => environment.variables.get(name) ?? (environment.rest === "unset" ? { kind: "unset" } : { kind: "maybe-unset" });
function usesPrivateIndex(environment) {
  const index = variable(environment, "GIT_INDEX_FILE");
  if (index.kind === "set") return isPrivateIndex(index.value);
  return index.kind === "unknown";
}
var movesRepository = (environment) => ["GIT_DIR", "GIT_WORK_TREE"].some(
  (name) => variable(environment, name).kind !== "unset"
);
function privateIndexReadTree(isPrivate, args) {
  return isPrivate && !args.some((token) => /^-[A-Za-tv-z]*u[A-Za-z]*$/.test(token));
}
function namedPaths(args, valueOptions) {
  const paths = [];
  let afterDashes = false;
  const words = args.values();
  for (const token of words) {
    if (afterDashes) {
      paths.push(token);
      continue;
    }
    if (token === "--") {
      afterDashes = true;
      continue;
    }
    if (valueOptions.has(token)) {
      words.next();
      continue;
    }
    if (/^-[a-z]+$/i.test(token)) {
      const letters = token.slice(1);
      const valueAt = letters.split("").findIndex((letter) => valueOptions.has(`-${letter}`));
      if (valueAt === letters.length - 1) words.next();
      continue;
    }
    if (token.startsWith("-")) continue;
    paths.push(token);
  }
  return paths;
}
var COMMIT_VALUE_OPTIONS = /* @__PURE__ */ new Set([
  "-m",
  "-F",
  "-c",
  "-C",
  "-t",
  "--message",
  "--file",
  "--reuse-message",
  "--reedit-message",
  "--template",
  "--author",
  "--date",
  "--cleanup",
  "--fixup",
  "--squash",
  "--trailer"
]);
function commitScope(args) {
  const options = beforeDashes(args);
  const pathspecFile = options.some(
    (token) => token.startsWith("--pathspec-from-file")
  );
  const all = options.some(
    (token) => token === "--all" || /^-[a-z]+$/i.test(token) && /^-[^mFcCt]*a/.test(token)
  );
  const include = options.some(
    (token) => token.length >= "--inc".length && "--include".startsWith(token) || /^-[a-z]+$/i.test(token) && /^-[^mFcCt]*i/.test(token)
  );
  const paths = namedPaths(
    args.filter((token) => !token.startsWith("--pathspec-from-file")),
    COMMIT_VALUE_OPTIONS
  );
  return {
    wholeIndex: all || include || paths.length === 0 && !pathspecFile,
    paths
  };
}
function isDryRun(args) {
  const options = beforeDashes(args);
  return options.some(
    (token) => token.length >= "--dr".length && "--dry-run".startsWith(token)
  );
}
function outputFile(args) {
  const options = beforeDashes(args);
  const at = options.indexOf("--output");
  if (at >= 0) return options[at + 1] ?? "";
  return options.find((arg) => arg.startsWith("--output="))?.slice("--output=".length);
}
function insideGitFolder(path, cwd2) {
  return resolve(cwd2, path.replace(/^~(?=\/|$)/, homedir())).split("/").includes(".git");
}
function covers(commitPaths, path) {
  return commitPaths.some(
    (commitPath) => commitPath === path || commitPath === "." || path.startsWith(`${commitPath.replace(/\/+$/, "")}/`)
  );
}
function resyncDiff(subcommand, args) {
  const options = beforeDashes(args);
  return subcommand === "diff" && options.some((arg) => arg === "--cached" || arg === "--staged") && options.includes("-R");
}
function pipeInto(call, side) {
  const frame = call.path.at(-1);
  return frame?.kind === "binary" && frame.side === side && (frame.cmd.op === BinCmdOperator.Pipe || frame.cmd.op === BinCmdOperator.PipeAll) ? frame.cmd : void 0;
}
var CLONE_VALUE_OPTIONS = /* @__PURE__ */ new Set([
  "-b",
  "--branch",
  "-o",
  "--origin",
  "-c",
  "--config",
  "--depth",
  "--reference",
  "--reference-if-able",
  "--separate-git-dir",
  "-u",
  "--upload-pack",
  "-j",
  "--jobs",
  "--filter",
  "--template",
  "--shallow-since",
  "--shallow-exclude",
  "--server-option",
  "--bundle-uri"
]);
function clonesCheckout(args, cwd2) {
  const [source] = namedPaths(args, CLONE_VALUE_OPTIONS);
  const repository = source === void 0 ? void 0 : repositoryOf(source);
  if (repository !== void 0 && remoteRepositories(cwd2).has(repository))
    return true;
  const folders = args.flatMap((token, at) => {
    const reference = /^--reference(?:-if-able)?(?:=(.*))?$/.exec(token);
    if (reference === null) return [];
    const folder = reference[1] ?? args[at + 1];
    return folder === void 0 || folder === "" ? [] : [folder];
  });
  if (source !== void 0 && source !== "" && repository === void 0)
    folders.push(source.replace(/^file:\/\//, ""));
  return folders.some(
    (folder) => existsSync(
      join2(resolve(cwd2, folder.replace(/^~(?=\/|$)/, homedir())), ".git")
    )
  );
}
var TREE_COPIERS = /* @__PURE__ */ new Set(["cp", "rsync", "ditto", "tar"]);
function isCheckout(folder) {
  return existsSync(join2(folder.replace(/\/+$/, ""), ".git"));
}
function archivesIntoCheckout(args, cwd2) {
  const at = args.findIndex((arg) => arg === "-o" || arg === "--output");
  const output = at >= 0 ? args[at + 1] : args.find((arg) => arg.startsWith("--output="))?.slice("--output=".length);
  if (output === void 0) return false;
  let folder = dirname(resolve(cwd2, output.replace(/^~(?=\/|$)/, homedir())));
  for (; ; ) {
    if (isCheckout(folder)) return true;
    const parent = dirname(folder);
    if (parent === folder) return false;
    folder = parent;
  }
}
function copiesCheckout(tokens, cwd2) {
  const name = tokens[0]?.split("/").at(-1);
  if (name === void 0 || !TREE_COPIERS.has(name)) return void 0;
  const args = tokens.slice(1);
  const at = (path, base) => resolve(base, path.replace(/^~(?=\/|$)/, homedir()));
  if (name === "tar") {
    const bundles = args.filter(
      (arg) => /^-?[a-z]+$/i.test(arg) && !arg.startsWith("--")
    );
    const creates = args.includes("--create") || bundles.some(
      (arg, i) => (i === 0 || arg.startsWith("-")) && arg.includes("c")
    );
    if (!creates) return void 0;
    let base = cwd2;
    const sources = [];
    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i] ?? "";
      if (arg === "-C" || arg === "--directory")
        base = at(args[i += 1] ?? "", cwd2);
      else if (/^-?[A-Za-eg-z]*f[A-Za-z]*$/.test(arg) && !arg.startsWith("--"))
        i += 1;
      else if (!arg.startsWith("-")) sources.push(at(arg, base));
    }
    return sources.some(isCheckout) ? name : void 0;
  }
  if (name === "rsync" && args.some((arg) => arg.startsWith("--files-from")))
    return void 0;
  if (name === "cp" && !args.some((arg) => /^-[A-Za-z]*[rRa]/.test(arg)))
    return void 0;
  const operands = args.filter((arg) => !arg.startsWith("-"));
  return operands.slice(0, -1).some((source) => isCheckout(at(source, cwd2))) ? name : void 0;
}
function repositoryOf(source) {
  let host;
  let path;
  if (source.includes("://")) {
    if (!URL.canParse(source)) return void 0;
    const url = new URL(source);
    if (url.protocol === "file:") return void 0;
    [host, path] = [url.hostname, url.pathname];
  } else {
    [, host, path] = /^(?:[^@/:]*@)?([^/:]+):(.*)$/.exec(source) ?? [];
  }
  const repository = path?.replace(/\/+$/, "").replace(/\.git$/i, "").replace(/^\/+/, "");
  if (host === void 0 || host === "") return void 0;
  if (repository === void 0 || repository === "") return void 0;
  return `${host}/${repository}`.toLowerCase();
}
function gitAnswer(args) {
  return spawnSync("git", args, { encoding: "utf8" }).stdout;
}
function remoteRepositories(cwd2) {
  return new Set(
    (gitAnswer(["-C", cwd2, "remote", "-v"]) ?? "").split("\n").flatMap((line) => repositoryOf(line.split(/\s+/)[1] ?? "") ?? [])
  );
}
function inThrowawayFolder(path) {
  const uid = process.getuid?.();
  if (uid === void 0) return false;
  try {
    const real = realpathSync(path);
    const inside = (root, rest) => {
      const rel = relative(realpathSync(root), real);
      return !rel.startsWith("..") && !isAbsolute(rel) && rest.test(rel);
    };
    return inside(
      join2("/tmp", `claude-${uid}`),
      /^[^/]+\/[^/]+\/scratchpad(?:\/|$)/
    ) || inside(join2(CLAUDE, "scratch"), /^[^/]/);
  } catch {
    return false;
  }
}
function isBareRepository(path) {
  const answer = gitAnswer(["-C", path, "rev-parse", "--is-bare-repository"]);
  return answer?.trim() === "true";
}
function throwawayRepository(globalOptions, start) {
  if (start === null) return false;
  let folder = start;
  for (let i = 0; i < globalOptions.length; i += 1) {
    const option = globalOptions[i] ?? "";
    if (/^--(?:git-dir|work-tree)(?:=|$)/.test(option)) return false;
    if (option !== "-C") continue;
    const target = globalOptions[i + 1] ?? "";
    if (/[$`]/.test(target)) return false;
    folder = resolve(folder, target.replace(/^~(?=\/|$)/, homedir()));
    i += 1;
  }
  const toplevel = spawnSync(
    "git",
    ["-C", folder, "rev-parse", "--show-toplevel"],
    { encoding: "utf8" }
  );
  if (toplevel.status !== 0 || !inThrowawayFolder(toplevel.stdout.trim()))
    return false;
  const { stdout, status } = spawnSync("git", ["-C", folder, "remote", "-v"], {
    encoding: "utf8"
  });
  if (status !== 0) return false;
  return stdout.split("\n").filter(Boolean).every((line) => {
    const url = line.split(/\s+/)[1] ?? "";
    if (repositoryOf(url) !== void 0) return false;
    const remote = resolve(folder, url.replace(/^file:\/\//, ""));
    return inThrowawayFolder(remote) && isBareRepository(remote);
  });
}
function readOnlySymbolicRef(args) {
  const [name, ...more] = args.filter(
    (arg) => !["-q", "--quiet", "--short", "--no-recurse", "--recurse"].includes(arg)
  );
  return name !== void 0 && more.length === 0 && !name.startsWith("-");
}
var TAG_LIST_OPTIONS = /* @__PURE__ */ new Set([
  "-l",
  "--list",
  "--contains",
  "--no-contains",
  "--points-at",
  "--merged",
  "--no-merged"
]);
var TAG_LIST_MODIFIERS = /* @__PURE__ */ new Set([
  "--sort",
  "--format",
  "-i",
  "--ignore-case",
  "--column",
  "--no-column",
  "--color",
  "--no-color"
]);
function readOnlyTag(args) {
  const option = (arg) => arg.replace(/=.*/s, "");
  const lists = (arg) => TAG_LIST_OPTIONS.has(option(arg)) || /^-n\d*$/.test(arg);
  const modifies = (arg) => TAG_LIST_MODIFIERS.has(option(arg));
  if (!args.every((arg) => !arg.startsWith("-") || lists(arg) || modifies(arg)))
    return false;
  return args.some(lists) || args.every((arg) => arg.startsWith("-"));
}
function readOnlyReflog(tokens) {
  const first = tokens[0];
  if (first === void 0) return true;
  if (first.startsWith("-")) return true;
  return READ_ONLY_REFLOG_SUBCOMMANDS.has(first);
}
function readOnlyInterpretTrailers(args) {
  return args.includes("--parse") && !args.includes("--in-place");
}
function readOnlyConfig(args) {
  for (const tok of args) {
    if (WRITE_CONFIG_FLAGS.has(tok)) return false;
  }
  for (const tok of args) {
    if (READ_ONLY_CONFIG_FLAGS.has(tok) || tok.startsWith("--get")) return true;
  }
  const positional = args.filter((tok) => !tok.startsWith("-"));
  return positional.length <= 1;
}
var CONFIG_SCOPES = /* @__PURE__ */ new Set([
  "--local",
  "--global",
  "--system",
  "--worktree"
]);
function hooksPathConfig(tokens, globalOptions, folder) {
  const fileOption = (token) => token === "--file" || token === "-f";
  const args = tokens.filter(
    (token, i) => !CONFIG_SCOPES.has(token) && !token.startsWith("--file=") && !fileOption(token) && !fileOption(tokens[i - 1])
  );
  const unset = args[0] === "--unset";
  const [key, ...values] = unset ? args.slice(1) : args;
  if (key?.toLowerCase() !== "core.hookspath") return false;
  if (values.some((token) => token.startsWith("-"))) return false;
  if (unset) return values.length === 0;
  const beyondRepo = tokens.some(
    (token) => token === "--global" || token === "--system" || token.startsWith("--file=") || fileOption(token)
  );
  const [hooksPath, ...more] = values;
  return !beyondRepo && hooksPath !== void 0 && more.length === 0 && repoHookFolder(
    Object.values(COMMAND_HOOKS).flat(),
    globalOptions,
    folder,
    hooksPath
  );
}
var SCRIPT_FLAGS = /* @__PURE__ */ new Map([
  ["node", /* @__PURE__ */ new Set(["-e", "--eval", "-p", "--print"])],
  ["bun", /* @__PURE__ */ new Set(["-e", "--eval", "-p", "--print"])],
  ["deno", /* @__PURE__ */ new Set(["eval"])],
  ["python", /* @__PURE__ */ new Set(["-c"])],
  ["python3", /* @__PURE__ */ new Set(["-c"])]
]);
function inlineScripts(words) {
  const scripts = [];
  for (const [i, word] of words.entries()) {
    const flags = SCRIPT_FLAGS.get(word.split("/").pop() ?? "");
    if (!flags) continue;
    const after = words.slice(i + 1);
    const at = after.findIndex(
      (option) => flags.has(option) || !option.startsWith("-")
    );
    const flag = after[at];
    const script = after[at + 1];
    if (flag !== void 0 && flags.has(flag) && script !== void 0)
      scripts.push(script);
  }
  return scripts;
}
var STDIN_INTERPRETERS = /* @__PURE__ */ new Set([
  "node",
  "bun",
  "deno",
  "tsx",
  "python",
  "python3"
]);
var UNREAD = "<expr>";
function listItems(text2) {
  const item = /(?:\s*([a-z]{0,2})(['"`])((?:\\.|(?!\2)[^\\])*)\2\s*|(?:[^,(]|\([^)]*\))+)(?:,|$)/gi;
  return [...text2.matchAll(item)].filter((match) => match[0].trim() !== "").map(
    ([, prefix, , body]) => prefix !== void 0 && body !== void 0 && !/f/i.test(prefix) ? body : UNREAD
  );
}
function stringMask(script) {
  const inside = new Array(script.length).fill(false);
  let i = 0;
  while (i < script.length) {
    const quote = script[i];
    if (quote !== "'" && quote !== '"' && quote !== "`") {
      i += 1;
      continue;
    }
    const close = quote !== "`" && script.startsWith(quote.repeat(3), i) ? quote.repeat(3) : quote;
    const multiline = close.length === 3 || quote === "`";
    let j = i + close.length;
    while (j < script.length && !script.startsWith(close, j)) {
      if (!multiline && script[j] === "\n") break;
      j += script[j] === "\\" ? 2 : 1;
    }
    const end = Math.min(
      j + (script.startsWith(close, j) ? close.length : 0),
      script.length
    );
    inside.fill(true, i, end);
    i = Math.max(end, i + 1);
  }
  return inside;
}
function shellText(quote, body) {
  const text2 = quote === "`" ? body.replaceAll(/\$\{[^}]*\}/g, "$expr") : body;
  return text2.replaceAll(/\\(.)/gs, (_, ch) => {
    if (ch === "n") return "\n";
    if (ch === "t") return "	";
    return ch;
  });
}
function scriptGitCommands(script) {
  const commands = [];
  const inside = stringMask(script);
  const call = /\b(?:execSync|exec|execFileSync|execFile|spawnSync|spawn|system|run|call|check_call|check_output|getoutput|Popen)\s*\(\s*/g;
  for (const match of script.matchAll(call)) {
    if (inside[match.index]) continue;
    const rest = script.slice(match.index + match[0].length);
    const [string, quote, body] = rest.match(/^(['"`])((?:\\.|(?!\1)[^\\])*)\1/) ?? [];
    if (string !== void 0 && quote !== void 0 && body !== void 0) {
      if (body === "git") {
        const list2 = rest.slice(string.length).match(/^\s*,\s*\[([^\]]*)\]/);
        commands.push({
          kind: "words",
          words: ["git", ...listItems(list2?.[1] ?? "")]
        });
      } else if (/^git\s/.test(body)) {
        commands.push({ kind: "shell", text: shellText(quote, body) });
      }
      continue;
    }
    const list = rest.match(/^\[([^\]]*)\]/)?.[1];
    if (list !== void 0) {
      const items = listItems(list);
      if (items[0] === "git") commands.push({ kind: "words", words: items });
    }
  }
  return commands;
}
function gitCall(tokens) {
  const program = tokens[0];
  if (program !== "git" && !program?.endsWith("/git")) return null;
  const subcommandIndex = skipGitGlobalOptions(tokens, 1);
  const subcommand = tokens[subcommandIndex];
  if (subcommand === void 0 || subcommand === UNREAD) return null;
  return {
    globalOptions: tokens.slice(1, subcommandIndex),
    subcommand,
    args: tokens.slice(subcommandIndex + 1)
  };
}
var STAGING_COMMANDS = /* @__PURE__ */ new Set(["add", "rm", "mv"]);
function stagesNothing(args) {
  const options = beforeDashes(args);
  return options.some(
    (token) => token === "--dry-run" || /^-[A-Za-mo-z]*n[A-Za-z]*$/.test(token)
  );
}
var NO_ENVIRONMENT = { variables: /* @__PURE__ */ new Map(), rest: "unset" };
var REMOTE_ENVIRONMENT = {
  variables: /* @__PURE__ */ new Map(),
  rest: "unknown"
};
async function interpreterBlocks(call, words, cwd2, depth) {
  const commands = [];
  for (const script of inlineScripts(words))
    for (const command2 of scriptGitCommands(script))
      commands.push({ command: command2, script });
  if (call.stdin !== null && words.some((word) => STDIN_INTERPRETERS.has(word.split("/").at(-1) ?? "")))
    for (const command2 of scriptGitCommands(call.stdin))
      commands.push({ command: command2, script: call.stdin });
  const blocked = [];
  for (const { command: command2, script } of commands) {
    const folder = /\bcwd\b/.test(script) ? null : commandCwd(call);
    if (command2.kind === "shell") {
      blocked.push(
        ...await blockedGitCommands(
          command2.text,
          "bash",
          cwd2,
          folder,
          depth + 1
        )
      );
      continue;
    }
    const git = gitCall(command2.words);
    if (git)
      blocked.push(
        ...judge(
          [
            {
              ...git,
              isPrivate: false,
              piped: false,
              environment: NO_ENVIRONMENT,
              resync: false,
              script: command2.words.join(" "),
              folder,
              untestedCd: null
            }
          ],
          cwd2
        )
      );
  }
  return blocked;
}
var unreadCommand = (item) => item.kind === "unknown-program" ? statementText(item.script, item.stmt) : statementText(item.by.script, item.by.stmt);
async function blockedGitCommands(command2, variant, cwd2, start, depth) {
  const walked2 = await walkGit(command2, variant, cwd2, start, depth);
  if (walked2.kind === "unreadable") return [];
  if (walked2.kind === "unread")
    return [
      {
        subcommand: unreadCommand(walked2.item),
        reason: `unwalked-${walked2.item.kind === "unknown-program" ? "unknown-program" : walked2.item.reason}`
      }
    ];
  return walked2.blocked;
}
async function walkGit(command2, variant, cwd2, start, depth) {
  const items = [];
  try {
    for await (const item of walk.line(command2, variant, start))
      items.push(item);
  } catch (error) {
    return { kind: "unreadable", error };
  }
  const found = [];
  const pipefail = /* @__PURE__ */ new Set();
  const resyncs = /* @__PURE__ */ new Set();
  const moves = /* @__PURE__ */ new Map();
  for (const item of items) {
    if (item.kind === "unwalked" || item.kind === "unknown-program")
      return { kind: "unread", item };
    if (item.kind !== "program") continue;
    const words = texts(item);
    if (setsPipefail(words)) pipefail.add(item.script);
    if (depth < 2) found.push(await interpreterBlocks(item, words, cwd2, depth));
    const git = gitCall(words);
    if (git === null) {
      const copier = copiesCheckout(words, cwd2);
      if (copier !== void 0)
        found.push([{ subcommand: copier, reason: "checkout-copy" }]);
    } else {
      const environment = item.place.kind === "local" ? item.place.environment : REMOTE_ENVIRONMENT;
      if (resyncDiff(git.subcommand, git.args)) {
        const pipe = pipeInto(item, "x");
        if (pipe) resyncs.add(pipe);
      }
      const into = pipeInto(item, "y");
      const moved = movesRepository(environment);
      const cd = moved ? null : untestedCd(item, moves.get(item.script) ?? []);
      found.push({
        ...git,
        isPrivate: usesPrivateIndex(environment),
        piped: !pipefail.has(item.script) && pipeHidesFailure(item),
        environment,
        resync: into !== void 0 && resyncs.has(into),
        script: item.script.text,
        folder: moved ? null : commandCwd(item),
        untestedCd: cd
      });
    }
    if (FOLDER_MOVES.has(item.name))
      moves.set(item.script, [...moves.get(item.script) ?? [], item]);
  }
  return { kind: "read", blocked: judge(found, cwd2) };
}
function judge(found, cwd2) {
  const blocked = [];
  const guard = (subcommand, hint) => blocked.push({
    subcommand,
    reason: "guard",
    ...hint !== void 0 && { hint }
  });
  for (const [at, call] of found.entries()) {
    if (Array.isArray(call)) {
      blocked.push(...call);
      continue;
    }
    const hintIn = (passes) => call.untestedCd !== null && passes(call.untestedCd.folder) ? call.untestedCd.hint : void 0;
    const later = found.slice(at + 1).filter((item) => !Array.isArray(item));
    const { subcommand, args, isPrivate, globalOptions, script } = call;
    if (helpRequest(args)) continue;
    const output = outputFile(args);
    if (output !== void 0 && (subcommand === "diff-tree" || subcommand === "diff-index" || insideGitFolder(output, cwd2))) {
      guard(subcommand);
      continue;
    }
    if (subcommand === "branch") {
      if (!readOnlyBranch(args) && !upstreamBranch(args)) guard(subcommand);
      continue;
    }
    if (subcommand === "commit" || subcommand === "push") {
      const hooks = (folder) => changesHooks(call.environment, subcommand, globalOptions, cwd2, folder);
      const refused = skipsHooks(subcommand, args) || subcommand === "commit" && (!readOnlyCommit(args) || carriesTrailer(script, args, cwd2));
      if (refused || hooks(call.folder))
        guard(
          subcommand,
          refused ? void 0 : hintIn((folder) => !hooks(folder))
        );
      else if (subcommand === "commit" && !isPrivate && !isDryRun(args) && commitScope(args).wholeIndex)
        blocked.push({ subcommand, reason: "whole-index" });
      else if (subcommand === "commit" && !isDryRun(args) && call.piped)
        blocked.push({ subcommand, reason: "piped-commit" });
      continue;
    }
    if (STAGING_COMMANDS.has(subcommand)) {
      if (isPrivate || stagesNothing(args)) continue;
      const staged = namedPaths(
        args.filter((token) => !token.startsWith("--pathspec-from-file")),
        /* @__PURE__ */ new Set()
      );
      const committed = later.filter(
        (run) => run.subcommand === "commit" && !run.isPrivate && !isDryRun(run.args)
      ).flatMap((run) => commitScope(run.args).paths);
      if (staged.length === 0 || !staged.every((path) => covers(committed, path)))
        blocked.push({ subcommand, reason: "shared-index" });
      continue;
    }
    if (subcommand === "apply") {
      const toIndex = args.some(
        (token) => ["--cached", "--index", "--3way", "-3"].includes(token)
      );
      const resync = call.resync && namedPaths(args, /* @__PURE__ */ new Set()).length === 0;
      if (toIndex && !isPrivate && !args.includes("--check") && !resync)
        blocked.push({ subcommand, reason: "shared-index" });
      continue;
    }
    if (subcommand === "update-index") {
      const refreshOnly = args.every(
        (token) => [
          "-q",
          "--refresh",
          "--really-refresh",
          "--ignore-missing",
          "--unmerged"
        ].includes(token)
      );
      if (!isPrivate && !refreshOnly)
        blocked.push({ subcommand, reason: "shared-index" });
      continue;
    }
    if (subcommand === "archive") {
      if (archivesIntoCheckout(args, cwd2))
        blocked.push({ subcommand: "git archive", reason: "checkout-copy" });
      continue;
    }
    if (subcommand === "clone") {
      if (clonesCheckout(args, cwd2))
        blocked.push({ subcommand, reason: "checkout-clone" });
      continue;
    }
    if (subcommand === "tag") {
      if (!readOnlyTag(args) && !throwawayRepository(globalOptions, call.folder))
        guard(
          subcommand,
          hintIn((folder) => throwawayRepository(globalOptions, folder))
        );
      continue;
    }
    if (subcommand === "symbolic-ref") {
      if (!readOnlySymbolicRef(args)) guard(subcommand);
      continue;
    }
    const readingForms = READ_ONLY_SUBCOMMANDS.get(subcommand);
    if (readingForms) {
      if (!readingForms.has(args[0] ?? "")) guard(subcommand);
      continue;
    }
    if (subcommand === "read-tree") {
      if (!privateIndexReadTree(isPrivate, args)) guard(subcommand);
      continue;
    }
    if (subcommand === "reflog") {
      if (!readOnlyReflog(args)) guard(subcommand);
      continue;
    }
    if (subcommand === "config") {
      if (!readOnlyConfig(args) && !hooksPathConfig(args, globalOptions, call.folder))
        guard(
          subcommand,
          hintIn((folder) => hooksPathConfig(args, globalOptions, folder))
        );
      continue;
    }
    if (subcommand === "interpret-trailers") {
      if (!readOnlyInterpretTrailers(args)) guard(subcommand);
      continue;
    }
    if (!READ_ONLY_COMMANDS.has(subcommand)) guard(subcommand);
  }
  return blocked;
}
function deny(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason
      }
    })
  );
}
var REASONS = {
  guard: "User guardrail: agents may inspect git state and may init, commit, fetch, pull, push, and set up remotes and upstream branches, and point core.hooksPath at the repo's hook folder, but must not reset, checkout, switch, restore, merge, rebase, tag (allowed only in a throwaway repo under a session scratchpad or ~/.claude/scratch whose every remote is a bare repo there; name that repo with `git -C <repo> tag`, not with cd), or otherwise rewrite history, refs, or the working tree unless the user changes this hook. Also blocked on a commit or push: --no-verify, -c core.hooksPath set to anything but a folder of the repo that holds the command's hook (name the repo with -C, not cd), a hook.*.enabled key, a hook.<name>.command or .event key for a hook that config already defines, and these keys set through --config-env, GIT_CONFIG_PARAMETERS or GIT_CONFIG_KEY_<n> (fix what the repo hook reports, or ask the user) and an attribution trailer in a commit message (Co-Authored-By:, Claude-Session:). The same rules apply to git that a node or python script runs.",
  "shared-index": "Every session in a checkout shares .git/index, and a commit without paths takes everything staged there. Stage only in the Bash command that commits those paths: `git add -- <paths> && git commit --only -m <msg> -- <paths>` (delete or move a file with plain rm or mv, then name the old and new paths).",
  "whole-index": "A commit without paths, or with -a or -i, takes everything staged in the shared .git/index, including files another session staged. Name the paths: `git commit -m <msg> -- <paths>`.",
  "piped-commit": "A pipe after git commit hides its exit status: the pipeline returns the last filter's status, so a later `&&` step runs even when the pre-commit hook refuses the commit. Drop the pipe (read the full commit output), or put `set -o pipefail;` first.",
  "checkout-clone": "Every session shares one checkout, and AGENTS.md forbids a clone, worktree or other copy of it, by its folder or its URL: a copy proves the copy, not what ships. Build and test in the checkout; the pre-push Build proves an exact commit in a snapshot. Read an old file with `git show <rev>:<path>`.",
  "checkout-copy": "Every session shares one checkout, and CLAUDE.md forbids a clone, worktree or other copy of it, made with git or with cp, rsync, ditto or tar: a copy proves the copy, not what ships. Build and test in the checkout; copy a single file or a subfolder if you need one. Read an old file with `git show <rev>:<path>`.",
  "unwalked-depth": "A shell command that a node or python script of this command runs nests a script more than 4 shells deep, which the guard does not read, so it may run any git command. Write the command out.",
  "unwalked-unknown-text": "A shell command that a node or python script of this command runs runs a script (an eval or trap action, a shell's -c string, heredoc or piped stdin, or the command of ssh, watch or a runner's -c) whose text depends on a value the guard cannot know, so it may run any git command. Write the command out.",
  "unwalked-unknown-option": 'A shell command that a node or python script of this command runs has a wrapper (env, nice, sudo, timeout\u2026) with an option the guard does not know, or a value that is not quoted or may be an option, so the guard cannot tell which command it runs: it may be git. Drop the option; quote the value (env A="$x" ls), with -- before it where the wrapper still reads options (timeout -- "$T" ls); or write the command out.',
  "unwalked-npm-environment": "A shell command that a node or python script of this command runs starts npx or npm exec, whose environment may set a config key of the package runner (npm's script-shell or node-options, pnpm's node-options), so the guard cannot tell which command it runs: it may be git. Run it in a command of its own.",
  "unwalked-unread-shell": "A shell command that a node or python script of this command runs starts a shell whose language the guard does not read (csh, tcsh, nu, pwsh\u2026) with a script, so it may run any git command. Write the command out.",
  "unwalked-unknown-program": "A shell command that a node or python script of this command runs names its program with a value the guard cannot know (a variable, brace expansion, a glob or a split by an IFS the command sets), so the guard cannot tell which program it is: it may be git. Write the program name out."
};
function block(command2, blocked) {
  const gitText = [
    ...new Set(
      blocked.map(({ subcommand, reason: reason2 }) => {
        if (reason2 === "checkout-copy") return subcommand;
        if (reason2.startsWith("unwalked-"))
          return `a script the guard cannot read (${subcommand})`;
        return `git ${subcommand}`;
      })
    )
  ].join(", ");
  const reasons = [
    ...new Set(blocked.map(({ reason: reason2 }) => reason2)).values().map((reason2) => REASONS[reason2]),
    ...new Set(blocked.flatMap(({ hint }) => hint ?? []))
  ];
  const reason = `Blocked ${gitText}. ${reasons.join(" ")} Routes that stay open: discard your own edit to a file with \`git show HEAD:<path> > <path>\`; list tags with \`git for-each-ref refs/tags\`; work on the current branch and fix forward (no new branch, no revert); commit only your hunks of a shared file through a private index (\`GIT_INDEX_FILE=<scratch>/index git read-tree HEAD\`, stage and commit with the same variable, then \`git diff --cached -R --binary -- <paths> | git apply --cached\`). For anything else, give the user the exact command to run with \`!\`, and never reach it another way. Command: ${command2}`;
  deny(reason);
}
function shellCall(input2) {
  if (typeof input2 !== "object" || input2 === null || Array.isArray(input2))
    throw new TypeError("the input is not an object");
  const tool2 = "tool_name" in input2 ? input2.tool_name : null;
  if (tool2 !== "Bash" && tool2 !== "Monitor") return null;
  const args = "tool_input" in input2 ? input2.tool_input : null;
  let command2 = "";
  if (typeof args === "object" && args !== null) {
    if ("command" in args) command2 = args.command;
    else if ("cmd" in args) command2 = args.cmd;
  }
  if (typeof command2 !== "string")
    throw new TypeError("the command is not text");
  const cwd2 = "cwd" in input2 ? input2.cwd : null;
  if (cwd2 !== null && typeof cwd2 !== "string")
    throw new TypeError("the cwd is not text");
  return { tool: tool2, command: command2, cwd: cwd2 };
}
async function readInput() {
  try {
    return shellCall(JSON.parse(await text(stdin)));
  } catch (err) {
    logError("parse-stdin", err);
    process.stderr.write(
      "Blocked: the git guard hook could not read its input, so it cannot check this command.\n"
    );
    process.exit(2);
  }
}
var input = await readInput();
if (input === null) process.exit(0);
var { tool, command } = input;
var cwd = input.cwd ?? process.cwd();
var shellTraps = await import("./chunks/shell-traps-I4XNKK4Y.mjs").catch(
  (err) => {
    logError("shell-traps", err);
    deny(
      `Blocked: the shell guard could not load shell-traps.ts (${errorText(err)}), so it cannot check this command. Fix or rebuild the hook's bundle, or ask the user. Command: ${command}`
    );
    process.exit(0);
  }
);
try {
  const trap = await shellTraps.shellTrap(walk, {
    command,
    tool,
    cwd,
    dialect: "bash"
  });
  if (trap !== null) {
    deny(`${trap} Command: ${command}`);
    process.exit(0);
  }
} catch (err) {
  logError("shell-traps", err);
  deny(
    `Blocked: the shell guard failed while it checked this command (${errorText(err)}), so it cannot check it. Ask the user, or report the error with the command. Command: ${command}`
  );
  process.exit(0);
}
if (!/git|\b(?:cp|rsync|ditto|tar)\b/.test(command)) process.exit(0);
var walked = await walkGit(command, "bash", cwd, cwd, 0);
if (walked.kind === "unreadable") {
  const message = Error.isError(walked.error) ? `${walked.error.name}: ${walked.error.message}` : String(walked.error);
  logError("walk", message);
  process.stderr.write(
    `Blocked: the git guard hook could not read this command (${message}), so it cannot check it.
`
  );
  process.exit(2);
}
if (walked.kind === "unread") {
  const UNWALKED_WHY = {
    depth: "nested more than 4 shells deep",
    "unknown-text": "its text depends on a value the guard cannot know",
    "unknown-option": "a wrapper option the guard does not know, or a value that is not quoted or may be an option",
    "npm-environment": "its environment may set a config key of the package runner",
    "unread-shell": "a shell whose language the guard does not read",
    "unknown-program": "its program name comes from a value the guard cannot know, brace expansion, a glob or an IFS split"
  };
  const { item } = walked;
  const why = item.kind === "unknown-program" ? item.kind : item.reason;
  const script = unreadCommand(item);
  logError("walk", `unwalked script (${why}): ${script}`);
  process.stderr.write(
    `Blocked: the git guard hook could not read a script this command runs (${UNWALKED_WHY[why]}): ${script}; write the command out.
`
  );
  process.exit(2);
}
if (walked.blocked.length > 0) block(command, walked.blocked);
