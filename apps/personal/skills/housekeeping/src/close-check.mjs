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
import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, sep } from 'node:path';
import { parseArgs } from 'node:util';

import {
  ClaudeCodeAdapter,
  ClaudeCodeStore,
  SessionReadError,
} from '@deepagents/trajectory';
import { parse } from 'yaml';

import {
  NO_LEDGER,
  UsageError,
  bashCalls,
  claudeRoot,
  commandsIn,
  expand,
  firstLine,
  git,
  repoRoot,
  sessionChain,
  sessionLedger,
  toolCalls,
  uncoveredLine,
} from './session.mjs';

async function main() {
  let options;
  try {
    ({ values: options } = parseArgs({
      options: {
        transcript: { type: 'string' },
        all: { type: 'boolean', default: false },
      },
    }));
  } catch (error) {
    throw new UsageError(error.message);
  }
  const chain = await sessionChain(options.transcript, { subagents: true });
  const { ids, trajectories, missing } = chain;
  const tools = toolCalls(trajectories);
  const calls = bashCalls(tools);
  let open = 0;
  let toMark = 0;
  /** @type {Section[]} */
  const sections = [];
  // Every say() follows a print(), so `current` is set before its first use.
  /** @type {Section} */
  let current;
  const print = (heading) => {
    current = { heading, lines: [] };
    sections.push(current);
  };
  // mark: true or 'open' → OPEN, 'check' → CHECK, false → a fact.
  /** @type {(line: string, mark?: boolean | 'open' | 'check') => void} */
  const say = (line, mark = false) => {
    const kind =
      mark === true || mark === 'open'
        ? 'OPEN'
        : mark === 'check'
          ? 'CHECK'
          : 'fact';
    if (kind === 'OPEN') open++;
    if (kind === 'CHECK') toMark++;
    const text = line.trimStart();
    const indent = line.slice(0, line.length - text.length);
    current.lines.push({
      kind,
      depth: indent.length,
      text: `  ${indent}${kind === 'fact' ? '' : `${kind} `}${text}`,
    });
  };
  const none = (list) => {
    if (list.length === 0) say('none');
  };
  // A section of `{ text, mark }` lines, or `none`.
  const sayLines = (lines) => {
    none(lines);
    for (const line of lines) say(line.text, line.mark);
  };
  // A section of lines that are each a CHECK, or `none`.
  const sayChecks = (texts) => {
    none(texts);
    for (const text of texts) say(text, 'check');
  };

  print('Session');
  for (const id of ids)
    say(
      missing.includes(id)
        ? `${id}: no transcript found, its calls not read`
        : id,
      missing.includes(id),
    );

  print('Pushes');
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
        execFileSync(
          'gh',
          [
            'run',
            'list',
            '--commit',
            push.sha,
            '--json',
            'name,status,conclusion,url',
          ],
          {
            cwd: push.repo,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
          },
        ),
      );
    } catch (error) {
      // gh failed: a remote that is a folder on disk has no CI at all, so that push owes no run.
      const url = remoteUrl(push);
      if (url !== null && isLocalPath(url)) {
        say(`  no CI: ${push.remote} is a local repository (${url})`);
        continue;
      }
      runs = rateLimited(error) ? graphqlRuns(push, url) : null;
      if (runs === null) {
        say(
          `could not read CI for ${push.sha.slice(0, 12)}: ${error.code === 'ENOENT' ? 'gh not found' : firstLine(error)}`,
          true,
        );
        continue;
      }
    }
    if (runs.length === 0) say('  no runs');
    for (const run of runs) say(`  ${runLine(run)}`, !isGreen(run));
  }
  for (const line of scheduledRuns(pushes)) say(line.text, line.mark);

  print('Unpushed');
  const commits = (ledger?.commits ?? []).filter((commit) =>
    existsSync(commit.repo),
  );
  const before = open;
  const onBranch = commits.filter((commit) =>
    commit.ref?.startsWith('refs/heads/'),
  );
  for (const [key, group] of Map.groupBy(
    onBranch,
    (commit) => `${commit.repo}\0${commit.ref.slice('refs/heads/'.length)}`,
  )) {
    const [repo, branch] = key.split('\0');
    let listed;
    try {
      git(repo, ['fetch', '--quiet', 'origin', branch]);
      listed = git(repo, [
        'log',
        '--format=%H %s',
        `refs/remotes/origin/${branch}..refs/heads/${branch}`,
      ])
        .split('\n')
        .filter(Boolean);
    } catch (error) {
      say(`could not check ${repo} ${branch}: ${firstLine(error)}`, true);
      continue;
    }
    for (const line of listed) {
      if (group.some((c) => line.startsWith(c.sha)))
        say(`${repo} ${branch} ${line.slice(0, 12)}${line.slice(40)}`, true);
    }
  }
  if (ledger === null) say('not read: no session ledger');
  else if (open === before) say('none');

  print('Ready items');
  const items = new Map();
  const filed = new Set();
  for (const id of ids) {
    try {
      for (const item of backlog([
        'items',
        'list',
        '--session',
        id,
        '--all',
        '--json',
      ]).items) {
        items.set(item.id, item);
        if (item.sessionEvents.some((event) => event.action === 'add'))
          filed.add(item.id);
      }
    } catch (error) {
      say(
        `could not read the backlog items of session ${id}: ${backlogFailure(error)}`,
        true,
      );
    }
  }
  const steps = [];
  for (const item of [...items.values()].filter(
    (i) => i.readiness === 'ready',
  )) {
    try {
      const { conditions } = backlog([
        'items',
        'inspect',
        String(item.id),
        '--json',
      ]).item;
      if (conditions.length > 0) steps.push(item);
    } catch (error) {
      say(
        `could not read the conditions of #${item.id}: ${backlogFailure(error)}`,
        true,
      );
    }
  }
  if (steps.length === 0) say('none');
  for (const item of steps)
    say(
      `#${item.id} ${item.title} (${item.repositoryName}): start it if the user asked for this work in the session, or record on the item why it waits (agent-backlog conditions add ${item.id} --question "<question for the user>" | --event "<what must happen>" | --blocked-by <item>)`,
      true,
    );
  print('Filed');
  if (filed.size === 0) say('none');
  else
    say(
      `${filed.size} item${filed.size === 1 ? '' : 's'} you filed in this session (agent-backlog items list --session ${ids[0]} --all)`,
    );
  print('Waiting items');
  const inspect = itemReader();
  sayLines(
    await waitingLines(
      [...items.values()].filter(
        (i) => i.status === 'open' && i.readiness !== 'ready',
      ),
      ids,
      inspect,
    ),
  );

  const read = commitFiles(commits);
  print('Docs of changed packages');
  sayLines(changedPackageDocs(read, tools));

  print('Stale records');
  sayLines(staleRecords(commits, inspect));

  print('Tests of touched packages');
  sayLines(untestedPackages(tools, calls, read));

  print('Created outside repos');
  sayChecks(createdOutsideRepos(tools, calls));

  print('Left by test runs');
  sayLines(leftByTestRuns(tools, calls));

  print('Plans');
  sayLines(planLines(tools));

  print('Memories');
  sayLines(memoryLines(tools, calls));

  const main = trajectories.flatMap((trajectory) => trajectory.steps);
  print('Requests');
  sayChecks(typedPrompts(main));

  print('Skills');
  sayChecks(invokedSkills(main, tools));

  print('Promises');
  sayChecks([...ownPromises(main), ...dialogAnswers(trajectories)]);

  const last = () =>
    `${open === 0 ? 'Nothing open.' : `Open: ${open}`}${toMark > 0 ? ` To mark: ${toMark}` : ''}`;
  const log = join(claudeRoot, 'housekeeping', 'runs', `${ids[0]}.log`);
  let whole = [`The whole list is in ${log}`];
  try {
    mkdirSync(dirname(log), { recursive: true });
    appendFileSync(
      log,
      `${[`=== ${new Date().toISOString()} close-check ${ids.join(',')}`, ...fullForm(sections), last()].join('\n')}\n`,
    );
  } catch (error) {
    if (typeof error.code !== 'string') throw error; // only a file system failure is a failed write
    print('Run log');
    say(`could not append to ${log}: ${error.message}`, true);
    whole = [];
  }
  const form = options.all
    ? [
        last(),
        ...whole,
        ...sections.flatMap(openLines),
        'Every line follows:',
        ...fullForm(sections),
      ]
    : shortForm(sections);
  console.log([...form, last()].join('\n'));
  return open === 0 ? 0 : 1;
}

