/**
 * score.ts — scores every run file, chooses on dev, tests the choice once, and writes the report.
 *
 *   npx nx run memory-curator:eval-score
 *
 * nDCG@10 is the main score (MTEB's main_score), its gain the TREC DL grade (0–3). MRR@10 and
 * Recall@10 count a memory as relevant at grade 2 or more (TREC DL's passage binarization). A
 * query with no memory graded 1 or more drops out. MTEB 2.26.28's _filter_queries_without_positives
 * drops a query whose qrels are empty, which is the same only for qrels that hold positives alone;
 * these qrels also hold grade 0. The decision rule (Ezz, 2026-12-04): the best configuration on
 * the dev queries is compared on the test queries, once, with recall as it ships and with the
 * runner-up, by a paired permutation test (the interval from a paired bootstrap); a configuration
 * replaces recall's settings only when the verdict is "better". The edge check (tuning-search §2)
 * names each numeric level of the choice that ends its range.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  Bootstrap,
  type Call,
  ManyToOneVerdicts,
  PairedComparison,
  Recall,
  RunLog,
  RunPair,
  type Sample,
  SampleAveraged,
  ScorerSet,
} from '@zukhruf/evals';
import {
  NormalizedDcg,
  QrelsCase,
  RankedMatches,
  RankingComparer,
  ReciprocalRank,
} from '@zukhruf/evals/ranking';
import {
  HtmlRenderer,
  MarkdownRenderer,
  Page,
  type Score,
  Summary,
  TestScores,
  Verdicts,
} from '@zukhruf/evals/report';
import { isErrno } from '@zukhruf/fs';
import { defaultRng } from '@zukhruf/random';
import { BcaInterval, Linear, PercentileInterval } from '@zukhruf/statistics';
import z from 'zod';

import { type Split, paths, readQrels, readQueries, readRun } from './data.ts';
import { recallSpace } from './space.ts';

type Ranked = { id: string; score: number }[];
type Timed = { readonly call: Call };

const graded = new ScorerSet(
  {
    'nDCG@10': new SampleAveraged(new NormalizedDcg({ k: 10 }), {
      whenEmpty: 0,
    }),
  },
  { comparer: new RankingComparer() },
);
const binary = new ScorerSet(
  {
    'MRR@10': new SampleAveraged(new ReciprocalRank({ k: 10 }), {
      whenEmpty: 0,
    }),
    'Recall@10': new SampleAveraged(new Recall(new RankedMatches({ k: 10 })), {
      whenEmpty: 0,
    }),
  },
  { comparer: new RankingComparer() },
);
const scores: Score[] = [
  { name: 'nDCG@10', higherIsBetter: true },
  { name: 'MRR@10', higherIsBetter: true },
  { name: 'Recall@10', higherIsBetter: true },
];

const queries = readQueries();
const qrels = { dev: readQrels('dev'), test: readQrels('test') };
const runIds = readdirSync(paths.runs)
  .filter((file) => file.endsWith('.trec'))
  .map((file) => file.replace(/\.trec$/, ''));

// The cost file of a configuration that has a run file: each query's latency.
const costFile = z.object({
  values: z.record(z.string(), z.unknown()),
  queryMedianMs: z.number(),
  latencyMs: z.record(z.string(), z.number()),
});
function costOf(id: string): z.infer<typeof costFile> {
  let text: string;
  try {
    text = readFileSync(paths.cost(id), 'utf8');
  } catch (error) {
    if (!isErrno(error, 'ENOENT')) throw error;
    throw new Error(`no costs/${id}.json: run it again`, { cause: error });
  }
  const cost = costFile.safeParse(JSON.parse(text));
  if (!cost.success)
    throw new Error(`costs/${id}.json holds no values: run it again`, {
      cause: cost.error,
    });
  return cost.data;
}

function latencyOf(
  latencyMs: Readonly<Record<string, number>>,
  id: string,
  query: string,
): number {
  const ms = latencyMs[query];
  if (ms === undefined)
    throw new Error(
      `costs/${id}.json has no latency for ${query}: run it again`,
    );
  return ms;
}

// One RunLog for each configuration and split: a sample for each query that keeps a positive.
function logOf(
  id: string,
  split: Split,
  latencyMs: Readonly<Record<string, number>>,
): RunLog<Ranked, QrelsCase, Timed> {
  const run = readRun(id);
  const samples: (Sample<Ranked, QrelsCase> & Timed)[] = [];
  for (const query of queries) {
    if (query.metadata.split !== split) continue;
    const grades = qrels[split].get(query._id);
    const positive = new Map(
      [...(grades ?? [])].filter(([, grade]) => grade >= 1),
    );
    if (positive.size === 0) continue;
    const relevant = new Map(
      [...positive]
        .filter(([, grade]) => grade >= 2)
        .map(([document]) => [document, 1]),
    );
    const answer = run.get(query._id) ?? [];
    const gradedCase = new QrelsCase({ expected: positive, weight: 1 });
    const ratios = new Map([
      ...graded.score(answer, gradedCase).ratios,
      ...binary.score(answer, new QrelsCase({ expected: relevant, weight: 1 }))
        .ratios,
    ]);
    samples.push({
      test: query._id,
      epoch: 0,
      case: gradedCase,
      scorecard: { ratios },
      metadata: { split },
      call: { replayed: false, latencyMs: latencyOf(latencyMs, id, query._id) },
      outcome: 'answered',
      answer,
    });
  }
  return new RunLog(
    {
      id,
      label: id.slice(0, 12),
      createdAt: new Date(),
    },
    samples,
  );
}

const NRESAMPLES = 2000;
const SEED = 31957;
const indices = () => {
  const generator = defaultRng(SEED);
  return (n: number) => generator.integers(0, n, 1)[0] ?? Number.NaN;
};
// A bootstrap of one run draws from one seeded stream.
const bootstrapDraws = () => ({
  nResamples: NRESAMPLES,
  randomIndex: indices(),
  interval: new PercentileInterval({
    low: 0.025,
    high: 0.975,
    method: new Linear(),
  }),
});
// Each verdict asks for its own stream (by its two ids and its name): one seed per verdict, as ranx does.
const pairedDraws = () => ({
  nResamples: NRESAMPLES,
  stream: indices,
  interval: new BcaInterval({ alpha: 0.05, method: new Linear() }),
});

// Recall as it ships: RECALL_DEFAULTS, as a configuration of the space.
const shipped = recallSpace.configuration({
  text: 'full',
  search: 'hybrid',
  embedder: 'bge-small-en-v1.5:q8:512',
  chunking: 'off',
  bm25: '1.5/0.75',
  rrfK: 60,
  reranker: 'ms-marco-MiniLM-L-6-v2',
  depth: 40,
  textChars: 1500,
});

const total = (log: RunLog<Ranked, QrelsCase, Timed>, name: string) =>
  log.experiment().total(name).value;
const scored = runIds.map((id) => {
  const cost = costOf(id);
  const { latencyMs } = cost;
  return {
    id,
    dev: logOf(id, 'dev', latencyMs),
    test: logOf(id, 'test', latencyMs),
    values: cost.values,
    cost,
  };
});
const ranked = scored.toSorted(
  (a, b) => total(b.dev, 'nDCG@10') - total(a.dev, 'nDCG@10'),
);
const [chosen, runnerUp] = ranked;
if (chosen === undefined) throw new Error('no run file to score');

const testExperiment = (id: string) => {
  const cell = scored.find((candidate) => candidate.id === id);
  if (cell === undefined)
    throw new Error(`no run file for configuration ${id}: run it first`);
  return { id, experiment: cell.test.experiment() };
};
const verdict = (baseline: string, change: string) =>
  new PairedComparison(pairedDraws()).verdict(
    testExperiment(baseline),
    testExperiment(change),
    'nDCG@10',
    { higherIsBetter: true },
  );

// The edge check: a numeric value of the choice that is the first or the last of the values the
// scored configurations ran for its factor. A factor run at one value has no range to end.
function edges(values: Record<string, unknown>): string[] {
  return Object.entries(values).flatMap(([name, value]) => {
    if (typeof value !== 'number') return [];
    const ran = [...new Set(scored.map((cell) => cell.values[name]))].filter(
      (level): level is number => typeof level === 'number',
    );
    if (ran.length < 2) return [];
    const sorted = ran.toSorted((a, b) => a - b);
    return value === sorted[0] || value === sorted.at(-1)
      ? [
          `${name} = ${value} ends the range run (${sorted.join(', ')}): try the next level past it`,
        ]
      : [];
  });
}

const format = (value: number) => value.toFixed(3);
const vsShipped =
  chosen.id === shipped.id ? undefined : verdict(shipped.id, chosen.id);
const vsRunnerUp =
  runnerUp === undefined ? undefined : verdict(runnerUp.id, chosen.id);
function verdictLine(
  label: string,
  v: ReturnType<typeof verdict> | undefined,
): string {
  if (v === undefined) return `- ${label}: not tested`;
  if (v.result === 'untested')
    return `- ${label}: untested (${v.tests} queries)`;
  return `- ${label}: **${v.result}**, Δ nDCG@10 ${format(v.difference.observed)} [${format(v.difference.low)}, ${format(v.difference.high)}], p = ${v.p.toFixed(3)}; ${v.improvements} better, ${v.regressions} worse, ${v.ties} tied of ${v.tests}`;
}

const table = [
  '| configuration | values | dev nDCG@10 | test nDCG@10 | test MRR@10 | test Recall@10 | query ms |',
  '|---|---|---|---|---|---|---|',
  ...ranked.map(
    (cell) =>
      `| ${cell.id.slice(0, 12)}${cell.id === shipped.id ? ' (shipped)' : ''} | ${JSON.stringify(cell.values)} | ${format(total(cell.dev, 'nDCG@10'))} | ${format(total(cell.test, 'nDCG@10'))} | ${format(total(cell.test, 'MRR@10'))} | ${format(total(cell.test, 'Recall@10'))} | ${String(cell.cost.queryMedianMs)} |`,
  ),
];
function decide(choiceId: string, shippedId: string): string {
  if (choiceId === shippedId) return 'keep the shipped settings';
  if (vsShipped?.result === 'better')
    return `switch to ${choiceId.slice(0, 12)}`;
  return 'keep the shipped settings (no verdict of "better")';
}
const summary = [
  `# recall settings: ${decide(chosen.id, shipped.id)}`,
  '',
  `Chosen on dev: ${chosen.id.slice(0, 12)} ${JSON.stringify(chosen.values)}.`,
  verdictLine('test, against recall as it ships', vsShipped),
  verdictLine('test, against the runner-up', vsRunnerUp),
  '',
  ...edges(chosen.values).map((line) => `- edge: ${line}`),
  '',
  `${ranked.length} configurations; dev ${chosen.dev.samples.length} and test ${chosen.test.samples.length} queries with a positive; qrels: UMBRELA (qrel_zeroshot_bing) by Claude Sonnet 5.5, TREC DL 0–3, depth-10 pool.`,
  '',
  ...table,
];

const shippedCell = scored.find((cell) => cell.id === shipped.id);
// Recall as it ships is reported beside the choice only when the choice is another configuration.
const shippedBesideChoice =
  shippedCell === undefined || shippedCell.id === chosen.id
    ? undefined
    : shippedCell;
const page = new Page(`recall settings · chosen ${chosen.id.slice(0, 12)}`, [
  new Summary(chosen.test, {
    scores,
    slices: [],
    bootstrap: new Bootstrap(bootstrapDraws()),
  }),
  ...(shippedBesideChoice === undefined
    ? []
    : [
        new Summary(shippedBesideChoice.test, {
          scores,
          slices: [],
          bootstrap: new Bootstrap(bootstrapDraws()),
        }),
        new Verdicts(new RunPair(shippedBesideChoice.test, chosen.test), {
          verdicts: new ManyToOneVerdicts({
            primary: { name: 'nDCG@10', higherIsBetter: true },
            secondaries: [
              { name: 'MRR@10', higherIsBetter: true },
              { name: 'Recall@10', higherIsBetter: true },
            ],
            comparison: new PairedComparison(pairedDraws()),
          }).verdicts({
            baseline: {
              id: shippedBesideChoice.id,
              experiment: shippedBesideChoice.test.experiment(),
            },
            changes: [{ id: chosen.id, experiment: chosen.test.experiment() }],
          })[0],
        }),
        new TestScores(new RunPair(shippedBesideChoice.test, chosen.test), {
          score: 'nDCG@10',
        }),
      ]),
]);

await mkdir(paths.results, { recursive: true });
await writeFile(join(paths.results, 'summary.md'), summary.join('\n') + '\n');
await writeFile(
  join(paths.results, 'report.html'),
  new HtmlRenderer().render(page),
);
await writeFile(
  join(paths.results, 'report.md'),
  new MarkdownRenderer().render(page),
);
console.log(summary.join('\n'));
