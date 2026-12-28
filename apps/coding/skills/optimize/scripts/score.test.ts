import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';

import { cli } from './testing/cli.ts';

type Json = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null;

function record(value: unknown): Json {
  assert.ok(isRecord(value), `${JSON.stringify(value)} is no object`);
  return value;
}

/** What score.json holds of the run named bm25. */
const bm25 = (json: Json) => record(record(json['runs'])['bm25']);

const mean = (json: Json, measure: string) =>
  record(bm25(json)['mean'])[measure];

const jsonl = (rows: readonly object[]) =>
  rows.map((row) => JSON.stringify(row)).join('\n') + '\n';

/** Writes each file into `directory`, runs score there with `args`, and reads score.json. */
async function scored(
  directory: string,
  files: Readonly<Record<string, string>>,
  args: readonly string[],
): Promise<{ readonly json: Json; readonly stdout: string }> {
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(directory, name), text);
  }
  const run = await cli('score', [...args, '--json', 'score.json'], directory);
  assert.equal(run.exitCode, 0, run.stderr);
  const json: unknown = JSON.parse(
    await readFile(join(directory, 'score.json'), 'utf8'),
  );
  return { json: record(json), stdout: run.stdout };
}

// Case 1, query "3" of @zukhruf/evals' pytrec-eval fixture (pytrec_eval 0.5.11
// on trec_eval 10.0): d74 graded 2 is ranked 4th by score, d68 is graded -1.
const goldenGrades = jsonl([
  { query: '3', ref: 'd74', grade: 2 },
  { query: '3', ref: 'd68', grade: -1 },
]);
const goldenRun = jsonl([
  {
    query: '3',
    top: [
      { ref: 'doc-4', score: 0.15979041159152985 },
      { ref: 'd74', score: -0.0875893384218216 },
      { ref: 'd68', score: 0.6799355745315552 },
      { ref: 'd64', score: 0.8893622159957886 },
    ],
  },
]);

// Catches an nDCG that ranks by list place instead of score, a hand-rolled
// gain or discount, or an ideal taken from the run instead of the grades.
test('nDCG@10 and RR@10 of a query equal pytrec_eval values for it', async () => {
  await using directory = await new TemporaryFiles().directory('score-');

  const { json } = await scored(
    directory.path,
    { 'grades.jsonl': goldenGrades, 'bm25.jsonl': goldenRun },
    ['--qrels', 'grades.jsonl', 'bm25.jsonl'],
  );

  assert.equal(mean(json, 'nDCG@10'), 0.43067655807339306);
  assert.equal(mean(json, 'RR@10'), 0.25);
});

// Catches a mean over the queries the run answered (the run's own queries)
// instead of every judged query, trec_eval -c.
test('a judged query the run lacks scores 0 and counts in the mean', async () => {
  await using directory = await new TemporaryFiles().directory('score-');
  const grades =
    goldenGrades + jsonl([{ query: 'q4', ref: 'doc-0', grade: 1 }]);

  const { json, stdout } = await scored(
    directory.path,
    { 'grades.jsonl': grades, 'bm25.jsonl': goldenRun },
    ['--qrels', 'grades.jsonl', 'bm25.jsonl'],
  );

  assert.equal(json.queries, 2);
  assert.partialDeepStrictEqual(bm25(json), {
    answered: 1,
    scores: { 'nDCG@10': { q4: 0 } },
  });
  assert.equal(mean(json, 'nDCG@10'), 0.43067655807339306 / 2);
  assert.match(stdout, /^\| bm25 \| 1 \| 0\.2153 \| 0\.125 \| 0\.15 \|$/m);
});

// Catches a JSON Lines run line with an empty list counted as an answered
// query: @zukhruf/evals' JsonLinesRun leaves it out, as a TREC run cannot hold
// it, so -c scores it 0 as a query the run lacks.
test('a run line with no document is a query the run lacks', async () => {
  await using directory = await new TemporaryFiles().directory('score-');
  const grades =
    goldenGrades + jsonl([{ query: 'q4', ref: 'doc-0', grade: 1 }]);
  const run = goldenRun + jsonl([{ query: 'q4', top: [] }]);

  const { json } = await scored(
    directory.path,
    { 'grades.jsonl': grades, 'bm25.jsonl': run },
    ['--qrels', 'grades.jsonl', 'bm25.jsonl'],
  );

  assert.partialDeepStrictEqual(bm25(json), {
    answered: 1,
    scores: { 'nDCG@10': { q4: 0 } },
  });
});

