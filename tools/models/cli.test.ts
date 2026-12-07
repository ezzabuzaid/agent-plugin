import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { chmod, mkdir, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';
import { Command } from '@zukhruf/process';

import type { HostReport, Model } from './report.ts';

const cli = fileURLToPath(new URL('cli.ts', import.meta.url));
const mebibyte = 1024 * 1024;

/** A file of `bytes` bytes: the header, then random bytes, so no file system stores it sparse. */
async function weights(path: string, header: Uint8Array, bytes = 64) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(
    path,
    Buffer.concat([header, randomBytes(Math.max(0, bytes - header.length))]),
  );
}

const ascii = (text: string) => Buffer.from(text, 'latin1');
const ggufHeader = ascii('GGUF\u0003\u0000\u0000\u0000');

function safetensorsHeader(): Buffer {
  const json = ascii('{"__metadata__":{}}');
  const length = Buffer.alloc(8);
  length.writeBigUInt64LE(BigInt(json.length));
  return Buffer.concat([length, json]);
}

/**
 * Stand-ins for `lsof` and `ss` in a folder put first on PATH, as claude-pool's token-file test does for
 * systemd-creds: each prints a `llama-server` listener on each of `ports`, in the format the probe reads.
 */
async function fakeListeners(
  folder: string,
  ports: readonly number[] = [],
): Promise<string> {
  const bin = join(folder, 'bin');
  await mkdir(bin);
  const lsof = ports
    .map(
      (port, index) => `p${index + 1}\ncllama-server\nf3\nn127.0.0.1:${port}\n`,
    )
    .join('');
  const ss = ports
    .map(
      (port, index) =>
        `LISTEN 0 4096 127.0.0.1:${port} 0.0.0.0:* users:(("llama-server",pid=${index + 1},fd=3))\n`,
    )
    .join('');
  for (const [name, output] of [
    ['lsof', lsof],
    ['ss', ss],
  ] as const) {
    await writeFile(
      join(bin, name),
      `#!${process.execPath}\nprocess.stdout.write(${JSON.stringify(output)});\n`,
      { mode: 0o755 },
    );
  }
  return bin;
}

