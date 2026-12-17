import { basename } from 'node:path';

import {
  type AdjustedVerdict,
  type ChangeVerdicts,
  type Decision,
  type IdentifiedExperiment,
  ManyToOneVerdicts,
  type MeasureOutcome,
  Ratio,
  RiskAwareDecision,
  RunLog,
  RunPair,
  type Sample,
  type Score,
  type UntestedScore,
  type Weighted,
  simultaneousNotation,
} from '@zukhruf/evals';
import {
  HtmlRenderer,
  MarkdownRenderer,
  Page,
  type Score as ReportScore,
  TestScores,
  TestsMoved,
  Verdicts,
} from '@zukhruf/evals/report';

import { RefusedError, number, probability, signed } from './format.ts';
import { pairedComparison, ruleMeasures } from './quality.ts';
import {
  type FactorValues,
  type QualityMeta,
  type QualityResponse,
  label,
} from './sweep-store.ts';

type Log = RunLog<null, Weighted>;

/** One configuration of the sweep: its runs as a RunLog whose id is its label. */
type Configuration = {
  /** The configuration's id in the sweep. */
  readonly id: string;
  readonly values: FactorValues;
  readonly runs: number;
  readonly log: Log;
  readonly identified: IdentifiedExperiment;
};

export type QualityComparison = {
  readonly baseline: Configuration;
  readonly changes: readonly [Configuration, ...Configuration[]];
  readonly verdicts: readonly ChangeVerdicts[];
  readonly decisions: readonly Decision[];
  /**
   * The variants in the order of choice: each that ships before each that
   * does not, then by the mean of the rule's first measure, in its direction.
   * The first is the winner, the second the runner-up.
   */
  readonly ranked: readonly [Configuration, ...Configuration[]];
  /** The configuration with the best mean of the rule's first measure, in its direction. */
  readonly best: { readonly label: string; readonly values: FactorValues };
};

/** Each case of each run a sample, its replicate the epoch, so a case's score is the mean of its replicates. */
function samples(runs: readonly QualityResponse[]): Sample<null, Weighted>[] {
  return runs.flatMap((run) => {
    const cases = new Map<string, Map<string, Ratio>>();
    for (const [measure, scores] of run.scores) {
      for (const [id, value] of scores) {
        cases
          .getOrInsertComputed(id, () => new Map())
          .set(measure, new Ratio(value, 1));
      }
    }
    return [...cases].map(([id, ratios]) => ({
      test: id,
      epoch: run.replicate,
      case: { weight: 1 },
      scorecard: { ratios },
      metadata: {},
      outcome: 'answered',
      answer: null,
    }));
  });
}

function configuration(
  meta: QualityMeta,
  runs: readonly [QualityResponse, ...QualityResponse[]],
): Configuration {
  const [first] = runs;
  const name = label(first.values, meta.baselineValues);
  const createdAt = new Date(
    runs.map(({ at }) => at).toSorted()[0] ?? first.at,
  );
  const log: Log = new RunLog(
    { id: name, label: name, createdAt },
    samples(runs),
  );
  return {
    id: first.configuration,
    values: first.values,
    runs: runs.length,
    log,
    identified: { id: name, experiment: log.experiment() },
  };
}

const mean = ({ identified }: Configuration, measure: string) =>
  identified.experiment.total(measure).ratio.quotient;

/**
 * Pairs each variant with the baseline case by case: the verdicts of every
 * measure as one ManyToOneVerdicts family, whose primary score is the rule's
 * first measure, and a RiskAwareDecision of each variant under the rule the
 * sweep stored.
 */
export function compareQuality(
  db: string,
  meta: QualityMeta,
  responses: readonly QualityResponse[],
  seed: number,
): QualityComparison {
  const configurations = [
    ...Map.groupBy(responses, (response) => response.configuration),
  ].flatMap(([, runs]) => {
    const [first, ...rest] = runs;
    return first === undefined ? [] : [configuration(meta, [first, ...rest])];
  });
  const baseline = configurations.find(({ id }) => id === meta.baseline);
  if (baseline === undefined) {
    throw new RefusedError(`${db} holds no run of the baseline yet.`);
  }
  const [head, ...tail] = configurations
    .filter(({ id }) => id !== meta.baseline)
    .toSorted((a, b) => a.log.info.label.localeCompare(b.log.info.label));
  if (head === undefined) {
    throw new RefusedError(`${db} holds no run of a variant yet.`);
  }
  const changes: readonly [Configuration, ...Configuration[]] = [head, ...tail];
  const score = (name: string): Score => {
    const found = meta.measures.find((measure) => measure.name === name);
    if (found === undefined) {
      throw new TypeError(`${db} stores no direction of ${name}.`);
    }
    return found;
  };
  const [primary, ...secondaries] = ruleMeasures(meta.rule);
  if (primary === undefined) {
    throw new RefusedError(`The rule ${db} stores names no measure.`);
  }
  const comparison = pairedComparison(seed);
  const verdicts = new ManyToOneVerdicts({
    primary: score(primary),
    secondaries: secondaries.map(score),
    comparison,
  }).verdicts({
    baseline: baseline.identified,
    changes: [head.identified, ...tail.map(({ identified }) => identified)],
  });
  const decision = new RiskAwareDecision({
    rule: meta.rule,
    measures: meta.measures,
    comparison,
  });
  const decisions = changes.map((change) => {
    try {
      return decision.decide({
        baseline: baseline.identified,
        change: change.identified,
      });
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      throw new RefusedError(
        `The rule ${db} stores cannot decide ${change.log.info.label}: ${error.message}.`,
      );
    }
  });
  const direction = score(primary).higherIsBetter ? 1 : -1;
  const value = (one: Configuration) =>
    (mean(one, primary) ?? Number.NaN) * direction;
  const best = changes.reduce(
    (a, b) => (value(b) > value(a) ? b : a),
    baseline,
  );
  const ships = (at: number) => (decisions[at]?.decision === 'ship' ? 1 : 0);
  const [winner = head, ...others] = changes
    .map((change, at) => ({ change, ships: ships(at), value: value(change) }))
    .toSorted((a, b) => b.ships - a.ships || b.value - a.value)
    .map(({ change }) => change);
  return {
    baseline,
    changes,
    verdicts,
    decisions,
    ranked: [winner, ...others],
    best: { label: best.log.info.label, values: best.values },
  };
}

