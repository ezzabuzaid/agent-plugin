# Memory Curator — Reference

## Reading the corpus (the only entry point)

`<this skill's folder>/dist/cli.mjs` (run via `node`, works from any cwd; SKILL.md names the folder as `${CLAUDE_SKILL_DIR}` and passes the plugin's data folder as `CLAUDE_PLUGIN_DATA`). It is `memory/cli.ts` with its packages bundled in, made by `build.ts` from the entry `memory/launch.ts`. The packages that load native files (`onnxruntime-node`, `sharp`, `@zukhruf/sqlite-open`) stay out of it: the personal plugin's `hooks/native-deps` installs them, pinned by its `native/package-lock.json`, into `$CLAUDE_PLUGIN_DATA/native/<lockfile hash>` at session start, and the bundle loads them from there (waiting for a running install, or installing the set itself when none ran). Without `CLAUDE_PLUGIN_DATA` it resolves them from the `node_modules` beside the skill, as in the checkout. Relevant commands:

| Command               | Use                                                                                                                                                      |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `export`              | full corpus, **compact** (no bodies) — feed to the clustering agents (already JSON; no `--json` flag)                                                    |
| `export --print`      | corpus **with bodies** — only if you need everything at once                                                                                             |
| `show <slug>`         | one memory in full (frontmatter + body) — per-cluster body fetch. A slug in several projects takes `Project/file.md`, as its ambiguous-match list prints |
| `recall "<q>" --json` | semantic top-K — Insight mode + verifying a cluster theme                                                                                                |
| `search "<regex>"`    | literal matches — find every memory mentioning a term                                                                                                    |
| `issues`              | drift / unparseable files (diagnostic code and YAML error) / missing-index — feeds `obsolete`/cleanup                                                    |

Filters compose: `--project <id>`, `--type user|feedback|project|reference`, `--stale <days>`.

`recall` downloads its models (about 210 MB) from Hugging Face once, into `$XDG_CACHE_HOME/memory-curator/transformers` (`~/.cache/memory-curator/transformers` when unset), which every copy of the skill shares; offline with a model missing it exits 1 and names that folder. Its search index is an SQLite file that elt keeps in step with the memory files, `$XDG_CACHE_HOME/memory-curator/index/recall-<hash>.sqlite`: each `recall` refreshes it first (about 0.4 s when nothing changed), and recalls started at once share one refresh. The hash is of what the file must hold, so sessions that run different versions of the plugin do not break the index of each other. The vectors are in `$XDG_CACHE_HOME/memory-curator/vectors.sqlite`, which all versions share. The first `recall` of a machine computes the vector of every memory (3 to 5 minutes for 3,100) and says on stderr how far it is; when it is stopped, the next one goes on from there. You can delete an index file: the next `recall` builds it again from the vectors in about 1 second, as it does itself when the file fails. Delete `vectors.sqlite` only when an error says that it is damaged: the index keeps the vectors that it holds, and without both every vector is computed again. A `recall` removes each other index file that no `recall` used for 14 days.

## Classification rubric (per cluster)

- **`guardrail`** — a cluster whose rules pass `coding:guardrail`'s `## The test`.
- **`skill`** — 3+ memories describing one coherent multi-step workflow or domain that an agent could follow as a procedure (e.g. a deploy runbook, a content pipeline). The skill replaces the scattered memories with one procedure.
- **`merge`** — near-duplicates (often cross-project, e.g. two "no git stash"): same rule stated N times. Collapse to one canonical memory.
- **`obsolete`** — contradicts current code, names a deleted file/flag, or is superseded by a newer memory. Requires code verification.
- **`keep`** — atomic, contextual, or load-bearing. **The default.** Identity (`user`) and one-off corrections usually stay.

## Artifact templates

**guardrail** — follow `coding:guardrail`. Write the check where its Output's `home` says.

**skill** — `.claude/skills/<kebab-name>/SKILL.md` with the write-a-skill frontmatter (`name`, `description` with "Use when…"), under 100 lines, references one level deep. The body distills the source memories into a procedure.

**merge** — pick the richest memory as canonical; fold unique detail from the others into its body; rewrite its `description`; prune the rest. Repoint any `[[wikilinks]]` that targeted a pruned slug to the canonical one.

## Memory mechanics + pruning

Each memory is one `<type>_<slug>.md` under `~/.claude/projects/<encoded>/memory/`, linked from the folder's `MEMORY.md` index (some folders split it into more `MEMORY-*.md` files, and one index line can link several memories). Canonical frontmatter is `name` / `description` / `metadata:{node_type, type, …}` (`@deepagents/trajectory` reads both this and the older flat `type:` shape; a file whose frontmatter is not valid YAML, or lacks a name, description or one of the four types, is not a memory: `summary` counts it under `bad` and `issues` and `export` list it as a diagnostic).

Prune with the helper. It deletes the file, removes its link from every `MEMORY*.md` index in the folder (a line that linked only that memory goes; a line that links others keeps them), and prints each edited index line and each `[[wikilink]]` to it that now dangles in the folder's other memories:

```
node <this skill's folder>/scripts/prune-memory.ts <abs-path-to-memory.md>
```

Never hand-edit an index for deletions (you'll desync it). Repoint each dangling `[[wikilink]]` the helper prints: to the canonical's slug when it is in the same folder, else to a plain-text pointer `<slug> (<project> memory)`, because a `[[wikilink]]` resolves only in its own folder. The helper refuses to prune an index file itself.

The encoded folder names start with `-` (`-Users-…`). From `~/.claude/projects`, a glob such as `grep -rl <text> */memory/*.md` hands them to grep as options, and the search finds nothing and prints no error. Write `./*/memory/*.md`, or put `--` before the paths.

## Apply protocol (Mode A, after the single approval)

1. Write all artifacts first (guardrails, skills, merged canonical memories). Prove each check with the proof that its `coding:guardrail` Output names.
2. Only then prune subsumed memories, one `prune-memory.ts` call each.
3. **Preserve residual value:** before pruning a memory, confirm the artifact captures _everything_ the memory carried. If a check covers only part of a memory (the `remainder` in its `coding:guardrail` Output), keep a slimmed memory for the remainder; only remove the part the check now enforces.
4. Log every file written and every memory pruned (path + which cluster/artifact subsumed it).
5. Never prune `user`/identity memories. Treat `merge` across projects carefully — the canonical memory lives in one project; note the others are gone.

## Subagent orchestration

Two kinds of subagent:

- **`memory-analyst`** (read-only, `~/.claude/agents/memory-analyst.md`) — does the data collection (clustering and insight). Spawned once PER PROMPT VARIANT (below), in parallel, single message.
- **Drafting** subagents (general-purpose, can write) — one per actionable cluster in Mode A step 3: body-fetch → verify → draft artifact → subsumed-list. The cluster is the unit of work; keeps the main context clean.

You (the orchestrator) merge the analysts' structured returns. For a large corpus, cap the first pass at the highest-confidence clusters and report what was deferred.

## Prompt-variance fan-out (collect proper data)

A single prompt has blind spots. For each data-collection step, spawn ONE `memory-analyst` per variant below, in parallel, then MERGE: union findings, dedupe by member slug, reconcile conflicting tags. Add variants for more coverage; report which ran and what each contributed.

**Clustering variants (Mode A step 2)** — each runs over the compact `export` dump:

- _Mechanism_ — paste `coding:guardrail`'s `## The test`, then: "Group memories whose rule passes the test vs memories whose rule does not. Tag the passing clusters `guardrail`, and quote the violation a machine would see."
- _Topic/domain_ — "Group by domain (testing, git, UI, infra, data, prompts…). A domain with 3+ procedural memories is a `skill` candidate."
- _Duplication_ — "Find sets stating the SAME rule, especially across projects. Tag `merge`; name the canonical one."
- _Obsolescence_ — "Find memories naming a specific file/flag/API/version (drift-prone) or superseded by a newer one. Tag `obsolete` (to be code-verified)."

**Insight variants (Mode B)**:

- _Process_ — "How does the user prefer work conducted — planning, questions, communication, decisions?"
- _Frictions_ — "What does the user correct or push back on repeatedly — anti-patterns, pet peeves, mistakes I keep making?"
- _Stack_ — "What tech / tools / libraries / testing styles does the user prefer vs reject?"
- _Identity / constraints_ — "Hard constraints + identity — role, expertise, personal (schedule, diet), non-negotiables."
- For "would tool X help": also run — "what frictions would X remove?", "what does the user already do that overlaps X?", "what would the user dislike about X given their preferences?"

**Merge rule:** a memory surfacing under multiple lenses is signal — reconcile it (a duplicate that is also a `guardrail` → prefer the guardrail, note the duplication). Triangulate insight findings; flag where variants disagree rather than averaging them away.

## Insight mode — where the signals live

- `feedback` memories = how the user wants work done → working style, corrections, anti-patterns, recurring frictions.
- `user` memories = identity, expertise, preferences, constraints (diet, schedule, role).
- `project` memories = what they're building and why.
- For "would tool X help": recall the friction memories, map them to what the tool removes, and answer with the specific memories as evidence (cite `project/file`). Honest fit assessment — say when it wouldn't help.
