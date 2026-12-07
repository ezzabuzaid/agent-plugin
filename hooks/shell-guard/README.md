# Shell guard

An agent runs its Bash and Monitor commands in zsh. This folder holds the rules for those commands as code. A rule that stays only in a note works only when an agent reads and obeys it.

| File                    | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agent-shell.zsh`       | Sets zsh options before each command, through `CLAUDE_ENV_FILE`. These options remove three traps: word splitting, unmatched globs and `=word`. In a zukhruf, deepagents, sdk-it or elt checkout it also exports the shared Nx cache server and token from the OS's own secret store (on macOS the Keychain service `nx-cache-local`; on Linux the systemd encrypted credentials `nx-cache-local.NX_SELF_HOSTED_REMOTE_CACHE_SERVER` and `nx-cache-local.NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN` in `~/.config/credstore.encrypted`, read with `systemd-creds --user decrypt` once per boot into `$XDG_RUNTIME_DIR/agent-shell/`, since one TPM2 decrypt takes about 1.3 s), but only while the server answered `/ready` lately, because Nx fails the whole run when a cache read fails (#6679). Its tests take a scratch copy through `AGENT_SHELL_SCRIPT`. |
| `block-git-mutation.ts` | The PreToolUse hook. It refuses a git command that changes history, refs or the shared index, and a copy of a checkout made with `cp -r`, `rsync`, `ditto` or `tar` (`git archive` passes, unless it writes its archive into a checkout), and it calls the shell checks. It allows `git tag` only in a throwaway repo under a session scratchpad or `~/.claude/scratch` whose every remote is a bare repo there (Ezz, 2026-11-20).                                                                                                                                                                                            |
| `shell-traps.ts`        | The shell checks. Each one refuses one type of bad command, and its message gives the fix.                                                                                                                                                                                                                                                                                                                                                                                        |
| `shell-lex.ts`          | Reads shell text. The hook and the checks both use it.                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Install

Add these to `~/.claude/settings.json`, with your own path:

```json
{
  "env": { "CLAUDE_ENV_FILE": "<repo>/hooks/shell-guard/agent-shell.zsh" },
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

A session reads these settings when it starts. A running session keeps its old hook path and its old options until it restarts. If you move this folder, leave a symlink at the old path until those sessions end. If the hook file is missing, the hook exits with a code other than 2, and the command runs with no guard.

## Failure modes

- If `shell-traps.ts` cannot load or run, the hook logs the error and continues. The git guard stays on.
- If `shell-lex.ts` cannot load, the hook exits with code 2, so it refuses every command. The git guard cannot read a command without this file.

## Add a check

1. Write the violation as a real command, and find it in your own transcripts.
2. Add the check to `shell-traps.ts`, and add its test to `shell-traps.test.ts`.
3. Have an agent that did not write the check judge a random sample of its hits. That agent must not see your reasoning.
4. Run the tests against a scratch copy with `GIT_GUARD_SCRIPT`, because every live session runs these files.

## The close-out check is read whole

The housekeeping skill's close-out check (`housekeeping/scripts/close-check.mjs`) prints every duty an agent still has to mark. Agents read it through `grep`, `head`, `tail` or `cut`, or sent it to a file, in 227 of 227 runs, so a duty line could be cut before the agent read it (#5874). The script's stdout goes to the terminal only. The check refuses a run of the script, by `node` or as a command, whose stdout goes into a pipe (`|`, `|&`), a file (`>`, `>>`, `1>`, `&>`) or a capture (`$( )` or backticks). A capture is refused because its only use is to filter the value later. The pipe or file can also follow a subshell around the run. A relative path counts when the folder the command runs in, after each `cd`, puts it in `housekeeping/scripts/`. It allows the plain run, `2>&1`, a stderr redirect, arguments such as `--all`, and a command after `;`, `&&` or `||`. Its refusal says that the default output shows the open lines and a count per section, and `--all` lists every line. Of 1030 past commands that name the script, each run with its session's folder, it refused 880, each a filtered run, and allowed every run read whole. None of them captured a run. It does not follow a pipe after a brace group (`{ …; } | head`), and, like every check of the guard, it does not see a command in a `bash -c '…'` string (#7489).

A check must see the violation in the command text. For example, a background run that does not keep its exit code has no check, because the agent can still see a failure in what the command prints.

## Test

```
npx nx run shell-guard:test
```

The tests make their temporary folders with `TemporaryFiles` of `@zukhruf/fs` and declare their case tables with `test.each` of `@zukhruf/parameterized-test`, dev dependencies that the root `npm install` provides. The hook itself has no dependencies.
