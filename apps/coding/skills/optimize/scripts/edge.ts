import type { Factors, Range } from '@zukhruf/search-space';

import { number } from './format.ts';
import type { FactorValues } from './sweep-store.ts';

type Factor = Factors[string];

/** The best configuration holds the smallest or largest value of a numeric factor that ran in the sweep. */
export type Edge = {
  readonly factor: string;
  readonly configuration: string;
  readonly value: number;
  readonly side: 'smallest' | 'largest';
} & Next;

/**
 * Where the next value stands: a declared level that did not run, a value in
 * the declared range, or outside the declaration; or `none` when a positive
 * whole-number factor already ran its smallest value above 0.
 */
type Next =
  | {
      readonly next: number;
      readonly declared: 'unrun level' | 'in range' | 'outside';
    }
  | { readonly next?: never; readonly declared: 'none' };

const isRange = (factor: Factor): factor is Range => !Array.isArray(factor);

/** The declaration of `name`, at the top or under a level. */
function declaration(factors: Factors, name: string): Factor | undefined {
  for (const [declared, factor] of Object.entries(factors)) {
    if (declared === name) return factor;
    if (isRange(factor)) continue;
    for (const level of factor) {
      const found = level.factors && declaration(level.factors, name);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

/**
 * One step past `value`, away from `neighbour`, the nearest value that ran:
 * the same ratio when every value that ran is above 0, else the same
 * difference. A whole-number factor (an `int` range, or levels that ran as
 * whole numbers only) rounds it and moves at least 1; a positive one stays
 * above 0, so past its smallest whole value above 0 there is none.
 */
function extrapolated(
  value: number,
  neighbour: number,
  ran: readonly number[],
  factor: Factor | undefined,
): number | undefined {
  const positive = ran.every((other) => other > 0);
  const next = positive
    ? value * (value / neighbour)
    : value + (value - neighbour);
  const whole =
    factor !== undefined && isRange(factor)
      ? factor.type === 'int'
      : ran.every(Number.isInteger);
  if (!whole) return next;
  const rounded = Math.round(next);
  const moved =
    rounded === value ? value + Math.sign(value - neighbour) : rounded;
  return positive && moved < 1 ? undefined : moved;
}

function nextValue(
  value: number,
  side: Edge['side'],
  ran: readonly number[],
  factor: Factor | undefined,
): Next {
  const beyond = (other: number) =>
    side === 'largest' ? other > value : other < value;
  if (factor !== undefined && !isRange(factor)) {
    const [unrun] = factor
      .map((level) => level.value)
      .filter(
        (other): other is number =>
          typeof other === 'number' && beyond(other) && !ran.includes(other),
      )
      .toSorted((a, b) => Math.abs(a - value) - Math.abs(b - value));
    if (unrun !== undefined) return { next: unrun, declared: 'unrun level' };
  }
  const neighbour = side === 'largest' ? ran.at(-2) : ran[1];
  const next = extrapolated(value, neighbour ?? value, ran, factor);
  if (next === undefined) return { declared: 'none' };
  const inRange =
    factor !== undefined &&
    isRange(factor) &&
    next >= factor.low &&
    next <= factor.high;
  return { next, declared: inRange ? 'in range' : 'outside' };
}

/**
 * The numeric factors whose value in `best` is the smallest or largest value
 * of that factor among the configurations that ran, not among the levels the
 * space declares: a sweep that ran 15, 16 and 17 of a range 1–100 and found
 * 17 best is at its edge. A factor that ran one value has no edge.
 */
export function edges(
  factors: Factors,
  ran: readonly FactorValues[],
  best: { readonly label: string; readonly values: FactorValues },
): Edge[] {
  return Object.entries(best.values).flatMap(([name, value]): Edge[] => {
    if (typeof value !== 'number') return [];
    const taken = ran.flatMap((values) =>
      name in values ? [values[name]] : [],
    );
    const numbers = taken.filter((one) => typeof one === 'number');
    if (numbers.length !== taken.length) return [];
    const sorted = [...new Set(numbers)].toSorted((a, b) => a - b);
    if (sorted.length < 2) return [];
    let side: Edge['side'];
    if (value === sorted[0]) {
      side = 'smallest';
    } else if (value === sorted.at(-1)) {
      side = 'largest';
    } else {
      return [];
    }
    return [
      {
        factor: name,
        configuration: best.label,
        value,
        side,
        ...nextValue(value, side, sorted, declaration(factors, name)),
      },
    ];
  });
}

const where: Record<Exclude<Edge['declared'], 'none'>, string> = {
  'unrun level': ', a declared level that did not run',
  'in range': '',
  outside: ', outside the declared levels: add it to the factor',
};

export function edgeLine(edge: Edge): string {
  const at = `edge: the best configuration, ${edge.configuration}, has ${edge.factor}=${edge.value}, the ${edge.side} ${edge.factor} that ran`;
  return edge.declared === 'none'
    ? `${at}; no whole number above 0 lies below it.`
    : `${at}; next to try: ${edge.factor}=${number(edge.next)}${where[edge.declared]}.`;
}
