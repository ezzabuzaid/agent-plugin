# ezzs-way-rules

The rules of the `ezzs-way-of-coding` hook and their tests. The package exports
one value, `ezzsWayOfCodingConfig`, the `ReminderHookConfig` that the hook
gives to `evaluateReminderHook`. The hook's
[README](../../apps/personal/hooks/ezzs-way-of-coding/README.md) says how the
hook works and what many of the rules do; each rule's own file holds its text.

`src/rules/index.ts` loads each rule module with its own `import()`. The hook's
bundle names its chunk after the folder `rules`, so the entry stays in that
folder.

After a rule edit, run the tests here, then build and test the hook, and commit
its `bundle/` with the source:

```sh
npx nx run ezzs-way-rules:typecheck
npx nx run ezzs-way-rules:test
npx nx run ezzs-way-of-coding:build
npx nx run ezzs-way-of-coding:test
```
