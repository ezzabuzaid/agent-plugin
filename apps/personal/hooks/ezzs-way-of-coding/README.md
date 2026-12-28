# Ezz's Coding Reminders

This is Ezz's global Claude Code application of
`@deepagents/experimental/coding-agent-reminders`. Claude Code runs the
committed `bundle/hook.mjs` with Node — wired by the `personal` plugin's
`../hooks.json` (see Install) — which holds the package version pinned in
`package.json`, so the hook reads no `node_modules` and a root `npm install`
cannot break it (#7099). The rules and their tests are the package
[`packages/ezzs-way-rules`](../../../../packages/ezzs-way-rules/README.md).
Edit `hook.ts` or the rules in the package's `src/rules/`, then
`npx nx run ezzs-way-of-coding:build`, and commit `bundle/` with the source;
`npx nx run ezzs-way-of-coding:bundle:check` fails while the bundle is stale, and
the pre-push hook runs it. Each rule module stays its own chunk
(`bundle/chunks/<module>-<hash>.mjs`), so the hook still loads each one with
its own `import()`. It has no runtime dependency on a project checkout.

Per-turn session harvesting and the coding defaults also live in this rule
set, so no separate `~/.claude/hooks/session-harvest.sh` copy is required. The
harvest names the Claude auto-memory and skill-reflection paths on every typed
prompt, the first one too. It saves only a rule meant to hold in later
sessions: the 6 of 1060 saves Ezz rejected in four weeks each made a correction
about one task or one session into a standing rule (#6073). The coding
defaults (`session-ezzs-way`) also carry the four lines of section 2b of
`~/.claude/plans/user-repeats-2026-11-27/consolidation/plan.md` that Ezz
approved on 2026-11-27: take the newest stable release; use a maintained
dependency before our own code; list his own packages first and fix their gaps
in the owning repo; state a cause, gap, cost or speed only after a probe.

The reminder to look for a similar implementation first fires only on a prompt
that asks to build or change behavior. A reply such as "yes" or "commit it"
does not get it.

Claude Code runs `UserPromptSubmit` also for a turn that a subagent hand-back,
a message from another Claude session or a background-task notification
starts. The payload has no field for the origin, but Claude Code frames each of
these prompts (`<agent-message …>`, `<cross-session-message …>`,
`<task-notification>`). When a usage limit resets, Claude Code also starts a
turn by itself with a fixed prompt, such as "Your claude.ai usage limit has
reset. Continue the task you were working on…". The prompt rules and the
session harvest read only a prompt that the user typed. The UI and dependency reminders fire on a
phrase, such as "build a dashboard page" or "update the packages", not on two
words anywhere in a long prompt. `answer-first` fires when the typed prompt
asks a question (`asksAQuestion` in the package's `rules/intent.ts`, the same test the Stop
rules use for a question-only turn) and tells the agent to answer it in the
chat before other work: in four weeks, "answer my question first" rose from 2
to 13 sessions a week (#6069). It adds that a question he types as the answer
to a dialog is not consent: the decision stays pending and is not asked again.
`dependency-upgrade-discipline` says to read the manifests, lockfile and
installed versions, then take the newest stable release and fix what it breaks
(Ezz's ruling of 2026-11-27; it said "the smallest viable safe upgrade lane"
before).

`watch-pushed-runs` fires after a `git push` into a repo with a workflow that
runs on push (#7415). A repo opts out in its own committed
`.claude/settings.json` with `"env": { "UNWATCHED_PUSH_RUNS": "1" }`, as the
compile guard's `SHARED_CHECKOUT` opts in: Ezz never watches text2sql's runs
after a push (2026-11-30).

```sh
printf '%s' '{"hook_event_name":"UserPromptSubmit","prompt":"Build a custom executor."}' \
  | node bundle/hook.mjs

npx nx run ezzs-way-rules:test
npx nx run ezzs-way-rules:typecheck

npx nx run ezzs-way-of-coding:build
npx nx run ezzs-way-of-coding:bundle:check

npx nx run ezzs-way-of-coding:test
npx nx run ezzs-way-of-coding:typecheck
```

Every session on the machine runs the hook, so one broken rule file must not
turn off the others. The package's `rules/index.ts` loads each rule module with its own
`import()`. When a module throws while it loads, stderr gets one line that
names the module and the error, that module gives no rules, and the rules of
the other modules stay on. When `rules/index.ts` itself cannot load, `hook.ts`
writes one line to stderr and exits 0 with no output. A module that another
module imports (for example `verification.ts`, which `stop.ts` imports) also
turns off the modules that import it. Keep the order of the guards in
`rules/index.ts`: the first guard that refuses a call gives the reason.

Node strips the types when it runs the tests, and esbuild strips them when it builds the bundle; neither checks them. The `typecheck` target is the only type check (it runs lint and the format check first): run it with `test` after each change, in the package for a rule and here for `hook.ts`. The tests of the rules are in the package (`src/rules.test.ts`); `hook.test.ts` here runs the committed bundle.

Claude Code names how it started (`CLAUDE_CODE_ENTRYPOINT`: `cli` in a terminal, `sdk-cli` under `claude -p`) only in the environment of the hooks it runs. `../hooks.json` passes it to the hook as the first argument (`node …/bundle/hook.mjs "$CLAUDE_CODE_ENTRYPOINT"`), so the hook reads no environment and loads no schema; the rules read the value from the input, so a test can state it.

## Install

The hook ships with the `personal` plugin (until 2026-12-16 with `coding`). [`../hooks.json`](../hooks.json) runs
`node "${CLAUDE_PLUGIN_ROOT}/hooks/ezzs-way-of-coding/bundle/hook.mjs" "$CLAUDE_CODE_ENTRYPOINT"` with
the status message "Checking Ezz's coding reminders" at `Setup` (`init|maintenance`),
`SessionStart` (`startup|resume|clear|compact`) and `SubagentStart` with no timeout of their own,
and with a 5 s timeout at `UserPromptSubmit`, `UserPromptExpansion`, `PreToolUse`, `PostToolUse`
and `PostToolUseFailure` (each with the matcher `.*`), `PostToolBatch`, `Stop` and `SubagentStop`.

A machine that registered it before holds a second copy: delete from `~/.claude/settings.json`
each entry, under each of those events, whose command runs
`hooks/ezzs-way-of-coding/bundle/hook.mjs`. Do it only after both machines that share that file through Syncthing (the Mac and devbox) have the personal plugin (`personal@ezzabuzaid`) installed, since the coding plugin no longer carries this hook, and one session has shown the plugin hook running; the order is on agent-backlog #7728.

The AGENTS.md/CLAUDE.md explorer CLI lives at `../../cli/explore-agents-md/`
(bin: `explore-agents-md`); the `reminders-curator` skill
(../../skills/reminders-curator) runs it to mine repeated guidance out of
those files and encode it in `packages/ezzs-way-rules` as rules.

Out-of-scope follow-up capture works in every repository with no configuration:
the global `agent-backlog` command stores all repositories' items in one
database at `~/.agent-backlog/backlog.sqlite`. Subagent findings are left for
the root agent to store. A problem in the user's own hooks, skills or plugins
(agent-plugin, `~/.claude/hooks`, `~/.agents/skills`) is filed in agent-plugin
like any other defect; only a third-party tool's problem stays out of the
backlog, mentioned once in the reply. Items are
classified on two axes: `--kind feature|defect|risk|debt` (Unicorn Project
investment categories — what the item is) and `--work-type
business|internal|change|unplanned` (Phoenix Project four types — how the
work entered the system).

The `friction-log` session rule (Ezz, 2026-12-24) asks a root session for what
slowed it down when it finishes a task: the two that cost most go in the final
report, each with what happened, how to reproduce it and its cost as a count
from the transcript. Before it, an agent filed a problem that remained and said
nothing of one it got past (a test it ran three times, a guard that refused a
correct command), because the capture rule leaves out "completed work". Ezz
ruled that his earlier rulings hold beside it: every problem is still filed
(the limit of two ranks the report only), and a small one in the path of the
task is still fixed at once. Each friction not fixed is an item whose title
starts `friction:`, which `agent-backlog items list --all -q friction` finds.
The rulings are in `apps/personal/skills/housekeeping/references/RULINGS.md`
("The friction log").

The `/wait-what` register is on in every session (Ezz, 2026-11-27, after 86
sessions in four weeks asked for plain explanations and `/wait-what` was typed
48 times). The `wait-what-register` session rule fires on every `SessionStart`
(startup, resume, `/clear`, compaction), not on subagents, whose reports go to
the main agent. It names each concept by its standard industry term first and
the project's GLOSSARY.md term after it, which differs from the wait-what skill:
that skill is synced from mattpocock/skills (`~/.agents/.skill-lock.json`), so
its text stays upstream's and this rule holds Ezz's term order. `/wait-what`
stays the command to re-pitch one reply. The rule also says: before a choice,
show the problem as the user meets it, today and after; define each new term;
answer the one question asked.

Four Stop rules (root sessions only) keep a turn from ending on the user or on
an unproven claim. The user reads only AskUserQuestion, and AskUserQuestion
answers inside the turn, so a turn ends only finished, or parked: machine work
that will wake the session still runs and every decision for the user has been
asked. The chat explains, in plain words; the dialog holds only a one-line
question and short labels (the user, 2026-11-24).
`ask-in-the-tool` fires when the final message holds a decision for the user
in prose (a choice, a question, "needs your decision", "waits on your go",
"the choice is yours") or waits on him, also after an earlier AskUserQuestion,
including an answer format ("Reply **"A"** or **"B"**") and phrasings such as
"yours, when you choose" or "your go"; a negation such as "none of them waits
on you", "no item waits on you" or, with a qualifier, "Nothing in this sweep
needs your decision" is a report (#7285). So are a question recorded with
`agent-backlog conditions add --question` ("#5830 waits for your go, with its start question
recorded (agent-backlog ask)": that clause and the clause it points back to
go, another subject's ask in the sentence stays), a kind of item described
with an article ("A backlog item that waits for your go", #5847), and a topic
that answers, covers or addresses questions ("This section answers two
questions …:", #7494). A hands-on step handed to him (a
manual step, a command or a slash command to type, such as "type
`/kickoff #6149`", "run this in your terminal, then tell me the output", "the
push is yours") ends the turn in the chat with what to report back, and gets
no dialog: an open dialog hides it (Ezz's ruling of 2026-11-27, #6152,
Projects-study/feedback_hands_on_no_dialogs.md). A message that holds both
still fires on the decision. "Before I start" after a wait on the agent's own
work ("I wait for those five before I start the graders") orders its steps and
is a report; "I'll wait for your answer before I start" still fires. A `!`
command is the last chat line, with no dialog after it.
`housekeeping-due` reads a Claude Code transcript: since the last `housekeeping`
Skill call, it fires on a commit, a push or a close claim in the final message
("Safe to close", "Nothing new", "nothing running", "all done"); edits, reads,
messages and task launches alone do not fire it, and only a Skill call for
`housekeeping` answers it (a sweep written from memory leaves it due). A
commit or push counts only where a shell command starts `git commit` or
`git push` (also `git -C <dir>`, after `&&`, `||`, `;`, `|` or a new line,
under `timeout`, `caffeinate`, `nohup`, `if` and the like, or inside `bash -c`),
never the words in a heredoc body, a quoted string or another command's
arguments. It also fires, with nothing new since the sweep, when `background_tasks` run
and the final message defers named next work to them ("everything else waits on
it", "next after it: commit and push", "when it finishes I'll … then start
#5127"): after 5833640 those stops got nothing, and Ezz answered 13 of them with
"don't idle" or "what are you waiting on?" (#6067). That wording matched 62 of
1458 real final messages of 2026-11-13..27; any wait wording matched 562, which
would bring back the noise 5833640 removed. With
`background_tasks` running it asks for the skill's idle mode and names each
task by kind, id and description; otherwise its before-done mode. The idle
message tells the agent to go on with the work the user asked for in this
session that the running work does not block, and to open nothing new.

While `background_tasks` run, a commit, a push or a deferring message gets the
idle sweep only when no sweep has run since the last prompt the user typed, or
when the session's last sweep is 60 minutes old or more. Inside that hour the
same trigger gets `keep-working`, a short message that asks for no sweep now:
ask in AskUserQuestion a decision that came up since the last sweep, go on with
the work the user asked for in this session, open nothing new, and end with
what runs, who receives its result and what each queued item waits on. A commit
that got only `keep-working` stays due: the next allowed idle sweep or the
before-done fire covers it. A continued stop gets no Stop rule, so the message
also says to call the skill in before-done mode when the running work ends
before the turn does. Only a prompt whose origin Claude Code records as human
ends the hour: a prompt queued while the agent worked, a `!` command, `/effort`
and a task notification do not. A housekeeping Skill call that answers with an
error is no sweep. A close claim always asks for the sweep, also inside
the hour. A step with no timestamp gives an unknown age, and the sweep is
allowed. A replay of the fires of 2026-12-07..28 picked the 60 minutes (#11806,
"Round 5: the throttle" in the housekeeping skill's RULINGS.md).

`close-check-before-safe-to-close` sends a final message that claims "Safe to
close" back unless the same turn ran both scripts of the housekeeping skill's
duty list, `scripts/close-check.mjs --all` and `scripts/records-check.mjs`
(close-check's default short form counts the lines to mark instead of listing
them), and asks for their whole output to be read and every line marked; a
negated verdict ("Not safe to close
yet: …") or a condition ("Once both pass, the session is safe to close") claims
nothing. It fires only on "Safe to close": a blind judge of all 73 other
done-claim sentences in the transcripts ("everything is done", a "Done"
heading, "all done") found at most 17 of 22 real claims, below the 9 of 10 a
Stop rule needs.
None of `housekeeping-due`, `keep-working` and `ask-in-the-tool` fires after a
turn that only answered a question from the user (a typed, queued or
dialog-typed question, no write or `SendMessage` in the turn, and no `!` command handed to the user in
the final message); a wrap-up question (what's left, what remains, also
misspelt, can I close, double check) still fires them.
`ask-in-the-tool` and `close-check-before-safe-to-close` also run on a stop that
a stop hook already continued (`stop_hook_active`), at most once per chain
(`continuedStops: 'once'` of `@deepagents/experimental` 7.38+): agents wrote
about half of their "Safe to close" claims in that reply. Every other Stop rule
skips such a stop. Without a transcript, `housekeeping-due` fires only on its
deferred-wait half, which reads the hook input alone (`background_tasks` and the
final message), and `keep-working` never fires. All Stop rules are off in a
headless run (`claude -p`, the Agent SDKs),
which has no AskUserQuestion and no person to sweep for: `hook.ts` copies
Claude Code's `CLAUDE_CODE_ENTRYPOINT` (`cli` in a terminal, `sdk-cli` under
`-p`) into the input as `claude_code_entrypoint`.

PreToolUse guards refuse a call before it runs:
`subagent-effort-named` refuses an Agent call that names no `effort`;
`dialog-only-asks` refuses an AskUserQuestion whose question is over 150
characters or whose option description is over 100;
`memory-compaction-is-the-users` refuses an Agent brief that names `MEMORY.md`
and, in one sentence, asks to shrink something under a file size (KB, bytes) or
to shrink the index or a memory file under any size (a count label such as
"trimmed" beside a report length is not an order, nor is a quoted order that
"for example", "for instance", "e.g.", "such as" or "tests that" gives as an example or a test
case), and a Write or Edit that drops more than max(1, 10%)
of a `MEMORY.md`'s index lines, comparing the index on disk with the file the
call leaves (an Edit's `old_string` → `new_string`, or every match under
`replace_all`), line by line, and a Bash command that writes an auto-memory
`MEMORY.md` other than by an append (a Bash command cannot be diffed before it
runs): a `>` redirect, `tee` without `-a`, `sed -i` or `perl -i`, `mv`, `rm`,
`truncate`, a `cp` onto it, or a node, bun, deno, python, ruby or perl script
(an `-e`/`-c` argument or a heredoc) that names `MEMORY.md` and writes, renames
or removes a file. The path may be absolute, start with `~`, or be relative to
a `cd` into a memory folder or to the hook's `cwd`; `>>`, `tee -a`,
`appendFileSync` and reads go through;
`tracking-record-outside-the-scratchpad` refuses a plan, memory, HANDOFF or
STATUS record written into a session's folder, or whose text sends a later
reader to a file there: a task output (`…/tasks/…`), or a path that words such
as "see", "log", "repro", "continue from" or a label colon point at. A brief
that tells a subagent to build throwaway work in the scratchpad goes through.
The evidence for these rules is in `apps/personal/skills/housekeeping/references/RULINGS.md`
("The 2026-11-26 forensics round").
