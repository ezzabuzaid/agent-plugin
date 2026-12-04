import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

import { TransformersEmbedder } from './embedder.ts';

// The model folder is left as the 2026-11-16 loss left the old one: the folder and its
// config exist, but the ONNX model and the tokenizer files are gone.
test('an embedder whose model folder lost its files downloads them again and embeds the query', async () => {
  await using root = await new TemporaryFiles().directory('memory-embedder-');
  const modelDir = join(root.path, 'Xenova', 'bge-small-en-v1.5');
  await mkdir(modelDir, { recursive: true });
  await writeFile(
    join(modelDir, 'config.json'),
    '{"model_type": "bert", "pad_token_id": 0}',
  );

  const vector = await new TransformersEmbedder({
    cacheDir: root.path,
  }).embedQuery('how are tests written');

  assert.equal(vector.length, 384);
});
