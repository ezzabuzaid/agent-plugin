import {
  AveragePrecision,
  BinaryPreference,
  HitRate,
  InferredAveragePrecision,
  type Measure,
  NormalizedDcg,
  RankedPrecision,
  RankedRecall,
  ReciprocalRank,
  Unjudged,
} from '@zukhruf/evals/ranking';

type Params = {
  readonly k: number | undefined;
  readonly relevanceLevel: number | undefined;
  readonly judgedOnly: boolean | undefined;
};

// A measure needs a cut-off its name lacks: NaN, which the package refuses by name.
const cut = (k: number | undefined) => k ?? Number.NaN;

const measures: Readonly<Record<string, (params: Params) => Measure>> = {
  nDCG: ({ k, judgedOnly }) => new NormalizedDcg({ k: cut(k), judgedOnly }),
  P: ({ k, judgedOnly, relevanceLevel }) =>
    new RankedPrecision({ k: cut(k), judgedOnly, relevanceLevel }),
  R: ({ k, judgedOnly, relevanceLevel }) =>
    new RankedRecall({ k: cut(k), judgedOnly, relevanceLevel }),
  RR: ({ k, judgedOnly, relevanceLevel }) =>
    new ReciprocalRank({ k, judgedOnly, relevanceLevel }),
  AP: ({ k, judgedOnly, relevanceLevel }) =>
    new AveragePrecision({ k, judgedOnly, relevanceLevel }),
  Success: ({ k, judgedOnly, relevanceLevel }) =>
    new HitRate({ k: cut(k), judgedOnly, relevanceLevel }),
  Bpref: ({ relevanceLevel }) => new BinaryPreference({ relevanceLevel }),
  infAP: ({ relevanceLevel }) =>
    new InferredAveragePrecision({ relevanceLevel }),
  Unjudged: ({ k }) => new Unjudged({ k: cut(k) }),
};

export const measureBases = Object.keys(measures);

const grammar =
  /^(?<base>[A-Za-z]+)(?:\((?<params>[^()]*)\))?(?:@(?<k>[0-9]+))?$/;

function params(text: string | undefined, name: string) {
  let relevanceLevel: number | undefined;
  let judgedOnly: boolean | undefined;
  for (const param of text === undefined ? [] : text.split(',')) {
    const [key, value] = param.split('=');
    if (key === 'rel' && value !== undefined && /^[0-9]+$/.test(value)) {
      relevanceLevel = Number(value);
    } else if (
      key === 'judged_only' &&
      (value === 'True' || value === 'False')
    ) {
      judgedOnly = value === 'True';
    } else {
      throw new RangeError(
        `${name}: "${param}" is not a param; a measure takes rel=N and judged_only=True`,
      );
    }
  }
  return { relevanceLevel, judgedOnly };
}

/**
 * The measure of @zukhruf/evals/ranking that prints `name`, in ir_measures'
 * grammar: a base, its params in parentheses, then `@` and its cut-off. The
 * package prints each measure's name and reads none, so this builds the
 * measure from the parts of `name` and holds it to the name the package
 * prints: a name the package would print otherwise is a RangeError that gives
 * the package's name.
 */
export function measureNamed(name: string): Measure {
  const parts = grammar.exec(name)?.groups;
  const build = parts?.base === undefined ? undefined : measures[parts.base];
  if (parts === undefined || build === undefined) {
    throw new RangeError(
      `${name} is not a measure name: write a base of ${measureBases.join(', ')}, its params in parentheses, then @ and its cut-off, as nDCG@10 or P(rel=2)@5`,
    );
  }
  const measure = build({
    k: parts.k === undefined ? undefined : Number(parts.k),
    ...params(parts.params, name),
  });
  if (measure.name !== name) {
    throw new RangeError(
      `${name} is not the name of a measure; @zukhruf/evals names it ${measure.name}`,
    );
  }
  return measure;
}
