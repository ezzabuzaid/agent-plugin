import { basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import {
  type Coverage,
  JsonVerdicts,
  type Measure,
  type Qrels,
  RelevanceEvaluator,
  type Run,
  type RunEvaluation,
  Unjudged,
  compareRuns,
  parseMeasure,
} from '@zukhruf/evals/ranking';
import { atomicWrite } from '@zukhruf/fs';

import { verdictsMarkdown } from './compare-quality.ts';
import { RefusedError, number } from './format.ts';
import {
  type Fields,
  defaultFields,
  jsonLinesFormats,
  readQrels,
  readRun,
  runArgument,
} from './ranking-files.ts';

const defaultMeasures = ['nDCG@10', 'RR@10', 'Unjudged@10'];
// The canonical bases of parseMeasure, for --help: @zukhruf/evals exports no list of them.
const measureBases = [
  'nDCG',
  'P',
  'R',
  'RR',
  'AP',
  'Success',
  'Bpref',
  'infAP',
  'Unjudged',
];
const resamples = 10_000;

const usage = `Usage: node scripts/dist/score.mjs --qrels GRADES RUN [RUN...] [--measure NAME]... [--depth 10] [--per-query] [--json PATH] [--baseline RUN] [--seed 1] [--field ROLE=KEY]...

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
                       package prints them (default ${defaultMeasures.join(', ')}):
                       ${measureBases.join(', ')}, params rel=N and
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
  | hybrid | RR@10 | +0.375 | (−∞, ∞) | 0.5000 | inconclusive |
  | hybrid | Unjudged@10 | 0 | (−∞, ∞) | 1.0000 | inconclusive |

  Four pairs reach no p below 0.125, so even a gain of 0.38 is inconclusive.`;

function misuse(message: string): never {
  console.error(`${message}\n\n${usage}`);
  process.exit(2);
}

const isRole = (role: string): role is keyof Fields =>
  Object.hasOwn(defaultFields, role);

function fields(given: readonly string[]): Fields {
  let roles = defaultFields;
  for (const field of given) {
    const at = field.indexOf('=');
    const role = field.slice(0, at);
    if (at < 1 || at === field.length - 1 || !isRole(role)) {
      misuse(
        `--field takes ROLE=KEY with ROLE one of ${Object.keys(defaultFields).join(', ')}, not "${field}".`,
      );
    }
    roles = { ...roles, [role]: field.slice(at + 1) };
  }
  return roles;
}

function wholeNumber(flag: string, value: string, least: number): number {
  const parsed = Number(value);
  if (!/^[0-9]+$/.test(value) || parsed < least) {
    misuse(
      `${flag} must be a whole number of at least ${least}, not "${value}".`,
    );
  }
  return parsed;
}

const record = (map: ReadonlyMap<string, number>) => Object.fromEntries(map);

function table(
  qrels: Qrels,
  runs: readonly Run[],
  evaluations: readonly RunEvaluation[],
  names: readonly string[],
): string {
  return [
    `| run | answered | ${names.join(' | ')} |`,
    `| --- | --- | ${names.map(() => '---').join(' | ')} |`,
    ...evaluations.map(
      (evaluation, at) =>
        `| ${evaluation.run} | ${answered(qrels, runs[at])} | ${names.map((name) => number(evaluation.meanScores.get(name) ?? Number.NaN)).join(' | ')} |`,
    ),
  ].join('\n');
}

function perQuery(
  evaluations: readonly RunEvaluation[],
  names: readonly string[],
): string {
  return [
    `| run | query | ${names.join(' | ')} |`,
    `| --- | --- | ${names.map(() => '---').join(' | ')} |`,
    ...evaluations.flatMap(({ run, scores }) =>
      [...(scores.get(names[0] ?? '')?.keys() ?? [])].map(
        (query) =>
          `| ${run} | ${query} | ${names.map((name) => number(scores.get(name)?.get(query) ?? Number.NaN)).join(' | ')} |`,
      ),
    ),
  ].join('\n');
}

const answered = (qrels: Qrels, run: Run | undefined) =>
  run === undefined
    ? 0
    : qrels.queries
        .values()
        .filter((query) => run.queries.has(query))
        .toArray().length;

async function main(): Promise<void> {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      qrels: { type: 'string' },
      measure: { type: 'string', multiple: true },
      depth: { type: 'string', default: '10' },
      'per-query': { type: 'boolean', default: false },
      json: { type: 'string' },
      baseline: { type: 'string' },
      seed: { type: 'string', default: '1' },
      field: { type: 'string', multiple: true, default: [] },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (options.help) {
    console.log(usage);
    return;
  }
  if (options.qrels === undefined) misuse('--qrels GRADES is required.');
  if (positionals.length === 0) misuse('Give one run file or more.');
  const depth = wholeNumber('--depth', options.depth, 1);
  const seed = wholeNumber('--seed', options.seed, 0);
  let jsonLines: ReturnType<typeof jsonLinesFormats>;
  try {
    jsonLines = jsonLinesFormats(fields(options.field));
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    misuse(`--field: ${error.message}`);
  }
  const measures: Measure[] = [];
  for (const name of options.measure ?? defaultMeasures) {
    let measure: Measure;
    try {
      measure = parseMeasure(name);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      misuse(error.message);
    }
    // The --json scores are keyed by the measure's name, which a quality
    // experiment reads under the name it asked for.
    if (measure.name !== name) {
      misuse(
        `${name} is not the name of a measure; @zukhruf/evals names it ${measure.name}`,
      );
    }
    measures.push(measure);
  }
  const declared = new Set(measures.map(({ name }) => name));
  if (declared.size !== measures.length) {
    misuse('--measure names one measure twice.');
  }
  const arguments_ = positionals.map(runArgument);
  const names = arguments_.map(({ name }) => name);
  const twice = names.filter((name, at) => names.indexOf(name) !== at);
  if (twice.length > 0) {
    misuse(`Two runs are named ${twice.join(', ')}: name each with NAME=PATH.`);
  }
  if (options.baseline !== undefined) {
    if (!names.includes(options.baseline)) {
      misuse(
        `--baseline ${options.baseline} names no run; the runs are ${names.join(', ')}.`,
      );
    }
    if (names.length < 2) misuse('--baseline compares two runs or more.');
  }

  const qrelsPath = resolve(options.qrels);
  const qrels = await readQrels(qrelsPath, jsonLines.qrels);
  const runs = await Promise.all(
    arguments_.map(({ name, path }) =>
      readRun({ name, path: resolve(path) }, jsonLines.run),
    ),
  );
  const coverageMeasure = new Unjudged({ k: depth });
  const evaluated = declared.has(coverageMeasure.name)
    ? measures
    : [...measures, coverageMeasure];
  const evaluator = new RelevanceEvaluator(qrels, evaluated);
  const evaluations = runs.map((run) => evaluator.evaluate(run));
  const coverage: Coverage = {
    k: depth,
    unjudged: Object.fromEntries(
      evaluations.map(({ run, meanScores }) => [
        run,
        meanScores.get(coverageMeasure.name) ?? Number.NaN,
      ]),
    ),
  };
  const evaluatedNames = evaluated.map(({ name }) => name);
  const noRelevant = qrels.queries
    .values()
    .filter((query) =>
      qrels
        .case(query)
        .expected.values()
        .every((grade) => grade <= 0),
    )
    .toArray().length;

  console.log(
    `${qrels.queries.size} judged queries${noRelevant === 0 ? '' : `, ${noRelevant} of them grading no document above 0: no run can score on it`}; a run scores 0 on a judged query it lacks (trec_eval -c).\n`,
  );
  console.log(table(qrels, runs, evaluations, evaluatedNames));
  console.log(
    `\n${coverageMeasure.name}: the share of a run's top ${depth} that no grade judges; those documents score as not relevant, so a high share understates the run.`,
  );
  if (options['per-query']) {
    console.log(`\n${perQuery(evaluations, evaluatedNames)}`);
  }

  let comparison: unknown;
  if (options.baseline !== undefined) {
    const { baseline } = options;
    const [first, ...others] = names.filter((name) => name !== baseline);
    const [primary, ...secondaries] = measures;
    if (first === undefined || primary === undefined) {
      throw new RangeError('A comparison needs a change and a measure.');
    }
    const result = compareRuns(
      {
        comparison: 'score',
        evaluation: basename(qrelsPath),
        test: { resamples, seed },
        design: {
          kind: 'many-to-one',
          baseline,
          changes: [first, ...others],
          primary: primary.name,
          secondaries: secondaries.map(({ name }) => name),
        },
      },
      evaluations,
      measures,
      coverage,
    );
    if ('verdicts' in result) {
      console.log(
        `\nAgainst ${baseline}, paired by query (${primary.name} is primary and gates the others; ${resamples} resamples, seed ${seed}):\n`,
      );
      console.log(verdictsMarkdown(result));
    }
    comparison = JSON.parse(new JsonVerdicts().stringify(result));
  }

  if (options.json !== undefined) {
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
                    evaluation.meanScores.get(name),
                  ]),
                ),
                scores: Object.fromEntries(
                  measures.map(({ name }) => [
                    name,
                    record(evaluation.scores.get(name) ?? new Map()),
                  ]),
                ),
              },
            ]),
          ),
          comparison,
        },
        null,
        2,
      )}\n`,
      { clock: globalThis },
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
