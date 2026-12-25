// Runs run.ts, grade.ts and report.ts from outside, in a temporary home, with a
// fake `msb` first on the PATH: no VM starts and no model is called.
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';

import { TemporaryFiles } from '@zukhruf/fs';
import { TcpEndpoint } from '@zukhruf/net';
import { test } from '@zukhruf/parameterized-test';
import { Command } from '@zukhruf/process';

type Printed = { stdout: string; stderr?: string; exitCode?: number };

const claude = (fields: object): Printed => ({
  stdout: JSON.stringify({
    type: 'result',
    subtype: 'success',
    session_id: 'session',
    is_error: false,
    num_turns: 3,
    total_cost_usd: 0.5,
    ...fields,
  }),
});

const answered = claude({
  result: 'the answer',
  duration_ms: 1200,
  modelUsage: { 'claude-opus-5-5': {} },
  usage: {
    input_tokens: 1,
    output_tokens: 20,
    cache_read_input_tokens: 300,
  },
});

const graded = claude({
  result: `Here it is:
{"assertion_results": [
  {"text": "first", "passed": true, "evidence": "a quote"},
  {"text": "second", "passed": false, "evidence": "not there"}
]}`,
});

const usageLimit = {
  ...claude({
    is_error: true,
    terminal_reason: 'api_error',
    api_error_status: 429,
    api_error: 'usage_limit_reached',
    result: "You've hit your weekly limit",
  }),
  exitCode: 1,
};

/** The folder of case 15 in an iteration, for one arm. */
const out = (home: string, arm = 'none', run = 1) =>
  join(
    home,
    `.claude/skill-workspaces/optimize/iteration-1/run-${run}/eval-timing-cli-latency/${arm}`,
  );

async function write(file: string, text: string) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);
}

/** A home whose user settings name no pool. */
async function temporaryHome() {
  const home = await new TemporaryFiles().directory('optimize-evals-');
  await write(join(home.path, '.claude/settings.json'), '{}');
  return home;
}

const json = async (file: string): Promise<unknown> =>
  JSON.parse(await readFile(file, 'utf8'));

const script = (home: string, name: string, args: string[]) =>
  new Command(process.execPath, [join(import.meta.dirname, name), ...args], {
    env: {
      HOME: home,
      PATH: [join(home, 'bin'), process.env['PATH']].join(delimiter),
    },
    clock: globalThis,
  }).run();

/** Runs a script whose VMs are fake: the agent's prints `agent`, the grader's (2G of memory) `grader`. */
async function evaluate(
  home: string,
  name: string,
  args: string[],
  { agent, grader }: { agent: Printed; grader: Printed },
) {
  await using pool = await new TcpEndpoint().listen(() => {});
  await write(
    join(home, '.claude/settings.json'),
    JSON.stringify({
      env: { ANTHROPIC_BASE_URL: `http://127.0.0.1:${pool.address.port}` },
    }),
  );
  await write(
    join(home, '.claude/.credentials.json'),
    JSON.stringify({
      claudeAiOauth: { accessToken: 'fake', expiresAt: 8.64e15 },
    }),
  );
  await write(join(home, 'openai.env'), 'OPENAI_API_KEY=fake\n');
  await mkdir(join(home, 'bin'), { recursive: true });
  await writeFile(
    join(home, 'bin/msb'),
    `#!${process.execPath}
const printed = process.argv.includes('2G') ? ${JSON.stringify(grader)} : ${JSON.stringify(agent)};
process.stdin.resume().on('end', () => {
  process.stderr.write(printed.stderr ?? '');
  process.stdout.write(printed.stdout);
  process.exitCode = printed.exitCode ?? 0;
});
`,
    { mode: 0o755 },
  );
  return await script(home, name, args);
}

const runArgs = (home: string, arm = 'none') => [
  '--iteration',
  '1',
  '--arm',
  arm,
  '--openai-env',
  join(home, 'openai.env'),
  '15',
];

const skip =
  process.platform === 'darwin' &&
  'the host login is read from the Keychain there, which a test cannot fake';

void test(
  'a run that answers is graded, with its tokens, cost and pass rate on disk',
  { skip },
  async () => {
    await using home = await temporaryHome();

    const ended = await evaluate(home.path, 'run.ts', runArgs(home.path), {
      agent: answered,
      grader: graded,
    });

    assert.equal(ended.exitCode, 0, ended.stderr);
    assert.deepEqual(await json(join(out(home.path), 'timing.json')), {
      total_tokens: 321,
      duration_ms: 1200,
      num_turns: 3,
      cost_usd: 0.5,
      models: ['claude-opus-5-5'],
      is_error: false,
    });
    assert.deepEqual(await json(join(out(home.path), 'grading.json')), {
      assertion_results: [
        { text: 'first', passed: true, evidence: 'a quote' },
        { text: 'second', passed: false, evidence: 'not there' },
      ],
      summary: { passed: 1, failed: 1, total: 2, pass_rate: 0.5 },
    });
  },
);

