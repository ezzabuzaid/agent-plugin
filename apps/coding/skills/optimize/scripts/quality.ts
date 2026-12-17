import {
  type DecisionRule,
  PairedComparison,
  RiskAwareDecision,
  type Score,
} from '@zukhruf/evals';
import { defaultRng } from '@zukhruf/random';
import { Linear, PercentileInterval } from '@zukhruf/statistics';

import type { Declared, Scores } from './sweep-store.ts';

/** The measures a rule names, in its order: its success measures, its guardrails, then its secondaries. */
export function ruleMeasures(rule: DecisionRule): string[] {
  return [
    ...rule.success,
    ...rule.guardrails.map(({ measure }) => measure),
    ...rule.secondaries,
  ];
}

/**
 * The paired test of a quality compare: a paired bootstrap interval of the
 * difference (0.025 to 0.975) and a paired permutation p, 10000 resamples
 * each. Every verdict draws from its own generator of the seed, so it depends
 * on its own two configurations' scores and the seed only.
 */
export function pairedComparison(seed: number): PairedComparison {
  return new PairedComparison({
    nResamples: 10_000,
    stream: () => {
      const generator = defaultRng(seed);
      return (n) => {
        const [index] = generator.integers(0, n, 1);
        if (index === undefined) {
          throw new RangeError(`The generator gave no integer below ${n}.`);
        }
        return index;
      };
    },
    interval: new PercentileInterval({
      low: 0.025,
      high: 0.975,
      method: new Linear(),
    }),
  });
}

/**
 * Why `rule` and `measures` cannot decide, or undefined when they can: a rule
 * with neither a success measure nor a guardrail, a measure the rule does not
 * name, or what RiskAwareDecision refuses (a measure named twice, a margin
 * that is not a finite number above 0, a rule measure with no direction).
 */
export function refusedDeclaration({
  rule,
  measures,
}: Declared): string | undefined {
  if (rule.success.length === 0 && rule.guardrails.length === 0) {
    return 'The rule declares no success measure and no guardrail, so it decides nothing.';
  }
  const named = ruleMeasures(rule);
  const unruled = measures
    .map(({ name }) => name)
    .filter((name) => !named.includes(name));
  if (unruled.length > 0) {
    return `The rule names no role for the measures ${unruled.join(', ')}; name each in rule.secondaries to report it.`;
  }
  try {
    new RiskAwareDecision({ rule, measures, comparison: pairedComparison(0) });
    return undefined;
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) {
      return error.message;
    }
    throw error;
  }
}

/**
 * The scores `result` gives for each of `measures`, each a map of case id to
 * a finite number, every measure over the same cases; a TypeError says what
 * the shape must be.
 */
export function checkedScores(
  result: unknown,
  measures: readonly Score[],
  values: unknown,
): Scores {
  const names = measures.map(({ name }) => name);
  const fail = (why: string) =>
    new TypeError(
      `measure(${JSON.stringify(values)}) gave ${JSON.stringify(result)}: ${why}; it must give { [measure]: { [case id]: a finite number } } for the measures ${names.join(', ')}, every measure over the same cases.`,
    );
  if (typeof result !== 'object' || result === null || Array.isArray(result)) {
    throw fail('not an object');
  }
  const given = Object.keys(result);
  const missing = names.filter((name) => !given.includes(name));
  if (missing.length > 0) throw fail(`it lacks ${missing.join(', ')}`);
  const undeclared = given.filter((name) => !names.includes(name));
  if (undeclared.length > 0) {
    throw fail(`measures does not declare ${undeclared.join(', ')}`);
  }
  const scores = new Map<string, ReadonlyMap<string, number>>();
  for (const [name, cases] of Object.entries(result)) {
    if (typeof cases !== 'object' || cases === null || Array.isArray(cases)) {
      throw fail(`${name} is not an object of cases`);
    }
    const entries = Object.entries(cases);
    if (entries.length === 0) throw fail(`${name} has no case`);
    const scored = new Map<string, number>();
    for (const [id, value] of entries) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw fail(`${name} of the case ${id} is not a finite number`);
      }
      scored.set(id, value);
    }
    scores.set(name, scored);
  }
  const [first, ...rest] = [...scores.values()].map((cases) =>
    [...cases.keys()].toSorted().join('\n'),
  );
  if (rest.some((cases) => cases !== first)) {
    throw fail('the measures score other cases');
  }
  return scores;
}

/** The sorted case ids of scores. */
export function caseIds(scores: Scores): string[] {
  const [first] = scores.values();
  return [...(first?.keys() ?? [])].toSorted();
}
