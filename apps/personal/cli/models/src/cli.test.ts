import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { chmod, mkdir, readdir, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { poll, timeout, untilAborted } from '@zukhruf/async';
import { TemporaryFiles, isErrno } from '@zukhruf/fs';
import type { Inventory, Model } from '@zukhruf/model-discovery';
import { test } from '@zukhruf/parameterized-test';
import { Command } from '@zukhruf/process';

const cli = fileURLToPath(new URL('cli.ts', import.meta.url));

/** A file of `bytes` bytes: the header, then random bytes, so no file system stores it sparse. */
async function weights(path: string, header: Uint8Array, bytes = 64) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(
    path,
    Buffer.concat([header, randomBytes(Math.max(0, bytes - header.length))]),
  );
}

const ascii = (text: string) => Buffer.from(text, 'latin1');

function u32(value: number): Buffer {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
}

function u64(value: number): Buffer {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(BigInt(value));
  return bytes;
}

function ggufString(text: string): Buffer {
  const bytes = Buffer.from(text);
  return Buffer.concat([u64(bytes.length), bytes]);
}

/** A GGUF v3 header with no tensors and one key, general.architecture: the least a GGUF model file holds. */
const ggufHeader = Buffer.concat([
  ascii('GGUF'),
  u32(3),
  u64(0),
  u64(1),
  ggufString('general.architecture'),
  u32(8),
  ggufString('llama'),
]);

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
  assert.ok(isObject(address));
  return Object.assign(server, { port: address.port });
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function isModel(value: unknown): value is Model {
  return (
    isObject(value) &&
    'names' in value &&
    Array.isArray(value.names) &&
    value.names.length > 0 &&
    value.names.every(isObject) &&
    'files' in value &&
    Array.isArray(value.files) &&
    value.files.length > 0 &&
    value.files.every(
      (file: unknown) =>
        isObject(file) && 'path' in file && typeof file.path === 'string',
    ) &&
    'servedBy' in value &&
    Array.isArray(value.servedBy) &&
    value.servedBy.every(isObject)
  );
}

function isInventory(value: unknown): value is Inventory {
  return (
    isObject(value) &&
    'models' in value &&
    Array.isArray(value.models) &&
    value.models.every(isModel) &&
    'unattached' in value &&
    Array.isArray(value.unattached) &&
    'problems' in value &&
    Array.isArray(value.problems) &&
    value.problems.every(isObject)
  );
}

/**
 * Runs `models probe ROOT` with HOME at `directory/home` and the stand-ins of `bin` first on PATH, and keeps what lies
 * under `directory`: on macOS the probe also reads the apps of /Applications, which the test does not own.
 */
async function probe(
  directory: string,
  root: string,
  bin: string,
): Promise<Inventory> {
  const run = await new Command(process.execPath, [cli, 'probe', root], {
    env: {
      ...process.env,
      HOME: join(directory, 'home'),
      PATH: `${bin}:${process.env.PATH ?? ''}`,
    },
    clock: globalThis,
  }).run();
  assert.equal(run.exitCode, 0, run.stderr);
  const report: unknown = JSON.parse(run.stdout);
  assert.ok(isInventory(report), run.stdout);
  const inside = (path: string) => path.startsWith(`${directory}/`);
  return {
    ...report,
    models: report.models.filter(({ files }) =>
      files.some(({ path }) => inside(path)),
    ),
    problems: report.problems.filter(
      (problem) => !('path' in problem) || inside(problem.path),
    ),
  };
}

function only(report: Inventory): Model {
  assert.equal(report.models.length, 1, JSON.stringify(report.models));
  const [model] = report.models;
  assert.ok(model);
  return model;
}

