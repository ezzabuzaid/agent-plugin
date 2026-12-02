# Skill Forensics — Reference

Operational detail for [SKILL.md](SKILL.md): where the corpus is, how to detect a
real invocation, what to exclude, how to extract, the brief to hand each agent,
and where findings get routed.

## The corpus

Claude Code stores one JSONL file per session under a path-slugged project dir:

```
~/.claude/projects/<slugified-cwd>/<session-uuid>.jsonl
~/.claude/projects/<slugified-cwd>/<session-uuid>/subagents/agent-*.jsonl
```

Project dir names start with `-` (a slugified absolute path), which **breaks
`du`, `basename`, and any command that parses leading dashes as options**. Use
absolute paths or `./` prefixes.

Subagent transcripts matter: a skill delegated to a subagent is a distinct failure
surface. If the main thread shows delegation, audit the subagent file too and ask
explicitly whether the skill's constraints survived the handoff.

## Detecting a real invocation

**Never keyword-grep for the skill name.** Every session's system prompt
enumerates all available skills with their descriptions, so the skill's own
listing matches in every transcript in the corpus. Observed ratio in one audit:
60 keyword matches, 16 real invocations.

Three structural signals, all worth checking:

```sh
# 1. Invoked via the Skill tool (model-initiated or user-directed)
grep -rl '"skill":"<name>"' --include="*.jsonl" .

# 2. Invoked as a slash command
grep -rlE '<command-name>/?<name>' --include="*.jsonl" .

# 3. User typed it in prose
grep -rl '"/<name>' --include="*.jsonl" .
```

Take the union. Note which signal each thread came from — a **Skill-tool**
invocation with no user slash is the only evidence you have about whether the
`description` field triggers correctly on its own.

### False positives to strip

- **The skills listing** in every system prompt (the dominant one).
- **Path mentions** — any session that read or edited `.../skills/<name>/SKILL.md`
  matches `/<name>` without ever running it.
- **The current session**, if the user just typed the name to ask for this audit.

### Corpus exclusions — automated non-conversations

Some project directories hold machine-generated classifier runs, not
conversations: a harness-authored prompt, an embedded JSON snapshot of a
*different* session, and one structured-output answer. They are typically ~25
lines and contain **zero human-authored prose**, but they quote the classified
session's prompts verbatim, so they match every keyword and invocation pattern.

Recognise them by: `entrypoint: sdk-cli`, a `cwd` outside any repo, a
`"type":"queue-operation"` or `"last-prompt"` payload, and no human turns.

Read them for exactly one purpose — the embedded snapshot names the **real**
session id, timestamp, and cwd of the queued command, which is a precise pointer
to where the actual evidence lives. Then discard them.

## Extraction recipes

One message per line. Never read a whole transcript into context.

```sh
F=<transcript path>

# Locate invocations with line numbers
grep -n '<name>' "$F"

# Human turns only — where nearly all signal lives.
# Drops tool_result-only turns automatically (they carry no "text" block).
jq -r 'select(.type=="user")
  | (.message.content // empty)
  | if type=="string" then .
    else ([.[]? | select(.type=="text") | .text] | join("\n")) end
  | select(length>0)' "$F"

# Same, numbered, so findings can cite a line
jq -r 'select(.type=="user") | (.message.content // empty)
  | if type=="string" then .
    else ([.[]? | select(.type=="text") | .text] | join("\n")) end
  | select(length>0)' "$F" | cat -n

# Assistant prose, for context around a correction
jq -r 'select(.type=="assistant")
  | [.message.content[]? | select(.type=="text") | .text] | join("\n")' "$F"

# Full fidelity on one line
sed -n '<N>p' "$F" | jq .
```

If a `jq` filter errors on an unexpected line shape, fall back to `grep -n` on
distinctive phrases rather than widening the filter.

## The shared brief

Write this to a file **once**, then point every agent at it. Fill the bracketed
parts. The point is that every agent applies an identical standard and returns a
structurally identical report.

```markdown
# Brief: mining one transcript for `<skill-name>` defects

You are auditing ONE session transcript in which the user invoked `<skill-name>`.
Your job is forensic: find every place the skill's text failed to produce the
behavior the user wanted, and express each as a candidate rule.

You are NOT fixing the skill. You are NOT summarizing the session's work.

## The skill as the agent received it

[paste the skill text verbatim — the version this session actually loaded]

## Decisions already made that constrain what you may propose

[e.g. the skill will become a procedure / must stay portable / must not name
repo-specific commands — state them, or agents will propose inadmissible rules]

## How to read the transcript efficiently

[paste the extraction recipes above]

## Signal classes

[paste the 8 classes from SKILL.md]

## The bar — all four, plus the codification exception

[paste the bar from SKILL.md, including the ≥2-spontaneous / ≥1-absent rule]

## Routing

[paste the routing table below]

[paste coding:guardrail `## The test`]

## Output format — follow exactly

THREAD: <id>   LINES: <n>   DATE: <first timestamp, date only>
TOPIC: <one line — what work was actually attempted>
INVOCATION: line <N> — "<verbatim invocation text, ~200 chars>"
OUTCOME: completed | partial | abandoned | reverted | unknown
  <one line of evidence for that verdict>

FINDINGS
- [<CLASS>] [fix|improvement] <candidate rule, one imperative sentence>
  EVIDENCE: line <N> — "<verbatim quote>"
  COUNTERFACTUAL: <what the agent would have done differently>
  ROUTING: <skill|guardrail|conduct-doc|memory>

NON-FINDINGS
- <looked like signal but failed the bar> — <which test it failed>

## Rules of evidence

- Every EVIDENCE line is a real verbatim quote with a real line number. If you
  cannot cite it, drop the finding.
- Zero findings is a legitimate, valuable result. Do not invent findings to fill
  the report — the frequency ranking depends on honest counts.
- Before writing a finding, check whether the skill text already covers it. If it
  does, it is UNFOLLOWED-RULE and the fix is mechanism, not restatement.
```

## Routing table

Route to the **narrowest surface that can enforce the rule**.

| Surface | Takes | Test |
|---|---|---|
| `guardrail` | A rule a machine can check — `coding:guardrail` picks the tool: type, lint rule, git hook, CI step, agent hook, permission rule | Does it pass `coding:guardrail`'s test? |
| `conduct-doc` | Repo-wide behavior not specific to this skill | Would it apply with the skill uninstalled? |
| `memory` | User preference, not mechanically checkable | Is it about taste rather than correctness? |
| `skill` | What none of the above can hold | Everything else |

## Merge notes

- Cluster by the **rule implied**, not the words used — the same defect surfaces
  with different vocabulary in each thread.
- Rank clusters by **independent thread count** first, severity second.
- Report contradictions between findings as their own item; do not silently pick
  a winner.
- Keep non-`skill` findings in a separate list so the skill rewrite stays scoped
  and the other surfaces get their own decisions.
