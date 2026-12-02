# Process Transcripts

Read this reference only when the user selected raw process capture.

## Choose the real command

Wrap the command the human actually uses, including a supervisor such as Nx,
Portless, Docker Compose, or a framework CLI. Capturing a sibling command can
produce a plausible but irrelevant log.

Use a separate ignored text file. Do not put raw terminal text into an Evlog or
other NDJSON directory.

Check whether a process manager in the repository already writes transcripts
for the processes it spawns (an opened file passed as the child's stdio, a
logs directory with one file per app). Reuse its directory and naming so
agents learn one convention, and find out whether it parses those files, for
example by polling for a ready banner, before changing their format.

## Bash and Zsh

Overwrite the current-run transcript by default:

```sh
set -o pipefail
nx run <project>:<target> 2>&1 | tee .<project>-dev.log
```

- `2>&1` captures stderr and stdout.
- `tee` preserves live human output.
- Omitting `-a` prevents stale runs and unbounded growth.
- `pipefail` preserves a failing child command's status. When the pipeline
  lives inside a task runner's command string (an Nx `command`, a package
  script), `set -o pipefail;` must be the first statement of that string; a
  `pipefail` in the human's shell does not reach it. Without it the runner
  reports a dev server that failed to start as success, because `tee`'s exit
  status wins.

Use `tee -a` only when the user explicitly selects append history and retention
is bounded elsewhere.

## PowerShell

Use the native equivalent:

```powershell
nx run <project>:<target> 2>&1 |
  Tee-Object -FilePath .<project>-dev.log
```

Verify the native command's failing exit status on the supported PowerShell
version. Do not assume Bash pipeline semantics.

## Cross-platform repository command

Do not place a POSIX-only `tee` pipeline in a package script for a repository
that must support Windows. Present the choice explicitly:

- **Native commands:** Bash/Zsh users run `tee`; PowerShell users run
  `Tee-Object`. This adds no repository code but gives humans different launch
  commands.
- **One repository command:** first search for an installed process runner with
  mirroring support. Otherwise, offer a minimal Node script. This gives humans
  and agents one command but adds a script the repository must maintain.

If the user selects the Node script, make it:

1. spawns the real command without a shell when possible;
2. mirrors child stdout and stderr to the parent streams and one text file;
3. forwards termination signals;
4. exits with the child's exit code;
5. truncates the transcript by default.

Add this wrapper only after the user selects cross-platform persistence. It is
more code than native `tee`.

## TTY behavior

Piping through `tee` does not by itself drop colors when a task runner
executes the command in a pseudo-terminal: the child still sees a TTY. Set
`NO_COLOR=1` on the wrapped command. `NO_COLOR` wins in picocolors and chalk
regardless of other signals, whereas `FORCE_COLOR=0` is unreliable because
some detectors treat any `FORCE_COLOR` value, and `CI`, as force-on. Prefer
clean searchable logs over forcing ANSI output, and say in the handoff that the
human's terminal loses color for that one target. If the actual developer
experience degrades, inspect the tool's native color or TTY flags rather than
adding an ad hoc pseudo-terminal.

## Agent instructions

Document the exact transcript path and state that the transcript covers
process, build, and forwarded browser output—not structured application
events. Tell agents to inspect it before starting a duplicate server, and give
them the check for a running instance, for example
`pgrep -fl '<command fragment>'` or `lsof -nP -iTCP:<port> -sTCP:LISTEN`. A
second instance of a command that registers a name with a proxy or binds a
fixed port takes over or collides with the human's.

## Verification

Verify four facts:

1. normal stdout appears in terminal and file;
2. stderr appears in terminal and file;
3. a failing child command leaves a non-zero pipeline or wrapper status;
4. a second run truncates the old transcript unless append history was chosen.

Run the exit-status check through the task runner, not only a bare shell. Most
run-commands executors accept a command override on the CLI, so a controlled
failing child can go through the real target without editing the repository:

```sh
nx run <project>:<any run-commands target> \
  --command "set -o pipefail; sh -c 'echo OUT; echo ERR >&2; exit 3' 2>&1 | tee <file>"
```

The runner must report the task as failed. If the real target cannot run twice
(named proxy route, fixed port), verify with the nearest sibling target on a
free port and report the substitution.
