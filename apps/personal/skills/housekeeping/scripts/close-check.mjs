#!/usr/bin/env node
// close-check.mjs: the duty list of this session, from its own record, before it may say "done" or "Safe to close."
//
// Usage: node scripts/close-check.mjs [--transcript <path>] [--all]
//
// Reads
//   The session: its id (CLAUDE_CODE_SESSION_ID, or the name of --transcript <path> without .jsonl) plus every id it
//   was derived from through a `derived-from` entry of its transcripts, recursively, as Claude Code writes one after a
//   /clear (session.mjs sessionChain). Each section reads the whole chain.
//   The transcripts of every id of the chain, ~/.claude/projects/*/<id>.jsonl (--transcript <path> for the first),
//   plus every subagent transcript beside each (<id>/subagents/agent-*.jsonl): a subagent's work is the session's work.
//   They are read through @deepagents/trajectory as ATIF trajectories (session.mjs); a transcript, a subagent's
//   too, that cannot be read is a read error.
//   A command counts by the simple commands the shell runs (session.mjs commandsIn): text in quotes, heredocs,
//   comments or another command's output never makes one, so a session that reads other sessions' transcripts
//   (grep, node -e) does not take on their test runs or the folders they made.
//   The session ledger of every id, <config>/ledger/<id>.jsonl (<config>: $CLAUDE_CONFIG_DIR, else ~/.claude), which git's own hooks write when a commit or a
//   tracking-ref update happens (agent-plugin apps/personal/git-hooks/session-ledger/README.md): the session's commits and pushes come
//   from it alone, never from the text of a command or its output.
//   The backlog items each id wrote, from `agent-backlog items list --session <id> --all --json` (its `items`), merged
//   by item id:
//   agent-backlog records each write of a session when it happens.
//   The main transcripts of the other sessions changed in the last 12 hours, ~/.claude/projects/*/*.jsonl, only to
//   find which names a blocker (Waiting items).
//
// Each line is one of three kinds. `OPEN <text>`: a machine sees that it is not done. `CHECK <text>`: only the agent
// can say whether it is done, so it marks the line (done, with evidence; or open, with an item or a reason). A line
// with neither is a fact that needs no mark.
//
// Two forms, with the same last line. The default prints the short form: each heading that holds an OPEN line, then
// each OPEN line with the lines it sits under (its ancestors: the nearest earlier line of the section with a smaller
// indent, then that line's own ancestor), each line once, unchanged and in its order, so an OPEN line names what it
// belongs to (a run's pushed head, a box's plan); for each heading with CHECK lines, one line `CHECK <heading>: <n> to
// mark (close-check --all lists them)`, which counts a CHECK ancestor too; no other line and no heading without an OPEN
// line. Agents read the full output through a filter (grep, head, tail, a redirect) in 227 of 227
// runs because it is long (#5874), so the default is short and a shell guard refuses a filter of either form.
// SKILL.md Finish reads --all and marks each CHECK line.
// `--all` prints, in order: the last line; `The whole list is in <path of the run log>` (left out when the log could
// not be written: the open Run log line says so); the OPEN lines as the short form prints them, without its count
// lines; the line `Every line follows:`; the full form, every line under every heading below; the last line again.
// Claude Code cuts or stores a command's output past about 10,000 characters, and 75.5 % of 2,692 full forms were longer
// than 9,500 (2026-12-28), so the count and the OPEN lines come first: they fit in 88.9 % of those runs. The run log
// keeps what a cut takes, so its path comes before the OPEN lines, which can be cut too.
//
// The full form, under these headings, then a last line:
//   Session      each id of the chain, the session's own first. An id whose transcript is not found is open as
//                "<id>: no transcript found, its calls not read"; its ledger and backlog items are still read.
//   Pushes       each `kind: "ref"` line of the chain's ledger with `by: "push"`: the repo, the branch of its
//                `refs/remotes/<remote>/<branch>` and the pushed head (`new`), once per repo and head.
//                For each pushed head, the runs of `gh run list --commit <sha> --json name,status,conclusion,url` in
//                that repo. A run that is not completed + success is open. A head with no run yet is printed, not
//                open. A repo directory that no longer exists is open as "repo path not found: <path>", and gh is not
//                called. "gh not found" (gh is not on PATH) and gh's own error are open: CI was not read, unless the
//                remote's URL (`git remote get-url <remote>`) is a folder on disk (a path or file://): such a push has
//                no CI and prints "no CI: <remote> is a local repository (<url>)", not open. When gh fails with the REST
//                rate limit ("API rate limit exceeded"), the runs come from `gh api graphql` (the commit's check suites,
//                GraphQL's own quota) for a github.com remote; only a failed GraphQL read is open (#7598).
//                Scheduled runs: a nightly run on a later head can break on the session's change (R20, #7514). For
//                each repo (that still exists) and branch pushed, the workflows at its last pushed head
//                (`git ls-tree` of .github/workflows, each .yml or .yaml with an `on.schedule`, parsed as YAML, named by
//                its top-level `name` or else its file name), each read with `gh run list --workflow <file> --branch
//                <branch> --event schedule --created >=<first push there, from the ledger line's at> --json
//                name,status,conclusion,url,headSha`, under one line `<repo> <branch>: scheduled workflows since
//                <time>`: a run that is not completed + success is open, with its head; a workflow with no run yet is
//                CHECK "<name>: no scheduled run since the push (cron <expressions>)". gh's failure is open as for a
//                pushed head, but for a remote on disk, which prints nothing more. On the REST rate limit, the runs
//                come from `gh api graphql`: the check suites of the branch's newest 30 commits whose run has event
//                schedule, the workflow's file and a start since the push (#7601). A head whose workflows git cannot
//                list is open, and so is a workflow that is not valid YAML (with its file and the parser's message)
//                or whose `on.schedule` is not a list of cron entries; a repo with no scheduled workflow prints nothing
//                more.
//                Coverage, from the ledger's own record (session.mjs sessionLedger): the ledger records every
//                commit and push of a session that began after <config>/ledger/installed-at (one ISO 8601 UTC line
//                that the personal plugin's git-hooks installer writes), while both hook keys stay registered (git config --global
//                hook.session-ledger-commit.command and hook.session-ledger-ref.command). Without the marker or
//                either key, one open line says the ledger is not installed, the commits and pushes were not read,
//                and how to install it (a session with the personal plugin, whose SessionStart git-hooks installer registers it); there is no other
//                source of them. Else each chain id whose transcript's first dated entry is older than installed-at
//                (or that has none) is open: "<id> began <start>, before the session ledger was installed
//                (<installed-at>): its commits and pushes before then were not read; list them with git log
//                --since=<start> in each repo it worked in, check each is pushed and its CI read, and review each
//                (SKILL.md Finish)" (no --since when there is no start). Any other id with no ledger
//                file made no commit and no push. An id whose transcript is not found is open under Session only.
//   Unpushed     for each repo (that still exists) and branch of the ledger's `kind: "commit"` lines (`ref`
//                refs/heads/<branch>; a commit on a detached HEAD has no branch), after `git fetch origin <branch>`,
//                the session's own commits that `origin/<branch>..<branch>` lists. Other sessions' commits in a
//                shared checkout are not listed. A failed fetch (no remote, offline) is open. With no ledger read:
//                "not read: no session ledger".
//   Ready items  the session's backlog items whose `readiness` is "ready" and that have a condition
//                (`item.conditions` of `agent-backlog items inspect <id> --json` not empty): the condition is met, so
//                each is open. The line ends with how to settle it: "start it if the user asked for this work in the session, or record on the
//                item why it waits (agent-backlog conditions add <id> --question … | --event … | --blocked-by …)": a
//                decision of the user that only the chat holds leaves the item ready. A failed agent-backlog call is
//                open.
//   Filed        one fact line, "<n> items you filed in this session (agent-backlog items list --session <id> --all)",
//                <id> the session's own, or none. <n> counts the items of the chain's ids with an `add` among their
//                `sessionEvents`, in any state. A follow-up the agent filed is listed in the report and not started
//                (Ezz 2026-12-28), so none is a line to mark here; one that is ready with a condition, or waits, is
//                under its own heading too.
//   Waiting items
//                the session's open backlog items whose `readiness` is not "ready" (waiting or unknown), each with
//                every condition of `agent-backlog items inspect <id> --json`, which first runs the stale npm and git
//                checks of its published and clean conditions, so each state is read at its source now (#8952). The
//                item is open as "every condition is met now" when that read finds it ready. A met condition is
//                `done: <condition>`. Else, by kind:
//                blocked-by: the blocker's title, status and readiness (`items inspect <blocker> --json`), and the
//                newest live session whose transcript has `#<blocker>`: a main transcript changed in the last 12
//                hours (ClaudeCodeStore.sessions of @deepagents/trajectory), the chain's own excepted. Open when the
//                blocker is ready and no live session names it: a blocker nobody works on is work to start, not a
//                wait. 12 hours: no window in these scripts bounds a session by its age, and on 2026-12-17 the
//                transcripts changed in the last 12 hours were the 29 long-lived sessions of #8952's case, while 24
//                hours held 62.
//                published, clean: the backlog's check detail. question: the question.
//                until: the text, and what it names that would make it true, read now: each item (`#<id>`, not
//                `PR #<id>`) with items inspect, each version (`<package>@<range>`) with `npm view <package>@<range>
//                version --json` (E404: npm has none). Open as "met, not resolved" with the resolve command when an
//                item is done or npm has a version. A text that names no item, no version, no act of the user (Ezz,
//                the user) and no third consumer (Rule of Three, "a third …") is open as "no trigger named": nothing
//                will make it true or notice it (Ezz 2026-12-17).
//                A failed agent-backlog or npm call is open.
//   Docs of changed packages
//                for each repo (that still exists) of the ledger's commits, and each git repo that holds a file the
//                session's Edit, Write, NotebookEdit or MultiEdit calls changed (committed or not, R30 #7514), each
//                package that holds a file its commits touched (`git show --name-only`) or those calls changed (the
//                nearest folder with package.json or project.json above the file, inside the repo), the package's
//                README.md, AGENTS.md, CLAUDE.md, CONTEXT.md, GLOSSARY.md, plus the repo's own AGENTS.md and
//                CLAUDE.md, that exist and that no session commit and no such call changed: CHECK, one line
//                each, as repo-relative paths; a repo whose root is itself such a package lists them once (#7528).
//                The package's docs/adr folder, when it holds a .md file, is ONE CHECK line, never a line per ADR: `<pkg>/docs/adr (<n> decisions[, <m> changed by this session]): a decision this change overturns
//                gets a status paragraph`. An accepted ADR's text is history and is kept; a changed decision gets a
//                new ADR and a status paragraph on the old one (zukhruf docs/writing-package-docs.md, after Nygard).
//                The line stays when a session commit changed some of its ADRs, and says how many. A commit that git
//                cannot show is open.
//   Stale records
//                for each commit of the chain's ledger whose repo still exists, the review that the record reviewer
//                (references/record-reviewer.md, launched by SKILL.md Finish) wrote to
//                ~/.claude/housekeeping/reviews/<full sha>.md: its first line is `REVIEW <full sha>`, then
//                `STALE: <text>` lines or `none`. A `none` review prints nothing. The first word of a STALE line names
//                its record: a path (`~/` is the home folder, a `:<line>` suffix is dropped, a relative path is in the
//                commit's repo) or `#<id>`, a backlog item. The line is settled when the marks file beside the review,
//                <full sha>.false.md, holds `FALSE: <the same first word> — <the line that shows it>`, the session's
//                mark for a false finding; when the record changed after the review was written (a file's modification
//                time; the latest of an item's updatedAtMs and the times its conditions were added, answered or met);
//                or when the file is gone or the item is done. A record is fixed by a dated note that keeps the old
//                text, so the text a line quotes says nothing. The review's time is its file's birth time: the review
//                belongs to the reviewer and the session never edits it, so a FALSE line in it settles nothing. No
//                marks file is no marks; one that cannot be read is open.
//                Known limits: any later change of a file, by anyone and for any reason, settles every line that names
//                it. One FALSE line settles every STALE line of its review with the same first word.
//                Not settled: OPEN `<repo> <sha8>: <text>`, with how to settle it. Settled: no line of its own, but one
//                fact line for its commit, `<repo> <sha8>: <n> stale records settled`. A first word that is neither (no
//                `#<id>`, and no file has it as its name, nor does it look like a path): CHECK `<repo> <sha8>: <text>`. A
//                record that cannot be read (agent-backlog fails, a folder, a file system error): the same CHECK line
//                with the reason, never settled.
//                No review file is open: "<repo> <full sha>: not reviewed for stale records (run the
//                record reviewer for this full sha, SKILL.md Finish)". The full sha is the name the review must have:
//                a Finish job that launched reviewers with an abbreviation got reviews this script never found
//                (#5896). A file that does not start with `REVIEW <full sha>`, or has neither a STALE line nor `none`,
//                is open as an unreadable review.
//                A commit that fixes a review's STALE lines needs no review of its own, or the review loop never ends
//                (#7235): with no file, a commit whose message has an `Answers-review: <full sha>` trailer for each
//                review it answers, where each named review is readable and has STALE lines, and whose diff
//                (`git show --name-only --no-renames`) touches only paths those STALE lines name, prints the fact
//                "<repo> <sha8>: answers a review and changes only the records its STALE lines name", not open. The
//                path of a STALE line is its first word without a `:<line>` suffix; `~/` is the home folder, and a
//                relative path is relative to the reviewed commit's repo (the answering commit's repo when the
//                reviewed commit is not in the ledger). Else it stays open as not reviewed, with the reason: the
//                trailer names no review with STALE lines, or the file it changes that no STALE line names.
//   Tests of touched packages
//                for each package (as above, in a git repo) that holds a file the session's Edit, Write,
//                NotebookEdit or MultiEdit calls changed, or a file a session commit changed (`git show --name-only`
//                of each ledger commit whose repo exists, R11 #7514): OPEN when no test command ran for it after the
//                last such change, by the time each call's result came back (main and subagent transcripts): the
//                calls of one message share its time, and Claude Code runs them one after another. A committed file
//                that no such call changed (a `sed -i`, a script) changed at the last Bash call whose simple command,
//                not git's, names it as a word or a redirection target, else at its commit's time; its open line
//                names the commit: `(<file>, commit <sha8>)`. A test command: nx with a `test` target
//                (`nx test`, `nx run <p>:test`, `-t test`, `-t lint,test`, `--targets=lint,test`), npm, pnpm, yarn or
//                bun with a word `test`, node with --test or a `*.test.*` file, vitest, jest, mocha. It is for the
//                package when it runs inside the package, names the package (its package.json or project.json name, or
//                its folder name, alone or as `<name>:<target>`), names a path inside it, or is `nx affected`,
//                `nx run-many` or `nx -t` (nx's run-many) in its repo.
//                Then each check whose last run in a repo came before the repo's last change (as above, any file of
//                the repo; R17 #7514) is open: "<repo>: <check> last ran <time>, before the last edit (<file>
//                <time>)". A check is an nx typecheck, lint or check target, the checks whose result an edit can
//                change (#7528): `<project>:<target>` for each `nx run <project>:<target>` (or `nx <project>:<target>`),
//                and `nx affected -t <target>` or `nx run-many -t <target>` for each target of `-t`, `--target` or
//                `--targets` (`nx -t <targets>` is `nx run-many`). Build, format, sync and every other target name
//                none, and so do nx's own `nx format:check`, `nx format:write` and `nx sync:check` and a word with `$`
//                or a backtick. A test target names none either: the package lines above already say which edited
//                package had no test after its last edit. Its repo is the one it runs in, because a check such as
//                copy-check:check has no package folder of its own.
//   Created outside repos
//                what the session's Write calls, `mkdir`, `git clone <src> <dest>` and its redirections (`>`, `>>`,
//                `&>`, `2>`: each target with a literal path, no `$`, backtick or glob, not under /dev; R15 #7514)
//                created outside any git repo and
//                outside ~/.claude (but inside ~/.claude/scratch), that still exists: CHECK, clean it up or keep it
//                with a reason. A path inside another listed path is not listed again. One line per folder two levels
//                under the first of ~/.claude/scratch, /tmp, /private/tmp, /var/folders, ~ or / that holds the path
//                (one level for a path one level deep), with the paths under it.
//   Left by test runs
//                for each repo where the session ran a test command (as above), each untracked folder that
//                `git ls-files --others --directory --exclude-standard` lists (empty folders too, which git status
//                hides) and that was born at or after the session's first call: CHECK, clean it up or keep it with
//                a reason. A test runner is a child process, so no tool call names what it leaves (#5833). The system
//                temp folder is not read: other processes made about 190 folders there in 3 hours (2026-11-26).
//   Plans        for each ~/.claude/plans/*.md the session wrote or edited, as it is on disk: each numbered step
//                (`<n>. ` at the start of a line) CHECK, each ticked box `- [x]` CHECK, each empty box `- [ ]` OPEN.
//                A plan that is gone is printed without a mark.
//   Memories     each memory file (~/.claude/projects/<slug>/memory/<name>.md, not an index MEMORY*.md) that the
//                session's Edit-like calls or redirections (as above) wrote, as `<slug>/memory/<name>.md`, on disk:
//                OPEN "no MEMORY*.md line names <name>.md" when no MEMORY*.md file of its folder names it (R12
//                #7514); else CHECK, so the agent judges whether it went to the right project's folder (R9). A file
//                that is gone is printed without a mark.
//   Requests     each prompt the user typed (main transcripts of the chain, origin human, not a slash command), at the
//                prompt or while the agent worked (a queued_command attachment), and the text of one sent with an
//                image, first 160 characters: CHECK.
//   Skills       each skill the user ran as a `/command` and each skill the agent loaded with the Skill tool (main
//                transcripts of the chain), once by name, but housekeeping itself: CHECK (its closing report given).
//   Promises     each sentence with "I'll", "I will", "I promise" or "next I" in the agent's closing text of a turn
//                (main transcripts of the chain, text after the turn's last tool call, before the next prompt that is
//                not a tool result), and each answer the user gave to the agent's AskUserQuestion: CHECK. Text before
//                a tool call is narration of that call, not a promise.
//   Run log      only when the run log cannot be written: one open line naming its path (see below).
//   last line    `Nothing open.` or `Open: <n>`, then ` To mark: <m>` when there are CHECK lines.
//
// Each run appends the full form to ~/.claude/housekeeping/runs/<id>.log, <id> the chain's first id (the
// transcript's own), as one block: a header line `=== <ISO time> close-check <chain ids, comma-separated>`, then the
// full form and the last line, whichever form was printed. A written log changes neither the output nor the exit code;
// a failed write adds the open Run log line above (counted, printed in both forms), and the block is not written.
//
// Not printed: background work that still runs (subagents, background shells, watches). A script cannot see the
// harness's task list; the skill takes it from ListAgents and the Stop reminder.
//
// Exit codes: 0 nothing open, 1 something open, 2 usage or transcript read error.
// Commands it runs: git (config, rev-parse, fetch, log, show, ls-files, ls-tree), gh, agent-backlog (items list,
// items inspect), npm (view). Fetch, the run log and the check results items inspect stores in the backlog are its
// only writes.
//
// Built from src/close-check.mjs by build.mjs: edit the source, then run `npm run build`.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/yaml/dist/nodes/identity.js
var require_identity = __commonJS({
  "node_modules/yaml/dist/nodes/identity.js"(exports) {
    "use strict";
    var ALIAS = /* @__PURE__ */ Symbol.for("yaml.alias");
    var DOC = /* @__PURE__ */ Symbol.for("yaml.document");
    var MAP = /* @__PURE__ */ Symbol.for("yaml.map");
    var PAIR = /* @__PURE__ */ Symbol.for("yaml.pair");
    var SCALAR = /* @__PURE__ */ Symbol.for("yaml.scalar");
    var SEQ = /* @__PURE__ */ Symbol.for("yaml.seq");
    var NODE_TYPE = /* @__PURE__ */ Symbol.for("yaml.node.type");
    var isAlias = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
    var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
    var isMap = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
    var isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
    var isScalar = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
    var isSeq = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
    function isCollection(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case MAP:
          case SEQ:
            return true;
        }
      return false;
    }
    function isNode(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case ALIAS:
          case MAP:
          case SCALAR:
          case SEQ:
            return true;
        }
      return false;
    }
    var hasAnchor = (node) => (isScalar(node) || isCollection(node)) && !!node.anchor;
    exports.ALIAS = ALIAS;
    exports.DOC = DOC;
    exports.MAP = MAP;
    exports.NODE_TYPE = NODE_TYPE;
    exports.PAIR = PAIR;
    exports.SCALAR = SCALAR;
    exports.SEQ = SEQ;
    exports.hasAnchor = hasAnchor;
    exports.isAlias = isAlias;
    exports.isCollection = isCollection;
    exports.isDocument = isDocument;
    exports.isMap = isMap;
    exports.isNode = isNode;
    exports.isPair = isPair;
    exports.isScalar = isScalar;
    exports.isSeq = isSeq;
  }
});

// node_modules/yaml/dist/visit.js
var require_visit = __commonJS({
  "node_modules/yaml/dist/visit.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var BREAK = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove node");
    function visit(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity2.isDocument(node)) {
        const cd = visit_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        visit_(null, node, visitor_, Object.freeze([]));
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    function visit_(key, node, visitor, path) {
      const ctrl = callVisitor(key, node, visitor, path);
      if (identity2.isNode(ctrl) || identity2.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visit_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity2.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = visit_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity2.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = visit_("key", node.key, visitor, path);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = visit_("value", node.value, visitor, path);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    async function visitAsync(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity2.isDocument(node)) {
        const cd = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        await visitAsync_(null, node, visitor_, Object.freeze([]));
    }
    visitAsync.BREAK = BREAK;
    visitAsync.SKIP = SKIP;
    visitAsync.REMOVE = REMOVE;
    async function visitAsync_(key, node, visitor, path) {
      const ctrl = await callVisitor(key, node, visitor, path);
      if (identity2.isNode(ctrl) || identity2.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visitAsync_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity2.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = await visitAsync_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity2.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = await visitAsync_("key", node.key, visitor, path);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = await visitAsync_("value", node.value, visitor, path);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    function initVisitor(visitor) {
      if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
        return Object.assign({
          Alias: visitor.Node,
          Map: visitor.Node,
          Scalar: visitor.Node,
          Seq: visitor.Node
        }, visitor.Value && {
          Map: visitor.Value,
          Scalar: visitor.Value,
          Seq: visitor.Value
        }, visitor.Collection && {
          Map: visitor.Collection,
          Seq: visitor.Collection
        }, visitor);
      }
      return visitor;
    }
    function callVisitor(key, node, visitor, path) {
      if (typeof visitor === "function")
        return visitor(key, node, path);
      if (identity2.isMap(node))
        return visitor.Map?.(key, node, path);
      if (identity2.isSeq(node))
        return visitor.Seq?.(key, node, path);
      if (identity2.isPair(node))
        return visitor.Pair?.(key, node, path);
      if (identity2.isScalar(node))
        return visitor.Scalar?.(key, node, path);
      if (identity2.isAlias(node))
        return visitor.Alias?.(key, node, path);
      return void 0;
    }
    function replaceNode(key, path, node) {
      const parent = path[path.length - 1];
      if (identity2.isCollection(parent)) {
        parent.items[key] = node;
      } else if (identity2.isPair(parent)) {
        if (key === "key")
          parent.key = node;
        else
          parent.value = node;
      } else if (identity2.isDocument(parent)) {
        parent.contents = node;
      } else {
        const pt = identity2.isAlias(parent) ? "alias" : "scalar";
        throw new Error(`Cannot replace node with ${pt} parent`);
      }
    }
    exports.visit = visit;
    exports.visitAsync = visitAsync;
  }
});

// node_modules/yaml/dist/doc/directives.js
var require_directives = __commonJS({
  "node_modules/yaml/dist/doc/directives.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var visit = require_visit();
    var escapeChars = {
      "!": "%21",
      ",": "%2C",
      "[": "%5B",
      "]": "%5D",
      "{": "%7B",
      "}": "%7D"
    };
    var escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
    var Directives = class _Directives {
      constructor(yaml, tags) {
        this.docStart = null;
        this.docEnd = false;
        this.yaml = Object.assign({}, _Directives.defaultYaml, yaml);
        this.tags = Object.assign({}, _Directives.defaultTags, tags);
      }
      clone() {
        const copy = new _Directives(this.yaml, this.tags);
        copy.docStart = this.docStart;
        return copy;
      }
      /**
       * During parsing, get a Directives instance for the current document and
       * update the stream state according to the current version's spec.
       */
      atDocument() {
        const res = new _Directives(this.yaml, this.tags);
        switch (this.yaml.version) {
          case "1.1":
            this.atNextDocument = true;
            break;
          case "1.2":
            this.atNextDocument = false;
            this.yaml = {
              explicit: _Directives.defaultYaml.explicit,
              version: "1.2"
            };
            this.tags = Object.assign({}, _Directives.defaultTags);
            break;
        }
        return res;
      }
      /**
       * @param onError - May be called even if the action was successful
       * @returns `true` on success
       */
      add(line, onError) {
        if (this.atNextDocument) {
          this.yaml = { explicit: _Directives.defaultYaml.explicit, version: "1.1" };
          this.tags = Object.assign({}, _Directives.defaultTags);
          this.atNextDocument = false;
        }
        const parts = line.trim().split(/[ \t]+/);
        const name = parts.shift();
        switch (name) {
          case "%TAG": {
            if (parts.length !== 2) {
              onError(0, "%TAG directive should contain exactly two parts");
              if (parts.length < 2)
                return false;
            }
            const [handle, prefix] = parts;
            this.tags[handle] = prefix;
            return true;
          }
          case "%YAML": {
            this.yaml.explicit = true;
            if (parts.length !== 1) {
              onError(0, "%YAML directive should contain exactly one part");
              return false;
            }
            const [version] = parts;
            if (version === "1.1" || version === "1.2") {
              this.yaml.version = version;
              return true;
            } else {
              const isValid = /^\d+\.\d+$/.test(version);
              onError(6, `Unsupported YAML version ${version}`, isValid);
              return false;
            }
          }
          default:
            onError(0, `Unknown directive ${name}`, true);
            return false;
        }
      }
      /**
       * Resolves a tag, matching handles to those defined in %TAG directives.
       *
       * @returns Resolved tag, which may also be the non-specific tag `'!'` or a
       *   `'!local'` tag, or `null` if unresolvable.
       */
      tagName(source, onError) {
        if (source === "!")
          return "!";
        if (source[0] !== "!") {
          onError(`Not a valid tag: ${source}`);
          return null;
        }
        if (source[1] === "<") {
          const verbatim = source.slice(2, -1);
          if (verbatim === "!" || verbatim === "!!") {
            onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
            return null;
          }
          if (source[source.length - 1] !== ">")
            onError("Verbatim tags must end with a >");
          return verbatim;
        }
        const [, handle, suffix] = source.match(/^(.*!)([^!]*)$/s);
        if (!suffix)
          onError(`The ${source} tag has no suffix`);
        const prefix = this.tags[handle];
        if (prefix) {
          try {
            return prefix + decodeURIComponent(suffix);
          } catch (error) {
            onError(String(error));
            return null;
          }
        }
        if (handle === "!")
          return source;
        onError(`Could not resolve tag: ${source}`);
        return null;
      }
      /**
       * Given a fully resolved tag, returns its printable string form,
       * taking into account current tag prefixes and defaults.
       */
      tagString(tag) {
        for (const [handle, prefix] of Object.entries(this.tags)) {
          if (tag.startsWith(prefix))
            return handle + escapeTagName(tag.substring(prefix.length));
        }
        return tag[0] === "!" ? tag : `!<${tag}>`;
      }
      toString(doc) {
        const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
        const tagEntries = Object.entries(this.tags);
        let tagNames;
        if (doc && tagEntries.length > 0 && identity2.isNode(doc.contents)) {
          const tags = {};
          visit.visit(doc.contents, (_key, node) => {
            if (identity2.isNode(node) && node.tag)
              tags[node.tag] = true;
          });
          tagNames = Object.keys(tags);
        } else
          tagNames = [];
        for (const [handle, prefix] of tagEntries) {
          if (handle === "!!" && prefix === "tag:yaml.org,2002:")
            continue;
          if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
            lines.push(`%TAG ${handle} ${prefix}`);
        }
        return lines.join("\n");
      }
    };
    Directives.defaultYaml = { explicit: false, version: "1.2" };
    Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
    exports.Directives = Directives;
  }
});

// node_modules/yaml/dist/doc/anchors.js
var require_anchors = __commonJS({
  "node_modules/yaml/dist/doc/anchors.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var visit = require_visit();
    function anchorIsValid(anchor) {
      if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
        const sa = JSON.stringify(anchor);
        const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
        throw new Error(msg);
      }
      return true;
    }
    function anchorNames(root) {
      const anchors = /* @__PURE__ */ new Set();
      visit.visit(root, {
        Value(_key, node) {
          if (node.anchor)
            anchors.add(node.anchor);
        }
      });
      return anchors;
    }
    function findNewAnchor(prefix, exclude) {
      for (let i = 1; true; ++i) {
        const name = `${prefix}${i}`;
        if (!exclude.has(name))
          return name;
      }
    }
    function createNodeAnchors(doc, prefix) {
      const aliasObjects = [];
      const sourceObjects = /* @__PURE__ */ new Map();
      let prevAnchors = null;
      return {
        onAnchor: (source) => {
          aliasObjects.push(source);
          prevAnchors ?? (prevAnchors = anchorNames(doc));
          const anchor = findNewAnchor(prefix, prevAnchors);
          prevAnchors.add(anchor);
          return anchor;
        },
        /**
         * With circular references, the source node is only resolved after all
         * of its child nodes are. This is why anchors are set only after all of
         * the nodes have been created.
         */
        setAnchors: () => {
          for (const source of aliasObjects) {
            const ref = sourceObjects.get(source);
            if (typeof ref === "object" && ref.anchor && (identity2.isScalar(ref.node) || identity2.isCollection(ref.node))) {
              ref.node.anchor = ref.anchor;
            } else {
              const error = new Error("Failed to resolve repeated object (this should not happen)");
              error.source = source;
              throw error;
            }
          }
        },
        sourceObjects
      };
    }
    exports.anchorIsValid = anchorIsValid;
    exports.anchorNames = anchorNames;
    exports.createNodeAnchors = createNodeAnchors;
    exports.findNewAnchor = findNewAnchor;
  }
});

// node_modules/yaml/dist/doc/applyReviver.js
var require_applyReviver = __commonJS({
  "node_modules/yaml/dist/doc/applyReviver.js"(exports) {
    "use strict";
    function applyReviver(reviver, obj, key, val) {
      if (val && typeof val === "object") {
        if (Array.isArray(val)) {
          for (let i = 0, len = val.length; i < len; ++i) {
            const v0 = val[i];
            const v1 = applyReviver(reviver, val, String(i), v0);
            if (v1 === void 0)
              delete val[i];
            else if (v1 !== v0)
              val[i] = v1;
          }
        } else if (val instanceof Map) {
          for (const k of Array.from(val.keys())) {
            const v0 = val.get(k);
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              val.delete(k);
            else if (v1 !== v0)
              val.set(k, v1);
          }
        } else if (val instanceof Set) {
          for (const v0 of Array.from(val)) {
            const v1 = applyReviver(reviver, val, v0, v0);
            if (v1 === void 0)
              val.delete(v0);
            else if (v1 !== v0) {
              val.delete(v0);
              val.add(v1);
            }
          }
        } else {
          for (const [k, v0] of Object.entries(val)) {
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              delete val[k];
            else if (v1 !== v0)
              val[k] = v1;
          }
        }
      }
      return reviver.call(obj, key, val);
    }
    exports.applyReviver = applyReviver;
  }
});

// node_modules/yaml/dist/nodes/toJS.js
var require_toJS = __commonJS({
  "node_modules/yaml/dist/nodes/toJS.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    function toJS(value, arg, ctx) {
      if (Array.isArray(value))
        return value.map((v, i) => toJS(v, String(i), ctx));
      if (value && typeof value.toJSON === "function") {
        if (!ctx || !identity2.hasAnchor(value))
          return value.toJSON(arg, ctx);
        const data = { aliasCount: 0, count: 1, res: void 0 };
        ctx.anchors.set(value, data);
        ctx.onCreate = (res2) => {
          data.res = res2;
          delete ctx.onCreate;
        };
        const res = value.toJSON(arg, ctx);
        if (ctx.onCreate)
          ctx.onCreate(res);
        return res;
      }
      if (typeof value === "bigint" && !ctx?.keep)
        return Number(value);
      return value;
    }
    exports.toJS = toJS;
  }
});

// node_modules/yaml/dist/nodes/Node.js
var require_Node = __commonJS({
  "node_modules/yaml/dist/nodes/Node.js"(exports) {
    "use strict";
    var applyReviver = require_applyReviver();
    var identity2 = require_identity();
    var toJS = require_toJS();
    var NodeBase = class {
      constructor(type) {
        Object.defineProperty(this, identity2.NODE_TYPE, { value: type });
      }
      /** Create a copy of this node.  */
      clone() {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** A plain JavaScript representation of this node. */
      toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        if (!identity2.isDocument(doc))
          throw new TypeError("A document argument is required");
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc,
          keep: true,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this, "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
    };
    exports.NodeBase = NodeBase;
  }
});

// node_modules/yaml/dist/nodes/Alias.js
var require_Alias = __commonJS({
  "node_modules/yaml/dist/nodes/Alias.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var visit = require_visit();
    var identity2 = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var Alias = class extends Node.NodeBase {
      constructor(source) {
        super(identity2.ALIAS);
        this.source = source;
        Object.defineProperty(this, "tag", {
          set() {
            throw new Error("Alias nodes cannot have tags");
          }
        });
      }
      /**
       * Resolve the value of this alias within `doc`, finding the last
       * instance of the `source` anchor before this node.
       */
      resolve(doc, ctx) {
        if (ctx?.maxAliasCount === 0)
          throw new ReferenceError("Alias resolution is disabled");
        let nodes;
        if (ctx?.aliasResolveCache) {
          nodes = ctx.aliasResolveCache;
        } else {
          nodes = [];
          visit.visit(doc, {
            Node: (_key, node) => {
              if (identity2.isAlias(node) || identity2.hasAnchor(node))
                nodes.push(node);
            }
          });
          if (ctx)
            ctx.aliasResolveCache = nodes;
        }
        let found = void 0;
        for (const node of nodes) {
          if (node === this)
            break;
          if (node.anchor === this.source)
            found = node;
        }
        if (found && ctx) {
          const { anchors: anchors2, doc: doc2, maxAliasCount } = ctx;
          let data = anchors2.get(found);
          if (!data) {
            toJS.toJS(found, null, ctx);
            data = anchors2.get(found);
          }
          if (data?.res === void 0) {
            const msg = "This should not happen: Alias anchor was not resolved?";
            throw new ReferenceError(msg);
          }
          if (maxAliasCount >= 0) {
            data.count += 1;
            if (data.aliasCount === 0)
              data.aliasCount = getAliasCount(doc2, found, anchors2);
            if (data.count * data.aliasCount > maxAliasCount) {
              const msg = "Excessive alias count indicates a resource exhaustion attack";
              throw new ReferenceError(msg);
            }
          }
        }
        return found;
      }
      toJSON(_arg, ctx) {
        if (!ctx)
          return { source: this.source };
        const source = this.resolve(ctx.doc, ctx);
        if (!source) {
          const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
          throw new ReferenceError(msg);
        }
        return ctx.anchors.get(source).res;
      }
      toString(ctx, _onComment, _onChompKeep) {
        const src = `*${this.source}`;
        if (ctx) {
          anchors.anchorIsValid(this.source);
          if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
            const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
            throw new Error(msg);
          }
          if (ctx.implicitKey)
            return `${src} `;
        }
        return src;
      }
    };
    function getAliasCount(doc, node, anchors2) {
      if (identity2.isAlias(node)) {
        const source = node.resolve(doc);
        const anchor = anchors2 && source && anchors2.get(source);
        return anchor ? anchor.count * anchor.aliasCount : 0;
      } else if (identity2.isCollection(node)) {
        let count = 0;
        for (const item of node.items) {
          const c = getAliasCount(doc, item, anchors2);
          if (c > count)
            count = c;
        }
        return count;
      } else if (identity2.isPair(node)) {
        const kc = getAliasCount(doc, node.key, anchors2);
        const vc = getAliasCount(doc, node.value, anchors2);
        return Math.max(kc, vc);
      }
      return 1;
    }
    exports.Alias = Alias;
  }
});

// node_modules/yaml/dist/nodes/Scalar.js
var require_Scalar = __commonJS({
  "node_modules/yaml/dist/nodes/Scalar.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
    var Scalar = class extends Node.NodeBase {
      constructor(value) {
        super(identity2.SCALAR);
        this.value = value;
      }
      toJSON(arg, ctx) {
        return ctx?.keep ? this.value : toJS.toJS(this.value, arg, ctx);
      }
      toString() {
        return String(this.value);
      }
    };
    Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
    Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
    Scalar.PLAIN = "PLAIN";
    Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
    Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";
    exports.Scalar = Scalar;
    exports.isScalarValue = isScalarValue;
  }
});

// node_modules/yaml/dist/doc/createNode.js
var require_createNode = __commonJS({
  "node_modules/yaml/dist/doc/createNode.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity2 = require_identity();
    var Scalar = require_Scalar();
    var defaultTagPrefix = "tag:yaml.org,2002:";
    function findTagObject(value, tagName, tags) {
      if (tagName) {
        const match = tags.filter((t) => t.tag === tagName);
        const tagObj = match.find((t) => !t.format) ?? match[0];
        if (!tagObj)
          throw new Error(`Tag ${tagName} not found`);
        return tagObj;
      }
      return tags.find((t) => t.identify?.(value) && !t.format);
    }
    function createNode(value, tagName, ctx) {
      if (identity2.isDocument(value))
        value = value.contents;
      if (identity2.isNode(value))
        return value;
      if (identity2.isPair(value)) {
        const map = ctx.schema[identity2.MAP].createNode?.(ctx.schema, null, ctx);
        map.items.push(value);
        return map;
      }
      if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
        value = value.valueOf();
      }
      const { aliasDuplicateObjects, onAnchor, onTagObj, schema, sourceObjects } = ctx;
      let ref = void 0;
      if (aliasDuplicateObjects && value && typeof value === "object") {
        ref = sourceObjects.get(value);
        if (ref) {
          ref.anchor ?? (ref.anchor = onAnchor(value));
          return new Alias.Alias(ref.anchor);
        } else {
          ref = { anchor: null, node: null };
          sourceObjects.set(value, ref);
        }
      }
      if (tagName?.startsWith("!!"))
        tagName = defaultTagPrefix + tagName.slice(2);
      let tagObj = findTagObject(value, tagName, schema.tags);
      if (!tagObj) {
        if (value && typeof value.toJSON === "function") {
          value = value.toJSON();
        }
        if (!value || typeof value !== "object") {
          const node2 = new Scalar.Scalar(value);
          if (ref)
            ref.node = node2;
          return node2;
        }
        tagObj = value instanceof Map ? schema[identity2.MAP] : Symbol.iterator in Object(value) ? schema[identity2.SEQ] : schema[identity2.MAP];
      }
      if (onTagObj) {
        onTagObj(tagObj);
        delete ctx.onTagObj;
      }
      const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar.Scalar(value);
      if (tagName)
        node.tag = tagName;
      else if (!tagObj.default)
        node.tag = tagObj.tag;
      if (ref)
        ref.node = node;
      return node;
    }
    exports.createNode = createNode;
  }
});

// node_modules/yaml/dist/nodes/Collection.js
var require_Collection = __commonJS({
  "node_modules/yaml/dist/nodes/Collection.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var identity2 = require_identity();
    var Node = require_Node();
    function collectionFromPath(schema, path, value) {
      let v = value;
      for (let i = path.length - 1; i >= 0; --i) {
        const k = path[i];
        if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
          const a = [];
          a[k] = v;
          v = a;
        } else {
          v = /* @__PURE__ */ new Map([[k, v]]);
        }
      }
      return createNode.createNode(v, void 0, {
        aliasDuplicateObjects: false,
        keepUndefined: false,
        onAnchor: () => {
          throw new Error("This should not happen, please report a bug.");
        },
        schema,
        sourceObjects: /* @__PURE__ */ new Map()
      });
    }
    var isEmptyPath = (path) => path == null || typeof path === "object" && !!path[Symbol.iterator]().next().done;
    var Collection = class extends Node.NodeBase {
      constructor(type, schema) {
        super(type);
        Object.defineProperty(this, "schema", {
          value: schema,
          configurable: true,
          enumerable: false,
          writable: true
        });
      }
      /**
       * Create a copy of this collection.
       *
       * @param schema - If defined, overwrites the original's schema
       */
      clone(schema) {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (schema)
          copy.schema = schema;
        copy.items = copy.items.map((it) => identity2.isNode(it) || identity2.isPair(it) ? it.clone(schema) : it);
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /**
       * Adds a value to the collection. For `!!map` and `!!omap` the value must
       * be a Pair instance or a `{ key, value }` object, which may not have a key
       * that already exists in the map.
       */
      addIn(path, value) {
        if (isEmptyPath(path))
          this.add(value);
        else {
          const [key, ...rest] = path;
          const node = this.get(key, true);
          if (identity2.isCollection(node))
            node.addIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
      /**
       * Removes a value from the collection.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.delete(key);
        const node = this.get(key, true);
        if (identity2.isCollection(node))
          return node.deleteIn(rest);
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        const [key, ...rest] = path;
        const node = this.get(key, true);
        if (rest.length === 0)
          return !keepScalar && identity2.isScalar(node) ? node.value : node;
        else
          return identity2.isCollection(node) ? node.getIn(rest, keepScalar) : void 0;
      }
      hasAllNullValues(allowScalar) {
        return this.items.every((node) => {
          if (!identity2.isPair(node))
            return false;
          const n = node.value;
          return n == null || allowScalar && identity2.isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
        });
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       */
      hasIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.has(key);
        const node = this.get(key, true);
        return identity2.isCollection(node) ? node.hasIn(rest) : false;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        const [key, ...rest] = path;
        if (rest.length === 0) {
          this.set(key, value);
        } else {
          const node = this.get(key, true);
          if (identity2.isCollection(node))
            node.setIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
    };
    exports.Collection = Collection;
    exports.collectionFromPath = collectionFromPath;
    exports.isEmptyPath = isEmptyPath;
  }
});

// node_modules/yaml/dist/stringify/stringifyComment.js
var require_stringifyComment = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyComment.js"(exports) {
    "use strict";
    var stringifyComment = (str) => str.replace(/^(?!$)(?: $)?/gm, "#");
    function indentComment(comment, indent) {
      if (/^\n+$/.test(comment))
        return comment.substring(1);
      return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
    }
    var lineComment = (str, indent, comment) => str.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str.endsWith(" ") ? "" : " ") + comment;
    exports.indentComment = indentComment;
    exports.lineComment = lineComment;
    exports.stringifyComment = stringifyComment;
  }
});

// node_modules/yaml/dist/stringify/foldFlowLines.js
var require_foldFlowLines = __commonJS({
  "node_modules/yaml/dist/stringify/foldFlowLines.js"(exports) {
    "use strict";
    var FOLD_FLOW = "flow";
    var FOLD_BLOCK = "block";
    var FOLD_QUOTED = "quoted";
    function foldFlowLines(text, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
      if (!lineWidth || lineWidth < 0)
        return text;
      if (lineWidth < minContentWidth)
        minContentWidth = 0;
      const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
      if (text.length <= endStep)
        return text;
      const folds = [];
      const escapedFolds = {};
      let end = lineWidth - indent.length;
      if (typeof indentAtStart === "number") {
        if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
          folds.push(0);
        else
          end = lineWidth - indentAtStart;
      }
      let split = void 0;
      let prev = void 0;
      let overflow = false;
      let i = -1;
      let escStart = -1;
      let escEnd = -1;
      if (mode === FOLD_BLOCK) {
        i = consumeMoreIndentedLines(text, i, indent.length);
        if (i !== -1)
          end = i + endStep;
      }
      for (let ch; ch = text[i += 1]; ) {
        if (mode === FOLD_QUOTED && ch === "\\") {
          escStart = i;
          switch (text[i + 1]) {
            case "x":
              i += 3;
              break;
            case "u":
              i += 5;
              break;
            case "U":
              i += 9;
              break;
            default:
              i += 1;
          }
          escEnd = i;
        }
        if (ch === "\n") {
          if (mode === FOLD_BLOCK)
            i = consumeMoreIndentedLines(text, i, indent.length);
          end = i + indent.length + endStep;
          split = void 0;
        } else {
          if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
            const next = text[i + 1];
            if (next && next !== " " && next !== "\n" && next !== "	")
              split = i;
          }
          if (i >= end) {
            if (split) {
              folds.push(split);
              end = split + endStep;
              split = void 0;
            } else if (mode === FOLD_QUOTED) {
              while (prev === " " || prev === "	") {
                prev = ch;
                ch = text[i += 1];
                overflow = true;
              }
              const j = i > escEnd + 1 ? i - 2 : escStart - 1;
              if (escapedFolds[j])
                return text;
              folds.push(j);
              escapedFolds[j] = true;
              end = j + endStep;
              split = void 0;
            } else {
              overflow = true;
            }
          }
        }
        prev = ch;
      }
      if (overflow && onOverflow)
        onOverflow();
      if (folds.length === 0)
        return text;
      if (onFold)
        onFold();
      let res = text.slice(0, folds[0]);
      for (let i2 = 0; i2 < folds.length; ++i2) {
        const fold = folds[i2];
        const end2 = folds[i2 + 1] || text.length;
        if (fold === 0)
          res = `
${indent}${text.slice(0, end2)}`;
        else {
          if (mode === FOLD_QUOTED && escapedFolds[fold])
            res += `${text[fold]}\\`;
          res += `
${indent}${text.slice(fold + 1, end2)}`;
        }
      }
      return res;
    }
    function consumeMoreIndentedLines(text, i, indent) {
      let end = i;
      let start = i + 1;
      let ch = text[start];
      while (ch === " " || ch === "	") {
        if (i < start + indent) {
          ch = text[++i];
        } else {
          do {
            ch = text[++i];
          } while (ch && ch !== "\n");
          end = i;
          start = i + 1;
          ch = text[start];
        }
      }
      return end;
    }
    exports.FOLD_BLOCK = FOLD_BLOCK;
    exports.FOLD_FLOW = FOLD_FLOW;
    exports.FOLD_QUOTED = FOLD_QUOTED;
    exports.foldFlowLines = foldFlowLines;
  }
});

// node_modules/yaml/dist/stringify/stringifyString.js
var require_stringifyString = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyString.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var foldFlowLines = require_foldFlowLines();
    var getFoldOptions = (ctx, isBlock) => ({
      indentAtStart: isBlock ? ctx.indent.length : ctx.indentAtStart,
      lineWidth: ctx.options.lineWidth,
      minContentWidth: ctx.options.minContentWidth
    });
    var containsDocumentMarker = (str) => /^(%|---|\.\.\.)/m.test(str);
    function lineLengthOverLimit(str, lineWidth, indentLength) {
      if (!lineWidth || lineWidth < 0)
        return false;
      const limit = lineWidth - indentLength;
      const strLen = str.length;
      if (strLen <= limit)
        return false;
      for (let i = 0, start = 0; i < strLen; ++i) {
        if (str[i] === "\n") {
          if (i - start > limit)
            return true;
          start = i + 1;
          if (strLen - start <= limit)
            return false;
        }
      }
      return true;
    }
    function doubleQuotedString(value, ctx) {
      const json = JSON.stringify(value);
      if (ctx.options.doubleQuotedAsJSON)
        return json;
      const { implicitKey } = ctx;
      const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      let str = "";
      let start = 0;
      for (let i = 0, ch = json[i]; ch; ch = json[++i]) {
        if (ch === " " && json[i + 1] === "\\" && json[i + 2] === "n") {
          str += json.slice(start, i) + "\\ ";
          i += 1;
          start = i;
          ch = "\\";
        }
        if (ch === "\\")
          switch (json[i + 1]) {
            case "u":
              {
                str += json.slice(start, i);
                const code = json.substr(i + 2, 4);
                switch (code) {
                  case "0000":
                    str += "\\0";
                    break;
                  case "0007":
                    str += "\\a";
                    break;
                  case "000b":
                    str += "\\v";
                    break;
                  case "001b":
                    str += "\\e";
                    break;
                  case "0085":
                    str += "\\N";
                    break;
                  case "00a0":
                    str += "\\_";
                    break;
                  case "2028":
                    str += "\\L";
                    break;
                  case "2029":
                    str += "\\P";
                    break;
                  default:
                    if (code.substr(0, 2) === "00")
                      str += "\\x" + code.substr(2);
                    else
                      str += json.substr(i, 6);
                }
                i += 5;
                start = i + 1;
              }
              break;
            case "n":
              if (implicitKey || json[i + 2] === '"' || json.length < minMultiLineLength) {
                i += 1;
              } else {
                str += json.slice(start, i) + "\n\n";
                while (json[i + 2] === "\\" && json[i + 3] === "n" && json[i + 4] !== '"') {
                  str += "\n";
                  i += 2;
                }
                str += indent;
                if (json[i + 2] === " ")
                  str += "\\";
                i += 1;
                start = i + 1;
              }
              break;
            default:
              i += 1;
          }
      }
      str = start ? str + json.slice(start) : json;
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_QUOTED, getFoldOptions(ctx, false));
    }
    function singleQuotedString(value, ctx) {
      if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value))
        return doubleQuotedString(value, ctx);
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
      return ctx.implicitKey ? res : foldFlowLines.foldFlowLines(res, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function quotedString(value, ctx) {
      const { singleQuote } = ctx.options;
      let qs;
      if (singleQuote === false)
        qs = doubleQuotedString;
      else {
        const hasDouble = value.includes('"');
        const hasSingle = value.includes("'");
        if (hasDouble && !hasSingle)
          qs = singleQuotedString;
        else if (hasSingle && !hasDouble)
          qs = doubleQuotedString;
        else
          qs = singleQuote ? singleQuotedString : doubleQuotedString;
      }
      return qs(value, ctx);
    }
    var blockEndNewlines;
    try {
      blockEndNewlines = new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
    } catch {
      blockEndNewlines = /\n+(?!\n|$)/g;
    }
    function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
      const { blockQuote, commentString, lineWidth } = ctx.options;
      if (!blockQuote || /\n[\t ]+$/.test(value)) {
        return quotedString(value, ctx);
      }
      const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
      const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.Scalar.BLOCK_FOLDED ? false : type === Scalar.Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
      if (!value)
        return literal ? "|\n" : ">\n";
      let chomp;
      let endStart;
      for (endStart = value.length; endStart > 0; --endStart) {
        const ch = value[endStart - 1];
        if (ch !== "\n" && ch !== "	" && ch !== " ")
          break;
      }
      let end = value.substring(endStart);
      const endNlPos = end.indexOf("\n");
      if (endNlPos === -1) {
        chomp = "-";
      } else if (value === end || endNlPos !== end.length - 1) {
        chomp = "+";
        if (onChompKeep)
          onChompKeep();
      } else {
        chomp = "";
      }
      if (end) {
        value = value.slice(0, -end.length);
        if (end[end.length - 1] === "\n")
          end = end.slice(0, -1);
        end = end.replace(blockEndNewlines, `$&${indent}`);
      }
      let startWithSpace = false;
      let startEnd;
      let startNlPos = -1;
      for (startEnd = 0; startEnd < value.length; ++startEnd) {
        const ch = value[startEnd];
        if (ch === " ")
          startWithSpace = true;
        else if (ch === "\n")
          startNlPos = startEnd;
        else
          break;
      }
      let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
      if (start) {
        value = value.substring(start.length);
        start = start.replace(/\n+/g, `$&${indent}`);
      }
      const indentSize = indent ? "2" : "1";
      let header = (startWithSpace ? indentSize : "") + chomp;
      if (comment) {
        header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
        if (onComment)
          onComment();
      }
      if (!literal) {
        const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
        let literalFallback = false;
        const foldOptions = getFoldOptions(ctx, true);
        if (blockQuote !== "folded" && type !== Scalar.Scalar.BLOCK_FOLDED) {
          foldOptions.onOverflow = () => {
            literalFallback = true;
          };
        }
        const body = foldFlowLines.foldFlowLines(`${start}${foldedValue}${end}`, indent, foldFlowLines.FOLD_BLOCK, foldOptions);
        if (!literalFallback)
          return `>${header}
${indent}${body}`;
      }
      value = value.replace(/\n+/g, `$&${indent}`);
      return `|${header}
${indent}${start}${value}${end}`;
    }
    function plainString(item, ctx, onComment, onChompKeep) {
      const { type, value } = item;
      const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
      if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) {
        return quotedString(value, ctx);
      }
      if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
        return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx) : blockString(item, ctx, onComment, onChompKeep);
      }
      if (!implicitKey && !inFlow && type !== Scalar.Scalar.PLAIN && value.includes("\n")) {
        return blockString(item, ctx, onComment, onChompKeep);
      }
      if (containsDocumentMarker(value)) {
        if (indent === "") {
          ctx.forceBlockIndent = true;
          return blockString(item, ctx, onComment, onChompKeep);
        } else if (implicitKey && indent === indentStep) {
          return quotedString(value, ctx);
        }
      }
      const str = value.replace(/\n+/g, `$&
${indent}`);
      if (actualString) {
        const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str);
        const { compat, tags } = ctx.doc.schema;
        if (tags.some(test) || compat?.some(test))
          return quotedString(value, ctx);
      }
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function stringifyString(item, ctx, onComment, onChompKeep) {
      const { implicitKey, inFlow } = ctx;
      const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
      let { type } = item;
      if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
        if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
          type = Scalar.Scalar.QUOTE_DOUBLE;
      }
      const _stringify = (_type) => {
        switch (_type) {
          case Scalar.Scalar.BLOCK_FOLDED:
          case Scalar.Scalar.BLOCK_LITERAL:
            return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
          case Scalar.Scalar.QUOTE_DOUBLE:
            return doubleQuotedString(ss.value, ctx);
          case Scalar.Scalar.QUOTE_SINGLE:
            return singleQuotedString(ss.value, ctx);
          case Scalar.Scalar.PLAIN:
            return plainString(ss, ctx, onComment, onChompKeep);
          default:
            return null;
        }
      };
      let res = _stringify(type);
      if (res === null) {
        const { defaultKeyType, defaultStringType } = ctx.options;
        const t = implicitKey && defaultKeyType || defaultStringType;
        res = _stringify(t);
        if (res === null)
          throw new Error(`Unsupported default string type ${t}`);
      }
      return res;
    }
    exports.stringifyString = stringifyString;
  }
});

// node_modules/yaml/dist/stringify/stringify.js
var require_stringify = __commonJS({
  "node_modules/yaml/dist/stringify/stringify.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var identity2 = require_identity();
    var stringifyComment = require_stringifyComment();
    var stringifyString = require_stringifyString();
    function createStringifyContext(doc, options) {
      const opt = Object.assign({
        blockQuote: true,
        commentString: stringifyComment.stringifyComment,
        defaultKeyType: null,
        defaultStringType: "PLAIN",
        directives: null,
        doubleQuotedAsJSON: false,
        doubleQuotedMinMultiLineLength: 40,
        falseStr: "false",
        flowCollectionPadding: true,
        indentSeq: true,
        lineWidth: 80,
        minContentWidth: 20,
        nullStr: "null",
        simpleKeys: false,
        singleQuote: null,
        trailingComma: false,
        trueStr: "true",
        verifyAliasOrder: true
      }, doc.schema.toStringOptions, options);
      let inFlow;
      switch (opt.collectionStyle) {
        case "block":
          inFlow = false;
          break;
        case "flow":
          inFlow = true;
          break;
        default:
          inFlow = null;
      }
      return {
        anchors: /* @__PURE__ */ new Set(),
        doc,
        flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
        indent: "",
        indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
        inFlow,
        options: opt
      };
    }
    function getTagObject(tags, item) {
      if (item.tag) {
        const match = tags.filter((t) => t.tag === item.tag);
        if (match.length > 0)
          return match.find((t) => t.format === item.format) ?? match[0];
      }
      let tagObj = void 0;
      let obj;
      if (identity2.isScalar(item)) {
        obj = item.value;
        let match = tags.filter((t) => t.identify?.(obj));
        if (match.length > 1) {
          const testMatch = match.filter((t) => t.test);
          if (testMatch.length > 0)
            match = testMatch;
        }
        tagObj = match.find((t) => t.format === item.format) ?? match.find((t) => !t.format);
      } else {
        obj = item;
        tagObj = tags.find((t) => t.nodeClass && obj instanceof t.nodeClass);
      }
      if (!tagObj) {
        const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
        throw new Error(`Tag not resolved for ${name} value`);
      }
      return tagObj;
    }
    function stringifyProps(node, tagObj, { anchors: anchors$1, doc }) {
      if (!doc.directives)
        return "";
      const props = [];
      const anchor = (identity2.isScalar(node) || identity2.isCollection(node)) && node.anchor;
      if (anchor && anchors.anchorIsValid(anchor)) {
        anchors$1.add(anchor);
        props.push(`&${anchor}`);
      }
      const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
      if (tag)
        props.push(doc.directives.tagString(tag));
      return props.join(" ");
    }
    function stringify(item, ctx, onComment, onChompKeep) {
      if (identity2.isPair(item))
        return item.toString(ctx, onComment, onChompKeep);
      if (identity2.isAlias(item)) {
        if (ctx.doc.directives)
          return item.toString(ctx);
        if (ctx.resolvedAliases?.has(item)) {
          throw new TypeError(`Cannot stringify circular structure without alias nodes`);
        } else {
          if (ctx.resolvedAliases)
            ctx.resolvedAliases.add(item);
          else
            ctx.resolvedAliases = /* @__PURE__ */ new Set([item]);
          item = item.resolve(ctx.doc);
        }
      }
      let tagObj = void 0;
      const node = identity2.isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
      tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
      const props = stringifyProps(node, tagObj, ctx);
      if (props.length > 0)
        ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
      const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : identity2.isScalar(node) ? stringifyString.stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
      if (!props)
        return str;
      return identity2.isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}
${ctx.indent}${str}`;
    }
    exports.createStringifyContext = createStringifyContext;
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/stringify/stringifyPair.js
var require_stringifyPair = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyPair.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Scalar = require_Scalar();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyPair({ key, value }, ctx, onComment, onChompKeep) {
      const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
      let keyComment = identity2.isNode(key) && key.comment || null;
      if (simpleKeys) {
        if (keyComment) {
          throw new Error("With simple keys, key nodes cannot have comments");
        }
        if (identity2.isCollection(key) || !identity2.isNode(key) && typeof key === "object") {
          const msg = "With simple keys, collection cannot be used as a key value";
          throw new Error(msg);
        }
      }
      let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || identity2.isCollection(key) || (identity2.isScalar(key) ? key.type === Scalar.Scalar.BLOCK_FOLDED || key.type === Scalar.Scalar.BLOCK_LITERAL : typeof key === "object"));
      ctx = Object.assign({}, ctx, {
        allNullValues: false,
        implicitKey: !explicitKey && (simpleKeys || !allNullValues),
        indent: indent + indentStep
      });
      let keyCommentDone = false;
      let chompKeep = false;
      let str = stringify.stringify(key, ctx, () => keyCommentDone = true, () => chompKeep = true);
      if (!explicitKey && !ctx.inFlow && str.length > 1024) {
        if (simpleKeys)
          throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
        explicitKey = true;
      }
      if (ctx.inFlow) {
        if (allNullValues || value == null) {
          if (keyCommentDone && onComment)
            onComment();
          return str === "" ? "?" : explicitKey ? `? ${str}` : str;
        }
      } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
        str = `? ${str}`;
        if (keyComment && !keyCommentDone) {
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        } else if (chompKeep && onChompKeep)
          onChompKeep();
        return str;
      }
      if (keyCommentDone)
        keyComment = null;
      if (explicitKey) {
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        str = `? ${str}
${indent}:`;
      } else {
        str = `${str}:`;
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
      }
      let vsb, vcb, valueComment;
      if (identity2.isNode(value)) {
        vsb = !!value.spaceBefore;
        vcb = value.commentBefore;
        valueComment = value.comment;
      } else {
        vsb = false;
        vcb = null;
        valueComment = null;
        if (value && typeof value === "object")
          value = doc.createNode(value);
      }
      ctx.implicitKey = false;
      if (!explicitKey && !keyComment && identity2.isScalar(value))
        ctx.indentAtStart = str.length + 1;
      chompKeep = false;
      if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && identity2.isSeq(value) && !value.flow && !value.tag && !value.anchor) {
        ctx.indent = ctx.indent.substring(2);
      }
      let valueCommentDone = false;
      const valueStr = stringify.stringify(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
      let ws = " ";
      if (keyComment || vsb || vcb) {
        ws = vsb ? "\n" : "";
        if (vcb) {
          const cs = commentString(vcb);
          ws += `
${stringifyComment.indentComment(cs, ctx.indent)}`;
        }
        if (valueStr === "" && !ctx.inFlow) {
          if (ws === "\n" && valueComment)
            ws = "\n\n";
        } else {
          ws += `
${ctx.indent}`;
        }
      } else if (!explicitKey && identity2.isCollection(value)) {
        const vs0 = valueStr[0];
        const nl0 = valueStr.indexOf("\n");
        const hasNewline = nl0 !== -1;
        const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
        if (hasNewline || !flow) {
          let hasPropsLine = false;
          if (hasNewline && (vs0 === "&" || vs0 === "!")) {
            let sp0 = valueStr.indexOf(" ");
            if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
              sp0 = valueStr.indexOf(" ", sp0 + 1);
            }
            if (sp0 === -1 || nl0 < sp0)
              hasPropsLine = true;
          }
          if (!hasPropsLine)
            ws = `
${ctx.indent}`;
        }
      } else if (valueStr === "" || valueStr[0] === "\n") {
        ws = "";
      }
      str += ws + valueStr;
      if (ctx.inFlow) {
        if (valueCommentDone && onComment)
          onComment();
      } else if (valueComment && !valueCommentDone) {
        str += stringifyComment.lineComment(str, ctx.indent, commentString(valueComment));
      } else if (chompKeep && onChompKeep) {
        onChompKeep();
      }
      return str;
    }
    exports.stringifyPair = stringifyPair;
  }
});

// node_modules/yaml/dist/log.js
var require_log = __commonJS({
  "node_modules/yaml/dist/log.js"(exports) {
    "use strict";
    var node_process = __require("process");
    function debug(logLevel, ...messages) {
      if (logLevel === "debug")
        console.log(...messages);
    }
    function warn(logLevel, warning) {
      if (logLevel === "debug" || logLevel === "warn") {
        if (typeof node_process.emitWarning === "function")
          node_process.emitWarning(warning);
        else
          console.warn(warning);
      }
    }
    exports.debug = debug;
    exports.warn = warn;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/merge.js
var require_merge = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/merge.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Scalar = require_Scalar();
    var MERGE_KEY = "<<";
    var merge = {
      identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
      default: "key",
      tag: "tag:yaml.org,2002:merge",
      test: /^<<$/,
      resolve: () => Object.assign(new Scalar.Scalar(Symbol(MERGE_KEY)), {
        addToJSMap: addMergeToJSMap
      }),
      stringify: () => MERGE_KEY
    };
    var isMergeKey = (ctx, key) => (merge.identify(key) || identity2.isScalar(key) && (!key.type || key.type === Scalar.Scalar.PLAIN) && merge.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge.tag && tag.default);
    function addMergeToJSMap(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (identity2.isSeq(source))
        for (const it of source.items)
          mergeValue(ctx, map, it);
      else if (Array.isArray(source))
        for (const it of source)
          mergeValue(ctx, map, it);
      else
        mergeValue(ctx, map, source);
    }
    function mergeValue(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (!identity2.isMap(source))
        throw new Error("Merge sources must be maps or map aliases");
      const srcMap = source.toJSON(null, ctx, Map);
      for (const [key, value2] of srcMap) {
        if (map instanceof Map) {
          if (!map.has(key))
            map.set(key, value2);
        } else if (map instanceof Set) {
          map.add(key);
        } else if (!Object.prototype.hasOwnProperty.call(map, key)) {
          Object.defineProperty(map, key, {
            value: value2,
            writable: true,
            enumerable: true,
            configurable: true
          });
        }
      }
      return map;
    }
    function resolveAliasValue(ctx, value) {
      return ctx && identity2.isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
    }
    exports.addMergeToJSMap = addMergeToJSMap;
    exports.isMergeKey = isMergeKey;
    exports.merge = merge;
  }
});

// node_modules/yaml/dist/nodes/addPairToJSMap.js
var require_addPairToJSMap = __commonJS({
  "node_modules/yaml/dist/nodes/addPairToJSMap.js"(exports) {
    "use strict";
    var log = require_log();
    var merge = require_merge();
    var stringify = require_stringify();
    var identity2 = require_identity();
    var toJS = require_toJS();
    function addPairToJSMap(ctx, map, { key, value }) {
      if (identity2.isNode(key) && key.addToJSMap)
        key.addToJSMap(ctx, map, value);
      else if (merge.isMergeKey(ctx, key))
        merge.addMergeToJSMap(ctx, map, value);
      else {
        const jsKey = toJS.toJS(key, "", ctx);
        if (map instanceof Map) {
          map.set(jsKey, toJS.toJS(value, jsKey, ctx));
        } else if (map instanceof Set) {
          map.add(jsKey);
        } else {
          const stringKey = stringifyKey(key, jsKey, ctx);
          const jsValue = toJS.toJS(value, stringKey, ctx);
          if (stringKey in map)
            Object.defineProperty(map, stringKey, {
              value: jsValue,
              writable: true,
              enumerable: true,
              configurable: true
            });
          else
            map[stringKey] = jsValue;
        }
      }
      return map;
    }
    function stringifyKey(key, jsKey, ctx) {
      if (jsKey === null)
        return "";
      if (typeof jsKey !== "object")
        return String(jsKey);
      if (identity2.isNode(key) && ctx?.doc) {
        const strCtx = stringify.createStringifyContext(ctx.doc, {});
        strCtx.anchors = /* @__PURE__ */ new Set();
        for (const node of ctx.anchors.keys())
          strCtx.anchors.add(node.anchor);
        strCtx.inFlow = true;
        strCtx.inStringifyKey = true;
        const strKey = key.toString(strCtx);
        if (!ctx.mapKeyWarned) {
          let jsonStr = JSON.stringify(strKey);
          if (jsonStr.length > 40)
            jsonStr = jsonStr.substring(0, 36) + '..."';
          log.warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
          ctx.mapKeyWarned = true;
        }
        return strKey;
      }
      return JSON.stringify(jsKey);
    }
    exports.addPairToJSMap = addPairToJSMap;
  }
});

// node_modules/yaml/dist/nodes/Pair.js
var require_Pair = __commonJS({
  "node_modules/yaml/dist/nodes/Pair.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyPair = require_stringifyPair();
    var addPairToJSMap = require_addPairToJSMap();
    var identity2 = require_identity();
    function createPair(key, value, ctx) {
      const k = createNode.createNode(key, void 0, ctx);
      const v = createNode.createNode(value, void 0, ctx);
      return new Pair(k, v);
    }
    var Pair = class _Pair {
      constructor(key, value = null) {
        Object.defineProperty(this, identity2.NODE_TYPE, { value: identity2.PAIR });
        this.key = key;
        this.value = value;
      }
      clone(schema) {
        let { key, value } = this;
        if (identity2.isNode(key))
          key = key.clone(schema);
        if (identity2.isNode(value))
          value = value.clone(schema);
        return new _Pair(key, value);
      }
      toJSON(_, ctx) {
        const pair = ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        return addPairToJSMap.addPairToJSMap(ctx, pair, this);
      }
      toString(ctx, onComment, onChompKeep) {
        return ctx?.doc ? stringifyPair.stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
      }
    };
    exports.Pair = Pair;
    exports.createPair = createPair;
  }
});

// node_modules/yaml/dist/stringify/stringifyCollection.js
var require_stringifyCollection = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyCollection.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyCollection(collection, ctx, options) {
      const flow = ctx.inFlow ?? collection.flow;
      const stringify2 = flow ? stringifyFlowCollection : stringifyBlockCollection;
      return stringify2(collection, ctx, options);
    }
    function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
      const { indent, options: { commentString } } = ctx;
      const itemCtx = Object.assign({}, ctx, { indent: itemIndent, type: null });
      let chompKeep = false;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment2 = null;
        if (identity2.isNode(item)) {
          if (!chompKeep && item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, chompKeep);
          if (item.comment)
            comment2 = item.comment;
        } else if (identity2.isPair(item)) {
          const ik = identity2.isNode(item.key) ? item.key : null;
          if (ik) {
            if (!chompKeep && ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, chompKeep);
          }
        }
        chompKeep = false;
        let str2 = stringify.stringify(item, itemCtx, () => comment2 = null, () => chompKeep = true);
        if (comment2)
          str2 += stringifyComment.lineComment(str2, itemIndent, commentString(comment2));
        if (chompKeep && comment2)
          chompKeep = false;
        lines.push(blockItemPrefix + str2);
      }
      let str;
      if (lines.length === 0) {
        str = flowChars.start + flowChars.end;
      } else {
        str = lines[0];
        for (let i = 1; i < lines.length; ++i) {
          const line = lines[i];
          str += line ? `
${indent}${line}` : "\n";
        }
      }
      if (comment) {
        str += "\n" + stringifyComment.indentComment(commentString(comment), indent);
        if (onComment)
          onComment();
      } else if (chompKeep && onChompKeep)
        onChompKeep();
      return str;
    }
    function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
      const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
      itemIndent += indentStep;
      const itemCtx = Object.assign({}, ctx, {
        indent: itemIndent,
        inFlow: true,
        type: null
      });
      let reqNewline = false;
      let linesAtValue = 0;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment = null;
        if (identity2.isNode(item)) {
          if (item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, false);
          if (item.comment)
            comment = item.comment;
        } else if (identity2.isPair(item)) {
          const ik = identity2.isNode(item.key) ? item.key : null;
          if (ik) {
            if (ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, false);
            if (ik.comment)
              reqNewline = true;
          }
          const iv = identity2.isNode(item.value) ? item.value : null;
          if (iv) {
            if (iv.comment)
              comment = iv.comment;
            if (iv.commentBefore)
              reqNewline = true;
          } else if (item.value == null && ik?.comment) {
            comment = ik.comment;
          }
        }
        if (comment)
          reqNewline = true;
        let str = stringify.stringify(item, itemCtx, () => comment = null);
        reqNewline || (reqNewline = lines.length > linesAtValue || str.includes("\n"));
        if (i < items.length - 1) {
          str += ",";
        } else if (ctx.options.trailingComma) {
          if (ctx.options.lineWidth > 0) {
            reqNewline || (reqNewline = lines.reduce((sum, line) => sum + line.length + 2, 2) + (str.length + 2) > ctx.options.lineWidth);
          }
          if (reqNewline) {
            str += ",";
          }
        }
        if (comment)
          str += stringifyComment.lineComment(str, itemIndent, commentString(comment));
        lines.push(str);
        linesAtValue = lines.length;
      }
      const { start, end } = flowChars;
      if (lines.length === 0) {
        return start + end;
      } else {
        if (!reqNewline) {
          const len = lines.reduce((sum, line) => sum + line.length + 2, 2);
          reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
        }
        if (reqNewline) {
          let str = start;
          for (const line of lines)
            str += line ? `
${indentStep}${indent}${line}` : "\n";
          return `${str}
${indent}${end}`;
        } else {
          return `${start}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
        }
      }
    }
    function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
      if (comment && chompKeep)
        comment = comment.replace(/^\n+/, "");
      if (comment) {
        const ic = stringifyComment.indentComment(commentString(comment), indent);
        lines.push(ic.trimStart());
      }
    }
    exports.stringifyCollection = stringifyCollection;
  }
});

// node_modules/yaml/dist/nodes/YAMLMap.js
var require_YAMLMap = __commonJS({
  "node_modules/yaml/dist/nodes/YAMLMap.js"(exports) {
    "use strict";
    var stringifyCollection = require_stringifyCollection();
    var addPairToJSMap = require_addPairToJSMap();
    var Collection = require_Collection();
    var identity2 = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    function findPair(items, key) {
      const k = identity2.isScalar(key) ? key.value : key;
      for (const it of items) {
        if (identity2.isPair(it)) {
          if (it.key === key || it.key === k)
            return it;
          if (identity2.isScalar(it.key) && it.key.value === k)
            return it;
        }
      }
      return void 0;
    }
    var YAMLMap = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:map";
      }
      constructor(schema) {
        super(identity2.MAP, schema);
        this.items = [];
      }
      /**
       * A generic collection parsing method that can be extended
       * to other node classes that inherit from YAMLMap
       */
      static from(schema, obj, ctx) {
        const { keepUndefined, replacer } = ctx;
        const map = new this(schema);
        const add = (key, value) => {
          if (typeof replacer === "function")
            value = replacer.call(obj, key, value);
          else if (Array.isArray(replacer) && !replacer.includes(key))
            return;
          if (value !== void 0 || keepUndefined)
            map.items.push(Pair.createPair(key, value, ctx));
        };
        if (obj instanceof Map) {
          for (const [key, value] of obj)
            add(key, value);
        } else if (obj && typeof obj === "object") {
          for (const key of Object.keys(obj))
            add(key, obj[key]);
        }
        if (typeof schema.sortMapEntries === "function") {
          map.items.sort(schema.sortMapEntries);
        }
        return map;
      }
      /**
       * Adds a value to the collection.
       *
       * @param overwrite - If not set `true`, using a key that is already in the
       *   collection will throw. Otherwise, overwrites the previous value.
       */
      add(pair, overwrite) {
        let _pair;
        if (identity2.isPair(pair))
          _pair = pair;
        else if (!pair || typeof pair !== "object" || !("key" in pair)) {
          _pair = new Pair.Pair(pair, pair?.value);
        } else
          _pair = new Pair.Pair(pair.key, pair.value);
        const prev = findPair(this.items, _pair.key);
        const sortEntries = this.schema?.sortMapEntries;
        if (prev) {
          if (!overwrite)
            throw new Error(`Key ${_pair.key} already set`);
          if (identity2.isScalar(prev.value) && Scalar.isScalarValue(_pair.value))
            prev.value.value = _pair.value;
          else
            prev.value = _pair.value;
        } else if (sortEntries) {
          const i = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
          if (i === -1)
            this.items.push(_pair);
          else
            this.items.splice(i, 0, _pair);
        } else {
          this.items.push(_pair);
        }
      }
      delete(key) {
        const it = findPair(this.items, key);
        if (!it)
          return false;
        const del = this.items.splice(this.items.indexOf(it), 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const it = findPair(this.items, key);
        const node = it?.value;
        return (!keepScalar && identity2.isScalar(node) ? node.value : node) ?? void 0;
      }
      has(key) {
        return !!findPair(this.items, key);
      }
      set(key, value) {
        this.add(new Pair.Pair(key, value), true);
      }
      /**
       * @param ctx - Conversion context, originally set in Document#toJS()
       * @param {Class} Type - If set, forces the returned collection type
       * @returns Instance of Type, Map, or Object
       */
      toJSON(_, ctx, Type) {
        const map = Type ? new Type() : ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const item of this.items)
          addPairToJSMap.addPairToJSMap(ctx, map, item);
        return map;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        for (const item of this.items) {
          if (!identity2.isPair(item))
            throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
        }
        if (!ctx.allNullValues && this.hasAllNullValues(false))
          ctx = Object.assign({}, ctx, { allNullValues: true });
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "",
          flowChars: { start: "{", end: "}" },
          itemIndent: ctx.indent || "",
          onChompKeep,
          onComment
        });
      }
    };
    exports.YAMLMap = YAMLMap;
    exports.findPair = findPair;
  }
});

// node_modules/yaml/dist/schema/common/map.js
var require_map = __commonJS({
  "node_modules/yaml/dist/schema/common/map.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var YAMLMap = require_YAMLMap();
    var map = {
      collection: "map",
      default: true,
      nodeClass: YAMLMap.YAMLMap,
      tag: "tag:yaml.org,2002:map",
      resolve(map2, onError) {
        if (!identity2.isMap(map2))
          onError("Expected a mapping for this tag");
        return map2;
      },
      createNode: (schema, obj, ctx) => YAMLMap.YAMLMap.from(schema, obj, ctx)
    };
    exports.map = map;
  }
});

// node_modules/yaml/dist/nodes/YAMLSeq.js
var require_YAMLSeq = __commonJS({
  "node_modules/yaml/dist/nodes/YAMLSeq.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyCollection = require_stringifyCollection();
    var Collection = require_Collection();
    var identity2 = require_identity();
    var Scalar = require_Scalar();
    var toJS = require_toJS();
    var YAMLSeq = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:seq";
      }
      constructor(schema) {
        super(identity2.SEQ, schema);
        this.items = [];
      }
      add(value) {
        this.items.push(value);
      }
      /**
       * Removes a value from the collection.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       *
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return false;
        const del = this.items.splice(idx, 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return void 0;
        const it = this.items[idx];
        return !keepScalar && identity2.isScalar(it) ? it.value : it;
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       */
      has(key) {
        const idx = asItemIndex(key);
        return typeof idx === "number" && idx < this.items.length;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       *
       * If `key` does not contain a representation of an integer, this will throw.
       * It may be wrapped in a `Scalar`.
       */
      set(key, value) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          throw new Error(`Expected a valid index, not ${key}.`);
        const prev = this.items[idx];
        if (identity2.isScalar(prev) && Scalar.isScalarValue(value))
          prev.value = value;
        else
          this.items[idx] = value;
      }
      toJSON(_, ctx) {
        const seq = [];
        if (ctx?.onCreate)
          ctx.onCreate(seq);
        let i = 0;
        for (const item of this.items)
          seq.push(toJS.toJS(item, String(i++), ctx));
        return seq;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "- ",
          flowChars: { start: "[", end: "]" },
          itemIndent: (ctx.indent || "") + "  ",
          onChompKeep,
          onComment
        });
      }
      static from(schema, obj, ctx) {
        const { replacer } = ctx;
        const seq = new this(schema);
        if (obj && Symbol.iterator in Object(obj)) {
          let i = 0;
          for (let it of obj) {
            if (typeof replacer === "function") {
              const key = obj instanceof Set ? it : String(i++);
              it = replacer.call(obj, key, it);
            }
            seq.items.push(createNode.createNode(it, void 0, ctx));
          }
        }
        return seq;
      }
    };
    function asItemIndex(key) {
      let idx = identity2.isScalar(key) ? key.value : key;
      if (idx && typeof idx === "string")
        idx = Number(idx);
      return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
    }
    exports.YAMLSeq = YAMLSeq;
  }
});

// node_modules/yaml/dist/schema/common/seq.js
var require_seq = __commonJS({
  "node_modules/yaml/dist/schema/common/seq.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var YAMLSeq = require_YAMLSeq();
    var seq = {
      collection: "seq",
      default: true,
      nodeClass: YAMLSeq.YAMLSeq,
      tag: "tag:yaml.org,2002:seq",
      resolve(seq2, onError) {
        if (!identity2.isSeq(seq2))
          onError("Expected a sequence for this tag");
        return seq2;
      },
      createNode: (schema, obj, ctx) => YAMLSeq.YAMLSeq.from(schema, obj, ctx)
    };
    exports.seq = seq;
  }
});

// node_modules/yaml/dist/schema/common/string.js
var require_string = __commonJS({
  "node_modules/yaml/dist/schema/common/string.js"(exports) {
    "use strict";
    var stringifyString = require_stringifyString();
    var string = {
      identify: (value) => typeof value === "string",
      default: true,
      tag: "tag:yaml.org,2002:str",
      resolve: (str) => str,
      stringify(item, ctx, onComment, onChompKeep) {
        ctx = Object.assign({ actualString: true }, ctx);
        return stringifyString.stringifyString(item, ctx, onComment, onChompKeep);
      }
    };
    exports.string = string;
  }
});

// node_modules/yaml/dist/schema/common/null.js
var require_null = __commonJS({
  "node_modules/yaml/dist/schema/common/null.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var nullTag = {
      identify: (value) => value == null,
      createNode: () => new Scalar.Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^(?:~|[Nn]ull|NULL)?$/,
      resolve: () => new Scalar.Scalar(null),
      stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
    };
    exports.nullTag = nullTag;
  }
});

// node_modules/yaml/dist/schema/core/bool.js
var require_bool = __commonJS({
  "node_modules/yaml/dist/schema/core/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var boolTag = {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
      resolve: (str) => new Scalar.Scalar(str[0] === "t" || str[0] === "T"),
      stringify({ source, value }, ctx) {
        if (source && boolTag.test.test(source)) {
          const sv = source[0] === "t" || source[0] === "T";
          if (value === sv)
            return source;
        }
        return value ? ctx.options.trueStr : ctx.options.falseStr;
      }
    };
    exports.boolTag = boolTag;
  }
});

// node_modules/yaml/dist/stringify/stringifyNumber.js
var require_stringifyNumber = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyNumber.js"(exports) {
    "use strict";
    function stringifyNumber({ format, minFractionDigits, tag, value }) {
      if (typeof value === "bigint")
        return String(value);
      const num = typeof value === "number" ? value : Number(value);
      if (!isFinite(num))
        return isNaN(num) ? ".nan" : num < 0 ? "-.inf" : ".inf";
      let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
      if (!format && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
        let i = n.indexOf(".");
        if (i < 0) {
          i = n.length;
          n += ".";
        }
        let d = minFractionDigits - (n.length - i - 1);
        while (d-- > 0)
          n += "0";
      }
      return n;
    }
    exports.stringifyNumber = stringifyNumber;
  }
});

// node_modules/yaml/dist/schema/core/float.js
var require_float = __commonJS({
  "node_modules/yaml/dist/schema/core/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str));
        const dot = str.indexOf(".");
        if (dot !== -1 && str[str.length - 1] === "0")
          node.minFractionDigits = str.length - dot - 1;
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// node_modules/yaml/dist/schema/core/int.js
var require_int = __commonJS({
  "node_modules/yaml/dist/schema/core/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    var intResolve = (str, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str.substring(offset), radix);
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value) && value >= 0)
        return prefix + value.toString(radix);
      return stringifyNumber.stringifyNumber(node);
    }
    var intOct = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^0o[0-7]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 8, opt),
      stringify: (node) => intStringify(node, 8, "0o")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^0x[0-9a-fA-F]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// node_modules/yaml/dist/schema/core/schema.js
var require_schema = __commonJS({
  "node_modules/yaml/dist/schema/core/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.boolTag,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float
    ];
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/json/schema.js
var require_schema2 = __commonJS({
  "node_modules/yaml/dist/schema/json/schema.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var map = require_map();
    var seq = require_seq();
    function intIdentify(value) {
      return typeof value === "bigint" || Number.isInteger(value);
    }
    var stringifyJSON = ({ value }) => JSON.stringify(value);
    var jsonScalars = [
      {
        identify: (value) => typeof value === "string",
        default: true,
        tag: "tag:yaml.org,2002:str",
        resolve: (str) => str,
        stringify: stringifyJSON
      },
      {
        identify: (value) => value == null,
        createNode: () => new Scalar.Scalar(null),
        default: true,
        tag: "tag:yaml.org,2002:null",
        test: /^null$/,
        resolve: () => null,
        stringify: stringifyJSON
      },
      {
        identify: (value) => typeof value === "boolean",
        default: true,
        tag: "tag:yaml.org,2002:bool",
        test: /^true$|^false$/,
        resolve: (str) => str === "true",
        stringify: stringifyJSON
      },
      {
        identify: intIdentify,
        default: true,
        tag: "tag:yaml.org,2002:int",
        test: /^-?(?:0|[1-9][0-9]*)$/,
        resolve: (str, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str, 10),
        stringify: ({ value }) => intIdentify(value) ? value.toString() : JSON.stringify(value)
      },
      {
        identify: (value) => typeof value === "number",
        default: true,
        tag: "tag:yaml.org,2002:float",
        test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
        resolve: (str) => parseFloat(str),
        stringify: stringifyJSON
      }
    ];
    var jsonError = {
      default: true,
      tag: "",
      test: /^/,
      resolve(str, onError) {
        onError(`Unresolved plain scalar ${JSON.stringify(str)}`);
        return str;
      }
    };
    var schema = [map.map, seq.seq].concat(jsonScalars, jsonError);
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/binary.js
var require_binary = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/binary.js"(exports) {
    "use strict";
    var node_buffer = __require("buffer");
    var Scalar = require_Scalar();
    var stringifyString = require_stringifyString();
    var binary = {
      identify: (value) => value instanceof Uint8Array,
      // Buffer inherits from Uint8Array
      default: false,
      tag: "tag:yaml.org,2002:binary",
      /**
       * Returns a Buffer in node and an Uint8Array in browsers
       *
       * To use the resulting buffer as an image, you'll want to do something like:
       *
       *   const blob = new Blob([buffer], { type: 'image/jpeg' })
       *   document.querySelector('#photo').src = URL.createObjectURL(blob)
       */
      resolve(src, onError) {
        if (typeof node_buffer.Buffer === "function") {
          return node_buffer.Buffer.from(src, "base64");
        } else if (typeof atob === "function") {
          const str = atob(src.replace(/[\n\r]/g, ""));
          const buffer = new Uint8Array(str.length);
          for (let i = 0; i < str.length; ++i)
            buffer[i] = str.charCodeAt(i);
          return buffer;
        } else {
          onError("This environment does not support reading binary tags; either Buffer or atob is required");
          return src;
        }
      },
      stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
        if (!value)
          return "";
        const buf = value;
        let str;
        if (typeof node_buffer.Buffer === "function") {
          str = buf instanceof node_buffer.Buffer ? buf.toString("base64") : node_buffer.Buffer.from(buf.buffer).toString("base64");
        } else if (typeof btoa === "function") {
          let s = "";
          for (let i = 0; i < buf.length; ++i)
            s += String.fromCharCode(buf[i]);
          str = btoa(s);
        } else {
          throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
        }
        type ?? (type = Scalar.Scalar.BLOCK_LITERAL);
        if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
          const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
          const n = Math.ceil(str.length / lineWidth);
          const lines = new Array(n);
          for (let i = 0, o = 0; i < n; ++i, o += lineWidth) {
            lines[i] = str.substr(o, lineWidth);
          }
          str = lines.join(type === Scalar.Scalar.BLOCK_LITERAL ? "\n" : " ");
        }
        return stringifyString.stringifyString({ comment, type, value: str }, ctx, onComment, onChompKeep);
      }
    };
    exports.binary = binary;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/pairs.js
var require_pairs = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/pairs.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLSeq = require_YAMLSeq();
    function resolvePairs(seq, onError) {
      if (identity2.isSeq(seq)) {
        for (let i = 0; i < seq.items.length; ++i) {
          let item = seq.items[i];
          if (identity2.isPair(item))
            continue;
          else if (identity2.isMap(item)) {
            if (item.items.length > 1)
              onError("Each pair must have its own sequence indicator");
            const pair = item.items[0] || new Pair.Pair(new Scalar.Scalar(null));
            if (item.commentBefore)
              pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}
${pair.key.commentBefore}` : item.commentBefore;
            if (item.comment) {
              const cn = pair.value ?? pair.key;
              cn.comment = cn.comment ? `${item.comment}
${cn.comment}` : item.comment;
            }
            item = pair;
          }
          seq.items[i] = identity2.isPair(item) ? item : new Pair.Pair(item);
        }
      } else
        onError("Expected a sequence for this tag");
      return seq;
    }
    function createPairs(schema, iterable, ctx) {
      const { replacer } = ctx;
      const pairs2 = new YAMLSeq.YAMLSeq(schema);
      pairs2.tag = "tag:yaml.org,2002:pairs";
      let i = 0;
      if (iterable && Symbol.iterator in Object(iterable))
        for (let it of iterable) {
          if (typeof replacer === "function")
            it = replacer.call(iterable, String(i++), it);
          let key, value;
          if (Array.isArray(it)) {
            if (it.length === 2) {
              key = it[0];
              value = it[1];
            } else
              throw new TypeError(`Expected [key, value] tuple: ${it}`);
          } else if (it && it instanceof Object) {
            const keys = Object.keys(it);
            if (keys.length === 1) {
              key = keys[0];
              value = it[key];
            } else {
              throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
            }
          } else {
            key = it;
          }
          pairs2.items.push(Pair.createPair(key, value, ctx));
        }
      return pairs2;
    }
    var pairs = {
      collection: "seq",
      default: false,
      tag: "tag:yaml.org,2002:pairs",
      resolve: resolvePairs,
      createNode: createPairs
    };
    exports.createPairs = createPairs;
    exports.pairs = pairs;
    exports.resolvePairs = resolvePairs;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/omap.js
var require_omap = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/omap.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var toJS = require_toJS();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var pairs = require_pairs();
    var YAMLOMap = class _YAMLOMap extends YAMLSeq.YAMLSeq {
      constructor() {
        super();
        this.add = YAMLMap.YAMLMap.prototype.add.bind(this);
        this.delete = YAMLMap.YAMLMap.prototype.delete.bind(this);
        this.get = YAMLMap.YAMLMap.prototype.get.bind(this);
        this.has = YAMLMap.YAMLMap.prototype.has.bind(this);
        this.set = YAMLMap.YAMLMap.prototype.set.bind(this);
        this.tag = _YAMLOMap.tag;
      }
      /**
       * If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
       * but TypeScript won't allow widening the signature of a child method.
       */
      toJSON(_, ctx) {
        if (!ctx)
          return super.toJSON(_);
        const map = /* @__PURE__ */ new Map();
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const pair of this.items) {
          let key, value;
          if (identity2.isPair(pair)) {
            key = toJS.toJS(pair.key, "", ctx);
            value = toJS.toJS(pair.value, key, ctx);
          } else {
            key = toJS.toJS(pair, "", ctx);
          }
          if (map.has(key))
            throw new Error("Ordered maps must not include duplicate keys");
          map.set(key, value);
        }
        return map;
      }
      static from(schema, iterable, ctx) {
        const pairs$1 = pairs.createPairs(schema, iterable, ctx);
        const omap2 = new this();
        omap2.items = pairs$1.items;
        return omap2;
      }
    };
    YAMLOMap.tag = "tag:yaml.org,2002:omap";
    var omap = {
      collection: "seq",
      identify: (value) => value instanceof Map,
      nodeClass: YAMLOMap,
      default: false,
      tag: "tag:yaml.org,2002:omap",
      resolve(seq, onError) {
        const pairs$1 = pairs.resolvePairs(seq, onError);
        const seenKeys = [];
        for (const { key } of pairs$1.items) {
          if (identity2.isScalar(key)) {
            if (seenKeys.includes(key.value)) {
              onError(`Ordered maps must not include duplicate keys: ${key.value}`);
            } else {
              seenKeys.push(key.value);
            }
          }
        }
        return Object.assign(new YAMLOMap(), pairs$1);
      },
      createNode: (schema, iterable, ctx) => YAMLOMap.from(schema, iterable, ctx)
    };
    exports.YAMLOMap = YAMLOMap;
    exports.omap = omap;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/bool.js
var require_bool2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function boolStringify({ value, source }, ctx) {
      const boolObj = value ? trueTag : falseTag;
      if (source && boolObj.test.test(source))
        return source;
      return value ? ctx.options.trueStr : ctx.options.falseStr;
    }
    var trueTag = {
      identify: (value) => value === true,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
      resolve: () => new Scalar.Scalar(true),
      stringify: boolStringify
    };
    var falseTag = {
      identify: (value) => value === false,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
      resolve: () => new Scalar.Scalar(false),
      stringify: boolStringify
    };
    exports.falseTag = falseTag;
    exports.trueTag = trueTag;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/float.js
var require_float2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str.replace(/_/g, "")),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str.replace(/_/g, "")));
        const dot = str.indexOf(".");
        if (dot !== -1) {
          const f = str.substring(dot + 1).replace(/_/g, "");
          if (f[f.length - 1] === "0")
            node.minFractionDigits = f.length;
        }
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/int.js
var require_int2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    function intResolve(str, offset, radix, { intAsBigInt }) {
      const sign = str[0];
      if (sign === "-" || sign === "+")
        offset += 1;
      str = str.substring(offset).replace(/_/g, "");
      if (intAsBigInt) {
        switch (radix) {
          case 2:
            str = `0b${str}`;
            break;
          case 8:
            str = `0o${str}`;
            break;
          case 16:
            str = `0x${str}`;
            break;
        }
        const n2 = BigInt(str);
        return sign === "-" ? BigInt(-1) * n2 : n2;
      }
      const n = parseInt(str, radix);
      return sign === "-" ? -1 * n : n;
    }
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value)) {
        const str = value.toString(radix);
        return value < 0 ? "-" + prefix + str.substr(1) : prefix + str;
      }
      return stringifyNumber.stringifyNumber(node);
    }
    var intBin = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "BIN",
      test: /^[-+]?0b[0-1_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 2, opt),
      stringify: (node) => intStringify(node, 2, "0b")
    };
    var intOct = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^[-+]?0[0-7_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 1, 8, opt),
      stringify: (node) => intStringify(node, 8, "0")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9][0-9_]*$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^[-+]?0x[0-9a-fA-F_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intBin = intBin;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/set.js
var require_set = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/set.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSet = class _YAMLSet extends YAMLMap.YAMLMap {
      constructor(schema) {
        super(schema);
        this.tag = _YAMLSet.tag;
      }
      add(key) {
        let pair;
        if (identity2.isPair(key))
          pair = key;
        else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null)
          pair = new Pair.Pair(key.key, null);
        else
          pair = new Pair.Pair(key, null);
        const prev = YAMLMap.findPair(this.items, pair.key);
        if (!prev)
          this.items.push(pair);
      }
      /**
       * If `keepPair` is `true`, returns the Pair matching `key`.
       * Otherwise, returns the value of that Pair's key.
       */
      get(key, keepPair) {
        const pair = YAMLMap.findPair(this.items, key);
        return !keepPair && identity2.isPair(pair) ? identity2.isScalar(pair.key) ? pair.key.value : pair.key : pair;
      }
      set(key, value) {
        if (typeof value !== "boolean")
          throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
        const prev = YAMLMap.findPair(this.items, key);
        if (prev && !value) {
          this.items.splice(this.items.indexOf(prev), 1);
        } else if (!prev && value) {
          this.items.push(new Pair.Pair(key));
        }
      }
      toJSON(_, ctx) {
        return super.toJSON(_, ctx, Set);
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        if (this.hasAllNullValues(true))
          return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
        else
          throw new Error("Set items must all have null values");
      }
      static from(schema, iterable, ctx) {
        const { replacer } = ctx;
        const set2 = new this(schema);
        if (iterable && Symbol.iterator in Object(iterable))
          for (let value of iterable) {
            if (typeof replacer === "function")
              value = replacer.call(iterable, value, value);
            set2.items.push(Pair.createPair(value, null, ctx));
          }
        return set2;
      }
    };
    YAMLSet.tag = "tag:yaml.org,2002:set";
    var set = {
      collection: "map",
      identify: (value) => value instanceof Set,
      nodeClass: YAMLSet,
      default: false,
      tag: "tag:yaml.org,2002:set",
      createNode: (schema, iterable, ctx) => YAMLSet.from(schema, iterable, ctx),
      resolve(map, onError) {
        if (identity2.isMap(map)) {
          if (map.hasAllNullValues(true))
            return Object.assign(new YAMLSet(), map);
          else
            onError("Set items must all have null values");
        } else
          onError("Expected a mapping for this tag");
        return map;
      }
    };
    exports.YAMLSet = YAMLSet;
    exports.set = set;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/timestamp.js
var require_timestamp = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/timestamp.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    function parseSexagesimal(str, asBigInt) {
      const sign = str[0];
      const parts = sign === "-" || sign === "+" ? str.substring(1) : str;
      const num = (n) => asBigInt ? BigInt(n) : Number(n);
      const res = parts.replace(/_/g, "").split(":").reduce((res2, p) => res2 * num(60) + num(p), num(0));
      return sign === "-" ? num(-1) * res : res;
    }
    function stringifySexagesimal(node) {
      let { value } = node;
      let num = (n) => n;
      if (typeof value === "bigint")
        num = (n) => BigInt(n);
      else if (isNaN(value) || !isFinite(value))
        return stringifyNumber.stringifyNumber(node);
      let sign = "";
      if (value < 0) {
        sign = "-";
        value *= num(-1);
      }
      const _60 = num(60);
      const parts = [value % _60];
      if (value < 60) {
        parts.unshift(0);
      } else {
        value = (value - parts[0]) / _60;
        parts.unshift(value % _60);
        if (value >= 60) {
          value = (value - parts[0]) / _60;
          parts.unshift(value);
        }
      }
      return sign + parts.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
    }
    var intTime = {
      identify: (value) => typeof value === "bigint" || Number.isInteger(value),
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
      resolve: (str, _onError, { intAsBigInt }) => parseSexagesimal(str, intAsBigInt),
      stringify: stringifySexagesimal
    };
    var floatTime = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
      resolve: (str) => parseSexagesimal(str, false),
      stringify: stringifySexagesimal
    };
    var timestamp = {
      identify: (value) => value instanceof Date,
      default: true,
      tag: "tag:yaml.org,2002:timestamp",
      // If the time zone is omitted, the timestamp is assumed to be specified in UTC. The time part
      // may be omitted altogether, resulting in a date format. In such a case, the time part is
      // assumed to be 00:00:00Z (start of day, UTC).
      test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
      resolve(str) {
        const match = str.match(timestamp.test);
        if (!match)
          throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
        const [, year, month, day, hour, minute, second] = match.map(Number);
        const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
        let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
        const tz = match[8];
        if (tz && tz !== "Z") {
          let d = parseSexagesimal(tz, false);
          if (Math.abs(d) < 30)
            d *= 60;
          date -= 6e4 * d;
        }
        return new Date(date);
      },
      stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
    };
    exports.floatTime = floatTime;
    exports.intTime = intTime;
    exports.timestamp = timestamp;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/schema.js
var require_schema3 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var binary = require_binary();
    var bool = require_bool2();
    var float = require_float2();
    var int = require_int2();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var set = require_set();
    var timestamp = require_timestamp();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.trueTag,
      bool.falseTag,
      int.intBin,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float,
      binary.binary,
      merge.merge,
      omap.omap,
      pairs.pairs,
      set.set,
      timestamp.intTime,
      timestamp.floatTime,
      timestamp.timestamp
    ];
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/tags.js
var require_tags = __commonJS({
  "node_modules/yaml/dist/schema/tags.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = require_schema();
    var schema$1 = require_schema2();
    var binary = require_binary();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var schema$2 = require_schema3();
    var set = require_set();
    var timestamp = require_timestamp();
    var schemas = /* @__PURE__ */ new Map([
      ["core", schema.schema],
      ["failsafe", [map.map, seq.seq, string.string]],
      ["json", schema$1.schema],
      ["yaml11", schema$2.schema],
      ["yaml-1.1", schema$2.schema]
    ]);
    var tagsByName = {
      binary: binary.binary,
      bool: bool.boolTag,
      float: float.float,
      floatExp: float.floatExp,
      floatNaN: float.floatNaN,
      floatTime: timestamp.floatTime,
      int: int.int,
      intHex: int.intHex,
      intOct: int.intOct,
      intTime: timestamp.intTime,
      map: map.map,
      merge: merge.merge,
      null: _null.nullTag,
      omap: omap.omap,
      pairs: pairs.pairs,
      seq: seq.seq,
      set: set.set,
      timestamp: timestamp.timestamp
    };
    var coreKnownTags = {
      "tag:yaml.org,2002:binary": binary.binary,
      "tag:yaml.org,2002:merge": merge.merge,
      "tag:yaml.org,2002:omap": omap.omap,
      "tag:yaml.org,2002:pairs": pairs.pairs,
      "tag:yaml.org,2002:set": set.set,
      "tag:yaml.org,2002:timestamp": timestamp.timestamp
    };
    function getTags(customTags, schemaName, addMergeTag) {
      const schemaTags = schemas.get(schemaName);
      if (schemaTags && !customTags) {
        return addMergeTag && !schemaTags.includes(merge.merge) ? schemaTags.concat(merge.merge) : schemaTags.slice();
      }
      let tags = schemaTags;
      if (!tags) {
        if (Array.isArray(customTags))
          tags = [];
        else {
          const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
        }
      }
      if (Array.isArray(customTags)) {
        for (const tag of customTags)
          tags = tags.concat(tag);
      } else if (typeof customTags === "function") {
        tags = customTags(tags.slice());
      }
      if (addMergeTag)
        tags = tags.concat(merge.merge);
      return tags.reduce((tags2, tag) => {
        const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
        if (!tagObj) {
          const tagName = JSON.stringify(tag);
          const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
        }
        if (!tags2.includes(tagObj))
          tags2.push(tagObj);
        return tags2;
      }, []);
    }
    exports.coreKnownTags = coreKnownTags;
    exports.getTags = getTags;
  }
});

// node_modules/yaml/dist/schema/Schema.js
var require_Schema = __commonJS({
  "node_modules/yaml/dist/schema/Schema.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var map = require_map();
    var seq = require_seq();
    var string = require_string();
    var tags = require_tags();
    var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    var Schema = class _Schema {
      constructor({ compat, customTags, merge, resolveKnownTags, schema, sortMapEntries, toStringDefaults }) {
        this.compat = Array.isArray(compat) ? tags.getTags(compat, "compat") : compat ? tags.getTags(null, compat) : null;
        this.name = typeof schema === "string" && schema || "core";
        this.knownTags = resolveKnownTags ? tags.coreKnownTags : {};
        this.tags = tags.getTags(customTags, this.name, merge);
        this.toStringOptions = toStringDefaults ?? null;
        Object.defineProperty(this, identity2.MAP, { value: map.map });
        Object.defineProperty(this, identity2.SCALAR, { value: string.string });
        Object.defineProperty(this, identity2.SEQ, { value: seq.seq });
        this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
      }
      clone() {
        const copy = Object.create(_Schema.prototype, Object.getOwnPropertyDescriptors(this));
        copy.tags = this.tags.slice();
        return copy;
      }
    };
    exports.Schema = Schema;
  }
});

// node_modules/yaml/dist/stringify/stringifyDocument.js
var require_stringifyDocument = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyDocument.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyDocument(doc, options) {
      const lines = [];
      let hasDirectives = options.directives === true;
      if (options.directives !== false && doc.directives) {
        const dir = doc.directives.toString(doc);
        if (dir) {
          lines.push(dir);
          hasDirectives = true;
        } else if (doc.directives.docStart)
          hasDirectives = true;
      }
      if (hasDirectives)
        lines.push("---");
      const ctx = stringify.createStringifyContext(doc, options);
      const { commentString } = ctx.options;
      if (doc.commentBefore) {
        if (lines.length !== 1)
          lines.unshift("");
        const cs = commentString(doc.commentBefore);
        lines.unshift(stringifyComment.indentComment(cs, ""));
      }
      let chompKeep = false;
      let contentComment = null;
      if (doc.contents) {
        if (identity2.isNode(doc.contents)) {
          if (doc.contents.spaceBefore && hasDirectives)
            lines.push("");
          if (doc.contents.commentBefore) {
            const cs = commentString(doc.contents.commentBefore);
            lines.push(stringifyComment.indentComment(cs, ""));
          }
          ctx.forceBlockIndent = !!doc.comment;
          contentComment = doc.contents.comment;
        }
        const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
        let body = stringify.stringify(doc.contents, ctx, () => contentComment = null, onChompKeep);
        if (contentComment)
          body += stringifyComment.lineComment(body, "", commentString(contentComment));
        if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") {
          lines[lines.length - 1] = `--- ${body}`;
        } else
          lines.push(body);
      } else {
        lines.push(stringify.stringify(doc.contents, ctx));
      }
      if (doc.directives?.docEnd) {
        if (doc.comment) {
          const cs = commentString(doc.comment);
          if (cs.includes("\n")) {
            lines.push("...");
            lines.push(stringifyComment.indentComment(cs, ""));
          } else {
            lines.push(`... ${cs}`);
          }
        } else {
          lines.push("...");
        }
      } else {
        let dc = doc.comment;
        if (dc && chompKeep)
          dc = dc.replace(/^\n+/, "");
        if (dc) {
          if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "")
            lines.push("");
          lines.push(stringifyComment.indentComment(commentString(dc), ""));
        }
      }
      return lines.join("\n") + "\n";
    }
    exports.stringifyDocument = stringifyDocument;
  }
});

// node_modules/yaml/dist/doc/Document.js
var require_Document = __commonJS({
  "node_modules/yaml/dist/doc/Document.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var Collection = require_Collection();
    var identity2 = require_identity();
    var Pair = require_Pair();
    var toJS = require_toJS();
    var Schema = require_Schema();
    var stringifyDocument = require_stringifyDocument();
    var anchors = require_anchors();
    var applyReviver = require_applyReviver();
    var createNode = require_createNode();
    var directives = require_directives();
    var Document = class _Document {
      constructor(value, replacer, options) {
        this.commentBefore = null;
        this.comment = null;
        this.errors = [];
        this.warnings = [];
        Object.defineProperty(this, identity2.NODE_TYPE, { value: identity2.DOC });
        let _replacer = null;
        if (typeof replacer === "function" || Array.isArray(replacer)) {
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const opt = Object.assign({
          intAsBigInt: false,
          keepSourceTokens: false,
          logLevel: "warn",
          prettyErrors: true,
          strict: true,
          stringKeys: false,
          uniqueKeys: true,
          version: "1.2"
        }, options);
        this.options = opt;
        let { version } = opt;
        if (options?._directives) {
          this.directives = options._directives.atDocument();
          if (this.directives.yaml.explicit)
            version = this.directives.yaml.version;
        } else
          this.directives = new directives.Directives({ version });
        this.setSchema(version, options);
        this.contents = value === void 0 ? null : this.createNode(value, _replacer, options);
      }
      /**
       * Create a deep copy of this Document and its contents.
       *
       * Custom Node values that inherit from `Object` still refer to their original instances.
       */
      clone() {
        const copy = Object.create(_Document.prototype, {
          [identity2.NODE_TYPE]: { value: identity2.DOC }
        });
        copy.commentBefore = this.commentBefore;
        copy.comment = this.comment;
        copy.errors = this.errors.slice();
        copy.warnings = this.warnings.slice();
        copy.options = Object.assign({}, this.options);
        if (this.directives)
          copy.directives = this.directives.clone();
        copy.schema = this.schema.clone();
        copy.contents = identity2.isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** Adds a value to the document. */
      add(value) {
        if (assertCollection(this.contents))
          this.contents.add(value);
      }
      /** Adds a value to the document. */
      addIn(path, value) {
        if (assertCollection(this.contents))
          this.contents.addIn(path, value);
      }
      /**
       * Create a new `Alias` node, ensuring that the target `node` has the required anchor.
       *
       * If `node` already has an anchor, `name` is ignored.
       * Otherwise, the `node.anchor` value will be set to `name`,
       * or if an anchor with that name is already present in the document,
       * `name` will be used as a prefix for a new unique anchor.
       * If `name` is undefined, the generated anchor will use 'a' as a prefix.
       */
      createAlias(node, name) {
        if (!node.anchor) {
          const prev = anchors.anchorNames(this);
          node.anchor = // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          !name || prev.has(name) ? anchors.findNewAnchor(name || "a", prev) : name;
        }
        return new Alias.Alias(node.anchor);
      }
      createNode(value, replacer, options) {
        let _replacer = void 0;
        if (typeof replacer === "function") {
          value = replacer.call({ "": value }, "", value);
          _replacer = replacer;
        } else if (Array.isArray(replacer)) {
          const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
          const asStr = replacer.filter(keyToStr).map(String);
          if (asStr.length > 0)
            replacer = replacer.concat(asStr);
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options ?? {};
        const { onAnchor, setAnchors, sourceObjects } = anchors.createNodeAnchors(
          this,
          // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          anchorPrefix || "a"
        );
        const ctx = {
          aliasDuplicateObjects: aliasDuplicateObjects ?? true,
          keepUndefined: keepUndefined ?? false,
          onAnchor,
          onTagObj,
          replacer: _replacer,
          schema: this.schema,
          sourceObjects
        };
        const node = createNode.createNode(value, tag, ctx);
        if (flow && identity2.isCollection(node))
          node.flow = true;
        setAnchors();
        return node;
      }
      /**
       * Convert a key and a value into a `Pair` using the current schema,
       * recursively wrapping all values as `Scalar` or `Collection` nodes.
       */
      createPair(key, value, options = {}) {
        const k = this.createNode(key, null, options);
        const v = this.createNode(value, null, options);
        return new Pair.Pair(k, v);
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        return assertCollection(this.contents) ? this.contents.delete(key) : false;
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        if (Collection.isEmptyPath(path)) {
          if (this.contents == null)
            return false;
          this.contents = null;
          return true;
        }
        return assertCollection(this.contents) ? this.contents.deleteIn(path) : false;
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      get(key, keepScalar) {
        return identity2.isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
      }
      /**
       * Returns item at `path`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        if (Collection.isEmptyPath(path))
          return !keepScalar && identity2.isScalar(this.contents) ? this.contents.value : this.contents;
        return identity2.isCollection(this.contents) ? this.contents.getIn(path, keepScalar) : void 0;
      }
      /**
       * Checks if the document includes a value with the key `key`.
       */
      has(key) {
        return identity2.isCollection(this.contents) ? this.contents.has(key) : false;
      }
      /**
       * Checks if the document includes a value at `path`.
       */
      hasIn(path) {
        if (Collection.isEmptyPath(path))
          return this.contents !== void 0;
        return identity2.isCollection(this.contents) ? this.contents.hasIn(path) : false;
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      set(key, value) {
        if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, [key], value);
        } else if (assertCollection(this.contents)) {
          this.contents.set(key, value);
        }
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        if (Collection.isEmptyPath(path)) {
          this.contents = value;
        } else if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, Array.from(path), value);
        } else if (assertCollection(this.contents)) {
          this.contents.setIn(path, value);
        }
      }
      /**
       * Change the YAML version and schema used by the document.
       * A `null` version disables support for directives, explicit tags, anchors, and aliases.
       * It also requires the `schema` option to be given as a `Schema` instance value.
       *
       * Overrides all previously set schema options.
       */
      setSchema(version, options = {}) {
        if (typeof version === "number")
          version = String(version);
        let opt;
        switch (version) {
          case "1.1":
            if (this.directives)
              this.directives.yaml.version = "1.1";
            else
              this.directives = new directives.Directives({ version: "1.1" });
            opt = { resolveKnownTags: false, schema: "yaml-1.1" };
            break;
          case "1.2":
          case "next":
            if (this.directives)
              this.directives.yaml.version = version;
            else
              this.directives = new directives.Directives({ version });
            opt = { resolveKnownTags: true, schema: "core" };
            break;
          case null:
            if (this.directives)
              delete this.directives;
            opt = null;
            break;
          default: {
            const sv = JSON.stringify(version);
            throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
          }
        }
        if (options.schema instanceof Object)
          this.schema = options.schema;
        else if (opt)
          this.schema = new Schema.Schema(Object.assign(opt, options));
        else
          throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
      }
      // json & jsonArg are only used from toJSON()
      toJS({ json, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc: this,
          keep: !json,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this.contents, jsonArg ?? "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
      /**
       * A JSON representation of the document `contents`.
       *
       * @param jsonArg Used by `JSON.stringify` to indicate the array index or
       *   property name.
       */
      toJSON(jsonArg, onAnchor) {
        return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
      }
      /** A YAML representation of the document. */
      toString(options = {}) {
        if (this.errors.length > 0)
          throw new Error("Document with errors cannot be stringified");
        if ("indent" in options && (!Number.isInteger(options.indent) || Number(options.indent) <= 0)) {
          const s = JSON.stringify(options.indent);
          throw new Error(`"indent" option must be a positive integer, not ${s}`);
        }
        return stringifyDocument.stringifyDocument(this, options);
      }
    };
    function assertCollection(contents) {
      if (identity2.isCollection(contents))
        return true;
      throw new Error("Expected a YAML collection as document contents");
    }
    exports.Document = Document;
  }
});

// node_modules/yaml/dist/errors.js
var require_errors = __commonJS({
  "node_modules/yaml/dist/errors.js"(exports) {
    "use strict";
    var YAMLError = class extends Error {
      constructor(name, pos, code, message) {
        super();
        this.name = name;
        this.code = code;
        this.message = message;
        this.pos = pos;
      }
    };
    var YAMLParseError = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLParseError", pos, code, message);
      }
    };
    var YAMLWarning = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLWarning", pos, code, message);
      }
    };
    var prettifyError = (src, lc) => (error) => {
      if (error.pos[0] === -1)
        return;
      error.linePos = error.pos.map((pos) => lc.linePos(pos));
      const { line, col } = error.linePos[0];
      error.message += ` at line ${line}, column ${col}`;
      let ci = col - 1;
      let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
      if (ci >= 60 && lineStr.length > 80) {
        const trimStart = Math.min(ci - 39, lineStr.length - 79);
        lineStr = "\u2026" + lineStr.substring(trimStart);
        ci -= trimStart - 1;
      }
      if (lineStr.length > 80)
        lineStr = lineStr.substring(0, 79) + "\u2026";
      if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
        let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
        if (prev.length > 80)
          prev = prev.substring(0, 79) + "\u2026\n";
        lineStr = prev + lineStr;
      }
      if (/[^ ]/.test(lineStr)) {
        let count = 1;
        const end = error.linePos[1];
        if (end?.line === line && end.col > col) {
          count = Math.max(1, Math.min(end.col - col, 80 - ci));
        }
        const pointer = " ".repeat(ci) + "^".repeat(count);
        error.message += `:

${lineStr}
${pointer}
`;
      }
    };
    exports.YAMLError = YAMLError;
    exports.YAMLParseError = YAMLParseError;
    exports.YAMLWarning = YAMLWarning;
    exports.prettifyError = prettifyError;
  }
});

// node_modules/yaml/dist/compose/resolve-props.js
var require_resolve_props = __commonJS({
  "node_modules/yaml/dist/compose/resolve-props.js"(exports) {
    "use strict";
    function resolveProps(tokens, { flow, indicator, next, offset, onError, parentIndent, startOnNewline }) {
      let spaceBefore = false;
      let atNewline = startOnNewline;
      let hasSpace = startOnNewline;
      let comment = "";
      let commentSep = "";
      let hasNewline = false;
      let reqSpace = false;
      let tab = null;
      let anchor = null;
      let tag = null;
      let newlineAfterProp = null;
      let comma = null;
      let found = null;
      let start = null;
      for (const token of tokens) {
        if (reqSpace) {
          if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
            onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
          reqSpace = false;
        }
        if (tab) {
          if (atNewline && token.type !== "comment" && token.type !== "newline") {
            onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
          }
          tab = null;
        }
        switch (token.type) {
          case "space":
            if (!flow && (indicator !== "doc-start" || next?.type !== "flow-collection") && token.source.includes("	")) {
              tab = token;
            }
            hasSpace = true;
            break;
          case "comment": {
            if (!hasSpace)
              onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
            const cb = token.source.substring(1) || " ";
            if (!comment)
              comment = cb;
            else
              comment += commentSep + cb;
            commentSep = "";
            atNewline = false;
            break;
          }
          case "newline":
            if (atNewline) {
              if (comment)
                comment += token.source;
              else if (!found || indicator !== "seq-item-ind")
                spaceBefore = true;
            } else
              commentSep += token.source;
            atNewline = true;
            hasNewline = true;
            if (anchor || tag)
              newlineAfterProp = token;
            hasSpace = true;
            break;
          case "anchor":
            if (anchor)
              onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
            if (token.source.endsWith(":"))
              onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
            anchor = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          case "tag": {
            if (tag)
              onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
            tag = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          }
          case indicator:
            if (anchor || tag)
              onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
            if (found)
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
            found = token;
            atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
            hasSpace = false;
            break;
          case "comma":
            if (flow) {
              if (comma)
                onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
              comma = token;
              atNewline = false;
              hasSpace = false;
              break;
            }
          // else fallthrough
          default:
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
            atNewline = false;
            hasSpace = false;
        }
      }
      const last = tokens[tokens.length - 1];
      const end = last ? last.offset + last.source.length : offset;
      if (reqSpace && next && next.type !== "space" && next.type !== "newline" && next.type !== "comma" && (next.type !== "scalar" || next.source !== "")) {
        onError(next.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
      }
      if (tab && (atNewline && tab.indent <= parentIndent || next?.type === "block-map" || next?.type === "block-seq"))
        onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
      return {
        comma,
        found,
        spaceBefore,
        comment,
        hasNewline,
        anchor,
        tag,
        newlineAfterProp,
        end,
        start: start ?? end
      };
    }
    exports.resolveProps = resolveProps;
  }
});

// node_modules/yaml/dist/compose/util-contains-newline.js
var require_util_contains_newline = __commonJS({
  "node_modules/yaml/dist/compose/util-contains-newline.js"(exports) {
    "use strict";
    function containsNewline(key) {
      if (!key)
        return null;
      switch (key.type) {
        case "alias":
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          if (key.source.includes("\n"))
            return true;
          if (key.end) {
            for (const st of key.end)
              if (st.type === "newline")
                return true;
          }
          return false;
        case "flow-collection":
          for (const it of key.items) {
            for (const st of it.start)
              if (st.type === "newline")
                return true;
            if (it.sep) {
              for (const st of it.sep)
                if (st.type === "newline")
                  return true;
            }
            if (containsNewline(it.key) || containsNewline(it.value))
              return true;
          }
          return false;
        default:
          return true;
      }
    }
    exports.containsNewline = containsNewline;
  }
});

// node_modules/yaml/dist/compose/util-flow-indent-check.js
var require_util_flow_indent_check = __commonJS({
  "node_modules/yaml/dist/compose/util-flow-indent-check.js"(exports) {
    "use strict";
    var utilContainsNewline = require_util_contains_newline();
    function flowIndentCheck(indent, fc, onError) {
      if (fc?.type === "flow-collection") {
        const end = fc.end[0];
        if (end.indent === indent && (end.source === "]" || end.source === "}") && utilContainsNewline.containsNewline(fc)) {
          const msg = "Flow end indicator should be more indented than parent";
          onError(end, "BAD_INDENT", msg, true);
        }
      }
    }
    exports.flowIndentCheck = flowIndentCheck;
  }
});

// node_modules/yaml/dist/compose/util-map-includes.js
var require_util_map_includes = __commonJS({
  "node_modules/yaml/dist/compose/util-map-includes.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    function mapIncludes(ctx, items, search) {
      const { uniqueKeys } = ctx.options;
      if (uniqueKeys === false)
        return false;
      const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || identity2.isScalar(a) && identity2.isScalar(b) && a.value === b.value;
      return items.some((pair) => isEqual(pair.key, search));
    }
    exports.mapIncludes = mapIncludes;
  }
});

// node_modules/yaml/dist/compose/resolve-block-map.js
var require_resolve_block_map = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-map.js"(exports) {
    "use strict";
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    var utilMapIncludes = require_util_map_includes();
    var startColMsg = "All mapping items must start at the same column";
    function resolveBlockMap({ composeNode, composeEmptyNode }, ctx, bm, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLMap.YAMLMap;
      const map = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      let offset = bm.offset;
      let commentEnd = null;
      for (const collItem of bm.items) {
        const { start, key, sep: sep2, value } = collItem;
        const keyProps = resolveProps.resolveProps(start, {
          indicator: "explicit-key-ind",
          next: key ?? sep2?.[0],
          offset,
          onError,
          parentIndent: bm.indent,
          startOnNewline: true
        });
        const implicitKey = !keyProps.found;
        if (implicitKey) {
          if (key) {
            if (key.type === "block-seq")
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
            else if ("indent" in key && key.indent !== bm.indent)
              onError(offset, "BAD_INDENT", startColMsg);
          }
          if (!keyProps.anchor && !keyProps.tag && !sep2) {
            commentEnd = keyProps.end;
            if (keyProps.comment) {
              if (map.comment)
                map.comment += "\n" + keyProps.comment;
              else
                map.comment = keyProps.comment;
            }
            continue;
          }
          if (keyProps.newlineAfterProp || utilContainsNewline.containsNewline(key)) {
            onError(key ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
          }
        } else if (keyProps.found?.indent !== bm.indent) {
          onError(offset, "BAD_INDENT", startColMsg);
        }
        ctx.atKey = true;
        const keyStart = keyProps.end;
        const keyNode = key ? composeNode(ctx, key, keyProps, onError) : composeEmptyNode(ctx, keyStart, start, null, keyProps, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bm.indent, key, onError);
        ctx.atKey = false;
        if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
          onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
        const valueProps = resolveProps.resolveProps(sep2 ?? [], {
          indicator: "map-value-ind",
          next: value,
          offset: keyNode.range[2],
          onError,
          parentIndent: bm.indent,
          startOnNewline: !key || key.type === "block-scalar"
        });
        offset = valueProps.end;
        if (valueProps.found) {
          if (implicitKey) {
            if (value?.type === "block-map" && !valueProps.hasNewline)
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
            if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024)
              onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : composeEmptyNode(ctx, offset, sep2, null, valueProps, onError);
          if (ctx.schema.compat)
            utilFlowIndentCheck.flowIndentCheck(bm.indent, value, onError);
          offset = valueNode.range[2];
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        } else {
          if (implicitKey)
            onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
          if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        }
      }
      if (commentEnd && commentEnd < offset)
        onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
      map.range = [bm.offset, offset, commentEnd ?? offset];
      return map;
    }
    exports.resolveBlockMap = resolveBlockMap;
  }
});

// node_modules/yaml/dist/compose/resolve-block-seq.js
var require_resolve_block_seq = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-seq.js"(exports) {
    "use strict";
    var YAMLSeq = require_YAMLSeq();
    var resolveProps = require_resolve_props();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    function resolveBlockSeq({ composeNode, composeEmptyNode }, ctx, bs, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLSeq.YAMLSeq;
      const seq = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = bs.offset;
      let commentEnd = null;
      for (const { start, value } of bs.items) {
        const props = resolveProps.resolveProps(start, {
          indicator: "seq-item-ind",
          next: value,
          offset,
          onError,
          parentIndent: bs.indent,
          startOnNewline: true
        });
        if (!props.found) {
          if (props.anchor || props.tag || value) {
            if (value?.type === "block-seq")
              onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
            else
              onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
          } else {
            commentEnd = props.end;
            if (props.comment)
              seq.comment = props.comment;
            continue;
          }
        }
        const node = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bs.indent, value, onError);
        offset = node.range[2];
        seq.items.push(node);
      }
      seq.range = [bs.offset, offset, commentEnd ?? offset];
      return seq;
    }
    exports.resolveBlockSeq = resolveBlockSeq;
  }
});

// node_modules/yaml/dist/compose/resolve-end.js
var require_resolve_end = __commonJS({
  "node_modules/yaml/dist/compose/resolve-end.js"(exports) {
    "use strict";
    function resolveEnd(end, offset, reqSpace, onError) {
      let comment = "";
      if (end) {
        let hasSpace = false;
        let sep2 = "";
        for (const token of end) {
          const { source, type } = token;
          switch (type) {
            case "space":
              hasSpace = true;
              break;
            case "comment": {
              if (reqSpace && !hasSpace)
                onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
              const cb = source.substring(1) || " ";
              if (!comment)
                comment = cb;
              else
                comment += sep2 + cb;
              sep2 = "";
              break;
            }
            case "newline":
              if (comment)
                sep2 += source;
              hasSpace = true;
              break;
            default:
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
          }
          offset += source.length;
        }
      }
      return { comment, offset };
    }
    exports.resolveEnd = resolveEnd;
  }
});

// node_modules/yaml/dist/compose/resolve-flow-collection.js
var require_resolve_flow_collection = __commonJS({
  "node_modules/yaml/dist/compose/resolve-flow-collection.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilMapIncludes = require_util_map_includes();
    var blockMsg = "Block collections are not allowed within flow collections";
    var isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
    function resolveFlowCollection({ composeNode, composeEmptyNode }, ctx, fc, onError, tag) {
      const isMap = fc.start.source === "{";
      const fcName = isMap ? "flow map" : "flow sequence";
      const NodeClass = tag?.nodeClass ?? (isMap ? YAMLMap.YAMLMap : YAMLSeq.YAMLSeq);
      const coll = new NodeClass(ctx.schema);
      coll.flow = true;
      const atRoot = ctx.atRoot;
      if (atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = fc.offset + fc.start.source.length;
      for (let i = 0; i < fc.items.length; ++i) {
        const collItem = fc.items[i];
        const { start, key, sep: sep2, value } = collItem;
        const props = resolveProps.resolveProps(start, {
          flow: fcName,
          indicator: "explicit-key-ind",
          next: key ?? sep2?.[0],
          offset,
          onError,
          parentIndent: fc.indent,
          startOnNewline: false
        });
        if (!props.found) {
          if (!props.anchor && !props.tag && !sep2 && !value) {
            if (i === 0 && props.comma)
              onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
            else if (i < fc.items.length - 1)
              onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
            if (props.comment) {
              if (coll.comment)
                coll.comment += "\n" + props.comment;
              else
                coll.comment = props.comment;
            }
            offset = props.end;
            continue;
          }
          if (!isMap && ctx.options.strict && utilContainsNewline.containsNewline(key))
            onError(
              key,
              // checked by containsNewline()
              "MULTILINE_IMPLICIT_KEY",
              "Implicit keys of flow sequence pairs need to be on a single line"
            );
        }
        if (i === 0) {
          if (props.comma)
            onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
        } else {
          if (!props.comma)
            onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
          if (props.comment) {
            let prevItemComment = "";
            loop: for (const st of start) {
              switch (st.type) {
                case "comma":
                case "space":
                  break;
                case "comment":
                  prevItemComment = st.source.substring(1);
                  break loop;
                default:
                  break loop;
              }
            }
            if (prevItemComment) {
              let prev = coll.items[coll.items.length - 1];
              if (identity2.isPair(prev))
                prev = prev.value ?? prev.key;
              if (prev.comment)
                prev.comment += "\n" + prevItemComment;
              else
                prev.comment = prevItemComment;
              props.comment = props.comment.substring(prevItemComment.length + 1);
            }
          }
        }
        if (!isMap && !sep2 && !props.found) {
          const valueNode = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, sep2, null, props, onError);
          coll.items.push(valueNode);
          offset = valueNode.range[2];
          if (isBlock(value))
            onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
        } else {
          ctx.atKey = true;
          const keyStart = props.end;
          const keyNode = key ? composeNode(ctx, key, props, onError) : composeEmptyNode(ctx, keyStart, start, null, props, onError);
          if (isBlock(key))
            onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
          ctx.atKey = false;
          const valueProps = resolveProps.resolveProps(sep2 ?? [], {
            flow: fcName,
            indicator: "map-value-ind",
            next: value,
            offset: keyNode.range[2],
            onError,
            parentIndent: fc.indent,
            startOnNewline: false
          });
          if (valueProps.found) {
            if (!isMap && !props.found && ctx.options.strict) {
              if (sep2)
                for (const st of sep2) {
                  if (st === valueProps.found)
                    break;
                  if (st.type === "newline") {
                    onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                    break;
                  }
                }
              if (props.start < valueProps.found.offset - 1024)
                onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
            }
          } else if (value) {
            if ("source" in value && value.source?.[0] === ":")
              onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
            else
              onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode(ctx, valueProps.end, sep2, null, valueProps, onError) : null;
          if (valueNode) {
            if (isBlock(value))
              onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
          } else if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          if (isMap) {
            const map = coll;
            if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
              onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
            map.items.push(pair);
          } else {
            const map = new YAMLMap.YAMLMap(ctx.schema);
            map.flow = true;
            map.items.push(pair);
            const endRange = (valueNode ?? keyNode).range;
            map.range = [keyNode.range[0], endRange[1], endRange[2]];
            coll.items.push(map);
          }
          offset = valueNode ? valueNode.range[2] : valueProps.end;
        }
      }
      const expectedEnd = isMap ? "}" : "]";
      const [ce, ...ee] = fc.end;
      let cePos = offset;
      if (ce?.source === expectedEnd)
        cePos = ce.offset + ce.source.length;
      else {
        const name = fcName[0].toUpperCase() + fcName.substring(1);
        const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
        onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
        if (ce && ce.source.length !== 1)
          ee.unshift(ce);
      }
      if (ee.length > 0) {
        const end = resolveEnd.resolveEnd(ee, cePos, ctx.options.strict, onError);
        if (end.comment) {
          if (coll.comment)
            coll.comment += "\n" + end.comment;
          else
            coll.comment = end.comment;
        }
        coll.range = [fc.offset, cePos, end.offset];
      } else {
        coll.range = [fc.offset, cePos, cePos];
      }
      return coll;
    }
    exports.resolveFlowCollection = resolveFlowCollection;
  }
});

// node_modules/yaml/dist/compose/compose-collection.js
var require_compose_collection = __commonJS({
  "node_modules/yaml/dist/compose/compose-collection.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveBlockMap = require_resolve_block_map();
    var resolveBlockSeq = require_resolve_block_seq();
    var resolveFlowCollection = require_resolve_flow_collection();
    function resolveCollection(CN, ctx, token, onError, tagName, tag) {
      const coll = token.type === "block-map" ? resolveBlockMap.resolveBlockMap(CN, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq.resolveBlockSeq(CN, ctx, token, onError, tag) : resolveFlowCollection.resolveFlowCollection(CN, ctx, token, onError, tag);
      const Coll = coll.constructor;
      if (tagName === "!" || tagName === Coll.tagName) {
        coll.tag = Coll.tagName;
        return coll;
      }
      if (tagName)
        coll.tag = tagName;
      return coll;
    }
    function composeCollection(CN, ctx, token, props, onError) {
      const tagToken = props.tag;
      const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
      if (token.type === "block-seq") {
        const { anchor, newlineAfterProp: nl } = props;
        const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
        if (lastProp && (!nl || nl.offset < lastProp.offset)) {
          const message = "Missing newline after block sequence props";
          onError(lastProp, "MISSING_CHAR", message);
        }
      }
      const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
      if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap.YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.YAMLSeq.tagName && expType === "seq") {
        return resolveCollection(CN, ctx, token, onError, tagName);
      }
      let tag = ctx.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
      if (!tag) {
        const kt = ctx.schema.knownTags[tagName];
        if (kt?.collection === expType) {
          ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
          tag = kt;
        } else {
          if (kt) {
            onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
          } else {
            onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
          }
          return resolveCollection(CN, ctx, token, onError, tagName);
        }
      }
      const coll = resolveCollection(CN, ctx, token, onError, tagName, tag);
      const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
      const node = identity2.isNode(res) ? res : new Scalar.Scalar(res);
      node.range = coll.range;
      node.tag = tagName;
      if (tag?.format)
        node.format = tag.format;
      return node;
    }
    exports.composeCollection = composeCollection;
  }
});

// node_modules/yaml/dist/compose/resolve-block-scalar.js
var require_resolve_block_scalar = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function resolveBlockScalar(ctx, scalar, onError) {
      const start = scalar.offset;
      const header = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
      if (!header)
        return { value: "", type: null, comment: "", range: [start, start, start] };
      const type = header.mode === ">" ? Scalar.Scalar.BLOCK_FOLDED : Scalar.Scalar.BLOCK_LITERAL;
      const lines = scalar.source ? splitLines(scalar.source) : [];
      let chompStart = lines.length;
      for (let i = lines.length - 1; i >= 0; --i) {
        const content = lines[i][1];
        if (content === "" || content === "\r")
          chompStart = i;
        else
          break;
      }
      if (chompStart === 0) {
        const value2 = header.chomp === "+" && lines.length > 0 ? "\n".repeat(Math.max(1, lines.length - 1)) : "";
        let end2 = start + header.length;
        if (scalar.source)
          end2 += scalar.source.length;
        return { value: value2, type, comment: header.comment, range: [start, end2, end2] };
      }
      let trimIndent = scalar.indent + header.indent;
      let offset = scalar.offset + header.length;
      let contentStart = 0;
      for (let i = 0; i < chompStart; ++i) {
        const [indent, content] = lines[i];
        if (content === "" || content === "\r") {
          if (header.indent === 0 && indent.length > trimIndent)
            trimIndent = indent.length;
        } else {
          if (indent.length < trimIndent) {
            const message = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
            onError(offset + indent.length, "MISSING_CHAR", message);
          }
          if (header.indent === 0)
            trimIndent = indent.length;
          contentStart = i;
          if (trimIndent === 0 && !ctx.atRoot) {
            const message = "Block scalar values in collections must be indented";
            onError(offset, "BAD_INDENT", message);
          }
          break;
        }
        offset += indent.length + content.length + 1;
      }
      for (let i = lines.length - 1; i >= chompStart; --i) {
        if (lines[i][0].length > trimIndent)
          chompStart = i + 1;
      }
      let value = "";
      let sep2 = "";
      let prevMoreIndented = false;
      for (let i = 0; i < contentStart; ++i)
        value += lines[i][0].slice(trimIndent) + "\n";
      for (let i = contentStart; i < chompStart; ++i) {
        let [indent, content] = lines[i];
        offset += indent.length + content.length + 1;
        const crlf = content[content.length - 1] === "\r";
        if (crlf)
          content = content.slice(0, -1);
        if (content && indent.length < trimIndent) {
          const src = header.indent ? "explicit indentation indicator" : "first line";
          const message = `Block scalar lines must not be less indented than their ${src}`;
          onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message);
          indent = "";
        }
        if (type === Scalar.Scalar.BLOCK_LITERAL) {
          value += sep2 + indent.slice(trimIndent) + content;
          sep2 = "\n";
        } else if (indent.length > trimIndent || content[0] === "	") {
          if (sep2 === " ")
            sep2 = "\n";
          else if (!prevMoreIndented && sep2 === "\n")
            sep2 = "\n\n";
          value += sep2 + indent.slice(trimIndent) + content;
          sep2 = "\n";
          prevMoreIndented = true;
        } else if (content === "") {
          if (sep2 === "\n")
            value += "\n";
          else
            sep2 = "\n";
        } else {
          value += sep2 + content;
          sep2 = " ";
          prevMoreIndented = false;
        }
      }
      switch (header.chomp) {
        case "-":
          break;
        case "+":
          for (let i = chompStart; i < lines.length; ++i)
            value += "\n" + lines[i][0].slice(trimIndent);
          if (value[value.length - 1] !== "\n")
            value += "\n";
          break;
        default:
          value += "\n";
      }
      const end = start + header.length + scalar.source.length;
      return { value, type, comment: header.comment, range: [start, end, end] };
    }
    function parseBlockScalarHeader({ offset, props }, strict, onError) {
      if (props[0].type !== "block-scalar-header") {
        onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
        return null;
      }
      const { source } = props[0];
      const mode = source[0];
      let indent = 0;
      let chomp = "";
      let error = -1;
      for (let i = 1; i < source.length; ++i) {
        const ch = source[i];
        if (!chomp && (ch === "-" || ch === "+"))
          chomp = ch;
        else {
          const n = Number(ch);
          if (!indent && n)
            indent = n;
          else if (error === -1)
            error = offset + i;
        }
      }
      if (error !== -1)
        onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
      let hasSpace = false;
      let comment = "";
      let length = source.length;
      for (let i = 1; i < props.length; ++i) {
        const token = props[i];
        switch (token.type) {
          case "space":
            hasSpace = true;
          // fallthrough
          case "newline":
            length += token.source.length;
            break;
          case "comment":
            if (strict && !hasSpace) {
              const message = "Comments must be separated from other tokens by white space characters";
              onError(token, "MISSING_CHAR", message);
            }
            length += token.source.length;
            comment = token.source.substring(1);
            break;
          case "error":
            onError(token, "UNEXPECTED_TOKEN", token.message);
            length += token.source.length;
            break;
          /* istanbul ignore next should not happen */
          default: {
            const message = `Unexpected token in block scalar header: ${token.type}`;
            onError(token, "UNEXPECTED_TOKEN", message);
            const ts = token.source;
            if (ts && typeof ts === "string")
              length += ts.length;
          }
        }
      }
      return { mode, indent, chomp, comment, length };
    }
    function splitLines(source) {
      const split = source.split(/\n( *)/);
      const first = split[0];
      const m = first.match(/^( *)/);
      const line0 = m?.[1] ? [m[1], first.slice(m[1].length)] : ["", first];
      const lines = [line0];
      for (let i = 1; i < split.length; i += 2)
        lines.push([split[i], split[i + 1]]);
      return lines;
    }
    exports.resolveBlockScalar = resolveBlockScalar;
  }
});

// node_modules/yaml/dist/compose/resolve-flow-scalar.js
var require_resolve_flow_scalar = __commonJS({
  "node_modules/yaml/dist/compose/resolve-flow-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var resolveEnd = require_resolve_end();
    function resolveFlowScalar(scalar, strict, onError) {
      const { offset, type, source, end } = scalar;
      let _type;
      let value;
      const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
      switch (type) {
        case "scalar":
          _type = Scalar.Scalar.PLAIN;
          value = plainValue(source, _onError);
          break;
        case "single-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_SINGLE;
          value = singleQuotedValue(source, _onError);
          break;
        case "double-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_DOUBLE;
          value = doubleQuotedValue(source, _onError);
          break;
        /* istanbul ignore next should not happen */
        default:
          onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
          return {
            value: "",
            type: null,
            comment: "",
            range: [offset, offset + source.length, offset + source.length]
          };
      }
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, strict, onError);
      return {
        value,
        type: _type,
        comment: re.comment,
        range: [offset, valueEnd, re.offset]
      };
    }
    function plainValue(source, onError) {
      let badChar = "";
      switch (source[0]) {
        /* istanbul ignore next should not happen */
        case "	":
          badChar = "a tab character";
          break;
        case ",":
          badChar = "flow indicator character ,";
          break;
        case "%":
          badChar = "directive indicator character %";
          break;
        case "|":
        case ">": {
          badChar = `block scalar indicator ${source[0]}`;
          break;
        }
        case "@":
        case "`": {
          badChar = `reserved character ${source[0]}`;
          break;
        }
      }
      if (badChar)
        onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
      return unfoldLines(source);
    }
    function singleQuotedValue(source, onError) {
      if (source[source.length - 1] !== "'" || source.length === 1)
        onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
      return unfoldLines(source.slice(1, -1)).replace(/''/g, "'");
    }
    function unfoldLines(source) {
      const line = /(.*?)\r?\n/sy;
      let match = line.exec(source);
      if (!match)
        return source;
      let trimEnd, trimBoth;
      try {
        trimEnd = new RegExp("(?<![ 	])[ 	]+$");
        trimBoth = new RegExp("^[ 	]+|(?<![ 	])[ 	]+$", "g");
      } catch {
        trimEnd = /[ \t]+$/;
        trimBoth = /^[ \t]+|[ \t]+$/g;
      }
      let res = match[1].replace(trimEnd, "");
      let sep2 = " ";
      let pos = line.lastIndex;
      while (match = line.exec(source)) {
        const lm = match[1].replace(trimBoth, "");
        if (lm === "") {
          if (sep2 === "\n")
            res += sep2;
          else
            sep2 = "\n";
        } else {
          res += sep2 + lm;
          sep2 = " ";
        }
        pos = line.lastIndex;
      }
      const last = /[ \t]*(.*)/sy;
      last.lastIndex = pos;
      match = last.exec(source);
      return res + sep2 + (match?.[1] ?? "");
    }
    function doubleQuotedValue(source, onError) {
      let res = "";
      for (let i = 1; i < source.length - 1; ++i) {
        const ch = source[i];
        if (ch === "\r" && source[i + 1] === "\n")
          continue;
        if (ch === "\n") {
          const { fold, offset } = foldNewline(source, i);
          res += fold;
          i = offset;
        } else if (ch === "\\") {
          let next = source[++i];
          const cc = escapeCodes[next];
          if (cc)
            res += cc;
          else if (next === "\n") {
            next = source[i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "\r" && source[i + 1] === "\n") {
            next = source[++i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "x" || next === "u" || next === "U") {
            const length = next === "x" ? 2 : next === "u" ? 4 : 8;
            res += parseCharCode(source, i + 1, length, onError);
            i += length;
          } else {
            const raw = source.substr(i - 1, 2);
            onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
            res += raw;
          }
        } else if (ch === " " || ch === "	") {
          const wsStart = i;
          let next = source[i + 1];
          while (next === " " || next === "	")
            next = source[++i + 1];
          if (next !== "\n" && !(next === "\r" && source[i + 2] === "\n"))
            res += i > wsStart ? source.slice(wsStart, i + 1) : ch;
        } else {
          res += ch;
        }
      }
      if (source[source.length - 1] !== '"' || source.length === 1)
        onError(source.length, "MISSING_CHAR", 'Missing closing "quote');
      return res;
    }
    function foldNewline(source, offset) {
      let fold = "";
      let ch = source[offset + 1];
      while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
        if (ch === "\r" && source[offset + 2] !== "\n")
          break;
        if (ch === "\n")
          fold += "\n";
        offset += 1;
        ch = source[offset + 1];
      }
      if (!fold)
        fold = " ";
      return { fold, offset };
    }
    var escapeCodes = {
      "0": "\0",
      // null character
      a: "\x07",
      // bell character
      b: "\b",
      // backspace
      e: "\x1B",
      // escape character
      f: "\f",
      // form feed
      n: "\n",
      // line feed
      r: "\r",
      // carriage return
      t: "	",
      // horizontal tab
      v: "\v",
      // vertical tab
      N: "\x85",
      // Unicode next line
      _: "\xA0",
      // Unicode non-breaking space
      L: "\u2028",
      // Unicode line separator
      P: "\u2029",
      // Unicode paragraph separator
      " ": " ",
      '"': '"',
      "/": "/",
      "\\": "\\",
      "	": "	"
    };
    function parseCharCode(source, offset, length, onError) {
      const cc = source.substr(offset, length);
      const ok = cc.length === length && /^[0-9a-fA-F]+$/.test(cc);
      const code = ok ? parseInt(cc, 16) : NaN;
      try {
        return String.fromCodePoint(code);
      } catch {
        const raw = source.substr(offset - 2, length + 2);
        onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
        return raw;
      }
    }
    exports.resolveFlowScalar = resolveFlowScalar;
  }
});

// node_modules/yaml/dist/compose/compose-scalar.js
var require_compose_scalar = __commonJS({
  "node_modules/yaml/dist/compose/compose-scalar.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Scalar = require_Scalar();
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    function composeScalar(ctx, token, tagToken, onError) {
      const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar.resolveBlockScalar(ctx, token, onError) : resolveFlowScalar.resolveFlowScalar(token, ctx.options.strict, onError);
      const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
      let tag;
      if (ctx.options.stringKeys && ctx.atKey) {
        tag = ctx.schema[identity2.SCALAR];
      } else if (tagName)
        tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
      else if (token.type === "scalar")
        tag = findScalarTagByTest(ctx, value, token, onError);
      else
        tag = ctx.schema[identity2.SCALAR];
      let scalar;
      try {
        const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
        scalar = identity2.isScalar(res) ? res : new Scalar.Scalar(res);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
        scalar = new Scalar.Scalar(value);
      }
      scalar.range = range;
      scalar.source = value;
      if (type)
        scalar.type = type;
      if (tagName)
        scalar.tag = tagName;
      if (tag.format)
        scalar.format = tag.format;
      if (comment)
        scalar.comment = comment;
      return scalar;
    }
    function findScalarTagByName(schema, value, tagName, tagToken, onError) {
      if (tagName === "!")
        return schema[identity2.SCALAR];
      const matchWithTest = [];
      for (const tag of schema.tags) {
        if (!tag.collection && tag.tag === tagName) {
          if (tag.default && tag.test)
            matchWithTest.push(tag);
          else
            return tag;
        }
      }
      for (const tag of matchWithTest)
        if (tag.test?.test(value))
          return tag;
      const kt = schema.knownTags[tagName];
      if (kt && !kt.collection) {
        schema.tags.push(Object.assign({}, kt, { default: false, test: void 0 }));
        return kt;
      }
      onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
      return schema[identity2.SCALAR];
    }
    function findScalarTagByTest({ atKey, directives, schema }, value, token, onError) {
      const tag = schema.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema[identity2.SCALAR];
      if (schema.compat) {
        const compat = schema.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema[identity2.SCALAR];
        if (tag.tag !== compat.tag) {
          const ts = directives.tagString(tag.tag);
          const cs = directives.tagString(compat.tag);
          const msg = `Value may be parsed as either ${ts} or ${cs}`;
          onError(token, "TAG_RESOLVE_FAILED", msg, true);
        }
      }
      return tag;
    }
    exports.composeScalar = composeScalar;
  }
});

// node_modules/yaml/dist/compose/util-empty-scalar-position.js
var require_util_empty_scalar_position = __commonJS({
  "node_modules/yaml/dist/compose/util-empty-scalar-position.js"(exports) {
    "use strict";
    function emptyScalarPosition(offset, before, pos) {
      if (before) {
        pos ?? (pos = before.length);
        for (let i = pos - 1; i >= 0; --i) {
          let st = before[i];
          switch (st.type) {
            case "space":
            case "comment":
            case "newline":
              offset -= st.source.length;
              continue;
          }
          st = before[++i];
          while (st?.type === "space") {
            offset += st.source.length;
            st = before[++i];
          }
          break;
        }
      }
      return offset;
    }
    exports.emptyScalarPosition = emptyScalarPosition;
  }
});

// node_modules/yaml/dist/compose/compose-node.js
var require_compose_node = __commonJS({
  "node_modules/yaml/dist/compose/compose-node.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity2 = require_identity();
    var composeCollection = require_compose_collection();
    var composeScalar = require_compose_scalar();
    var resolveEnd = require_resolve_end();
    var utilEmptyScalarPosition = require_util_empty_scalar_position();
    var CN = { composeNode, composeEmptyNode };
    function composeNode(ctx, token, props, onError) {
      const atKey = ctx.atKey;
      const { spaceBefore, comment, anchor, tag } = props;
      let node;
      let isSrcToken = true;
      switch (token.type) {
        case "alias":
          node = composeAlias(ctx, token, onError);
          if (anchor || tag)
            onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
          break;
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "block-scalar":
          node = composeScalar.composeScalar(ctx, token, tag, onError);
          if (anchor)
            node.anchor = anchor.source.substring(1);
          break;
        case "block-map":
        case "block-seq":
        case "flow-collection":
          try {
            node = composeCollection.composeCollection(CN, ctx, token, props, onError);
            if (anchor)
              node.anchor = anchor.source.substring(1);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            onError(token, "RESOURCE_EXHAUSTION", message);
          }
          break;
        default: {
          const message = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
          onError(token, "UNEXPECTED_TOKEN", message);
          isSrcToken = false;
        }
      }
      node ?? (node = composeEmptyNode(ctx, token.offset, void 0, null, props, onError));
      if (anchor && node.anchor === "")
        onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      if (atKey && ctx.options.stringKeys && (!identity2.isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
        const msg = "With stringKeys, all keys must be strings";
        onError(tag ?? token, "NON_STRING_KEY", msg);
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        if (token.type === "scalar" && token.source === "")
          node.comment = comment;
        else
          node.commentBefore = comment;
      }
      if (ctx.options.keepSourceTokens && isSrcToken)
        node.srcToken = token;
      return node;
    }
    function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
      const token = {
        type: "scalar",
        offset: utilEmptyScalarPosition.emptyScalarPosition(offset, before, pos),
        indent: -1,
        source: ""
      };
      const node = composeScalar.composeScalar(ctx, token, tag, onError);
      if (anchor) {
        node.anchor = anchor.source.substring(1);
        if (node.anchor === "")
          onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        node.comment = comment;
        node.range[2] = end;
      }
      return node;
    }
    function composeAlias({ options }, { offset, source, end }, onError) {
      const alias = new Alias.Alias(source.substring(1));
      if (alias.source === "")
        onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
      if (alias.source.endsWith(":"))
        onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, options.strict, onError);
      alias.range = [offset, valueEnd, re.offset];
      if (re.comment)
        alias.comment = re.comment;
      return alias;
    }
    exports.composeEmptyNode = composeEmptyNode;
    exports.composeNode = composeNode;
  }
});

// node_modules/yaml/dist/compose/compose-doc.js
var require_compose_doc = __commonJS({
  "node_modules/yaml/dist/compose/compose-doc.js"(exports) {
    "use strict";
    var Document = require_Document();
    var composeNode = require_compose_node();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    function composeDoc(options, directives, { offset, start, value, end }, onError) {
      const opts = Object.assign({ _directives: directives }, options);
      const doc = new Document.Document(void 0, opts);
      const ctx = {
        atKey: false,
        atRoot: true,
        directives: doc.directives,
        options: doc.options,
        schema: doc.schema
      };
      const props = resolveProps.resolveProps(start, {
        indicator: "doc-start",
        next: value ?? end?.[0],
        offset,
        onError,
        parentIndent: 0,
        startOnNewline: true
      });
      if (props.found) {
        doc.directives.docStart = true;
        if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
          onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
      }
      doc.contents = value ? composeNode.composeNode(ctx, value, props, onError) : composeNode.composeEmptyNode(ctx, props.end, start, null, props, onError);
      const contentEnd = doc.contents.range[2];
      const re = resolveEnd.resolveEnd(end, contentEnd, false, onError);
      if (re.comment)
        doc.comment = re.comment;
      doc.range = [offset, contentEnd, re.offset];
      return doc;
    }
    exports.composeDoc = composeDoc;
  }
});

// node_modules/yaml/dist/compose/composer.js
var require_composer = __commonJS({
  "node_modules/yaml/dist/compose/composer.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var directives = require_directives();
    var Document = require_Document();
    var errors = require_errors();
    var identity2 = require_identity();
    var composeDoc = require_compose_doc();
    var resolveEnd = require_resolve_end();
    function getErrorPos(src) {
      if (typeof src === "number")
        return [src, src + 1];
      if (Array.isArray(src))
        return src.length === 2 ? src : [src[0], src[1]];
      const { offset, source } = src;
      return [offset, offset + (typeof source === "string" ? source.length : 1)];
    }
    function parsePrelude(prelude) {
      let comment = "";
      let atComment = false;
      let afterEmptyLine = false;
      for (let i = 0; i < prelude.length; ++i) {
        const source = prelude[i];
        switch (source[0]) {
          case "#":
            comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source.substring(1) || " ");
            atComment = true;
            afterEmptyLine = false;
            break;
          case "%":
            if (prelude[i + 1]?.[0] !== "#")
              i += 1;
            atComment = false;
            break;
          default:
            if (!atComment)
              afterEmptyLine = true;
            atComment = false;
        }
      }
      return { comment, afterEmptyLine };
    }
    var Composer = class {
      constructor(options = {}) {
        this.doc = null;
        this.atDirectives = false;
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
        this.onError = (source, code, message, warning) => {
          const pos = getErrorPos(source);
          if (warning)
            this.warnings.push(new errors.YAMLWarning(pos, code, message));
          else
            this.errors.push(new errors.YAMLParseError(pos, code, message));
        };
        this.directives = new directives.Directives({ version: options.version || "1.2" });
        this.options = options;
      }
      decorate(doc, afterDoc) {
        const { comment, afterEmptyLine } = parsePrelude(this.prelude);
        if (comment) {
          const dc = doc.contents;
          if (afterDoc) {
            doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
          } else if (afterEmptyLine || doc.directives.docStart || !dc) {
            doc.commentBefore = comment;
          } else if (identity2.isCollection(dc) && !dc.flow && dc.items.length > 0) {
            let it = dc.items[0];
            if (identity2.isPair(it))
              it = it.key;
            const cb = it.commentBefore;
            it.commentBefore = cb ? `${comment}
${cb}` : comment;
          } else {
            const cb = dc.commentBefore;
            dc.commentBefore = cb ? `${comment}
${cb}` : comment;
          }
        }
        if (afterDoc) {
          for (let i = 0; i < this.errors.length; ++i)
            doc.errors.push(this.errors[i]);
          for (let i = 0; i < this.warnings.length; ++i)
            doc.warnings.push(this.warnings[i]);
        } else {
          doc.errors = this.errors;
          doc.warnings = this.warnings;
        }
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
      }
      /**
       * Current stream status information.
       *
       * Mostly useful at the end of input for an empty stream.
       */
      streamInfo() {
        return {
          comment: parsePrelude(this.prelude).comment,
          directives: this.directives,
          errors: this.errors,
          warnings: this.warnings
        };
      }
      /**
       * Compose tokens into documents.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *compose(tokens, forceDoc = false, endOffset = -1) {
        for (const token of tokens)
          yield* this.next(token);
        yield* this.end(forceDoc, endOffset);
      }
      /** Advance the composer by one CST token. */
      *next(token) {
        if (node_process.env.LOG_STREAM)
          console.dir(token, { depth: null });
        switch (token.type) {
          case "directive":
            this.directives.add(token.source, (offset, message, warning) => {
              const pos = getErrorPos(token);
              pos[0] += offset;
              this.onError(pos, "BAD_DIRECTIVE", message, warning);
            });
            this.prelude.push(token.source);
            this.atDirectives = true;
            break;
          case "document": {
            const doc = composeDoc.composeDoc(this.options, this.directives, token, this.onError);
            if (this.atDirectives && !doc.directives.docStart)
              this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
            this.decorate(doc, false);
            if (this.doc)
              yield this.doc;
            this.doc = doc;
            this.atDirectives = false;
            break;
          }
          case "byte-order-mark":
          case "space":
            break;
          case "comment":
          case "newline":
            this.prelude.push(token.source);
            break;
          case "error": {
            const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
            const error = new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
            if (this.atDirectives || !this.doc)
              this.errors.push(error);
            else
              this.doc.errors.push(error);
            break;
          }
          case "doc-end": {
            if (!this.doc) {
              const msg = "Unexpected doc-end without preceding document";
              this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
              break;
            }
            this.doc.directives.docEnd = true;
            const end = resolveEnd.resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
            this.decorate(this.doc, true);
            if (end.comment) {
              const dc = this.doc.comment;
              this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
            }
            this.doc.range[2] = end.offset;
            break;
          }
          default:
            this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
        }
      }
      /**
       * Call at end of input to yield any remaining document.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *end(forceDoc = false, endOffset = -1) {
        if (this.doc) {
          this.decorate(this.doc, true);
          yield this.doc;
          this.doc = null;
        } else if (forceDoc) {
          const opts = Object.assign({ _directives: this.directives }, this.options);
          const doc = new Document.Document(void 0, opts);
          if (this.atDirectives)
            this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
          doc.range = [0, endOffset, endOffset];
          this.decorate(doc, false);
          yield doc;
        }
      }
    };
    exports.Composer = Composer;
  }
});

// node_modules/yaml/dist/parse/cst-scalar.js
var require_cst_scalar = __commonJS({
  "node_modules/yaml/dist/parse/cst-scalar.js"(exports) {
    "use strict";
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    var errors = require_errors();
    var stringifyString = require_stringifyString();
    function resolveAsScalar(token, strict = true, onError) {
      if (token) {
        const _onError = (pos, code, message) => {
          const offset = typeof pos === "number" ? pos : Array.isArray(pos) ? pos[0] : pos.offset;
          if (onError)
            onError(offset, code, message);
          else
            throw new errors.YAMLParseError([offset, offset + 1], code, message);
        };
        switch (token.type) {
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return resolveFlowScalar.resolveFlowScalar(token, strict, _onError);
          case "block-scalar":
            return resolveBlockScalar.resolveBlockScalar({ options: { strict } }, token, _onError);
        }
      }
      return null;
    }
    function createScalarToken(value, context) {
      const { implicitKey = false, indent, inFlow = false, offset = -1, type = "PLAIN" } = context;
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey,
        indent: indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      const end = context.end ?? [
        { type: "newline", offset: -1, indent, source: "\n" }
      ];
      switch (source[0]) {
        case "|":
        case ">": {
          const he = source.indexOf("\n");
          const head2 = source.substring(0, he);
          const body = source.substring(he + 1) + "\n";
          const props = [
            { type: "block-scalar-header", offset, indent, source: head2 }
          ];
          if (!addEndtoBlockProps(props, end))
            props.push({ type: "newline", offset: -1, indent, source: "\n" });
          return { type: "block-scalar", offset, indent, props, source: body };
        }
        case '"':
          return { type: "double-quoted-scalar", offset, indent, source, end };
        case "'":
          return { type: "single-quoted-scalar", offset, indent, source, end };
        default:
          return { type: "scalar", offset, indent, source, end };
      }
    }
    function setScalarValue(token, value, context = {}) {
      let { afterKey = false, implicitKey = false, inFlow = false, type } = context;
      let indent = "indent" in token ? token.indent : null;
      if (afterKey && typeof indent === "number")
        indent += 2;
      if (!type)
        switch (token.type) {
          case "single-quoted-scalar":
            type = "QUOTE_SINGLE";
            break;
          case "double-quoted-scalar":
            type = "QUOTE_DOUBLE";
            break;
          case "block-scalar": {
            const header = token.props[0];
            if (header.type !== "block-scalar-header")
              throw new Error("Invalid block scalar header");
            type = header.source[0] === ">" ? "BLOCK_FOLDED" : "BLOCK_LITERAL";
            break;
          }
          default:
            type = "PLAIN";
        }
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey: implicitKey || indent === null,
        indent: indent !== null && indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      switch (source[0]) {
        case "|":
        case ">":
          setBlockScalarValue(token, source);
          break;
        case '"':
          setFlowScalarValue(token, source, "double-quoted-scalar");
          break;
        case "'":
          setFlowScalarValue(token, source, "single-quoted-scalar");
          break;
        default:
          setFlowScalarValue(token, source, "scalar");
      }
    }
    function setBlockScalarValue(token, source) {
      const he = source.indexOf("\n");
      const head2 = source.substring(0, he);
      const body = source.substring(he + 1) + "\n";
      if (token.type === "block-scalar") {
        const header = token.props[0];
        if (header.type !== "block-scalar-header")
          throw new Error("Invalid block scalar header");
        header.source = head2;
        token.source = body;
      } else {
        const { offset } = token;
        const indent = "indent" in token ? token.indent : -1;
        const props = [
          { type: "block-scalar-header", offset, indent, source: head2 }
        ];
        if (!addEndtoBlockProps(props, "end" in token ? token.end : void 0))
          props.push({ type: "newline", offset: -1, indent, source: "\n" });
        for (const key of Object.keys(token))
          if (key !== "type" && key !== "offset")
            delete token[key];
        Object.assign(token, { type: "block-scalar", indent, props, source: body });
      }
    }
    function addEndtoBlockProps(props, end) {
      if (end)
        for (const st of end)
          switch (st.type) {
            case "space":
            case "comment":
              props.push(st);
              break;
            case "newline":
              props.push(st);
              return true;
          }
      return false;
    }
    function setFlowScalarValue(token, source, type) {
      switch (token.type) {
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          token.type = type;
          token.source = source;
          break;
        case "block-scalar": {
          const end = token.props.slice(1);
          let oa = source.length;
          if (token.props[0].type === "block-scalar-header")
            oa -= token.props[0].source.length;
          for (const tok of end)
            tok.offset += oa;
          delete token.props;
          Object.assign(token, { type, source, end });
          break;
        }
        case "block-map":
        case "block-seq": {
          const offset = token.offset + source.length;
          const nl = { type: "newline", offset, indent: token.indent, source: "\n" };
          delete token.items;
          Object.assign(token, { type, source, end: [nl] });
          break;
        }
        default: {
          const indent = "indent" in token ? token.indent : -1;
          const end = "end" in token && Array.isArray(token.end) ? token.end.filter((st) => st.type === "space" || st.type === "comment" || st.type === "newline") : [];
          for (const key of Object.keys(token))
            if (key !== "type" && key !== "offset")
              delete token[key];
          Object.assign(token, { type, indent, source, end });
        }
      }
    }
    exports.createScalarToken = createScalarToken;
    exports.resolveAsScalar = resolveAsScalar;
    exports.setScalarValue = setScalarValue;
  }
});

// node_modules/yaml/dist/parse/cst-stringify.js
var require_cst_stringify = __commonJS({
  "node_modules/yaml/dist/parse/cst-stringify.js"(exports) {
    "use strict";
    var stringify = (cst) => "type" in cst ? stringifyToken(cst) : stringifyItem(cst);
    function stringifyToken(token) {
      switch (token.type) {
        case "block-scalar": {
          let res = "";
          for (const tok of token.props)
            res += stringifyToken(tok);
          return res + token.source;
        }
        case "block-map":
        case "block-seq": {
          let res = "";
          for (const item of token.items)
            res += stringifyItem(item);
          return res;
        }
        case "flow-collection": {
          let res = token.start.source;
          for (const item of token.items)
            res += stringifyItem(item);
          for (const st of token.end)
            res += st.source;
          return res;
        }
        case "document": {
          let res = stringifyItem(token);
          if (token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
        default: {
          let res = token.source;
          if ("end" in token && token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
      }
    }
    function stringifyItem({ start, key, sep: sep2, value }) {
      let res = "";
      for (const st of start)
        res += st.source;
      if (key)
        res += stringifyToken(key);
      if (sep2)
        for (const st of sep2)
          res += st.source;
      if (value)
        res += stringifyToken(value);
      return res;
    }
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/parse/cst-visit.js
var require_cst_visit = __commonJS({
  "node_modules/yaml/dist/parse/cst-visit.js"(exports) {
    "use strict";
    var BREAK = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove item");
    function visit(cst, visitor) {
      if ("type" in cst && cst.type === "document")
        cst = { start: cst.start, value: cst.value };
      _visit(Object.freeze([]), cst, visitor);
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    visit.itemAtPath = (cst, path) => {
      let item = cst;
      for (const [field2, index] of path) {
        const tok = item?.[field2];
        if (tok && "items" in tok) {
          item = tok.items[index];
        } else
          return void 0;
      }
      return item;
    };
    visit.parentCollection = (cst, path) => {
      const parent = visit.itemAtPath(cst, path.slice(0, -1));
      const field2 = path[path.length - 1][0];
      const coll = parent?.[field2];
      if (coll && "items" in coll)
        return coll;
      throw new Error("Parent collection not found");
    };
    function _visit(path, item, visitor) {
      let ctrl = visitor(item, path);
      if (typeof ctrl === "symbol")
        return ctrl;
      for (const field2 of ["key", "value"]) {
        const token = item[field2];
        if (token && "items" in token) {
          for (let i = 0; i < token.items.length; ++i) {
            const ci = _visit(Object.freeze(path.concat([[field2, i]])), token.items[i], visitor);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              token.items.splice(i, 1);
              i -= 1;
            }
          }
          if (typeof ctrl === "function" && field2 === "key")
            ctrl = ctrl(item, path);
        }
      }
      return typeof ctrl === "function" ? ctrl(item, path) : ctrl;
    }
    exports.visit = visit;
  }
});

// node_modules/yaml/dist/parse/cst.js
var require_cst = __commonJS({
  "node_modules/yaml/dist/parse/cst.js"(exports) {
    "use strict";
    var cstScalar = require_cst_scalar();
    var cstStringify = require_cst_stringify();
    var cstVisit = require_cst_visit();
    var BOM = "\uFEFF";
    var DOCUMENT = "";
    var FLOW_END = "";
    var SCALAR = "";
    var isCollection = (token) => !!token && "items" in token;
    var isScalar = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
    function prettyToken(token) {
      switch (token) {
        case BOM:
          return "<BOM>";
        case DOCUMENT:
          return "<DOC>";
        case FLOW_END:
          return "<FLOW_END>";
        case SCALAR:
          return "<SCALAR>";
        default:
          return JSON.stringify(token);
      }
    }
    function tokenType(source) {
      switch (source) {
        case BOM:
          return "byte-order-mark";
        case DOCUMENT:
          return "doc-mode";
        case FLOW_END:
          return "flow-error-end";
        case SCALAR:
          return "scalar";
        case "---":
          return "doc-start";
        case "...":
          return "doc-end";
        case "":
        case "\n":
        case "\r\n":
          return "newline";
        case "-":
          return "seq-item-ind";
        case "?":
          return "explicit-key-ind";
        case ":":
          return "map-value-ind";
        case "{":
          return "flow-map-start";
        case "}":
          return "flow-map-end";
        case "[":
          return "flow-seq-start";
        case "]":
          return "flow-seq-end";
        case ",":
          return "comma";
      }
      switch (source[0]) {
        case " ":
        case "	":
          return "space";
        case "#":
          return "comment";
        case "%":
          return "directive-line";
        case "*":
          return "alias";
        case "&":
          return "anchor";
        case "!":
          return "tag";
        case "'":
          return "single-quoted-scalar";
        case '"':
          return "double-quoted-scalar";
        case "|":
        case ">":
          return "block-scalar-header";
      }
      return null;
    }
    exports.createScalarToken = cstScalar.createScalarToken;
    exports.resolveAsScalar = cstScalar.resolveAsScalar;
    exports.setScalarValue = cstScalar.setScalarValue;
    exports.stringify = cstStringify.stringify;
    exports.visit = cstVisit.visit;
    exports.BOM = BOM;
    exports.DOCUMENT = DOCUMENT;
    exports.FLOW_END = FLOW_END;
    exports.SCALAR = SCALAR;
    exports.isCollection = isCollection;
    exports.isScalar = isScalar;
    exports.prettyToken = prettyToken;
    exports.tokenType = tokenType;
  }
});

// node_modules/yaml/dist/parse/lexer.js
var require_lexer = __commonJS({
  "node_modules/yaml/dist/parse/lexer.js"(exports) {
    "use strict";
    var cst = require_cst();
    function isEmpty(ch) {
      switch (ch) {
        case void 0:
        case " ":
        case "\n":
        case "\r":
        case "	":
          return true;
        default:
          return false;
      }
    }
    var hexDigits = new Set("0123456789ABCDEFabcdef");
    var tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
    var flowIndicatorChars = new Set(",[]{}");
    var invalidAnchorChars = new Set(" ,[]{}\n\r	");
    var isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
    var Lexer = class {
      constructor() {
        this.atEnd = false;
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        this.buffer = "";
        this.flowKey = false;
        this.flowLevel = 0;
        this.indentNext = 0;
        this.indentValue = 0;
        this.lineEndPos = null;
        this.next = null;
        this.pos = 0;
      }
      /**
       * Generate YAML tokens from the `source` string. If `incomplete`,
       * a part of the last line may be left as a buffer for the next call.
       *
       * @returns A generator of lexical tokens
       */
      *lex(source, incomplete = false) {
        if (source) {
          if (typeof source !== "string")
            throw TypeError("source is not a string");
          this.buffer = this.buffer ? this.buffer + source : source;
          this.lineEndPos = null;
        }
        this.atEnd = !incomplete;
        let next = this.next ?? "stream";
        while (next && (incomplete || this.hasChars(1)))
          next = yield* this.parseNext(next);
      }
      atLineEnd() {
        let i = this.pos;
        let ch = this.buffer[i];
        while (ch === " " || ch === "	")
          ch = this.buffer[++i];
        if (!ch || ch === "#" || ch === "\n")
          return true;
        if (ch === "\r")
          return this.buffer[i + 1] === "\n";
        return false;
      }
      charAt(n) {
        return this.buffer[this.pos + n];
      }
      continueScalar(offset) {
        let ch = this.buffer[offset];
        if (this.indentNext > 0) {
          let indent = 0;
          while (ch === " ")
            ch = this.buffer[++indent + offset];
          if (ch === "\r") {
            const next = this.buffer[indent + offset + 1];
            if (next === "\n" || !next && !this.atEnd)
              return offset + indent + 1;
          }
          return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
        }
        if (ch === "-" || ch === ".") {
          const dt = this.buffer.substr(offset, 3);
          if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
            return -1;
        }
        return offset;
      }
      getLine() {
        let end = this.lineEndPos;
        if (typeof end !== "number" || end !== -1 && end < this.pos) {
          end = this.buffer.indexOf("\n", this.pos);
          this.lineEndPos = end;
        }
        if (end === -1)
          return this.atEnd ? this.buffer.substring(this.pos) : null;
        if (this.buffer[end - 1] === "\r")
          end -= 1;
        return this.buffer.substring(this.pos, end);
      }
      hasChars(n) {
        return this.pos + n <= this.buffer.length;
      }
      setNext(state) {
        this.buffer = this.buffer.substring(this.pos);
        this.pos = 0;
        this.lineEndPos = null;
        this.next = state;
        return null;
      }
      peek(n) {
        return this.buffer.substr(this.pos, n);
      }
      *parseNext(next) {
        switch (next) {
          case "stream":
            return yield* this.parseStream();
          case "line-start":
            return yield* this.parseLineStart();
          case "block-start":
            return yield* this.parseBlockStart();
          case "doc":
            return yield* this.parseDocument();
          case "flow":
            return yield* this.parseFlowCollection();
          case "quoted-scalar":
            return yield* this.parseQuotedScalar();
          case "block-scalar":
            return yield* this.parseBlockScalar();
          case "plain-scalar":
            return yield* this.parsePlainScalar();
        }
      }
      *parseStream() {
        let line = this.getLine();
        if (line === null)
          return this.setNext("stream");
        if (line[0] === cst.BOM) {
          yield* this.pushCount(1);
          line = line.substring(1);
        }
        if (line[0] === "%") {
          let dirEnd = line.length;
          let cs = line.indexOf("#");
          while (cs !== -1) {
            const ch = line[cs - 1];
            if (ch === " " || ch === "	") {
              dirEnd = cs - 1;
              break;
            } else {
              cs = line.indexOf("#", cs + 1);
            }
          }
          while (true) {
            const ch = line[dirEnd - 1];
            if (ch === " " || ch === "	")
              dirEnd -= 1;
            else
              break;
          }
          const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
          yield* this.pushCount(line.length - n);
          this.pushNewline();
          return "stream";
        }
        if (this.atLineEnd()) {
          const sp = yield* this.pushSpaces(true);
          yield* this.pushCount(line.length - sp);
          yield* this.pushNewline();
          return "stream";
        }
        yield cst.DOCUMENT;
        return yield* this.parseLineStart();
      }
      *parseLineStart() {
        const ch = this.charAt(0);
        if (!ch && !this.atEnd)
          return this.setNext("line-start");
        if (ch === "-" || ch === ".") {
          if (!this.atEnd && !this.hasChars(4))
            return this.setNext("line-start");
          const s = this.peek(3);
          if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
            yield* this.pushCount(3);
            this.indentValue = 0;
            this.indentNext = 0;
            return s === "---" ? "doc" : "stream";
          }
        }
        this.indentValue = yield* this.pushSpaces(false);
        if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
          this.indentNext = this.indentValue;
        return yield* this.parseBlockStart();
      }
      *parseBlockStart() {
        const [ch0, ch1] = this.peek(2);
        if (!ch1 && !this.atEnd)
          return this.setNext("block-start");
        if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
          const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
          this.indentNext = this.indentValue + 1;
          this.indentValue += n;
          return "block-start";
        }
        return "doc";
      }
      *parseDocument() {
        yield* this.pushSpaces(true);
        const line = this.getLine();
        if (line === null)
          return this.setNext("doc");
        let n = yield* this.pushIndicators();
        switch (line[n]) {
          case "#":
            yield* this.pushCount(line.length - n);
          // fallthrough
          case void 0:
            yield* this.pushNewline();
            return yield* this.parseLineStart();
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel = 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            return "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "doc";
          case '"':
          case "'":
            return yield* this.parseQuotedScalar();
          case "|":
          case ">":
            n += yield* this.parseBlockScalarHeader();
            n += yield* this.pushSpaces(true);
            yield* this.pushCount(line.length - n);
            yield* this.pushNewline();
            return yield* this.parseBlockScalar();
          default:
            return yield* this.parsePlainScalar();
        }
      }
      *parseFlowCollection() {
        let nl, sp;
        let indent = -1;
        do {
          nl = yield* this.pushNewline();
          if (nl > 0) {
            sp = yield* this.pushSpaces(false);
            this.indentValue = indent = sp;
          } else {
            sp = 0;
          }
          sp += yield* this.pushSpaces(true);
        } while (nl + sp > 0);
        const line = this.getLine();
        if (line === null)
          return this.setNext("flow");
        if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
          const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
          if (!atFlowEndMarker) {
            this.flowLevel = 0;
            yield cst.FLOW_END;
            return yield* this.parseLineStart();
          }
        }
        let n = 0;
        while (line[n] === ",") {
          n += yield* this.pushCount(1);
          n += yield* this.pushSpaces(true);
          this.flowKey = false;
        }
        n += yield* this.pushIndicators();
        switch (line[n]) {
          case void 0:
            return "flow";
          case "#":
            yield* this.pushCount(line.length - n);
            return "flow";
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel += 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            this.flowKey = true;
            this.flowLevel -= 1;
            return this.flowLevel ? "flow" : "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "flow";
          case '"':
          case "'":
            this.flowKey = true;
            return yield* this.parseQuotedScalar();
          case ":": {
            const next = this.charAt(1);
            if (this.flowKey || isEmpty(next) || next === ",") {
              this.flowKey = false;
              yield* this.pushCount(1);
              yield* this.pushSpaces(true);
              return "flow";
            }
          }
          // fallthrough
          default:
            this.flowKey = false;
            return yield* this.parsePlainScalar();
        }
      }
      *parseQuotedScalar() {
        const quote2 = this.charAt(0);
        let end = this.buffer.indexOf(quote2, this.pos + 1);
        if (quote2 === "'") {
          while (end !== -1 && this.buffer[end + 1] === "'")
            end = this.buffer.indexOf("'", end + 2);
        } else {
          while (end !== -1) {
            let n = 0;
            while (this.buffer[end - 1 - n] === "\\")
              n += 1;
            if (n % 2 === 0)
              break;
            end = this.buffer.indexOf('"', end + 1);
          }
        }
        const qb = this.buffer.substring(0, end);
        let nl = qb.indexOf("\n", this.pos);
        if (nl !== -1) {
          while (nl !== -1) {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = qb.indexOf("\n", cs);
          }
          if (nl !== -1) {
            end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
          }
        }
        if (end === -1) {
          if (!this.atEnd)
            return this.setNext("quoted-scalar");
          end = this.buffer.length;
        }
        yield* this.pushToIndex(end + 1, false);
        return this.flowLevel ? "flow" : "doc";
      }
      *parseBlockScalarHeader() {
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        let i = this.pos;
        while (true) {
          const ch = this.buffer[++i];
          if (ch === "+")
            this.blockScalarKeep = true;
          else if (ch > "0" && ch <= "9")
            this.blockScalarIndent = Number(ch) - 1;
          else if (ch !== "-")
            break;
        }
        return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
      }
      *parseBlockScalar() {
        let nl = this.pos - 1;
        let indent = 0;
        let ch;
        loop: for (let i2 = this.pos; ch = this.buffer[i2]; ++i2) {
          switch (ch) {
            case " ":
              indent += 1;
              break;
            case "\n":
              nl = i2;
              indent = 0;
              break;
            case "\r": {
              const next = this.buffer[i2 + 1];
              if (!next && !this.atEnd)
                return this.setNext("block-scalar");
              if (next === "\n")
                break;
            }
            // fallthrough
            default:
              break loop;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("block-scalar");
        if (indent >= this.indentNext) {
          if (this.blockScalarIndent === -1)
            this.indentNext = indent;
          else {
            this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
          }
          do {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = this.buffer.indexOf("\n", cs);
          } while (nl !== -1);
          if (nl === -1) {
            if (!this.atEnd)
              return this.setNext("block-scalar");
            nl = this.buffer.length;
          }
        }
        let i = nl + 1;
        ch = this.buffer[i];
        while (ch === " ")
          ch = this.buffer[++i];
        if (ch === "	") {
          while (ch === "	" || ch === " " || ch === "\r" || ch === "\n")
            ch = this.buffer[++i];
          nl = i - 1;
        } else if (!this.blockScalarKeep) {
          do {
            let i2 = nl - 1;
            let ch2 = this.buffer[i2];
            if (ch2 === "\r")
              ch2 = this.buffer[--i2];
            const lastChar = i2;
            while (ch2 === " ")
              ch2 = this.buffer[--i2];
            if (ch2 === "\n" && i2 >= this.pos && i2 + 1 + indent > lastChar)
              nl = i2;
            else
              break;
          } while (true);
        }
        yield cst.SCALAR;
        yield* this.pushToIndex(nl + 1, true);
        return yield* this.parseLineStart();
      }
      *parsePlainScalar() {
        const inFlow = this.flowLevel > 0;
        let end = this.pos - 1;
        let i = this.pos - 1;
        let ch;
        while (ch = this.buffer[++i]) {
          if (ch === ":") {
            const next = this.buffer[i + 1];
            if (isEmpty(next) || inFlow && flowIndicatorChars.has(next))
              break;
            end = i;
          } else if (isEmpty(ch)) {
            let next = this.buffer[i + 1];
            if (ch === "\r") {
              if (next === "\n") {
                i += 1;
                ch = "\n";
                next = this.buffer[i + 1];
              } else
                end = i;
            }
            if (next === "#" || inFlow && flowIndicatorChars.has(next))
              break;
            if (ch === "\n") {
              const cs = this.continueScalar(i + 1);
              if (cs === -1)
                break;
              i = Math.max(i, cs - 2);
            }
          } else {
            if (inFlow && flowIndicatorChars.has(ch))
              break;
            end = i;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("plain-scalar");
        yield cst.SCALAR;
        yield* this.pushToIndex(end + 1, true);
        return inFlow ? "flow" : "doc";
      }
      *pushCount(n) {
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos += n;
          return n;
        }
        return 0;
      }
      *pushToIndex(i, allowEmpty) {
        const s = this.buffer.slice(this.pos, i);
        if (s) {
          yield s;
          this.pos += s.length;
          return s.length;
        } else if (allowEmpty)
          yield "";
        return 0;
      }
      *pushIndicators() {
        let n = 0;
        loop: while (true) {
          switch (this.charAt(0)) {
            case "!":
              n += yield* this.pushTag();
              n += yield* this.pushSpaces(true);
              continue loop;
            case "&":
              n += yield* this.pushUntil(isNotAnchorChar);
              n += yield* this.pushSpaces(true);
              continue loop;
            case "-":
            // this is an error
            case "?":
            // this is an error outside flow collections
            case ":": {
              const inFlow = this.flowLevel > 0;
              const ch1 = this.charAt(1);
              if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
                if (!inFlow)
                  this.indentNext = this.indentValue + 1;
                else if (this.flowKey)
                  this.flowKey = false;
                n += yield* this.pushCount(1);
                n += yield* this.pushSpaces(true);
                continue loop;
              }
            }
          }
          break loop;
        }
        return n;
      }
      *pushTag() {
        if (this.charAt(1) === "<") {
          let i = this.pos + 2;
          let ch = this.buffer[i];
          while (!isEmpty(ch) && ch !== ">")
            ch = this.buffer[++i];
          return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
        } else {
          let i = this.pos + 1;
          let ch = this.buffer[i];
          while (ch) {
            if (tagChars.has(ch))
              ch = this.buffer[++i];
            else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) {
              ch = this.buffer[i += 3];
            } else
              break;
          }
          return yield* this.pushToIndex(i, false);
        }
      }
      *pushNewline() {
        const ch = this.buffer[this.pos];
        if (ch === "\n")
          return yield* this.pushCount(1);
        else if (ch === "\r" && this.charAt(1) === "\n")
          return yield* this.pushCount(2);
        else
          return 0;
      }
      *pushSpaces(allowTabs) {
        let i = this.pos - 1;
        let ch;
        do {
          ch = this.buffer[++i];
        } while (ch === " " || allowTabs && ch === "	");
        const n = i - this.pos;
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos = i;
        }
        return n;
      }
      *pushUntil(test) {
        let i = this.pos;
        let ch = this.buffer[i];
        while (!test(ch))
          ch = this.buffer[++i];
        return yield* this.pushToIndex(i, false);
      }
    };
    exports.Lexer = Lexer;
  }
});

// node_modules/yaml/dist/parse/line-counter.js
var require_line_counter = __commonJS({
  "node_modules/yaml/dist/parse/line-counter.js"(exports) {
    "use strict";
    var LineCounter = class {
      constructor() {
        this.lineStarts = [];
        this.addNewLine = (offset) => this.lineStarts.push(offset);
        this.linePos = (offset) => {
          let low = 0;
          let high = this.lineStarts.length;
          while (low < high) {
            const mid = low + high >> 1;
            if (this.lineStarts[mid] < offset)
              low = mid + 1;
            else
              high = mid;
          }
          if (this.lineStarts[low] === offset)
            return { line: low + 1, col: 1 };
          if (low === 0)
            return { line: 0, col: offset };
          const start = this.lineStarts[low - 1];
          return { line: low, col: offset - start + 1 };
        };
      }
    };
    exports.LineCounter = LineCounter;
  }
});

// node_modules/yaml/dist/parse/parser.js
var require_parser = __commonJS({
  "node_modules/yaml/dist/parse/parser.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var cst = require_cst();
    var lexer = require_lexer();
    function includesToken(list, type) {
      for (let i = 0; i < list.length; ++i)
        if (list[i].type === type)
          return true;
      return false;
    }
    function findNonEmptyIndex(list) {
      for (let i = 0; i < list.length; ++i) {
        switch (list[i].type) {
          case "space":
          case "comment":
          case "newline":
            break;
          default:
            return i;
        }
      }
      return -1;
    }
    function isFlowToken(token) {
      switch (token?.type) {
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "flow-collection":
          return true;
        default:
          return false;
      }
    }
    function getPrevProps(parent) {
      switch (parent.type) {
        case "document":
          return parent.start;
        case "block-map": {
          const it = parent.items[parent.items.length - 1];
          return it.sep ?? it.start;
        }
        case "block-seq":
          return parent.items[parent.items.length - 1].start;
        /* istanbul ignore next should not happen */
        default:
          return [];
      }
    }
    function getFirstKeyStartProps(prev) {
      if (prev.length === 0)
        return [];
      let i = prev.length;
      loop: while (--i >= 0) {
        switch (prev[i].type) {
          case "doc-start":
          case "explicit-key-ind":
          case "map-value-ind":
          case "seq-item-ind":
          case "newline":
            break loop;
        }
      }
      while (prev[++i]?.type === "space") {
      }
      return prev.splice(i, prev.length);
    }
    function arrayPushArray(target, source) {
      if (source.length < 1e5)
        Array.prototype.push.apply(target, source);
      else
        for (let i = 0; i < source.length; ++i)
          target.push(source[i]);
    }
    function fixFlowSeqItems(fc) {
      if (fc.start.type === "flow-seq-start") {
        for (const it of fc.items) {
          if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
            if (it.key)
              it.value = it.key;
            delete it.key;
            if (isFlowToken(it.value)) {
              if (it.value.end)
                arrayPushArray(it.value.end, it.sep);
              else
                it.value.end = it.sep;
            } else
              arrayPushArray(it.start, it.sep);
            delete it.sep;
          }
        }
      }
    }
    var Parser = class {
      /**
       * @param onNewLine - If defined, called separately with the start position of
       *   each new line (in `parse()`, including the start of input).
       */
      constructor(onNewLine) {
        this.atNewLine = true;
        this.atScalar = false;
        this.indent = 0;
        this.offset = 0;
        this.onKeyLine = false;
        this.stack = [];
        this.source = "";
        this.type = "";
        this.lexer = new lexer.Lexer();
        this.onNewLine = onNewLine;
      }
      /**
       * Parse `source` as a YAML stream.
       * If `incomplete`, a part of the last line may be left as a buffer for the next call.
       *
       * Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
       *
       * @returns A generator of tokens representing each directive, document, and other structure.
       */
      *parse(source, incomplete = false) {
        if (this.onNewLine && this.offset === 0)
          this.onNewLine(0);
        for (const lexeme of this.lexer.lex(source, incomplete))
          yield* this.next(lexeme);
        if (!incomplete)
          yield* this.end();
      }
      /**
       * Advance the parser by the `source` of one lexical token.
       */
      *next(source) {
        this.source = source;
        if (node_process.env.LOG_TOKENS)
          console.log("|", cst.prettyToken(source));
        if (this.atScalar) {
          this.atScalar = false;
          yield* this.step();
          this.offset += source.length;
          return;
        }
        const type = cst.tokenType(source);
        if (!type) {
          const message = `Not a YAML token: ${source}`;
          yield* this.pop({ type: "error", offset: this.offset, message, source });
          this.offset += source.length;
        } else if (type === "scalar") {
          this.atNewLine = false;
          this.atScalar = true;
          this.type = "scalar";
        } else {
          this.type = type;
          yield* this.step();
          switch (type) {
            case "newline":
              this.atNewLine = true;
              this.indent = 0;
              if (this.onNewLine)
                this.onNewLine(this.offset + source.length);
              break;
            case "space":
              if (this.atNewLine && source[0] === " ")
                this.indent += source.length;
              break;
            case "explicit-key-ind":
            case "map-value-ind":
            case "seq-item-ind":
              if (this.atNewLine)
                this.indent += source.length;
              break;
            case "doc-mode":
            case "flow-error-end":
              return;
            default:
              this.atNewLine = false;
          }
          this.offset += source.length;
        }
      }
      /** Call at end of input to push out any remaining constructions */
      *end() {
        while (this.stack.length > 0)
          yield* this.pop();
      }
      get sourceToken() {
        const st = {
          type: this.type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
        return st;
      }
      *step() {
        const top = this.peek(1);
        if (this.type === "doc-end" && top?.type !== "doc-end") {
          while (this.stack.length > 0)
            yield* this.pop();
          this.stack.push({
            type: "doc-end",
            offset: this.offset,
            source: this.source
          });
          return;
        }
        if (!top)
          return yield* this.stream();
        switch (top.type) {
          case "document":
            return yield* this.document(top);
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return yield* this.scalar(top);
          case "block-scalar":
            return yield* this.blockScalar(top);
          case "block-map":
            return yield* this.blockMap(top);
          case "block-seq":
            return yield* this.blockSequence(top);
          case "flow-collection":
            return yield* this.flowCollection(top);
          case "doc-end":
            return yield* this.documentEnd(top);
        }
        yield* this.pop();
      }
      peek(n) {
        return this.stack[this.stack.length - n];
      }
      *pop(error) {
        const token = error ?? this.stack.pop();
        if (!token) {
          const message = "Tried to pop an empty stack";
          yield { type: "error", offset: this.offset, source: "", message };
        } else if (this.stack.length === 0) {
          yield token;
        } else {
          const top = this.peek(1);
          if (token.type === "block-scalar") {
            token.indent = "indent" in top ? top.indent : 0;
          } else if (token.type === "flow-collection" && top.type === "document") {
            token.indent = 0;
          }
          if (token.type === "flow-collection")
            fixFlowSeqItems(token);
          switch (top.type) {
            case "document":
              top.value = token;
              break;
            case "block-scalar":
              top.props.push(token);
              break;
            case "block-map": {
              const it = top.items[top.items.length - 1];
              if (it.value) {
                top.items.push({ start: [], key: token, sep: [] });
                this.onKeyLine = true;
                return;
              } else if (it.sep) {
                it.value = token;
              } else {
                Object.assign(it, { key: token, sep: [] });
                this.onKeyLine = !it.explicitKey;
                return;
              }
              break;
            }
            case "block-seq": {
              const it = top.items[top.items.length - 1];
              if (it.value)
                top.items.push({ start: [], value: token });
              else
                it.value = token;
              break;
            }
            case "flow-collection": {
              const it = top.items[top.items.length - 1];
              if (!it || it.value)
                top.items.push({ start: [], key: token, sep: [] });
              else if (it.sep)
                it.value = token;
              else
                Object.assign(it, { key: token, sep: [] });
              return;
            }
            /* istanbul ignore next should not happen */
            default:
              yield* this.pop();
              yield* this.pop(token);
          }
          if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
            const last = token.items[token.items.length - 1];
            if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
              if (top.type === "document")
                top.end = last.start;
              else
                top.items.push({ start: last.start });
              token.items.splice(-1, 1);
            }
          }
        }
      }
      *stream() {
        switch (this.type) {
          case "directive-line":
            yield { type: "directive", offset: this.offset, source: this.source };
            return;
          case "byte-order-mark":
          case "space":
          case "comment":
          case "newline":
            yield this.sourceToken;
            return;
          case "doc-mode":
          case "doc-start": {
            const doc = {
              type: "document",
              offset: this.offset,
              start: []
            };
            if (this.type === "doc-start")
              doc.start.push(this.sourceToken);
            this.stack.push(doc);
            return;
          }
        }
        yield {
          type: "error",
          offset: this.offset,
          message: `Unexpected ${this.type} token in YAML stream`,
          source: this.source
        };
      }
      *document(doc) {
        if (doc.value)
          return yield* this.lineEnd(doc);
        switch (this.type) {
          case "doc-start": {
            if (findNonEmptyIndex(doc.start) !== -1) {
              yield* this.pop();
              yield* this.step();
            } else
              doc.start.push(this.sourceToken);
            return;
          }
          case "anchor":
          case "tag":
          case "space":
          case "comment":
          case "newline":
            doc.start.push(this.sourceToken);
            return;
        }
        const bv = this.startBlockValue(doc);
        if (bv)
          this.stack.push(bv);
        else {
          yield {
            type: "error",
            offset: this.offset,
            message: `Unexpected ${this.type} token in YAML document`,
            source: this.source
          };
        }
      }
      *scalar(scalar) {
        if (this.type === "map-value-ind") {
          const prev = getPrevProps(this.peek(2));
          const start = getFirstKeyStartProps(prev);
          let sep2;
          if (scalar.end) {
            sep2 = scalar.end;
            sep2.push(this.sourceToken);
            delete scalar.end;
          } else
            sep2 = [this.sourceToken];
          const map = {
            type: "block-map",
            offset: scalar.offset,
            indent: scalar.indent,
            items: [{ start, key: scalar, sep: sep2 }]
          };
          this.onKeyLine = true;
          this.stack[this.stack.length - 1] = map;
        } else
          yield* this.lineEnd(scalar);
      }
      *blockScalar(scalar) {
        switch (this.type) {
          case "space":
          case "comment":
          case "newline":
            scalar.props.push(this.sourceToken);
            return;
          case "scalar":
            scalar.source = this.source;
            this.atNewLine = true;
            this.indent = 0;
            if (this.onNewLine) {
              let nl = this.source.indexOf("\n") + 1;
              while (nl !== 0) {
                this.onNewLine(this.offset + nl);
                nl = this.source.indexOf("\n", nl) + 1;
              }
            }
            yield* this.pop();
            break;
          /* istanbul ignore next should not happen */
          default:
            yield* this.pop();
            yield* this.step();
        }
      }
      *blockMap(map) {
        const it = map.items[map.items.length - 1];
        switch (this.type) {
          case "newline":
            this.onKeyLine = false;
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              it.start.push(this.sourceToken);
            }
            return;
          case "space":
          case "comment":
            if (it.value) {
              map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              if (this.atIndentedComment(it.start, map.indent)) {
                const prev = map.items[map.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  map.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
        }
        if (this.indent >= map.indent) {
          const atMapIndent = !this.onKeyLine && this.indent === map.indent;
          const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
          let start = [];
          if (atNextItem && it.sep && !it.value) {
            const nl = [];
            for (let i = 0; i < it.sep.length; ++i) {
              const st = it.sep[i];
              switch (st.type) {
                case "newline":
                  nl.push(i);
                  break;
                case "space":
                  break;
                case "comment":
                  if (st.indent > map.indent)
                    nl.length = 0;
                  break;
                default:
                  nl.length = 0;
              }
            }
            if (nl.length >= 2)
              start = it.sep.splice(nl[1]);
          }
          switch (this.type) {
            case "anchor":
            case "tag":
              if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start });
                this.onKeyLine = true;
              } else if (it.sep) {
                it.sep.push(this.sourceToken);
              } else {
                it.start.push(this.sourceToken);
              }
              return;
            case "explicit-key-ind":
              if (!it.sep && !it.explicitKey) {
                it.start.push(this.sourceToken);
                it.explicitKey = true;
              } else if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start, explicitKey: true });
              } else {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: [this.sourceToken], explicitKey: true }]
                });
              }
              this.onKeyLine = true;
              return;
            case "map-value-ind":
              if (it.explicitKey) {
                if (!it.sep) {
                  if (includesToken(it.start, "newline")) {
                    Object.assign(it, { key: null, sep: [this.sourceToken] });
                  } else {
                    const start2 = getFirstKeyStartProps(it.start);
                    this.stack.push({
                      type: "block-map",
                      offset: this.offset,
                      indent: this.indent,
                      items: [{ start: start2, key: null, sep: [this.sourceToken] }]
                    });
                  }
                } else if (it.value) {
                  map.items.push({ start: [], key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start, key: null, sep: [this.sourceToken] }]
                  });
                } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
                  const start2 = getFirstKeyStartProps(it.start);
                  const key = it.key;
                  const sep2 = it.sep;
                  sep2.push(this.sourceToken);
                  delete it.key;
                  delete it.sep;
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: start2, key, sep: sep2 }]
                  });
                } else if (start.length > 0) {
                  it.sep = it.sep.concat(start, this.sourceToken);
                } else {
                  it.sep.push(this.sourceToken);
                }
              } else {
                if (!it.sep) {
                  Object.assign(it, { key: null, sep: [this.sourceToken] });
                } else if (it.value || atNextItem) {
                  map.items.push({ start, key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: [], key: null, sep: [this.sourceToken] }]
                  });
                } else {
                  it.sep.push(this.sourceToken);
                }
              }
              this.onKeyLine = true;
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (atNextItem || it.value) {
                map.items.push({ start, key: fs, sep: [] });
                this.onKeyLine = true;
              } else if (it.sep) {
                this.stack.push(fs);
              } else {
                Object.assign(it, { key: fs, sep: [] });
                this.onKeyLine = true;
              }
              return;
            }
            default: {
              const bv = this.startBlockValue(map);
              if (bv) {
                if (bv.type === "block-seq") {
                  if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                    yield* this.pop({
                      type: "error",
                      offset: this.offset,
                      message: "Unexpected block-seq-ind on same line with key",
                      source: this.source
                    });
                    return;
                  }
                } else if (atMapIndent) {
                  map.items.push({ start });
                }
                this.stack.push(bv);
                return;
              }
            }
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *blockSequence(seq) {
        const it = seq.items[seq.items.length - 1];
        switch (this.type) {
          case "newline":
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                seq.items.push({ start: [this.sourceToken] });
            } else
              it.start.push(this.sourceToken);
            return;
          case "space":
          case "comment":
            if (it.value)
              seq.items.push({ start: [this.sourceToken] });
            else {
              if (this.atIndentedComment(it.start, seq.indent)) {
                const prev = seq.items[seq.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  seq.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
          case "anchor":
          case "tag":
            if (it.value || this.indent <= seq.indent)
              break;
            it.start.push(this.sourceToken);
            return;
          case "seq-item-ind":
            if (this.indent !== seq.indent)
              break;
            if (it.value || includesToken(it.start, "seq-item-ind"))
              seq.items.push({ start: [this.sourceToken] });
            else
              it.start.push(this.sourceToken);
            return;
        }
        if (this.indent > seq.indent) {
          const bv = this.startBlockValue(seq);
          if (bv) {
            this.stack.push(bv);
            return;
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *flowCollection(fc) {
        const it = fc.items[fc.items.length - 1];
        if (this.type === "flow-error-end") {
          let top;
          do {
            yield* this.pop();
            top = this.peek(1);
          } while (top?.type === "flow-collection");
        } else if (fc.end.length === 0) {
          switch (this.type) {
            case "comma":
            case "explicit-key-ind":
              if (!it || it.sep)
                fc.items.push({ start: [this.sourceToken] });
              else
                it.start.push(this.sourceToken);
              return;
            case "map-value-ind":
              if (!it || it.value)
                fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              return;
            case "space":
            case "comment":
            case "newline":
            case "anchor":
            case "tag":
              if (!it || it.value)
                fc.items.push({ start: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                it.start.push(this.sourceToken);
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (!it || it.value)
                fc.items.push({ start: [], key: fs, sep: [] });
              else if (it.sep)
                this.stack.push(fs);
              else
                Object.assign(it, { key: fs, sep: [] });
              return;
            }
            case "flow-map-end":
            case "flow-seq-end":
              fc.end.push(this.sourceToken);
              return;
          }
          const bv = this.startBlockValue(fc);
          if (bv)
            this.stack.push(bv);
          else {
            yield* this.pop();
            yield* this.step();
          }
        } else {
          const parent = this.peek(2);
          if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
            yield* this.pop();
            yield* this.step();
          } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            fixFlowSeqItems(fc);
            const sep2 = fc.end.splice(1, fc.end.length);
            sep2.push(this.sourceToken);
            const map = {
              type: "block-map",
              offset: fc.offset,
              indent: fc.indent,
              items: [{ start, key: fc, sep: sep2 }]
            };
            this.onKeyLine = true;
            this.stack[this.stack.length - 1] = map;
          } else {
            yield* this.lineEnd(fc);
          }
        }
      }
      flowScalar(type) {
        if (this.onNewLine) {
          let nl = this.source.indexOf("\n") + 1;
          while (nl !== 0) {
            this.onNewLine(this.offset + nl);
            nl = this.source.indexOf("\n", nl) + 1;
          }
        }
        return {
          type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
      }
      startBlockValue(parent) {
        switch (this.type) {
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return this.flowScalar(this.type);
          case "block-scalar-header":
            return {
              type: "block-scalar",
              offset: this.offset,
              indent: this.indent,
              props: [this.sourceToken],
              source: ""
            };
          case "flow-map-start":
          case "flow-seq-start":
            return {
              type: "flow-collection",
              offset: this.offset,
              indent: this.indent,
              start: this.sourceToken,
              items: [],
              end: []
            };
          case "seq-item-ind":
            return {
              type: "block-seq",
              offset: this.offset,
              indent: this.indent,
              items: [{ start: [this.sourceToken] }]
            };
          case "explicit-key-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            start.push(this.sourceToken);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, explicitKey: true }]
            };
          }
          case "map-value-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, key: null, sep: [this.sourceToken] }]
            };
          }
        }
        return null;
      }
      atIndentedComment(start, indent) {
        if (this.type !== "comment")
          return false;
        if (this.indent <= indent)
          return false;
        return start.every((st) => st.type === "newline" || st.type === "space");
      }
      *documentEnd(docEnd) {
        if (this.type !== "doc-mode") {
          if (docEnd.end)
            docEnd.end.push(this.sourceToken);
          else
            docEnd.end = [this.sourceToken];
          if (this.type === "newline")
            yield* this.pop();
        }
      }
      *lineEnd(token) {
        switch (this.type) {
          case "comma":
          case "doc-start":
          case "doc-end":
          case "flow-seq-end":
          case "flow-map-end":
          case "map-value-ind":
            yield* this.pop();
            yield* this.step();
            break;
          case "newline":
            this.onKeyLine = false;
          // fallthrough
          case "space":
          case "comment":
          default:
            if (token.end)
              token.end.push(this.sourceToken);
            else
              token.end = [this.sourceToken];
            if (this.type === "newline")
              yield* this.pop();
        }
      }
    };
    exports.Parser = Parser;
  }
});

// node_modules/yaml/dist/public-api.js
var require_public_api = __commonJS({
  "node_modules/yaml/dist/public-api.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var errors = require_errors();
    var log = require_log();
    var identity2 = require_identity();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    function parseOptions(options) {
      const prettyErrors = options.prettyErrors !== false;
      const lineCounter$1 = options.lineCounter || prettyErrors && new lineCounter.LineCounter() || null;
      return { lineCounter: lineCounter$1, prettyErrors };
    }
    function parseAllDocuments(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      const docs = Array.from(composer$1.compose(parser$1.parse(source)));
      if (prettyErrors && lineCounter2)
        for (const doc of docs) {
          doc.errors.forEach(errors.prettifyError(source, lineCounter2));
          doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
        }
      if (docs.length > 0)
        return docs;
      return Object.assign([], { empty: true }, composer$1.streamInfo());
    }
    function parseDocument(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      let doc = null;
      for (const _doc of composer$1.compose(parser$1.parse(source), true, source.length)) {
        if (!doc)
          doc = _doc;
        else if (doc.options.logLevel !== "silent") {
          doc.errors.push(new errors.YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
          break;
        }
      }
      if (prettyErrors && lineCounter2) {
        doc.errors.forEach(errors.prettifyError(source, lineCounter2));
        doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
      }
      return doc;
    }
    function parse2(src, reviver, options) {
      let _reviver = void 0;
      if (typeof reviver === "function") {
        _reviver = reviver;
      } else if (options === void 0 && reviver && typeof reviver === "object") {
        options = reviver;
      }
      const doc = parseDocument(src, options);
      if (!doc)
        return null;
      doc.warnings.forEach((warning) => log.warn(doc.options.logLevel, warning));
      if (doc.errors.length > 0) {
        if (doc.options.logLevel !== "silent")
          throw doc.errors[0];
        else
          doc.errors = [];
      }
      return doc.toJS(Object.assign({ reviver: _reviver }, options));
    }
    function stringify(value, replacer, options) {
      let _replacer = null;
      if (typeof replacer === "function" || Array.isArray(replacer)) {
        _replacer = replacer;
      } else if (options === void 0 && replacer) {
        options = replacer;
      }
      if (typeof options === "string")
        options = options.length;
      if (typeof options === "number") {
        const indent = Math.round(options);
        options = indent < 1 ? void 0 : indent > 8 ? { indent: 8 } : { indent };
      }
      if (value === void 0) {
        const { keepUndefined } = options ?? replacer ?? {};
        if (!keepUndefined)
          return void 0;
      }
      if (identity2.isDocument(value) && !_replacer)
        return value.toString(options);
      return new Document.Document(value, _replacer, options).toString(options);
    }
    exports.parse = parse2;
    exports.parseAllDocuments = parseAllDocuments;
    exports.parseDocument = parseDocument;
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/index.js
var require_dist = __commonJS({
  "node_modules/yaml/dist/index.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var Schema = require_Schema();
    var errors = require_errors();
    var Alias = require_Alias();
    var identity2 = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var cst = require_cst();
    var lexer = require_lexer();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    var publicApi = require_public_api();
    var visit = require_visit();
    exports.Composer = composer.Composer;
    exports.Document = Document.Document;
    exports.Schema = Schema.Schema;
    exports.YAMLError = errors.YAMLError;
    exports.YAMLParseError = errors.YAMLParseError;
    exports.YAMLWarning = errors.YAMLWarning;
    exports.Alias = Alias.Alias;
    exports.isAlias = identity2.isAlias;
    exports.isCollection = identity2.isCollection;
    exports.isDocument = identity2.isDocument;
    exports.isMap = identity2.isMap;
    exports.isNode = identity2.isNode;
    exports.isPair = identity2.isPair;
    exports.isScalar = identity2.isScalar;
    exports.isSeq = identity2.isSeq;
    exports.Pair = Pair.Pair;
    exports.Scalar = Scalar.Scalar;
    exports.YAMLMap = YAMLMap.YAMLMap;
    exports.YAMLSeq = YAMLSeq.YAMLSeq;
    exports.CST = cst;
    exports.Lexer = lexer.Lexer;
    exports.LineCounter = lineCounter.LineCounter;
    exports.Parser = parser.Parser;
    exports.parse = publicApi.parse;
    exports.parseAllDocuments = publicApi.parseAllDocuments;
    exports.parseDocument = publicApi.parseDocument;
    exports.stringify = publicApi.stringify;
    exports.visit = visit.visit;
    exports.visitAsync = visit.visitAsync;
  }
});

// src/close-check.mjs
import { execFileSync as execFileSync2 } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync as readFileSync2,
  readdirSync,
  statSync
} from "node:fs";
import { readFile as readFile4 } from "node:fs/promises";
import { homedir as homedir2 } from "node:os";
import { basename as basename3, dirname as dirname4, join as join6, relative, sep } from "node:path";
import { parseArgs } from "node:util";

// node_modules/@deepagents/trajectory/dist/chunk-OK5SWKZH.js
import { join } from "node:path";
function claudeCodeRoot(env) {
  return env.CLAUDE_CONFIG_DIR || join(env.HOME, ".claude");
}

// node_modules/@deepagents/trajectory/dist/index.js
import { readFile, readdir } from "node:fs/promises";
import { join as join2 } from "node:path";
import { basename, dirname, join as join3 } from "node:path";

// node_modules/diff/libesm/util/string.js
function hasOnlyWinLineEndings(string) {
  return string.includes("\r\n") && !string.startsWith("\n") && !string.match(/[^\r]\n/);
}
function hasOnlyUnixLineEndings(string) {
  return !string.includes("\r\n") && string.includes("\n");
}

// node_modules/diff/libesm/patch/line-endings.js
function unixToWin(patch) {
  if (Array.isArray(patch)) {
    return patch.map((p) => unixToWin(p));
  }
  return Object.assign(Object.assign({}, patch), { hunks: patch.hunks.map((hunk) => Object.assign(Object.assign({}, hunk), { lines: hunk.lines.map((line, i) => {
    var _a;
    return line.startsWith("\\") || line.endsWith("\r") || ((_a = hunk.lines[i + 1]) === null || _a === void 0 ? void 0 : _a.startsWith("\\")) ? line : line + "\r";
  }) })) });
}
function winToUnix(patch) {
  if (Array.isArray(patch)) {
    return patch.map((p) => winToUnix(p));
  }
  return Object.assign(Object.assign({}, patch), { hunks: patch.hunks.map((hunk) => Object.assign(Object.assign({}, hunk), { lines: hunk.lines.map((line) => line.endsWith("\r") ? line.substring(0, line.length - 1) : line) })) });
}
function isUnix(patch) {
  if (!Array.isArray(patch)) {
    patch = [patch];
  }
  return !patch.some((index) => index.hunks.some((hunk) => hunk.lines.some((line) => !line.startsWith("\\") && line.endsWith("\r"))));
}
function isWin(patch) {
  if (!Array.isArray(patch)) {
    patch = [patch];
  }
  return patch.some((index) => index.hunks.some((hunk) => hunk.lines.some((line) => line.endsWith("\r")))) && patch.every((index) => index.hunks.every((hunk) => hunk.lines.every((line, i) => {
    var _a;
    return line.startsWith("\\") || line.endsWith("\r") || ((_a = hunk.lines[i + 1]) === null || _a === void 0 ? void 0 : _a.startsWith("\\"));
  })));
}

// node_modules/diff/libesm/patch/parse.js
function parsePatch(uniDiff) {
  const diffstr = uniDiff.split(/\n/), list = [];
  let i = 0;
  function isGitDiffHeader(line) {
    return /^diff --git /.test(line);
  }
  function isDiffHeader(line) {
    return isGitDiffHeader(line) || /^Index:\s/.test(line) || /^diff(?: -r \w+)+\s/.test(line);
  }
  function isFileHeader(line) {
    return /^(---|\+\+\+)\s/.test(line);
  }
  function isHunkHeader(line) {
    return /^@@\s/.test(line);
  }
  function parseIndex() {
    var _a;
    const index = {};
    index.hunks = [];
    list.push(index);
    let seenDiffHeader = false;
    while (i < diffstr.length) {
      const line = diffstr[i];
      if (isFileHeader(line) || isHunkHeader(line)) {
        break;
      }
      if (isGitDiffHeader(line)) {
        if (seenDiffHeader) {
          return;
        }
        seenDiffHeader = true;
        index.isGit = true;
        const paths = parseGitDiffHeader(line);
        if (paths) {
          index.oldFileName = paths.oldFileName;
          index.newFileName = paths.newFileName;
        }
        i++;
        while (i < diffstr.length) {
          const extLine = diffstr[i];
          if (isFileHeader(extLine) || isHunkHeader(extLine) || isDiffHeader(extLine)) {
            break;
          }
          const renameFromMatch = /^rename from (.*)/.exec(extLine);
          if (renameFromMatch) {
            index.oldFileName = "a/" + unquoteIfQuoted(renameFromMatch[1]);
            index.isRename = true;
          }
          const renameToMatch = /^rename to (.*)/.exec(extLine);
          if (renameToMatch) {
            index.newFileName = "b/" + unquoteIfQuoted(renameToMatch[1]);
            index.isRename = true;
          }
          const copyFromMatch = /^copy from (.*)/.exec(extLine);
          if (copyFromMatch) {
            index.oldFileName = "a/" + unquoteIfQuoted(copyFromMatch[1]);
            index.isCopy = true;
          }
          const copyToMatch = /^copy to (.*)/.exec(extLine);
          if (copyToMatch) {
            index.newFileName = "b/" + unquoteIfQuoted(copyToMatch[1]);
            index.isCopy = true;
          }
          const newFileModeMatch = /^new file mode (\d+)/.exec(extLine);
          if (newFileModeMatch) {
            index.isCreate = true;
            index.newMode = newFileModeMatch[1];
          }
          const deletedFileModeMatch = /^deleted file mode (\d+)/.exec(extLine);
          if (deletedFileModeMatch) {
            index.isDelete = true;
            index.oldMode = deletedFileModeMatch[1];
          }
          const oldModeMatch = /^old mode (\d+)/.exec(extLine);
          if (oldModeMatch) {
            index.oldMode = oldModeMatch[1];
          }
          const newModeMatch = /^new mode (\d+)/.exec(extLine);
          if (newModeMatch) {
            index.newMode = newModeMatch[1];
          }
          if (/^Binary files /.test(extLine)) {
            index.isBinary = true;
          }
          i++;
        }
        continue;
      } else if (isDiffHeader(line)) {
        if (seenDiffHeader) {
          return;
        }
        seenDiffHeader = true;
        const headerMatch = /^(?:Index:|diff(?: -r \w+)+)\s+/.exec(line);
        if (headerMatch) {
          index.index = line.substring(headerMatch[0].length).trim();
        }
      }
      i++;
    }
    parseFileHeader(index);
    parseFileHeader(index);
    if (index.oldFileName === void 0 !== (index.newFileName === void 0)) {
      throw new Error("Missing " + (index.oldFileName !== void 0 ? '"+++ ..."' : '"--- ..."') + " file header for " + ((_a = index.oldFileName) !== null && _a !== void 0 ? _a : index.newFileName));
    }
    while (i < diffstr.length) {
      const line = diffstr[i];
      if (isDiffHeader(line) || isFileHeader(line) || /^===================================================================/.test(line)) {
        break;
      } else if (isHunkHeader(line)) {
        index.hunks.push(parseHunk());
      } else {
        i++;
      }
    }
  }
  function parseGitDiffHeader(line) {
    const rest = line.substring("diff --git ".length);
    if (rest.startsWith('"')) {
      const oldPath = parseQuotedFileName(rest);
      if (oldPath === null) {
        return null;
      }
      const afterOld = rest.substring(oldPath.rawLength + 1);
      let newFileName;
      if (afterOld.startsWith('"')) {
        const newPath = parseQuotedFileName(afterOld);
        if (newPath === null) {
          return null;
        }
        newFileName = newPath.fileName;
      } else {
        newFileName = afterOld;
      }
      return {
        oldFileName: oldPath.fileName,
        newFileName
      };
    }
    const quoteIdx = rest.indexOf('"');
    if (quoteIdx > 0) {
      const oldFileName = rest.substring(0, quoteIdx - 1);
      const newPath = parseQuotedFileName(rest.substring(quoteIdx));
      if (newPath === null) {
        return null;
      }
      return {
        oldFileName,
        newFileName: newPath.fileName
      };
    }
    if (rest.startsWith("a/")) {
      const splits = [];
      let idx = 0;
      while (true) {
        idx = rest.indexOf(" b/", idx + 1);
        if (idx === -1) {
          break;
        }
        splits.push(idx);
      }
      if (splits.length > 0) {
        const mid = splits[Math.floor(splits.length / 2)];
        return {
          oldFileName: rest.substring(0, mid),
          newFileName: rest.substring(mid + 1)
        };
      }
    }
    return null;
  }
  function unquoteIfQuoted(s) {
    if (s.startsWith('"')) {
      const parsed = parseQuotedFileName(s);
      if (parsed) {
        return parsed.fileName;
      }
    }
    return s;
  }
  function parseQuotedFileName(s) {
    if (!s.startsWith('"')) {
      return null;
    }
    let result = "";
    let j = 1;
    while (j < s.length) {
      if (s[j] === '"') {
        return { fileName: result, rawLength: j + 1 };
      }
      if (s[j] === "\\" && j + 1 < s.length) {
        j++;
        switch (s[j]) {
          case "a":
            result += "\x07";
            break;
          case "b":
            result += "\b";
            break;
          case "f":
            result += "\f";
            break;
          case "n":
            result += "\n";
            break;
          case "r":
            result += "\r";
            break;
          case "t":
            result += "	";
            break;
          case "v":
            result += "\v";
            break;
          case "\\":
            result += "\\";
            break;
          case '"':
            result += '"';
            break;
          case "0":
          case "1":
          case "2":
          case "3":
          case "4":
          case "5":
          case "6":
          case "7": {
            if (j + 2 >= s.length || s[j + 1] < "0" || s[j + 1] > "7" || s[j + 2] < "0" || s[j + 2] > "7") {
              return null;
            }
            const bytes = [parseInt(s.substring(j, j + 3), 8)];
            j += 3;
            while (s[j] === "\\" && s[j + 1] >= "0" && s[j + 1] <= "7") {
              if (j + 3 >= s.length || s[j + 2] < "0" || s[j + 2] > "7" || s[j + 3] < "0" || s[j + 3] > "7") {
                return null;
              }
              bytes.push(parseInt(s.substring(j + 1, j + 4), 8));
              j += 4;
            }
            result += new TextDecoder("utf-8").decode(new Uint8Array(bytes));
            continue;
          }
          // Note that in C, there are also three kinds of hex escape sequences:
          // - \xhh
          // - \uhhhh
          // - \Uhhhhhhhh
          // We do not bother to parse them here because, so far as we know,
          // they are never emitted by any tools that generate unified diff
          // format diffs, and so for now jsdiff does not consider them legal.
          default:
            return null;
        }
      } else {
        result += s[j];
      }
      j++;
    }
    return null;
  }
  function parseFileHeader(index) {
    const fileHeaderMatch = /^(---|\+\+\+)\s+/.exec(diffstr[i]);
    if (fileHeaderMatch) {
      const prefix = fileHeaderMatch[1], data = diffstr[i].substring(3).trim().split("	", 2), header = (data[1] || "").trim();
      let fileName = data[0];
      if (fileName.startsWith('"')) {
        fileName = unquoteIfQuoted(fileName);
      } else {
        fileName = fileName.replace(/\\\\/g, "\\");
      }
      if (prefix === "---") {
        index.oldFileName = fileName;
        index.oldHeader = header;
      } else {
        index.newFileName = fileName;
        index.newHeader = header;
      }
      i++;
    }
  }
  function parseHunk() {
    var _a;
    const chunkHeaderIndex = i, chunkHeaderLine = diffstr[i++], chunkHeader = chunkHeaderLine.split(/@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    const hunk = {
      oldStart: +chunkHeader[1],
      oldLines: typeof chunkHeader[2] === "undefined" ? 1 : +chunkHeader[2],
      newStart: +chunkHeader[3],
      newLines: typeof chunkHeader[4] === "undefined" ? 1 : +chunkHeader[4],
      lines: []
    };
    if (hunk.oldLines === 0) {
      hunk.oldStart += 1;
    }
    if (hunk.newLines === 0) {
      hunk.newStart += 1;
    }
    let addCount = 0, removeCount = 0;
    for (; i < diffstr.length && (removeCount < hunk.oldLines || addCount < hunk.newLines || ((_a = diffstr[i]) === null || _a === void 0 ? void 0 : _a.startsWith("\\"))); i++) {
      const operation = diffstr[i].length == 0 && i != diffstr.length - 1 ? " " : diffstr[i][0];
      if (operation === "+" || operation === "-" || operation === " " || operation === "\\") {
        hunk.lines.push(diffstr[i]);
        if (operation === "+") {
          addCount++;
        } else if (operation === "-") {
          removeCount++;
        } else if (operation === " ") {
          addCount++;
          removeCount++;
        }
      } else {
        throw new Error(`Hunk at line ${chunkHeaderIndex + 1} contained invalid line ${diffstr[i]}`);
      }
    }
    if (!addCount && hunk.newLines === 1) {
      hunk.newLines = 0;
    }
    if (!removeCount && hunk.oldLines === 1) {
      hunk.oldLines = 0;
    }
    if (addCount !== hunk.newLines) {
      throw new Error("Added line count did not match for hunk at line " + (chunkHeaderIndex + 1));
    }
    if (removeCount !== hunk.oldLines) {
      throw new Error("Removed line count did not match for hunk at line " + (chunkHeaderIndex + 1));
    }
    if (i < diffstr.length && diffstr[i] && /^[+ -]/.test(diffstr[i]) && !isFileHeader(diffstr[i])) {
      throw new Error("Hunk at line " + (chunkHeaderIndex + 1) + " has more lines than expected (expected " + hunk.oldLines + " old lines and " + hunk.newLines + " new lines)");
    }
    return hunk;
  }
  while (i < diffstr.length) {
    parseIndex();
  }
  return list;
}

// node_modules/diff/libesm/util/distance-iterator.js
function distance_iterator_default(start, minLine, maxLine) {
  let wantForward = true, backwardExhausted = false, forwardExhausted = false, localOffset = 1;
  return function iterator() {
    if (wantForward && !forwardExhausted) {
      if (backwardExhausted) {
        localOffset++;
      } else {
        wantForward = false;
      }
      if (start + localOffset <= maxLine) {
        return start + localOffset;
      }
      forwardExhausted = true;
    }
    if (!backwardExhausted) {
      if (!forwardExhausted) {
        wantForward = true;
      }
      if (minLine <= start - localOffset) {
        return start - localOffset++;
      }
      backwardExhausted = true;
      return iterator();
    }
    return void 0;
  };
}

// node_modules/diff/libesm/patch/apply.js
function applyPatch(source, patch, options = {}) {
  let patches;
  if (typeof patch === "string") {
    patches = parsePatch(patch);
  } else if (Array.isArray(patch)) {
    patches = patch;
  } else {
    patches = [patch];
  }
  if (patches.length > 1) {
    throw new Error("applyPatch only works with a single input.");
  }
  return applyStructuredPatch(source, patches[0], options);
}
function applyStructuredPatch(source, patch, options = {}) {
  if (options.autoConvertLineEndings || options.autoConvertLineEndings == null) {
    if (hasOnlyWinLineEndings(source) && isUnix(patch)) {
      patch = unixToWin(patch);
    } else if (hasOnlyUnixLineEndings(source) && isWin(patch)) {
      patch = winToUnix(patch);
    }
  }
  const lines = source.split("\n"), hunks = patch.hunks, compareLine = options.compareLine || ((lineNumber, line, operation, patchContent) => line === patchContent), fuzzFactor = options.fuzzFactor || 0;
  let minLine = 0;
  if (fuzzFactor < 0 || !Number.isInteger(fuzzFactor)) {
    throw new Error("fuzzFactor must be a non-negative integer");
  }
  if (!hunks.length) {
    return source;
  }
  let prevLine = "", removeEOFNL = false, addEOFNL = false;
  for (let i = 0; i < hunks[hunks.length - 1].lines.length; i++) {
    const line = hunks[hunks.length - 1].lines[i];
    if (line[0] == "\\") {
      if (prevLine[0] == "+") {
        removeEOFNL = true;
      } else if (prevLine[0] == "-") {
        addEOFNL = true;
      }
    }
    prevLine = line;
  }
  if (removeEOFNL) {
    if (addEOFNL) {
      if (!fuzzFactor && lines[lines.length - 1] == "") {
        return false;
      }
    } else if (lines[lines.length - 1] == "") {
      lines.pop();
    } else if (!fuzzFactor) {
      return false;
    }
  } else if (addEOFNL) {
    if (lines[lines.length - 1] != "") {
      lines.push("");
    } else if (!fuzzFactor) {
      return false;
    }
  }
  function applyHunk(hunkLines, toPos, maxErrors, hunkLinesI = 0, lastContextLineMatched = true, patchedLines = [], patchedLinesLength = 0) {
    let nConsecutiveOldContextLines = 0;
    let nextContextLineMustMatch = false;
    for (; hunkLinesI < hunkLines.length; hunkLinesI++) {
      const hunkLine = hunkLines[hunkLinesI], operation = hunkLine.length > 0 ? hunkLine[0] : " ", content = hunkLine.length > 0 ? hunkLine.substr(1) : hunkLine;
      if (operation === "-") {
        if (compareLine(toPos + 1, lines[toPos], operation, content)) {
          toPos++;
          nConsecutiveOldContextLines = 0;
        } else {
          if (!maxErrors || lines[toPos] == null) {
            return null;
          }
          patchedLines[patchedLinesLength] = lines[toPos];
          return applyHunk(hunkLines, toPos + 1, maxErrors - 1, hunkLinesI, false, patchedLines, patchedLinesLength + 1);
        }
      }
      if (operation === "+") {
        if (!lastContextLineMatched) {
          return null;
        }
        patchedLines[patchedLinesLength] = content;
        patchedLinesLength++;
        nConsecutiveOldContextLines = 0;
        nextContextLineMustMatch = true;
      }
      if (operation === " ") {
        nConsecutiveOldContextLines++;
        patchedLines[patchedLinesLength] = lines[toPos];
        if (compareLine(toPos + 1, lines[toPos], operation, content)) {
          patchedLinesLength++;
          lastContextLineMatched = true;
          nextContextLineMustMatch = false;
          toPos++;
        } else {
          if (nextContextLineMustMatch || !maxErrors) {
            return null;
          }
          return lines[toPos] && (applyHunk(hunkLines, toPos + 1, maxErrors - 1, hunkLinesI + 1, false, patchedLines, patchedLinesLength + 1) || applyHunk(hunkLines, toPos + 1, maxErrors - 1, hunkLinesI, false, patchedLines, patchedLinesLength + 1)) || applyHunk(hunkLines, toPos, maxErrors - 1, hunkLinesI + 1, false, patchedLines, patchedLinesLength);
        }
      }
    }
    patchedLinesLength -= nConsecutiveOldContextLines;
    toPos -= nConsecutiveOldContextLines;
    patchedLines.length = patchedLinesLength;
    return {
      patchedLines,
      oldLineLastI: toPos - 1
    };
  }
  const resultLines = [];
  let prevHunkOffset = 0;
  for (let i = 0; i < hunks.length; i++) {
    const hunk = hunks[i];
    let hunkResult;
    const maxLine = lines.length - hunk.oldLines + fuzzFactor;
    let toPos;
    for (let maxErrors = 0; maxErrors <= fuzzFactor; maxErrors++) {
      toPos = hunk.oldStart + prevHunkOffset - 1;
      const iterator = distance_iterator_default(toPos, minLine, maxLine);
      for (; toPos !== void 0; toPos = iterator()) {
        hunkResult = applyHunk(hunk.lines, toPos, maxErrors);
        if (hunkResult) {
          break;
        }
      }
      if (hunkResult) {
        break;
      }
    }
    if (!hunkResult) {
      return false;
    }
    for (let i2 = minLine; i2 < toPos; i2++) {
      resultLines.push(lines[i2]);
    }
    for (let i2 = 0; i2 < hunkResult.patchedLines.length; i2++) {
      const line = hunkResult.patchedLines[i2];
      resultLines.push(line);
    }
    minLine = hunkResult.oldLineLastI + 1;
    prevHunkOffset = toPos + 1 - hunk.oldStart;
  }
  for (let i = minLine; i < lines.length; i++) {
    resultLines.push(lines[i]);
  }
  return resultLines.join("\n");
}

// node_modules/@deepagents/trajectory/dist/index.js
var import_yaml = __toESM(require_dist(), 1);
import { readFile as readFile2, readdir as readdir2, stat } from "node:fs/promises";
import { dirname as dirname2, isAbsolute, join as join32, resolve } from "node:path";
import { open as open2, readFile as readFile3, readdir as readdir3, stat as stat2 } from "node:fs/promises";
import { basename as basename2, dirname as dirname3, join as join4 } from "node:path";

// node_modules/@zukhruf/sqlite-open/dist/open.js
import { DatabaseSync } from "node:sqlite";

// node_modules/@zukhruf/errors/dist/index.js
var afterCode = new RegExp("(?<=\\[[\\d;]*m|\\\\[bfnrtv]|\\\\x\\p{AHex}{2}|\\\\u\\p{AHex}{4}|%\\p{AHex}{2})", "u").source;
var secretShapes = [
  new RegExp(String.raw`(?<=(?:(?<![a-z0-9])|${afterCode})api[ _-]?key['"]? ?[:=] ?['"]?)(?=[\w.~+/-]*\d)[\w.~+/-]{8,}(?![\w*])`, "iu"),
  /(?<=[?&](?:api[_-]?key|key|access_token|token|sig)=)[^\s&'"]+/iu,
  new RegExp(String.raw`(?<=(?:\b|${afterCode})Bearer )(?=[\w.~+/-]*\d|[\w.~+/-]{20})[\w.~+/-]{10,}=*`, "iu"),
  new RegExp(String.raw`(?:(?<![A-Za-z0-9])|${afterCode})(?:sk[-_]|csk-|gsk_|xai-|hf_|dapi|AIza|AQ\.|vck_|pplx-|nvapi-|r8_|fw_|pa-)[\w-]{16,}`, "u"),
  new RegExp(String.raw`(?:(?<![A-Za-z0-9])|${afterCode})ya29\.[\w.~+/-]{20,}`, "u"),
  new RegExp(String.raw`(?:\b|${afterCode})(?:AKIA|ASIA)[0-9A-Z]{16}\b`, "u"),
  new RegExp(String.raw`(?:(?<![\w-])|${afterCode})eyJ[\w-]{10,}\.[\w-]+\.[\w-]*`, "u")
];
var anySecret = new RegExp(secretShapes.map(({ source, ignoreCase }) => ignoreCase ? `(?i:${source})` : source).join("|"), "gu");

// node_modules/@zukhruf/sqlite-open/dist/write-ahead-log.js
var sizeLimit = 64 * 1024 * 1024;

// node_modules/@zukhruf/sqlite-open/dist/persistent-write-ahead-log.js
var lib = new URL("../lib/", import.meta.url);

// node_modules/@deepagents/trajectory/dist/index.js
var ATIF_SCHEMA_VERSION = "ATIF-v1.8";
var SessionReadError = class extends Error {
  name = "SessionReadError";
  path;
  constructor(path, message, options) {
    super(`${message}: ${path}`, options);
    this.path = path;
  }
};
function* walkSteps(trajectory) {
  const trajectoryId = trajectory.trajectory_id ?? trajectory.session_id;
  if (trajectoryId == null) {
    throw new TypeError(
      "the trajectory has neither a trajectory_id nor a session_id"
    );
  }
  for (const step of trajectory.steps) yield { trajectoryId, step };
  for (const subagent of trajectory.subagent_trajectories ?? []) {
    yield* walkSteps(subagent);
  }
}
function* stepToolCalls(step) {
  for (const call of step.tool_calls ?? []) {
    const result = step.observation?.results.find(
      (candidate) => candidate.source_call_id === call.tool_call_id && candidate.content != null
    );
    yield { call, result };
  }
}
function* walkToolCalls(trajectory) {
  for (const { trajectoryId, step } of walkSteps(trajectory)) {
    if (step.source !== "agent") continue;
    for (const { call, result } of stepToolCalls(step)) {
      yield { trajectoryId, step, call, result };
    }
  }
}
function resultText(content) {
  if (typeof content === "string") return content;
  return (content ?? []).flatMap((part) => part.type === "text" ? [part.text] : []).join("\n");
}
function toolCallFacts(trajectory, read) {
  return [...walkToolCalls(trajectory)].map(
    ({ trajectoryId, step, call, result }) => {
      const base = {
        trajectoryId,
        stepId: step.step_id,
        ...step.timestamp ? { timestamp: step.timestamp } : {},
        toolCallId: call.tool_call_id,
        tool: call.function_name,
        arguments: call.arguments
      };
      if (result === void 0) return { kind: "unreturned", ...base };
      const { isError, timestamp } = read(result);
      return {
        kind: "returned",
        ...base,
        result: resultText(result.content),
        isError,
        ...timestamp ? { resultTimestamp: timestamp } : {}
      };
    }
  );
}
var INTERRUPTS = /* @__PURE__ */ new Map([
  ["[Request interrupted by user]", "response"],
  ["[Request interrupted by user for tool use]", "tool_use"]
]);
var PASTED = /<pasted_content(?:\s[^>]*)?>([\s\S]*?)<\/pasted_content(?:\s[^>]*)?>/g;
function claudeCodeInterrupts(trajectory) {
  return [...walkSteps(trajectory)].flatMap(({ trajectoryId, step }) => {
    const during = interruptDuring(step);
    return during ? [{ trajectoryId, stepId: step.step_id, during }] : [];
  });
}
function claudeCodeToolDenials(trajectory) {
  return [...callResults(trajectory)].flatMap(
    (call) => {
      const denialKind = call.claudeCode?.tool_denial_kind;
      if (typeof denialKind !== "string") return [];
      const text3 = resultText(call.result.content);
      const decision = rejection(record(call.claudeCode?.permission_decision));
      const located = {
        trajectoryId: call.trajectoryId,
        stepId: call.stepId,
        toolCallId: call.toolCallId,
        tool: call.tool
      };
      if (decision?.reasonType === "hook") {
        const event = decision.reasonCode?.replace(/^hook:/, "") ?? "";
        const prefix = `${event}:${call.tool} hook error: `;
        return [
          {
            kind: "hook",
            ...located,
            event,
            reason: text3.startsWith(prefix) ? text3.slice(prefix.length) : text3
          }
        ];
      }
      return [
        {
          kind: "permission",
          ...located,
          denialKind,
          ...decision ? { decision } : {},
          message: text3
        }
      ];
    }
  );
}
function claudeCodeAnswers(trajectory) {
  return [...callResults(trajectory)].flatMap((call) => {
    if (call.tool !== "AskUserQuestion") return [];
    if (call.claudeCode?.tool_denial_kind !== void 0) return [];
    const result = record(call.claudeCode?.tool_use_result);
    const answers = record(result?.answers);
    if (!answers) return [];
    const annotations = record(result?.annotations);
    const questions = Array.isArray(result?.questions) ? result.questions : [];
    return [
      {
        trajectoryId: call.trajectoryId,
        stepId: call.stepId,
        toolCallId: call.toolCallId,
        answers: questions.flatMap((entry) => {
          const question = record(entry)?.question;
          if (typeof question !== "string") return [];
          const chosen = answers[question];
          if (typeof chosen !== "string") return [];
          const notes = record(annotations?.[question])?.notes;
          return [
            {
              question,
              answer: chosen,
              ...typeof notes === "string" ? { notes } : {}
            }
          ];
        })
      }
    ];
  });
}
function claudeCodePrompts(trajectory) {
  return [...walkSteps(trajectory)].flatMap(
    ({ trajectoryId, step }) => {
      if (step.source !== "user" || typeof step.message !== "string") return [];
      const origin = record(step.extra?.claude_code)?.origin;
      if (origin !== void 0 && origin !== "human") return [];
      const located = { trajectoryId, stepId: step.step_id };
      const message = step.message;
      const bash = /^\s*<bash-input>([\s\S]*?)<\/bash-input>/.exec(message);
      if (bash) return [{ form: "bash", ...located, text: bash[1] ?? "" }];
      const name = /<command-name>([\s\S]*?)<\/command-name>/.exec(message);
      if (name && /^\s*<command-(?:name|message)>/.test(message)) {
        const command = name[1] ?? "";
        const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(message)?.[1] ?? "";
        return [
          {
            form: "command",
            ...located,
            text: args === "" ? command : `${command} ${args}`,
            name: command,
            args
          }
        ];
      }
      if (origin !== "human") return [];
      const pasted = [];
      const text3 = message.replace(PASTED, (_block, content) => {
        pasted.push(content.trim());
        return "";
      });
      return [{ form: "typed", ...located, text: text3.trim(), pasted }];
    }
  );
}
function interruptDuring(step) {
  if (step.source !== "user" || typeof step.message !== "string") {
    return void 0;
  }
  if (record(step.extra?.claude_code)?.origin !== void 0) return void 0;
  return INTERRUPTS.get(step.message);
}
function* callResults(trajectory) {
  for (const { trajectoryId, step, call, result } of walkToolCalls(
    trajectory
  )) {
    if (result === void 0) continue;
    yield {
      trajectoryId,
      stepId: step.step_id,
      toolCallId: call.tool_call_id,
      tool: call.function_name,
      result,
      claudeCode: record(result.extra?.claude_code)
    };
  }
}
function rejection(decision) {
  if (decision?.decision !== "reject" || typeof decision.source !== "string") {
    return void 0;
  }
  const optional = ["reasonType", "reasonCode", "ruleSource", "classifierCategory"].flatMap((key) => {
    const value = decision[key];
    return typeof value === "string" ? [[key, value]] : [];
  });
  return {
    decision: "reject",
    source: decision.source,
    ...Object.fromEntries(optional)
  };
}
function record(value) {
  return isRecord(value) ? value : void 0;
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
var claudeCodeFacts = {
  interrupts: (trajectory) => claudeCodeInterrupts(trajectory).map(({ trajectoryId, stepId }) => ({
    trajectoryId,
    stepId
  })),
  toolDenials: (trajectory) => claudeCodeToolDenials(trajectory).map((denial) => ({
    trajectoryId: denial.trajectoryId,
    stepId: denial.stepId,
    toolCallId: denial.toolCallId,
    tool: denial.tool,
    by: denial.kind,
    reason: denial.kind === "hook" ? denial.reason : denial.message
  })),
  answers: (trajectory) => claudeCodeAnswers(trajectory).map(({ trajectoryId, stepId, answers }) => ({
    trajectoryId,
    stepId,
    answers
  })),
  prompts: (trajectory) => claudeCodePrompts(trajectory).map(
    ({ trajectoryId, stepId, form, text: text3 }) => ({
      trajectoryId,
      stepId,
      form,
      text: text3
    })
  ),
  toolCalls: (trajectory) => toolCallFacts(trajectory, (result) => {
    const claudeCode = record2(result.extra?.claude_code);
    const timestamp = claudeCode?.timestamp;
    return {
      isError: claudeCode?.is_error === true,
      ...typeof timestamp === "string" && !Number.isNaN(Date.parse(timestamp)) ? { timestamp } : {}
    };
  })
};
function record2(value) {
  return isRecord2(value) ? value : void 0;
}
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
var SUBAGENT_FILE = /^agent-(.+)\.jsonl$/;
var ClaudeCodeSession = class {
  sessionId;
  transcriptPath;
  /**
   * The session of a main transcript path, such as a hook's `transcript_path`.
   * Throws `TypeError` when the path is not a `<session-id>.jsonl` outside a
   * `subagents/` folder, as `new URL` throws on a bad URL.
   */
  constructor(transcriptPath) {
    const name = basename(transcriptPath);
    if (!name.endsWith(".jsonl") || basename(dirname(transcriptPath)) === "subagents") {
      throw new TypeError(
        `not a Claude Code main transcript (expected <session-id>.jsonl; a subagent file is a ClaudeCodeSubagent): ${transcriptPath}`
      );
    }
    this.sessionId = name.slice(0, -".jsonl".length);
    this.transcriptPath = transcriptPath;
  }
  /** The folder that holds this session's subagent transcripts. */
  get subagentsPath() {
    return join3(dirname(this.transcriptPath), this.sessionId, "subagents");
  }
  /** The folder where Claude Code saves this session's tool outputs too large for the transcript. */
  get toolResultsPath() {
    return join3(dirname(this.transcriptPath), this.sessionId, "tool-results");
  }
  /** The memory folder of this session's project, beside its transcript. */
  get memoryPath() {
    return join3(dirname(this.transcriptPath), "memory");
  }
};
var ClaudeCodeSubagent = class {
  agentId;
  /** The session that started this subagent. */
  sessionId;
  transcriptPath;
  /**
   * The subagent of a subagent transcript path, such as a hook's
   * `agent_transcript_path`. Throws `TypeError` when the path is not
   * `<session-id>/subagents/agent-<id>.jsonl`, as `new URL` throws on a bad URL.
   */
  constructor(transcriptPath) {
    const match = SUBAGENT_FILE.exec(basename(transcriptPath));
    const subagents = dirname(transcriptPath);
    if (!match || basename(subagents) !== "subagents") {
      throw new TypeError(
        `not a Claude Code subagent transcript (expected <session-id>/subagents/agent-<id>.jsonl): ${transcriptPath}`
      );
    }
    this.agentId = match[1];
    this.sessionId = basename(dirname(subagents));
    this.transcriptPath = transcriptPath;
  }
  /** The `.meta.json` file beside the transcript, which names the call that spawned it. */
  get metaPath() {
    return this.transcriptPath.replace(/\.jsonl$/, ".meta.json");
  }
  /** ATIF's per-document id of this subagent's trajectory. */
  get trajectoryId() {
    return `agent-${this.agentId}`;
  }
};
var ClaudeCodeAdapter = class {
  agent = "claude-code";
  facts = claudeCodeFacts;
  async read(session, options = {}) {
    const path = session.transcriptPath;
    let text3;
    try {
      text3 = await readFile(path, "utf8");
    } catch (cause) {
      throw new SessionReadError(path, "could not read the transcript", {
        cause
      });
    }
    const diagnostics = [];
    const steps = [];
    const messages = /* @__PURE__ */ new Map();
    const calls = /* @__PURE__ */ new Map();
    const meta = {};
    const unmapped = /* @__PURE__ */ new Map();
    let version;
    const isMain = session instanceof ClaudeCodeSession;
    for (const { entry, line } of entries(text3, path, diagnostics)) {
      version ??= stringOr(entry.version);
      if (isMain && entry.isSidechain === true) {
        diagnostics.push({
          code: "sidechain_entry",
          path,
          line,
          message: "an isSidechain row inside a main transcript belongs to a subagent"
        });
        continue;
      }
      if (entry.type === "assistant") {
        const step = agentStep(entry, messages, steps.length + 1);
        if (step.step_id === steps.length + 1) steps.push(step);
        for (const call of step.tool_calls ?? [])
          calls.set(call.tool_call_id, step);
      } else if (entry.type === "user" && toolResults(entry).length > 0) {
        for (const block of toolResults(entry)) {
          const id = stringOr(block.tool_use_id) ?? "";
          const caller = calls.get(id);
          if (!caller) {
            diagnostics.push({
              code: "orphan_tool_result",
              path,
              line,
              message: `no call ${id} in the transcript for this tool result`
            });
            continue;
          }
          caller.observation ??= { results: [] };
          caller.observation.results.push(observationResult(entry, block));
        }
      } else if (entry.type === "user") {
        steps.push(personStep(entry, steps.length + 1));
      } else if (entry.type === "attachment" && record3(entry.attachment)?.type === "queued_command") {
        steps.push(queuedStep(entry, steps.length + 1));
      } else if (entry.type === "attachment") {
        steps.push(attachmentStep(entry, steps.length + 1));
      } else if (entry.type === "system") {
        steps.push(systemRowStep(entry, steps.length + 1));
      } else if (!collectSessionEntry(entry, meta)) {
        const type = stringOr(entry.type);
        unmapped.set(type, (unmapped.get(type) ?? 0) + 1);
      }
    }
    for (const [entryType, count] of unmapped) {
      diagnostics.push(
        entryType === void 0 ? {
          code: "unmapped_entry",
          path,
          count,
          message: `${count} entries without a type are bookkeeping with no step`
        } : {
          code: "unmapped_entry",
          path,
          entryType,
          count,
          message: `${count} ${entryType} entries are bookkeeping with no step`
        }
      );
    }
    const [first, ...rest] = steps;
    if (!first) {
      throw new SessionReadError(path, "the transcript holds no step");
    }
    const model = steps.find(
      (step) => step.source === "agent" && step.model_name != null
    )?.model_name;
    const trajectory = {
      schema_version: ATIF_SCHEMA_VERSION,
      ...isMain ? {
        session_id: options.run?.id ?? session.sessionId,
        ...options.run?.continuedBy ? { continued_trajectory_ref: options.run.continuedBy } : {}
      } : {
        session_id: session.sessionId,
        trajectory_id: session.trajectoryId
      },
      agent: {
        name: this.agent,
        version: version ?? "unknown",
        ...model ? { model_name: model } : {}
      },
      steps: [first, ...rest],
      final_metrics: finalMetrics(steps),
      ...Object.keys(meta).length > 0 ? { extra: { claude_code: meta } } : {}
    };
    if (isMain && options.subagents !== false) {
      const embedded = await this.#subagents(session, trajectory, diagnostics);
      if (embedded.length > 0) trajectory.subagent_trajectories = embedded;
    }
    return { trajectory, diagnostics };
  }
  /**
   * Each `<session>/subagents/agent-*.jsonl`, in name order, as an embedded
   * trajectory. The spawning call's result refers to it through the meta
   * file's `toolUseId`, searched in the root and in every other subagent, so a
   * subagent that another subagent started links too.
   */
  async #subagents(session, root, diagnostics) {
    let names;
    try {
      names = await readdir(session.subagentsPath);
    } catch (error) {
      if (errnoCode(error) === "ENOENT") return [];
      throw new SessionReadError(
        session.subagentsPath,
        "could not list the subagents",
        {
          cause: error
        }
      );
    }
    const embedded = [];
    for (const name of names.filter((file) => /^agent-.+\.jsonl$/.test(file)).toSorted()) {
      const subagent = new ClaudeCodeSubagent(
        join2(session.subagentsPath, name)
      );
      try {
        const result = await this.read(subagent, { subagents: false });
        diagnostics.push(...result.diagnostics);
        embedded.push({ subagent, trajectory: result.trajectory });
      } catch (error) {
        if (!(error instanceof SessionReadError)) throw error;
        diagnostics.push({
          code: "unreadable_subagent",
          path: subagent.transcriptPath,
          message: error.message
        });
      }
    }
    const results = /* @__PURE__ */ new Map();
    for (const trajectory of [
      root,
      ...embedded.map((entry) => entry.trajectory)
    ]) {
      for (const step of trajectory.steps) {
        for (const result of step.observation?.results ?? []) {
          if (result.source_call_id) results.set(result.source_call_id, result);
        }
      }
    }
    for (const { subagent, trajectory } of embedded) {
      const spawnedBy = stringOr(
        record3(await readJson(subagent.metaPath))?.toolUseId
      );
      const result = spawnedBy ? results.get(spawnedBy) : void 0;
      if (!result) {
        diagnostics.push({
          code: "unlinked_subagent",
          path: subagent.transcriptPath,
          message: spawnedBy ? `no result of call ${spawnedBy} spawned this subagent` : "no meta file names the call that spawned this subagent"
        });
        continue;
      }
      result.subagent_trajectory_ref = [
        ...result.subagent_trajectory_ref ?? [],
        {
          trajectory_id: trajectory.trajectory_id,
          session_id: trajectory.session_id
        }
      ];
    }
    return embedded.map((entry) => entry.trajectory);
  }
};
function personStep(entry, stepId) {
  const origin = record3(entry.origin)?.kind;
  const isMeta2 = entry.isMeta === true;
  const content = record3(entry.message)?.content;
  const message = resultText(
    typeof content === "string" ? content : textParts(content)
  );
  const claudeCode = {
    ...identity(entry),
    ...typeof origin === "string" ? { origin } : {},
    ...isMeta2 ? { is_meta: true } : {},
    ...typeof entry.sourceToolUseID === "string" ? { source_tool_use_id: entry.sourceToolUseID } : {}
  };
  const source = typeof origin === "string" || !isMeta2 ? "user" : "system";
  return {
    step_id: stepId,
    source,
    timestamp: stringOr(entry.timestamp),
    message,
    extra: { claude_code: claudeCode }
  };
}
function agentStep(entry, messages, nextStepId) {
  const message = record3(entry.message) ?? {};
  const id = stringOr(message.id) ?? stringOr(entry.uuid) ?? String(nextStepId);
  let known = messages.get(id);
  if (!known) {
    const claudeCode2 = { ...identity(entry), message_id: id };
    known = {
      claudeCode: claudeCode2,
      step: {
        step_id: nextStepId,
        source: "agent",
        timestamp: stringOr(entry.timestamp),
        message: "",
        extra: { claude_code: claudeCode2 }
      }
    };
    messages.set(id, known);
  }
  const { step, claudeCode } = known;
  const model = stringOr(message.model);
  if (model && model !== SYNTHETIC_MODEL) step.model_name = model;
  const requestId = stringOr(entry.requestId);
  if (requestId) claudeCode.request_id = requestId;
  const stopReason = stringOr(message.stop_reason);
  if (stopReason) claudeCode.stop_reason = stopReason;
  const usage = record3(message.usage);
  if (usage) step.metrics = new Usage(usage).metrics();
  for (const block of Array.isArray(message.content) ? message.content : []) {
    const part = record3(block);
    if (part?.type === "text" && typeof part.text === "string") {
      step.message = step.message === "" ? part.text : `${String(step.message)}
${part.text}`;
    } else if (part?.type === "thinking" && typeof part.thinking === "string") {
      step.reasoning_content = step.reasoning_content == null ? part.thinking : `${step.reasoning_content}
${part.thinking}`;
    } else if (part?.type === "tool_use") {
      step.tool_calls ??= [];
      step.tool_calls.push({
        tool_call_id: stringOr(part.id) ?? "",
        function_name: stringOr(part.name) ?? "",
        arguments: record3(part.input) ?? {}
      });
    }
  }
  return step;
}
var SYNTHETIC_MODEL = "<synthetic>";
var Usage = class {
  #input;
  #cacheCreation;
  #cacheRead;
  #output;
  constructor(usage) {
    this.#input = numberOr(usage.input_tokens);
    this.#cacheCreation = numberOr(usage.cache_creation_input_tokens);
    this.#cacheRead = numberOr(usage.cache_read_input_tokens);
    this.#output = numberOr(usage.output_tokens);
  }
  metrics() {
    return {
      prompt_tokens: this.#input + this.#cacheCreation + this.#cacheRead,
      completion_tokens: this.#output,
      cached_tokens: this.#cacheRead,
      extra: {
        input_tokens: this.#input,
        cache_creation_input_tokens: this.#cacheCreation,
        cache_read_input_tokens: this.#cacheRead
      }
    };
  }
};
function toolResults(entry) {
  const content = record3(entry.message)?.content;
  return Array.isArray(content) ? content.flatMap(
    (block) => isRecord3(block) && block.type === "tool_result" ? [block] : []
  ) : [];
}
function observationResult(entry, block) {
  const content = typeof block.content === "string" ? block.content : textParts(block.content);
  return {
    source_call_id: stringOr(block.tool_use_id),
    content,
    extra: {
      claude_code: {
        ...identity(entry),
        is_error: block.is_error === true,
        ...entry.toolUseResult === void 0 ? {} : { tool_use_result: entry.toolUseResult },
        ...typeof entry.toolDenialKind === "string" ? { tool_denial_kind: entry.toolDenialKind } : {},
        ...isRecord3(entry.permissionDecision) ? { permission_decision: entry.permissionDecision } : {}
      }
    }
  };
}
function textParts(content) {
  if (!Array.isArray(content)) return [];
  return content.flatMap(
    (block) => isRecord3(block) && block.type === "text" && typeof block.text === "string" ? [{ type: "text", text: block.text }] : []
  );
}
function numberOr(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
function attachmentStep(entry, stepId) {
  const attachment = record3(entry.attachment) ?? {};
  const content = attachment.content;
  let message = "";
  if (Array.isArray(content)) {
    message = content.filter((part) => typeof part === "string").join("\n");
  } else if (typeof content === "string") {
    message = content;
  }
  return {
    step_id: stepId,
    source: "system",
    timestamp: stringOr(entry.timestamp),
    message,
    extra: { claude_code: { ...identity(entry), attachment } }
  };
}
function systemRowStep(entry, stepId) {
  return {
    step_id: stepId,
    source: "system",
    timestamp: stringOr(entry.timestamp),
    message: typeof entry.content === "string" ? entry.content : "",
    extra: { claude_code: { ...identity(entry), system: entry } }
  };
}
function collectSessionEntry(entry, meta) {
  switch (entry.type) {
    case "derived-from":
      meta.derived_from = Array.isArray(entry.sessions) ? entry.sessions : [];
      return true;
    case "ai-title":
      if (typeof entry.aiTitle === "string") meta.ai_title = entry.aiTitle;
      return true;
    case "custom-title":
      if (typeof entry.customTitle === "string")
        meta.custom_title = entry.customTitle;
      return true;
    case "summary":
      if (typeof entry.summary === "string") {
        const summaries = Array.isArray(meta.summaries) ? meta.summaries : [];
        meta.summaries = [...summaries, entry.summary];
      }
      return true;
    case "pr-link": {
      const links = Array.isArray(meta.pr_links) ? meta.pr_links : [];
      meta.pr_links = [...links, entry];
      return true;
    }
    default:
      return false;
  }
}
function finalMetrics(steps) {
  let prompt = 0;
  let completion = 0;
  let cached = 0;
  for (const step of steps) {
    if (step.source !== "agent" || !step.metrics) continue;
    prompt += step.metrics.prompt_tokens ?? 0;
    completion += step.metrics.completion_tokens ?? 0;
    cached += step.metrics.cached_tokens ?? 0;
  }
  return {
    total_prompt_tokens: prompt,
    total_completion_tokens: completion,
    total_cached_tokens: cached,
    total_steps: steps.length
  };
}
function queuedStep(entry, stepId) {
  const attachment = record3(entry.attachment) ?? {};
  const origin = record3(attachment.origin)?.kind;
  return {
    step_id: stepId,
    source: "user",
    timestamp: stringOr(entry.timestamp),
    message: typeof attachment.prompt === "string" ? attachment.prompt : "",
    extra: {
      claude_code: {
        ...identity(entry),
        ...typeof origin === "string" ? { origin } : {},
        queued: true
      }
    }
  };
}
function identity(entry) {
  const keys = {
    uuid: entry.uuid,
    parent_uuid: entry.parentUuid,
    timestamp: entry.timestamp,
    cwd: entry.cwd,
    entrypoint: entry.entrypoint,
    prompt_id: entry.promptId
  };
  return Object.fromEntries(
    Object.entries(keys).filter(([, value]) => value !== void 0)
  );
}
function isRecord3(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function record3(value) {
  return isRecord3(value) ? value : void 0;
}
function errnoCode(error) {
  return isRecord3(error) ? error.code : void 0;
}
function stringOr(value) {
  return typeof value === "string" ? value : void 0;
}
function* entries(text3, path, diagnostics) {
  const lines = text3.split("\n");
  for (const [index, raw] of lines.entries()) {
    if (raw.trim() === "") continue;
    const line = index + 1;
    const entry = parseObject(raw);
    if (entry) {
      yield { entry, line };
    } else if (index === lines.length - 1) {
      diagnostics.push({
        code: "partial_last_line",
        path,
        line,
        message: "the last line is not yet complete JSON; the agent may still be writing it"
      });
    } else {
      diagnostics.push({
        code: "invalid_json_line",
        path,
        line,
        message: "the line is not a JSON object"
      });
    }
  }
}
function parseObject(raw) {
  try {
    const value = JSON.parse(raw);
    return record3(value);
  } catch {
    return void 0;
  }
}
async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return void 0;
  }
}
var INDEX = "MEMORY.md";
var INDEX_LINES = 200;
var INDEX_CHARACTERS = 25e3;
var TYPES = [
  "user",
  "feedback",
  "project",
  "reference"
];
var FENCE = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;
var ClaudeCodeMemoryFolder = class {
  path;
  constructor(options) {
    this.path = options.path;
  }
  /**
   * Every `*.md` file directly in the folder, sorted by name. `MEMORY.md` is
   * the index; other `MEMORY*.md` files are skipped, as are subfolders
   * (`team/`, `logs/`, …), as Claude Code skips them. A file that fails to
   * parse is a diagnostic, never a record (ADR 0011).
   */
  async read() {
    const entries2 = await readdir2(this.path, { withFileTypes: true });
    const memories = [];
    const diagnostics = [];
    let index;
    for (const entry of entries2.toSorted(
      (a, b) => a.name.localeCompare(b.name)
    )) {
      if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
      const path = join32(this.path, entry.name);
      if (entry.name === INDEX) {
        const text4 = await readFile2(path, "utf8");
        index = { path, text: text4, loaded: loadedPart(text4) };
        continue;
      }
      if (entry.name.startsWith("MEMORY")) continue;
      const [text3, info] = await Promise.all([
        readFile2(path, "utf8"),
        stat(path)
      ]);
      const parsed = parseMemory(path, text3, info.mtime);
      if ("code" in parsed) diagnostics.push(parsed);
      else memories.push(parsed);
    }
    return { memories, index, diagnostics };
  }
  /**
   * What one trajectory did to this folder's files: its steps in order, then
   * each embedded subagent's, depth first. A file is in the folder when its
   * absolute path is a `*.md` directly inside `path`. Writes and edits come
   * from the stamped `toolUseResult`, never the tool input; an errored call,
   * a `staged` write (not written) and a call with no result are no event.
   * A write whose `before` differs from the previous write's `after` for that
   * file (in step time) is a `memory_changed_outside_tools` diagnostic.
   */
  activity(trajectory) {
    const folder = resolve(this.path);
    const events = [];
    const writes = [];
    for (const { trajectoryId, step } of walkSteps(trajectory)) {
      for (const event of stepActivity(step, trajectoryId, folder)) {
        events.push(event);
        if (event.kind !== "read" && event.kind !== "recalled") {
          writes.push({ event, timestamp: step.timestamp ?? "" });
        }
      }
    }
    return { events, diagnostics: changedOutsideTools(writes) };
  }
};
function stepActivity(step, trajectoryId, folder) {
  if (step.source === "system") {
    const attachment = record4(record4(step.extra?.claude_code)?.attachment);
    if (attachment?.type !== "relevant_memories") return [];
    const memories = Array.isArray(attachment.memories) ? attachment.memories : [];
    return memories.flatMap((memory) => {
      const path = inFolder(record4(memory)?.path, folder);
      return path === void 0 ? [] : [{ kind: "recalled", path, trajectoryId, stepId: step.step_id }];
    });
  }
  if (step.source !== "agent") return [];
  return [...stepToolCalls(step)].flatMap(({ call, result }) => {
    const path = inFolder(call.arguments.file_path, folder);
    if (path === void 0) return [];
    const event = callActivity(result, call.tool_call_id, call.function_name);
    return event === void 0 ? [] : [{ ...event, path, trajectoryId, stepId: step.step_id }];
  });
}
function callActivity(observed, toolCallId, tool) {
  const claudeCode = record4(observed?.extra?.claude_code);
  if (claudeCode === void 0 || claudeCode.is_error === true) {
    return void 0;
  }
  if (tool === "Read") return { kind: "read", toolCallId };
  const result = record4(claudeCode.tool_use_result);
  if (result === void 0) return void 0;
  const before = typeof result.originalFile === "string" ? result.originalFile : null;
  if (tool === "Write") {
    if (result.staged === true || typeof result.content !== "string" || result.type !== "create" && result.type !== "update") {
      return void 0;
    }
    return {
      kind: result.type === "create" ? "created" : "updated",
      toolCallId,
      after: result.content,
      before
    };
  }
  if (tool === "Edit") {
    const after = before !== null && Array.isArray(result.structuredPatch) ? patched(before, result.structuredPatch) ?? null : null;
    return { kind: "edited", toolCallId, after, before };
  }
  return void 0;
}
function inFolder(value, folder) {
  if (typeof value !== "string" || !isAbsolute(value)) return void 0;
  const path = resolve(value);
  return path.endsWith(".md") && dirname2(path) === folder ? path : void 0;
}
function patched(text3, hunks) {
  if (!hunks.every(isHunk)) return void 0;
  const result = applyPatch(text3, {
    oldFileName: void 0,
    newFileName: void 0,
    oldHeader: void 0,
    newHeader: void 0,
    hunks
  });
  return result === false ? void 0 : result;
}
function isHunk(value) {
  const hunk = record4(value);
  return typeof hunk?.oldStart === "number" && typeof hunk.oldLines === "number" && typeof hunk.newStart === "number" && typeof hunk.newLines === "number" && Array.isArray(hunk.lines) && hunk.lines.every((line) => typeof line === "string");
}
function changedOutsideTools(writes) {
  const diagnostics = [];
  const last = /* @__PURE__ */ new Map();
  for (const { event } of writes.toSorted(
    (a, b) => a.timestamp.localeCompare(b.timestamp)
  )) {
    const previous = last.get(event.path);
    if (previous?.after != null && event.before !== null && event.before !== previous.after) {
      diagnostics.push({
        code: "memory_changed_outside_tools",
        path: event.path,
        message: `the file changed outside the tools between step ${previous.stepId} of ${previous.trajectoryId} and step ${event.stepId} of ${event.trajectoryId}: the later write's before is not the earlier write's after`
      });
    }
    last.set(event.path, event);
  }
  return diagnostics;
}
function record4(value) {
  return isRecord4(value) ? value : void 0;
}
function parseMemory(path, text3, changed) {
  const content = text3.replace(/^\uFEFF/, "");
  const fence = FENCE.exec(content);
  if (fence === null) {
    return {
      code: "invalid_memory_frontmatter",
      path,
      message: "the file does not open with a --- fenced frontmatter block"
    };
  }
  let frontmatter;
  try {
    frontmatter = import_yaml.default.parse(fence[1] ?? "");
  } catch (error) {
    return {
      code: "invalid_memory_frontmatter",
      path,
      message: `the frontmatter is not valid YAML: ${Error.isError(error) ? error.message : String(error)}`
    };
  }
  if (!isRecord4(frontmatter)) {
    return {
      code: "invalid_memory_frontmatter",
      path,
      message: "the frontmatter is not a YAML mapping"
    };
  }
  const metadata = isRecord4(frontmatter.metadata) ? frontmatter.metadata : void 0;
  const layout = metadata !== void 0 && "type" in metadata ? "metadata" : "flat";
  const stamps = layout === "metadata" ? metadata : frontmatter;
  const { name, description } = frontmatter;
  const type = stamps?.type;
  if (typeof name !== "string" || name.trim() === "") {
    return field(path, "name is missing or empty");
  }
  if (typeof description !== "string" || description.trim() === "") {
    return field(path, "description is missing or empty");
  }
  if (!isMemoryType(type)) {
    return field(
      path,
      `type ${JSON.stringify(type)} is not user, feedback, project or reference`
    );
  }
  return {
    path,
    name,
    description,
    type,
    body: content.slice(fence[0].length).replace(/^\n+/, ""),
    layout,
    originSessionId: typeof stamps?.originSessionId === "string" ? stamps.originSessionId : void 0,
    modified: toDate(stamps?.modified),
    changed,
    frontmatter
  };
}
function field(path, message) {
  return { code: "invalid_memory_field", path, message };
}
function toDate(value) {
  if (value instanceof Date) return value;
  if (typeof value !== "string") return void 0;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? void 0 : date;
}
function loadedPart(text3) {
  const trimmed = text3.trim();
  let loaded = trimmed.split("\n").slice(0, INDEX_LINES).join("\n");
  if (loaded.length > INDEX_CHARACTERS) {
    const cut = loaded.lastIndexOf("\n", INDEX_CHARACTERS);
    loaded = loaded.slice(0, cut > 0 ? cut : INDEX_CHARACTERS);
  }
  return loaded;
}
function isMemoryType(value) {
  return TYPES.some((type) => type === value);
}
function isRecord4(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
var HEAD_BYTES = 64 * 1024;
var ClaudeCodeStore = class {
  root;
  adapter = new ClaudeCodeAdapter();
  constructor(options) {
    this.root = options.root;
  }
  /**
   * Each main transcript (`projects/<project>/<id>.jsonl`) changed at or after
   * `since`, newest first, with the first `cwd` and `entrypoint` of its first
   * 64 KB (ADR 0008's amendment). A session changed when its main transcript
   * or one of its subagent transcripts did. It never reads a whole transcript,
   * and subagent transcripts are not sessions.
   */
  async *sessions(options) {
    const since = options.since.getTime();
    const found = [];
    for (const project of await this.#projects()) {
      for (const name of await listOrEmpty(project)) {
        if (!name.endsWith(".jsonl")) continue;
        const session = new ClaudeCodeSession(join4(project, name));
        const subagents = session.subagentsPath;
        const subagentTimes = await Promise.all(
          (await listOrEmpty(subagents)).filter((file) => file.endsWith(".jsonl")).map(async (file) => (await stat2(join4(subagents, file))).mtimeMs)
        );
        const changed = Math.max(
          (await stat2(session.transcriptPath)).mtimeMs,
          ...subagentTimes
        );
        if (changed >= since) found.push({ session, changed });
      }
    }
    for (const { session, changed } of found.toSorted(
      (a, b) => b.changed - a.changed
    )) {
      const { cwd, entrypoint } = await head(session.transcriptPath);
      yield {
        session,
        id: session.sessionId,
        cwd,
        entrypoint,
        headless: entrypoint === "sdk-cli",
        changed: new Date(changed)
      };
    }
  }
  /**
   * Each `Write` and `Edit` the trajectory made to its project's memory
   * folder (`projects/<project>/memory`, beside the transcript), from
   * `ClaudeCodeMemoryFolder.activity()`'s created, updated and edited events.
   * A folder that `autoMemoryDirectory` moves elsewhere is not followed.
   */
  async memoryWrites(listing, trajectory) {
    const folder = new ClaudeCodeMemoryFolder({
      path: listing.session.memoryPath
    });
    const { events, diagnostics } = folder.activity(trajectory);
    const writes = events.flatMap(
      (event) => event.kind === "read" || event.kind === "recalled" ? [] : [
        {
          trajectoryId: event.trajectoryId,
          stepId: event.stepId,
          toolCallId: event.toolCallId,
          path: event.path,
          kind: event.kind,
          after: event.after,
          before: event.before
        }
      ]
    );
    return { writes, diagnostics };
  }
  /**
   * The full text of each tool output the trajectory and its subagents saved
   * to `tool-results/`, from the file the result's `toolUseResult.persistedOutputPath`
   * names, or else its `<persisted-output>` preview header (WebFetch records
   * no path). The file is found by its name in the main session's own
   * `projects/<project>/<id>/tool-results/`, a subagent's too, never at the
   * recorded absolute path, which goes stale when a project folder moves. A
   * `.json` file holds content blocks, whose text parts are joined; any other
   * file is UTF-8 text. A file that is gone gives a `missing_persisted_output`
   * diagnostic; any other read error throws.
   */
  async persistedOutputs(listing, trajectory) {
    const toolResults2 = listing.session.toolResultsPath;
    const outputs = [];
    const diagnostics = [];
    for (const { trajectoryId, step, call, result } of walkToolCalls(
      trajectory
    )) {
      if (result === void 0) continue;
      const pointer = persistedOutputPath(result);
      if (pointer === void 0) continue;
      const path = join4(toolResults2, basename2(pointer));
      const text3 = await readPersistedOutput(path);
      if (text3 === void 0) {
        diagnostics.push({
          code: "missing_persisted_output",
          path,
          message: `the saved output of tool call ${call.tool_call_id} is gone`
        });
        continue;
      }
      outputs.push({
        trajectoryId,
        stepId: step.step_id,
        toolCallId: call.tool_call_id,
        text: text3
      });
    }
    return { outputs, diagnostics };
  }
  /** The session whose transcript a project holds, or undefined when none does. */
  async session(sessionId) {
    if (!isSessionId(sessionId)) return void 0;
    for (const project of await this.#projects()) {
      const path = join4(project, `${sessionId}.jsonl`);
      if (await isFile(path)) return new ClaudeCodeSession(path);
    }
    return void 0;
  }
  /**
   * The segments of the session's /clear chain, oldest first (ADR 0007, as
   * agent-plugin housekeeping's `apps/personal/skills/housekeeping/src/session.mjs` walks it). It follows every
   * `claude_code_session` a `derived-from` entry names, whatever its `via`,
   * skips ids already in the chain (a resume names its own session), and looks
   * beside the current transcript before every project. Each segment's run
   * has the chain's first id and the next segment's transcript; a reader
   * passes it to `read(session, { run })`.
   */
  async chain(session) {
    const seen = /* @__PURE__ */ new Set();
    const found = [];
    const missing = [];
    const queue = [
      { id: session.sessionId, segment: session }
    ];
    for (let next = queue.shift(); next; next = queue.shift()) {
      if (seen.has(next.id)) continue;
      seen.add(next.id);
      if (!next.segment) {
        missing.push(next.id);
        continue;
      }
      found.push(next.segment);
      for (const id2 of await derivedFrom(next.segment.transcriptPath)) {
        if (seen.has(id2)) continue;
        const beside = join4(
          dirname3(next.segment.transcriptPath),
          `${id2}.jsonl`
        );
        const segment = isSessionId(id2) && await isFile(beside) ? new ClaudeCodeSession(beside) : await this.session(id2);
        queue.push({ id: id2, segment });
      }
    }
    const oldestFirst = found.toReversed();
    const id = oldestFirst[0]?.sessionId ?? session.sessionId;
    return {
      segments: oldestFirst.map((segment, index) => {
        const continuedBy = oldestFirst[index + 1]?.transcriptPath;
        return {
          session: segment,
          run: continuedBy === void 0 ? { id } : { id, continuedBy }
        };
      }),
      missing
    };
  }
  /**
   * Each `projects/<project>/memory` folder, with its project folder name. A
   * project with no memory folder is skipped. A folder that
   * `autoMemoryDirectory` moves elsewhere opens with `new
   * ClaudeCodeMemoryFolder({ path })`.
   */
  async *memoryFolders() {
    for (const project of await this.#projects()) {
      const path = join4(project, "memory");
      if (!await isFolder(path)) continue;
      yield {
        project: basename2(project),
        folder: new ClaudeCodeMemoryFolder({ path })
      };
    }
  }
  /** The project folders; a root without `projects/` throws the file system's error, so a wrong root never lists as empty. */
  async #projects() {
    const projects = join4(this.root, "projects");
    const names = await readdir3(projects);
    return names.map((name) => join4(projects, name));
  }
};
async function derivedFrom(path) {
  let text3;
  try {
    text3 = await readFile3(path, "utf8");
  } catch (cause) {
    throw new SessionReadError(path, "could not read the transcript", {
      cause
    });
  }
  const ids = [];
  for (const line of text3.split("\n")) {
    if (!line.includes('"derived-from"')) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isRecord5(entry) || entry.type !== "derived-from" || !Array.isArray(entry.sessions)) {
      continue;
    }
    for (const from of entry.sessions) {
      if (isRecord5(from) && from.type === "claude_code_session" && typeof from.id === "string") {
        ids.push(from.id);
      }
    }
  }
  return ids;
}
async function head(path) {
  await using file = await open2(path).catch((error) => {
    const code = isRecord5(error) ? error.code : void 0;
    if (code === "ENOENT" || code === "EACCES") return void 0;
    throw error;
  });
  if (file === void 0) return { cwd: void 0, entrypoint: void 0 };
  let cwd;
  let entrypoint;
  const bytes = Buffer.alloc(HEAD_BYTES);
  const { bytesRead } = await file.read(bytes, 0, HEAD_BYTES, 0);
  for (const line of bytes.toString("utf8", 0, bytesRead).split("\n")) {
    if (cwd !== void 0 && entrypoint !== void 0) break;
    if (!line.includes('"cwd"') && !line.includes('"entrypoint"')) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isRecord5(entry)) continue;
    if (typeof entry.cwd === "string") cwd ??= entry.cwd;
    if (typeof entry.entrypoint === "string") entrypoint ??= entry.entrypoint;
  }
  return { cwd, entrypoint };
}
var PERSISTED_OUTPUT_HEADER = /^<persisted-output>\nOutput too large \([^)]+\)\. Full output saved to: ([^\n]+)\n/;
function persistedOutputPath(result) {
  const claudeCode = result.extra?.claude_code;
  const toolUseResult = isRecord5(claudeCode) ? claudeCode.tool_use_result : void 0;
  if (isRecord5(toolUseResult) && typeof toolUseResult.persistedOutputPath === "string") {
    return toolUseResult.persistedOutputPath;
  }
  return PERSISTED_OUTPUT_HEADER.exec(resultText(result.content))?.[1];
}
async function readPersistedOutput(path) {
  let text3;
  try {
    text3 = await readFile3(path, "utf8");
  } catch (error) {
    if (isRecord5(error) && error.code === "ENOENT") return void 0;
    throw error;
  }
  if (!path.endsWith(".json")) return text3;
  const blocks = JSON.parse(text3);
  if (!Array.isArray(blocks)) return text3;
  return resultText(textParts(blocks));
}
async function listOrEmpty(path) {
  try {
    return await readdir3(path);
  } catch (error) {
    const code = isRecord5(error) ? error.code : void 0;
    if (code === "ENOENT" || code === "ENOTDIR") return [];
    throw error;
  }
}
async function isFile(path) {
  try {
    return (await stat2(path)).isFile();
  } catch (error) {
    if (isRecord5(error) && error.code === "ENOENT") return false;
    throw error;
  }
}
async function isFolder(path) {
  try {
    return (await stat2(path)).isDirectory();
  } catch (error) {
    if (isRecord5(error) && error.code === "ENOENT") return false;
    throw error;
  }
}
function isSessionId(id) {
  return id !== "" && id !== "." && id !== ".." && !/[/\\]/.test(id);
}
function isRecord5(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
var UUID = "[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}";
var ROLLOUT_FILE_NAME = new RegExp(
  `^rollout-(\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2})-(${UUID})(?:_(${UUID}))?\\.jsonl$`
);

// src/close-check.mjs
var import_yaml2 = __toESM(require_dist(), 1);

// src/session.mjs
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join as join5, resolve as resolve2 } from "node:path";
var UsageError = class extends Error {
};
var claudeRoot = claudeCodeRoot({ ...process.env, HOME: homedir() });
async function sessionChain(transcriptOption, { subagents }) {
  const store = new ClaudeCodeStore({ root: claudeRoot });
  let session;
  if (transcriptOption) {
    session = new ClaudeCodeSession(transcriptOption);
  } else {
    const id = process.env.CLAUDE_CODE_SESSION_ID;
    if (!id)
      throw new UsageError(
        "no session: CLAUDE_CODE_SESSION_ID is not set and no --transcript was given"
      );
    session = await store.session(id);
    if (!session)
      throw new UsageError(
        `no transcript for session ${id} under ${join5(claudeRoot, "projects")}`
      );
  }
  const { segments, missing } = await store.chain(session);
  const trajectories = [];
  for (const segment of segments) {
    const { trajectory, diagnostics } = await store.adapter.read(
      segment.session,
      { subagents, run: segment.run }
    );
    const unreadable = diagnostics.find(
      (diagnostic) => diagnostic.code === "unreadable_subagent"
    );
    if (unreadable)
      throw new SessionReadError(
        unreadable.path,
        "could not read the subagent transcript"
      );
    trajectories.push(trajectory);
  }
  const started = new Map(
    segments.map(({ session: { sessionId } }, k) => [
      sessionId,
      Date.parse(
        trajectories[k].steps.find((step) => step.timestamp)?.timestamp
      )
    ])
  );
  return {
    ids: [
      ...segments.map(({ session: { sessionId } }) => sessionId).toReversed(),
      ...missing
    ],
    trajectories,
    missing,
    started
  };
}
function toolCalls(trajectories) {
  const { facts } = new ClaudeCodeAdapter();
  return trajectories.flatMap((trajectory) => {
    const root = trajectory.trajectory_id ?? trajectory.session_id;
    const cwds = new Map(
      walkSteps(trajectory).map(({ trajectoryId, step }) => [
        `${trajectoryId}:${step.step_id}`,
        /** @type {{ cwd?: string } | undefined} */
        step.extra?.claude_code?.cwd
      ])
    );
    return facts.toolCalls(trajectory).filter((call) => call.kind === "returned").map((call) => ({
      name: call.tool,
      input: call.arguments,
      cwd: cwds.get(`${call.trajectoryId}:${call.stepId}`),
      at: Date.parse(call.timestamp ?? ""),
      done: Date.parse(call.resultTimestamp ?? ""),
      main: call.trajectoryId === root
    }));
  });
}
function bashCalls(calls) {
  return calls.filter(
    (call) => call.name === "Bash" && typeof call.input.command === "string"
  ).map(({ input, cwd, at, done }) => ({
    command: input.command,
    cwd,
    at,
    done
  }));
}
var indexOrEnd = (line, text, from) => {
  const at = line.indexOf(text, from);
  return at < 0 ? line.length : at;
};
var expand = (p, cwd) => p === "~" ? homedir() : resolve2(
  cwd ?? process.cwd(),
  p.startsWith("~/") ? join5(homedir(), p.slice(2)) : p
);
function simpleCommands(line) {
  const commands = [];
  const heredocs = [];
  let words = [];
  let writes = [];
  let word = null;
  let target = null;
  let i = 0;
  const endWord = () => {
    if (word === null) return;
    if (target === null) words.push(word);
    else if (target === "write") writes.push(word);
    else if (target !== "read")
      heredocs.push({ delimiter: word, tabs: target === "<<-" });
    target = null;
    word = null;
  };
  const endCommand = () => {
    endWord();
    if (words.length || writes.length) commands.push({ words, writes });
    words = [];
    writes = [];
  };
  while (i < line.length) {
    const c = line[i];
    if (c === "\n") {
      endCommand();
      i++;
      for (const { delimiter, tabs } of heredocs.splice(0)) {
        while (i < line.length) {
          const end = indexOrEnd(line, "\n", i);
          const body = line.slice(i, end);
          i = end + 1;
          if ((tabs ? body.replace(/^\t+/, "") : body) === delimiter) break;
        }
      }
      continue;
    }
    if (c === " " || c === "	") {
      endWord();
      i++;
      continue;
    }
    if (c === "#" && word === null) {
      while (i < line.length && line[i] !== "\n") i++;
      continue;
    }
    if (c === "\\") {
      if (line[i + 1] !== "\n") word = (word ?? "") + (line[i + 1] ?? "");
      i += 2;
      continue;
    }
    if (c === "'") {
      const end = indexOrEnd(line, "'", i + 1);
      word = (word ?? "") + line.slice(i + 1, end);
      i = end + 1;
      continue;
    }
    if (c === '"') {
      let text = "";
      for (i++; i < line.length && line[i] !== '"'; i++) {
        if (line[i] === "\\" && '"\\$`\n'.includes(line[i + 1] ?? "")) {
          if (line[i + 1] !== "\n") text += line[i + 1];
          i++;
        } else text += line[i];
      }
      word = (word ?? "") + text;
      i++;
      continue;
    }
    if (c === "$" && line[i + 1] === "(") {
      let depth = 0;
      let j = i + 1;
      for (; j < line.length; j++) {
        if (line[j] === "(") depth++;
        else if (line[j] === ")" && --depth === 0) break;
      }
      word = (word ?? "") + line.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (c === "`") {
      const end = indexOrEnd(line, "`", i + 1);
      word = (word ?? "") + line.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    const redirect = line.slice(i).match(/^(?:&>>?|<<<|<<-|<<|>>|[<>]&[0-9-]|>\||<>|<|>)/);
    if (redirect) {
      if (word !== null && /^\d+$/.test(word))
        word = null;
      else endWord();
      const op = redirect[0];
      target = /^[<>]&[0-9-]$/.test(op) ? null : op === "<<" || op === "<<-" ? op : op.includes(">") ? "write" : "read";
      i += op.length;
      continue;
    }
    const operator = line.slice(i).match(/^(?:&&|\|\||\|&|;;|[|;&()])/);
    if (operator) {
      endCommand();
      i += operator[0].length;
      continue;
    }
    word = (word ?? "") + c;
    i++;
  }
  endCommand();
  return commands;
}
var LEADING = /* @__PURE__ */ new Set([
  "if",
  "then",
  "else",
  "elif",
  "do",
  "while",
  "until",
  "!",
  "{",
  "}",
  "time",
  "fi",
  "done",
  "command",
  "nohup",
  "env"
]);
function commandWords(words) {
  let k = 0;
  while (k < words.length && (LEADING.has(words[k]) || /^[a-z_]\w*=/i.test(words[k])))
    k++;
  return words.slice(k);
}
function commandsIn(command, cwd) {
  let dir = cwd;
  const commands = [];
  for (const { words, writes } of simpleCommands(command)) {
    const program = commandWords(words);
    if (program[0] === "cd" && program[1] !== "-")
      dir = expand(program[1] ?? "~", dir);
    commands.push({ words: program, dir, writes });
  }
  return commands;
}
function repoRoot(dir) {
  try {
    return execFileSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    }).trim();
  } catch {
    return null;
  }
}
function git(dir, args) {
  return execFileSync("git", ["-C", dir, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 256 * 1024 * 1024
  });
}
var firstLine = (error) => String(error.stderr || error.message).trim().split("\n")[0];
function sessionLedger({ ids, missing, started }) {
  const installedAt = ledgerInstalledAt();
  if (installedAt === null) return null;
  const lines = [];
  for (const id of ids) {
    let text;
    try {
      text = readFileSync(join5(claudeRoot, "ledger", `${id}.jsonl`), "utf8");
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      try {
        lines.push(JSON.parse(line));
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
  }
  const once = (list, key) => [
    ...new Map(list.map((fact) => [key(fact), fact])).values()
  ];
  const commits = once(
    lines.filter((l) => l.kind === "commit").map(({ repo, sha, ref }) => ({ repo, sha, ref })),
    (c) => `${c.repo}\0${c.sha}`
  );
  const pushes = once(
    lines.filter((l) => l.kind === "ref" && l.by === "push").map(({ repo, ref, new: sha, at }) => ({
      repo,
      remote: ref.split("/")[2],
      branch: ref.split("/").slice(3).join("/"),
      sha,
      at: Date.parse(at)
    })),
    (p) => `${p.repo}\0${p.sha}`
  );
  const uncovered = ids.filter((id) => !missing.includes(id) && !(started.get(id) >= installedAt)).map((id) => ({ id, started: started.get(id) }));
  return { commits, pushes, uncovered, installedAt };
}
function ledgerInstalledAt() {
  let marker;
  try {
    marker = readFileSync(join5(claudeRoot, "ledger", "installed-at"), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  const at = Date.parse(marker.trim());
  if (Number.isNaN(at)) return null;
  const registered = [
    "hook.session-ledger-commit.command",
    "hook.session-ledger-ref.command"
  ].every((key) => {
    try {
      execFileSync("git", ["config", "--global", "--get", key], {
        stdio: "ignore"
      });
      return true;
    } catch (error) {
      if (error.status === 1) return false;
      throw error;
    }
  });
  return registered ? at : null;
}
var NO_LEDGER = `session ledger not installed (no ${join5(claudeRoot, "ledger", "installed-at")}, or hook.session-ledger-commit.command or hook.session-ledger-ref.command not in git's global config): the commits and pushes of this session were not read; install it: start a Claude Code session with the personal plugin enabled (its SessionStart git-hooks installer registers both keys and writes installed-at)`;
var iso = (ms) => Number.isNaN(ms) ? "at no known time" : new Date(ms).toISOString();
var uncoveredLine = ({ id, started }, installedAt) => {
  const since = Number.isNaN(started) ? "" : ` --since=${iso(started)}`;
  return `${id} began ${iso(started)}, before the session ledger was installed (${iso(installedAt)}): its commits and pushes before then were not read; list them with git log${since} in each repo it worked in, check each is pushed and its CI read, and review each (SKILL.md Finish)`;
};

// src/close-check.mjs
async function main() {
  let options;
  try {
    ({ values: options } = parseArgs({
      options: {
        transcript: { type: "string" },
        all: { type: "boolean", default: false }
      }
    }));
  } catch (error) {
    throw new UsageError(error.message);
  }
  const chain = await sessionChain(options.transcript, { subagents: true });
  const { ids, trajectories, missing } = chain;
  const tools = toolCalls(trajectories);
  const calls = bashCalls(tools);
  let open3 = 0;
  let toMark = 0;
  const sections = [];
  let current;
  const print = (heading) => {
    current = { heading, lines: [] };
    sections.push(current);
  };
  const say = (line, mark = false) => {
    const kind = mark === true || mark === "open" ? "OPEN" : mark === "check" ? "CHECK" : "fact";
    if (kind === "OPEN") open3++;
    if (kind === "CHECK") toMark++;
    const text = line.trimStart();
    const indent = line.slice(0, line.length - text.length);
    current.lines.push({
      kind,
      depth: indent.length,
      text: `  ${indent}${kind === "fact" ? "" : `${kind} `}${text}`
    });
  };
  const none = (list) => {
    if (list.length === 0) say("none");
  };
  const sayLines = (lines) => {
    none(lines);
    for (const line of lines) say(line.text, line.mark);
  };
  const sayChecks = (texts) => {
    none(texts);
    for (const text of texts) say(text, "check");
  };
  print("Session");
  for (const id of ids)
    say(
      missing.includes(id) ? `${id}: no transcript found, its calls not read` : id,
      missing.includes(id)
    );
  print("Pushes");
  const ledger = sessionLedger(chain);
  if (ledger === null) say(NO_LEDGER, true);
  else
    for (const gap of ledger.uncovered)
      say(uncoveredLine(gap, ledger.installedAt), true);
  const pushes = ledger?.pushes ?? [];
  if (ledger !== null) none(pushes);
  for (const push of pushes) {
    say(`${push.repo} ${push.branch} ${push.sha.slice(0, 12)}`);
    if (!existsSync(push.repo)) {
      say(`  repo path not found: ${push.repo}`, true);
      continue;
    }
    let runs;
    try {
      runs = JSON.parse(
        execFileSync2(
          "gh",
          [
            "run",
            "list",
            "--commit",
            push.sha,
            "--json",
            "name,status,conclusion,url"
          ],
          {
            cwd: push.repo,
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"]
          }
        )
      );
    } catch (error) {
      const url = remoteUrl(push);
      if (url !== null && isLocalPath(url)) {
        say(`  no CI: ${push.remote} is a local repository (${url})`);
        continue;
      }
      runs = rateLimited(error) ? graphqlRuns(push, url) : null;
      if (runs === null) {
        say(
          `could not read CI for ${push.sha.slice(0, 12)}: ${error.code === "ENOENT" ? "gh not found" : firstLine(error)}`,
          true
        );
        continue;
      }
    }
    if (runs.length === 0) say("  no runs");
    for (const run of runs) say(`  ${runLine(run)}`, !isGreen(run));
  }
  for (const line of scheduledRuns(pushes)) say(line.text, line.mark);
  print("Unpushed");
  const commits = (ledger?.commits ?? []).filter(
    (commit) => existsSync(commit.repo)
  );
  const before = open3;
  const onBranch = commits.filter(
    (commit) => commit.ref?.startsWith("refs/heads/")
  );
  for (const [key, group] of Map.groupBy(
    onBranch,
    (commit) => `${commit.repo}\0${commit.ref.slice("refs/heads/".length)}`
  )) {
    const [repo, branch] = key.split("\0");
    let listed;
    try {
      git(repo, ["fetch", "--quiet", "origin", branch]);
      listed = git(repo, [
        "log",
        "--format=%H %s",
        `refs/remotes/origin/${branch}..refs/heads/${branch}`
      ]).split("\n").filter(Boolean);
    } catch (error) {
      say(`could not check ${repo} ${branch}: ${firstLine(error)}`, true);
      continue;
    }
    for (const line of listed) {
      if (group.some((c) => line.startsWith(c.sha)))
        say(`${repo} ${branch} ${line.slice(0, 12)}${line.slice(40)}`, true);
    }
  }
  if (ledger === null) say("not read: no session ledger");
  else if (open3 === before) say("none");
  print("Ready items");
  const items = /* @__PURE__ */ new Map();
  const filed = /* @__PURE__ */ new Set();
  for (const id of ids) {
    try {
      for (const item of backlog([
        "items",
        "list",
        "--session",
        id,
        "--all",
        "--json"
      ]).items) {
        items.set(item.id, item);
        if (item.sessionEvents.some((event) => event.action === "add"))
          filed.add(item.id);
      }
    } catch (error) {
      say(
        `could not read the backlog items of session ${id}: ${backlogFailure(error)}`,
        true
      );
    }
  }
  const steps = [];
  for (const item of [...items.values()].filter(
    (i) => i.readiness === "ready"
  )) {
    try {
      const { conditions } = backlog([
        "items",
        "inspect",
        String(item.id),
        "--json"
      ]).item;
      if (conditions.length > 0) steps.push(item);
    } catch (error) {
      say(
        `could not read the conditions of #${item.id}: ${backlogFailure(error)}`,
        true
      );
    }
  }
  if (steps.length === 0) say("none");
  for (const item of steps)
    say(
      `#${item.id} ${item.title} (${item.repositoryName}): start it if the user asked for this work in the session, or record on the item why it waits (agent-backlog conditions add ${item.id} --question "<question for the user>" | --event "<what must happen>" | --blocked-by <item>)`,
      true
    );
  print("Filed");
  if (filed.size === 0) say("none");
  else
    say(
      `${filed.size} item${filed.size === 1 ? "" : "s"} you filed in this session (agent-backlog items list --session ${ids[0]} --all)`
    );
  print("Waiting items");
  const inspect = itemReader();
  sayLines(
    await waitingLines(
      [...items.values()].filter(
        (i) => i.status === "open" && i.readiness !== "ready"
      ),
      ids,
      inspect
    )
  );
  const read = commitFiles(commits);
  print("Docs of changed packages");
  sayLines(changedPackageDocs(read, tools));
  print("Stale records");
  sayLines(staleRecords(commits, inspect));
  print("Tests of touched packages");
  sayLines(untestedPackages(tools, calls, read));
  print("Created outside repos");
  sayChecks(createdOutsideRepos(tools, calls));
  print("Left by test runs");
  sayLines(leftByTestRuns(tools, calls));
  print("Plans");
  sayLines(planLines(tools));
  print("Memories");
  sayLines(memoryLines(tools, calls));
  const main2 = trajectories.flatMap((trajectory) => trajectory.steps);
  print("Requests");
  sayChecks(typedPrompts(main2));
  print("Skills");
  sayChecks(invokedSkills(main2, tools));
  print("Promises");
  sayChecks([...ownPromises(main2), ...dialogAnswers(trajectories)]);
  const last = () => `${open3 === 0 ? "Nothing open." : `Open: ${open3}`}${toMark > 0 ? ` To mark: ${toMark}` : ""}`;
  const log = join6(claudeRoot, "housekeeping", "runs", `${ids[0]}.log`);
  let whole = [`The whole list is in ${log}`];
  try {
    mkdirSync(dirname4(log), { recursive: true });
    appendFileSync(
      log,
      `${[`=== ${(/* @__PURE__ */ new Date()).toISOString()} close-check ${ids.join(",")}`, ...fullForm(sections), last()].join("\n")}
`
    );
  } catch (error) {
    if (typeof error.code !== "string") throw error;
    print("Run log");
    say(`could not append to ${log}: ${error.message}`, true);
    whole = [];
  }
  const form = options.all ? [
    last(),
    ...whole,
    ...sections.flatMap(openLines),
    "Every line follows:",
    ...fullForm(sections)
  ] : shortForm(sections);
  console.log([...form, last()].join("\n"));
  return open3 === 0 ? 0 : 1;
}
var fullForm = (sections) => sections.flatMap(({ heading, lines }) => [
  heading,
  ...lines.map((line) => line.text)
]);
var openLines = ({ heading, lines }) => {
  const kept = withAncestors(lines);
  return kept.length > 0 ? [heading, ...kept.map((line) => line.text)] : [];
};
var shortForm = (sections) => sections.flatMap((section) => {
  const { heading, lines } = section;
  const toMark = lines.filter((line) => line.kind === "CHECK").length;
  return [
    ...openLines(section),
    ...toMark > 0 ? [`CHECK ${heading}: ${toMark} to mark (close-check --all lists them)`] : []
  ];
});
var withAncestors = (lines) => {
  const kept = /* @__PURE__ */ new Set();
  for (const [index, line] of lines.entries()) {
    if (line.kind !== "OPEN") continue;
    kept.add(line);
    let depth = line.depth;
    for (const earlier of lines.slice(0, index).toReversed()) {
      if (earlier.depth < depth) {
        kept.add(earlier);
        depth = earlier.depth;
      }
    }
  }
  return lines.filter((line) => kept.has(line));
};
var backlog = (args) => JSON.parse(
  execFileSync2("agent-backlog", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 256 * 1024 * 1024
  })
);
var backlogFailure = (error) => error.code === "ENOENT" ? "agent-backlog not found" : firstLine(error);
var LIVE_HOURS = 12;
function itemReader() {
  const inspected = /* @__PURE__ */ new Map();
  return (id) => {
    if (!inspected.has(id)) {
      try {
        inspected.set(id, {
          item: backlog(["items", "inspect", String(id), "--json"]).item
        });
      } catch (error) {
        inspected.set(id, { error: backlogFailure(error) });
      }
    }
    return inspected.get(id);
  };
}
async function waitingLines(waiting, chainIds, inspect) {
  const shown = waiting.map((item) => ({ item, read: inspect(item.id) }));
  const blockers = new Set(
    shown.flatMap(
      ({ read }) => (read.item?.conditions ?? []).filter((c) => c.kind === "blocked-by" && c.state !== "met").map((c) => c.blockingItemId)
    )
  );
  const naming = await sessionsNaming(
    [...blockers].filter((id) => inspect(id).item?.status === "open"),
    chainIds
  );
  const lines = [];
  for (const { item, read } of shown) {
    const title = `#${item.id} ${item.title} (${item.repositoryName})`;
    if (read.error !== void 0) {
      lines.push({
        text: `${title}: could not read its conditions: ${read.error}`,
        mark: "open"
      });
      continue;
    }
    lines.push(
      read.item.readiness === "ready" ? { text: `${title}: every condition is met now`, mark: "open" } : { text: title, mark: false }
    );
    for (const condition of read.item.conditions) {
      const line = conditionLine(condition, inspect, naming);
      lines.push({ text: `  ${line.text}`, mark: line.mark });
    }
  }
  return lines;
}
function conditionLine(condition, inspect, naming) {
  const met = condition.state === "met";
  switch (condition.kind) {
    case "blocked-by": {
      const id = condition.blockingItemId;
      if (met) return { text: `done: blocked by #${id}, which is done` };
      const read = inspect(id);
      if (read.error !== void 0)
        return {
          text: `blocked by #${id}: could not read it: ${read.error}`,
          mark: "open"
        };
      const blocker = read.item;
      const head2 = `blocked by #${id} ${clip(blocker.title)} (${blocker.repositoryName}): ${blocker.status}, ${blocker.readiness}`;
      const session = naming.get(id);
      if (session !== void 0)
        return {
          text: `${head2}; named by session ${session.id}${session.cwd === void 0 ? "" : ` in ${session.cwd}`} (changed ${iso2(session.changed.getTime())})`
        };
      return {
        text: `${head2}; no session changed in the last ${LIVE_HOURS} hours names #${id}`,
        mark: blocker.readiness === "ready" ? "open" : false
      };
    }
    case "published":
    case "clean": {
      const name = condition.kind === "published" ? `published ${condition.packageName}@${condition.range}` : `clean ${condition.repositoryName}:${condition.glob}`;
      if (condition.check === null) return { text: `${name}: not checked yet` };
      return {
        text: met ? `done: ${name}: ${clip(condition.check.detail)}` : `${name}: ${condition.state}: ${clip(condition.check.detail)}`
      };
    }
    case "decision":
      return {
        text: met ? `done: question "${clip(condition.question)}": ${clip(condition.answer.text)}` : `question "${clip(condition.question)}"`
      };
    case "until":
      return met ? {
        text: `done: until "${clip(condition.text)}": ${clip(condition.met.note)}`
      } : untilLine(condition, inspect);
    default:
      return { text: `${condition.kind}: ${condition.state}` };
  }
}
function untilLine(condition, inspect) {
  const { text } = condition;
  const items = [...text.matchAll(/(?<!PR )#(\d+)\b/gi)].map(
    (m) => Number(m[1])
  );
  const specs = [...text.matchAll(VERSION)].map((m) => m[1]);
  const head2 = `until "${clip(text)}"`;
  if (items.length === 0 && specs.length === 0)
    return /\b(?:Ezz|the user)\b|\ba third\b/i.test(text) ? { text: head2 } : { text: `${head2}: no trigger named`, mark: "open" };
  const found = [];
  const done = [];
  for (const id of new Set(items)) {
    const read = inspect(id);
    if (read.error !== void 0)
      return {
        text: `${head2}: could not read #${id}: ${read.error}`,
        mark: "open"
      };
    (read.item.status === "done" ? done : found).push(
      `#${id} is ${read.item.status}`
    );
  }
  for (const spec of new Set(specs)) {
    let versions;
    try {
      versions = npmVersions(spec);
    } catch (error) {
      return {
        text: `${head2}: could not read ${spec} on npm: ${error.code === "ENOENT" ? "npm not found" : npmFailure(error)}`,
        mark: "open"
      };
    }
    if (versions.length > 0)
      done.push(`npm has ${spec.replace(/@[^@]*$/, "")}@${versions.at(-1)}`);
    else found.push(`npm has no ${spec}`);
  }
  if (done.length === 0) return { text: `${head2}: ${found.join("; ")}` };
  return {
    text: `${head2}: met, not resolved: ${done.join("; ")} (agent-backlog conditions resolve ${condition.id} --message <what happened>)`,
    mark: "open"
  };
}
var VERSION = /(?<![\w@/])((?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*@[~^<>=]*\d[\w.<>=^~|*-]*)/gi;
function npmVersions(spec) {
  try {
    const out = execFileSync2("npm", ["view", spec, "version", "--json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 6e4
    });
    return [out.trim() ? JSON.parse(out) : []].flat();
  } catch (error) {
    if (npmError(error)?.code === "E404") return [];
    throw error;
  }
}
function npmError(error) {
  try {
    return JSON.parse(String(error.stdout ?? "")).error;
  } catch {
    return void 0;
  }
}
var npmFailure = (error) => npmError(error)?.summary ?? firstLine(error);
async function sessionsNaming(itemIds, chainIds) {
  const naming = /* @__PURE__ */ new Map();
  if (itemIds.length === 0) return naming;
  const store = new ClaudeCodeStore({ root: claudeRoot });
  const since = new Date(Date.now() - LIVE_HOURS * 36e5);
  for await (const session of store.sessions({ since })) {
    if (chainIds.includes(session.id)) continue;
    let text;
    try {
      text = await readFile4(session.session.transcriptPath, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    for (const id of itemIds)
      if (!naming.has(id) && new RegExp(`#${id}(?!\\d)`).test(text))
        naming.set(id, session);
    if (naming.size === itemIds.length) break;
  }
  return naming;
}
var clip = (text) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 160 ? `${line.slice(0, 159)}\u2026` : line;
};
var inside = (path, dir) => path === dir || path.startsWith(dir.endsWith(sep) ? dir : dir + sep);
function rateLimited(error) {
  return /API rate limit exceeded/.test(String(error.stderr ?? ""));
}
function graphqlRuns(push, url) {
  const repo = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec(url ?? "");
  if (repo === null) return null;
  try {
    const answer = JSON.parse(
      execFileSync2(
        "gh",
        [
          "api",
          "graphql",
          "-f",
          "query=query($owner:String!,$name:String!,$sha:GitObjectID!){repository(owner:$owner,name:$name){object(oid:$sha){... on Commit{checkSuites(first:50){nodes{status conclusion workflowRun{url workflow{name}}}}}}}}",
          "-F",
          `owner=${repo[1]}`,
          "-F",
          `name=${repo[2]}`,
          "-F",
          `sha=${push.sha}`
        ],
        { cwd: push.repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
      )
    );
    return answer.data.repository.object.checkSuites.nodes.filter((suite) => suite.workflowRun !== null).map((suite) => ({
      name: suite.workflowRun.workflow.name,
      status: suite.status.toLowerCase(),
      conclusion: (suite.conclusion ?? "").toLowerCase(),
      url: suite.workflowRun.url
    }));
  } catch {
    return null;
  }
}
function graphqlScheduledRuns(head2, url, file, since) {
  const repo = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec(url ?? "");
  if (repo === null) return null;
  try {
    const answer = JSON.parse(
      execFileSync2(
        "gh",
        [
          "api",
          "graphql",
          "-f",
          "query=query($owner:String!,$name:String!,$ref:String!){repository(owner:$owner,name:$name){ref(qualifiedName:$ref){target{... on Commit{history(first:30){nodes{oid checkSuites(first:50){nodes{status conclusion workflowRun{event url createdAt file{path} workflow{name}}}}}}}}}}}",
          "-F",
          `owner=${repo[1]}`,
          "-F",
          `name=${repo[2]}`,
          "-F",
          `ref=refs/heads/${head2.branch}`
        ],
        { cwd: head2.repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
      )
    );
    return answer.data.repository.ref.target.history.nodes.flatMap(
      (commit) => commit.checkSuites.nodes.filter(
        ({ workflowRun }) => workflowRun !== null && workflowRun.event === "schedule" && workflowRun.file.path.endsWith(`/${file}`) && Date.parse(workflowRun.createdAt) >= since
      ).map((suite) => ({
        name: suite.workflowRun.workflow.name,
        status: suite.status.toLowerCase(),
        conclusion: (suite.conclusion ?? "").toLowerCase(),
        url: suite.workflowRun.url,
        headSha: commit.oid
      }))
    );
  } catch {
    return null;
  }
}
function remoteUrl(push) {
  try {
    return git(push.repo, ["remote", "get-url", push.remote]).trim();
  } catch {
    return null;
  }
}
function isLocalPath(url) {
  if (url.startsWith("file://") || /^[a-z]:[\\/]/i.test(url)) return true;
  return !url.includes("://") && !/^[^/\\]+:/.test(url);
}
var isGreen = (run) => run.status === "completed" && run.conclusion === "success";
var runLine = (run) => `${run.name}: ${run.status}${run.conclusion ? ` ${run.conclusion}` : ""} ${run.url}`;
var iso2 = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
function scheduledWorkflows(repo, sha) {
  const files = git(repo, ["ls-tree", "--name-only", sha, ".github/workflows/"]).split("\n").filter((file) => /\.ya?ml$/.test(file));
  const scheduled = [];
  const invalid = [];
  for (const file of files) {
    const text = git(repo, ["show", `${sha}:${file}`]);
    let workflow;
    try {
      workflow = (0, import_yaml2.parse)(text, { schema: "failsafe" });
    } catch (error) {
      invalid.push({ file, error });
      continue;
    }
    const schedule = workflow?.on?.schedule;
    if (!schedule) continue;
    if (!Array.isArray(schedule) || !schedule.every((entry) => typeof entry.cron === "string")) {
      invalid.push({
        file,
        error: new Error("on.schedule is not a list of cron entries")
      });
      continue;
    }
    if (schedule.length === 0) continue;
    scheduled.push({
      file: basename3(file),
      name: workflow.name || basename3(file),
      crons: schedule.map(({ cron }) => cron)
    });
  }
  return { scheduled, invalid };
}
function scheduledRuns(pushes) {
  const lines = [];
  for (const group of Map.groupBy(
    pushes.filter((push) => existsSync(push.repo)),
    (push) => `${push.repo}\0${push.branch}`
  ).values()) {
    const head2 = (
      /** @type {(typeof group)[number]} */
      group.at(-1)
    );
    const since = Math.min(...group.map((push) => push.at));
    let workflows;
    try {
      workflows = scheduledWorkflows(head2.repo, head2.sha);
    } catch (error) {
      lines.push({
        text: `could not read the workflows of ${head2.repo} at ${head2.sha.slice(0, 12)}: ${firstLine(error)}`,
        mark: "open"
      });
      continue;
    }
    for (const { file, error } of workflows.invalid)
      lines.push({
        text: `could not read ${file} of ${head2.repo} at ${head2.sha.slice(0, 12)}: ${firstLine(error)}`,
        mark: "open"
      });
    if (workflows.scheduled.length === 0) continue;
    const title = `${head2.repo} ${head2.branch}: scheduled workflows`;
    if (!Number.isFinite(since)) {
      lines.push({
        text: `${title}: not read, the ledger gives no time for the push`,
        mark: "open"
      });
      continue;
    }
    const block = [];
    for (const workflow of workflows.scheduled) {
      let runs;
      try {
        runs = JSON.parse(
          execFileSync2(
            "gh",
            [
              "run",
              "list",
              "--workflow",
              workflow.file,
              "--branch",
              head2.branch,
              "--event",
              "schedule",
              "--created",
              `>=${iso2(since)}`,
              "--json",
              "name,status,conclusion,url,headSha"
            ],
            {
              cwd: head2.repo,
              encoding: "utf8",
              stdio: ["ignore", "pipe", "pipe"]
            }
          )
        );
      } catch (error) {
        const url = remoteUrl(head2);
        if (url !== null && isLocalPath(url)) break;
        runs = rateLimited(error) ? graphqlScheduledRuns(head2, url, workflow.file, since) : null;
        if (runs === null) {
          block.push({
            text: `  could not read the scheduled runs of ${workflow.file}: ${error.code === "ENOENT" ? "gh not found" : firstLine(error)}`,
            mark: "open"
          });
          continue;
        }
      }
      if (runs.length === 0)
        block.push({
          text: `  ${workflow.name}: no scheduled run since the push (cron ${workflow.crons.join(", ")})`,
          mark: "check"
        });
      for (const run of runs)
        block.push({
          text: `  ${runLine(run)} (head ${run.headSha.slice(0, 12)})`,
          mark: isGreen(run) ? false : "open"
        });
    }
    if (block.length === 0) continue;
    lines.push({ text: `${title} since ${iso2(since)}`, mark: false }, ...block);
  }
  return lines;
}
function packageOf(dir, repo) {
  for (let at = dir; inside(at, repo); at = dirname4(at)) {
    if (existsSync(join6(at, "package.json")) || existsSync(join6(at, "project.json")))
      return at;
    if (at === repo) break;
  }
  return null;
}
var PACKAGE_DOCS = [
  "README.md",
  "AGENTS.md",
  "CLAUDE.md",
  "CONTEXT.md",
  "GLOSSARY.md"
];
var REPO_DOCS = ["AGENTS.md", "CLAUDE.md"];
function commitFiles(commits) {
  return commits.map(({ repo, sha }) => {
    try {
      const [time, ...files] = git(repo, [
        "show",
        "--name-only",
        "--format=%ct",
        sha
      ]).split("\n");
      return {
        repo,
        sha,
        time: Number(time) * 1e3,
        files: files.filter(Boolean)
      };
    } catch (error) {
      return { repo, sha, error: firstLine(error) };
    }
  });
}
function editedFiles(tools) {
  const files = [];
  for (const call of tools) {
    if (!EDIT_TOOLS.has(call.name) || typeof editedPath(call) !== "string")
      continue;
    const file = expand(editedPath(call), call.cwd);
    let dir = dirname4(file);
    while (!existsSync(dir) && dir !== dirname4(dir)) dir = dirname4(dir);
    files.push({ file, dir, repo: repoRoot(dir), done: call.done });
  }
  return files;
}
function changedPackageDocs(read, tools) {
  const lines = [];
  const repos = /* @__PURE__ */ new Map();
  const changedIn = (repo) => {
    const changed = repos.get(repo) ?? /* @__PURE__ */ new Set();
    repos.set(repo, changed);
    return changed;
  };
  for (const entry of read) {
    if ("error" in entry) {
      lines.push({
        text: `could not read commit ${entry.sha} in ${entry.repo}: ${entry.error}`,
        mark: "open"
      });
      changedIn(entry.repo);
      continue;
    }
    for (const file of entry.files) changedIn(entry.repo).add(file);
  }
  for (const { file, repo } of editedFiles(tools))
    if (repo !== null) changedIn(repo).add(relative(repo, file));
  for (const [repo, changed] of repos) {
    const packages = /* @__PURE__ */ new Set();
    for (const file of changed) {
      let dir = dirname4(join6(repo, file));
      while (!existsSync(dir) && inside(dir, repo)) dir = dirname4(dir);
      const pkg = packageOf(dir, repo);
      if (pkg) packages.add(pkg);
    }
    if (packages.size === 0) continue;
    const unchanged = (doc) => existsSync(doc) && !changed.has(relative(repo, doc));
    const marks = [];
    for (const pkg of [...packages].sort()) {
      for (const name of PACKAGE_DOCS)
        if (unchanged(join6(pkg, name)))
          marks.push(relative(repo, join6(pkg, name)));
      const adr = join6(pkg, "docs", "adr");
      const decisions = existsSync(adr) ? readdirSync(adr).filter((name) => name.endsWith(".md")) : [];
      if (decisions.length === 0) continue;
      const edited = decisions.filter(
        (name) => changed.has(relative(repo, join6(adr, name)))
      ).length;
      const count = `${decisions.length} decision${decisions.length === 1 ? "" : "s"}${edited > 0 ? `, ${edited} changed by this session` : ""}`;
      marks.push(
        `${relative(repo, adr)} (${count}): a decision this change overturns gets a status paragraph`
      );
    }
    if (!packages.has(repo)) {
      for (const name of REPO_DOCS)
        if (unchanged(join6(repo, name))) marks.push(name);
    }
    if (marks.length === 0) continue;
    lines.push({ text: repo, mark: false });
    for (const text of marks) lines.push({ text: `  ${text}`, mark: "check" });
  }
  return lines;
}
function readReview(sha) {
  const file = join6(claudeRoot, "housekeeping", "reviews", `${sha}.md`);
  let text;
  try {
    text = readFileSync2(file, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { file, state: "missing" };
  }
  const [first, ...body] = text.split("\n").map((line) => line.trimEnd());
  const stale = body.filter((line) => line.startsWith("STALE:")).map((line) => line.slice("STALE:".length).trim());
  if (first !== `REVIEW ${sha}` || stale.length === 0 && body.find(Boolean) !== "none")
    return { file, state: "unreadable" };
  return { file, state: "read", stale, written: bornAt(file) };
}
function readMarks(sha) {
  const file = join6(claudeRoot, "housekeeping", "reviews", `${sha}.false.md`);
  try {
    const lines = readFileSync2(file, "utf8").split("\n");
    const words = lines.flatMap(
      (line) => /^FALSE:\s*(\S+)\s+—\s+\S/.exec(line)?.[1] ?? []
    );
    return { file, words };
  } catch (error) {
    if (error.code === "ENOENT") return { file, words: [] };
    return { file, words: [], error: firstLine(error) };
  }
}
var itemChangedAt = (item) => Math.max(
  item.updatedAtMs,
  ...item.conditions.flatMap((condition) => [
    condition.createdAtMs,
    condition.answer?.answeredAtMs ?? 0,
    condition.met?.metAtMs ?? 0
  ])
);
function stalePath(text, repo) {
  const [word] = text.split(/\s/);
  if (!word || word.startsWith("#")) return null;
  return expand(word.replace(/:\d[\d,-]*$/, ""), repo);
}
function unansweredReason(repo, sha, commits) {
  const answered = git(repo, [
    "show",
    "-s",
    "--format=%(trailers:key=Answers-review,valueonly)",
    sha
  ]).split("\n").map((line) => line.trim()).filter(Boolean);
  if (answered.length === 0) return "";
  const named = /* @__PURE__ */ new Set();
  for (const reviewed of answered) {
    const review = /^[0-9a-f]{40}$/.test(reviewed) ? readReview(reviewed) : null;
    if (review?.state !== "read" || review.stale.length === 0)
      return `: its Answers-review ${reviewed} names no review with STALE lines`;
    const reviewedRepo = commits.find((commit) => commit.sha === reviewed)?.repo ?? repo;
    for (const text of review.stale) {
      const path = stalePath(text, reviewedRepo);
      if (path !== null) named.add(path);
    }
  }
  const touched = git(repo, [
    "show",
    "--name-only",
    "--no-renames",
    "--format=",
    sha
  ]).split("\n").filter(Boolean);
  const other = touched.find((file) => !named.has(join6(repo, file)));
  if (other !== void 0)
    return `: it answers ${answered.map((s) => s.slice(0, 8)).join(", ")}, but changes ${other}, which no STALE line of ${answered.length === 1 ? "that review" : "those reviews"} names`;
  return null;
}
function unsettledLine(text, repo, review, marks, inspect) {
  const [word] = text.split(/\s/);
  if (marks.words.includes(word)) return null;
  const unread = (reason) => ({
    text: `${text} (could not read the record: ${reason})`,
    mark: "check"
  });
  let changed;
  const id = /^#(\d+)$/.exec(word)?.[1];
  if (id !== void 0) {
    const read = inspect(Number(id));
    if (read.error !== void 0) return unread(read.error);
    if (read.item.status === "done") return null;
    changed = itemChangedAt(read.item);
  } else {
    const path = stalePath(text, repo);
    if (path === null) return { text, mark: "check" };
    try {
      const stats = statSync(path);
      if (stats.isDirectory()) return unread("it is a folder");
      changed = stats.mtimeMs;
    } catch (error) {
      if (error.code !== "ENOENT") return unread(firstLine(error));
      return /[/.]|:\d/.test(word) && !word.endsWith(":") ? null : { text, mark: "check" };
    }
  }
  if (changed > review.written) return null;
  return {
    text: `${text} (the record has not changed since this review; fix it, or add to ${marks.file.replace(homedir2() + sep, `~${sep}`)}: FALSE: ${word} \u2014 <the line that shows it>)`,
    mark: "open"
  };
}
function staleRecords(commits, inspect) {
  const lines = [];
  for (const { repo, sha } of commits) {
    const name = `${repo} ${sha.slice(0, 8)}`;
    const review = readReview(sha);
    if (review.state === "missing") {
      let reason;
      try {
        reason = unansweredReason(repo, sha, commits);
      } catch (error) {
        reason = `: could not read the commit: ${firstLine(error)}`;
      }
      if (reason === null) {
        lines.push({
          text: `${name}: answers a review and changes only the records its STALE lines name`,
          mark: false
        });
        continue;
      }
      lines.push({
        text: `${repo} ${sha}: not reviewed for stale records${reason} (run the record reviewer for this full sha, SKILL.md Finish)`,
        mark: "open"
      });
      continue;
    }
    if (review.state === "unreadable") {
      lines.push({
        text: `${name}: unreadable review ${review.file}: it must start with "REVIEW ${sha}", then STALE lines or none`,
        mark: "open"
      });
      continue;
    }
    const marks = readMarks(sha);
    if (marks.error !== void 0)
      lines.push({
        text: `${name}: could not read ${marks.file}: ${marks.error}`,
        mark: "open"
      });
    const unsettled = review.stale.map((text) => unsettledLine(text, repo, review, marks, inspect)).filter((line) => line !== null);
    for (const { text, mark } of unsettled)
      lines.push({ text: `${name}: ${text}`, mark });
    const settled = review.stale.length - unsettled.length;
    if (settled > 0)
      lines.push({
        text: `${name}: ${settled} stale record${settled === 1 ? "" : "s"} settled`,
        mark: false
      });
  }
  return lines;
}
var EDIT_TOOLS = /* @__PURE__ */ new Set(["Edit", "Write", "NotebookEdit", "MultiEdit"]);
var editedPath = (call) => call.input.file_path ?? call.input.notebook_path;
function isTestCommand(words) {
  const [first, ...rest] = words[0] && basename3(words[0]) === "npx" ? words.slice(1) : words;
  if (!first) return false;
  const program = basename3(first);
  if (["vitest", "jest", "mocha"].includes(program)) return true;
  if (program === "nx")
    return rest.some(
      (w) => /(?:^|[:,])test(?:[:,]|$)/.test(w) || /^--targets?=(?:.*,)?test(?:,|$)/.test(w)
    );
  if (["npm", "pnpm", "yarn", "bun"].includes(program))
    return rest.includes("test");
  if (program === "node")
    return rest.some(
      (w) => w === "--test" || w.startsWith("--test-") || /\.test\.[cm]?[jt]sx?$/.test(w)
    );
  return false;
}
function packageNames(pkg) {
  const names = /* @__PURE__ */ new Set([basename3(pkg)]);
  for (const file of ["package.json", "project.json"]) {
    try {
      const { name } = JSON.parse(readFileSync2(join6(pkg, file), "utf8"));
      if (typeof name === "string") names.add(name);
    } catch (error) {
      if (error.code !== "ENOENT" && !(error instanceof SyntaxError))
        throw error;
    }
  }
  return names;
}
function testsPackage(words, dir, pkg, repo) {
  if (dir && inside(dir, pkg)) return true;
  const program = words.map((w) => basename3(w));
  const nx = program.indexOf("nx");
  if (dir && inside(dir, repo) && nx !== -1 && (words.includes("affected") || words.includes("run-many") || words[nx + 1]?.startsWith("-")))
    return true;
  const names = packageNames(pkg);
  return words.slice(1).some(
    (w) => names.has(w) || names.has(w.split(":")[0]) || !w.startsWith("-") && dir && inside(expand(w, dir), pkg)
  );
}
var CHECK_TARGETS = /* @__PURE__ */ new Set(["typecheck", "lint", "check"]);
var NX_COMMANDS = /* @__PURE__ */ new Set(["format:check", "format:write", "sync:check"]);
function checkNames(words) {
  const [first, ...rest] = words[0] && basename3(words[0]) === "npx" ? words.slice(1) : words;
  if (!first || basename3(first) !== "nx") return [];
  const names = [];
  const targets = [];
  for (let k = 0; k < rest.length; k++) {
    const word = rest[k];
    if (/[$`]/.test(word) || k === 0 && NX_COMMANDS.has(word)) continue;
    const listed = word.match(/^--targets?=(.*)$/);
    if (listed) targets.push(...listed[1].split(","));
    else if (["-t", "--target", "--targets"].includes(word))
      while (rest[k + 1] !== void 0 && !rest[k + 1].startsWith("-"))
        targets.push(...rest[++k].split(","));
    else if (/^[^-:][^:]*:[^:]+/.test(word)) {
      const [project, target] = word.split(":");
      if (CHECK_TARGETS.has(target)) names.push(`${project}:${target}`);
    }
  }
  const verb = rest.find((w) => w === "affected" || w === "run-many") ?? (rest[0]?.startsWith("-") ? "run-many" : void 0);
  if (verb) {
    for (const target of targets)
      if (CHECK_TARGETS.has(target)) names.push(`nx ${verb} -t ${target}`);
  }
  return names;
}
function untestedPackages(tools, calls, read) {
  const touched = /* @__PURE__ */ new Map();
  const lastEdit = /* @__PURE__ */ new Map();
  const note = (repo, pkg, edit) => {
    const last = lastEdit.get(repo);
    if (!last || !(last.done > edit.done)) lastEdit.set(repo, edit);
    const known = pkg && touched.get(pkg);
    if (pkg && (!known || !(known.done > edit.done)))
      touched.set(pkg, { repo, ...edit });
  };
  const edited = editedFiles(tools);
  for (const { file, dir, repo, done } of edited)
    if (repo) note(repo, packageOf(dir, repo), { done, file });
  const named = calls.flatMap(
    (call) => commandsIn(call.command, call.cwd).filter((c) => c.words[0] === void 0 || basename3(c.words[0]) !== "git").map((c) => ({
      done: call.done,
      paths: new Set(
        [
          ...c.words.slice(1).filter((w) => !w.startsWith("-")),
          ...c.writes
        ].map((w) => expand(w, c.dir))
      )
    }))
  );
  const byEdit = new Set(edited.map(({ file }) => file));
  for (const entry of read) {
    if ("error" in entry) continue;
    for (const name of entry.files) {
      const file = join6(entry.repo, name);
      if (byEdit.has(file)) continue;
      let dir = dirname4(file);
      while (!existsSync(dir) && inside(dir, entry.repo)) dir = dirname4(dir);
      const done = named.findLast((c) => c.paths.has(file))?.done ?? entry.time;
      note(entry.repo, packageOf(dir, entry.repo), {
        done,
        file,
        sha: entry.sha
      });
    }
  }
  const runs = calls.flatMap(
    (call) => commandsIn(call.command, call.cwd).map((c) => ({ ...c, done: call.done }))
  );
  const tests = runs.filter((run) => isTestCommand(run.words));
  const lines = [];
  for (const [pkg, { repo, done, file, sha }] of [...touched].sort(
    ([a], [b]) => a.localeCompare(b)
  )) {
    const ran = tests.some(
      (run) => run.done > done && testsPackage(run.words, run.dir, pkg, repo)
    );
    lines.push(
      ran ? { text: `${pkg}: a test ran after the last edit`, mark: false } : {
        text: `${pkg}: no test ran after the last edit (${relative(pkg, file)}${sha ? `, commit ${sha.slice(0, 8)}` : ""})`,
        mark: "open"
      }
    );
  }
  const roots = /* @__PURE__ */ new Map();
  const rootOf = (dir) => {
    if (!roots.has(dir)) roots.set(dir, repoRoot(dir));
    return roots.get(dir);
  };
  const checks = /* @__PURE__ */ new Map();
  for (const run of runs) {
    const names = checkNames(run.words);
    const repo = names.length > 0 && run.dir ? rootOf(run.dir) : null;
    if (!repo) continue;
    const ran = checks.get(repo) ?? /* @__PURE__ */ new Map();
    checks.set(repo, ran);
    for (const name of names)
      if (!(ran.get(name) > run.done)) ran.set(name, run.done);
  }
  for (const [repo, ran] of [...checks].sort(
    ([a], [b]) => a.localeCompare(b)
  )) {
    const edit = lastEdit.get(repo);
    if (!edit) continue;
    for (const [name, done] of ran)
      if (done < edit.done)
        lines.push({
          text: `${repo}: ${name} last ran ${iso2(done)}, before the last edit (${relative(repo, edit.file)} ${iso2(edit.done)})`,
          mark: "open"
        });
  }
  return lines;
}
function leftByTestRuns(tools, calls) {
  const start = Math.min(
    ...[...tools, ...calls].map((call) => call.at).filter(Number.isFinite)
  );
  const repos = /* @__PURE__ */ new Set();
  for (const call of calls) {
    for (const { words, dir } of commandsIn(call.command, call.cwd)) {
      const repo = isTestCommand(words) && dir ? repoRoot(dir) : null;
      if (repo) repos.add(repo);
    }
  }
  const lines = [];
  for (const repo of [...repos].sort()) {
    let untracked;
    try {
      untracked = git(repo, [
        "ls-files",
        "--others",
        "--directory",
        "--exclude-standard"
      ]).split("\n");
    } catch {
      continue;
    }
    const born = untracked.filter(
      (path) => path.endsWith("/") && bornSince(join6(repo, path), start)
    );
    if (born.length === 0) continue;
    lines.push({ text: repo, mark: false });
    for (const path of born) lines.push({ text: `  ${path}`, mark: "check" });
  }
  return lines;
}
function bornAt(path) {
  const { birthtimeMs, ctimeMs } = statSync(path);
  return birthtimeMs > 0 ? birthtimeMs : ctimeMs;
}
function bornSince(path, start) {
  try {
    return bornAt(path) >= start;
  } catch {
    return false;
  }
}
function outsideRepos(path) {
  if (inside(path, claudeRoot) && !inside(path, join6(claudeRoot, "scratch")))
    return false;
  if (!existsSync(path)) return false;
  return repoRoot(dirname4(path)) === null;
}
function createdOutsideRepos(tools, calls) {
  const made = /* @__PURE__ */ new Set();
  for (const call of tools)
    if (call.name === "Write" && typeof call.input.file_path === "string")
      made.add(expand(call.input.file_path, call.cwd));
  for (const call of calls) {
    for (const {
      words: [name, ...args],
      dir,
      writes
    } of commandsIn(call.command, call.cwd)) {
      for (const file of literalWrites(writes, dir)) made.add(file);
      if (name === void 0) continue;
      const operands = (list) => list.filter(
        (w, k) => !w.startsWith("-") && !["-m", "--mode"].includes(list[k - 1])
      );
      if (basename3(name) === "mkdir")
        for (const w of operands(args)) made.add(expand(w, dir));
      if (basename3(name) === "git" && args[0] === "clone") {
        const rest = operands(args.slice(1));
        if (rest.length >= 2) made.add(expand(rest.at(-1), dir));
      }
    }
  }
  const kept = [...made].filter(outsideRepos);
  const tops = kept.filter(
    (path) => !kept.some((other) => other !== path && inside(path, other))
  ).sort();
  const home = homedir2();
  const bases = [
    join6(claudeRoot, "scratch"),
    "/private/tmp",
    "/tmp",
    "/private/var/folders",
    "/var/folders",
    home,
    sep
  ];
  const folderOf = (path) => {
    const base = (
      /** @type {string} */
      bases.find((b) => inside(path, b) && path !== b)
    );
    const parts = relative(base, path).split(sep);
    return join6(base, ...parts.slice(0, Math.min(2, parts.length - 1)));
  };
  return [...Map.groupBy(tops, folderOf)].map(
    ([folder, group]) => clip(
      `${folder}/: ${group.map((path) => relative(folder, path)).join(", ")}`
    )
  );
}
var literalWrites = (writes, dir) => writes.filter((w) => !/[$`*?]/.test(w)).map((w) => expand(w, dir)).filter((file) => !inside(file, "/dev"));
function memoryLines(tools, calls) {
  const projects = join6(claudeRoot, "projects");
  const written = /* @__PURE__ */ new Set();
  for (const { file } of editedFiles(tools)) written.add(file);
  for (const call of calls)
    for (const { writes, dir } of commandsIn(call.command, call.cwd))
      for (const file of literalWrites(writes, dir)) written.add(file);
  const memories = [...written].filter(
    (file) => inside(file, projects) && relative(projects, file).split(sep).length === 3 && basename3(dirname4(file)) === "memory" && file.endsWith(".md") && !/^MEMORY.*\.md$/.test(basename3(file))
  ).sort();
  return memories.map((file) => {
    const shown = relative(projects, file);
    if (!existsSync(file)) return { text: `${shown} (gone)`, mark: false };
    const index = readdirSync(dirname4(file)).filter((name2) => /^MEMORY.*\.md$/.test(name2)).map((name2) => readFileSync2(join6(dirname4(file), name2), "utf8")).join("\n");
    const name = basename3(file);
    return new RegExp(`(^|[^\\w.-])${RegExp.escape(name)}`).test(index) ? { text: shown, mark: "check" } : { text: `${shown}: no MEMORY*.md line names ${name}`, mark: "open" };
  });
}
function planLines(tools) {
  const plansDir = join6(claudeRoot, "plans");
  const plans = /* @__PURE__ */ new Set();
  for (const call of tools) {
    if (!EDIT_TOOLS.has(call.name) || typeof call.input.file_path !== "string")
      continue;
    const file = expand(call.input.file_path, call.cwd);
    if (dirname4(file) === plansDir && file.endsWith(".md")) plans.add(file);
  }
  const lines = [];
  for (const plan of plans) {
    if (!existsSync(plan)) {
      lines.push({ text: `${plan} (gone)`, mark: false });
      continue;
    }
    lines.push({ text: plan, mark: false });
    for (const line of readFileSync2(plan, "utf8").split("\n")) {
      const step = line.match(/^(\d+)\.\s+((?:\S.*)?)$/);
      const box = line.match(/^\s*[-*] \[([ x])\]\s+((?:\S.*)?)$/i);
      const plain = (text) => text.replaceAll("**", "");
      if (step)
        lines.push({
          text: `  ${clip(`${step[1]}. ${plain(step[2])}`)}`,
          mark: "check"
        });
      else if (box)
        lines.push({
          text: `  ${clip(`[${box[1] === " " ? " " : "x"}] ${plain(box[2])}`)}`,
          mark: box[1] === " " ? "open" : "check"
        });
    }
  }
  return lines;
}
var isCommand = (text) => /^\s*<command-(?:name|message)>/.test(text);
var isMeta = (step) => step.extra.claude_code.is_meta === true;
var fromUser = (step) => step.source === "user" || isMeta(step);
function typedPrompts(main2) {
  return main2.filter(
    (step) => step.source === "user" && step.extra.claude_code.origin === "human"
  ).map((step) => step.message).filter((text) => text !== "" && !isCommand(text)).map(clip);
}
function invokedSkills(main2, tools) {
  const skills = /* @__PURE__ */ new Map();
  const said = main2.filter(fromUser);
  said.forEach((step, k) => {
    if (isMeta(step)) return;
    const name = step.message.match(
      /<command-name>\/?([^<\s]+)<\/command-name>/
    )?.[1];
    if (!name) return;
    const next = said[k + 1];
    if (next && isMeta(next) && /^Base directory for this skill:/.test(next.message))
      skills.set(name, `/${name} (you ran it)`);
  });
  for (const call of tools) {
    if (call.main && call.name === "Skill" && typeof call.input.skill === "string" && !skills.has(call.input.skill))
      skills.set(call.input.skill, `${call.input.skill} (loaded)`);
  }
  return [...skills].filter(([name]) => name.split(":").at(-1) !== "housekeeping").map(([, line]) => line);
}
var PROMISE = /\b(?:I['’]ll|I will|I promise)\b|\bnext,? I\b/i;
function ownPromises(main2) {
  const found = /* @__PURE__ */ new Set();
  let closing = [];
  const flush = () => {
    for (const text of closing)
      for (const sentence of text.split(/(?<=[.!?])\s+|\n+/))
        if (PROMISE.test(sentence)) found.add(clip(sentence));
    closing = [];
  };
  for (const step of main2) {
    if (fromUser(step)) flush();
    if (step.source !== "agent") continue;
    if (step.tool_calls) closing = [];
    else if (step.message !== "") closing.push(step.message);
  }
  flush();
  return [...found];
}
function dialogAnswers(trajectories) {
  const { facts } = new ClaudeCodeAdapter();
  return trajectories.flatMap((trajectory) => {
    const root = trajectory.trajectory_id ?? trajectory.session_id;
    return facts.answers(trajectory).filter((dialog) => dialog.trajectoryId === root).flatMap(
      (dialog) => dialog.answers.map(
        ({ question, answer }) => clip(`answer: ${question} \u2192 ${answer}`)
      )
    );
  });
}
try {
  process.exitCode = await main();
} catch (error) {
  if (!(error instanceof UsageError || error instanceof SessionReadError) && error.code !== "ENOENT" && error.code !== "EACCES")
    throw error;
  console.error(`close-check: ${error.message}`);
  process.exitCode = 2;
}
