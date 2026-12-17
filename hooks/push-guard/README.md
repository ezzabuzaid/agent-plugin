# Old path of push-guard

`hook.sh` here is a copy of HEAD from before the hook moved to [`apps/personal/git-hooks/push-guard/`](../../apps/personal/git-hooks/push-guard/README.md). A machine whose global git config was written by the old `install.sh` still runs it on every push, and git fails a push whose hook file is missing. It stays, unedited, until the personal plugin's git-hooks installer has moved the global config on every machine; #8744 step 6 removes it. No Nx project, lint or format target covers it.
