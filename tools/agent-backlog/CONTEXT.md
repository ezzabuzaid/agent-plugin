# Agent Backlog: terms

These are the words of this tool. The CLI, the code, the tests and the docs use
these words with these meanings. Use no other word for the same thing.

## Items

**Item**: one unit of work in the backlog. An item belongs to one repository.

**Repository**: a Git repository that the tool knows. The tool identifies it by
its Git common directory.

**Kind**: what an item is: `feature`, `defect`, `risk` or `debt`.

**Work type**: how the work came in: `business`, `internal`, `change` or
`unplanned`.

**Open** and **done**: the two statuses of an item. An item is done when it has
a completion time.

## Readiness

These terms describe the design of #4203.

**Condition**: a fact that must be true before work on an item can start. An
item has zero or more conditions.

**Met**: a condition is met when its fact is true.

**Ready**: an open item is ready when all its conditions are met. An open item
with no conditions is ready.

**Waiting**: an open item is waiting when one or more of its conditions are not
met.

**Unknown**: the tool could not check a condition, for example because npm or
Git did not answer. An unknown condition is never met. An item with an unknown
condition is not ready.

Each condition has one kind:

**Blocked by**: another item must be done. The tool checks this in the
database. The tool refuses a blocked-by condition that makes a cycle.

**Published**: npm must have a version of a package that satisfies a version
range. The tool checks this with `npm view`, and keeps the result with the time
of the check.

**Clean**: a repository must have no uncommitted files at a path pattern. The
tool checks this with `git status --porcelain`. Use it when another session
holds those files.

**Until**: an event or a judgement that the tool cannot check, for example "a
third copy appears" or "the test fails on CI". A person or an agent marks it
met, with a note.

**Decision**: a question for the user. It is met when the user answers. The
tool keeps the answer in the user's own words. An item waits on one decision at
a time: the tool refuses a second question while the first has no answer.

## Words to avoid

| Avoid      | Use                                              |
| ---------- | ------------------------------------------------ |
| trigger    | condition (or until, for an event)               |
| dependency | blocked by                                       |
| blocker    | condition that is not met                        |
| gate       | condition                                        |
| unblocked  | ready                                            |
| pending    | waiting (for an item), not met (for a condition) |
