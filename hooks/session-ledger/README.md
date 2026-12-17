# Old path of session-ledger

`hook.sh` and `ledger.ts` here are copies of HEAD from before the hook moved to [`apps/personal/git-hooks/session-ledger/`](../../apps/personal/git-hooks/session-ledger/README.md). A machine whose global git config was written by the old `install.sh` still runs them on every commit and every ref update, and git aborts a `reference-transaction` whose hook file is missing. They stay, unedited, until the personal plugin's git-hooks installer has moved the global config on every machine; #8744 step 6 removes them. No Nx project, lint or format target covers them.
