import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { chmod, mkdir, readdir, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { poll, timeout, untilAborted } from '@zukhruf/async';
import { TemporaryFiles, isErrno } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';
import { Command } from '@zukhruf/process';

import type { FleetReport, HostReport, Model } from './report.ts';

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

interface FakeListener {
  server: string;
  port: number;
  pid: number;
  ppid: number;
}

/**
 * Stand-ins for `lsof`, `ss` and `ps` in a folder put first on PATH, as claude-pool's token-file test does for
 * systemd-creds: `lsof` and `ss` print each listener in the format the probe reads, and `ps -o pid=,ppid= -p` prints
 * the parent of each pid it is asked for.
 */
async function fakeListeners(
  folder: string,
  listeners: readonly FakeListener[] = [],
): Promise<string> {
  const bin = join(folder, 'bin');
  await mkdir(bin);
  const lsof = listeners
    .map(
      ({ server, port, pid }) =>
        `p${pid}\nc${server}\nf3\nn127.0.0.1:${port}\n`,
    )
    .join('');
  const ss = listeners
    .map(
      ({ server, port, pid }) =>
        `LISTEN 0 4096 127.0.0.1:${port} 0.0.0.0:* users:(("${server}",pid=${pid},fd=3))\n`,
    )
    .join('');
  const parents = Object.fromEntries(
    listeners.map(({ pid, ppid }) => [pid, ppid]),
  );
  const ps = `const parents = ${JSON.stringify(parents)};
const asked = process.argv[process.argv.indexOf('-p') + 1].split(',');
const known = asked.filter((pid) => pid in parents);
process.stdout.write(known.map((pid) => \`\${pid} \${parents[pid]}\\n\`).join(''));
process.exitCode = known.length === asked.length ? 0 : 1;
`;
  for (const [name, script] of [
    ['lsof', `process.stdout.write(${JSON.stringify(lsof)});\n`],
    ['ss', `process.stdout.write(${JSON.stringify(ss)});\n`],
    ['ps', ps],
  ] as const) {
    await writeFile(join(bin, name), `#!${process.execPath}\n${script}`, {
      mode: 0o755,
    });
  }
  return bin;
}

/** A stand-in model server on a free local port that answers `GET /v1/models` with `payload`. */
async function modelServer(payload: unknown) {
  const server = createServer((request, response) => {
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
  return Object.assign(server, { port: address.port });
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
  await using server = await modelServer(payload);
  const { port } = server;
  const bin = await fakeListeners(directory.path, [
    { server: 'llama-server', port, pid: 4001, ppid: 1 },
  ]);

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

test('probe leaves out the child server that llama.cpp runs for a loaded model and keeps its router entry', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const repo = join(
    directory.path,
    'home/u/.cache/huggingface/hub/models--org--tiny-GGUF',
  );
  const link = join(repo, 'snapshots/rev/tiny-Q8_0.gguf');
  await weights(join(repo, 'blobs/e5'), ggufHeader);
  await mkdir(dirname(link), { recursive: true });
  await symlink('../../blobs/e5', link);
  await using router = await modelServer({
    object: 'list',
    data: [
      {
        id: 'org/tiny-GGUF:Q8_0',
        object: 'model',
        owned_by: 'llamacpp',
        status: {
          value: 'loaded',
          args: ['llama', 'serve', '--model', link, '--port', '53499'],
        },
      },
    ],
  });
  // The router's child (`llama serve ... --port 53499`) names the model by its alias and no file.
  await using child = await modelServer({
    object: 'list',
    data: [{ id: 'org/tiny-GGUF:Q8_0', object: 'model', owned_by: 'llamacpp' }],
  });
  const bin = await fakeListeners(directory.path, [
    { server: 'llama', port: router.port, pid: 5001, ppid: 1 },
    { server: 'llama', port: child.port, pid: 5002, ppid: 5001 },
  ]);

  const report = await probe(join(directory.path, 'home/u'), bin);

  assert.deepEqual(only(report).servedBy, [
    {
      server: 'llama',
      origin: `http://127.0.0.1:${router.port}`,
      name: 'org/tiny-GGUF:Q8_0',
      status: 'loaded',
    },
  ]);
  assert.deepEqual(report.problems, []);
});

test('probe joins ONNX external data to its graph and names a transformers.js folder after its org', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  const folder = join(directory.path, 'onnx-community/embeddinggemma-2-ONNX');
  await weights(join(folder, 'config.json'), ascii('{}'), 2);
  const graph = join(folder, 'onnx/model_q4.onnx');
  const data = join(folder, 'onnx/model_q4.onnx_data');
  await weights(graph, Buffer.from([0x08, 0x07, 0x12, 0x07]));
  await weights(data, randomBytes(16), 2 * mebibyte);

  const model = only(await probe(directory.path, bin));

  assert.equal(model.id, 'onnx-community/embeddinggemma-2-ONNX');
  assert.equal(model.bytes, 64 + 2 * mebibyte);
  assert.deepEqual(
    model.files.toSorted((a, b) => a.path.localeCompare(b.path)),
    [
      { path: graph, bytes: 64, format: 'onnx' },
      { path: data, bytes: 2 * mebibyte, format: 'onnx' },
    ],
  );
});

test('probe names a transformers.js folder by its own name when its parent holds files too', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  await weights(join(directory.path, 'models/notes.txt'), ascii('notes'), 5);
  await weights(join(directory.path, 'models/bge/config.json'), ascii('{}'), 2);
  await weights(
    join(directory.path, 'models/bge/onnx/model.onnx'),
    Buffer.from([0x08, 0x07]),
  );

  const model = only(await probe(directory.path, bin));

  assert.equal(model.id, 'bge');
});

test('probe joins a loose .onnx.data file to the graph of its stem and leaves out its AppleDouble file', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  const folder = join(directory.path, 'cohere-int8');
  const onnxHeader = Buffer.from([0x08, 0x07, 0x12, 0x07]);
  await weights(join(folder, 'cohere-encoder.int8.onnx'), onnxHeader);
  await weights(join(folder, 'cohere-encoder.int8.onnx.data'), randomBytes(16));
  await weights(join(folder, 'cohere-decoder.int8.onnx'), onnxHeader);
  await weights(
    join(folder, '._cohere-encoder.int8.onnx.data'),
    Buffer.from([0x00, 0x05, 0x16, 0x07]),
  );

  const report = await probe(directory.path, bin);

  assert.deepEqual(
    report.models.map(({ id, files }) => ({
      id,
      files: files.map(({ path }) => path).toSorted(),
    })),
    [
      {
        id: 'cohere-decoder.int8',
        files: [join(folder, 'cohere-decoder.int8.onnx')],
      },
      {
        id: 'cohere-encoder.int8',
        files: [
          join(folder, 'cohere-encoder.int8.onnx'),
          join(folder, 'cohere-encoder.int8.onnx.data'),
        ],
      },
    ],
  );
});

