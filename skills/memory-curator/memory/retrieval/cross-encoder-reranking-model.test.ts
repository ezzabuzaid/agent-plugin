import assert from 'node:assert/strict';

import { test } from '@zukhruf/parameterized-test';
import { rerank } from 'ai';

import { MODEL_CACHE_DIR } from '../model-cache.ts';
import { CrossEncoderRerankingModel } from './cross-encoder-reranking-model.ts';
import { CrossEncoderReranker } from './reranker.ts';
import { MINILM_L6 } from './settings.ts';

const query = 'how are tests run in this repo';
const documents = [
  'The garden fence was painted green last spring.',
  'Tests run through nx targets: npx nx run <project>:test builds the dependencies first.',
  'Format checks run before the type check.',
  'A test file sits next to the module it tests and runs with node --test.',
];
const filler = 'The garden fence was painted green last spring. '.repeat(4);
const answer = 'Tests run through nx targets: npx nx run <project>:test.';

test('rerank through the model ranks documents as the reranker ranks them', async () => {
  const model = new CrossEncoderRerankingModel({
    cacheDir: MODEL_CACHE_DIR,
    spec: MINILM_L6,
    textChars: 1500,
  });
  const reranker = new CrossEncoderReranker({
    cacheDir: MODEL_CACHE_DIR,
    spec: MINILM_L6,
  });

  const { ranking } = await rerank({ model, documents, query });

  const expected = await reranker.rerank(
    query,
    documents.map((text, index) => ({ item: index, text })),
    documents.length,
  );
  assert.deepEqual(
    ranking.map(({ originalIndex, score }) => ({
      item: originalIndex,
      score,
    })),
    expected,
  );
});

test('the model reads no text past textChars', async () => {
  const model = new CrossEncoderRerankingModel({
    cacheDir: MODEL_CACHE_DIR,
    spec: MINILM_L6,
    textChars: filler.length,
  });
  const late = `${filler}${answer}`;

  const { ranking } = await rerank({
    model,
    documents: [late, filler],
    query,
  });

  const [first, second] = ranking.map(({ score }) => score);
  assert.equal(first, second);
});

test('a document whose match lies past textChars ranks below one whose match is inside', async () => {
  const model = new CrossEncoderRerankingModel({
    cacheDir: MODEL_CACHE_DIR,
    spec: MINILM_L6,
    textChars: filler.length,
  });

  const { ranking } = await rerank({
    model,
    documents: [`${filler}${answer}`, `${answer}${filler}`],
    query,
  });

  assert.deepEqual(
    ranking.map(({ originalIndex }) => originalIndex),
    [1, 0],
  );
});

test('topN keeps only the top documents of the ranking', async () => {
  const model = new CrossEncoderRerankingModel({
    cacheDir: MODEL_CACHE_DIR,
    spec: MINILM_L6,
    textChars: 1500,
  });

  const top = await rerank({ model, documents, query, topN: 2 });

  const all = await rerank({ model, documents, query });
  assert.deepEqual(top.ranking, all.ranking.slice(0, 2));
});

test('the model refuses documents given as objects', async () => {
  const model = new CrossEncoderRerankingModel({
    cacheDir: MODEL_CACHE_DIR,
    spec: MINILM_L6,
    textChars: 1500,
  });

  const reranking = rerank({ model, documents: [{ text: answer }], query });

  await assert.rejects(reranking, TypeError);
});

const formatChanges = {
  dtype: { spec: { ...MINILM_L6, dtype: 'q8' } },
  maxTokens: { spec: { ...MINILM_L6, maxTokens: 256 } },
  textChars: { textChars: 500 },
} as const;

void test.each(Object.entries(formatChanges), ([field, change]) =>
  test(`the modelId changes when the ${field} changes`, () => {
    const base = new CrossEncoderRerankingModel({
      cacheDir: MODEL_CACHE_DIR,
      spec: MINILM_L6,
      textChars: 1500,
    });

    const changed = new CrossEncoderRerankingModel({
      cacheDir: MODEL_CACHE_DIR,
      spec: MINILM_L6,
      textChars: 1500,
      ...change,
    });

    assert.notEqual(changed.modelId, base.modelId);
  }),
);
