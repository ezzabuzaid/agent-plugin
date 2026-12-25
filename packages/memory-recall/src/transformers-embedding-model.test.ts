import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';
import { embed, embedMany } from 'ai';
import z from 'zod';

import { BGE_SMALL_EN_V15 } from './embedder.ts';
import { MODEL_CACHE_DIR } from './testing/model-cache.ts';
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

// The model folder is left as the 2026-11-16 loss left the old one: the folder and its
// config exist, but the ONNX model and the tokenizer files are gone. The Hub is stood in
// for by a local server over the shared model cache, so the download needs no network. The host
// of the Hub is one setting for the whole process, so the embedding runs in a child process.
test('a model whose folder lost its files downloads them again and embeds the query', async () => {
  await using root = await new TemporaryFiles().directory('memory-embedder-');
  // The shared cache holds the model (a no-op once any run has filled it).
  await embed({
    model: new TransformersEmbeddingModel({
      cacheDir: MODEL_CACHE_DIR,
      spec: BGE_SMALL_EN_V15,
    }),
    value: 'warm',
  });
  await using hub = createServer((req, res) => {
    // {model}/resolve/{revision}/{file} → MODEL_CACHE_DIR/{model}/{file}
    const [, org, name, , , ...file] = (req.url ?? '').split('/');
    readFile(join(MODEL_CACHE_DIR, org ?? '', name ?? '', ...file)).then(
      (body) => res.end(body),
      () => res.writeHead(404).end(),
    );
  });
  await once(hub.listen(0, '127.0.0.1'), 'listening');
  const { port } = z.object({ port: z.number() }).parse(hub.address());
  const modelDir = join(root.path, 'Xenova', 'bge-small-en-v1.5');
  await mkdir(modelDir, { recursive: true });
  await writeFile(
    join(modelDir, 'config.json'),
    '{"model_type": "bert", "pad_token_id": 0}',
  );

  const program = `
    import { env } from '@huggingface/transformers';
    import { embed } from 'ai';
    import {
      TransformersEmbeddingModel,
      queryEmbeddingModel,
    } from ${JSON.stringify(import.meta.resolve('./transformers-embedding-model.ts'))};
    env.remoteHost = ${JSON.stringify(`http://127.0.0.1:${port}/`)};
    const { embedding } = await embed({
      model: queryEmbeddingModel(
        new TransformersEmbeddingModel({
          cacheDir: ${JSON.stringify(root.path)},
          spec: ${JSON.stringify(BGE_SMALL_EN_V15)},
        }),
      ),
      value: 'how are tests written',
    });
    process.stdout.write(JSON.stringify(embedding));
  `;

  const child = spawn(
    process.execPath,
    ['--input-type=module', '--eval', program],
    { cwd: import.meta.dirname, stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const closed: Promise<unknown[]> = once(child, 'close');
  const stdout = await text(child.stdout);
  const [code] = await closed;

  assert.equal(code, 0);
  assert.equal(z.array(z.number()).parse(JSON.parse(stdout)).length, 384);
});

test('the passage model reads a passage only up to the maxTokens of its spec', async () => {
  const model = passageEmbeddingModel(
    new TransformersEmbeddingModel({
      cacheDir: MODEL_CACHE_DIR,
      spec: { ...BGE_SMALL_EN_V15, maxTokens: 64 },
    }),
  );
  const long = 'tests run through nx targets. '.repeat(40);

  const {
    embeddings: [cut, extended],
  } = await embedMany({
    model,
    values: [
      long,
      `${long} pumpkin soup with ginger and a long recipe for winter`,
    ],
  });

  assert.deepEqual(extended, cut);
});

test('dimensions gives the length of the vectors the model gives', async () => {
  const model = new TransformersEmbeddingModel({
    cacheDir: MODEL_CACHE_DIR,
    spec: BGE_SMALL_EN_V15,
  });

  const dimensions = await model.dimensions();

  const { embedding } = await embed({ model, value: 'how are tests run' });
  assert.equal(dimensions, embedding.length);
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
