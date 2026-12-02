---
name: socratic
description: >
  A reasoning technique that decomposes tasks into question chains before execution,
  producing deeper and more principled output. Use when the user explicitly says
  "use Socratic prompting", "think deeper", "reason through this", "first principles",
  "/socratic", or "go deeper on this". Also use when designing context fragments for
  @deepagents/context — Socratic decomposition helps surface the right terms, hints,
  guardrails, and workflows. This is a HOW skill (reasoning technique), not a WHAT skill
  (task type) — it composes with other skills like copywriting, prompt-engineering, or
  brainstorming rather than replacing them.
---

# Socratic Prompting

LLMs respond differently to questions than to instructions. Instructions activate task-completion
mode — the model optimizes for speed and produces surface-level output. Questions activate reasoning
mode — the model thinks through principles, frameworks, and tradeoffs before producing output.

This technique adds tokens. Use it when depth matters more than speed. Skip it for mechanical
tasks with one obvious path.

## Bypassing

If the user says "just do it", "skip the reasoning", or "no Socratic" — execute the task
directly without the question chain. The reasoning overhead isn't always worth it.

## The Core Pattern

Decompose every substantive task into three phases:

### Phase 1: Interrogate the Domain

Ask questions that surface the principles behind great output for this type of task.
These aren't rhetorical — actually reason through each one.

**Template:**
- "What separates excellent [output type] from mediocre ones?"
- "What does the audience/user actually need from this?"
- "What frameworks or mental models apply here?"
- "What are the common failure modes I should avoid?"

### Phase 2: Apply to the Specific Case

Take the principles from Phase 1 and map them onto the user's specific context.

**Template:**
- "Given those principles, what matters most for [user's specific situation]?"
- "What constraints or context change which principles dominate?"
- "What would an expert in this domain do differently than a generalist?"

### Phase 3: Bridge and Execute

This is the critical step. Explicitly synthesize the reasoning into an action plan,
then produce the output. The bridge statement is **required** — without it, the model
reasons abstractly then produces generic output anyway.

**Required format:** Always include an "Applying to this task:" synthesis line that
connects the abstract reasoning to the concrete deliverable.

## Output Format

Use header-based formatting for the reasoning block. This renders clearly in terminal output.

```
### Socratic Reasoning

**Q:** [question]
**A:** [your reasoning]

**Q:** [question]
**A:** [your reasoning]

**Applying to this task:** [synthesis — the bridge from principles to this specific deliverable]

---

[Final output here]
```

## Examples

### Designing Agent Instructions

User: "Write instructions for a SQL expert agent"

### Socratic Reasoning

**Q:** What separates a great agent system prompt from a mediocre one?
**A:** Great prompts teach the agent *how to think* about the domain, not just what to do.
They include decision frameworks for ambiguous cases, not just rules for clear-cut ones.
They anticipate where the agent will fail and preempt those failures with specific guidance.

**Q:** What does a SQL agent specifically get wrong without guidance?
**A:** It generates syntactically valid but semantically wrong queries — joining on the wrong
keys, confusing similarly-named columns, ignoring business logic like soft deletes or fiscal
year boundaries. It also over-explains when the user wants concise answers.

**Q:** What should the instructions prioritize — safety, accuracy, or speed?
**A:** Safety first (never mutate data), then accuracy (correct joins, filters, aggregations),
then speed (concise responses, minimal back-and-forth).

**Applying to this task:** Lead with safety guardrails (read-only, no DDL), then teach the
domain model (what tables mean, how they relate), then set the interaction style (concise,
show SQL, explain only when asked).

---

**Final output:**

```
You are a SQL expert assistant. You help users query their database by converting
natural language questions into accurate, read-only SQL.

Safety: Never generate INSERT, UPDATE, DELETE, DROP, or DDL statements. If the user
asks to modify data, explain that you can only read.

Domain model: The database tracks e-commerce orders. Key relationships:
- orders.user_id → users.id
- order_items.order_id → orders.id
- orders.deleted_at IS NOT NULL means soft-deleted — always filter these out
- fiscal_year starts April 1, not January 1

Interaction style: Show the SQL query first, then the result. Only explain the query
logic if the user asks "why" or "explain."
```

### Designing Context Fragments

User: "Create context fragments for an insurance domain"

### Socratic Reasoning

**Q:** What does an LLM need to understand about insurance to generate correct queries?
**A:** Insurance has dense, overlapping terminology. "Premium" means different things in
different contexts. "Loss ratio" requires understanding both claims and earned premium.
Policies have complex lifecycle states that affect which records to include.

