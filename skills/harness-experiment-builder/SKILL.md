---
name: harness-experiment-builder
description: Systematically build and minimize an agent harness from failed benchmark or eval runs using an ordered experiment ladder, causal trace evidence, model scaling, removal-first prompt work, context engineering, subagents, verification turns, adversarial review, and evidence-backed combinations. Use whenever the user asks to improve, evolve, synthesize, auto-tune, or build a harness from agent failures, or mentions a meta-harness, experiment set, model ladder, DeepAgents evals, combining harness experiments, or finding the cheapest model that still succeeds.
---

# Harness Experiment Builder

Build the smallest robust harness that fixes the target failure without regressing unrelated tasks. Treat harness construction as controlled search, not prompt accumulation.

Keep three roles separate:

- **Builder:** defines and applies one candidate outside the task run.
- **Executor:** solves the benchmark task with that candidate.
- **Verifier:** supplies the authoritative outcome. Reviewers advise but never override it.

Keep the completion reviewer pinned to `gpt-5.6-sol` for every candidate. The model ladder varies only the executor; the authoritative verifier remains deterministic and model-independent.

## Load the scaffold

Read both references before starting:

- `references/protocol.md` owns the candidate gate, experiment order, combinations, and promotion rules.
- `references/artifacts.md` owns the experiment-set, candidate, ledger, and report formats.

Read only the role prompt needed for the current experiment:

- `agents/builder.md` before applying any candidate.
- `agents/advisor.md` only for the advisor experiment.
- `agents/critic.md` only for adversarial review.

Start from `assets/experiment-set.template.json`. Fill every placeholder with observed or provider-supported values, then validate it:

```bash
node .agents/skills/harness-experiment-builder/scripts/validate-experiment-set.mjs <experiment-set.json>
```

## Run the search

1. Archive and run the current harness unchanged.
2. Collect literal evidence with `trace-diagnosis` for one trial or `batch-diagnosis` for a job. Apply the protocol's candidate gate before every experiment; it includes the full removal-first failure-harvest discipline.
3. Repair abnormal infrastructure, provider, executor, or verifier execution and rerun unchanged before testing capabilities.
4. Validate the experiment set, then run each applicable single experiment in protocol order from the same baseline. Revert every rejected candidate.
5. After a pass, minimize the model and harness before promotion.
6. Try evidence-backed combinations only after all applicable single experiments fail.
7. Promote only after repeated target success, unrelated controls, healthy runtime boundaries, and acceptable cost.

An intermediate status report is not a stop condition. Continue automatically to the next applicable experiment until a candidate is promoted, the validated experiment set is exhausted, the user asks to pause, or execution is genuinely blocked.

Use the smallest available auxiliary model for builder, diagnostic, advisor, and critic roles: OpenAI Terra or Claude Sonnet 5 by default. Use a larger auxiliary model only when the ledger records a concrete capability gap. The fixed Sol completion reviewer is the exception; only the executor model varies under test.

Never expose hidden verifier implementation or expected answers to the builder or executor. Keep observations, hypotheses, executed results, and promotion decisions distinct.

Return the status report defined in `references/artifacts.md`.
