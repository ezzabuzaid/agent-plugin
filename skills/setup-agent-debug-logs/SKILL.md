---
name: setup-agent-debug-logs
description: Set up or audit development-time logs that both humans and coding agents can inspect. Use whenever the user wants agent-readable runtime logs, persistent dev-server output, browser-console forwarding, Evlog filesystem drains, tee-based process transcripts, AGENTS.md logging instructions, or better human/agent debugging—even if they only say an agent cannot see an error or a server is already running elsewhere.
compatibility: Requires repository and shell access. Evlog and Vite integrations are optional and must already exist before their specific options are used.
---

# Set Up Agent Debug Logs

Create the smallest observable development loop that covers the user's real
blind spot. Reuse installed logging and dev-server capabilities before adding
code.

## Workflow

### 1. Audit the real runtime

Read the repository instructions and trace how development processes actually
start before proposing changes:

1. Find the nearest `AGENTS.md`, package manager, task runner, dev targets, and
   current dev command.
2. Inspect installed package versions, exports, types, configuration, logger
   initialization, drains/transports, and logging call sites.
3. Inspect `.gitignore`, existing log locations, retention, redaction, and
   whether different worktrees or services share paths or ports.
4. Determine whether the agent can read the terminal that owns the process.
5. If a dev server is already running, inspect that process's environment
   (`ps eww -p <pid>` on macOS, `/proc/<pid>/environ` on Linux). Defaults
   decided at startup from the environment, such as Vite's agent detection,
   make a server the human launched behave differently from one the agent
   launches, so the config file alone does not say what is active now.
6. Note whether the real command can run twice. A named proxy route or a
   fixed port means verification must not start a second instance beside the
   human's.
7. Search for an existing implementation before adding a wrapper or dependency.

Do not treat a dependency name or manifest entry as proof that logging is wired.

### 2. Separate the signals

Keep these channels distinct because they have different owners and failure
boundaries:

| Channel | Captures | Typical solution |
|---|---|---|
| Structured application events | Requests, jobs, domain context, handled errors | Existing logger filesystem drain |
| Browser runtime | Uncaught exceptions, rejected promises, browser `console.*` | Native dev-server forwarding |
| Process transcript | Startup, compilation, bundler, subprocess, pre-logger crashes | `tee` or a minimal process mirror |
| Runtime identity | Which process, worktree, port, or commit is active | Existing supervisor metadata; custom descriptor only when ambiguity is proven |
| Agent discovery | Where evidence lives and how to read it | A short repository-owned `AGENTS.md` section |

Never mix human-oriented process text into an NDJSON application-log file.

### 3. Let the user choose

Present the evidence and this option list before editing:

- **A — Structured application log files:** reuse the installed logger's file
  drain. Recommend when application events are not already persisted.
- **B — Browser-console forwarding:** use the dev server's native option.
  Recommend when frontend errors are visible only in DevTools.
- **C — Raw process transcript:** mirror the real dev command to a separate
  ignored text file. Recommend only when the owning terminal is inaccessible or
  startup/build output must survive.
  When the repository supports more than one operating system, present both
  **C1 — native shell commands** (no repository code, different Bash/Zsh and
  PowerShell launch commands) and **C2 — one cross-platform Node mirror** (one
  command for everyone, but a maintained script). Let the user choose this
  tradeoff instead of assuming cross-platform means custom code.
- **D — Agent instructions:** document exact paths and inspection rules in the
  nearest repository-owned `AGENTS.md`.
- **E — Runtime descriptor:** record PID, port, worktree, command, and log path.
  Recommend only when multiple concurrent services or worktrees create observed
  ownership confusion.

State which options are already satisfied, recommend the smallest remaining
set, and ask the user to select the options and retention behavior they want.
Do not silently enable every channel.

### 4. Implement only the selection

- For Evlog, read [references/evlog.md](references/evlog.md).
- For Vite browser forwarding, read [references/vite.md](references/vite.md).
- For `tee`, PowerShell, or a cross-platform process mirror, read
  [references/process-transcripts.md](references/process-transcripts.md).

Prefer configuration in the existing owner:

- Logger drains belong beside logger initialization.
- Browser forwarding belongs in the application Vite configuration.
- Process capture wraps the command the user actually runs.
- Agent instructions belong in the closest `AGENTS.md` that governs the
  process.

Do not add a new logging dependency when the installed logger can persist
events. Do not add a custom process wrapper when a native shell pipeline is
acceptable. Do not add a runtime descriptor speculatively.

### 5. Protect trust boundaries

- Keep log files ignored and local unless the user explicitly chooses a remote
  drain.
- Preserve existing redaction and never persist secrets, authorization headers,
  cookies, tokens, or connection strings.
- Bound retention by file count or size when the selected sink supports it.
- Use one path per worktree, or explicit per-service subdirectories when several
  services write concurrently.
- Preserve the real command's signals and exit status.

### 6. Verify the selected boundary

Use the smallest realistic check for each selected option:

- **Application drain:** emit one real event through the installed logger and
  parse the resulting record.
- **Browser forwarding:** trigger a browser warning or controlled unhandled
  error and confirm the source-mapped event reaches the server console.
- **Process transcript:** use a controlled child command that writes distinct
  stdout and stderr markers and exits with a known non-zero code. Assert both
  markers reached the transcript and the exact child status survived the
  pipeline or wrapper. A generic dev-target failure is not sufficient proof.
  Run this through the task runner that will execute the command, not only a
  bare shell: runners execute command strings in their own shell or
  pseudo-terminal, and most run-commands executors accept a command override
  on the CLI, so the failing child can go through the real target without
  editing the repository.
- **Agent instructions:** follow the instructions from a fresh shell and verify
  every documented path and command.
- **Runtime identity:** verify stale PID handling and concurrent-worktree
  separation.

When the real command cannot run a second time without disturbing the human's
instance, verify on the nearest sibling command with the same pipeline shape,
leave the running process untouched, and state the substitution in the handoff.

Follow repository verification commands and `AGENTS.md` instructions. Remove
temporary fault injection after the check. Report repository checks that were
already failing before the change as pre-existing, with the tracking item if
one exists, instead of folding them into the result.

## Handoff

Report:

```markdown
## Agent debug logs

- Detected: [existing logger, dev server, commands, log paths]
- Selected: [A-E]
- Changed: [files and behavior]
- Agent reads: [exact paths or commands]
- Verified: [checks, results, and any sibling-command substitutions]
- Pre-existing failures: [repository checks that failed before this change]
- Not enabled: [unselected options and why]
```