test('probe finds a model file under a ROOT as a loose model of the disk walk, from the bundled walker', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  const path = join(directory.path, 'loose/model.safetensors');
  await weights(path, safetensorsHeader());

  const model = only(
    await probe(directory.path, join(directory.path, 'loose'), bin),
  );

  assert.deepEqual(model.names, [
    { source: 'disk walk', id: 'model', claim: 'loose' },
  ]);
  assert.deepEqual(
    model.files.map(({ path, format, bytes }) => ({ path, format, bytes })),
    [{ path, format: 'safetensors', bytes: 64 }],
  );
  assert.deepEqual(model.servedBy, []);
});

test('probe names the models of the Hugging Face cache of HOME, one per quantization', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  await mkdir(join(directory.path, 'empty'));
  const repo = join(
    directory.path,
    'home/.cache/huggingface/hub/models--LiquidAI--LFM3-1.7B-GGUF',
  );
  const snapshot = join(repo, 'snapshots/e618a69');
  const files = {
    'LFM3-1.7B-BF16.gguf': 'a1',
    'LFM3-1.7B-Q4_K_M-00001-of-00002.gguf': 'c3',
    'LFM3-1.7B-Q4_K_M-00002-of-00002.gguf': 'd4',
  };
  await mkdir(snapshot, { recursive: true });
  for (const [name, hash] of Object.entries(files)) {
    await weights(join(repo, 'blobs', hash), ggufHeader, 100);
    await symlink(`../../blobs/${hash}`, join(snapshot, name));
  }
  await mkdir(join(repo, 'refs'));
  await writeFile(join(repo, 'refs/main'), 'e618a69');

  const report = await probe(
    directory.path,
    join(directory.path, 'empty'),
    bin,
  );

  assert.deepEqual(
    report.models.map(({ names, files, bytes }) => ({
      names,
      files: files.map(({ realPath }) => realPath),
      bytes,
    })),
    [
      {
        names: [
          {
            source: 'Hugging Face',
            id: 'LiquidAI/LFM3-1.7B-GGUF:BF16',
            claim: 'owner',
          },
        ],
        files: [join(repo, 'blobs/a1')],
        bytes: 100,
      },
      {
        names: [
          {
            source: 'Hugging Face',
            id: 'LiquidAI/LFM3-1.7B-GGUF:Q4_K_M',
            claim: 'owner',
          },
        ],
        files: [join(repo, 'blobs/c3'), join(repo, 'blobs/d4')],
        bytes: 200,
      },
    ],
  );
});

test('probe names an Ollama blob of HOME from the manifest that lists it', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  await mkdir(join(directory.path, 'empty'));
  const models = join(directory.path, 'home/.ollama/models');
  const digest = 'ab'.repeat(32);
  const blob = join(models, 'blobs', `sha256-${digest}`);
  await weights(blob, ggufHeader);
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

  const model = only(
    await probe(directory.path, join(directory.path, 'empty'), bin),
  );

  assert.deepEqual(model.names, [
    { source: 'Ollama', id: 'llama3:8b', claim: 'owner' },
  ]);
  assert.deepEqual(
    model.files.map(({ path, format }) => ({ path, format })),
    [{ path: blob, format: 'gguf' }],
  );
});

test('probe reports a folder it may not read and walks the rest', async (t) => {
  if (process.getuid?.() === 0) {
    t.skip('root reads a folder of mode 000');
    return;
  }
  await using directory = await new TemporaryFiles().directory('models-');
  const bin = await fakeListeners(directory.path);
  const root = join(directory.path, 'root');
  const locked = join(root, 'locked');
  await weights(join(locked, 'inside/hidden.safetensors'), safetensorsHeader());
  await weights(join(root, 'open.safetensors'), safetensorsHeader());
  await chmod(locked, 0o000);
  try {
    const report = await probe(directory.path, root, bin);

    assert.deepEqual(
      report.models.map(({ names }) => names[0].id),
      ['open'],
    );
    assert.deepEqual(report.problems, [
      {
        kind: 'folder-unreadable',
        discoverer: 'disk-walk',
        path: locked,
        code: 'EACCES',
      },
    ]);
  } finally {
    await chmod(locked, 0o755);
  }
});