void test.each(
  [
    {
      name: "claude's error from a VM that exits with 1",
      agent: usageLimit,
      reason: "api_error 429 usage_limit_reached: You've hit your weekly limit",
    },
    {
      name: 'an error result with no reason and no reply',
      agent: claude({
        subtype: 'error_during_execution',
        is_error: true,
        errors: ['boom'],
      }),
      reason: 'error: ',
    },
    {
      name: 'a VM that prints no JSON',
      agent: { stdout: 'Killed', stderr: 'pulling\nno space\n', exitCode: 3 },
      reason: 'msb exited 3: no space',
    },
    {
      name: 'a VM that prints JSON of no result',
      agent: { stdout: 'null', stderr: 'gone', exitCode: 4 },
      reason: 'msb exited 4: gone',
    },
  ],
  ({ name, agent, reason }) =>
    test(
      `${name} fails its case, which is not graded, and the next case runs`,
      { skip },
      async () => {
        await using home = await temporaryHome();

        const ran = await evaluate(
          home.path,
          'run.ts',
          [...runArgs(home.path), '16'],
          { agent, grader: graded },
        );
        const regraded = await script(home.path, 'grade.ts', [
          '--iteration',
          '1',
          '--arm',
          'none',
          '15',
        ]);

        const line = `case 15 arm none: the run failed: ${reason}\n`;
        assert.equal(ran.exitCode, 1);
        assert.equal(
          ran.stderr,
          `${line}case 16 arm none: the run failed: ${reason}\n`,
        );
        assert.equal(regraded.exitCode, 1);
        assert.equal(regraded.stderr, line);
      },
    ),
);

void test.each(
  [
    {
      name: 'fails with a claude error',
      grader: usageLimit,
      reason: /the grader failed: api_error 429 usage_limit_reached: You've/,
    },
    {
      name: 'exits with JSON that is no result',
      grader: { stdout: 'null', stderr: 'gone', exitCode: 4 },
      reason: /the grader failed: msb exited 4: gone/,
    },
    {
      name: 'replies with no JSON',
      grader: claude({ result: 'all of them pass' }),
      reason: /the grader's reply is not JSON .*; it is kept in .*reply\.txt/,
    },
    {
      name: 'gives an error result that is not marked as an error',
      grader: claude({ subtype: 'error_max_turns', errors: [] }),
      reason: /the grader's reply is not JSON /,
    },
    {
      name: 'replies with JSON that has no list',
      grader: claude({ result: '{"assertion_results": "all"}' }),
      reason: /the grader's reply has no assertion_results list; it is kept in/,
    },
  ],
  ({ name, grader, reason }) =>
    test(
      `a grader that ${name} fails its case and writes no grade, and the next case runs`,
      { skip },
      async () => {
        await using home = await temporaryHome();

        const ended = await evaluate(
          home.path,
          'run.ts',
          [...runArgs(home.path), '16'],
          { agent: answered, grader },
        );

        assert.equal(ended.exitCode, 1);
        assert.match(ended.stderr, reason);
        assert.match(ended.stderr, /^case 16 arm none: the grader/m);
        const written = await readdir(out(home.path));
        assert.ok(!written.includes('grading.json'));
      },
    ),
);

void test(
  'a grader whose VM prints no JSON stops the iteration',
  { skip },
  async () => {
    await using home = await temporaryHome();

    const ended = await evaluate(home.path, 'run.ts', runArgs(home.path), {
      agent: answered,
      grader: { stdout: 'Killed', stderr: 'no space', exitCode: 3 },
    });

    assert.equal(ended.exitCode, 1);
    assert.match(ended.stderr, /exited 3 with no claude result: no space/);
  },
);

void test('a second grade keeps the first', { skip }, async () => {
  await using home = await temporaryHome();
  const folder = out(home.path);
  await write(join(folder, 'run.json'), '{}');
  await write(join(folder, 'outputs/result.json'), answered.stdout);
  await write(join(folder, 'grading.json'), '{"earlier":true}');

  const ended = await evaluate(
    home.path,
    'grade.ts',
    ['--iteration', '1', '--arm', 'none', '15'],
    { agent: answered, grader: graded },
  );

  assert.equal(ended.exitCode, 0, ended.stderr);
  assert.match(
    ended.stdout,
    /\{"passed":1,"failed":1,"total":2,"pass_rate":0\.5\}/,
  );
  assert.deepEqual(await json(join(folder, 'grading.v1.json')), {
    earlier: true,
  });
});