async function probe(root: string, bin: string): Promise<HostReport> {
  const run = await new Command(process.execPath, [cli, 'probe', root], {
    env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` },
    clock: globalThis,
  }).run();
  assert.equal(run.exitCode, 0, run.stderr);
  const report: HostReport = JSON.parse(run.stdout);
  return report;
}

function only(report: HostReport): Model {
  assert.equal(report.models.length, 1, JSON.stringify(report.models));
  const [model] = report.models;
  assert.ok(model);
  return model;
}

const formatCases = [
  { file: 'tiny.gguf', header: ggufHeader, format: 'gguf' },
  {
    file: 'legacy.ggml',
    header: ascii('tjgg\u0001\u0000\u0000\u0000'),
    format: 'ggml',
  },
  {
    file: 'model.safetensors',
    header: safetensorsHeader(),
    format: 'safetensors',
  },
  {
    file: 'model.onnx',
    header: Buffer.from([0x08, 0x07, 0x12, 0x07]),
    format: 'onnx',
  },
  { file: 'model.pt', header: ascii('PK\u0003\u0004'), format: 'pytorch' },
  {
    file: 'model.pth',
    header: Buffer.from([0x80, 0x02, 0x7d, 0x71]),
    format: 'pytorch',
  },
  {
    file: 'model.tflite',
    header: ascii('\u001C\u0000\u0000\u0000TFL3'),
    format: 'tflite',
  },
  { file: 'model.h5', header: ascii('\u0089HDF\r\n\u001A\n'), format: 'keras' },
  {
    file: 'model.mlmodel',
    header: Buffer.from([0x08, 0x04]),
    format: 'coreml',
  },
] as const;

void test.each(formatCases, ({ file, header, format }) =>
  test(`probe finds a ${format} file by its header: ${file}`, async () => {
    await using directory = await new TemporaryFiles().directory('models-');
    const bin = await fakeListeners(directory.path);
    const path = join(directory.path, 'models', file);
    await weights(path, header);

    const model = only(await probe(join(directory.path, 'models'), bin));

    assert.equal(model.format, format);
    assert.equal(model.id, file.slice(0, file.lastIndexOf('.')));
    assert.deepEqual(model.files, [{ path, bytes: 64, format }]);
  }),
);

test('probe finds a GGUF file with no extension from 1 MiB', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  const path = join(directory.path, 'weights');
  await weights(path, ggufHeader, 2 * mebibyte);

  const model = only(await probe(directory.path, bin));

  assert.deepEqual(model.files, [
    { path, bytes: 2 * mebibyte, format: 'gguf' },
  ]);
});

test('probe finds a pytorch pickle with the ambiguous .bin extension from 1 MiB', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  const path = join(directory.path, 'pytorch_model.bin');
  await weights(path, Buffer.from([0x80, 0x04]), 2 * mebibyte);

  const model = only(await probe(directory.path, bin));

  assert.equal(model.id, 'pytorch_model');
  assert.equal(model.format, 'pytorch');
});

test('probe counts a Core ML bundle as one model with the bytes of all its files', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  const bundle = join(directory.path, 'Tagger.mlpackage');
  await weights(join(bundle, 'Manifest.json'), ascii('{}'), 10);
  await weights(
    join(bundle, 'Data/com.apple.CoreML/weights/weight.bin'),
    ascii('w'),
    2 * mebibyte,
  );

  const model = only(await probe(directory.path, bin));

  assert.deepEqual(model, {
    id: 'Tagger',
    format: 'coreml',
    bytes: 2 * mebibyte + 10,
    files: [{ path: bundle, bytes: 2 * mebibyte + 10, format: 'coreml' }],
    servedBy: [],
  });
});

test('probe leaves out random data, a video and anything inside .git', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  await weights(join(directory.path, 'random'), randomBytes(16), 2 * mebibyte);
  await weights(join(directory.path, 'clip.mp4'), ggufHeader, 2 * mebibyte);
  await weights(
    join(directory.path, 'repo/.git/lfs/objects/model.gguf'),
    ggufHeader,
  );

  const report = await probe(directory.path, bin);

  assert.deepEqual(report.models, []);
  assert.deepEqual(report.walk.roots, [directory.path]);
});

test('probe names the blobs of a Hugging Face hub repo from its snapshot links and groups them by quantization', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  const repo = join(
    directory.path,
    'home/u/.cache/huggingface/hub/models--LiquidAI--LFM3-1.7B-GGUF',
  );
  const snapshot = join(repo, 'snapshots/e618a69');
  const files = {
    'LFM3-1.7B-BF16.gguf': 'a1',
    'mmproj-LFM3-1.7B-F16.gguf': 'b2',
    'LFM3-1.7B-Q4_K_M-00001-of-00002.gguf': 'c3',
    'LFM3-1.7B-Q4_K_M-00002-of-00002.gguf': 'd4',
  };
  await mkdir(snapshot, { recursive: true });
  for (const [name, hash] of Object.entries(files)) {
    await weights(join(repo, 'blobs', hash), ggufHeader);
    await symlink(`../../blobs/${hash}`, join(snapshot, name));
  }

  const report = await probe(join(directory.path, 'home/u'), bin);

  const blob = (hash: string) => ({
    path: join(repo, 'blobs', hash),
    bytes: 64,
    format: 'gguf',
  });
  assert.deepEqual(report.models, [
    {
      id: 'LiquidAI/LFM3-1.7B-GGUF:BF16',
      format: 'gguf',
      bytes: 128,
      files: [blob('a1'), blob('b2')],
      owner: 'Hugging Face',
      servedBy: [],
    },
    {
      id: 'LiquidAI/LFM3-1.7B-GGUF:Q4_K_M',
      format: 'gguf',
      bytes: 128,
      files: [blob('c3'), blob('d4')],
      owner: 'Hugging Face',
      servedBy: [],
    },
  ]);
});

test('probe names an Ollama blob from the manifest that lists it', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  const models = join(directory.path, 'home/u/.ollama/models');
  const digest = 'ab'.repeat(32);
  const blob = join(models, 'blobs', `sha256-${digest}`);
  await weights(blob, ggufHeader, 2 * mebibyte);
  await weights(
    join(models, 'blobs', `sha256-${'cd'.repeat(32)}`),
    ascii('{"stop":[]}'),
    11,
  );
  await mkdir(join(models, 'manifests/registry.ollama.ai/library/llama3'), {
    recursive: true,
  });
  await writeFile(
    join(models, 'manifests/registry.ollama.ai/library/llama3/8b'),
    JSON.stringify({
      schemaVersion: 2,
      layers: [
        {
          mediaType: 'application/vnd.ollama.image.model',
          digest: `sha256:${digest}`,
        },
        {
          mediaType: 'application/vnd.ollama.image.params',
          digest: `sha256:${'cd'.repeat(32)}`,
        },
      ],
    }),
  );

  const model = only(await probe(join(directory.path, 'home/u'), bin));

  assert.deepEqual(model, {
    id: 'llama3:8b',
    format: 'gguf',
    bytes: 2 * mebibyte,
    files: [{ path: blob, bytes: 2 * mebibyte, format: 'gguf' }],
    owner: 'Ollama',
    servedBy: [],
  });
});

test('probe makes one model of a folder with config.json and its shards, owned by the program of its home folder', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  const folder = join(
    directory.path,
    'home/u/.omlx/models/mlx-community--Qwen-tiny',
  );
  await weights(join(folder, 'config.json'), ascii('{}'), 2);
  await weights(
    join(folder, 'model-00001-of-00002.safetensors'),
    safetensorsHeader(),
  );
  await weights(
    join(folder, 'model-00002-of-00002.safetensors'),
    safetensorsHeader(),
  );

  const model = only(await probe(join(directory.path, 'home/u'), bin));

  assert.equal(model.id, 'mlx-community/Qwen-tiny');
  assert.equal(model.owner, 'oMLX');
  assert.equal(model.bytes, 128);
  assert.deepEqual(model.files.map(({ path }) => path).toSorted(), [
    join(folder, 'model-00001-of-00002.safetensors'),
    join(folder, 'model-00002-of-00002.safetensors'),
  ]);
});

test('probe makes a model of a loose file, with no owner', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  await weights(join(directory.path, 'loose/tiny-Q8_0.gguf'), ggufHeader);

  const model = only(await probe(join(directory.path, 'loose'), bin));

  assert.equal(model.id, 'tiny-Q8_0');
  assert.equal(model.owner, undefined);
});

test('probe reports a folder it may not read and walks the rest', async (t) => {
  if (process.getuid?.() === 0) {
    t.skip('root reads a folder of mode 000');
    return;
  }
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  const locked = join(directory.path, 'locked');
  await weights(join(locked, 'inside/hidden.gguf'), ggufHeader);
  await weights(join(directory.path, 'open.gguf'), ggufHeader);
  await chmod(locked, 0o000);
  try {
    const report = await probe(directory.path, bin);

    assert.deepEqual(
      report.models.map(({ id }) => id),
      ['open'],
    );
    assert.deepEqual(report.problems, [
      { kind: 'folder-unreadable', path: locked, code: 'EACCES' },
    ]);
  } finally {
    await chmod(locked, 0o755);
  }
});

test('probe attaches a llama.cpp entry to the file it runs and reports an entry with no model path', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const repo = join(
    directory.path,
    'home/u/.cache/huggingface/hub/models--org--tiny-GGUF',
  );
  const link = join(repo, 'snapshots/rev/tiny-Q8_0.gguf');
  await weights(join(repo, 'blobs/e5'), ggufHeader);
  await mkdir(dirname(link), { recursive: true });
  await symlink('../../blobs/e5', link);
  // Recorded from llama.cpp's router (`llama serve`) on :9931, with a second entry that runs the fixture file.
  const payload = {
    object: 'list',
    data: [
      {
        id: 'org/tiny-GGUF:Q8_0',
        object: 'model',
        owned_by: 'llamacpp',
        status: {
          value: 'loaded',
          args: [
            '/opt/homebrew/bin/llama',
            'serve',
            '--host',
            '127.0.0.1',
            '--model',
            link,
            '--port',
            '53499',
          ],
          preset: '[org/tiny-GGUF:Q8_0]\nctx-size = 4096\n\n',
        },
      },
      {
        id: 'LiquidAI/LFM3-1.7B-GGUF:BF16',
        aliases: [],
        tags: [],
        object: 'model',
        owned_by: 'llamacpp',
        created: 1_796_640_984,
        status: {
          value: 'unloaded',
          args: [
            '/opt/homebrew/Cellar/llama.cpp/1.1.0/bin/llama',
            'serve',
            '--host',
            '127.0.0.1',
            '--port',
            '53498',
            '--alias',
            'LiquidAI/LFM3-1.7B-GGUF:BF16',
          ],
          preset:
            '[LiquidAI/LFM3-1.7B-GGUF:BF16]\nlog-colors = off\nctx-size = 262144\n\n',
          exit_code: 1,
          failed: true,
        },
        source: 'preset',
      },
    ],
  };
  await using server = createServer((request, response) => {
    if (request.url === '/v1/models') {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(payload));
    } else {
      response.statusCode = 404;
      response.end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address !== null && typeof address === 'object');
  const { port } = address;
  const bin = await fakeListeners(directory.path, [port]);

  const report = await probe(join(directory.path, 'home/u'), bin);

  const origin = `http://127.0.0.1:${port}`;
  assert.deepEqual(only(report).servedBy, [
    {
      server: 'llama-server',
      origin,
      name: 'org/tiny-GGUF:Q8_0',
      status: 'loaded',
    },
  ]);
  assert.deepEqual(report.problems, [
    {
      kind: 'entry-without-file',
      entry: {
        server: 'llama-server',
        origin,
        name: 'LiquidAI/LFM3-1.7B-GGUF:BF16',
        status: 'failed',
      },
    },
  ]);
});
