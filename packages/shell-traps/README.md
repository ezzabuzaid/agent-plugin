# shell-traps

The shell checks of the `shell-guard` hook, and the walk that they and the
hook's git guard read a command with. The hook's
[README](../../apps/coding/hooks/shell-guard/README.md) says what the checks
refuse and why.

- `@agent-plugin/shell-traps`: `shellTrap(walk, command)` gives the refusal of a
  Bash or Monitor command, or null when it may run.
- `@agent-plugin/shell-traps/walk`: `ShellWalk`, `@zukhruf/shell`'s walk on the
  parser and from the environment that the host gives, and what both guards read
  of a command that the walk reached.

They are two entries because the hook loads them apart: without the walk it can
read no command and exits with code 2, and without the checks it denies the call
with the error.

The tests here call `shellTrap` in the process, for a case that needs its result
in the zsh dialect or without the hook around it. The other tests of the checks
are the hook's: they run its bundle. After an edit, run the tests here, then build
and test the hook, and commit its `bundle/` with the source:

```sh
npx nx run shell-traps:typecheck
npx nx run shell-traps:test
npx nx run shell-guard:build
npx nx run shell-guard:test
```