/** @typedef {{ kind: 'OPEN' | 'CHECK' | 'fact', depth: number, text: string }} Line */
/** @typedef {{ heading: string, lines: Line[] }} Section */

/** @type {(sections: Section[]) => string[]} */
const fullForm = (sections) =>
  sections.flatMap(({ heading, lines }) => [
    heading,
    ...lines.map((line) => line.text),
  ]);

// The heading of a section that holds an OPEN line, with each OPEN line and the lines it sits under.
/** @type {(section: Section) => string[]} */
const openLines = ({ heading, lines }) => {
  const kept = withAncestors(lines);
  return kept.length > 0 ? [heading, ...kept.map((line) => line.text)] : [];
};

// The open lines of each section, and one count line per section with CHECK lines.
/** @type {(sections: Section[]) => string[]} */
const shortForm = (sections) =>
  sections.flatMap((section) => {
    const { heading, lines } = section;
    const toMark = lines.filter((line) => line.kind === 'CHECK').length;
    return [
      ...openLines(section),
      ...(toMark > 0
        ? [`CHECK ${heading}: ${toMark} to mark (close-check --all lists them)`]
        : []),
    ];
  });

// Each OPEN line and its ancestors, in their order: an ancestor is the nearest earlier line with a smaller depth, then
// that line's own ancestor.
/** @type {(lines: Line[]) => Line[]} */
const withAncestors = (lines) => {
  /** @type {Set<Line>} */
  const kept = new Set();
  for (const [index, line] of lines.entries()) {
    if (line.kind !== 'OPEN') continue;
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

const backlog = (args) =>
  JSON.parse(
    execFileSync('agent-backlog', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 256 * 1024 * 1024,
    }),
  );
const backlogFailure = (error) =>
  error.code === 'ENOENT' ? 'agent-backlog not found' : firstLine(error);

// A live session's transcript changed within this window. On 2026-12-17, 29 main transcripts had changed in the last
// 12 hours, the 29 long-lived sessions of that day's case (#8952), and 62 in the last 24 hours, the day before's
// ended sessions among them. No other window in these scripts or in session.mjs bounds a session by its age.
const LIVE_HOURS = 12;

// Reads a backlog item by its numeric id, once a run: { item }, or { error } with the reason.
function itemReader() {
  const inspected = new Map();
  return (id) => {
    if (!inspected.has(id)) {
      try {
        inspected.set(id, {
          item: backlog(['items', 'inspect', String(id), '--json']).item,
        });
      } catch (error) {
        inspected.set(id, { error: backlogFailure(error) });
      }
    }
    return inspected.get(id);
  };
}

// Each waiting item of the session with its conditions read live: `items inspect` runs the stale npm and git checks
// of its published and clean conditions before it answers, so their state is the source's.
async function waitingLines(waiting, chainIds, inspect) {
  const shown = waiting.map((item) => ({ item, read: inspect(item.id) }));
  const blockers = new Set(
    shown.flatMap(({ read }) =>
      (read.item?.conditions ?? [])
        .filter((c) => c.kind === 'blocked-by' && c.state !== 'met')
        .map((c) => c.blockingItemId),
    ),
  );
  const naming = await sessionsNaming(
    [...blockers].filter((id) => inspect(id).item?.status === 'open'),
    chainIds,
  );
  const lines = [];
  for (const { item, read } of shown) {
    const title = `#${item.id} ${item.title} (${item.repositoryName})`;
    if (read.error !== undefined) {
      lines.push({
        text: `${title}: could not read its conditions: ${read.error}`,
        mark: 'open',
      });
      continue;
    }
    lines.push(
      read.item.readiness === 'ready'
        ? { text: `${title}: every condition is met now`, mark: 'open' }
        : { text: title, mark: false },
    );
    for (const condition of read.item.conditions) {
      const line = conditionLine(condition, inspect, naming);
      lines.push({ text: `  ${line.text}`, mark: line.mark });
    }
  }
  return lines;
}

// One condition of a waiting item, as its live state reads.
function conditionLine(condition, inspect, naming) {
  const met = condition.state === 'met';
  switch (condition.kind) {
    case 'blocked-by': {
      const id = condition.blockingItemId;
      if (met) return { text: `done: blocked by #${id}, which is done` };
      const read = inspect(id);
      if (read.error !== undefined)
        return {
          text: `blocked by #${id}: could not read it: ${read.error}`,
          mark: 'open',
        };
      const blocker = read.item;
      const head = `blocked by #${id} ${clip(blocker.title)} (${blocker.repositoryName}): ${blocker.status}, ${blocker.readiness}`;
      const session = naming.get(id);
      if (session !== undefined)
        return {
          text: `${head}; named by session ${session.id}${session.cwd === undefined ? '' : ` in ${session.cwd}`} (changed ${iso(session.changed.getTime())})`,
        };
      return {
        text: `${head}; no session changed in the last ${LIVE_HOURS} hours names #${id}`,
        mark: blocker.readiness === 'ready' ? 'open' : false,
      };
    }
    case 'published':
    case 'clean': {
      const name =
        condition.kind === 'published'
          ? `published ${condition.packageName}@${condition.range}`
          : `clean ${condition.repositoryName}:${condition.glob}`;
      // The backlog stores no check until npm or git first answers one (agent-backlog storedState: unknown).
      if (condition.check === null) return { text: `${name}: not checked yet` };
      return {
        text: met
          ? `done: ${name}: ${clip(condition.check.detail)}`
          : `${name}: ${condition.state}: ${clip(condition.check.detail)}`,
      };
    }
    case 'decision':
      return {
        text: met
          ? `done: question "${clip(condition.question)}": ${clip(condition.answer.text)}`
          : `question "${clip(condition.question)}"`,
      };
    case 'until':
      return met
        ? {
            text: `done: until "${clip(condition.text)}": ${clip(condition.met.note)}`,
          }
        : untilLine(condition, inspect);
    default:
      return { text: `${condition.kind}: ${condition.state}` };
  }
}

// An until condition that is not met: what its text names that would make it true, each read now. An item it names
// that is done, or a version npm has, makes it met but not resolved. A text that names no trigger is open: nothing
// will make it true or notice (Ezz 2026-12-17, #8952).
function untilLine(condition, inspect) {
  const { text } = condition;
  const items = [...text.matchAll(/(?<!PR )#(\d+)\b/gi)].map((m) =>
    Number(m[1]),
  );
  const specs = [...text.matchAll(VERSION)].map((m) => m[1]);
  const head = `until "${clip(text)}"`;
  if (items.length === 0 && specs.length === 0)
    return /\b(?:Ezz|the user)\b|\ba third\b/i.test(text)
      ? { text: head }
      : { text: `${head}: no trigger named`, mark: 'open' };
  const found = [];
  const done = [];
  for (const id of new Set(items)) {
    const read = inspect(id);
    if (read.error !== undefined)
      return {
        text: `${head}: could not read #${id}: ${read.error}`,
        mark: 'open',
      };
    (read.item.status === 'done' ? done : found).push(
      `#${id} is ${read.item.status}`,
    );
  }
  for (const spec of new Set(specs)) {
    let versions;
    try {
      versions = npmVersions(spec);
    } catch (error) {
      return {
        text: `${head}: could not read ${spec} on npm: ${error.code === 'ENOENT' ? 'npm not found' : npmFailure(error)}`,
        mark: 'open',
      };
    }
    if (versions.length > 0)
      done.push(`npm has ${spec.replace(/@[^@]*$/, '')}@${versions.at(-1)}`);
    else found.push(`npm has no ${spec}`);
  }
  if (done.length === 0) return { text: `${head}: ${found.join('; ')}` };
  return {
    text: `${head}: met, not resolved: ${done.join('; ')} (agent-backlog conditions resolve ${condition.id} --message <what happened>)`,
    mark: 'open',
  };
}

// A package version an until text names: `<package>@<range>`, the backlog's own --published form.
const VERSION =
  /(?<![\w@/])((?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*@[~^<>=]*\d[\w.<>=^~|*-]*)/gi;

// The versions npm has of `spec` (<package>@<range>), newest last; none when npm answers E404 (no such package, or no
// version in the range). A copy of agent-backlog's NpmRegistry.check (copied.md).
function npmVersions(spec) {
  try {
    const out = execFileSync('npm', ['view', spec, 'version', '--json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 60_000,
    });
    return [out.trim() ? JSON.parse(out) : []].flat();
  } catch (error) {
    if (npmError(error)?.code === 'E404') return [];
    throw error;
  }
}

// npm prints a failure of `--json` as `{ "error": { code, summary } }` on stdout.
function npmError(error) {
  try {
    return JSON.parse(String(error.stdout ?? '')).error;
  } catch {
    return undefined;
  }
}
const npmFailure = (error) => npmError(error)?.summary ?? firstLine(error);

// For each item id, the newest live session that names it (`#<id>`): a main transcript that changed in the last
// LIVE_HOURS hours, but the chain's own. Each transcript is read once, and only when an id needs it.
async function sessionsNaming(itemIds, chainIds) {
  const naming = new Map();
  if (itemIds.length === 0) return naming;
  const store = new ClaudeCodeStore({ root: claudeRoot });
  const since = new Date(Date.now() - LIVE_HOURS * 3_600_000);
  for await (const session of store.sessions({ since })) {
    if (chainIds.includes(session.id)) continue;
    let text;
    try {
      text = await readFile(session.session.transcriptPath, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') continue; // removed since it was listed
      throw error;
    }
    for (const id of itemIds)
      if (!naming.has(id) && new RegExp(`#${id}(?!\\d)`).test(text))
        naming.set(id, session);
    if (naming.size === itemIds.length) break;
  }
  return naming;
}

const clip = (text) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > 160 ? `${line.slice(0, 159)}…` : line;
};
const inside = (path, dir) =>
  path === dir || path.startsWith(dir.endsWith(sep) ? dir : dir + sep);

// The URL that the push's remote has in its repo now; null when git cannot read it.
// gh's REST quota (5,000 calls an hour per account) is spent; GraphQL has a quota of its own (#7598).
function rateLimited(error) {
  return /API rate limit exceeded/.test(String(error.stderr ?? ''));
}

// The runs of the pushed commit from the GraphQL API, in `gh run list`'s shape, or null when they cannot be read.
function graphqlRuns(push, url) {
  const repo = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec(url ?? '');
  if (repo === null) return null;
  try {
    const answer = JSON.parse(
      execFileSync(
        'gh',
        [
          'api',
          'graphql',
          '-f',
          'query=query($owner:String!,$name:String!,$sha:GitObjectID!){repository(owner:$owner,name:$name){object(oid:$sha){... on Commit{checkSuites(first:50){nodes{status conclusion workflowRun{url workflow{name}}}}}}}}',
          '-F',
          `owner=${repo[1]}`,
          '-F',
          `name=${repo[2]}`,
          '-F',
          `sha=${push.sha}`,
        ],
        { cwd: push.repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      ),
    );
    return answer.data.repository.object.checkSuites.nodes
      .filter((suite) => suite.workflowRun !== null)
      .map((suite) => ({
        name: suite.workflowRun.workflow.name,
        status: suite.status.toLowerCase(),
        conclusion: (suite.conclusion ?? '').toLowerCase(),
        url: suite.workflowRun.url,
      }));
  } catch {
    return null;
  }
}

// The scheduled runs of one workflow file since `since`, from the check suites of the
// branch's newest commits (GraphQL lists a workflow's runs only by its node id), in
// `gh run list`'s shape, or null when they cannot be read (#7601). A copy of
// graphqlRuns' repo match, gh call and run mapping (copied.md).
function graphqlScheduledRuns(head, url, file, since) {
  const repo = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec(url ?? '');
  if (repo === null) return null;
  try {
    const answer = JSON.parse(
      execFileSync(
        'gh',
        [
          'api',
          'graphql',
          '-f',
          'query=query($owner:String!,$name:String!,$ref:String!){repository(owner:$owner,name:$name){ref(qualifiedName:$ref){target{... on Commit{history(first:30){nodes{oid checkSuites(first:50){nodes{status conclusion workflowRun{event url createdAt file{path} workflow{name}}}}}}}}}}}',
          '-F',
          `owner=${repo[1]}`,
          '-F',
          `name=${repo[2]}`,
          '-F',
          `ref=refs/heads/${head.branch}`,
        ],
        { cwd: head.repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      ),
    );
    return answer.data.repository.ref.target.history.nodes.flatMap((commit) =>
      commit.checkSuites.nodes
        .filter(
          ({ workflowRun }) =>
            workflowRun !== null &&
            workflowRun.event === 'schedule' &&
            workflowRun.file.path.endsWith(`/${file}`) &&
            Date.parse(workflowRun.createdAt) >= since,
        )
        .map((suite) => ({
          name: suite.workflowRun.workflow.name,
          status: suite.status.toLowerCase(),
          conclusion: (suite.conclusion ?? '').toLowerCase(),
          url: suite.workflowRun.url,
          headSha: commit.oid,
        })),
    );
  } catch {
    return null;
  }
}

function remoteUrl(push) {
  try {
    return git(push.repo, ['remote', 'get-url', push.remote]).trim();
  } catch {
    return null;
  }
}

// A git URL that names a folder on disk: file://, or a path (git's scp form `host:path` and any `scheme://` are not).
function isLocalPath(url) {
  if (url.startsWith('file://') || /^[a-z]:[\\/]/i.test(url)) return true;
  return !url.includes('://') && !/^[^/\\]+:/.test(url);
}

const isGreen = (run) =>
  run.status === 'completed' && run.conclusion === 'success';
const runLine = (run) =>
  `${run.name}: ${run.status}${run.conclusion ? ` ${run.conclusion}` : ''} ${run.url}`;
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

// The workflows at `sha` that run on a schedule: each .github/workflows/*.y(a)ml with an `on.schedule`, with its
// top-level `name` (else its file name) and its cron expressions; and each that is not valid YAML, or whose schedule
// is not a list of cron entries, with the error. The failsafe schema keeps every scalar as the file writes it (a name
// `1.10` is no number) and reads an empty one as ''.
function scheduledWorkflows(repo, sha) {
  const files = git(repo, ['ls-tree', '--name-only', sha, '.github/workflows/'])
    .split('\n')
    .filter((file) => /\.ya?ml$/.test(file));
  const scheduled = [];
  const invalid = [];
  for (const file of files) {
    const text = git(repo, ['show', `${sha}:${file}`]);
    let workflow;
    try {
      workflow = parse(text, { schema: 'failsafe' });
    } catch (error) {
      invalid.push({ file, error });
      continue;
    }
    // An empty file parses to null.
    const schedule = workflow?.on?.schedule;
    if (!schedule) continue;
    // GitHub takes a schedule only as a list of entries that each hold a cron.
    if (
      !Array.isArray(schedule) ||
      !schedule.every((entry) => typeof entry.cron === 'string')
    ) {
      invalid.push({
        file,
        error: new Error('on.schedule is not a list of cron entries'),
      });
      continue;
    }
    if (schedule.length === 0) continue;
    scheduled.push({
      file: basename(file),
      name: workflow.name || basename(file),
      crons: schedule.map(({ cron }) => cron),
    });
  }
  return { scheduled, invalid };
}

// For each repo and branch the session pushed, the runs of each scheduled workflow at its last pushed head that
// started on that branch at or after the session's first push there (R20: a nightly run broke on the session's change).
function scheduledRuns(pushes) {
  const lines = [];
  for (const group of Map.groupBy(
    pushes.filter((push) => existsSync(push.repo)),
    (push) => `${push.repo}\0${push.branch}`,
  ).values()) {
    const head = /** @type {(typeof group)[number]} */ (group.at(-1));
    const since = Math.min(...group.map((push) => push.at));
    let workflows;
    try {
      workflows = scheduledWorkflows(head.repo, head.sha);
    } catch (error) {
      lines.push({
        text: `could not read the workflows of ${head.repo} at ${head.sha.slice(0, 12)}: ${firstLine(error)}`,
        mark: 'open',
      });
      continue;
    }
    for (const { file, error } of workflows.invalid)
      lines.push({
        text: `could not read ${file} of ${head.repo} at ${head.sha.slice(0, 12)}: ${firstLine(error)}`,
        mark: 'open',
      });
    if (workflows.scheduled.length === 0) continue;
    const title = `${head.repo} ${head.branch}: scheduled workflows`;
    if (!Number.isFinite(since)) {
      lines.push({
        text: `${title}: not read, the ledger gives no time for the push`,
        mark: 'open',
      });
      continue;
    }
    const block = [];
    for (const workflow of workflows.scheduled) {
      let runs;
      try {
        runs = JSON.parse(
          execFileSync(
            'gh',
            [
              'run',
              'list',
              '--workflow',
              workflow.file,
              '--branch',
              head.branch,
              '--event',
              'schedule',
              '--created',
              `>=${iso(since)}`,
              '--json',
              'name,status,conclusion,url,headSha',
            ],
            {
              cwd: head.repo,
              encoding: 'utf8',
              stdio: ['ignore', 'pipe', 'pipe'],
            },
          ),
        );
      } catch (error) {
        // A remote that is a folder on disk has no CI; the push lines above already say so.
        const url = remoteUrl(head);
        if (url !== null && isLocalPath(url)) break;
        runs = rateLimited(error)
          ? graphqlScheduledRuns(head, url, workflow.file, since)
          : null;
        if (runs === null) {
          block.push({
            text: `  could not read the scheduled runs of ${workflow.file}: ${error.code === 'ENOENT' ? 'gh not found' : firstLine(error)}`,
            mark: 'open',
          });
          continue;
        }
      }
      if (runs.length === 0)
        block.push({
          text: `  ${workflow.name}: no scheduled run since the push (cron ${workflow.crons.join(', ')})`,
          mark: 'check',
        });
      for (const run of runs)
        block.push({
          text: `  ${runLine(run)} (head ${run.headSha.slice(0, 12)})`,
          mark: isGreen(run) ? false : 'open',
        });
    }
    if (block.length === 0) continue;
    lines.push({ text: `${title} since ${iso(since)}`, mark: false }, ...block);
  }
  return lines;
}

// The nearest folder at or above `dir`, inside `repo`, with package.json or project.json; null when none.
function packageOf(dir, repo) {
  for (let at = dir; inside(at, repo); at = dirname(at)) {
    if (
      existsSync(join(at, 'package.json')) ||
      existsSync(join(at, 'project.json'))
    )
      return at;
    if (at === repo) break;
  }
  return null;
}

const PACKAGE_DOCS = [
  'README.md',
  'AGENTS.md',
  'CLAUDE.md',
  'CONTEXT.md',
  'GLOSSARY.md',
];
const REPO_DOCS = ['AGENTS.md', 'CLAUDE.md'];

// Each session commit with the files it changed (`git show --name-only`, repo-relative) and its commit time (ms), or
// with the error git gave.
function commitFiles(commits) {
  return commits.map(({ repo, sha }) => {
    try {
      const [time, ...files] = git(repo, [
        'show',
        '--name-only',
        '--format=%ct',
        sha,
      ]).split('\n');
      return {
        repo,
        sha,
        time: Number(time) * 1000,
        files: files.filter(Boolean),
      };
    } catch (error) {
      return { repo, sha, error: firstLine(error) };
    }
  });
}

// The file each Edit-like call changed, absolute, with the repo that holds it (null when none) and the call's time.
function editedFiles(tools) {
  const files = [];
  for (const call of tools) {
    if (!EDIT_TOOLS.has(call.name) || typeof editedPath(call) !== 'string')
      continue;
    const file = expand(editedPath(call), call.cwd);
    let dir = dirname(file);
    while (!existsSync(dir) && dir !== dirname(dir)) dir = dirname(dir);
    files.push({ file, dir, repo: repoRoot(dir), done: call.done });
  }
  return files;
}

function changedPackageDocs(read, tools) {
  const lines = [];
  const repos = new Map(); // repo → repo-relative files the session changed, committed or not
  const changedIn = (repo) => {
    const changed = repos.get(repo) ?? new Set();
    repos.set(repo, changed);
    return changed;
  };
  for (const entry of read) {
    if ('error' in entry) {
      lines.push({
        text: `could not read commit ${entry.sha} in ${entry.repo}: ${entry.error}`,
        mark: 'open',
      });
      changedIn(entry.repo);
      continue;
    }
    for (const file of entry.files) changedIn(entry.repo).add(file);
  }
  for (const { file, repo } of editedFiles(tools))
    if (repo !== null) changedIn(repo).add(relative(repo, file));
  for (const [repo, changed] of repos) {
    const packages = new Set();
    for (const file of changed) {
      let dir = dirname(join(repo, file));
      while (!existsSync(dir) && inside(dir, repo)) dir = dirname(dir);
      const pkg = packageOf(dir, repo);
      if (pkg) packages.add(pkg);
    }
    if (packages.size === 0) continue;
    const unchanged = (doc) =>
      existsSync(doc) && !changed.has(relative(repo, doc));
    const marks = [];
    for (const pkg of [...packages].sort()) {
      for (const name of PACKAGE_DOCS)
        if (unchanged(join(pkg, name)))
          marks.push(relative(repo, join(pkg, name)));
      // An accepted ADR is history: one line for the folder, not one per decision (docs guide, after Nygard).
      const adr = join(pkg, 'docs', 'adr');
      const decisions = existsSync(adr)
        ? readdirSync(adr).filter((name) => name.endsWith('.md'))
        : [];
      if (decisions.length === 0) continue;
      const edited = decisions.filter((name) =>
        changed.has(relative(repo, join(adr, name))),
      ).length;
      const count = `${decisions.length} decision${decisions.length === 1 ? '' : 's'}${edited > 0 ? `, ${edited} changed by this session` : ''}`;
      marks.push(
        `${relative(repo, adr)} (${count}): a decision this change overturns gets a status paragraph`,
      );
    }
    // A repo whose root is a package listed its root docs with the package's (#7528).
    if (!packages.has(repo))
      for (const name of REPO_DOCS)
        if (unchanged(join(repo, name))) marks.push(name);
    if (marks.length === 0) continue;
    lines.push({ text: repo, mark: false });
    for (const text of marks) lines.push({ text: `  ${text}`, mark: 'check' });
  }
  return lines;
}

// A review file as the record reviewer writes it (references/record-reviewer.md, Write): `missing` when there is
// none, `unreadable` when it breaks the shape, else its STALE texts (none: an empty list) and the time it was
// written.
function readReview(sha) {
  const file = join(claudeRoot, 'housekeeping', 'reviews', `${sha}.md`);
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { file, state: 'missing' };
  }
  const [first, ...body] = text.split('\n').map((line) => line.trimEnd());
  const stale = body
    .filter((line) => line.startsWith('STALE:'))
    .map((line) => line.slice('STALE:'.length).trim());
  if (
    first !== `REVIEW ${sha}` ||
    (stale.length === 0 && body.find(Boolean) !== 'none')
  )
    return { file, state: 'unreadable' };
  return { file, state: 'read', stale, written: bornAt(file) };
}

// The session's marks file of a review: the first word of each `FALSE: <first word> — <the line that shows it>` line.
// `error`: why the file is there and could not be read.
function readMarks(sha) {
  const file = join(claudeRoot, 'housekeeping', 'reviews', `${sha}.false.md`);
  try {
    const lines = readFileSync(file, 'utf8').split('\n');
    const words = lines.flatMap(
      (line) => /^FALSE:\s*(\S+)\s+—\s+\S/.exec(line)?.[1] ?? [],
    );
    return { file, words };
  } catch (error) {
    if (error.code === 'ENOENT') return { file, words: [] };
    return { file, words: [], error: firstLine(error) };
  }
}

// When a backlog item last changed. A condition added, answered or met leaves updatedAtMs as it was. A condition's
// check time is left out: the backlog's own npm and git checks set it, and they fix no record.
const itemChangedAt = (item) =>
  Math.max(
    item.updatedAtMs,
    ...item.conditions.flatMap((condition) => [
      condition.createdAtMs,
      condition.answer?.answeredAtMs ?? 0,
      condition.met?.metAtMs ?? 0,
    ]),
  );

// The absolute path a STALE text names (its first word, `path:line`), or null for a backlog item (`#id`). A relative
// path is relative to the repo of the reviewed commit.
function stalePath(text, repo) {
  const [word] = text.split(/\s/);
  if (!word || word.startsWith('#')) return null;
  return expand(word.replace(/:\d[\d,-]*$/, ''), repo);
}

// Why a commit without a review of its own still needs one, or null when it answers reviews: its message has an
// `Answers-review: <full sha>` trailer for each review it answers, each of those reviews is read and has STALE lines,
// and every file its diff touches is a path one of those STALE lines names (#7235).
function unansweredReason(repo, sha, commits) {
  const answered = git(repo, [
    'show',
    '-s',
    '--format=%(trailers:key=Answers-review,valueonly)',
    sha,
  ])
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (answered.length === 0) return '';
  const named = new Set();
  for (const reviewed of answered) {
    const review = /^[0-9a-f]{40}$/.test(reviewed)
      ? readReview(reviewed)
      : null;
    if (review?.state !== 'read' || review.stale.length === 0)
      return `: its Answers-review ${reviewed} names no review with STALE lines`;
    const reviewedRepo =
      commits.find((commit) => commit.sha === reviewed)?.repo ?? repo;
    for (const text of review.stale) {
      const path = stalePath(text, reviewedRepo);
      if (path !== null) named.add(path);
    }
  }
  const touched = git(repo, [
    'show',
    '--name-only',
    '--no-renames',
    '--format=',
    sha,
  ])
    .split('\n')
    .filter(Boolean);
  const other = touched.find((file) => !named.has(join(repo, file)));
  // A commit that changes no file makes no record stale, so it needs no review either.
  if (other !== undefined)
    return `: it answers ${answered.map((s) => s.slice(0, 8)).join(', ')}, but changes ${other}, which no STALE line of ${answered.length === 1 ? 'that review' : 'those reviews'} names`;
  return null;
}

// The line of a STALE text that a machine cannot settle, or null when it is settled (see Stale records above).
function unsettledLine(text, repo, review, marks, inspect) {
  const [word] = text.split(/\s/);
  if (marks.words.includes(word)) return null;
  const unread = (reason) => ({
    text: `${text} (could not read the record: ${reason})`,
    mark: 'check',
  });
  let changed;
  const id = /^#(\d+)$/.exec(word)?.[1];
  if (id !== undefined) {
    const read = inspect(Number(id));
    if (read.error !== undefined) return unread(read.error);
    if (read.item.status === 'done') return null;
    changed = itemChangedAt(read.item);
  } else {
    const path = stalePath(text, repo);
    if (path === null) return { text, mark: 'check' };
    try {
      const stats = statSync(path);
      if (stats.isDirectory()) return unread('it is a folder');
      changed = stats.mtimeMs;
    } catch (error) {
      if (error.code !== 'ENOENT') return unread(firstLine(error));
      // A plain word ("memory"), or a repo before the path ("~/other: docs/a.md"), never named a file that is now gone.
      return /[/.]|:\d/.test(word) && !word.endsWith(':')
        ? null
        : { text, mark: 'check' };
    }
  }
  if (changed > review.written) return null;
  return {
    text: `${text} (the record has not changed since this review; fix it, or add to ${marks.file.replace(homedir() + sep, `~${sep}`)}: FALSE: ${word} — <the line that shows it>)`,
    mark: 'open',
  };
}

// The review of each commit, as the record reviewer writes it (references/record-reviewer.md, Write).
function staleRecords(commits, inspect) {
  const lines = [];
  for (const { repo, sha } of commits) {
    const name = `${repo} ${sha.slice(0, 8)}`;
    const review = readReview(sha);
    if (review.state === 'missing') {
      let reason;
      try {
        reason = unansweredReason(repo, sha, commits);
      } catch (error) {
        reason = `: could not read the commit: ${firstLine(error)}`;
      }
      if (reason === null) {
        lines.push({
          text: `${name}: answers a review and changes only the records its STALE lines name`,
          mark: false,
        });
        continue;
      }
      lines.push({
        text: `${repo} ${sha}: not reviewed for stale records${reason} (run the record reviewer for this full sha, SKILL.md Finish)`,
        mark: 'open',
      });
      continue;
    }
    if (review.state === 'unreadable') {
      lines.push({
        text: `${name}: unreadable review ${review.file}: it must start with "REVIEW ${sha}", then STALE lines or none`,
        mark: 'open',
      });
      continue;
    }
    const marks = readMarks(sha);
    if (marks.error !== undefined)
      lines.push({
        text: `${name}: could not read ${marks.file}: ${marks.error}`,
        mark: 'open',
      });
    const unsettled = review.stale
      .map((text) => unsettledLine(text, repo, review, marks, inspect))
      .filter((line) => line !== null);
    for (const { text, mark } of unsettled)
      lines.push({ text: `${name}: ${text}`, mark });
    const settled = review.stale.length - unsettled.length;
    if (settled > 0)
      lines.push({
        text: `${name}: ${settled} stale record${settled === 1 ? '' : 's'} settled`,
        mark: false,
      });
  }
  return lines;
}

const EDIT_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'MultiEdit']);
const editedPath = (call) => call.input.file_path ?? call.input.notebook_path;

function isTestCommand(words) {
  const [first, ...rest] =
    words[0] && basename(words[0]) === 'npx' ? words.slice(1) : words;
  if (!first) return false;
  const program = basename(first);
  if (['vitest', 'jest', 'mocha'].includes(program)) return true;
  if (program === 'nx')
    return rest.some(
      (w) =>
        /(?:^|[:,])test(?:[:,]|$)/.test(w) ||
        /^--targets?=(?:.*,)?test(?:,|$)/.test(w),
    );
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(program))
    return rest.includes('test');
  if (program === 'node')
    return rest.some(
      (w) =>
        w === '--test' ||
        w.startsWith('--test-') ||
        /\.test\.[cm]?[jt]sx?$/.test(w),
    );
  return false;
}

function packageNames(pkg) {
  const names = new Set([basename(pkg)]);
  for (const file of ['package.json', 'project.json']) {
    try {
      const { name } = JSON.parse(readFileSync(join(pkg, file), 'utf8'));
      if (typeof name === 'string') names.add(name);
    } catch (error) {
      // No such file, or not JSON.
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError))
        throw error;
    }
  }
  return names;
}

