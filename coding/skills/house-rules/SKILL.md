---
name: house-rules
description: >
  Ezz's coding house rules: thirteen rules on design, dependencies, code and tests,
  each with its reason and the threshold where a change breaks it. Use when you write,
  change or review TypeScript in Ezz's repos (his own packages zukhruf, deepagents,
  elt and sdk-it, and the hosts that use them), and when you judge whether a change
  follows his conventions.
---

# House rules

Each rule says what to do, why in one clause, when a change breaks it and when it does not. A change that meets the "does not break" case is fine; do not report it.

## Design

### 1. Rule of Three

Write code once inline; duplicate it on the second occurrence and record the copy; extract it on the third. The count says when, never the shape: the shared code is designed from the leading tools and the copies are forced onto it. Why: three places prove the knowledge is shared; one or two places can only look alike.

- Count places that hold the same knowledge, across files, packages and repos, not lines that look alike. Code that changes for different reasons is not a copy.
- Breaks: a helper, option, generic type, fixture or package written for reuse with fewer than three places using that knowledge. A second copy with no ledger (a note next to the copy naming source, copy, what changed and why) and no tracked item that waits for a third consumer. A third copy added when two already exist, instead of extracting.
- Does not break: a byte-identical second copy with its ledger (copies wait for strike 3 even when identical). Two look-alike blocks that encode different rules. Moving imported code to a better home (that is cohesion, not duplication).

### 2. Stable Dependencies Principle

Depend toward stability: the host adapts to the package, never the package to one host. Why: a package change made for one host changes every host's setup.

- Zero-consumer test: would the package need this change if no host existed? Only a fact about the package's own domain passes.
- Breaks: a package API change (new option, flag, export or branch) whose only reason is one host's lifecycle or preference. A package importing from a host.
- Does not break: the host changing when and whether it builds the package object. A package change justified by the package's own domain, named in the change. A package gap stated out loud and asked about, not slipped into a host change.

### 3. Make illegal states unrepresentable

Shape types so a value that makes no sense cannot be built. Why: the compiler then rejects the bug that a runtime check or comment would have to catch.

- Breaks: a type with a field that is filler for some instances (an empty list, `'off'`, a `null` meaning "does not apply"). A boolean flag with fields valid only when it is set. Code that picks a path because data happens to be empty instead of by type. A parameter wider than the type that can do the job.
- Does not break: an optional field that is meaningful for every instance (a missing nickname is a real state). A discriminated union whose variants share a few common fields.

### 4. EAFP: try, then handle the expected failure

When the real operation is cheap and harmless to try, try it and catch its expected failure by specific code. Why: a check answers a different question than the operation, and state can change between check and act (TOCTOU).

- Make the trial harmless: read zero rows, roll back, dry run. Never change state to learn whether a change is allowed.
- Breaks: `existsSync`/`access` before `readFile`, a permission query before a read, a "can I?" call before the act. A `catch` that swallows every error instead of matching the expected codes.
- Does not break: a predicting check where the trial is impossible, costly or unsafe (sending an email, charging a card, a long job), with a comment beside it saying why.

## Checks and product

### 5. Enforceable taste belongs in a check

A rule a machine can check goes into a type, a lint rule, a hook or a CI step. Why: prose and memory are forgotten; a check runs every time.

- Breaks: a change that adds a mechanical rule ("never import X from Y", "no enums") only to a README, AGENTS.md, a prompt or a comment, when a lint rule or type could enforce it. A rule shouted with emphasis instead of checked.
- Does not break: prose that explains the non-mechanical why behind a check, or a rule no machine can judge (naming taste, product intent).

### 6. Cut taglines, helper text and secondary labels

UI shows what the user needs, not words that explain the screen. Why: a screen that needs helper text to make sense has a layout problem.

- Breaks: a subtitle under a heading that restates it, helper text under an obvious field, a secondary label repeating the primary one, marketing taglines in app chrome.
- Does not break: an error message, a unit, a legal notice, or a label the control cannot work without (an unlabeled input is an accessibility bug).

### 7. A decision serves UX, DX and AX together

Pick the option that improves user experience, developer experience and agent experience at once. Why: a win for one reader paid for by another is a cost moved, not removed.