test('probe attaches a llama.cpp entry to the file it runs, keeps an entry with no model path apart and reports one whose file no model has', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  await mkdir(join(directory.path, 'empty'));
  const repo = join(
    directory.path,
    'home/.cache/huggingface/hub/models--org--tiny-GGUF',
  );
  const link = join(repo, 'snapshots/rev/tiny-Q8_0.gguf');
  await weights(join(repo, 'blobs/e5'), ggufHeader);
  await mkdir(dirname(link), { recursive: true });
  await symlink('../../blobs/e5', link);
  const missing = join(directory.path, 'gone/model.gguf');
  // Recorded from llama.cpp's router (`llama serve`) on :9931, with a first entry that runs the fixture file and a
  // last one that runs a file no model has.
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
      {
        id: 'gone',
        object: 'model',
        owned_by: 'llamacpp',
        status: { value: 'unloaded', args: ['llama', '--model', missing] },
      },
    ],
  };
  await using server = await modelServer(payload);
  const { port } = server;
  const bin = await fakeListeners(directory.path, [
    { server: 'llama-server', port, pid: 4001, ppid: 1 },
  ]);

  const report = await probe(
    directory.path,
    join(directory.path, 'empty'),
    bin,
  );

  const origin = `http://127.0.0.1:${port}`;
  assert.deepEqual(only(report).servedBy, [
    {
      kind: 'served',
      source: 'llama.cpp',
      origin,
      name: 'org/tiny-GGUF:Q8_0',
      status: 'loaded',
      runs: { kind: 'file', path: link },
    },
  ]);
  assert.deepEqual(report.unattached, [
    {
      kind: 'served',
      source: 'llama.cpp',
      origin,
      name: 'LiquidAI/LFM3-1.7B-GGUF:BF16',
      status: 'failed',
      runs: { kind: 'unknown' },
    },
  ]);
  assert.deepEqual(report.problems, [
    {
      kind: 'runs-unresolved',
      served: {
        kind: 'served',
        source: 'llama.cpp',
        origin,
        name: 'gone',
        status: 'unloaded',
        runs: { kind: 'file', path: missing },
      },
    },
  ]);
});

test('probe leaves out the child server that llama.cpp runs for a loaded model and keeps its router entry', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  await mkdir(join(directory.path, 'empty'));
  const repo = join(
    directory.path,
    'home/.cache/huggingface/hub/models--org--tiny-GGUF',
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

  const report = await probe(
    directory.path,
    join(directory.path, 'empty'),
    bin,
  );

  assert.deepEqual(
    only(report).servedBy.map(({ origin, name }) => ({ origin, name })),
    [{ origin: `http://127.0.0.1:${router.port}`, name: 'org/tiny-GGUF:Q8_0' }],
  );
  assert.deepEqual(report.unattached, []);
  assert.deepEqual(report.problems, []);
});

