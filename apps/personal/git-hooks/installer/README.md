# git-hooks installer

The personal plugin's SessionStart hook that installs the git hooks [`push-guard`](../push-guard/README.md) and [`session-ledger`](../session-ledger/README.md) on the machine. [`../../hooks/hooks.json`](../../hooks/hooks.json) runs it as `node "${CLAUDE_PLUGIN_ROOT}/git-hooks/installer/install.ts" "${CLAUDE_PLUGIN_DATA}" "${CLAUDE_CONFIG_DIR:-$HOME/.claude}"` with a 10 s timeout; a run takes about 50 ms and uses no network.

## What it does

1. It copies the files the hooks run (`push-guard/hook.sh`, `session-ledger/hook.sh`, `session-ledger/ledger.ts`, and a `package.json` that makes Node load `ledger.ts` as a module) into `${CLAUDE_PLUGIN_DATA}/git-hooks/<hash>/`, where `<hash>` starts the sha256 of those files. The copy is written to `<hash>.<pid>.staging/` and renamed into place, so it appears whole; when it is there already, the run only marks it used.
2. It sets `hook.<name>.command` and `hook.<name>.event` of `session-ledger-commit` (`post-commit`), `session-ledger-ref` (`reference-transaction`) and `push-guard` (`pre-push`) in the global git config (`GIT_CONFIG_GLOBAL` when set) to that copy, each key only when it does not already hold just that value.
3. It writes `ledger/installed-at` in Claude Code's config folder, its second argument (`$CLAUDE_CONFIG_DIR`, else `~/.claude`), when the ledger's two hooks were not registered before, or the marker holds no time.
4. It removes each other copy that no hook key of the global config names and that no run used or moved the config away from in the last 10 minutes, and the staging folders of runs that are gone.

Claude Code deletes old versions of a plugin's cache, and git aborts every commit and fetch whose `reference-transaction` hook names a missing file. So the config never names a file in the plugin's cache: the data folder outlives plugin versions, the copy exists before the config moves to it, a copy the config names is never removed, and a copy the config left stays 10 minutes for a git that started before the move.

It imports only Node built-ins and runs as source.

## Copied code

The hash-addressed staging, rename and prune in the data folder is a copy of [`../../hooks/native-deps/install.ts`](../../hooks/native-deps/install.ts); see [`copied.md`](./copied.md). The config folder rule is a copy of `@deepagents/trajectory`'s `claudeCodeRoot`; see C20 in [`docs/copied-code.md`](../../../../docs/copied-code.md).

## Test

```
npx nx run git-hooks-installer:test
```

The tests run the installer with a temporary `HOME`, `GIT_CONFIG_GLOBAL` and data folder, and a real `git commit` with the installed hooks after the plugin's folder is deleted.
