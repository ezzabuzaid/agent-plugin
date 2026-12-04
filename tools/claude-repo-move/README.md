# claude-repo-move

Claude Code keys its data for a repo by the repo's absolute path: the projects folder `~/.claude/projects/<name>` that holds the transcripts and the memories, the repo's entry in `~/.claude.json` (trust, allowed tools, MCP servers), and the path written in memories, `~/.claude/CLAUDE.md` and `~/.claude/settings.json`. agent-backlog keys its repo row by the path of the repo's `.git`. A plain `mv` of the checkout leaves all of these behind, and Claude has no move of its own (only `claude purge`). This tool renames a checkout and moves that data with it. It is mechanical: no AI.

## What it does

The name of a projects folder is the path with each character other than a letter or a digit as `-`. A name longer than 200 characters is cut at 200 and ends with `-` and the base-36 absolute value of Java's `String.hashCode` of the path, so `/private/tmp/claude-501/s/725722824719/longpath/` + 90 `a` + `/` + 90 `b` + `/repo_x.y` (238 characters) gets `-private-tmp-claude-501-s-725722824719-longpath-` + 90 `a` + `-` + 61 `b` + `-wo70hk`. This rule was read from the Claude Code CLI and checked against the folder the live CLI made for that path on 2026-12-04.

`claude-repo-move <from> <to> [--dry-run]` runs these steps in order and stops at the first failure, with a non-zero exit and a message that names the step, the steps done and the steps not done:

1. Checks everything that could stop the move before it changes anything. It refuses when a process has its working directory at or under `<from>` (macOS: `lsof -a -d cwd -Fpn`; Linux: the `/proc/<pid>/cwd` links), when `<to>` exists while `<from>` exists, when a projects folder or a `~/.claude.json` key it would move to already exists, or when `agent-backlog repos --json` fails. When `<from>` is gone and `<to>` is a git checkout, it runs in repair mode: it leaves the checkout where it is and runs only the Claude-data steps, to finish an earlier plain `mv`. When `<from>` is gone and `<to>` is not a checkout, it refuses.
2. Renames the checkout.
3. Renames each `~/.claude/projects` folder whose transcripts (`*.jsonl`) record a `cwd` at or under `<from>`, to the name of `<to>` plus the rest of that `cwd`. It matches by the recorded `cwd`, never by a name prefix: the folder of `/x/repo` is a name prefix of the folder of `/x/repo-x`, another repo. A folder that has no transcript left (Claude deletes old ones) belongs to the repo only when its name is exactly the name of `<from>`.
4. Moves the `projects` keys `<from>` and `<from>/…` of `~/.claude.json` to `<to>…` with their values, in one atomic write. Running Claude sessions rewrite this whole file without a lock, so it reads the file back 2 s later and fails when its change is gone.
5. Runs `agent-backlog repos move <id> <to>` for the row whose git directory is `<from>/.git`. Without such a row it skips the step and says so.
6. Replaces `<from>` with `<to>`, and the name of each projects folder that moved with its new name, in every `~/.claude/projects/*/memory/*.md`, `~/.claude/CLAUDE.md` and `~/.claude/settings.json` that names them. It replaces a path only where no folder-name character goes on before or after it, so text that names `<from>-x` stays as it is.
7. Reports, and does not edit, the tracked files of each checkout Claude knows (the `~/.claude.json` project keys that are git repos, and `<to>`) that still name `<from>`. Those need a commit in their repo.

`--dry-run` runs the checks of step 1 and prints each move and replacement it would make, and changes nothing.

## Limits

- File history and tasks under `~/.claude` are keyed by session id, not by path, so they need no move; `claude --resume <id>` finds a session in any projects folder.
- A session that runs while the tool writes `~/.claude.json` can undo step 4. The tool then fails at step 4; end every Claude session and run the same command again: it runs in repair mode.
- A projects folder that holds sessions of `<from>` and of a folder that does not move, or of two folders under `<from>` that move to two names, is refused, not split.
- Text is replaced only in the three places above. Other files that name `<from>` (scripts, launchd plists, shell history) are not searched; the report covers only tracked files of known checkouts.

## Install

A workspace of agent-plugin: the root `npm install` installs its dependencies. Then put the command on PATH from the tool's folder:

```sh
cd tools/claude-repo-move && npm link
```

Run it from a folder outside `<from>`, after every session in the repo has ended.
