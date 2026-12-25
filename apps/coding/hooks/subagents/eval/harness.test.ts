import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { delimiter, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { TemporaryFiles } from '@zukhruf/fs';
import { TcpEndpoint } from '@zukhruf/net';
import { test } from '@zukhruf/parameterized-test';

import { runToEnd } from '../src/testing/run.ts';

const harness = pathToFileURL(join(import.meta.dirname, 'harness.ts')).href;
const optimize = resolve(
  import.meta.dirname,
  '../../../../../tools/skill-evals/optimize/run.ts',
);
const fields = {
  type: 'result',
  session_id: 'session',
  num_turns: 3,
  total_cost_usd: 1,
};
const success = {
  ...fields,
  subtype: 'success',
  is_error: false,
  result: 'done',
};
const failure = {
  ...fields,
  subtype: 'error_during_execution',
  is_error: true,
  errors: ['boom'],
};

const failures = [
  failure,
  { ...failure, subtype: 'error_max_turns' },
  { ...failure, subtype: 'error_max_budget_usd' },
  { ...failure, subtype: 'error_max_structured_output_retries' },
];

// A home whose `program` prints `stdout` and exits with 0, first on the PATH.
async function fakeHome(
  home: string,
  program: string,
  stdout: string,
  settings: object,
) {
  const bin = join(home, 'bin');
  await mkdir(bin);
  await mkdir(join(home, '.claude'));
  await writeFile(
    join(home, '.claude/settings.json'),
    JSON.stringify(settings),
  );
  await writeFile(
    join(bin, program),
    `#!${process.execPath}\nprocess.stdin.resume().on('end', () => process.stdout.write(${JSON.stringify(stdout)}));\n`,
    { mode: 0o755 },
  );
  return {
    HOME: home,
    PATH: [bin, process.env['PATH']].join(delimiter),
  };
}

const evaluate = (script: string, env: NodeJS.ProcessEnv) =>
  runToEnd(process.execPath, ['--input-type=module', '--eval', script], {
    env,
  });

async function claudePrints(home: string, stdout: string) {
  const env = await fakeHome(home, 'claude', stdout, {});
  return evaluate(
    `import { claude } from ${JSON.stringify(harness)};
process.stdout.write(JSON.stringify(await claude([], ${JSON.stringify(home)}, 'prompt', 1)));`,
    env,
  );
}

void test.each([success, ...failures], (result) =>
  test(`claude's ${result.subtype} result is accepted`, async () => {
    await using folder = await new TemporaryFiles().directory('harness-eval-');

    const ended = await claudePrints(folder.path, JSON.stringify(result));

    assert.equal(ended.code, 0, ended.stderr);
    assert.deepEqual(JSON.parse(ended.stdout), result);
  }),
);

void test.each(
  [
    {
      name: 'of no known subtype',
      stdout: '{"type":"result","subtype":"unheard"}',
    },
    { name: 'that is not JSON', stdout: 'Not logged in' },
  ],
  ({ name, stdout }) =>
    test(`an output ${name} is refused with its start`, async () => {
      await using folder = await new TemporaryFiles().directory(
        'harness-eval-',
      );

      const ended = await claudePrints(folder.path, stdout);

      assert.equal(ended.code, 1);
      assert.ok(
        ended.stderr.includes(`claude gave no result: ${stdout}`),
        ended.stderr,
      );
    }),
);

void test('a claude that exits with 3 rejects with its code, stdout and stderr', async () => {
  await using folder = await new TemporaryFiles().directory('harness-eval-');
  const env = await fakeHome(folder.path, 'claude', '', {});
  await writeFile(
    join(folder.path, 'bin/claude'),
    '#!/bin/sh\ncat >/dev/null\necho out\necho err >&2\nexit 3\n',
  );

  const ended = await evaluate(
    `import { claude } from ${JSON.stringify(harness)};
const { code, stdout, stderr } = await claude([], ${JSON.stringify(folder.path)}, 'prompt', 1).catch((error) => error);
process.stdout.write(JSON.stringify({ code, stdout, stderr }));`,
    env,
  );

  assert.equal(ended.code, 0, ended.stderr);
  assert.deepEqual(JSON.parse(ended.stdout), {
    code: 3,
    stdout: 'out\n',
    stderr: 'err\n',
  });
});

void test('a bad .jsonl line is refused with its file and line number', async () => {
  await using folder = await new TemporaryFiles().directory('harness-eval-');
  const env = await fakeHome(folder.path, 'claude', '', {});
  const path = join(folder.path, 'key.jsonl');
  await writeFile(path, '\n{"n":1}\n{"n":"two"}\n');

  const ended = await evaluate(
    `import { readJsonl } from ${JSON.stringify(harness)};
import { z } from ${JSON.stringify(import.meta.resolve('zod'))};
await readJsonl(${JSON.stringify(path)}, z.object({ n: z.number() }));`,
    env,
  );

  assert.equal(ended.code, 1);
  assert.ok(ended.stderr.includes(`${path}:3`), ended.stderr);
  assert.match(ended.stderr, /cause.*ZodError/);
});

void test(
  'an optimize case whose claude exits with 0 and an error result fails, and the next case runs',
  {
    skip:
      process.platform === 'darwin' &&
      'the host login is read from the Keychain there, which a test cannot fake',
  },
  async () => {
    await using folder = await new TemporaryFiles().directory('harness-eval-');
    await using pool = await new TcpEndpoint().listen(() => {});
    const env = await fakeHome(folder.path, 'msb', JSON.stringify(failure), {
      env: { ANTHROPIC_BASE_URL: `http://127.0.0.1:${pool.address.port}` },
    });
    await writeFile(
      join(folder.path, '.claude/.credentials.json'),
      JSON.stringify({
        claudeAiOauth: { accessToken: 'fake', expiresAt: 8.64e15 },
      }),
    );
    const openaiEnv = join(folder.path, 'openai.env');
    await writeFile(openaiEnv, 'OPENAI_API_KEY=fake\n');

    const ended = await runToEnd(
      process.execPath,
      [
        optimize,
        '--iteration',
        '1',
        '--arm',
        'none',
        '--openai-env',
        openaiEnv,
        '15',
        '16',
      ],
      { env },
    );

    assert.equal(ended.code, 1);
    assert.match(ended.stderr, /^case 15 arm none: the run failed: /m);
    assert.match(ended.stderr, /^case 16 arm none: the run failed: /m);
    assert.deepEqual(
      JSON.parse(
        await readFile(
          join(
            folder.path,
            '.claude/skill-workspaces/optimize/iteration-1/run-1/eval-timing-cli-latency/none/outputs/result.json',
          ),
          'utf8',
        ),
      ),
      failure,
    );
  },
);
