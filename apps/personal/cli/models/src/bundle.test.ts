import assert from 'node:assert/strict';
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';
import { Command } from '@zukhruf/process';

interface PrintedModel {
  readonly names: unknown;
  readonly files: readonly { readonly path: string }[];
}

function isPrintedFile(value: unknown): value is { path: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'path' in value &&
    typeof value.path === 'string'
  );
}

function isPrintedModel(value: unknown): value is PrintedModel {
  return (
    typeof value === 'object' &&
    value !== null &&
    'names' in value &&
    'files' in value &&
    Array.isArray(value.files) &&
    value.files.every(isPrintedFile)
  );
}

function isPrintedReport(
  value: unknown,
): value is { models: readonly PrintedModel[] } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'models' in value &&
    Array.isArray(value.models) &&
    value.models.every(isPrintedModel)
  );
}

test('the bundle runs from the plugin with no node_modules, and its walker finds a model under a root', async () => {
  await using root = await new TemporaryFiles().directory('models-bundle-');
  // The plugin as Claude Code caches it: the bundles, no source packages.
  const dist = join(root.path, 'plugin/cli/models/dist');
  await cp(new URL('../dist', import.meta.url), dist, { recursive: true });
  const home = join(root.path, 'home');
  await mkdir(home);
  const models = join(root.path, 'models');
  await mkdir(models);
  const json = Buffer.from('{"__metadata__":{}}');
  const length = Buffer.alloc(8);
  length.writeBigUInt64LE(BigInt(json.length));
  const path = join(models, 'model.safetensors');
  await writeFile(path, Buffer.concat([length, json]));

  const run = await new Command(
    process.execPath,
    [join(dist, 'cli.mjs'), 'probe', models],
    { env: { ...process.env, HOME: home }, clock: globalThis },
  ).run();

  assert.equal(run.exitCode, 0, run.stderr);
  const report: unknown = JSON.parse(run.stdout);
  assert.ok(isPrintedReport(report), run.stdout);
  assert.deepEqual(
    report.models
      .filter(({ files }) => files.some((file) => file.path === path))
      .map(({ names }) => names),
    [[{ source: 'disk walk', id: 'model', claim: 'loose' }]],
  );
});

test('the bundle prints the table of this machine from the plugin with no node_modules', async () => {
  await using root = await new TemporaryFiles().directory('models-bundle-');
  const dist = join(root.path, 'plugin/cli/models/dist');
  await cp(new URL('../dist', import.meta.url), dist, { recursive: true });
  const home = join(root.path, 'home');
  await mkdir(home);
  const bin = join(root.path, 'bin');
  await mkdir(bin);
  const report = {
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
      },
    ],
    unattached: [],
    problems: [],
  };
  // The caller runs its probe with the `node` of PATH: this one prints the report and scans nothing. It is a second
  // copy of the stand-in of modelsOfReport in cli.test.ts, which runs the source: a fix to one goes into both.
  await writeFile(
    join(bin, 'node'),
    `#!${process.execPath}\nprocess.stdout.write(${JSON.stringify(JSON.stringify(report))});\n`,
    { mode: 0o755 },
  );

  const run = await new Command(process.execPath, [join(dist, 'cli.mjs')], {
    env: {
      ...process.env,
      FORCE_COLOR: undefined,
      HOME: home,
      PATH: `${bin}:${process.env.PATH ?? ''}`,
    },
    clock: globalThis,
  }).run();

  assert.equal(run.exitCode, 0, run.stderr);
  assert.match(
    run.stdout,
    /^HOST .*\n\S+ +tiny +onnx +64 B +— +\/models\/tiny\.onnx\n$/,
  );
});