/** A home folder whose `.ssh` holds these files, each path under `.ssh` to its text. */
async function homeWithSsh(
  folder: string,
  files: Readonly<Record<string, string>>,
): Promise<string> {
  const home = join(folder, 'home');
  await mkdir(home);
  for (const [path, text] of Object.entries(files)) {
    const file = join(home, '.ssh', path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  }
  return home;
}

/** This machine's name as the caller shows it: its host name without the domain. */
const thisMachine = hostname().split('.')[0] ?? hostname();

/** Runs the caller with HOME at `home`, its stdout on a pipe and no FORCE_COLOR (nx sets it), so the table has no styles. */
async function models(args: readonly string[], home: string) {
  return new Command(process.execPath, [cli, ...args], {
    env: { ...process.env, FORCE_COLOR: undefined, HOME: home },
    clock: globalThis,
  }).run();
}

test('models --help prints the usage alone on stdout and exits 0', async () => {
  await using directory = await new TemporaryFiles().directory('models-');

  // The only folder of PATH is empty, so a caller that ignores --help starts no probe of this machine.
  const run = await new Command(process.execPath, [cli, '--help'], {
    env: { ...process.env, HOME: directory.path, PATH: directory.path },
    clock: globalThis,
  }).run();

  assert.equal(run.exitCode, 0, run.stderr);
  assert.match(run.stdout, /^usage: models \[HOST\.\.\.\] /);
  assert.equal(run.stderr, '');
});

test('models knows this machine and each Host alias of ~/.ssh/config and the files it includes, once each', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const home = await homeWithSsh(directory.path, {
    config: [
      '# Host commented',
      'Host a b *.wild !neg',
      '  HostName 127.0.0.1',
      'Include extra/*.conf',
      'Match host a',
      '  User nobody',
      'Host A',
      'Host=d # the last one',
      '',
    ].join('\n'),
    'extra/one.conf': 'Host c\n',
  });

  const run = await models(['zzz'], home);

  assert.equal(run.exitCode, 1);
  assert.equal(run.stdout, '');
  assert.equal(
    run.stderr,
    `models: no host is named zzz; hosts: ${thisMachine}, a, b, c, d\n`,
  );
});

test('models knows only this machine when HOME has no ~/.ssh/config', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const home = await homeWithSsh(directory.path, {});

  const run = await models(['zzz'], home);

  assert.equal(run.exitCode, 1);
  assert.equal(run.stdout, '');
  assert.equal(
    run.stderr,
    `models: no host is named zzz; hosts: ${thisMachine}\n`,
  );
});

interface Failure {
  readonly kind: unknown;
  readonly host: unknown;
  readonly error: string;
}

/** Whether the caller printed a report whose every problem has an error message. */
function isFailures(value: unknown): value is {
  readonly hosts: unknown;
  readonly models: unknown;
  readonly problems: readonly Failure[];
} {
  return (
    isObject(value) &&
    'hosts' in value &&
    'models' in value &&
    'problems' in value &&
    Array.isArray(value.problems) &&
    value.problems.every(
      (problem: unknown) =>
        isObject(problem) &&
        'kind' in problem &&
        'host' in problem &&
        'error' in problem &&
        typeof problem.error === 'string',
    )
  );
}

/*
 * ssh -G reads the config of the user's passwd home, not of HOME, so a Host of the test's config resolves as that
 * name alone: a name under .invalid, which no resolver answers (RFC 6761), is a host the caller cannot reach.
 */
test('models reports a host it cannot reach as host-unreachable, exits 2 and probes only the hosts named', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const home = await homeWithSsh(directory.path, {
    config: 'Host closed.invalid\nHost other.invalid\n',
  });

  const run = await models(['CLOSED.INVALID', '--json'], home);

  assert.equal(run.exitCode, 2, run.stderr);
  const report: unknown = JSON.parse(run.stdout);
  assert.ok(isFailures(report), run.stdout);
  assert.deepEqual(report.hosts, []);
  assert.deepEqual(report.models, []);
  assert.equal(report.problems.length, 1, run.stdout);
  const [problem] = report.problems;
  assert.ok(problem);
  assert.equal(problem.kind, 'host-unreachable', run.stdout);
  assert.equal(problem.host, 'closed.invalid');
  assert.match(problem.error, /closed\.invalid/);
});

test('models prints the table header and a problem line for a host it cannot reach', async () => {
  await using directory = await new TemporaryFiles().directory('models-');
  const home = await homeWithSsh(directory.path, {
    config: 'Host closed.invalid\n',
  });

  const run = await models(['closed.invalid'], home);

  assert.equal(run.exitCode, 2, run.stderr);
  const lines = run.stdout.split('\n');
  assert.equal(lines[0], 'HOST  NAMES  FORMAT  SIZE  SERVED  PATH');
  assert.equal(lines[2], 'PROBLEMS');
  assert.match(lines[3] ?? '', /^closed\.invalid {2}unreachable: /);
});