- Breaks: an API that reads well for humans but returns output an agent cannot parse (prose-only errors, no exit codes), or a CLI convenient for agents but hostile to people. A UX fix that makes the code path harder to test or reason about when an option better for both existed.
- Does not break: a trade-off the change names, with the reason no option served all three.

## Tests

### 8. Self-contained tests, no lifecycle hooks

Each test arranges, acts and asserts on its own and tears down in `try`/`finally` or with `using`/`await using`. Why: shared hooks hide state, couple tests and make one test unreadable without the file.

- Breaks: `before`, `after`, `beforeEach`, `afterEach`, or `t.before`/`t.after` on the test context. Module-level mutable state that tests share. Cleanup that does not run when the test fails.
- Does not break: a plain factory function a test calls in its own arrange step. A pure constant (a fixture string) shared across tests.

## Dependencies and platform

### 9. No backward compatibility

Break the API and migrate every caller in the same change. Why: aliases, shims and fallbacks keep two paths alive and nobody removes them.

- Breaks: a renamed export kept under its old name, a `@deprecated` path, a fallback that reads the old config key or data shape, an adapter that keeps old callers working.
- Does not break: a data migration that converts stored data once to the new shape. A version check at a true external boundary the repo does not control (a third-party server's protocol version).

### 10. Newest stable release

When you add or bump a dependency, take its newest stable release and fix what it breaks. Why: the smallest safe bump leaves the next upgrade larger and keeps known bugs.

- Breaks: adding a package at an old major, pinning below latest "to avoid breaking changes", or bumping one minor when a newer major is stable. Working around a misbehaving package before moving it to latest.
- Does not break: skipping prereleases (the target is the latest stable, not `next`). A peer the new release breaks is part of the bump: move it too.

### 11. Ezz's own packages first

Before building, check Ezz's packages (zukhruf, deepagents, elt, sdk-it) and use them; fix their gaps in the owning repo. Why: a workaround in the host hides the gap from every other host.

- Breaks: hand-writing what one of these packages already does. Wrapping, patching or re-implementing around one of their bugs or gaps in the host.
- Does not break: a host using a third-party package where none of his packages covers the need. A gap reported in the owning repo with evidence, while the host waits on the fix.

### 12. A maintained tool before hand-written code

Use a maintained dependency, the framework's own feature or a standard tool before writing your own. Why: code you write is code you own, test and patch forever. Install size is no argument on the server.

- Breaks: a hand-rolled parser, retry loop, CLI argument parser, glob, diff or date math where a maintained library or the framework already offers it. A wrapper that restates a library's defaults.
- Does not break: a few lines of glue that no library owns. Not taking a dependency in a package with a deliberately small dependency profile when the helper is tiny.

### 13. The latest Node.js and TypeScript features

Use the modern primitive the current Node.js LTS and TypeScript ship, not a legacy idiom or polyfill. Why: the platform's version is tested, faster and known to every reader.

- Breaks: a hand-made deferred instead of `Promise.withResolvers`, `JSON.parse(JSON.stringify(x))` instead of `structuredClone`, the `glob` package instead of `fs.glob`, `chalk` instead of `util.styleText`, `dotenv` instead of `--env-file`, manual `try`/`finally` disposal where `using` fits, `.then` chains instead of `await` (including top-level).
- Does not break: code in a package whose declared engine range does not include the feature yet.

## Rule files

Each rule has a file in `rules/` with an Incorrect example, a Correct one and a case that looks like a break but is not. Read a rule file only when the change touches that rule, or when you are unsure whether a line breaks it:

1. `rules/rule-of-three.md`
2. `rules/stable-dependencies.md`
3. `rules/illegal-states.md`
4. `rules/eafp.md`
5. `rules/taste-in-a-check.md`
6. `rules/no-taglines.md`
7. `rules/ux-dx-ax.md`
8. `rules/self-contained-tests.md`
9. `rules/no-backward-compat.md`
10. `rules/newest-stable.md`
11. `rules/own-packages-first.md`
12. `rules/maintained-tool-first.md`
13. `rules/modern-platform.md`
