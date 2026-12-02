---
name: skill-forensics
description: >
  Improve an existing skill from evidence of how it actually behaved. Mines real
  session transcripts for every time the skill ran, extracts the corrections and
  failures it produced, ranks findings by how many independent sessions show
  them, and routes each to the surface that can enforce it. Use when asked to
  improve, fix, audit, or debug a skill that has real usage history — "why does
  this skill keep doing X", "make this skill stricter", "what am I still having
  to tell it". For a new or rarely-used skill, use skill-creator's eval loop
  instead; this needs history to mine.
---

# Skill Forensics

A skill fails in ways its author cannot imagine, and the record of those failures
already exists in the transcripts. This mines that record.

## When to use this vs `skill-creator`

They are complementary and share a seam:

- **`skill-forensics`** (this) — retrospective. Mines real sessions for what went
  wrong, produces evidence-ranked findings, routes them. Needs history.
- **`skill-creator`** — prospective. Rewrites and validates with synthetic evals,
  graded against a baseline, plus description/trigger optimization.

Rule of thumb: **~5 or more real invocations → forensics first.** Fewer than that,
go straight to `skill-creator`. When both apply, run forensics, then hand its
findings to `skill-creator` so the rewrite gets validated rather than assumed.

The reason to start here when history exists: no synthetic eval will ever generate
the user typing *"keep that"* or *"restore it"*. Those turns are where a skill's
missing boundaries live, and they only exist in real transcripts.

## Procedure

Each step names what must exist before moving on.

### 1. Establish the target

Read the skill's current text **in full**, and get its history
(`git log -p` on the file if it is tracked). You need the version history because
findings must be judged against the text each session actually received — a skill
edited mid-history will otherwise produce "findings" for things already fixed.

**Done when:** you have the current text, and a list of dates where it changed.

### 2. Find the real invocations

Do **not** keyword-grep the corpus. Every session's system prompt enumerates the
available skills, so the skill's own description matches everywhere and the recall
is worthless — a naive grep can return 4× the real population.

Detect invocation structurally, and exclude non-conversations. See
[REFERENCE.md](REFERENCE.md) for the exact patterns, corpus exclusions, and the
extraction recipes.

**Done when:** you have a list of transcript paths with line counts, and a stated
count of candidates rejected as false positives with the reason.

### 3. Fan out — one agent per thread

Write a **single shared brief to a file**, then spawn one agent per transcript
pointing at it. The brief carries the signal classes, the bar, and the output
format verbatim.

This is not optional structure. One brief means every agent applies an identical
standard and returns a structurally identical report, which is what makes the
merge mechanical instead of manual. Inlining the brief into each prompt lets the
standard drift between agents.

Tell each agent to extract the human turns first — that is where nearly all signal
is — and to read whole transcripts never.

**Done when:** every thread has a report in the required format, including the
ones that found nothing.

### 4. Merge and rank

Group findings into clusters by the rule they imply, not by the words used.

**Rank by how many independent threads produced a cluster, above severity.** A
rule the user had to state in two unrelated sessions is stronger evidence than one
dramatic blowup, because the blowup may be a task-specific accident while the
repetition proves the skill is not carrying its weight.

Control for confounds before attributing anything to the skill:

- **Version drift** — was this the current text, or an older one?
- **Context depth** — an invocation made deep into a long unrelated session has a
  competing explanation. Hold it separate; if its findings are corroborated
  elsewhere, the confound stops mattering and you can say so.
- **Delegation** — did the skill survive being handed to a subagent, or did its
  constraints get dropped at the handoff?

**Done when:** each cluster has a thread count and a list of citations.

### 5. Route every finding

A finding is only worth carrying if it lands where it can fire. Route each to the
**narrowest surface that can enforce it** — see the routing table in
[REFERENCE.md](REFERENCE.md).

A finding that a machine could check (code, a command, a commit, CI state)
routes to `guardrail`. The `coding:guardrail` skill picks the tool. Only what no
surface can hold stays in the skill.

**Done when:** every finding carries a routing tag, and non-skill findings are
reported separately rather than absorbed into the skill text.

### 6. Rewrite, then hand off

Apply skill-routed findings. Two rules for the rewrite:

- **An unfollowed rule is not fixed by louder wording.** If the skill already
  states it and the agent still violated it, the rule lacked a completion
  criterion. Add the artifact that proves the step happened, not an adverb.
- **Never silently overwrite a contradiction.** If a finding conflicts with
  existing text, resolve the precedence explicitly and say which clause wins.

Then hand the rewrite to `skill-creator` to validate with evals. Forensics tells
you what broke; it cannot tell you whether the fix works.

## Signal classes

Tag every finding. Ordered by how much to trust them.

1. **CORRECTION** — the user interrupted or corrected mid-run. Strongest signal.
2. **MISSED / OVER-REACHED** — the user had to point at work manually, or protect
   something from the agent. Over-reach findings are the more valuable: they
   encode the boundary, which skills almost never state.
3. **REPEATED** — the same instruction in ≥2 independent threads. The user paying
   the same tax twice.
4. **UNFOLLOWED-RULE** — the agent violated a rule the skill already contains. Fix
   is mechanism, never restatement. Say so in the finding.
5. **UNPROVEN** — work accepted without evidence, or that broke later.
6. **RE-DERIVED** — effort spent rediscovering what a procedure could have named.
7. **TRIGGER** — fired when it shouldn't, or the body didn't cover the invoked
   case. Fix belongs in `description`, not the body.
8. **ABANDONED** — output discarded or reverted. Loudest signal available.

## The bar

A candidate must clear all four:

- **Generalizable** — appears in ≥2 threads, or the user stated it once as an
  absolute ("always", "never").
- **Skill-shaped** — belongs in this skill, not a guardrail or a repo-wide
  conduct doc.
- **Counterfactual** — had the line been present, the agent would demonstrably
  have acted differently in that thread. State how.
- **Non-contradictory** — a conflict with existing text is itself the finding.

**One exception to the counterfactual test, and it matters.** "The agent already
did this unprompted" normally rejects a candidate — correct when hunting defects,
wrong when hunting consistency. Encode this instead:

> A behavior observed spontaneously in ≥2 threads and **absent in ≥1** is a
> codification candidate, not a non-finding.

Without it the audit systematically misses every consistency gap: the sessions
where the model volunteered a good report look like proof no rule is needed, while
the real defect is what those reports omitted.

## What to reject

- Repo-wide conduct (commit hygiene, ownership, backlog) — already lives
  elsewhere; duplicating it into a skill creates a second source of truth that rots.
- Anything a machine can check — that is a guardrail (`coding:guardrail`), not prose.
- Task-specific domain facts.
- Pure attention lapses with no structural cause.

## Rules of evidence

Every finding cites a thread id, a line number, and a **verbatim** quote. Never
paraphrase and present it as a quote; if you cannot cite it, drop it.

Report zero findings when a thread went clean — that is a real data point, and
inventing findings to fill a report poisons the frequency ranking that everything
else depends on.
