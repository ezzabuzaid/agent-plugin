import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { test } from '@zukhruf/parameterized-test';

import { umbrelaGrade, umbrelaPrompt } from './umbrela.ts';

// Each expected grade is what UMBRELA's own parse_fewshot_response (common_utils.py at
// e2c4e412) returned for the same answer, run in Python on 2026-12-07.
void test.each(
  [
    { answer: '##final score: 2', grade: 2, valid: true },
    { answer: '##final score: 1\n##final score: 3', grade: 3, valid: true },
    { answer: 'M: 2, T: 1, O: 3', grade: 3, valid: true },
    // UMBRELA's quirk: its third pattern reads "o 3" inside "no 3" before the final score.
    { answer: '##final score: 2 (no 3)', grade: 3, valid: true },
    {
      answer: 'The passage is dedicated to the query.',
      grade: 0,
      valid: false,
    },
    { answer: 'Final Score is 0', grade: 0, valid: true },
    { answer: 'I would give it a score of 1.', grade: 1, valid: true },
    { answer: '{"overall": 2}', grade: 2, valid: true },
    { answer: 'relevance category: 3', grade: 3, valid: true },
    { answer: '  ##FINAL SCORE: 2  ', grade: 2, valid: true },
    // Only the "final score" patterns read the 2; the last pattern alone would read the 3.
    { answer: 'final score = 2; checked 3 times', grade: 2, valid: true },
    // UMBRELA's quirk: [:-=] is the range from ":" to "=", so a dash is no separator.
    { answer: 'The final score - 2, seen 3 times', grade: 3, valid: true },
  ],
  (row) =>
    test(`the grade of ${JSON.stringify(row.answer)} is UMBRELA's`, () => {
      assert.deepEqual(umbrelaGrade(row.answer), {
        grade: row.grade,
        valid: row.valid,
      });
    }),
);

void test('the vendored qrel_zeroshot_bing.yaml is the file of castorini/umbrela at e2c4e412, byte for byte', () => {
  const file = readFileSync(
    join(import.meta.dirname, 'umbrela', 'qrel_zeroshot_bing.yaml'),
  );

  // The SHA-256 of src/umbrela/prompts/prompt_templates/qrel_zeroshot_bing.yaml at e2c4e412.
  assert.equal(
    hash('sha256', file, 'hex'),
    '0acee5259241028d3edb2a4f6a142238f8616f661eda75c37197447f2df2d0e1',
  );
});

void test('a query that holds "{passage}" keeps it, and the passage fills its own line, as str.format fills both in one pass', () => {
  const prompt = umbrelaPrompt('what does {passage} mean', 'A placeholder.');

  assert.deepEqual(
    prompt.split('\n').filter((line) => /^(?:Query|Passage): /.test(line)),
    ['Query: what does {passage} mean', 'Passage: A placeholder.'],
  );
});

void test('the prompt is UMBRELA qrel_zeroshot_bing, byte for byte, with the query and the passage in place', () => {
  const prompt = umbrelaPrompt(
    'busy timeout',
    'Set busy_timeout before WAL; keep "{query}" and $& as written.',
  );

  assert.equal(
    prompt,
    [
      'Given a query and a passage, you must provide a score on an integer scale of 0 to 3 with the following meanings:',
      '0 = represent that the passage has nothing to do with the query, ',
      '1 = represents that the passage seems related to the query but does not answer it, ',
      '2 = represents that the passage has some answer for the query, but the answer may be a bit unclear, or hidden amongst extraneous information and ',
      '3 = represents that the passage is dedicated to the query and contains the exact answer.',
      '',
      'Important Instruction: Assign category 1 if the passage is somewhat related to the topic but not completely, category 2 if passage presents something very important related to the entire topic but also has some extra information and category 3 if the passage only and entirely refers to the topic. If none of the above satisfies give it category 0.',
      '',
      'Query: busy timeout',
      'Passage: Set busy_timeout before WAL; keep "{query}" and $& as written.',
      '',
      'Split this problem into steps:',
      'Consider the underlying intent of the search.',
      'Measure how well the content matches a likely intent of the query (M).',
      'Measure how trustworthy the passage is (T).',
      'Consider the aspects above and the relative importance of each, and decide on a final score (O). Final score must be an integer value only.',
      'Do not provide any code in result. Provide each score in the format of: ##final score: score without providing any reasoning.',
    ].join('\n'),
  );
});