// Catches a mean that drops a judged query with no relevant document, which
// trec_eval and pytrec_eval score 0.
test('a judged query that grades no document above 0 scores 0 and is counted', async () => {
  await using directory = await new TemporaryFiles().directory('score-');
  const grades =
    goldenGrades + jsonl([{ query: 'q5', ref: 'doc-4', grade: 0 }]);
  const run =
    goldenRun + jsonl([{ query: 'q5', top: [{ ref: 'doc-4', score: 1 }] }]);

  const { json, stdout } = await scored(
    directory.path,
    { 'grades.jsonl': grades, 'bm25.jsonl': run },
    ['--qrels', 'grades.jsonl', 'bm25.jsonl'],
  );

  assert.equal(json.noRelevant, 1);
  assert.equal(mean(json, 'nDCG@10'), 0.43067655807339306 / 2);
  assert.match(stdout, /^2 judged queries, 1 of them grading no document/m);
});

// Catches Unjudged that counts a document graded 0 as unjudged, misses a
// negative grade or a document the grades lack, or divides by the list's
// length instead of k.
test('Unjudged@10 is the share of the top 10 that is ungraded or graded below 0', async () => {
  await using directory = await new TemporaryFiles().directory('score-');
  const grades = jsonl([
    { query: 'q1', ref: 'a', grade: 1 },
    { query: 'q1', ref: 'b', grade: 0 },
    { query: 'q1', ref: 'c', grade: -1 },
  ]);
  const run = jsonl([
    {
      query: 'q1',
      top: [
        { ref: 'a', score: 4 },
        { ref: 'b', score: 3 },
        { ref: 'c', score: 2 },
        { ref: 'd', score: 1 },
      ],
    },
  ]);

  const { json, stdout } = await scored(
    directory.path,
    { 'grades.jsonl': grades, 'bm25.jsonl': run },
    ['--qrels', 'grades.jsonl', 'bm25.jsonl'],
  );

  assert.equal(mean(json, 'Unjudged@10'), 0.2);
  assert.deepEqual(json.coverage, { k: 10, unjudged: { bm25: 0.2 } });
  assert.match(stdout, /^Unjudged@10: the share of a run's top 10/m);
});

const formatGrades = [
  { query: 'q1', ref: 'a', grade: 2 },
  { query: 'q1', ref: 'b', grade: 1 },
  { query: 'q1', ref: 'c', grade: 0 },
  { query: 'q2', ref: 'd', grade: 1 },
  { query: 'q3', ref: 'e', grade: 3 },
];
const formatRun = [
  {
    query: 'q1',
    top: [
      { ref: 'c', score: 0.9 },
      { ref: 'b', score: 0.7 },
      { ref: 'a', score: 0.25 },
    ],
  },
  {
    query: 'q2',
    top: [
      { ref: 'x', score: 2 },
      { ref: 'd', score: 1.5 },
    ],
  },
];
const trecQrels = formatGrades
  .map(({ query, ref, grade }) => `${query} 0 ${ref} ${grade}\n`)
  .join('');
const trecRun = formatRun
  .flatMap(({ query, top }) =>
    top.map(
      ({ ref, score }, at) => `${query} Q0 ${ref} ${at + 1} ${score} bm25\n`,
    ),
  )
  .join('');
const beirQrels = `query-id\tcorpus-id\tscore\n${formatGrades.map(({ query, ref, grade }) => `${query}\t${ref}\t${grade}\n`).join('')}`;
const ranxQrels = JSON.stringify(
  Object.fromEntries(
    Map.groupBy(formatGrades, ({ query }) => query)
      .entries()
      .map(([query, rows]) => [
        query,
        Object.fromEntries(rows.map(({ ref, grade }) => [ref, grade])),
      ]),
  ),
);
const mtebQrels = jsonl(
  formatGrades.map(({ query, ref, grade }) => ({
    'query-id': query,
    'corpus-id': ref,
    score: grade,
  })),
);

// Catches a reader that drops, reorders or mis-keys a grade or a score in
// one format, or picks the wrong format for an extension.
await test.each(
  [
    {
      grades: 'grades.qrels',
      text: trecQrels,
      run: 'bm25.run',
      runText: trecRun,
      args: [],
    },
    {
      grades: 'grades.tsv',
      text: beirQrels,
      run: 'bm25.jsonl',
      runText: jsonl(formatRun),
      args: [],
    },
    {
      grades: 'grades.json',
      text: ranxQrels,
      run: 'bm25.jsonl',
      runText: jsonl(formatRun),
      args: [],
    },
    {
      grades: 'grades.jsonl',
      text: mtebQrels,
      run: 'bm25.jsonl',
      runText: jsonl(formatRun),
      args: [
        '--field',
        'grades.query=query-id',
        '--field',
        'grades.doc=corpus-id',
        '--field',
        'grades.grade=score',
      ],
    },
  ],
  ({ grades, text, run, runText, args }) =>
    test(`grades ${grades} and run ${run} score as the JSON Lines files do`, async () => {
      await using directory = await new TemporaryFiles().directory('score-');
      const measures = [
        '--measure',
        'nDCG@10',
        '--measure',
        'P(rel=2)@5',
        '--measure',
        'R@100',
        '--measure',
        'Unjudged@10',
      ];

      const reference = await scored(
        directory.path,
        {
          'reference.jsonl': jsonl(formatGrades),
          'bm25.jsonl': jsonl(formatRun),
        },
        ['--qrels', 'reference.jsonl', 'bm25.jsonl', ...measures],
      );
      const other = await scored(
        directory.path,
        { [grades]: text, [run]: runText },
        ['--qrels', grades, run, ...measures, ...args],
      );

      assert.equal(reference.json.queries, 3);
      assert.ok(Number(mean(reference.json, 'nDCG@10')) > 0);
      assert.deepEqual(other.json.runs, reference.json.runs);
    }),
);

// Catches a TREC run read under a name its lines do not carry, silently.
test('a TREC run whose lines name another run is refused until NAME=PATH names it', async () => {
  await using directory = await new TemporaryFiles().directory('score-');
  await writeFile(join(directory.path, 'grades.qrels'), trecQrels);
  await writeFile(join(directory.path, 'first.run'), trecRun);

  const refused = await cli(
    'score',
    ['--qrels', 'grades.qrels', 'first.run'],
    directory.path,
  );
  const named = await scored(directory.path, {}, [
    '--qrels',
    'grades.qrels',
    'bm25=first.run',
  ]);

  assert.equal(refused.exitCode, 1);
  assert.match(refused.stderr, /names the run "bm25", not "first".*pass NAME=/);
  assert.deepEqual(Object.keys(record(named.json['runs'])), ['bm25']);
});

// Catches a refusal of a format's reader that reaches the user as an uncaught
// error with a stack, not as one line that names the file.
await test.each(
  [
    {
      broken: 'grades.jsonl',
      grades: 'grades.jsonl',
      text: 'no json\n',
      run: 'bm25.jsonl',
      runText: goldenRun,
      refusal: /^\S*grades\.jsonl: line 1: not JSON: "no json"\n$/,
    },
    {
      broken: 'grades.json',
      grades: 'grades.json',
      text: 'no json',
      run: 'bm25.jsonl',
      runText: goldenRun,
      refusal: /^\S*grades\.json: not JSON: .*\n$/,
    },
    {
      broken: 'grades.tsv',
      grades: 'grades.tsv',
      text: 'query-id\tcorpus-id\tscore\nq1\ta\n',
      run: 'bm25.jsonl',
      runText: goldenRun,
      refusal: /^\S*grades\.tsv: line 2: .* has 3 fields .*, not 2: .*\n$/,
    },
    {
      broken: 'grades.qrels',
      grades: 'grades.qrels',
      text: 'q1 0 a high\n',
      run: 'bm25.jsonl',
      runText: goldenRun,
      refusal:
        /^\S*grades\.qrels: line 1: the grade of "a" is a whole number from -9007199254740991 to 9007199254740991, not "high"\n$/,
    },
    {
      broken: 'bm25.jsonl',
      grades: 'grades.jsonl',
      text: goldenGrades,
      run: 'bm25.jsonl',
      runText: jsonl([{ query: '3', top: 'd74' }]),
      refusal:
        /^\S*bm25\.jsonl: line 1: top is a list of scored documents, not "d74"\n$/,
    },
  ],
  ({ broken, grades, text, run, runText, refusal }) =>
    test(`a broken ${broken} is refused in one line that names the file`, async () => {
      await using directory = await new TemporaryFiles().directory('score-');
      await writeFile(join(directory.path, grades), text);
      await writeFile(join(directory.path, run), runText);

      const refused = await cli(
        'score',
        ['--qrels', grades, run],
        directory.path,
      );

      assert.equal(refused.exitCode, 1);
      assert.match(refused.stderr, refusal);
    }),
);

// Catches the refusal of a name from the command line, which is no refusal of
// the file's data, reaching the user as an uncaught error with a stack.
test('a run name that is not one word is refused in one line', async () => {
  await using directory = await new TemporaryFiles().directory('score-');
  await writeFile(join(directory.path, 'grades.jsonl'), goldenGrades);
  await writeFile(join(directory.path, 'bm25.jsonl'), goldenRun);

  const refused = await cli(
    'score',
    ['--qrels', 'grades.jsonl', 'my run=bm25.jsonl'],
    directory.path,
  );

  assert.equal(refused.exitCode, 1);
  assert.match(
    refused.stderr,
    /^\S*bm25\.jsonl: The name of a run is one word, .*, not "my run"\n$/,
  );
});

// Catches a measure name the package would print otherwise being accepted
// under the asked name, so a table column lies about what it measured.
test('a measure name the package prints otherwise is refused with the package name', async () => {
  await using directory = await new TemporaryFiles().directory('score-');
  await writeFile(join(directory.path, 'grades.jsonl'), goldenGrades);
  await writeFile(join(directory.path, 'bm25.jsonl'), goldenRun);

  const refused = await cli(
    'score',
    ['--qrels', 'grades.jsonl', 'bm25.jsonl', '--measure', 'P(rel=1)@10'],
    directory.path,
  );

  assert.equal(refused.exitCode, 2);
  assert.match(
    refused.stderr,
    /^P\(rel=1\)@10 is not the name of a measure; @zukhruf\/evals names it P@10$/m,
  );
});

/** 12 queries, each with one relevant document: `better` ranks it first, `baseline` second. */
function pairedFiles() {
  const queries = Array.from({ length: 12 }, (_, at) => `q${at}`);
  const ranked = (first: string, second: string, query: string) => ({
    query,
    top: [
      { ref: `${first}-${query}`, score: 2 },
      { ref: `${second}-${query}`, score: 1 },
    ],
  });
  return {
    'grades.jsonl': jsonl(
      queries.map((query) => ({ query, ref: `hit-${query}`, grade: 1 })),
    ),
    'baseline.jsonl': jsonl(
      queries.map((query) => ranked('miss', 'hit', query)),
    ),
    'better.jsonl': jsonl(queries.map((query) => ranked('hit', 'miss', query))),
  };
}

// Catches a comparison in the wrong direction, against the wrong run, or of
// the means alone without the package's paired verdict.
test('--baseline gives a run that ranks every relevant document higher the verdict better, paired by query', async () => {
  await using directory = await new TemporaryFiles().directory('score-');

  const { json, stdout } = await scored(directory.path, pairedFiles(), [
    '--qrels',
    'grades.jsonl',
    'baseline.jsonl',
    'better.jsonl',
    '--baseline',
    'baseline',
  ]);

  assert.partialDeepStrictEqual(json.comparison, {
    verdicts: [
      {
        baseline: 'baseline',
        change: 'better',
        primary: { result: 'better', verdict: { name: 'nDCG@10' } },
      },
    ],
  });
  assert.match(
    stdout,
    /^\| better \| nDCG@10 \| \+0\.3691 \| .* \| better \|$/m,
  );
});

test('--baseline with the better run as the baseline gives the other run the verdict worse', async () => {
  await using directory = await new TemporaryFiles().directory('score-');

  const { json } = await scored(directory.path, pairedFiles(), [
    '--qrels',
    'grades.jsonl',
    'baseline.jsonl',
    'better.jsonl',
    '--baseline',
    'better',
  ]);

  assert.partialDeepStrictEqual(json.comparison, {
    verdicts: [
      { baseline: 'better', change: 'baseline', primary: { result: 'worse' } },
    ],
  });
});

// Catches --per-query printing the means, another run's values, or no row for
// a query the run lacks; and a --json whose scores a quality experiment's
// measure could not return as they are.
test('--per-query prints a row for each run and judged query, and --json holds the --measure scores by query', async () => {
  await using directory = await new TemporaryFiles().directory('score-');
  const grades =
    goldenGrades + jsonl([{ query: 'q4', ref: 'doc-0', grade: 1 }]);

  const { json, stdout } = await scored(
    directory.path,
    { 'grades.jsonl': grades, 'bm25.jsonl': goldenRun },
    [
      '--qrels',
      'grades.jsonl',
      'bm25.jsonl',
      '--per-query',
      '--measure',
      'nDCG@10',
    ],
  );

  assert.match(stdout, /^\| run \| query \| nDCG@10 \| Unjudged@10 \|$/m);
  assert.match(stdout, /^\| bm25 \| 3 \| 0\.4307 \| 0\.3 \|$/m);
  assert.match(stdout, /^\| bm25 \| q4 \| 0 \| 0 \|$/m);
  assert.deepEqual(json.measures, ['nDCG@10']);
  assert.deepEqual(bm25(json)['scores'], {
    'nDCG@10': { '3': 0.43067655807339306, q4: 0 },
  });
});
