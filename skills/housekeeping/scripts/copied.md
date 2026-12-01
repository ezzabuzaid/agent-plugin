# Copies in these scripts (Rule of Three, strike 2)

Two pieces are copied between `close-check.mjs` and `records-check.mjs` on purpose. A third script that needs either one extracts it into `lib/` and switches all three; until then, mirror every fix in both copies and name both files in the commit.

| Piece | Source | Copy | What differs |
|---|---|---|---|
| `agent-backlog` call (`execFileSync('agent-backlog', …, { maxBuffer })` read as JSON, the ENOENT message as an open item) | `close-check.mjs` (`backlog`, `backlogFailure`) | `records-check.mjs` (`openBacklog`) | the subcommands and their arguments (`list --session`, `show` / `list --status open`) |
| Start and end: `parseArgs` + `UsageError`, the exit-code wrapper (0 nothing open, 1 open, 2 usage or read error) | `close-check.mjs` | `records-check.mjs` | the option names |

Their two test files copy one test helper the same way. A third test file that needs it extracts it into a shared test module and switches all three; until then, mirror every fix in both copies and name both files in the commit.

| Piece | Source | Copy | What differs |
|---|---|---|---|
| `sandbox()`: a `mkdtempSync` folder under the real temp root that a `DisposableStack` owns until the function returns (a setup step that throws removes it, #5881), a `bin` with `/usr/bin/git` and the stand-ins as the child's whole PATH, an empty HOME with the ledger installed, a throwaway repo, `check()` running the script as a child; and its test `a sandbox whose setup throws leaves no folder in the temp root` | `close-check.test.mjs` | `records-check.test.mjs` | close-check clones a bare remote and pushes, passes the runner's env minus `GIT_*` and `CLAUDE_CODE_SESSION_ID`, and builds transcripts, reviews and stand-ins from answer tables; records-check makes a repo with no remote, passes only `NODE_OPTIONS`, and writes memory files and one agent-backlog stand-in; each leak test runs one test of its own file |

The session chain, transcript and ledger reading both scripts share is not copied: it lives once in `lib/session.mjs`, which reads the transcripts through `@deepagents/trajectory`. The exit-code wrapper's copies treat that package's `SessionReadError` as a read error (exit 2) in both scripts.
