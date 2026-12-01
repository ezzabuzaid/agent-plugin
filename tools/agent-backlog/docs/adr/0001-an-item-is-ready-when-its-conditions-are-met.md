# 1. An item is ready when its conditions are met

Status: accepted, 2026-11-10. Tracked in #4203.

## Context

Agents pick work from the backlog. Many items cannot start until a fact is
true. On 2026-11-10, 654 of 1934 open items held such a fact, but only as prose:
"Trigger: a third consumer", "waits on #4195", "after the release that ships
images.prune".

The tool cannot read prose. So each agent read each item and checked the fact
again by hand. In the ticket clearing of 2026-11-09, much of the work was this
check: is the release out, is the other item done, does the other session still
hold the files.

Most of these facts are of a small number of types:

- Another item is done.
- npm has a version of a package.
- Another session no longer holds files in a repository.
- An event happens, or a person makes a judgement, that no machine can check.
- The user decides a question.

## Decision

An item has zero or more **conditions**. An open item is **ready** when all its
conditions are met. An open item with no conditions is ready.

There are five condition kinds: **blocked by**, **published**, **clean**,
**until** and **decision**. `CONTEXT.md` defines each kind. Each kind has its
own table, so a condition of one kind cannot hold the fields of another kind.

The tool checks the first three kinds by itself: with the database, `npm view`
and `git status`. A person or an agent marks an until condition met, with a
note. A decision condition is met when the user answers. The tool keeps the
answer in the user's own words.

When the tool cannot check a condition, the condition is **unknown**. An
unknown condition is never met.

New commands:

- `ready` lists the open items that are ready. It also shows the items that
  became ready since the last check.
- `decisions` lists the questions that wait for the user.
- `wait` adds a condition to an item. `add` takes the same condition flags.
- `ask` adds a decision condition. An item waits on one decision at a time,
  so `ask` refuses a second question while the first has no answer. `decide`
  records the user's answer to that question.
- `met` marks an until condition met.

`list` shows the readiness of each item in a new column. It hides no item.
The tool refuses a clean condition for a repository that it does not know.
`doctor` reports a published condition for a package that does not exist, a
clean condition for a repository whose checkout the tool cannot read, a
condition that is not met after 30 days, and an item that says "Trigger:" but
has no condition.

## Consequences

- An agent runs `ready` and starts from facts, not from prose.
- The user has one list of open questions. An agent sees that a question waits
  for the user, and does not ask it again.
- Ready means "the work can start". It does not mean "the work is still
  necessary". An agent still checks the premise of an item before it starts.
- The tool does not choose work, and it has no priority or size. The agent
  still chooses from the ready items.
- A check needs the network (npm) or a checkout (Git). The tool keeps the time
  of each check, so `ready` does not run every check every time.
- The schema version changes. A one-off migration adds the tables. The team
  removes the migration code after it runs, as for earlier migrations.
- Existing items keep their prose. Only the clear cases become conditions, and
  a person reviews each one: the explicit "#id done" facts, the version facts
  and the "third place" facts. Unclear prose stays prose.

## Alternatives that we did not choose

- **Keep prose only.** Each agent checks each fact again. This is the cost
  that this decision removes.
- **Let an agent choose ready items.** An agent reads prose with errors, and a
  person cannot audit its choice.
- **One text column for all conditions.** The database then cannot stop a
  condition that holds the wrong fields.
- **A commit condition** ("a commit is on origin"). Each case in the 2026-11-09
  clearing was "another session holds the files". The clean kind covers it.

## Prior art

- "Blocked by" links in Linear, Jira and GitHub issue dependencies.
- "Ready work" in Beads (`bd ready`), a backlog for coding agents.
- "Definition of Ready" in Scrum: the criteria that an item meets before work
  starts.

The difference here: three condition kinds check facts outside the backlog, for
example an npm version and the state of a checkout.
