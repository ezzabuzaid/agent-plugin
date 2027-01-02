import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  RefusedError,
  number,
  verdictsMarkdown
} from "./chunks/chunk-HFAA5O3X.mjs";
import {
  atomicWrite,
  isErrno
} from "./chunks/chunk-U74V2HEO.mjs";
import {
  AllPairsVerdicts,
  Counts,
  Experiment,
  ManyToOneVerdicts,
  PairedComparison,
  Precision,
  Ratio,
  Recall,
  SampleAveraged,
  ScorerSet,
  Totals,
  byName,
  compareStrings,
  defaultRng
} from "./chunks/chunk-DITJY4XV.mjs";
import {
  BcaInterval,
  DifferenceInterval,
  ErrorScope,
  Linear,
  quantileMethodNames
} from "./chunks/chunk-6IPOAXSM.mjs";
import "./chunks/chunk-JO3HUCP3.mjs";

// scripts/score.ts
import { basename as basename2, resolve } from "node:path";
import { parseArgs } from "node:util";

// node_modules/@zukhruf/evals/dist/errors.js
var errors = new ErrorScope("@zukhruf/evals");

// node_modules/@zukhruf/evals/dist/value-text.js
import { inspect } from "node:util";
var json = JSON;
function bigints(_key, value) {
  return typeof value === "bigint" ? json.rawJSON(value.toString()) : value;
}
function valueText(value) {
  if (typeof value === "number")
    return String(value);
  try {
    return JSON.stringify(value, bigints);
  } catch {
    return inspect(value, { breakLength: Infinity, compact: true });
  }
}
function oneOfWords(words) {
  return `one of ${words.map((word) => JSON.stringify(word)).join(", ")}`;
}

// node_modules/@zukhruf/evals/dist/refused-data-error.js
var RefusedDataError = class extends Error {
  static {
    errors.brandFamily(this, "RefusedDataError");
  }
};
var RefusedValueError = class extends RefusedDataError {
  name = "RefusedValueError";
  static {
    errors.brandOperational(this, "RefusedValueError");
  }
  /** `what` names the value, such as `$.test.seed`, and `where` the place that holds it, such as `line 3`, when the reader knows one. */
  constructor({ where, what, verb = "is", expected, given }) {
    const place = where === void 0 ? "" : `${where}: `;
    super(`${place}${what} ${verb} ${expected}, not ${valueText(given)}`);
  }
};
var NotJsonError = class extends RefusedDataError {
  name = "NotJsonError";
  static {
    errors.brandOperational(this, "NotJsonError");
  }
  /** `line` is the line that is not JSON; without it, the whole text is not. */
  constructor(cause, line) {
    super(line === void 0 ? `not JSON: ${cause.message}` : `${line.where}: not JSON: ${JSON.stringify(line.text)}`, { cause });
  }
};
var RepeatedEntryError = class extends RefusedDataError {
  name = "RepeatedEntryError";
  static {
    errors.brandOperational(this, "RepeatedEntryError");
  }
  /** `where` is the place of the second one. */
  constructor(where, entry) {
    let repeated;
    switch (entry.kind) {
      case "grade":
        repeated = `the document "${entry.document}" of the query "${entry.query}" is graded`;
        break;
      case "document":
        repeated = `the document "${entry.document}" of the query "${entry.query}" is listed`;
        break;
      case "query":
        repeated = `the query "${entry.query}" is listed`;
        break;
      case "value":
        repeated = `the value of ${entry.measure} for "${entry.query}" is given`;
        break;
    }
    super(`${where}: ${repeated} a second time`);
  }
};
var LINES = {
  "trec-qrels": "TREC qrels has 4 fields, query iteration document grade",
  "beir-qrels": "BEIR's qrels TSV has 3 fields split by tabs, query document grade",
  "trec-run": "a TREC run has 6 fields or more, query iteration document rank score name",
  "trec-res": "trec_eval -q scores has 3 fields, measure query value"
};
var FieldCountError = class extends RefusedDataError {
  name = "FieldCountError";
  static {
    errors.brandOperational(this, "FieldCountError");
  }
  /** `given` is the number of fields that the line has. */
  constructor({ where, format, given, line }) {
    super(`${where}: a line of ${LINES[format]}, not ${given}: ${JSON.stringify(line)}`);
  }
};
var QuotedFieldError = class extends RefusedDataError {
  name = "QuotedFieldError";
  static {
    errors.brandOperational(this, "QuotedFieldError");
  }
  constructor(where, line) {
    super(`${where}: a field starts with a double quote, which BEIR reads as a quoted field: ${JSON.stringify(line)}`);
  }
};
var OtherRunError = class extends RefusedDataError {
  name = "OtherRunError";
  static {
    errors.brandOperational(this, "OtherRunError");
  }
  constructor(where, given, expected) {
    super(`${where}: the line names the run ${JSON.stringify(given)}, not ${JSON.stringify(expected)}`);
  }
};
var MissingRunNameError = class extends RefusedDataError {
  name = "MissingRunNameError";
  static {
    errors.brandOperational(this, "MissingRunNameError");
  }
  constructor() {
    super('the scores hold no line "runid all <run>"');
  }
};
var EmptyQrelsError = class extends RefusedDataError {
  name = "EmptyQrelsError";
  static {
    errors.brandOperational(this, "EmptyQrelsError");
  }
  /** `query` is the query with no judged document; without it, the qrels hold no query. */
  constructor(query) {
    super(query === void 0 ? "the qrels hold one query or more, not none" : `the query "${query.id}" of the qrels has one judged document or more, not none`);
  }
};
var ContradictoryResultError = class extends RefusedDataError {
  name = "ContradictoryResultError";
  static {
    errors.brandOperational(this, "ContradictoryResultError");
  }
  /** `at` is the path of the value, or of the coverage whose runs are not the compared ones. */
  constructor(facts) {
    let sentence;
    if ("expected" in facts) {
      sentence = `${facts.at} is ${facts.expected}, not ${valueText(facts.given)}`;
    } else {
      const { at, comparison, compared, covered } = facts;
      const uncovered = compared.filter((run) => !covered.includes(run));
      const outside = covered.filter((run) => !compared.includes(run));
      sentence = uncovered.length > 0 ? `${at}: ${comparison} compares ${uncovered.join(", ")}, and no coverage is of ${uncovered.length === 1 ? "it" : "them"}; coverage of: ${covered.join(", ")}` : `${at}: ${comparison} does not compare ${outside.join(", ")}, and coverage is of ${outside.length === 1 ? "it" : "them"}; ${comparison} compares: ${compared.join(", ")}`;
    }
    super(sentence);
  }
};
var VERDICT_CHANGES = {
  means: "a verdict carried the means of its runs",
  effectSize: "a verdict carried its effect size",
  smallestP: "a verdict carried its smallest p",
  simultaneous: "a verdict carried its simultaneous interval",
  alpha: "an inconclusive interval carried its local level alpha"
};
var OutdatedFileError = class extends RefusedDataError {
  name = "OutdatedFileError";
  static {
    errors.brandOperational(this, "OutdatedFileError");
  }
  /** `at` is the path of the key that is missing, or of the method. */
  constructor(at, outdated) {
    const [result, again] = outdated.file === "verdicts" ? ["comparison", "compare"] : ["decision", "decide"];
    let older;
    if ("method" in outdated)
      older = `"${outdated.method}": the file was written before the marginal interval was BCa`;
    else if (outdated.lacks === "interval")
      older = `missing: the file was written before a ${result} named its marginal interval`;
    else
      older = `missing: the file was written before ${VERDICT_CHANGES[outdated.lacks]}`;
    super(`${at} is ${older}; ${again} the runs again`);
  }
};

// node_modules/@zukhruf/evals/dist/ranking/measure.js
var everyOption = [
  "k",
  "relevanceLevel",
  "judgedOnly"
];
function irMeasuresName(base, options, reads) {
  const read = (key) => reads.includes(key) ? options?.[key] : void 0;
  const level = read("relevanceLevel") ?? 1;
  const params = [
    ...level === 1 ? [] : [`rel=${level}`],
    ...read("judgedOnly") === true ? ["judged_only=True"] : []
  ];
  const k = read("k");
  return `${base}${params.length === 0 ? "" : `(${params.join(",")})`}${k === void 0 ? "" : `@${k}`}`;
}

// node_modules/@zukhruf/evals/dist/ranking/empty-id.js
var NON_EMPTY = "a non-empty string";
function emptyId(which) {
  return `${which} is ${NON_EMPTY}, not ""`;
}

// node_modules/@zukhruf/evals/dist/ranking/ranking.js
var Ranking = class _Ranking {
  ids;
  grades;
  ideal;
  qrels;
  constructor(ids, qrels) {
    const seen = /* @__PURE__ */ new Set();
    const twice = /* @__PURE__ */ new Set();
    for (const id of ids)
      (seen.has(id) ? twice : seen).add(id);
    if (seen.has(""))
      throw new RangeError(emptyId("A document id of a ranked list"));
    if (twice.size > 0)
      throw new RangeError(`A ranked list holds each document once. Twice: ${[...twice].join(", ")}`);
    this.ids = ids;
    this.qrels = qrels;
    this.grades = ids.map((id) => qrels.get(id));
    this.ideal = [...qrels.values()].filter((grade) => grade > 0).toSorted((left, right) => right - left);
  }
  // The documents of the qrels with a grade of level or more: trec_eval's
  // num_rel at -l level.
  relevant(level) {
    return [...this.qrels.values()].filter((grade) => isRelevant(grade, level)).length;
  }
  // The documents of the qrels with a grade from 0 to level - 1: bpref's N.
  nonrelevant(level) {
    return [...this.qrels.values()].filter((grade) => isJudged(grade) && !isRelevant(grade, level)).length;
  }
  // The condensed list (Sakai 2007): the judged documents in their order,
  // against the same qrels, as trec_eval's -J gives every measure.
  judgedOnly() {
    return new _Ranking(this.ids.filter((id) => isJudged(this.qrels.get(id))), this.qrels);
  }
};
function isRelevant(grade, level) {
  return grade !== void 0 && grade >= level;
}
function isJudged(grade) {
  return grade !== void 0 && grade >= 0;
}
function cutoff(k) {
  if (!Number.isInteger(k) || k < 1)
    throw new RangeError(`k is a whole number of 1 or more, not ${k}`);
  return k;
}
function relevanceLevel(level) {
  if (!Number.isInteger(level) || level < 1)
    throw new RangeError(`A relevance level is a whole number of 1 or more, not ${level}`);
  return level;
}
function scoredRanking(ranking, judgedOnly) {
  return judgedOnly ? ranking.judgedOnly() : ranking;
}

