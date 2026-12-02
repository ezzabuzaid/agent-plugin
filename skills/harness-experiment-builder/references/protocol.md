# Harness experiment protocol

## Candidate gate

Apply this gate before every candidate. For model-only candidates, record removal and code-boundary fields as `not-applicable`; every other field remains required.

1. **Classify the failure.** Choose `task-understanding`, `exploration`, `implementation`, `verification`, or `infrastructure`, and cite literal trace or verifier evidence. Separate causal failures from recovered or irrelevant failures.
2. **Lock the objective.** State the target outcome before optimizing. A correctness failure cannot justify an efficiency-only experiment. Cost becomes an objective only after correctness is established and must not weaken it.
3. **Enumerate removal candidates.** Inspect the implicated prompt, tool, gate, abstraction, and framework capability. Search public exports, configuration, runtime hooks, and environment/debug hooks before owning a wrapper or workaround. Remove only a candidate shown by evidence to be causal; `none-supported` is a valid result.
4. **Choose one existing shared boundary.** Locate its implementation and all consumers, including config keys, literal strings, scripts, and dynamic paths. Change exactly one variable there. Add a new layer only when the existing harness and framework boundaries cannot express the change.
5. **Define help before editing.** Record the expected behavior change, target outcome, previously passing unrelated controls, token/runtime ceiling, task-independent rationale, and a discriminating check that a wrong solution could fail.
6. **Compare in order.** Run the target canary first. Judge commands, outputs, artifacts, and decisions—not plans or claims. If the intended behavior does not change, reject without spending controls. Repeat ambiguous outcomes. Run controls only after the intended behavior changes, then keep or revert the candidate.

A changed failure is not an improvement. Classify the new failure independently. Revert rejected candidates and never let their changes leak into later trials.

## Experiment order

### 0. Establish the baseline

Run the current harness unchanged. Record verifier checks, runtime exceptions, executor/reviewer/persistence outcomes, model and effort, tokens, tool calls, duration, and the harness snapshot.

If execution was abnormal, stabilize it and repeat the unchanged baseline. Do not interpret infrastructure failure as evidence about prompts, models, planning, or subagents.

### 1. Repair causal tool and harness failures

Walk tool calls, provider calls, limits, and harness gates in trace order. Mark each failure `causal`, `recovered`, or `irrelevant`. Repair only the first causal failure at the shared boundary that owns it, preferring an official framework capability or deletion over new glue.

Rerun with the same model, effort, prompt, context, and task. Record harmless failures without optimizing them.

### 2. Move up the model ladder

Hold the harness and effort policy constant. Keep the completion reviewer fixed at `gpt-5.6-sol`; try one higher executor model per candidate until one succeeds or the configured ladder is exhausted.

A success establishes a capability ceiling, not the winner. Continue to step 4. If every model fails, continue to prompt work.

### 3. Engineer the system prompt removal-first

Run one prompt delta per candidate:

1. Remove one trace-implicated instruction, fragment, reminder, or gate.
2. If no removal is supported or deletion is insufficient, add one generic instruction aimed at the classified failure stage.

Judge executed behavior and verifier results, not whether the executor repeats the wording. Revert rejected deltas.

### 4. Minimize the winning model

After any pass, move the executor down one model level at that level's highest supported reasoning effort. Keep the completion reviewer fixed at `gpt-5.6-sol` and the winning harness unchanged.

Continue until a level fails. At that tier, retry removal-first prompt work when trace evidence supports it, then proceed through steps 5–9. Optimize for the least expensive reliable model and harness without changing the correctness objective.

### 5. Add context engineering

Create a distinct pre-execution phase that finds task-relevant context, records provenance and unresolved assumptions, and produces a context or plan artifact for the executor.

Adding “find context and make a plan” to the system prompt is prompt engineering, not this experiment. Keep retrieval and supplied context independently observable.

### 6. Add specialized executor subagents

Let the executor spawn specialists with narrow objectives and distinct system prompts. Specialists perform bounded work and return results through the normal tool boundary.

Test this independently from advisor and adversarial-review experiments.

### 7. Add an advisor

Expose an on-demand advisor for intricate decisions. It returns analysis and alternatives but never silently executes or owns the task. Record whether consultation happened and changed the failing behavior.

### 8. Add a fresh verification turn

After the main run finishes, preserve the conversation and sandbox. Send a new user message asking the executor to run and verify its work against the success criteria and repair failures before answering.

Do not fold this into the system prompt; the separate turn boundary is the experiment.

### 9. Add adversarial review

Run a read-only critic after execution, preferably on a model distinct from the executor. Give it the task, transcript, artifacts, and executed evidence.

The critic returns concrete findings and observable acceptance criteria. Send those to the original executor in a fresh turn. Record critic-only review separately from critic-guided repair.

## Combination search

Enter only after every applicable single experiment fails.

1. Give the builder the immutable ledger.
2. Start with two components that address distinct observed failures.
3. State the causal interaction hypothesis before running.
4. Apply the combination from the same baseline.
5. Reject opaque “enable everything” candidates.
6. Expand beyond pairs only when pair results expose a specific missing interaction.

## Promotion

Treat the first target pass as a canary. Promote only when:

- The target succeeds repeatedly enough to address model variance.
- Previously passing controls from unrelated categories remain green.
- The verifier reward and individual discriminating checks pass.
- Provider/runtime, reviewer, and persistence outcomes are healthy.
- Token, tool-call, and runtime cost remain within the declared ceiling.
- No smaller passing harness or lower passing model remains untested.

Choose the Pareto-minimal candidate across correctness, model cost, tokens, tool calls, and duration. Preserve rejected candidates as evidence without merging them into the live harness.
