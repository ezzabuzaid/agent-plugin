# Shell guard

An agent runs its Bash and Monitor commands in bash: the shared settings set `CLAUDE_CODE_SHELL=bash` on every machine (Ezz, 2026-12-07). This folder holds the rules for those commands as code. A rule that stays only in a note works only when an agent reads and obeys it.

| File                    | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agent-shell.sh`        | Runs before each command, through `CLAUDE_ENV_FILE`; both bash (4 or newer) and zsh read it. In bash it turns on `globstar`, so `**/` is recursive, and a bash older than 4 prints one line on stderr. If Claude Code fell back to zsh, it prints one line on stderr that the shell rules expect bash, and sets the zsh options that remove three traps (word splitting, unmatched globs and `=word`), which bash reads so by default. In a zukhruf, deepagents, sdk-it or elt checkout it also exports the shared Nx cache server and token from the OS's own secret store (on macOS the Keychain service `nx-cache-local`; on Linux the systemd encrypted credentials `nx-cache-local.NX_SELF_HOSTED_REMOTE_CACHE_SERVER` and `nx-cache-local.NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN` in `~/.config/credstore.encrypted`, read with `systemd-creds --user decrypt` once per boot into `$XDG_RUNTIME_DIR/agent-shell/`, since one TPM2 decrypt takes about 1.3 s), but only while the server answered `/ready` lately, because Nx fails the whole run when a cache read fails (#6679). Its tests run it in both shells and take a scratch copy through `AGENT_SHELL_SCRIPT`. It replaced the zsh-only `agent-shell.zsh` when the Bash tool moved to bash (564f6eb). |
| `block-git-mutation.ts` | The PreToolUse hook. It refuses a git command that changes history, refs or the shared index, and a copy of a checkout made with `cp -r`, `rsync`, `ditto` or `tar` (`git archive` passes, unless it writes its archive into a checkout), and it calls the shell checks. It allows `git tag` only in a throwaway repo under a session scratchpad or `~/.claude/scratch` whose every remote is a bare repo there (Ezz, 2026-11-20).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `shell-traps.ts`        | The shell checks. Each one refuses one type of bad command, and its message gives the fix.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `shell-lex.ts`          | Reads shell text. The hook and the checks both use it. `parseCommand` parses a command with mvdan/sh (the `sh-syntax` package), and `walkCommands` visits each command of the tree in the order it runs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## Install

Add these to `~/.claude/settings.json`, with your own path:

```json
{
  "env": {
    "CLAUDE_CODE_SHELL": "bash",
    "CLAUDE_ENV_FILE": "<repo>/hooks/shell-guard/agent-shell.sh"
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|Monitor",
        "hooks": [
          {
            "type": "command",
            "command": "node <repo>/hooks/shell-guard/block-git-mutation.ts",
            "timeout": 5
          }
        ]
      }
    ]
  }
}
```

`CLAUDE_CODE_SHELL=bash` makes Claude Code run the first `bash` on `PATH`, whatever the login shell is, so each machine needs a bash 4 or newer first on `PATH`. The hook checks every command as bash and reads no environment: `shellTrap` takes the shell as its `dialect` input, and the hook passes `'bash'`.

A session reads these settings when it starts. A running session keeps its old hook path and its old options until it restarts. If you move this folder, leave a symlink at the old path until those sessions end. If the hook file is missing, the hook exits with a code other than 2, and the command runs with no guard.

## Failure modes

- If `shell-traps.ts` cannot load or run, the hook logs the error and continues. The git guard stays on.
- If `shell-lex.ts` cannot load, also when `sh-syntax` is not installed, the hook exits with code 2, so it refuses every command. The git guard cannot read a command without this file.
- If the parser cannot read a command, or a script that a nested shell runs, the hook refuses it with `Blocked: the shell guard cannot read this command; split it or quote it.`, as the next sections say.

## Add a check

1. Write the violation as a real command, and find it in your own transcripts.
2. Add the check to `shell-traps.ts`, and add its test to `shell-traps.test.ts`.
3. Have an agent that did not write the check judge a random sample of its hits. That agent must not see your reasoning.
4. Run the tests against a scratch copy with `GIT_GUARD_SCRIPT`, because every live session runs these files.

## The close-out check is read whole

The housekeeping skill's close-out check (`housekeeping/scripts/close-check.mjs`) prints every duty an agent still has to mark. Agents read it through `grep`, `head`, `tail` or `cut`, or sent it to a file, in 227 of 227 runs, so a duty line could be cut before the agent read it (#5874). The script's stdout goes to the terminal only. The check refuses a run of the script, by `node` or as a command, whose stdout goes into a pipe (`|`, `|&`), a file (`>`, `>>`, `1>`, `&>`) or a capture (`$( )` or backticks). A capture is refused because its only use is to filter the value later. The pipe or file can also follow a subshell or a brace group (`{ …; }`) around the run. A relative path counts when the folder the command runs in, after each `cd`, puts it in `housekeeping/scripts/`. It allows the plain run, `2>&1`, a stderr redirect, arguments such as `--all`, and a command after `;`, `&&` or `||`. Its refusal says that the default output shows the open lines and a count per section, and `--all` lists every line. Of 1030 past commands that name the script, each run with its session's folder, it refused 880, each a filtered run, and allowed every run read whole. None of them captured a run. A run inside a nested shell's string is checked as the next section says.

## A command the guard cannot read is refused

The checks read the command through a parser: mvdan/sh, the parser of `shfmt`, built to WebAssembly by the `sh-syntax` package (pinned to one version). A command is read in bash (or zsh when the `'zsh'` dialect is given), a `bash -c` string and a heredoc fed to bash in bash, a `zsh -c` string in zsh, and an `sh -c` string in POSIX sh. The parser reads all of a command or none of it. When it cannot read a command, or a nested shell's string, no check can see what the command runs, so the hook refuses it and asks for the command split or quoted. A feature of another shell counts as unreadable too, such as `${(f)x}` or `${=P}` of zsh in bash, or an array in an `sh -c`. Of 123,110 commands from 2026-11-01 to 2026-12-07, recorded while the agent's shell was zsh, the bash reading refuses 394: 333 use zsh syntax, 47 are syntax errors that `bash -n` rejects too, and 14 are read by bash but not by the parser. The zsh reading refuses 39.

## A nested shell's string is checked too

A command that starts `bash -c`, `zsh -c` or `sh -c`, also behind a wrapper such as `env`, `timeout` or `nohup`, runs its string as commands. So every check reads that string as well, in the folder the nested shell starts in, and reads a nested `-c` inside it in turn (#7489). The refusal is the one the same command gets outside. A nested shell keeps its own dialect. Three traps of zsh, a modifier after a variable, an assignment to `status` or `path`, and `PIPESTATUS`, are checked only in a `zsh -c`, because bash and sh read them as written. zsh's `pipestatus` is checked in bash (the agent's shell and a `bash -c`), where it is always empty; the refusal names `${PIPESTATUS[0]}` and `set -o pipefail`. A refusal that teaches how to read a pipeline's exit code names the form of the shell it runs in: `${PIPESTATUS[0]}` in bash, `${pipestatus[1]}` in zsh, a file in sh. The bare glob qualifier is checked only when the agent's own shell is zsh (the `'zsh'` dialect of `shellTrap`, which Claude Code starts with `NO_BARE_GLOB_QUAL`), because a `zsh -c` starts with zsh's defaults, where a qualifier works. A `-o pipefail` given to the nested shell counts as set. Of 836 commands from 2026-11-01 to 2026-12-07 that start a nested shell, each run with its session's folder, the change refused 10 more: 9 Bash loops that poll npm for a zukhruf release and 1 `pgrep -f` wait on its own text, each inside the string. It does not read a shell that runs elsewhere (`ssh host bash -c`, `docker exec … sh -c`) or one that `xargs` or `find -exec` starts, and it does not follow a pipe after the nested shell itself (`bash -c 'node …/close-check.mjs' | head`).

A check must see the violation in the command text. For example, a background run that does not keep its exit code has no check, because the agent can still see a failure in what the command prints.

## Test

```
npx nx run shell-guard:test
```

The tests make their temporary folders with `TemporaryFiles` of `@zukhruf/fs` and declare their case tables with `test.each` of `@zukhruf/parameterized-test`, dev dependencies that the root `npm install` provides. The hook's one dependency is `sh-syntax`.