/** A stand-in for `rex` in a folder put first on PATH: it prints `rex hosts --json` with these hosts. */
async function fakeRex(
  folder: string,
  hosts: readonly { label: string; endpoints: string[] }[],
): Promise<string> {
  const bin = join(folder, 'rex-bin');
  await mkdir(bin);
  const output = JSON.stringify({
    home: { label: '', endpoint: 'unix:///tmp/rex.sock', this_machine: true },
    hosts: hosts.map((host, index) => ({
      host: { id: `host:${index}`, ...host },
      from: 'home',
      held: false,
    })),
    warnings: [],
  });
  await writeFile(
    join(bin, 'rex'),
    `#!${process.execPath}\nprocess.stdout.write(${JSON.stringify(output)});\n`,
    { mode: 0o755 },
  );
  return bin;
}

/** A local port nothing listens on: the port a server got, after the server closed. */
async function closedPort(): Promise<number> {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address !== null && typeof address === 'object');
  server.close();
  await once(server, 'close');
  return address.port;
}

/** Runs the caller with its stdout on a pipe and no FORCE_COLOR (nx sets it), so the table has no styles. */
async function models(args: readonly string[], bin: string) {
  return new Command(process.execPath, [cli, ...args], {
    env: {
      ...process.env,
      FORCE_COLOR: undefined,
      PATH: `${bin}:${process.env.PATH ?? ''}`,
    },
    clock: globalThis,
  }).run();
}

test('models reports a host it cannot reach as host-unreachable, exits 2 and probes only the hosts named', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const port = await closedPort();
  const bin = await fakeRex(directory.path, [
    { label: 'Closed Box', endpoints: [`ssh://127.0.0.1:${port}`] },
  ]);

  const run = await models(['closed box', '--json'], bin);

  assert.equal(run.exitCode, 2, run.stderr);
  const report: FleetReport = JSON.parse(run.stdout);
  assert.deepEqual(report.hosts, []);
  assert.deepEqual(report.models, []);
  assert.equal(report.problems.length, 1, run.stdout);
  const [problem] = report.problems;
  assert.ok(problem?.kind === 'host-unreachable', run.stdout);
  assert.equal(problem.host, 'Closed Box');
  assert.match(problem.error, /ECONNREFUSED/);
});

test('models prints the table header and a problem line for a host it cannot reach', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const port = await closedPort();
  const bin = await fakeRex(directory.path, [
    { label: 'Closed Box', endpoints: [`ssh://localhost:${port}`] },
  ]);

  const run = await models(['LOCALHOST'], bin);

  assert.equal(run.exitCode, 2, run.stderr);
  const lines = run.stdout.split('\n');
  assert.equal(lines[0], 'HOST  OWNER  MODEL  FORMAT  SIZE  SERVED  PATH');
  assert.equal(lines[2], 'PROBLEMS');
  assert.match(lines[3] ?? '', /^Closed Box {2}unreachable: /);
});

test('models exits 1 for a host that neither this machine nor rex knows', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeRex(directory.path, [
    { label: 'devbox', endpoints: ['ssh://devbox'] },
  ]);

  const run = await models(['nowhere'], bin);

  assert.equal(run.exitCode, 1);
  assert.equal(run.stdout, '');
  assert.match(run.stderr, /nowhere/);
});

