import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';

import { env } from '@huggingface/transformers';
import { TemporaryFiles } from '@zukhruf/fs';

import { MODEL_CACHE_DIR } from '../model-cache.ts';
import { BGE_SMALL_EN_V15, TransformersEmbedder } from './embedder.ts';

// The model folder is left as the 2026-11-16 loss left the old one: the folder and its
// config exist, but the ONNX model and the tokenizer files are gone. The Hub is stood in
// for by a local server over the shared model cache, so the download needs no network.
test('an embedder whose model folder lost its files downloads them again and embeds the query', async () => {
  await using root = await new TemporaryFiles().directory('memory-embedder-');
  // The shared cache holds the model (a no-op once any run has filled it).
  await new TransformersEmbedder({ cacheDir: MODEL_CACHE_DIR }).embedQuery(
    'warm',
  );
  const hub = createServer((req, res) => {
    // {model}/resolve/{revision}/{file} → MODEL_CACHE_DIR/{model}/{file}
    const [, org, name, , , ...file] = (req.url ?? '').split('/');
    readFile(join(MODEL_CACHE_DIR, org ?? '', name ?? '', ...file)).then(
      (body) => res.end(body),
      () => res.writeHead(404).end(),
    );
  });
  await new Promise<void>((resolve) => hub.listen(0, '127.0.0.1', resolve));
  const remoteHost = env.remoteHost;
  const address = hub.address();
  assert.ok(address !== null && typeof address === 'object');
  env.remoteHost = `http://127.0.0.1:${address.port}/`;
  const modelDir = join(root.path, 'Xenova', 'bge-small-en-v1.5');
  await mkdir(modelDir, { recursive: true });
  await writeFile(
    join(modelDir, 'config.json'),
    '{"model_type": "bert", "pad_token_id": 0}',
  );

  try {
    const vector = await new TransformersEmbedder({
      cacheDir: root.path,
    }).embedQuery('how are tests written');

    assert.equal(vector.length, 384);
  } finally {
    env.remoteHost = remoteHost;
    hub.close();
  }
});

test('an embedder reads a passage only up to its maxTokens', async () => {
  const embedder = new TransformersEmbedder({
    cacheDir: MODEL_CACHE_DIR,
    spec: { ...BGE_SMALL_EN_V15, maxTokens: 64 },
  });
  const long = 'tests run through nx targets. '.repeat(40);

  const [cut, extended] = await embedder.embedPassages([
    long,
    `${long} pumpkin soup with ginger and a long recipe for winter`,
  ]);

  assert.deepEqual(extended, cut);
});