// node_modules/@zukhruf/evals/dist/ranking/average-precision.js
var AveragePrecision = class {
  higherIsBetter = true;
  name;
  #k;
  #judgedOnly;
  #level;
  constructor(given) {
    const options = given;
    const k = options?.k;
    this.#k = k === void 0 ? Infinity : cutoff(k);
    this.#judgedOnly = options?.judgedOnly ?? false;
    this.#level = relevanceLevel(options?.relevanceLevel ?? 1);
    this.name = irMeasuresName("AP", options, everyOption);
  }
  score(ranking) {
    const scored2 = scoredRanking(ranking, this.#judgedOnly);
    let found = 0;
    let sum = 0;
    for (const [index, grade] of scored2.grades.slice(0, this.#k).entries())
      if (isRelevant(grade, this.#level)) {
        found++;
        sum += found / (index + 1);
      }
    return new Ratio(sum, scored2.relevant(this.#level));
  }
};

// node_modules/@zukhruf/evals/dist/ranking/whole-grade.js
var WHOLE_GRADE = `a whole number from ${Number.MIN_SAFE_INTEGER} to ${Number.MAX_SAFE_INTEGER}`;

// node_modules/@zukhruf/evals/dist/ranking/qrels-case.js
var QrelsCase = class {
  expected;
  weight;
  constructor({ expected, weight }) {
    if (expected.has(""))
      throw new RefusedValueError({
        what: "a document id of the qrels",
        expected: NON_EMPTY,
        given: ""
      });
    for (const [id, grade] of expected)
      if (!Number.isSafeInteger(grade))
        throw new RefusedValueError({
          what: `the grade of "${id}"`,
          expected: WHOLE_GRADE,
          given: grade
        });
    this.expected = expected;
    this.weight = weight;
  }
};

// node_modules/@zukhruf/evals/dist/ranking/qrels.js
var Qrels = class {
  queries;
  #cases;
  constructor(grades) {
    if (grades.size === 0)
      throw new EmptyQrelsError();
    const cases = /* @__PURE__ */ new Map();
    for (const [query, documents] of grades) {
      if (query === "")
        throw new RefusedValueError({
          what: "a query id of the qrels",
          expected: NON_EMPTY,
          given: query
        });
      if (documents.size === 0)
        throw new EmptyQrelsError({ id: query });
      if (documents.has(""))
        throw new RefusedValueError({
          what: `a document id of the query "${query}" of the qrels`,
          expected: NON_EMPTY,
          given: ""
        });
      for (const [document, grade] of documents)
        if (!Number.isSafeInteger(grade))
          throw new RefusedValueError({
            what: `the grade of "${document}" for the query "${query}"`,
            expected: WHOLE_GRADE,
            given: grade
          });
      cases.set(query, new QrelsCase({ expected: new Map(documents), weight: 1 }));
    }
    this.#cases = cases;
    this.queries = new Set(cases.keys());
  }
  /** The case of the query that `RankingComparer` scores, with the weight 1. */
  case(query) {
    const found = this.#cases.get(query);
    if (found === void 0)
      throw new RangeError(`The qrels hold no query "${query}"`);
    return found;
  }
};

// node_modules/@zukhruf/evals/dist/ranking/qrels-format.js
var WHOLE_NUMBER = /^[+-]?\d+$/;
var Judgments = class {
  #grades = /* @__PURE__ */ new Map();
  // The grade as the row holds it, so that a refusal shows a string in quotes
  // and a number with none. A line of BEIR's TSV can hold an empty id, which
  // Qrels refuses too, but with no line.
  add(where, query, document, grade) {
    if (query === "")
      throw new RefusedValueError({
        where,
        what: "a query id",
        expected: NON_EMPTY,
        given: query
      });
    if (document === "")
      throw new RefusedValueError({
        where,
        what: `a document id of the query "${query}"`,
        expected: NON_EMPTY,
        given: document
      });
    const digits = String(grade);
    const value = Number(digits);
    if (!WHOLE_NUMBER.test(digits) || !Number.isSafeInteger(value))
      throw new RefusedValueError({
        where,
        what: `the grade of "${document}"`,
        expected: WHOLE_GRADE,
        given: grade
      });
    const judged = this.#grades.get(query) ?? /* @__PURE__ */ new Map();
    if (judged.has(document))
      throw new RepeatedEntryError(where, { kind: "grade", document, query });
    this.#grades.set(query, judged.set(document, value));
  }
  qrels() {
    return new Qrels(this.#grades);
  }
};
function gradeLines(qrels, line) {
  return [...qrels.queries].flatMap((query) => [...qrels.case(query).expected].map(([document, grade]) => line(query, document, grade))).join("");
}

// node_modules/@zukhruf/evals/dist/ranking/beir-qrels.js
var BeirQrels = class {
  parse(tsv) {
    const grades = new Judgments();
    const lines = tsv.split("\n");
    if (lines.at(-1) === "")
      lines.pop();
    for (const [index, line] of lines.entries()) {
      if (index === 0)
        continue;
      const where = `line ${index + 1}`;
      const fields2 = line.replace(/\r$/, "").split("	");
      const [query, document, grade] = fields2;
      if (query === void 0 || document === void 0 || grade === void 0)
        throw new FieldCountError({
          where,
          format: "beir-qrels",
          given: fields2.length,
          line
        });
      if (fields2.some((field) => field.startsWith('"')))
        throw new QuotedFieldError(where, line);
      grades.add(where, query, document, grade);
    }
    return grades.qrels();
  }
  /** The header `query-id\tcorpus-id\tscore`, then a row for each grade. */
  stringify(qrels) {
    return "query-id	corpus-id	score\n" + gradeLines(qrels, (query, document, grade) => `${tsvId(query)}	${tsvId(document)}	${grade}
`);
  }
};
function tsvId(id) {
  if (/[\t\n\r]/.test(id) || id.startsWith('"'))
    throw new RangeError(`BEIR's qrels TSV cannot hold the id ${JSON.stringify(id)}: a reader splits a row on a tab or a line break, and unquotes a field that starts with a double quote`);
  return id;
}

// node_modules/@zukhruf/evals/dist/ranking/binary-preference.js
var BinaryPreference = class {
  higherIsBetter = true;
  name;
  #level;
  constructor(given) {
    const options = given;
    this.#level = relevanceLevel(options?.relevanceLevel ?? 1);
    this.name = irMeasuresName("Bpref", options, ["relevanceLevel"]);
  }
  score(ranking) {
    const relevant = ranking.relevant(this.#level);
    const nonrelevant = ranking.nonrelevant(this.#level);
    let nonrelevantAbove = 0;
    let sum = 0;
    for (const grade of ranking.grades) {
      if (!isJudged(grade))
        continue;
      if (!isRelevant(grade, this.#level)) {
        nonrelevantAbove++;
        continue;
      }
      sum += nonrelevantAbove > 0 ? 1 - Math.min(nonrelevantAbove, relevant) / Math.min(nonrelevant, relevant) : 1;
    }
    return new Ratio(sum, relevant);
  }
};

// node_modules/@zukhruf/evals/dist/ranking/designs.js
var ManyToOne = class {
  systems;
  measures;
  #design;
  constructor(design) {
    this.systems = [design.baseline, ...design.changes];
    this.measures = [design.primary, ...design.secondaries];
    this.#design = design;
  }
  verdicts(comparison, { experiment, score }) {
    const { baseline, changes, primary, secondaries } = this.#design;
    const [change, ...more] = changes;
    return {
      design: this.#design,
      verdicts: new ManyToOneVerdicts({
        primary: score(primary),
        secondaries: secondaries.map(score),
        comparison
      }).verdicts({
        baseline: experiment(baseline),
        changes: [experiment(change), ...more.map(experiment)]
      })
    };
  }
};
var AllPairs = class {
  systems;
  measures;
  #design;
  constructor(design) {
    this.systems = design.systems;
    this.measures = design.measures;
    this.#design = design;
  }
  verdicts(comparison, { experiment, score }) {
    const [one, two, ...more] = this.#design.systems;
    const experiments = [experiment(one), experiment(two), ...more.map(experiment)];
    return {
      design: this.#design,
      families: this.#design.measures.map((measure) => ({
        measure,
        pairs: new AllPairsVerdicts({
          score: score(measure),
          comparison
        }).verdicts(experiments)
      }))
    };
  }
};
var ComparisonDesign = {
  /**
   * The strategy of a declared design: the one place where a kind maps to its
   * strategy.
   */
  from(design) {
    switch (design.kind) {
      case "many-to-one":
        return new ManyToOne(design);
      case "all-pairs":
        return new AllPairs(design);
    }
  }
};

// node_modules/@zukhruf/evals/dist/ranking/paired-runs.js
import { hash } from "node:crypto";

// node_modules/@zukhruf/evals/dist/ranking/run-scorecards.js
var RunScorecards = class {
  #run;
  #scorecards;
  constructor({ run, scores }) {
    const ratios = /* @__PURE__ */ new Map();
    for (const [measure, queries] of scores)
      for (const [query, value] of queries)
        ratios.getOrInsertComputed(query, () => /* @__PURE__ */ new Map()).set(measure, new Ratio(value, 1));
    if (ratios.has(""))
      throw new RangeError(emptyId(`A query id of the scores of ${run}`));
    this.#run = run;
    this.#scorecards = new Map([...ratios].map(([query, scorecard]) => [query, { ratios: scorecard }]));
  }
  /** Each query a test of weight 1, with its scorecard, for PairedComparison. */
  experiment() {
    const experiment = new Experiment();
    for (const [query, scorecard] of this.#scorecards)
      experiment.add(query, scorecard, 1);
    return experiment;
  }
  /**
   * One answered sample for each query, for new RunLog(info, samples): the
   * query's ranking in the run, or an empty one when the run lacks the query,
   * as `RunSamples` answers it, and its scorecard. The run is the one that the
   * scores are of, so its name is the scores' run.
   */
  samples(run) {
    if (run.name !== this.#run)
      throw new TypeError(`The scorecards and the run of the samples are of one run; the scorecards are of ${this.#run} and the run is ${run.name}`);
    return [...this.#scorecards].map(([query, scorecard]) => ({
      test: query,
      epoch: 0,
      case: { weight: 1 },
      scorecard,
      metadata: {},
      outcome: "answered",
      answer: run.queries.has(query) ? run.ranked(query) : []
    }));
  }
};

// node_modules/@zukhruf/evals/dist/ranking/paired-runs.js
var quantile = new Linear();
var interval = new BcaInterval({ alpha: 0.05, method: quantile });
var marginalInterval = {
  method: "bca",
  level: interval.level,
  quantile: quantile.name
};
function seededComparison(test) {
  return new PairedComparison({
    nResamples: test.resamples,
    stream: ({ baseline, change, name }) => {
      const generator = defaultRng(BigInt(`0x${hash("sha256", JSON.stringify([test.seed, baseline, change, name]))}`));
      return (n) => {
        const [index] = generator.integers(0, n, 1);
        if (index === void 0)
          throw new RangeError(`The generator gave no integer below ${n}`);
        return index;
      };
    },
    interval
  });
}
function runExperiments(subject, scores, systems, measures) {
  const cutScores = (system) => {
    const found = scores.find(({ run }) => run === system);
    if (found === void 0)
      throw new TypeError(`${subject} compares ${system}, and no scores are of it; scores of: ${scores.map(({ run }) => run).join(", ")}`);
    return cut(found, measures);
  };
  const first = cutScores(systems[0]);
  return (system) => {
    const each = system === first.run ? first : cutScores(system);
    assertSameQueries(first, each);
    return {
      id: system,
      experiment: new RunScorecards(each).experiment()
    };
  };
}
function cut(scores, measures) {
  return {
    run: scores.run,
    scores: new Map(measures.map((measure) => [measure, measureQueries(scores, measure)]))
  };
}
function measureQueries({ run, scores }, measure) {
  const queries = scores.get(measure);
  if (queries === void 0)
    throw new TypeError(`${run} holds no ${measure} scores`);
  return queries;
}
function assertSameQueries(baseline, change) {
  const queries = [];
  for (const [measure, inBaseline] of baseline.scores) {
    const inChange = measureQueries(change, measure);
    queries.push(...[...inBaseline.keys(), ...inChange.keys()].filter((query) => !inBaseline.has(query) || !inChange.has(query)).map((query) => `${measure} ${query}`));
  }
  if (queries.length > 0)
    throw new TypeError(`${baseline.run} and ${change.run} must hold the same queries for each measure; not in both: ${queries.join(", ")}`);
}

// node_modules/@zukhruf/evals/dist/ranking/hit-rate.js
var HitRate = class {
  higherIsBetter = true;
  name;
  #k;
  #judgedOnly;
  #level;
  constructor(given) {
    const options = given;
    const { k, judgedOnly = false, relevanceLevel: level = 1 } = options;
    this.#k = cutoff(k);
    this.#judgedOnly = judgedOnly;
    this.#level = relevanceLevel(level);
    this.name = irMeasuresName("Success", options, everyOption);
  }
  score(ranking) {
    const scored2 = scoredRanking(ranking, this.#judgedOnly);
    if (scored2.relevant(this.#level) === 0)
      return new Ratio(0, 0);
    const hit = scored2.grades.slice(0, this.#k).some((grade) => isRelevant(grade, this.#level));
    return new Ratio(hit ? 1 : 0, 1);
  }
};

// node_modules/@zukhruf/evals/dist/ranking/inferred-average-precision.js
var EPSILON = 1e-5;
var InferredAveragePrecision = class {
  higherIsBetter = true;
  name;
  #level;
  constructor(given) {
    const options = given;
    this.#level = relevanceLevel(options?.relevanceLevel ?? 1);
    this.name = irMeasuresName("infAP", options, ["relevanceLevel"]);
  }
  score(ranking) {
    let relevantAbove = 0;
    let nonrelevantAbove = 0;
    let unjudgedAbove = 0;
    let sum = 0;
    for (const [index, grade] of ranking.grades.entries()) {
      if (grade === void 0)
        continue;
      if (grade < 0) {
        unjudgedAbove++;
        continue;
      }
      if (!isRelevant(grade, this.#level)) {
        nonrelevantAbove++;
        continue;
      }
      sum += index === 0 ? 1 : 1 / (index + 1) + index / (index + 1) * ((relevantAbove + nonrelevantAbove + unjudgedAbove) / index) * ((relevantAbove + EPSILON) / (relevantAbove + nonrelevantAbove + 2 * EPSILON));
      relevantAbove++;
    }
    return new Ratio(sum, ranking.relevant(this.#level));
  }
};

// node_modules/@zukhruf/evals/dist/json/is-json-object.js
var isJsonObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

// node_modules/@zukhruf/evals/dist/json/parse-json.js
function parseJson(text2, where) {
  try {
    return JSON.parse(text2);
  } catch (error) {
    if (!(error instanceof SyntaxError))
      throw error;
    throw new NotJsonError(error, where === void 0 ? void 0 : { where, text: text2 });
  }
}

// node_modules/@zukhruf/evals/dist/ranking/row.js
var Row = class {
  /** The place of the row, such as `corpus.jsonl: line 2`, or `line 2` for text with no file. */
  where;
  /** The fields of the row. A null of parquet is a field that the row lacks, so its reader leaves it out. */
  fields;
  constructor(where, fields2) {
    this.where = where;
    this.fields = fields2;
  }
  /** The row's own field `name`, or undefined. */
  field(name) {
    const own = Object.getOwnPropertyDescriptor(this.fields, name)?.value;
    return own;
  }
  /**
   * The id in the first of the fields `names` that the row has. A number or a
   * bigint is its string; the empty string and any other value are each a
   * RefusedValueError.
   */
  id(names) {
    const name = names.find((each) => this.field(each) !== void 0);
    const value = name === void 0 ? void 0 : this.field(name);
    if (name !== void 0 && value === "")
      throw this.fieldError(name, "a non-empty string or a number", value);
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "bigint")
      throw this.fieldError(names.join(" or "), "a string or a number", value);
    return String(value);
  }
  /** The refusal of the field `name`, which holds `value` in place of what is `expected`, such as `a string`. */
  fieldError(name, expected, value) {
    return new RefusedValueError({
      where: this.where,
      what: name,
      expected,
      given: value
    });
  }
};

// node_modules/@zukhruf/evals/dist/ranking/json-lines-rows.js
function parseRow(where, line) {
  const value = parseJson(line, where);
  if (!isJsonObject(value))
    throw new RefusedValueError({
      where,
      what: "a line",
      expected: "a JSON object",
      given: value
    });
  return new Row(where, value);
}
function* textRows(text2) {
  const lines = text2.split("\n");
  if (lines.at(-1) === "")
    lines.pop();
  for (const [index, line] of lines.entries())
    yield parseRow(`line ${index + 1}`, line);
}

// node_modules/@zukhruf/evals/dist/ranking/qrels-builder.js
var QrelsBuilder = class {
  #keys;
  #grades = new Judgments();
  /** An empty key, an undefined one and a key that two roles take are each a `RangeError`, as in `JsonLinesQrels`. */
  constructor(keys) {
    this.#keys = qrelsKeys(keys, "rows of qrels");
  }
  /**
   * Adds the grade of the row. An id or a grade of another type, an empty id, a
   * grade that is no safe integer are each a `RefusedValueError` that names the
   * row, and a pair graded twice is a `RepeatedEntryError` that does.
   */
  add(row) {
    const { query, document, grade } = this.#keys;
    const value = row.field(grade);
    if (typeof value !== "number" && typeof value !== "string" && typeof value !== "bigint")
      throw row.fieldError(grade, `${WHOLE_GRADE} or its string`, value);
    this.#grades.add(row.where, row.id([query]), row.id([document]), value);
  }
  /**
   * The qrels of the rows so far. No row at all is an `EmptyQrelsError`, which
   * names no file: the reader that opened the files says their names in an error
   * of its own, with this one as the cause.
   */
  build() {
    return this.#grades.qrels();
  }
};
function qrelsKeys(keys, rows) {
  const { query, document, grade } = {
    query: "query-id",
    document: "corpus-id",
    grade: "score",
    ...keys
  };
  const all = { query, document, grade };
  checkKeys(all, rows);
  return all;
}
function checkKeys(keys, format) {
  const roles = Object.entries(keys);
  for (const [at, [role, key]] of roles.entries()) {
    if (key === void 0 || key === "")
      throw new RangeError(`The ${role} key of the ${format} is a non-empty string, not ${JSON.stringify(key)}`);
    const other = roles.slice(0, at).find(([, each]) => each === key);
    if (other !== void 0)
      throw new RangeError(`The ${format} take one key for each role, and "${key}" is the key of both ${other[0]} and ${role}`);
  }
}

// node_modules/@zukhruf/evals/dist/ranking/json-lines-qrels.js
var JsonLinesQrels = class {
  #keys;
  /** An empty key, an undefined one and a key that another role also takes are each a RangeError. */
  constructor(keys) {
    this.#keys = qrelsKeys(keys, "JSON Lines qrels");
  }
  /**
   * Reads each line as MTEB reads a row of its qrels: an id that is a number
   * is its string, and a grade is a safe integer or its string, as
   * mteb/scifact writes "1". The other fields of a line are ignored. A line
   * that is not a JSON object, an id of another type, an empty id, any other
   * grade and a pair graded twice are each a RefusedDataError that starts with
   * the line, such as `line 2: `, and text with no line is one too.
   */
  parse(text2) {
    const qrels = new QrelsBuilder(this.#keys);
    for (const row of textRows(text2))
      qrels.add(row);
    return qrels.build();
  }
  /** A line `{ query, document, grade }` for each grade under the keys, the grade a number, each ending with a newline. */
  stringify(qrels) {
    const { query, document, grade } = this.#keys;
    return gradeLines(qrels, (queryId, documentId, value) => `${JSON.stringify({ [query]: queryId, [document]: documentId, [grade]: value })}
`);
  }
};

// node_modules/@zukhruf/evals/dist/ranking/scored-document.js
function inTrecOrder(documents) {
  return documents.toSorted((left, right) => right.score - left.score || compareStrings(right.id, left.id));
}

// node_modules/@zukhruf/evals/dist/ranking/trec-lines.js
var TREC_SPACE = /[ \t\n\v\f\r]+/;
var BYTE_ORDER_MARK = String.fromCodePoint(65279);
var DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
function* trecLines(text2) {
  const lines = (text2.startsWith(BYTE_ORDER_MARK) ? text2.slice(1) : text2).split("\n");
  for (const [index, line] of lines.entries()) {
    const fields2 = line.split(TREC_SPACE).filter((field) => field !== "");
    const [first] = fields2;
    if (first === void 0 || first.startsWith("#"))
      continue;
    yield { number: index + 1, text: line, fields: fields2 };
  }
}
function holdsTrecSpace(text2) {
  const codePoints = Array.from(text2);
  return codePoints.some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return /\s/u.test(character) || code >= 28 && code <= 31 || code === 133;
  });
}
function trecId(id) {
  if (id === "" || holdsTrecSpace(id))
    throw new RangeError(`A TREC file cannot hold the id ${JSON.stringify(id)}: a reader splits a line on white space`);
  return id;
}

// node_modules/@zukhruf/evals/dist/ranking/run.js
var Run = class {
  name;
  queries;
  #ranked;
  constructor(documents, { name }) {
    if (name === "" || holdsTrecSpace(name))
      throw new RangeError(`The name of a run is one word, as a TREC run line holds it, not ${JSON.stringify(name)}`);
    const ranked = /* @__PURE__ */ new Map();
    for (const [query, scored2] of documents) {
      if (query === "")
        throw new RangeError(emptyId("A query id of the run"));
      if (scored2.length === 0)
        throw new RangeError(`The query "${query}" of the run has one document or more, not none`);
      const seen = /* @__PURE__ */ new Set();
      for (const { id, score } of scored2) {
        if (id === "")
          throw new RangeError(emptyId(`A document id of the query "${query}" of the run`));
        if (seen.has(id))
          throw new RangeError(`The run lists the document "${id}" of the query "${query}" twice`);
        seen.add(id);
        if (!Number.isFinite(score))
          throw new RangeError(`The score of the document "${id}" of the query "${query}" is a finite number, not ${score}`);
      }
      ranked.set(query, inTrecOrder(scored2).map(({ id, score }) => ({ id, score })));
    }
    this.name = name;
    this.#ranked = ranked;
    this.queries = new Set(ranked.keys());
  }
  /** The documents of the query in trec_eval's order: the score from the highest, then the greater id. */
  ranked(query) {
    const found = this.#ranked.get(query);
    if (found === void 0)
      throw new RangeError(`The run holds no query "${query}"`);
    return found;
  }
};

// node_modules/@zukhruf/evals/dist/ranking/json-lines-run.js
var JsonLinesRun = class {
  #keys;
  /** An empty key, an undefined one, and a key that another role of a line, or of an entry, also takes, are each a RangeError. */
  constructor(keys) {
    checkKeys({ query: keys.query, documents: keys.documents }, "lines of a JSON Lines run");
    checkKeys({ document: keys.document, score: keys.score }, "entries of a JSON Lines run");
    this.#keys = keys;
  }
  /**
   * Reads each line as a query and its documents, ranked by their scores as
   * trec_eval ranks them, not by their place in the list; the caller names
   * the run, as `TrecRun.parse` does. An id that is a number is its string,
   * as the JSON Lines qrels read it. A list with no entry is a query that the
   * run answered with no document, which a TREC run cannot hold, so the run
   * leaves it out, and trec_eval's `-c` scores it as a query that the run
   * lacks. The other fields are ignored. Text with no line is the run that
   * answered no query. A line that is not a JSON object, a field of another
   * type, an empty id, a query listed twice, a document listed twice for a
   * query and a score that is not finite are each a RefusedDataError that
   * starts with its line, such as `line 2: `.
   */
  parse(text2, { name }) {
    const { query, documents } = this.#keys;
    const queries = /* @__PURE__ */ new Map();
    const seen = /* @__PURE__ */ new Set();
    for (const row of textRows(text2)) {
      const queryId = row.id([query]);
      if (seen.has(queryId))
        throw new RepeatedEntryError(row.where, {
          kind: "query",
          query: queryId
        });
      seen.add(queryId);
      const list = row.field(documents);
      if (!Array.isArray(list))
        throw row.fieldError(documents, "a list of scored documents", list);
      const scored2 = this.#scored(row, queryId, list);
      if (scored2.length > 0)
        queries.set(queryId, scored2);
    }
    return new Run(queries, { name });
  }
  /** A line for each query of the run, its documents in trec_eval's order, each line ending with a newline; a run that answered no query is no line. */
  stringify(run) {
    const { query, documents, document, score } = this.#keys;
    return [...run.queries].map((queryId) => `${JSON.stringify({
      [query]: queryId,
      [documents]: run.ranked(queryId).map(({ id, score: value }) => ({
        [document]: id,
        [score]: value
      }))
    })}
`).join("");
  }
  #scored(row, queryId, list) {
    const { documents, document, score } = this.#keys;
    const ids = /* @__PURE__ */ new Set();
    return list.map((value, at) => {
      if (!isJsonObject(value))
        throw row.fieldError(`entry ${at + 1} of ${documents}`, "a JSON object", value);
      const entry = new Row(`${row.where}: entry ${at + 1} of ${documents}`, value);
      const id = entry.id([document]);
      if (ids.has(id))
        throw new RepeatedEntryError(row.where, {
          kind: "document",
          document: id,
          query: queryId
        });
      ids.add(id);
      const given = entry.field(score);
      if (typeof given !== "number")
        throw entry.fieldError(score, "a number", given);
      if (!Number.isFinite(given))
        throw entry.fieldError(score, "a finite number", given);
      return { id, score: given };
    });
  }
};

// node_modules/@zukhruf/evals/dist/ranking/json-qrels.js
var JsonQrels = class {
  parse(text2) {
    const value = parseJson(text2);
    if (!isJsonObject(value))
      throw new RefusedValueError({
        what: "the qrels",
        verb: "are",
        expected: "an object of queries",
        given: value
      });
    const grades = /* @__PURE__ */ new Map();
    for (const [query, documents] of Object.entries(value)) {
      if (!isJsonObject(documents))
        throw new RefusedValueError({
          what: `the judgments of the query "${query}"`,
          verb: "are",
          expected: "an object of documents",
          given: documents
        });
      const judged = /* @__PURE__ */ new Map();
      for (const [document, grade] of Object.entries(documents)) {
        if (typeof grade !== "number")
          throw new RefusedValueError({
            what: `the grade of "${document}" for the query "${query}"`,
            expected: WHOLE_GRADE,
            given: grade
          });
        judged.set(document, grade);
      }
      grades.set(query, judged);
    }
    return new Qrels(grades);
  }
  /** The JSON with a 2-space indent, ending with a newline. */
  stringify(qrels) {
    const object2 = Object.fromEntries([...qrels.queries].map((query) => [
      query,
      Object.fromEntries(qrels.case(query).expected)
    ]));
    return `${JSON.stringify(object2, null, 2)}
`;
  }
};

// node_modules/@zukhruf/evals/dist/ranking/json-verdicts.js
var RESULTS = ["better", "worse", "inconclusive", "untested"];
var BOUNDS = ["low", "high", "both", "none"];
var JsonVerdicts = class {
  /**
   * The result that `stringify` wrote, each difference a `DifferenceInterval`,
   * and a key that the format does not know left out. A value of another shape
   * is a RefusedValueError that names its path, such as
   * `$.verdicts[0].primary`. A value of the right shape that the rest of the
   * file does not allow is a ContradictoryResultError, the gate's rules
   * included: an open gate's primary verdict is better, and a closed gate's
   * secondary verdicts are inconclusive or untested. A tested verdict with no
   * simultaneous interval is a file written before verdicts had one (ADR 0019):
   * an OutdatedFileError, which says to compare the runs again; so is a test
   * with no marginal interval and a tested verdict with no means or no effect
   * size (ADR 0022), whose means must differ by its observed difference. A
   * better or worse verdict takes a half-line from 0, and an inconclusive one
   * two bounds, low at most high, at a level in (0, 1), or none: another
   * pairing is a ContradictoryResultError. So is a coverage that has no entry
   * for a run of the design, or has one for a run outside it, which
   * `compareRuns` never gives; it names the comparison and each such run.
   */
  parse(text2) {
    const root = object(parseJson(text2), "$");
    const design = object(root.design, "$.design");
    const declared = {
      comparison: string(root.comparison, "$.comparison"),
      evaluation: string(root.evaluation, "$.evaluation"),
      test: readTest(root.test)
    };
    const kind = oneOf(design.kind, "$.design.kind", [
      "many-to-one",
      "all-pairs"
    ]);
    if (kind === "many-to-one") {
      const manyToOne = {
        kind,
        baseline: string(design.baseline, "$.design.baseline"),
        changes: atLeastOne(design.changes, "$.design.changes", string),
        primary: string(design.primary, "$.design.primary"),
        secondaries: array(design.secondaries, "$.design.secondaries", string)
      };
      const result2 = {
        ...declared,
        design: manyToOne,
        coverage: readCoverage(root.coverage, declared.comparison, manyToOne),
        verdicts: atLeastOne(root.verdicts, "$.verdicts", changeVerdicts)
      };
      return result2;
    }
    const allPairs = {
      kind,
      systems: atLeastTwo(design.systems, "$.design.systems", string),
      measures: atLeastOne(design.measures, "$.design.measures", string)
    };
    const result = {
      ...declared,
      design: allPairs,
      coverage: readCoverage(root.coverage, declared.comparison, allPairs),
      families: array(root.families, "$.families", (value, at) => {
        const family = object(value, at);
        return {
          measure: string(family.measure, `${at}.measure`),
          pairs: array(family.pairs, `${at}.pairs`, pairVerdict)
        };
      })
    };
    return result;
  }
  /**
   * The settings first, then each run's coverage, then the verdicts: the
   * JSON with a 2-space indent, ending with a newline.
   */
  stringify(result) {
    const { comparison, evaluation, design, test, coverage, ...verdicts } = result;
    return `${JSON.stringify({ comparison, evaluation, design, test, coverage, ...verdicts }, void 0, 2)}
`;
  }
};
function refused(at, expected, value) {
  return new RefusedValueError({ what: at, expected, given: value });
}
function object(value, at) {
  if (!isJsonObject(value))
    throw refused(at, "an object", value);
  return value;
}
function string(value, at) {
  if (typeof value !== "string")
    throw refused(at, "a string", value);
  return value;
}
function number2(value, at) {
  if (typeof value !== "number")
    throw refused(at, "a number", value);
  return value;
}
function oneOf(value, at, results) {
  const found = results.find((result) => result === value);
  if (found === void 0)
    throw refused(at, oneOfWords(results), value);
  return found;
}
function oneAllowed(value, at, words, allowed2) {
  if (typeof value === "string" && words.includes(value) && !allowed2.some((word) => word === value))
    throw new ContradictoryResultError({
      at,
      expected: oneOfWords(allowed2),
      given: value
    });
  return oneOf(value, at, allowed2);
}
function array(value, at, each) {
  if (!Array.isArray(value))
    throw refused(at, "an array", value);
  return value.map((item, index) => each(item, `${at}[${index}]`));
}
function atLeastOne(value, at, each) {
  const [head, ...tail] = array(value, at, each);
  if (head === void 0)
    throw refused(at, "an array of 1 item or more", value);
  return [head, ...tail];
}
function atLeastTwo(value, at, each) {
  const [one, two, ...more] = array(value, at, each);
  if (one === void 0 || two === void 0)
    throw refused(at, "an array of 2 items or more", value);
  return [one, two, ...more];
}
function readTest(value) {
  const test = object(value, "$.test");
  return {
    resamples: number2(test.resamples, "$.test.resamples"),
    seed: number2(test.seed, "$.test.seed"),
    interval: marginalInterval2(test.interval, "$.test.interval")
  };
}
function marginalInterval2(value, at) {
  const read = object(written(value, at, "interval"), at);
  if (read.method === "percentile")
    throw new OutdatedFileError(`${at}.method`, {
      file: "verdicts",
      method: read.method
    });
  const level = number2(read.level, `${at}.level`);
  if (!(level > 0 && level < 1))
    throw refused(`${at}.level`, "a level above 0 and below 1", level);
  return {
    method: oneOf(read.method, `${at}.method`, ["bca"]),
    level,
    quantile: oneOf(read.quantile, `${at}.quantile`, quantileMethodNames)
  };
}
function readCoverage(value, comparison, design) {
  const coverage = object(value, "$.coverage");
  const k = number2(coverage.k, "$.coverage.k");
  const unjudged = Object.fromEntries(Object.entries(object(coverage.unjudged, "$.coverage.unjudged")).map(([run, share]) => [run, number2(share, `$.coverage.unjudged.${run}`)]));
  const { systems } = ComparisonDesign.from(design);
  const covered = Object.keys(unjudged);
  if (new Set(systems).symmetricDifference(new Set(covered)).size > 0)
    throw new ContradictoryResultError({
      at: "$.coverage.unjudged",
      comparison,
      compared: systems,
      covered
    });
  return { k, unjudged };
}
function counts(verdict, at) {
  return {
    name: string(verdict.name, `${at}.name`),
    improvements: number2(verdict.improvements, `${at}.improvements`),
    regressions: number2(verdict.regressions, `${at}.regressions`),
    ties: number2(verdict.ties, `${at}.ties`),
    tests: number2(verdict.tests, `${at}.tests`)
  };
}
function tested(value, at) {
  const verdict = object(value, at);
  const difference = object(verdict.difference, `${at}.difference`);
  const observed = number2(difference.observed, `${at}.difference.observed`);
  const p = number2(verdict.p, `${at}.p`);
  return {
    ...counts(verdict, at),
    result: oneOf(verdict.result, `${at}.result`, [
      "better",
      "worse",
      "inconclusive"
    ]),
    difference: new DifferenceInterval(number2(difference.low, `${at}.difference.low`), number2(difference.high, `${at}.difference.high`), observed),
    p,
    smallestP: smallestP(verdict.smallestP, `${at}.smallestP`, p),
    resamples: number2(verdict.resamples, `${at}.resamples`),
    nResamples: number2(verdict.nResamples, `${at}.nResamples`),
    means: means(verdict.means, `${at}.means`, observed),
    effectSize: effectSize(verdict.effectSize, `${at}.effectSize`)
  };
}
function written(value, at, lacks) {
  if (value === void 0)
    throw new OutdatedFileError(at, { file: "verdicts", lacks });
  return value;
}
function means(value, at, observed) {
  const read = object(written(value, at, "means"), at);
  const baseline = number2(read.baseline, `${at}.baseline`);
  const change = number2(read.change, `${at}.change`);
  if (change - baseline !== observed)
    throw new ContradictoryResultError({
      at,
      expected: `means whose difference is the observed difference (${observed})`,
      given: read
    });
  return { baseline, change };
}
function effectSize(value, at) {
  const read = object(written(value, at, "effectSize"), at);
  const kind = oneOf(read.kind, `${at}.kind`, ["standardized", "constant"]);
  if (kind === "standardized")
    return { kind, value: number2(read.value, `${at}.value`) };
  return { kind, difference: number2(read.difference, `${at}.difference`) };
}
function smallestP(value, at, p) {
  const read = number2(written(value, at, "smallestP"), at);
  if (!(read > 0 && read <= 1))
    throw refused(at, "a p above 0 and at most 1", read);
  if (!(read <= p))
    throw new ContradictoryResultError({
      at,
      expected: `a number at most p (${p})`,
      given: read
    });
  return read;
}
function scored(value, at, results) {
  const score = object(value, at);
  if (score.result === "untested") {
    const verdict = object(score.verdict, `${at}.verdict`);
    return {
      verdict: {
        ...counts(verdict, `${at}.verdict`),
        result: oneAllowed(verdict.result, `${at}.verdict.result`, RESULTS, [
          "untested"
        ])
      },
      result: "untested"
    };
  }
  return adjusted(score, at, results);
}
var allowed = (verdict, results) => results.some((result) => result === verdict.result);
function adjusted(value, at, results) {
  const score = object(value, at);
  const verdict = tested(score.verdict, `${at}.verdict`);
  const adjustedP = number2(score.adjusted, `${at}.adjusted`);
  const result = oneAllowed(score.result, `${at}.result`, RESULTS, results);
  const read = result === "inconclusive" ? {
    verdict,
    adjusted: adjustedP,
    result,
    simultaneous: twoSided(score.simultaneous, `${at}.simultaneous`)
  } : {
    verdict,
    adjusted: adjustedP,
    result,
    simultaneous: halfLine(score.simultaneous, `${at}.simultaneous`)
  };
  if (!allowed(read, results))
    throw refused(`${at}.result`, oneOfWords(results), result);
  return read;
}
function interval2(value, at) {
  return object(written(value, at, "simultaneous"), at);
}
function twoSided(value, at) {
  const read = interval2(value, at);
  const bounds = oneAllowed(read.bounds, `${at}.bounds`, BOUNDS, [
    "both",
    "none"
  ]);
  if (bounds === "none")
    return { bounds };
  const alpha = number2(written(read.alpha, `${at}.alpha`, "alpha"), `${at}.alpha`);
  if (!(alpha > 0 && alpha < 1))
    throw refused(`${at}.alpha`, "a level above 0 and below 1", alpha);
  const low = number2(read.low, `${at}.low`);
  const high = number2(read.high, `${at}.high`);
  if (!(low <= high))
    throw new ContradictoryResultError({
      at: `${at}.high`,
      expected: `a number at least low (${low})`,
      given: high
    });
  return { bounds, alpha, low, high };
}
function halfLine(value, at) {
  const read = interval2(value, at);
  const bounds = oneAllowed(read.bounds, `${at}.bounds`, BOUNDS, [
    "low",
    "high"
  ]);
  if (bounds === "low")
    return { bounds, low: zero(read.low, `${at}.low`) };
  return { bounds, high: zero(read.high, `${at}.high`) };
}
function zero(value, at) {
  if (typeof value === "number" && value !== 0)
    throw new ContradictoryResultError({ at, expected: "0", given: value });
  if (value !== 0)
    throw refused(at, "0", value);
  return value;
}
function changeVerdicts(value, at) {
  const change = object(value, at);
  const ids = {
    baseline: string(change.baseline, `${at}.baseline`),
    change: string(change.change, `${at}.change`),
    family: number2(change.family, `${at}.family`)
  };
  const gate = oneOf(change.gate, `${at}.gate`, ["open", "closed"]);
  if (gate === "open")
    return {
      ...ids,
      gate,
      primary: adjusted(change.primary, `${at}.primary`, ["better"]),
      secondaries: array(change.secondaries, `${at}.secondaries`, (item, path) => scored(item, path, ["better", "worse", "inconclusive"]))
    };
  return {
    ...ids,
    gate,
    primary: scored(change.primary, `${at}.primary`, ["worse", "inconclusive"]),
    secondaries: array(change.secondaries, `${at}.secondaries`, (item, path) => scored(item, path, ["inconclusive"]))
  };
}
function pairVerdict(value, at) {
  const pair = object(value, at);
  return {
    first: string(pair.first, `${at}.first`),
    second: string(pair.second, `${at}.second`),
    ...scored(pair, at, ["better", "worse", "inconclusive"])
  };
}

// node_modules/@zukhruf/evals/dist/ranking/normalized-dcg.js
var NormalizedDcg = class {
  higherIsBetter = true;
  name;
  #k;
  #judgedOnly;
  constructor(given) {
    const options = given;
    const { k, judgedOnly = false } = options;
    this.#k = cutoff(k);
    this.#judgedOnly = judgedOnly;
    this.name = irMeasuresName("nDCG", options, ["k", "judgedOnly"]);
  }
  score(ranking) {
    const { grades, ideal } = scoredRanking(ranking, this.#judgedOnly);
    return new Ratio(discountedGain(grades.slice(0, this.#k)), discountedGain(ideal.slice(0, this.#k)));
  }
};
function discountedGain(grades) {
  let sum = 0;
  for (const [index, grade] of grades.entries())
    if (grade !== void 0 && grade > 0)
      sum += grade / Math.log2(index + 2);
  return sum;
}

// node_modules/@zukhruf/evals/dist/ranking/ranked-matches.js
var RankedMatches = class {
  #k;
  #judgedOnly;
  #level;
  constructor({ k, judgedOnly = false, relevanceLevel: level = 1 }) {
    this.#k = cutoff(k);
    this.#judgedOnly = judgedOnly;
    this.#level = relevanceLevel(level);
  }
  counts(ranking) {
    const scored2 = scoredRanking(ranking, this.#judgedOnly);
    return new Counts({
      hits: scored2.grades.slice(0, this.#k).filter((grade) => isRelevant(grade, this.#level)).length,
      actual: this.#k,
      expected: scored2.relevant(this.#level)
    });
  }
};

// node_modules/@zukhruf/evals/dist/ranking/ranked-precision.js
var RankedPrecision = class {
  higherIsBetter = true;
  name;
  #precision;
  constructor(given) {
    const options = given;
    this.#precision = new Precision(new RankedMatches(options));
    this.name = irMeasuresName("P", options, everyOption);
  }
  score(ranking) {
    return this.#precision.score(ranking);
  }
};

// node_modules/@zukhruf/evals/dist/ranking/ranked-recall.js
var RankedRecall = class {
  higherIsBetter = true;
  name;
  #recall;
  constructor(given) {
    const options = given;
    this.#recall = new Recall(new RankedMatches(options));
    this.name = irMeasuresName("R", options, everyOption);
  }
  score(ranking) {
    return this.#recall.score(ranking);
  }
};

// node_modules/@zukhruf/evals/dist/ranking/reciprocal-rank.js
var ReciprocalRank = class {
  higherIsBetter = true;
  name;
  #k;
  #judgedOnly;
  #level;
  constructor(given) {
    const options = given;
    const k = options?.k;
    this.#k = k === void 0 ? Infinity : cutoff(k);
    this.#judgedOnly = options?.judgedOnly ?? false;
    this.#level = relevanceLevel(options?.relevanceLevel ?? 1);
    this.name = irMeasuresName("RR", options, everyOption);
  }
  score(ranking) {
    const scored2 = scoredRanking(ranking, this.#judgedOnly);
    if (scored2.relevant(this.#level) === 0)
      return new Ratio(0, 0);
    const index = scored2.grades.slice(0, this.#k).findIndex((grade) => isRelevant(grade, this.#level));
    return index === -1 ? new Ratio(0, 1) : new Ratio(1, index + 1);
  }
};

// node_modules/@zukhruf/evals/dist/ranking/unjudged.js
var Unjudged = class {
  higherIsBetter = false;
  name;
  #k;
  constructor(given) {
    const options = given;
    this.#k = cutoff(options.k);
    this.name = irMeasuresName("Unjudged", options, ["k"]);
  }
  score({ grades }) {
    return new Ratio(grades.slice(0, this.#k).filter((grade) => !isJudged(grade)).length, this.#k);
  }
};

// node_modules/@zukhruf/evals/dist/ranking/parse-measure.js
var ndcg = {
  cutoff: "required",
  params: ["judged_only"],
  build: (k, { judgedOnly }) => new NormalizedDcg({
    k,
    ...judgedOnly === void 0 ? {} : { judgedOnly }
  })
};
var precision = {
  cutoff: "required",
  params: ["rel", "judged_only"],
  build: (k, params) => new RankedPrecision({ k, ...params })
};
var recall = {
  cutoff: "required",
  params: ["rel", "judged_only"],
  build: (k, params) => new RankedRecall({ k, ...params })
};
var reciprocalRank = {
  cutoff: "optional",
  params: ["rel", "judged_only"],
  build: (k, params) => new ReciprocalRank({ ...k === void 0 ? {} : { k }, ...params })
};
var averagePrecision = {
  cutoff: "optional",
  params: ["rel", "judged_only"],
  build: (k, params) => new AveragePrecision({ ...k === void 0 ? {} : { k }, ...params })
};
var bpref = {
  cutoff: "none",
  params: ["rel"],
  build: ({ relevanceLevel: relevanceLevel2 }) => new BinaryPreference(relevanceLevel2 === void 0 ? {} : { relevanceLevel: relevanceLevel2 })
};
var BASES = /* @__PURE__ */ new Map([
  ["nDCG", ndcg],
  ["NDCG", ndcg],
  ["P", precision],
  ["Precision", precision],
  ["R", recall],
  ["Recall", recall],
  ["RR", reciprocalRank],
  ["MRR", reciprocalRank],
  ["AP", averagePrecision],
  ["MAP", averagePrecision],
  [
    "Success",
    {
      cutoff: "required",
      params: ["rel", "judged_only"],
      build: (k, params) => new HitRate({ k, ...params })
    }
  ],
  ["Bpref", bpref],
  ["BPref", bpref],
  [
    "infAP",
    {
      cutoff: "none",
      params: ["rel"],
      build: ({ relevanceLevel: relevanceLevel2 }) => new InferredAveragePrecision(relevanceLevel2 === void 0 ? {} : { relevanceLevel: relevanceLevel2 })
    }
  ],
  [
    "Unjudged",
    {
      cutoff: "required",
      params: [],
      build: (k) => new Unjudged({ k })
    }
  ]
]);
var NAME = /^(?<base>[a-z_]\w*)(?:\((?<params>[^()]*)\))?(?:@(?<k>.*))?$/i;
var WHOLE_NUMBER2 = /^(?:0|[1-9]\d*)$/;
function parseMeasure(name) {
  const parts = NAME.exec(name)?.groups;
  const baseName = parts?.base ?? "";
  const base = BASES.get(baseName);
  if (parts === void 0 || base === void 0)
    throw new RangeError(`${JSON.stringify(name)} is not the name of a measure: write a base of ${[...BASES.keys()].join(", ")}, its params in parentheses, then @ and its cut-off, as nDCG@10 or P(rel=2)@5`);
  const params = parsedParams(name, base, parts.params);
  const k = parts.k === void 0 ? void 0 : wholeNumber(name, "@", parts.k);
  try {
    switch (base.cutoff) {
      case "required":
        if (k === void 0)
          throw new RangeError(`${baseName} needs a cut-off, as ${baseName}@10`);
        return base.build(k, params);
      case "optional":
        return base.build(k, params);
      case "none":
        if (k !== void 0)
          throw new RangeError(`${baseName} takes no cut-off`);
        return base.build(params);
    }
  } catch (error) {
    if (!(error instanceof RangeError))
      throw error;
    throw new RangeError(`${name}: ${error.message}`, { cause: error });
  }
}
function parsedParams(name, base, text2) {
  let params = {};
  const given = /* @__PURE__ */ new Set();
  for (const param of text2 === void 0 ? [] : text2.split(",")) {
    const at = param.indexOf("=");
    const key = param.slice(0, at);
    const value = param.slice(at + 1);
    if (at === -1 || !base.params.some((each) => each === key))
      throw new RangeError(`${name}: ${JSON.stringify(param)} is not a param of its base, which takes ${base.params.length === 0 ? "none" : base.params.map((each) => `${each}=\u2026`).join(" and ")}`);
    if (given.has(key))
      throw new RangeError(`${name} gives the param ${key} twice`);
    given.add(key);
    if (key === "rel")
      params = { ...params, relevanceLevel: wholeNumber(name, key, value) };
    else if (value === "True" || value === "False")
      params = { ...params, judgedOnly: value === "True" };
    else
      throw new RangeError(`${name}: judged_only is True or False, not ${JSON.stringify(value)}`);
  }
  return params;
}
function wholeNumber(name, of, value) {
  if (!WHOLE_NUMBER2.test(value))
    throw new RangeError(`${name}: ${of} takes a whole number, not ${JSON.stringify(value)}`);
  return Number(value);
}

// node_modules/@zukhruf/evals/dist/ranking/ranking-comparer.js
var RankingComparer = class _RankingComparer {
  compare(actual, testCase) {
    return new Ranking(_RankingComparer.#ids(actual), testCase.expected);
  }
  static #ids(actual) {
    const value = typeof actual === "string" ? _RankingComparer.#parse(actual) : actual;
    if (Array.isArray(value)) {
      if (value.every((id) => typeof id === "string"))
        return value;
      if (value.every(isScored))
        return inTrecOrder(value).map(({ id }) => id);
    }
    throw new TypeError(`An actual answer is a list of ids or of { id, score }, or its JSON text, not ${JSON.stringify(actual)}`);
  }
  static #parse(text2) {
    try {
      return JSON.parse(text2);
    } catch (error) {
      if (error instanceof SyntaxError)
        return void 0;
      throw error;
    }
  }
};
function isScored(value) {
  return typeof value === "object" && value !== null && "id" in value && typeof value.id === "string" && "score" in value && typeof value.score === "number" && Number.isFinite(value.score);
}

// node_modules/@zukhruf/evals/dist/ranking/run-samples.js
var RunSamples = class {
  #samples;
  constructor(run, { qrels, scorer, queries }) {
    const counted = [...qrels.queries].filter((query) => queries === "complete" || run.queries.has(query));
    this.#samples = counted.map((query) => {
      const testCase = qrels.case(query);
      const answer = run.queries.has(query) ? run.ranked(query) : [];
      return {
        test: query,
        epoch: 0,
        case: testCase,
        scorecard: scorer.score(answer, testCase),
        metadata: {},
        outcome: "answered",
        answer
      };
    });
  }
  [Symbol.iterator]() {
    return this.#samples.values();
  }
};

// node_modules/@zukhruf/evals/dist/ranking/relevance-evaluator.js
var RelevanceEvaluator = class {
  #qrels;
  #scorer;
  constructor(qrels, measures) {
    this.#qrels = qrels;
    this.#scorer = new ScorerSet(Object.fromEntries(byName(measures).entries().map(([name, measure]) => [
      name,
      new SampleAveraged(measure, { whenEmpty: 0 })
    ])), { comparer: new RankingComparer() });
  }
  /**
   * The value of each measure for each judged query, in the order of the
   * qrels, and its mean over them.
   */
  evaluate(run) {
    const samples = new RunSamples(run, {
      qrels: this.#qrels,
      scorer: this.#scorer,
      queries: "complete"
    });
    const totals = new Totals();
    const scores = /* @__PURE__ */ new Map();
    for (const { test, scorecard } of samples) {
      totals.add(scorecard, 1);
      for (const [name, ratio] of scorecard.ratios)
        scores.getOrInsertComputed(name, () => /* @__PURE__ */ new Map()).set(test, ratio.value);
    }
    return {
      run: run.name,
      scores,
      meanScores: new Map(scores.keys().map((name) => [name, totals.get(name).value]))
    };
  }
};

// node_modules/@zukhruf/evals/dist/ranking/compare-runs.js
function compareRuns(declared, scores, measures, coverage) {
  const named = byName(measures);
  const comparison = seededComparison(declared.test);
  const design = ComparisonDesign.from(declared.design);
  const covered = {
    k: coverage.k,
    unjudged: Object.fromEntries(design.systems.map((system) => {
      const unjudged = coverage.unjudged[system];
      if (unjudged === void 0)
        throw new TypeError(`${declared.comparison} compares ${system}, and no coverage is of it; coverage of: ${Object.keys(coverage.unjudged).join(", ")}`);
      return [system, unjudged];
    }))
  };
  const identified = runExperiments(declared.comparison, scores, design.systems, design.measures);
  const score = (name) => {
    const measure = named.get(name);
    if (measure === void 0)
      throw new TypeError(`${declared.comparison} compares ${name}, and no measure is of it; measures: ${[...named.keys()].join(", ")}`);
    return { name, higherIsBetter: measure.higherIsBetter };
  };
  return {
    ...declared,
    test: { ...declared.test, interval: marginalInterval },
    coverage: covered,
    ...design.verdicts(comparison, { experiment: identified, score })
  };
}

// node_modules/@zukhruf/evals/dist/ranking/trec-qrels.js
var TrecQrels = class {
  parse(text2) {
    const grades = new Judgments();
    for (const { number: number3, text: line, fields: fields2 } of trecLines(text2)) {
      const [query, , document, grade] = fields2;
      if (fields2.length !== 4 || query === void 0 || document === void 0 || grade === void 0)
        throw new FieldCountError({
          where: `line ${number3}`,
          format: "trec-qrels",
          given: fields2.length,
          line
        });
      grades.add(`line ${number3}`, query, document, grade);
    }
    return grades.qrels();
  }
  /** TREC qrels lines, `query 0 document grade`, each ending with a newline. */
  stringify(qrels) {
    return gradeLines(qrels, (query, document, grade) => `${trecId(query)} 0 ${trecId(document)} ${grade}
`);
  }
};

// node_modules/@zukhruf/evals/dist/ranking/trec-run.js
var TrecRun = class {
  /**
   * Reads the lines as trec_eval reads them: the iteration and the rank are
   * dropped, and a field after the name is ignored. The caller names the run,
   * as ranx's `Run.from_file(path, name=...)` does, since a file with no line
   * holds no name: text with no line is the run that answered no query, and
   * a line whose name is another is an `OtherRunError`. Each line that this
   * refuses is a `RefusedDataError`.
   */
  parse(text2, { name }) {
    const scores = /* @__PURE__ */ new Map();
    for (const { number: number3, text: line, fields: fields2 } of trecLines(text2)) {
      const where = `line ${number3}`;
      const [query, , document, , score, runName] = fields2;
      if (query === void 0 || document === void 0 || score === void 0 || runName === void 0)
        throw new FieldCountError({
          where,
          format: "trec-run",
          given: fields2.length,
          line
        });
      if (runName !== name)
        throw new OtherRunError(where, runName, name);
      const value = Number(score);
      if (!DECIMAL.test(score) || !Number.isFinite(value))
        throw new RefusedValueError({
          where,
          what: `the score of "${document}"`,
          expected: "a finite decimal number",
          given: score
        });
      const scored2 = scores.get(query) ?? /* @__PURE__ */ new Map();
      if (scored2.has(document))
        throw new RepeatedEntryError(where, {
          kind: "document",
          document,
          query
        });
      scores.set(query, scored2.set(document, value));
    }
    return new Run(new Map(scores.entries().map(([query, scored2]) => [
      query,
      [...scored2].map(([id, score]) => ({ id, score }))
    ])), { name });
  }
  /** `query Q0 document rank score name` lines in trec_eval's order with the rank from 1, each ending with a newline; a run that answered no query is no line. */
  stringify(run) {
    return [...run.queries].flatMap((query) => run.ranked(query).map(({ id, score }, place) => `${trecId(query)} Q0 ${trecId(id)} ${place + 1} ${score} ${run.name}
`)).join("");
  }
};

// scripts/ranking-files.ts
import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";
var defaultFields = {
  "grades.query": "query",
  "grades.doc": "ref",
  "grades.grade": "grade",
  "run.query": "query",
  "run.list": "top",
  "run.doc": "ref",
  "run.score": "score"
};
function jsonLinesFormats(fields2) {
  return {
    qrels: new JsonLinesQrels({
      query: fields2["grades.query"],
      document: fields2["grades.doc"],
      grade: fields2["grades.grade"]
    }),
    run: new JsonLinesRun({
      query: fields2["run.query"],
      documents: fields2["run.list"],
      document: fields2["run.doc"],
      score: fields2["run.score"]
    })
  };
}
async function text(path) {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (!isErrno(error, "ENOENT")) throw error;
    throw new RefusedError(`No file at ${path}.`, { cause: error });
  }
}
async function readQrels(path, jsonLines) {
  const format = {
    ".jsonl": jsonLines,
    ".json": new JsonQrels(),
    ".tsv": new BeirQrels()
  }[extname(path)] ?? new TrecQrels();
  const read = await text(path);
  try {
    return format.parse(read);
  } catch (error) {
    if (!(error instanceof RefusedDataError)) throw error;
    throw new RefusedError(`${path}: ${error.message}`, { cause: error });
  }
}
function runArgument(argument) {
  const at = argument.indexOf("=");
  if (at > 0) {
    return { name: argument.slice(0, at), path: argument.slice(at + 1) };
  }
  return { name: basename(argument, extname(argument)), path: argument };
}
async function readRun({ name, path }, jsonLines) {
  const format = extname(path) === ".jsonl" ? jsonLines : new TrecRun();
  const read = await text(path);
  try {
    return format.parse(read, { name });
  } catch (error) {
    if (!(error instanceof RefusedDataError || error instanceof RangeError)) {
      throw error;
    }
    throw new RefusedError(
      `${path}: ${error.message}${format instanceof TrecRun ? `; a TREC run's lines carry its name: pass NAME=${path} with that name` : ""}`,
      { cause: error }
    );
  }
}

// scripts/score.ts
var defaultMeasures = ["nDCG@10", "RR@10", "Unjudged@10"];
var measureBases = [
  "nDCG",
  "P",
  "R",
  "RR",
  "AP",
  "Success",
  "Bpref",
  "infAP",
  "Unjudged"
];
var resamples = 1e4;
var usage = `Usage: node scripts/dist/score.mjs --qrels GRADES RUN [RUN...] [--measure NAME]... [--depth 10] [--per-query] [--json PATH] [--baseline RUN] [--seed 1] [--field ROLE=KEY]...

Scores stored runs against their grades with @zukhruf/evals/ranking, which
matches trec_eval and pytrec_eval, instead of an eval's own scorer. Each run
is scored on every judged query, as trec_eval -c does: a judged query the run
lacks scores 0, and a query the grades do not judge is not scored.

GRADES is read by its extension:
  .jsonl   a JSON object a line: {"query": "q1", "ref": "doc-7", "grade": 2}
  .json    ranx's qrels JSON: {"q1": {"doc-7": 2}}
  .tsv     BEIR's qrels: a header line, then query-id<TAB>corpus-id<TAB>score
  other    TREC qrels: query iteration document grade
A grade is a whole number: 0 is judged not relevant, 1 or more relevant (nDCG
reads the grade as its gain), below 0 is unjudged.

Each RUN is PATH or NAME=PATH; the run's name is NAME, else the file name
without its extension. It is read by its extension:
  .jsonl   a JSON object a line: {"query": "q1", "top": [{"ref": "doc-7", "score": 0.93}]}
  other    TREC run: query iteration document rank score name, where name
           must be the run's name
The documents of a query are ranked by score, highest first, ties by the
greater id, as trec_eval ranks them, not by their place in the list.

  --qrels PATH         the grades (required)
  --measure NAME       a measure, repeatable, in ir_measures' names as the
                       package prints them (default ${defaultMeasures.join(", ")}):
                       ${measureBases.join(", ")}, params rel=N and
                       judged_only=True, a cut-off @k; as nDCG@10, R@100, P@10,
                       RR@10, P(rel=2)@5, nDCG(judged_only=True)@10
  --depth K            the depth the grades were pooled to: the table always
                       shows Unjudged@K, the share of a run's top K that no
                       grade judges; those documents score as not relevant,
                       so a high share understates the run (default 10)
  --per-query          also print each judged query's value of each measure
  --json PATH          write the scores as JSON (shape below)
  --baseline RUN       with two runs or more: compare each other run with
                       this one, paired query by query (compareRuns of
                       @zukhruf/evals, ManyToOneVerdicts: the first measure
                       is primary and gates the others), with the difference,
                       its simultaneous interval, the adjusted p and better |
                       worse | inconclusive | untested; ${resamples} paired
                       bootstrap and permutation resamples
  --seed N             seeds the comparison's resamples (default 1)
  --field ROLE=KEY     a .jsonl file's key for ROLE, repeatable; the roles
                       and their defaults: grades.query=query,
                       grades.doc=ref, grades.grade=grade, run.query=query,
                       run.list=top, run.doc=ref, run.score=score; as
                       --field grades.query=query-id --field
                       grades.doc=corpus-id --field grades.grade=score for
                       MTEB's JSON Lines qrels
  -h, --help           print this help

--json PATH writes
  {
    "qrels": "<GRADES>", "queries": <judged queries>,
    "noRelevant": <judged queries that grade no document above 0>,
    "measures": [<NAME>...],
    "coverage": { "k": <K>, "unjudged": { "<run>": <mean Unjudged@K> } },
    "runs": { "<run>": { "answered": <judged queries the run holds>,
                         "mean": { "<measure>": <mean> },
                         "scores": { "<measure>": { "<query>": <value> } } } },
    "comparison": <the verdicts as @zukhruf/evals JsonVerdicts writes them>
  }
"comparison" only with --baseline. runs.<run>.scores holds the --measure
measures only, in the shape a quality experiment's measure returns,
{ [measure]: { [case id]: score } }: a measure writes the configuration's run,
scores it and returns those scores, its measures the same names (Unjudged@K
with higherIsBetter false, the others true):

  const out = join(directory, 'score.json');
  await promisify(execFile)(process.execPath, [scoreMjs, '--qrels',
    'grades.jsonl', \`candidate=\${runFile}\`, '--measure', 'nDCG@10',
    '--json', out]);
  return JSON.parse(await readFile(out, 'utf8')).runs.candidate.scores;

Example: bm25 and hybrid retrieval's runs on four graded queries, bm25 the
baseline; bm25 answered q1 to q3, so q4 scores 0 for it:

  node scripts/dist/score.mjs --qrels grades.jsonl runs/bm25.jsonl \\
    runs/hybrid.jsonl --baseline bm25 --json score.json

  4 judged queries; a run scores 0 on a judged query it lacks (trec_eval -c).

  | run | answered | nDCG@10 | RR@10 | Unjudged@10 |
  | --- | --- | --- | --- | --- |
  | bm25 | 3 | 0.5304 | 0.5 | 0.025 |
  | hybrid | 4 | 0.9077 | 0.875 | 0.025 |

  Unjudged@10: the share of a run's top 10 that no grade judges; ...

  Against bm25, paired by query (nDCG@10 is primary and gates the others; 10000 resamples, seed 1):

  | configuration | measure | difference | simultaneous interval | adjusted p | verdict |
  | --- | --- | --- | --- | --- | --- |
  | hybrid | nDCG@10 | +0.3773 | [+0.197, +0.565] at 95% | 0.1250 | inconclusive |
  | hybrid | RR@10 | +0.375 | (\u2212\u221E, \u221E) | 0.5000 | inconclusive |
  | hybrid | Unjudged@10 | 0 | (\u2212\u221E, \u221E) | 1.0000 | inconclusive |

  Four pairs reach no p below 0.125, so even a gain of 0.38 is inconclusive.`;
function misuse(message) {
  console.error(`${message}

${usage}`);
  process.exit(2);
}
var isRole = (role) => Object.hasOwn(defaultFields, role);
function fields(given) {
  let roles = defaultFields;
  for (const field of given) {
    const at = field.indexOf("=");
    const role = field.slice(0, at);
    if (at < 1 || at === field.length - 1 || !isRole(role)) {
      misuse(
        `--field takes ROLE=KEY with ROLE one of ${Object.keys(defaultFields).join(", ")}, not "${field}".`
      );
    }
    roles = { ...roles, [role]: field.slice(at + 1) };
  }
  return roles;
}
function wholeNumber2(flag, value, least) {
  const parsed = Number(value);
  if (!/^\d+$/.test(value) || parsed < least) {
    misuse(
      `${flag} must be a whole number of at least ${least}, not "${value}".`
    );
  }
  return parsed;
}
var record = (map) => Object.fromEntries(map);
function table(qrels, runs, evaluations, names) {
  return [
    `| run | answered | ${names.join(" | ")} |`,
    `| --- | --- | ${names.map(() => "---").join(" | ")} |`,
    ...evaluations.map(
      (evaluation, at) => `| ${evaluation.run} | ${answered(qrels, runs[at])} | ${names.map((name) => number(evaluation.meanScores.get(name) ?? Number.NaN)).join(" | ")} |`
    )
  ].join("\n");
}
function perQuery(evaluations, names) {
  return [
    `| run | query | ${names.join(" | ")} |`,
    `| --- | --- | ${names.map(() => "---").join(" | ")} |`,
    ...evaluations.flatMap(
      ({ run, scores }) => [...scores.get(names[0] ?? "")?.keys() ?? []].map(
        (query) => `| ${run} | ${query} | ${names.map((name) => number(scores.get(name)?.get(query) ?? Number.NaN)).join(" | ")} |`
      )
    )
  ].join("\n");
}
var answered = (qrels, run) => run === void 0 ? 0 : qrels.queries.values().filter((query) => run.queries.has(query)).toArray().length;
async function main() {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      qrels: { type: "string" },
      measure: { type: "string", multiple: true },
      depth: { type: "string", default: "10" },
      "per-query": { type: "boolean", default: false },
      json: { type: "string" },
      baseline: { type: "string" },
      seed: { type: "string", default: "1" },
      field: { type: "string", multiple: true, default: [] },
      help: { type: "boolean", short: "h" }
    }
  });
  if (options.help) {
    console.log(usage);
    return;
  }
  if (options.qrels === void 0) misuse("--qrels GRADES is required.");
  if (positionals.length === 0) misuse("Give one run file or more.");
  const depth = wholeNumber2("--depth", options.depth, 1);
  const seed = wholeNumber2("--seed", options.seed, 0);
  let jsonLines;
  try {
    jsonLines = jsonLinesFormats(fields(options.field));
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    misuse(`--field: ${error.message}`);
  }
  const measures = [];
  for (const name of options.measure ?? defaultMeasures) {
    let measure;
    try {
      measure = parseMeasure(name);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      misuse(error.message);
    }
    if (measure.name !== name) {
      misuse(
        `${name} is not the name of a measure; @zukhruf/evals names it ${measure.name}`
      );
    }
    measures.push(measure);
  }
  const declared = new Set(measures.map(({ name }) => name));
  if (declared.size !== measures.length) {
    misuse("--measure names one measure twice.");
  }
  const arguments_ = positionals.map(runArgument);
  const names = arguments_.map(({ name }) => name);
  const twice = names.filter((name, at) => names.indexOf(name) !== at);
  if (twice.length > 0) {
    misuse(`Two runs are named ${twice.join(", ")}: name each with NAME=PATH.`);
  }
  if (options.baseline !== void 0) {
    if (!names.includes(options.baseline)) {
      misuse(
        `--baseline ${options.baseline} names no run; the runs are ${names.join(", ")}.`
      );
    }
    if (names.length < 2) misuse("--baseline compares two runs or more.");
  }
  const qrelsPath = resolve(options.qrels);
  const qrels = await readQrels(qrelsPath, jsonLines.qrels);
  const runs = await Promise.all(
    arguments_.map(
      ({ name, path }) => readRun({ name, path: resolve(path) }, jsonLines.run)
    )
  );
  const coverageMeasure = new Unjudged({ k: depth });
  const evaluated = declared.has(coverageMeasure.name) ? measures : [...measures, coverageMeasure];
  const evaluator = new RelevanceEvaluator(qrels, evaluated);
  const evaluations = runs.map((run) => evaluator.evaluate(run));
  const coverage = {
    k: depth,
    unjudged: Object.fromEntries(
      evaluations.map(({ run, meanScores }) => [
        run,
        meanScores.get(coverageMeasure.name) ?? Number.NaN
      ])
    )
  };
  const evaluatedNames = evaluated.map(({ name }) => name);
  const noRelevant = qrels.queries.values().filter(
    (query) => qrels.case(query).expected.values().every((grade) => grade <= 0)
  ).toArray().length;
  console.log(
    `${qrels.queries.size} judged queries${noRelevant === 0 ? "" : `, ${noRelevant} of them grading no document above 0: no run can score on it`}; a run scores 0 on a judged query it lacks (trec_eval -c).
`
  );
  console.log(table(qrels, runs, evaluations, evaluatedNames));
  console.log(
    `
${coverageMeasure.name}: the share of a run's top ${depth} that no grade judges; those documents score as not relevant, so a high share understates the run.`
  );
  if (options["per-query"]) {
    console.log(`
${perQuery(evaluations, evaluatedNames)}`);
  }
  let comparison;
  if (options.baseline !== void 0) {
    const { baseline } = options;
    const [first, ...others] = names.filter((name) => name !== baseline);
    const [primary, ...secondaries] = measures;
    if (first === void 0 || primary === void 0) {
      throw new RangeError("A comparison needs a change and a measure.");
    }
    const result = compareRuns(
      {
        comparison: "score",
        evaluation: basename2(qrelsPath),
        test: { resamples, seed },
        design: {
          kind: "many-to-one",
          baseline,
          changes: [first, ...others],
          primary: primary.name,
          secondaries: secondaries.map(({ name }) => name)
        }
      },
      evaluations,
      measures,
      coverage
    );
    if ("verdicts" in result) {
      console.log(
        `
Against ${baseline}, paired by query (${primary.name} is primary and gates the others; ${resamples} resamples, seed ${seed}):
`
      );
      console.log(verdictsMarkdown(result));
    }
    comparison = JSON.parse(new JsonVerdicts().stringify(result));
  }
  if (options.json !== void 0) {
    await atomicWrite(
      resolve(options.json),
      `${JSON.stringify(
        {
          qrels: qrelsPath,
          queries: qrels.queries.size,
          noRelevant,
          measures: measures.map(({ name }) => name),
          coverage,
          runs: Object.fromEntries(
            evaluations.map((evaluation, at) => [
              evaluation.run,
              {
                answered: answered(qrels, runs[at]),
                mean: Object.fromEntries(
                  measures.map(({ name }) => [
                    name,
                    evaluation.meanScores.get(name)
                  ])
                ),
                scores: Object.fromEntries(
                  measures.map(({ name }) => [
                    name,
                    record(evaluation.scores.get(name) ?? /* @__PURE__ */ new Map())
                  ])
                )
              }
            ])
          ),
          comparison
        },
        null,
        2
      )}
`,
      { clock: globalThis }
    );
  }
}
try {
  await main();
} catch (error) {
  if (!(error instanceof RefusedError)) throw error;
  console.error(error.message);
  process.exit(1);
}