// A test command run in `dir` with `words` is for the package `pkg` of `repo`.
function testsPackage(words, dir, pkg, repo) {
  if (dir && inside(dir, pkg)) return true;
  const program = words.map((w) => basename(w));
  const nx = program.indexOf('nx');
  // `nx -t <targets>` is nx's run-many.
  if (
    dir &&
    inside(dir, repo) &&
    nx !== -1 &&
    (words.includes('affected') ||
      words.includes('run-many') ||
      words[nx + 1]?.startsWith('-'))
  )
    return true;
  const names = packageNames(pkg);
  return words
    .slice(1)
    .some(
      (w) =>
        names.has(w) ||
        names.has(w.split(':')[0]) ||
        (!w.startsWith('-') && dir && inside(expand(w, dir), pkg)),
    );
}

// The targets whose result an edit can change (#7528): a build, format or sync run before the last edit is no stale
// check. `check` is a repo check such as copy-check:check or readme-table:check. `test` is not here: the package
// lines already name each edited package with no test after its last edit, and a second line would repeat them.
const CHECK_TARGETS = new Set(['typecheck', 'lint', 'check']);
// nx's own commands that read as `<project>:<target>`: `nx format:check` is no project's check target.
const NX_COMMANDS = new Set(['format:check', 'format:write', 'sync:check']);

