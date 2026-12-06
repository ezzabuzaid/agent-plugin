---
name: codex-anatomy
description: Lecture-format answers about Codex internals, grounded in the actual installed source — CLI binary, plugin cache, Agent SDK, and settings. Dispatches to dedicated per-surface subagents (cli-anatomist, plugin-anatomist, sdk-anatomist, settings-anatomist) in parallel for multi-surface questions, then synthesizes their findings into What I checked / What the code shows / What it means / Where docs differ. Use when you want the implementation truth, not a doc paraphrase. Requires the four anatomist subagents to be registered at ~/.codex/agents/; the canonical local agent definitions live in this skill's agents/*.toml files.
---

# codex-anatomy

Teach Codex internals by reading what's actually on disk. Treat the binary and plugin source as the source of truth; treat docs and prior summaries as hypotheses to verify.

## Local layout

This skill owns the four anatomist agent definitions in `agents/*.toml`. Keep those files as the canonical source. Runtime registration under `~/.codex/agents/*.toml` should point back to these files as symlinks or installed copies; edit the skill-local files first.

## Workflow

### 1. Identify surfaces

Map the user's question to one or more of these surfaces:

| Surface | Subagent | Lives at |
|---|---|---|
| CLI binary internals (hooks, slash commands, MCP, render pipeline, tool execution) | `cli-anatomist` | the native binary behind the `codex` on PATH (through any wrapper or the npm launcher) |
| Plugin behavior (commands, agents, hooks, skills bundled inside a plugin) | `plugin-anatomist` | `~/.codex/plugins/cache/<source>/<plugin>/<ver>/` |
| Agent SDK (Python API + bundled binary) | `sdk-anatomist` | the package that `python3` or `uv tool dir` finds; may be absent |
| Settings schema and user-configured values | `settings-anatomist` | binary + `~/.codex/settings.json` + project equivalents |

If the question fits cleanly into one surface, one subagent is enough. If it spans surfaces (e.g., "is hook behavior the same in the CLI and the SDK?"), fan out.

### 2. Spawn subagents in parallel

When multiple surfaces are involved, fire all the relevant subagents in parallel so they execute concurrently. In Codex multi-agent tools, use `agent_type: <name>` to target each anatomist.

Each subagent prompt should include:

- The user's original question, verbatim.
- The specific scope to investigate (so the subagent doesn't drift into adjacent surfaces).
- An explicit ask to return verbatim excerpts plus a brief interpretation.

The subagents are read-only inspectors — they have `tools: Bash, Read, Grep, Glob` only — so they cannot accidentally modify state.

#### Shared cache convention

Subagents that inspect binaries (CLI, SDK bundled) write their `strings` extract to a versioned `/tmp/` file and re-grep it instead of re-running `strings`:

- `/tmp/codex-anatomy-cli-<version>.strings` — for the standalone CLI binary.
- `/tmp/codex-anatomy-sdk-<version>.strings` — for the SDK's bundled binary.

When fanning out to multiple anatomists that touch the same surface, the second agent's `[ -f "$DUMP" ] || strings ...` short-circuits to a no-op. This avoids burning multi-MB extraction repeatedly within one synthesis.

### 3. Synthesize in lecture format

Combine the subagent findings into this exact four-section structure. Be specific in each section; do not pad.

- **What I checked** — absolute paths and version numbers; search terms used. One line per surface inspected.
- **What the code shows** — 3–4 verbatim excerpts (cap at 7), each with a one-line annotation: `[schema]`, `[consumer]`, `[render path]`, `[command definition]`, `[manifest]`, etc. Quote enough surrounding context to make the branch or call site clear; no more.
- **What it means** — plain-language explanation of the mechanism. Use a timeline diagram, sequence list, or table when ordering, channels, or layering matter. The goal is for the user to walk away understanding *why* the code is structured that way, not just *what* it says.
- **Where docs differ** — divergence between implementation and the published docs or the user's prior assumption. If they match, say "no divergence found". If they diverge, name the doc URL and the specific claim that is now contradicted.

End with a one-line teaching takeaway when there's a non-obvious lesson.

## Pitfalls to teach

- **Negative claims need stronger evidence.** "X cannot do Y" requires searching variations of the feature name and related schema fields before concluding absence. Positive claims need only one excerpt; absence is harder to prove.
- **Docs lag the binary.** When a doc-paraphrasing source contradicts the binary, trust the binary. Note the divergence; don't paper over it.
- **Minified names are not symbols.** In the JS bundle, single-letter names are minifier-assigned parameters. Anchor searches on string literals, schema names, and type tags — never on `H` or `_` or `q`.
- **Version drift.** Resolve the binary behind `command -v codex` and the SDK path fresh each session (each anatomist's step 1 does it the same way on macOS and Linux); record versions in "What I checked".
- **Subagent scope discipline.** A subagent asked about hooks should not start exploring unrelated surfaces. Give each one a clear, narrow scope.

## Example

User: "Can a PostToolUse hook actually mutate the tool result the model sees?"

Surfaces implicated: CLI binary only.

Spawn `cli-anatomist` with the question and scope ("hook payload schema and the consumer that handles `hookSpecificOutput`"). The subagent returns:

- Binary: the resolved path and version, e.g. `…/codex/vendor/<target>/codex/codex 0.172.0`.
- Schema excerpt:

  ```js
  v.object({
    hookEventName: v.literal("PostToolUse"),
    additionalContext: v.string().optional(),
    updatedToolOutput: v.unknown().optional()
      .describe("Replaces the tool output before it is sent to the model"),
  })
  ```

- Consumer excerpt (the for-await loop that drains the PostToolUse hook iterator and applies replacements):

  ```js
  for await (let u of <hookIter>(...))
    if ("updatedToolOutput" in u && <tool>.outputSchema?.safeParse(u.updatedToolOutput)?.success !== false)
      <toolResult>.data = u.updatedToolOutput;
  ```

  (Function and binding names are minified and rotate across builds — the *for-await + property check + assignment* shape is what's stable, not the identifiers.)

- Interpretation: hooks fully replace tool output via `updatedToolOutput`; replacement is schema-validated against the tool's `outputSchema`; failures fall back to original output and emit `hook_error_during_execution`.
- Divergence: the published hooks docs page does not surface `updatedToolOutput`.

Synthesize into the four-section lecture format and present to the user. Takeaway: "doc paraphrases lag the binary; verify capability questions against source."
