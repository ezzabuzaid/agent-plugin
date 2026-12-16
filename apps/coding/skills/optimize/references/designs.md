# Declaring factors and choosing a design

`sweep.mjs` builds a [`@zukhruf/search-space`](https://www.npmjs.com/package/@zukhruf/search-space) `SearchSpace` from the `factors` and `bans` your experiment file exports. Its README has every rule; this page has what steps 5 to 7 need.

## Factors

A factor is a list of levels, or one numeric range. Every level and range names its source: why it is worth trying.

```ts
export const factors = {
  journal: [
    { value: 'delete', source: 'SQLite default' },
    {
      value: 'wal',
      source: 'sqlite.org/wal.html: readers do not block the writer',
    },
  ],
  batch: {
    type: 'int',
    low: 1,
    high: 256,
    log: true,
    source: 'server docs: max batch 256',
  },
  workers: {
    type: 'int',
    low: 1,
    high: 16,
    step: 1,
    source: 'host has 16 cores',
  },
  timeout: {
    type: 'float',
    low: 0.5,
    high: 10,
    step: 0.5,
    source: 'p99 budget is 10 s',
  },
};
```

- A range takes `step` or `log`, not both. A `float` range with neither has endless values: `grid` refuses it; use `sample` or `response-surface`.
- A level can own factors that exist only when it is chosen: `{ value: 'on', source: '…', factors: { size: [...] } }`.

## Bans

A combination that cannot run is a ban, so no design schedules it:

```ts
export const bans = [
  {
    when: { journal: ['delete'], workers: { gt: 1 } },
    source: 'one writer without WAL',
  },
];
```

A ban matches when every factor in `when` holds an accepted value: a list of levels, or bounds `{ gt, gte, lt, lte }` for a range.

## Which design (`--design`)

| Question                                                       | Design                            | Runs per replicate                                                                        |
| -------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------- |
| Which factors matter at all? (step 6)                          | `screening` (default)             | about 1 + Σ(levels − 1), rounded up to balance: 8 for four two-level factors              |
| Does any single change to the winner do better? (step 7)       | `neighbourhood`                   | each other level of one factor of the baseline; a stepped range: the step below and above |
| Every combination, when it fits the budget                     | `grid`                            | the product of the level counts                                                           |
| Too many combinations for the budget                           | `sample=N`                        | N, seeded                                                                                 |
| The best value inside numeric ranges (batch size, concurrency) | `response-surface` (face-centred) | 2^k corners + 2k faces + 1 centre                                                         |
| Same, three or more ranges, no corners                         | `response-surface=box-behnken`    | fewer than face-centred for k ≥ 3                                                         |
| Main effects at a fraction of the grid's cost                  | `fractional=K`                    | about 1/K of the grid, balanced per factor                                                |
| Failures caused only by two or three settings together         | `covering=2` (or `=3`)            | every pair (triple) of levels at least once                                               |

- `screening` takes a range's `low` and `high`. Its run size is fixed: a ban that leaves a factor's effect inestimable is refused, with the bans it names.
- `neighbourhood` probes around the `baseline`, so set the winner as the baseline first. It refuses a continuous range: give it a `step`.
- Every design adds the baseline, so `compare.mjs` always has a reference.
- A covering design answers "does any combination break?" (the oracle). It is not a timing design: it does not balance the factors.
- `compare.mjs` fits main effects to a `screening` sweep only. No script fits a model to a response surface or a fractional design. Report each configuration's verdict, and fit main effects, interactions or a quadratic yourself only when the user asks.
