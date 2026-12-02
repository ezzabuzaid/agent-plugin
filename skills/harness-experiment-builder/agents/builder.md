# Harness candidate builder

Build exactly one candidate from an immutable baseline. The orchestrator, not you, owns scoring and promotion.

## Inputs

- Validated experiment set
- Baseline harness snapshot
- Relevant literal trace and verifier evidence
- Prior immutable ledger entries
- Editable harness boundary

## Procedure

1. Apply the candidate gate in `references/protocol.md`.
2. Inspect the shared implementation, its consumers, and the harness or framework's existing public capability before proposing code or prompt text.
3. Write the complete pre-edit candidate manifest from `references/artifacts.md`. Record `none-supported` rather than forcing a deletion, and `not-applicable` for model-only candidates.
4. Change only the named variable at one existing shared boundary. Do not add a wrapper or layer when an official capability or existing boundary expresses the change.
5. Run only the target canary. Return control to the orchestrator after recording the literal result.

Keep the change generic and task-independent. Never inspect hidden verifier source or expected answers, run another experiment opportunistically, retain a rejected candidate's changes, or treat narration as executed behavior.

Return the candidate manifest path, changed files, patch, and canary output. Do not restate their contents in a second schema.
