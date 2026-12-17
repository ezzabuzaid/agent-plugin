// A quality experiment for `node scripts/dist/sweep.mjs quality-experiment.ts`:
// copy this file beside the code under test, point the type import at this
// skill's scripts/experiment.ts, and replace the cases, the system and the
// factors. Node erases `import type`, so the file runs with no package
// installed.
import type {
  Baseline,
  DecisionRule,
  Factors,
  Measures,
  QualityMeasure,
  Split,
} from '../scripts/experiment.ts';

// Each level names its source: why it is worth a run.
export const factors = {
  topK: [
    { value: 1, source: 'today: the first hit only' },
    { value: 3, source: 'the answers cite up to three documents' },
  ],
  lowercase: [
    { value: false, source: 'today' },
    { value: true, source: 'queries are typed in any case' },
  ],
} as const satisfies Factors;

// The configuration of today; every variant is compared with it.
export const baseline: Baseline<typeof factors> = {
  topK: 1,
  lowercase: false,
};

// Each measure and its direction. The rule below names every one of them.
export const measures = [
  { name: 'recall', higherIsBetter: true },
  { name: 'hits', higherIsBetter: false },
] as const satisfies Measures<string>;

type Measure = (typeof measures)[number]['name'];

// The decision, fixed before any score: the sweep stores it and refuses a
// later run whose rule differs. A variant ships when a success measure is
// better beyond chance, no guardrail is worse than its margin and no success
// measure is worse. `margin` is { absolute } in the measure's units, or
// { relative }, a share of the baseline's mean. `secondaries` are reported only.
export const rule: DecisionRule<Measure> = {
  success: ['recall'],
  guardrails: [{ measure: 'hits', margin: { absolute: 2 } }],
  secondaries: [],
};

// The labelled cases: the labels are the oracle each run is scored against.
const documents = [
  'Node reads TypeScript by stripping its types',
  'SQLite keeps a database in one file',
  'A paired test compares two systems case by case',
  'node --test runs the tests of a project',
];
const cases = [
  { id: 'strip-types', query: 'typescript', relevant: [0] },
  { id: 'one-file', query: 'database', relevant: [1] },
  { id: 'paired', query: 'paired', relevant: [2] },
  { id: 'test-runner', query: 'node', relevant: [0, 3] },
  { id: 'sqlite', query: 'sqlite', relevant: [1] },
] as const;

// The cases held out of the choice, picked before any score: compare decides
// on the others (dev), and `compare --test` scores these once, for the dev
// winner and the runner-up; then they are spent. A design of three or more
// configurations needs a split; two under a rule fixed in advance need none.
export const split: Split<(typeof cases)[number]['id']> = {
  test: ['sqlite'],
};

// Runs the system once with these values and scores each case:
// { [measure]: { [case id]: score } }, the same cases in every configuration.
// A smoke run (`sweep --smoke`) may score a few cases only.
export const measure: QualityMeasure<typeof factors, Measure> = async (
  values,
  _signal,
  { smoke },
) => {
  const recall: Record<string, number> = {};
  const hits: Record<string, number> = {};
  for (const { id, query, relevant } of smoke ? cases.slice(0, 2) : cases) {
    const text = (line: string) =>
      values.lowercase ? line.toLowerCase() : line;
    const found = documents
      .flatMap((document, at) =>
        text(document).includes(text(query)) ? [at] : [],
      )
      .slice(0, values.topK);
    recall[id] =
      relevant.filter((at) => found.includes(at)).length / relevant.length;
    hits[id] = found.length;
  }
  return { recall, hits };
};