/** Runs the caller on this machine alone, with a stand-in for `node` first on PATH that prints `report` as its probe. */
async function modelsOfReport(report: unknown) {
  await using directory = await new TemporaryFiles().directory('models-');
  const home = await homeWithSsh(directory.path, {});
  const bin = join(directory.path, 'bin');
  await mkdir(bin);
  await writeFile(
    join(bin, 'node'),
    `#!${process.execPath}\nprocess.stdout.write(${JSON.stringify(JSON.stringify(report))});\n`,
    { mode: 0o755 },
  );
  return await new Command(process.execPath, [cli], {
    env: {
      ...process.env,
      FORCE_COLOR: undefined,
      HOME: home,
      PATH: `${bin}:${process.env.PATH ?? ''}`,
    },
    clock: globalThis,
  }).run();
}

test('models reports a host whose report has a problem of an unknown kind as unreachable, with the path of the fault, and exits 2', async () => {
  const run = await modelsOfReport({
    host: 'devbox',
    platform: 'linux',
    models: [],
    unattached: [],
    problems: [{ kind: 'disk-on-fire', path: '/models' }],
  });

  assert.equal(run.exitCode, 2, run.stderr);
  assert.match(
    run.stdout,
    /\nPROBLEMS\n\S+ {2}unreachable: its report has a wrong shape: .* at problems\[0\]\.kind\n$/,
  );
});

test('models reports a host whose report is {} as unreachable, with the path of each fault on one line, and exits 2', async () => {
  const run = await modelsOfReport({});

  assert.equal(run.exitCode, 2, run.stderr);
  assert.match(
    run.stdout,
    /\nPROBLEMS\n\S+ {2}unreachable: its report has a wrong shape: .* at host .* at platform .* at models .* at unattached .* at problems\n$/,
  );
});

test('models lists the models of a report that has keys it does not know, and exits 0', async () => {
  const run = await modelsOfReport({
    host: 'devbox',
    platform: 'linux',
    models: [
      {
        names: [{ source: 'disk walk', id: 'tiny', claim: 'loose' }],
        files: [
          {
            path: '/models/tiny.onnx',
            realPath: '/models/tiny.onnx',
            role: 'model',
            format: 'onnx',
            bytes: 64,
          },
        ],
        bytes: 64,
        servedBy: [],
        license: 'mit',
      },
    ],
    unattached: [],
    problems: [],
    tookMs: 12,
  });

  assert.equal(run.exitCode, 0, run.stderr);
  assert.deepEqual(run.stdout.split('\n').slice(1), [
    `${thisMachine.padEnd(4)}  tiny   onnx    64 B  —       /models/tiny.onnx`,
    '',
  ]);
});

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
    ({ ppid, command }) => ppid === probing.pid && command.includes('/walker.'),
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
  const home = await homeWithSsh(directory.path, {});
  const temporary = join(directory.path, 'tmp');
  await mkdir(temporary);
  await using caller = await new Command(process.execPath, [cli, '--json'], {
    env: { ...process.env, HOME: home, TMPDIR: temporary },
    clock: globalThis,
  }).start({ stdin: 'ignore' });
  const walker = await waitForProcess(
    ({ command }) =>
      command.includes(`${temporary}/`) && command.includes('/walker.mjs'),
  );
  const folders = await readdir(temporary);
  assert.equal(folders.length, 1);
  // The probe and the walker it starts; the frame they came in is gone.
  assert.deepEqual((await readdir(join(temporary, ...folders))).toSorted(), [
    'models.mjs',
    'walker.mjs',
  ]);

  caller.signal('SIGTERM');

  assert.deepEqual(await caller.ended, { signal: 'SIGTERM' });
  assert.ok(
    await soon(
      async () => !alive(walker.pid) && (await readdir(temporary)).length === 0,
    ),
    `walker ${walker.pid} or ${(await readdir(temporary)).join(', ')} remains`,
  );
});
