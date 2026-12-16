# Experiment artifacts

## Run layout

Keep each search immutable and self-contained:

```text
runs/harness-experiments/<run-id>/
├── experiment-set.json
├── baseline/
│   ├── harness/
│   ├── result.json
│   └── trace.json
├── candidates/<candidate-id>/
│   ├── manifest.json
│   ├── harness/
│   ├── patch.diff
│   ├── result.json
│   └── trace.json
├── ledger.jsonl
└── winner.json
```

Reuse an existing experiment archive when it preserves the same evidence.

## Experiment set

Start from `assets/experiment-set.template.json`. Fill every placeholder from the baseline, provider capabilities, or an explicit budget; the template intentionally supplies no guessed defaults.

Required fields:

- `version`: schema version, currently `1`.
- `target`: task and baseline identifiers, classified failure stage, locked objective, and observable target outcome.
- `controls`: unrelated tasks that passed under the baseline.
- `budget`: candidate count, pass repeats, and per-candidate token/runtime ceilings.
- `modelPolicy`: declares the executor as the only variable model and pins the completion reviewer to `gpt-5.6-sol`.
- `modelLadder`: provider-supported executor models ordered cheapest to strongest, with supported effort levels.
- `experiments`: the nine protocol experiment IDs in order; disabled stages remain explicit.
- `combination`: gate and initial combination size.

Validate before running:

```bash
node <this skill's folder>/scripts/validate-experiment-set.mjs <experiment-set.json>   # SKILL.md names the folder as ${CLAUDE_SKILL_DIR}
```

## Candidate manifest

Write the following contract before editing. Evidence is literal trace or verifier evidence, not an agent's interpretation of it.

```json
{
  "candidateId": "prompt-remove-verification-reminder",
  "parent": "baseline",
  "experimentId": "prompt-removal-first",
  "objective": "Produce the correct artifact and pass its verifier checks.",
  "failureStage": "verification",
  "evidence": ["trace event or verifier result"],
  "removalCandidate": {
    "status": "remove",
    "target": "one verification reminder",
    "reason": "trace evidence linking it to redundant checks"
  },
  "changedBoundary": {
    "location": "path/to/shared-harness.ts#systemPrompt",
    "consumers": ["executor creation path"]
  },
  "hypothesis": "Removing the repeated reminder will stop the redundant check without weakening verification.",
  "change": "Remove one reminder.",
  "definitionOfHelp": {
    "expectedBehavior": "The executor performs one discriminating verification.",
    "targetOutcome": "All target verifier checks pass.",
    "controls": ["unrelated-control"],
    "maxTokens": 10000,
    "maxDurationMs": 600000,
    "taskIndependentBecause": "The reminder is shared and the behavior is not benchmark-specific."
  },
  "comparisonPlan": {
    "targetCanary": "exact target command",
    "discriminatingChecks": ["a wrong artifact fails this check"],
    "repeatWhenAmbiguous": true,
    "controlsAfterExpectedBehavior": ["exact control command"]
  },
  "model": "provider/model-id",
  "effort": "supported-effort"
}
```

Use `retain`, `none-supported`, or `not-applicable` instead of `remove` when appropriate. Model-only candidates use `not-applicable` for `removalCandidate` and `model` for `changedBoundary.location`.

After execution, add the observed behavior, target result, controls actually run, cost, and one decision: `keep-canary`, `promote`, `reject`, or `infrastructure-rerun`. A canary pass is not promotion.

## Ledger and winner

Append each completed candidate manifest as one JSON object per line in `ledger.jsonl`. Never rewrite failed evidence. Combination search receives only the immutable baseline and ledger.

Write `winner.json` only after repeated target runs and unrelated controls pass. Point to the promoted candidate and state why no cheaper model or smaller harness remains.

## Status report

Return:

```markdown
## Harness experiment status

**Verdict:** <continue, reject, promote, or blocked>
**Target and objective:** <task plus unchanged objective>
**Baseline and failure stage:** <result, classification, and literal evidence>
**Removal candidate:** <remove, retain, none-supported, or not-applicable; include why>
**One-boundary change:** <experiment, location, consumers, and single delta>
**Definition of help:** <expected behavior, target outcome, controls, cost ceiling, task-independent rationale>
**Comparison:** <canary, discriminating evidence, repetitions, controls, actual cost>

### Ledger

| Experiment | Model/effort | Change | Target | Controls | Cost | Decision |
| ---------- | ------------ | ------ | ------ | -------- | ---- | -------- |

### Unproven or unresolved

- <anything not established by execution>

### Next action

<next single experiment, minimization, combination, promotion, or stop>
```