// The checks an nx command runs: `<project>:<target>` for each `nx run <p>:<t>` (or `nx <p>:<t>`), and
// `nx affected -t <target>` / `nx run-many -t <target>` for each target of `-t`, `--target(s)` (`nx -t` is run-many),
// each target one of CHECK_TARGETS. A word with a shell variable or a command substitution names no check the script
// can know (`nx run $p:lint` in a loop).
function checkNames(words) {
  const [first, ...rest] =
    words[0] && basename(words[0]) === 'npx' ? words.slice(1) : words;
  if (!first || basename(first) !== 'nx') return [];
  const names = [];
  const targets = [];
  for (let k = 0; k < rest.length; k++) {
    const word = rest[k];
    if (/[$`]/.test(word) || (k === 0 && NX_COMMANDS.has(word))) continue;
    const listed = word.match(/^--targets?=(.*)$/);
    if (listed) targets.push(...listed[1].split(','));
    else if (['-t', '--target', '--targets'].includes(word))
      while (rest[k + 1] !== undefined && !rest[k + 1].startsWith('-'))
        targets.push(...rest[++k].split(','));
    else if (/^[^-:][^:]*:[^:]+/.test(word)) {
      const [project, target] = word.split(':');
      if (CHECK_TARGETS.has(target)) names.push(`${project}:${target}`);
    }
  }
  const verb =
    rest.find((w) => w === 'affected' || w === 'run-many') ??
    (rest[0]?.startsWith('-') ? 'run-many' : undefined);
  if (verb)
    for (const target of targets)
      if (CHECK_TARGETS.has(target)) names.push(`nx ${verb} -t ${target}`);
  return names;
}

function untestedPackages(tools, calls, read) {
  const touched = new Map(); // package → { repo, done, file, sha? }
  const lastEdit = new Map(); // repo → { done, file }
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
  // A file a session commit changed and no Edit-like call did (a `sed -i`, a script): its edit time is the last Bash call
  // whose simple command, not git's, names it as a word or a redirection target, else the commit's time.
  const named = calls.flatMap((call) =>
    commandsIn(call.command, call.cwd)
      .filter((c) => c.words[0] === undefined || basename(c.words[0]) !== 'git')
      .map((c) => ({
        done: call.done,
        paths: new Set(
          [
            ...c.words.slice(1).filter((w) => !w.startsWith('-')),
            ...c.writes,
          ].map((w) => expand(w, c.dir)),
        ),
      })),
  );
  const byEdit = new Set(edited.map(({ file }) => file));
  for (const entry of read) {
    if ('error' in entry) continue;
    for (const name of entry.files) {
      const file = join(entry.repo, name);
      if (byEdit.has(file)) continue;
      let dir = dirname(file);
      while (!existsSync(dir) && inside(dir, entry.repo)) dir = dirname(dir);
      const done = named.findLast((c) => c.paths.has(file))?.done ?? entry.time;
      note(entry.repo, packageOf(dir, entry.repo), {
        done,
        file,
        sha: entry.sha,
      });
    }
  }
  const runs = calls.flatMap((call) =>
    commandsIn(call.command, call.cwd).map((c) => ({ ...c, done: call.done })),
  );
  const tests = runs.filter((run) => isTestCommand(run.words));
  const lines = [];
  for (const [pkg, { repo, done, file, sha }] of [...touched].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const ran = tests.some(
      (run) => run.done > done && testsPackage(run.words, run.dir, pkg, repo),
    );
    lines.push(
      ran
        ? { text: `${pkg}: a test ran after the last edit`, mark: false }
        : {
            text: `${pkg}: no test ran after the last edit (${relative(pkg, file)}${sha ? `, commit ${sha.slice(0, 8)}` : ''})`,
            mark: 'open',
          },
    );
  }
  // A check (typecheck, lint, copy-check:check, …) whose last run in a repo came before the repo's last edit (R17).
  const roots = new Map();
  const rootOf = (dir) => {
    if (!roots.has(dir)) roots.set(dir, repoRoot(dir));
    return roots.get(dir);
  };
  const checks = new Map(); // repo → check name → time of its last run
  for (const run of runs) {
    const names = checkNames(run.words);
    const repo = names.length > 0 && run.dir ? rootOf(run.dir) : null;
    if (!repo) continue;
    const ran = checks.get(repo) ?? new Map();
    checks.set(repo, ran);
    for (const name of names)
      if (!(ran.get(name) > run.done)) ran.set(name, run.done);
  }
  for (const [repo, ran] of [...checks].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const edit = lastEdit.get(repo);
    if (!edit) continue;
    for (const [name, done] of ran)
      if (done < edit.done)
        lines.push({
          text: `${repo}: ${name} last ran ${iso(done)}, before the last edit (${relative(repo, edit.file)} ${iso(edit.done)})`,
          mark: 'open',
        });
  }
  return lines;
}

function leftByTestRuns(tools, calls) {
  const start = Math.min(
    ...[...tools, ...calls].map((call) => call.at).filter(Number.isFinite),
  );
  const repos = new Set();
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
        'ls-files',
        '--others',
        '--directory',
        '--exclude-standard',
      ]).split('\n');
    } catch {
      continue;
    }
    const born = untracked.filter(
      (path) => path.endsWith('/') && bornSince(join(repo, path), start),
    );
    if (born.length === 0) continue;
    lines.push({ text: repo, mark: false });
    for (const path of born) lines.push({ text: `  ${path}`, mark: 'check' });
  }
  return lines;
}

// Birth time where the file system keeps one (APFS, ext4 with statx), else the change time.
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

// Under ~/.claude only scratch is clean-up; the rest (plans, memory, settings) are records.
function outsideRepos(path) {
  if (inside(path, claudeRoot) && !inside(path, join(claudeRoot, 'scratch')))
    return false;
  if (!existsSync(path)) return false;
  return repoRoot(dirname(path)) === null;
}

function createdOutsideRepos(tools, calls) {
  const made = new Set();
  for (const call of tools)
    if (call.name === 'Write' && typeof call.input.file_path === 'string')
      made.add(expand(call.input.file_path, call.cwd));
  for (const call of calls) {
    for (const {
      words: [name, ...args],
      dir,
      writes,
    } of commandsIn(call.command, call.cwd)) {
      for (const file of literalWrites(writes, dir)) made.add(file);
      if (name === undefined) continue;
      const operands = (list) =>
        list.filter(
          (w, k) =>
            !w.startsWith('-') && !['-m', '--mode'].includes(list[k - 1]),
        );
      if (basename(name) === 'mkdir')
        for (const w of operands(args)) made.add(expand(w, dir));
      if (basename(name) === 'git' && args[0] === 'clone') {
        const rest = operands(args.slice(1));
        if (rest.length >= 2) made.add(expand(rest.at(-1), dir));
      }
    }
  }
  const kept = [...made].filter(outsideRepos);
  const tops = kept
    .filter(
      (path) => !kept.some((other) => other !== path && inside(path, other)),
    )
    .sort();
  const home = homedir();
  const bases = [
    join(claudeRoot, 'scratch'),
    '/private/tmp',
    '/tmp',
    '/private/var/folders',
    '/var/folders',
    home,
    sep,
  ];
  // One line per folder two levels under the first base that holds the path (one level for a path one level deep).
  const folderOf = (path) => {
    // `sep` holds every path but itself.
    const base = /** @type {string} */ (
      bases.find((b) => inside(path, b) && path !== b)
    );
    const parts = relative(base, path).split(sep);
    return join(base, ...parts.slice(0, Math.min(2, parts.length - 1)));
  };
  return [...Map.groupBy(tops, folderOf)].map(([folder, group]) =>
    clip(
      `${folder}/: ${group.map((path) => relative(folder, path)).join(', ')}`,
    ),
  );
}

// The files a command's redirections write, absolute: those with a literal path, not a device under /dev.
const literalWrites = (writes, dir) =>
  writes
    .filter((w) => !/[$`*?]/.test(w))
    .map((w) => expand(w, dir))
    .filter((file) => !inside(file, '/dev'));

// Each memory file (~/.claude/projects/<slug>/memory/<name>.md, not an index MEMORY*.md) that an Edit-like call or a
// redirection wrote, as it is on disk: OPEN when no MEMORY*.md of its folder names it, else CHECK.
function memoryLines(tools, calls) {
  const projects = join(claudeRoot, 'projects');
  const written = new Set();
  for (const { file } of editedFiles(tools)) written.add(file);
  for (const call of calls)
    for (const { writes, dir } of commandsIn(call.command, call.cwd))
      for (const file of literalWrites(writes, dir)) written.add(file);
  const memories = [...written]
    .filter(
      (file) =>
        inside(file, projects) &&
        relative(projects, file).split(sep).length === 3 &&
        basename(dirname(file)) === 'memory' &&
        file.endsWith('.md') &&
        !/^MEMORY.*\.md$/.test(basename(file)),
    )
    .sort();
  return memories.map((file) => {
    const shown = relative(projects, file);
    if (!existsSync(file)) return { text: `${shown} (gone)`, mark: false };
    const index = readdirSync(dirname(file))
      .filter((name) => /^MEMORY.*\.md$/.test(name))
      .map((name) => readFileSync(join(dirname(file), name), 'utf8'))
      .join('\n');
    const name = basename(file);
    return new RegExp(`(^|[^\\w.-])${RegExp.escape(name)}`).test(index)
      ? { text: shown, mark: 'check' }
      : { text: `${shown}: no MEMORY*.md line names ${name}`, mark: 'open' };
  });
}

function planLines(tools) {
  const plansDir = join(claudeRoot, 'plans');
  const plans = new Set();
  for (const call of tools) {
    if (!EDIT_TOOLS.has(call.name) || typeof call.input.file_path !== 'string')
      continue;
    const file = expand(call.input.file_path, call.cwd);
    if (dirname(file) === plansDir && file.endsWith('.md')) plans.add(file);
  }
  const lines = [];
  for (const plan of plans) {
    if (!existsSync(plan)) {
      lines.push({ text: `${plan} (gone)`, mark: false });
      continue;
    }
    lines.push({ text: plan, mark: false });
    for (const line of readFileSync(plan, 'utf8').split('\n')) {
      const step = line.match(/^(\d+)\.\s+((?:\S.*)?)$/);
      const box = line.match(/^\s*[-*] \[([ x])\]\s+((?:\S.*)?)$/i);
      const plain = (text) => text.replaceAll('**', '');
      if (step)
        lines.push({
          text: `  ${clip(`${step[1]}. ${plain(step[2])}`)}`,
          mark: 'check',
        });
      else if (box)
        lines.push({
          text: `  ${clip(`[${box[1] === ' ' ? ' ' : 'x'}] ${plain(box[2])}`)}`,
          mark: box[1] === ' ' ? 'open' : 'check',
        });
    }
  }
  return lines;
}

const isCommand = (text) => /^\s*<command-(?:name|message)>/.test(text);
const isMeta = (step) => step.extra.claude_code.is_meta === true;
// A step from a user line or a prompt: a user step (typed, queued while the agent worked, a notification), or text
// Claude Code injected as one (isMeta: a skill body, a command expansion). Tool results are not steps.
const fromUser = (step) => step.source === 'user' || isMeta(step);

// A prompt typed while the agent worked is a user step too (a queued_command attachment), and an image's prompt keeps
// its text; an image alone has none.
function typedPrompts(main) {
  return main
    .filter(
      (step) =>
        step.source === 'user' && step.extra.claude_code.origin === 'human',
    )
    .map((step) => step.message)
    .filter((text) => text !== '' && !isCommand(text))
    .map(clip);
}

function invokedSkills(main, tools) {
  const skills = new Map();
  const said = main.filter(fromUser);
  said.forEach((step, k) => {
    if (isMeta(step)) return;
    const name = step.message.match(
      /<command-name>\/?([^<\s]+)<\/command-name>/,
    )?.[1];
    if (!name) return;
    const next = said[k + 1];
    if (
      next &&
      isMeta(next) &&
      /^Base directory for this skill:/.test(next.message)
    )
      skills.set(name, `/${name} (you ran it)`);
  });
  for (const call of tools) {
    if (
      call.main &&
      call.name === 'Skill' &&
      typeof call.input.skill === 'string' &&
      !skills.has(call.input.skill)
    )
      skills.set(call.input.skill, `${call.input.skill} (loaded)`);
  }
  return [...skills]
    .filter(([name]) => name.split(':').at(-1) !== 'housekeeping')
    .map(([, line]) => line);
}

const PROMISE = /\b(?:I['’]ll|I will|I promise)\b|\bnext,? I\b/i;

// Text the agent wrote after its turn's last tool call: what the user reads at the end of a turn. Narration before a
// tool call ("Next I'll read X") is kept by that call; a promise in the closing text has no call to keep it. One
// message is one agent step, so the text of a step that makes a call is that call's narration.
function ownPromises(main) {
  const found = new Set();
  let closing = [];
  const flush = () => {
    for (const text of closing)
      for (const sentence of text.split(/(?<=[.!?])\s+|\n+/))
        if (PROMISE.test(sentence)) found.add(clip(sentence));
    closing = [];
  };
  for (const step of main) {
    if (fromUser(step)) flush();
    if (step.source !== 'agent') continue;
    if (step.tool_calls) closing = [];
    else if (step.message !== '') closing.push(step.message);
  }
  flush();
  return [...found];
}

// Each answer the user gave in a dialog of a main transcript.
function dialogAnswers(trajectories) {
  const { facts } = new ClaudeCodeAdapter();
  return trajectories.flatMap((trajectory) => {
    const root = trajectory.trajectory_id ?? trajectory.session_id;
    return facts
      .answers(trajectory)
      .filter((dialog) => dialog.trajectoryId === root)
      .flatMap((dialog) =>
        dialog.answers.map(({ question, answer }) =>
          clip(`answer: ${question} → ${answer}`),
        ),
      );
  });
}

try {
  process.exitCode = await main();
} catch (error) {
  if (
    !(error instanceof UsageError || error instanceof SessionReadError) &&
    error.code !== 'ENOENT' &&
    error.code !== 'EACCES'
  )
    throw error;
  console.error(`close-check: ${error.message}`);
  process.exitCode = 2;
}