/** Each run with the scores of `cases` only. */
export function restricted(
  responses: readonly QualityResponse[],
  cases: readonly string[],
): QualityResponse[] {
  return responses.map((response) => ({
    ...response,
    scores: new Map(
      [...response.scores].map(([measure, scores]) => [
        measure,
        new Map([...scores].filter(([id]) => cases.includes(id))),
      ]),
    ),
  }));
}

const status = (outcome: MeasureOutcome | undefined) =>
  outcome === undefined || outcome.status === 'untested'
    ? 'untested'
    : `${signed(outcome.difference)} ${outcome.status}`;

export function decisionsMarkdown(
  { baseline, changes, decisions }: QualityComparison,
  meta: QualityMeta,
): string {
  const measures = ruleMeasures(meta.rule);
  const cell = (value: number | undefined) =>
    value === undefined ? '—' : number(value);
  return [
    `| configuration | n | ${measures.join(' | ')} | decision |`,
    `| --- | --- | ${measures.map(() => '---').join(' | ')} | --- |`,
    `| ${baseline.log.info.label} | ${baseline.runs} | ${measures.map((measure) => cell(mean(baseline, measure))).join(' | ')} | — |`,
    ...changes.map((change, at) => {
      const decided = decisions[at];
      const outcomes = measures.map((measure) =>
        status(
          decided?.measures.find((outcome) => outcome.measure === measure),
        ),
      );
      return `| ${change.log.info.label} | ${change.runs} | ${outcomes.join(' | ')} | ${decided?.decision ?? '—'} |`;
    }),
  ].join('\n');
}

const verdictCells = (entry: AdjustedVerdict | UntestedScore) =>
  entry.result === 'untested'
    ? [entry.verdict.name, '—', '—', '—', 'untested']
    : [
        entry.verdict.name,
        signed(entry.verdict.difference.observed),
        simultaneousNotation(entry.simultaneous),
        probability(entry.adjusted),
        entry.result,
      ];

export function verdictsMarkdown({
  verdicts,
}: {
  readonly verdicts: readonly ChangeVerdicts[];
}): string {
  return [
    '| configuration | measure | difference | simultaneous interval | adjusted p | verdict |',
    '| --- | --- | --- | --- | --- | --- |',
    ...verdicts.flatMap((change) =>
      [change.primary, ...change.secondaries].map(
        (entry) => `| ${change.change} | ${verdictCells(entry).join(' | ')} |`,
      ),
    ),
  ].join('\n');
}

/** The report page: for each variant its verdicts, each case's score of each measure, and the cases that moved most. */
export function reportPage(
  db: string,
  { baseline, changes, verdicts }: QualityComparison,
  meta: QualityMeta,
): { readonly html: string; readonly markdown: string } {
  const names = ruleMeasures(meta.rule);
  const scores = names.map((name): ReportScore => {
    const found = meta.measures.find((measure) => measure.name === name);
    return { name, higherIsBetter: found?.higherIsBetter !== false };
  });
  const page = new Page(
    `${basename(db)}: each variant against ${baseline.log.info.label}`,
    changes.flatMap((change, at) => {
      const pair = new RunPair(baseline.log, change.log);
      const changeVerdicts = verdicts[at];
      return [
        ...(changeVerdicts === undefined
          ? []
          : [new Verdicts(pair, { verdicts: changeVerdicts })]),
        new TestsMoved(pair, { scores, widest: 20 }),
        ...names.map((score) => new TestScores(pair, { score })),
      ];
    }),
  );
  return {
    html: new HtmlRenderer().render(page),
    markdown: new MarkdownRenderer().render(page),
  };
}
