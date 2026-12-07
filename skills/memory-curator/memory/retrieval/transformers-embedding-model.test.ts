import assert from 'node:assert/strict';

import { test } from '@zukhruf/parameterized-test';
import { embed, embedMany } from 'ai';

import { MODEL_CACHE_DIR } from '../model-cache.ts';
import { BGE_SMALL_EN_V15, TransformersEmbedder } from './embedder.ts';
import {
  TransformersEmbeddingModel,
  passageEmbeddingModel,
  queryEmbeddingModel,
} from './transformers-embedding-model.ts';

const passages = [
  'Tests run through nx targets: npx nx run <project>:test.',
  'The garden fence was painted green last spring.',
  'Format checks run before the type check, in one typecheck target.',
];

test('embedMany through the model gives the vectors the embedder gives the same passages', async () => {
  const model = new TransformersEmbeddingModel({
    cacheDir: MODEL_CACHE_DIR,
    spec: BGE_SMALL_EN_V15,
  });
  const embedder = new TransformersEmbedder({
    cacheDir: MODEL_CACHE_DIR,
    spec: BGE_SMALL_EN_V15,
  });

  const { embeddings } = await embedMany({ model, values: passages });

  assert.deepEqual(embeddings, await embedder.embedPassages(passages));
});

test('the query model puts the query prefix before the text and keeps the base identity', async () => {
  const base = new TransformersEmbeddingModel({
    cacheDir: MODEL_CACHE_DIR,
    spec: BGE_SMALL_EN_V15,
  });
  const query = 'how are tests run';

  const model = queryEmbeddingModel(base);
  const { embedding } = await embed({ model, value: query });

  const prefixed = await embed({
    model: base,
    value: `${BGE_SMALL_EN_V15.queryPrefix}${query}`,
  });
  const bare = await embed({ model: base, value: query });
  assert.deepEqual(embedding, prefixed.embedding);
  assert.notDeepEqual(embedding, bare.embedding);
  assert.deepEqual(
    [model.provider, model.modelId],
    [base.provider, base.modelId],
  );
});

test('the passage model puts the passage prefix before each text and keeps the base identity', async () => {
  const spec = { ...BGE_SMALL_EN_V15, passagePrefix: 'passage: ' };
  const base = new TransformersEmbeddingModel({
    cacheDir: MODEL_CACHE_DIR,
    spec,
  });

  const model = passageEmbeddingModel(base);
  const { embeddings } = await embedMany({ model, values: passages });

  const prefixed = await embedMany({
    model: base,
    values: passages.map((text) => `passage: ${text}`),
  });
  const bare = await embedMany({ model: base, values: passages });
  assert.deepEqual(embeddings, prefixed.embeddings);
  assert.notDeepEqual(embeddings, bare.embeddings);
  assert.deepEqual(
    [model.provider, model.modelId],
    [base.provider, base.modelId],
  );
});

test('the passage model of a spec with no passage prefix embeds each text as given', async () => {
  const base = new TransformersEmbeddingModel({
    cacheDir: MODEL_CACHE_DIR,
    spec: BGE_SMALL_EN_V15,
  });

  const { embeddings } = await embedMany({
    model: passageEmbeddingModel(base),
    values: passages,
  });

  const bare = await embedMany({ model: base, values: passages });
  assert.deepEqual(embeddings, bare.embeddings);
});

const formatChanges = {
  dtype: { dtype: 'fp32' },
  pooling: { pooling: 'mean' },
  maxTokens: { maxTokens: 256 },
  textOnly: { textOnly: true },
  queryPrefix: { queryPrefix: 'query: ' },
  passagePrefix: { passagePrefix: 'passage: ' },
} as const;

void test.each(Object.entries(formatChanges), ([field, change]) =>
  test(`the modelId changes when the ${field} changes`, () => {
    const base = new TransformersEmbeddingModel({
      cacheDir: MODEL_CACHE_DIR,
      spec: BGE_SMALL_EN_V15,
    });

    const changed = new TransformersEmbeddingModel({
      cacheDir: MODEL_CACHE_DIR,
      spec: { ...BGE_SMALL_EN_V15, ...change },
    });

    assert.notEqual(changed.modelId, base.modelId);
  }),
);

test('the tokenizer counts the tokens of a text without the special tokens', async () => {
  const model = new TransformersEmbeddingModel({
    cacheDir: MODEL_CACHE_DIR,
    spec: BGE_SMALL_EN_V15,
  });

  const tokenizer = await model.tokenizer();

  assert.deepEqual(
    { name: tokenizer.name, count: tokenizer.count('tests run') },
    { name: BGE_SMALL_EN_V15.model, count: 2 },
  );
});