void test('the report adds up each arm and lists what a skill arm failed', async () => {
  await using home = await temporaryHome();
  const runs = [
    { arm: 'none', run: 1, passed: [true, false], rate: 0.5, cost: 1 },
    // A grade of no assertion has the rate 0/0, which JSON writes as null.
    { arm: 'none', run: 2, passed: [], rate: null, cost: undefined },
    { arm: 'optimize', run: 1, passed: [true, false], rate: 0.5, cost: 3 },
    { arm: 'optimize', run: 2, passed: [true, true], rate: 1, cost: 2 },
  ];
  for (const { arm, run, passed, rate, cost } of runs) {
    const folder = out(home.path, arm, run);
    await write(
      join(folder, 'grading.json'),
      JSON.stringify({
        assertion_results: passed.map((one) => ({
          text: 'text',
          passed: one,
          evidence: `quote ${run}`,
        })),
        summary: { pass_rate: rate },
      }),
    );
    await write(
      join(folder, 'timing.json'),
      JSON.stringify({ cost_usd: cost }),
    );
    await write(join(folder, 'run.json'), '{"wall_seconds":10}');
  }

  const ended = await script(home.path, 'report.ts', ['--iteration', '1']);

  assert.equal(ended.exitCode, 0, ended.stderr);
  assert.match(ended.stdout, /^ {2}15\.1 {2}none 1\/2 {2}optimize 2\/2 /m);
  assert.match(ended.stdout, /^ {2}15\.2 {2}none 0\/2 {2}optimize 1\/2 /m);
  assert.match(ended.stdout, /: 1\n- 15\.2 optimize run-1: quote 1\n$/);
  assert.deepEqual(
    await json(
      join(
        home.path,
        '.claude/skill-workspaces/optimize/iteration-1/benchmark.json',
      ),
    ),
    {
      run_summary: {
        none: {
          runs: 2,
          pass_rate: { mean: 0.25, stddev: 0.25 },
          cost_usd: { mean: 0.5 },
          time_seconds: { mean: 10 },
        },
        optimize: {
          runs: 2,
          pass_rate: { mean: 0.75, stddev: 0.25 },
          cost_usd: { mean: 2.5 },
          time_seconds: { mean: 10 },
        },
        delta_against_none: {
          optimize: { pass_rate: 0.5, cost_usd: 2, time_seconds: 0 },
        },
      },
    },
  );
});

void test('the report refuses a grading.json with no summary', async () => {
  await using home = await temporaryHome();
  const folder = out(home.path);
  await write(join(folder, 'grading.json'), '{"assertion_results":[]}');
  await write(join(folder, 'timing.json'), '{}');
  await write(join(folder, 'run.json'), '{"wall_seconds":10}');

  const ended = await script(home.path, 'report.ts', ['--iteration', '1']);

  assert.equal(ended.exitCode, 1);
  assert.ok(
    ended.stderr.includes(`${folder}/grading.json has no summary`),
    ended.stderr,
  );
});

void test.each(
  [
    { name: 'run.ts', args: ['--arm', 'none', '15'] },
    { name: 'grade.ts', args: ['--arm', 'none', '15'] },
    { name: 'report.ts', args: [] },
  ],
  ({ name, args }) =>
    test(`${name} with no iteration, or an empty one, prints its usage`, async () => {
      await using home = await temporaryHome();

      const absent = await script(home.path, name, args);
      const empty = await script(home.path, name, ['--iteration', '', ...args]);

      const usage = `usage: node tools/skill-evals/optimize/${name} --iteration <n>`;
      assert.equal(absent.exitCode, 1);
      assert.ok(absent.stderr.includes(usage), absent.stderr);
      assert.equal(empty.exitCode, 1);
      assert.ok(empty.stderr.includes(usage), empty.stderr);
    }),
);

void test('an empty or absent OPENAI_API_KEY is refused before a VM starts', async () => {
  await using home = await temporaryHome();
  const env = join(home.path, 'openai.env');

  await writeFile(env, 'OPENAI_API_KEY=\n');
  const empty = await script(home.path, 'run.ts', runArgs(home.path));
  await writeFile(env, 'OTHER=1\n');
  const absent = await script(home.path, 'run.ts', runArgs(home.path));

  assert.equal(empty.exitCode, 1);
  assert.ok(empty.stderr.includes(`${env} has no OPENAI_API_KEY`));
  assert.equal(absent.exitCode, 1);
  assert.ok(absent.stderr.includes(`${env} has no OPENAI_API_KEY`));
});

void test('an arm of no known kind, and a skill folder with no name, are refused', async () => {
  await using home = await temporaryHome();
  await write(join(home.path, 'nameless/SKILL.md'), '# No frontmatter\n');

  const unknown = await script(
    home.path,
    'run.ts',
    runArgs(home.path, 'other'),
  );
  const nameless = await script(
    home.path,
    'run.ts',
    runArgs(home.path, 'baseline:~/nameless'),
  );

  assert.equal(unknown.exitCode, 1);
  assert.match(unknown.stderr, /arm other: name optimize, baseline:/);
  assert.equal(nameless.exitCode, 1);
  assert.match(nameless.stderr, /nameless\/SKILL\.md names no skill/);
});