test('models says in one line that rex is not on PATH and exits 1', async () => {
  await using directory = await new TemporaryFiles().directory('models-');

  const run = await new Command(process.execPath, [cli], {
    env: { ...process.env, PATH: directory.path },
    clock: globalThis,
  }).run();

  assert.equal(run.exitCode, 1);
  assert.equal(run.stdout, '');
  assert.equal(
    run.stderr,
    'models: rex not found on PATH; it lists the hosts to probe\n',
  );
});

const rexFailures = [
  {
    failure: 'exits non-zero',
    rex: `process.stderr.write('rex: home is not running\\n'); process.exitCode = 3;`,
    stderr: 'models: rex hosts exited with 3: rex: home is not running\n',
  },
  {
    failure: 'prints no JSON',
    rex: `process.stdout.write('hosts: none\\n');`,
    stderr: /^models: rex hosts printed no JSON: [^\n]+\n$/,
  },
] as const;

void test.each(rexFailures, ({ failure, rex, stderr }) =>
  test(`models gives rex's failure in one line and exits 1 when rex ${failure}`, async () => {
    await using directory = await new TemporaryFiles().directory('models-');
    const bin = join(directory.path, 'rex-bin');
    await mkdir(bin);
    await writeFile(join(bin, 'rex'), `#!${process.execPath}\n${rex}\n`, {
      mode: 0o755,
    });

    const run = await models([], bin);

    assert.equal(run.exitCode, 1);
    assert.equal(run.stdout, '');
    if (typeof stderr === 'string') assert.equal(run.stderr, stderr);
    else assert.match(run.stderr, stderr);
  }),
);

interface Running {
  pid: number;
  ppid: number;
  command: string;
}

async function running(): Promise<Running[]> {
  const run = await new Command(
    'ps',
    ['-A', '-ww', '-o', 'pid=,ppid=,command='],
    {
      env: process.env,
      clock: globalThis,
    },
  ).run();
  assert.equal(run.exitCode, 0, run.stderr);
  return run.stdout.split('\n').flatMap((line) => {
    const match = /^\s*(?<pid>\d+)\s+(?<ppid>\d+)\s(?<command>.*)$/.exec(line);
    return match?.groups?.pid === undefined ||
      match.groups.ppid === undefined ||
      match.groups.command === undefined
      ? []
      : [
          {
            pid: Number(match.groups.pid),
            ppid: Number(match.groups.ppid),
            command: match.groups.command,
          },
        ];
  });
}

/** The first process `pick` matches, polled until it runs or 30 s have passed. */
async function waitForProcess(
  pick: (each: Running) => boolean,
): Promise<Running> {
  const found = await poll(async () => (await running()).find(pick), {
    interval: 100,
    signal: undefined,
    clock: globalThis,
    deadline: performance.now() + 30_000,
  });
  assert.ok(found, 'the process never started');
  return found;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (isErrno(error, 'ESRCH')) return false;
    throw error;
  }
}

/** Whether `check` holds within 10 s. */
async function soon(check: () => Promise<boolean>): Promise<boolean> {
  const held = await poll(async () => ((await check()) ? true : undefined), {
    interval: 100,
    signal: undefined,
    clock: globalThis,
    deadline: performance.now() + 10_000,
  });
  return held === true;
}

test('probe sends SIGKILL to its walker and exits 1 when its stdin pipe closes', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  await using probing = await new Command(process.execPath, [cli, 'probe'], {
    env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` },
    clock: globalThis,
  }).start();
  const walker = await waitForProcess(
    ({ ppid, command }) => ppid === probing.pid && command.includes(' walk'),
  );

  probing.stdin.end();

  using limit = timeout(5000, { clock: globalThis });
  assert.deepEqual(await untilAborted(probing.ended, limit.signal), {
    exitCode: 1,
  });
  assert.equal(
    probing.stderrTail(),
    'models: stdin closed: the caller went away\n',
  );
  assert.ok(
    await soon(async () => !alive(walker.pid)),
    `walker ${walker.pid} still runs`,
  );
});

test('models leaves no walker and no temporary folder on this machine when the caller is stopped', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeRex(directory.path, []);
  const temporary = join(directory.path, 'tmp');
  await mkdir(temporary);
  await using caller = await new Command(process.execPath, [cli, '--json'], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ''}`,
      TMPDIR: temporary,
    },
    clock: globalThis,
  }).start({ stdin: 'ignore' });
  const walker = await waitForProcess(
    ({ command }) =>
      command.includes(`${temporary}/`) && command.includes('models.mjs walk'),
  );
  assert.equal((await readdir(temporary)).length, 1);

  caller.signal('SIGTERM');

  assert.deepEqual(await caller.ended, { signal: 'SIGTERM' });
  assert.ok(
    await soon(
      async () => !alive(walker.pid) && (await readdir(temporary)).length === 0,
    ),
    `walker ${walker.pid} or ${(await readdir(temporary)).join(', ')} remains`,
  );
});