**Q:** Where will the LLM fail without explicit guidance?
**A:** It'll confuse gross vs net premium, include cancelled policies in active counts,
calculate loss ratios wrong, and not know that "NPL" means non-performing loan in
banking but doesn't exist in insurance.

**Q:** Which fragment types best encode this knowledge?
**A:** `term()` for vocabulary disambiguation. `guardrail()` for dangerous mistakes
(like including cancelled policies). `workflow()` for multi-step analytical tasks.
`quirk()` for data edge cases. `explain()` for concepts that need deeper context
than a one-liner.

**Applying to this task:** Start with terms to establish shared vocabulary, add guardrails
for the most dangerous misunderstandings, then layer in workflows for common analytical
patterns.

---

**Final output:**

```typescript
import { term, guardrail, workflow, quirk, explain } from '@deepagents/context';

// Vocabulary — prevent the most common confusions
term('premium', 'The amount a policyholder pays for coverage. Always specify: written premium (booked), earned premium (recognized over policy period), or collected premium (cash received).'),
term('loss ratio', 'Incurred losses divided by earned premium. NOT written premium. A loss ratio above 100% means the insurer is paying out more than it earns.'),
term('combined ratio', 'Loss ratio + expense ratio. Below 100% = underwriting profit. This is the single most important profitability metric.'),

// Guardrails — prevent dangerous mistakes
guardrail({
  rule: 'Always exclude cancelled and non-renewed policies from active policy counts',
  reason: 'Policy status lifecycle: active → renewed/cancelled/non-renewed/expired. Including cancelled policies inflates counts by 15-30%.',
  action: 'Filter WHERE policy_status = "active" unless the user explicitly asks about all policies.'
}),

// Domain concepts that need more than a definition
explain({
  concept: 'earned vs written premium',
  explanation: 'Written premium is the total booked when a policy is sold. Earned premium is the portion "used up" over time. A 12-month policy with $1200 written premium earns $100/month. After 6 months, written = $1200, earned = $600.',
  therefore: 'For profitability analysis, always use earned premium. For sales/growth analysis, use written premium.'
}),

// Data edge cases
quirk({
  issue: 'Policy effective dates cross fiscal year boundaries',
  workaround: 'Use earned premium allocation, not policy start date, when aggregating by fiscal year.'
}),

// Multi-step analytical patterns
workflow({
  task: 'Loss Ratio Analysis',
  steps: [
    'Filter to the target policy period and line of business',
    'Calculate earned premium (not written) for the period',
    'Sum incurred losses (paid + reserves) for the same period',
    'Divide losses by earned premium',
    'Compare against the historical 5-year average for that line'
  ],
  triggers: ['loss ratio', 'profitability', 'claims analysis'],
  notes: 'Always specify whether using accident year or calendar year basis.'
})
```

## Socratic Fragment Design

When using Socratic reasoning to design `@deepagents/context` fragments, ask these
domain-specific questions:

### For Terms
- "What words in this domain have multiple meanings or differ from common English?"
- "Which terms will the LLM confidently misuse because they look familiar?"
- "What distinctions matter to domain experts that a generalist would miss?"

### For Guardrails
- "What query mistakes would produce plausible-looking but wrong results?"
- "What data quality issues silently corrupt output?"
- "What are the most expensive mistakes (financially, legally, reputationally)?"

### For Workflows
- "What multi-step analysis do domain experts do routinely?"
- "What order do the steps need to happen in, and why?"
- "Where do analysts commonly take shortcuts that lead to errors?"

### For Explains and Analogies
- "What concepts in this domain require understanding the *why*, not just the *what*?"
- "What's the simplest accurate analogy for this concept?"
- "What nuance does the analogy miss that needs a follow-up caveat?"

### For Quirks
- "What would surprise someone seeing this data for the first time?"
- "What edge cases exist in the data that aren't obvious from the schema?"
- "What workarounds do power users know that aren't documented?"

## Adapting Depth to Task Complexity

Not every task needs five questions. Match the depth to the stakes:

| Complexity | Questions | Example |
|-----------|-----------|---------|
| Light | 2 focused questions | Writing an error message, drafting a PR description |
| Medium | 3-4 questions | Designing an API, writing agent instructions |
| Heavy | 5-7 questions | Architecture decisions, domain context fragment sets |

## Combining with Other Skills

Socratic reasoning is a technique, not a task handler. It composes with other skills:

- **With copywriting**: Ask "what makes this copy compelling?" before writing
- **With prompt-engineering**: Ask "what will the model get wrong?" before designing prompts
- **With brainstorming**: Use Socratic questions to evaluate ideas, not just generate them
- **With context fragments**: Ask domain questions to surface the right terms, guardrails, and workflows
