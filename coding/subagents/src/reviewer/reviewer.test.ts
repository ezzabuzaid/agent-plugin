import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';

const run = promisify(execFile);
const hookEntry = new URL('../hook.ts', import.meta.url).pathname;
const scriptEntry = new URL('check-report.ts', import.meta.url).pathname;

// The hook as Claude Code runs it: hook input on stdin, the decision on stdout.
async function hook(input: Record<string, unknown>) {
  const child = spawn(process.execPath, [hookEntry], {
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  child.stdin.end(JSON.stringify(input));
  const out = await text(child.stdout);
  await new Promise((done) => child.once('close', done));
  return out.trim() === '' ? undefined : JSON.parse(out);
}
function specific(output: unknown, field: string): string | undefined {
  if (
    typeof output !== 'object' ||
    output === null ||
    !('hookSpecificOutput' in output)
  )
    return undefined;
  const fields = output.hookSpecificOutput;
  if (typeof fields !== 'object' || fields === null || !(field in fields))
    return undefined;
  const value: unknown = Object.entries(fields).find(
    ([key]) => key === field,
  )?.[1];
  return typeof value === 'string' ? value : undefined;
}
const decision = (output: unknown) => specific(output, 'permissionDecision');
const reason = (output: unknown) =>
  specific(output, 'permissionDecisionReason') ?? '';
const feedback = (output: unknown) =>
  specific(output, 'additionalContext') ?? '';

// A repo with one source file the findings cite.
async function repoWithSource(folder: string): Promise<string> {
  const repo = join(folder, 'repo');
  await mkdir(join(repo, 'src'), { recursive: true });
  await run('git', ['init', '-q'], { cwd: repo });
  await writeFile(
    join(repo, 'src/add.ts'),
    'export function add(n: number) {\n  return n + 2;\n}\n',
  );
  return repo;
}

const goodReport = (repo: string) => `# Review of add()

Verdict: incorrect
Repo: ${repo}

| # | severity | verdict | file:line | summary | failure_scenario | proof / what would confirm | fix |
|---|---|---|---|---|---|---|---|
| 1 | important | CONFIRMED | src/add.ts:2 | adds 2, not 1 | add(1) returns 3 | \`return n + 2;\` and ran \`node -e …\` | return n + 1 |
| 2 | nit | PLAUSIBLE | src/add.ts:1 | no doc comment | a reader guesses the step | a caller that passes a float | add a comment |

Refuted: none.
Gates: npx nx run p:test (exit 0).
`;

const brief = {
  type: 'user',
  message: { role: 'user', content: 'Review the change to add().' },
};

async function transcript(folder: string, entries: unknown[]) {
  const session = join(folder, 'session.jsonl');
  await writeFile(session, `${JSON.stringify(brief)}\n`);
  await mkdir(join(folder, 'session', 'subagents'), { recursive: true });
  await writeFile(
    join(folder, 'session', 'subagents', 'agent-r1.jsonl'),
    `${[brief, ...entries].map((entry) => JSON.stringify(entry)).join('\n')}\n`,
  );
  return session;
}

async function handback(
  folder: string,
  message: string,
  entries: unknown[] = [],
) {
  return hook({
    hook_event_name: 'PreToolUse',
    transcript_path: await transcript(folder, entries),
    agent_id: 'r1',
    agent_type: 'coding:reviewer',
    tool_name: 'SubagentHandback',
    tool_use_id: 'toolu_current',
    tool_input: { message },
  });
}

const preTool = (
  agentType: string,
  toolName: string,
  toolInput: Record<string, unknown>,
  cwd = '/',
) =>
  hook({
    hook_event_name: 'PreToolUse',
    agent_type: agentType,
    tool_name: toolName,
    tool_input: toolInput,
    cwd,
  });

test('the reviewer is refused a write to a file its repo could commit, and may write scratch', async () => {
  await using folder = await new TemporaryFiles().directory('reviewer-');
  const repo = await repoWithSource(folder.path);

  const inRepo = await preTool('coding:reviewer', 'Edit', {
    file_path: join(repo, 'src/add.ts'),
  });
  const scratch = await preTool('coding:reviewer', 'Write', {
    file_path: join(folder.path, 'scratch/review.md'),
  });
  const redirect = await preTool(
    'coding:reviewer',
    'Bash',
    { command: 'echo x > src/add.ts' },
    repo,
  );
  const scratchRedirect = await preTool(
    'coding:reviewer',
    'Bash',
    { command: `echo x > ${join(folder.path, 'probe.txt')}` },
    repo,
  );

  assert.equal(decision(inRepo), 'deny');
  assert.match(reason(inRepo), /coding:reviewer is read-only/);
  assert.notEqual(decision(scratch), 'deny');
  assert.equal(decision(redirect), 'deny');
  assert.notEqual(decision(scratchRedirect), 'deny');
});

test('the reviewer’s redirect is judged in the folder a `cd` moved it to', async (t) => {
  await test.each(
    [
      ['cd /tmp && echo x > probe.txt', 'allow'],
      ['cd src && echo x > add.ts', 'deny'],
      // A subshell's cd ends at its parenthesis; cd - goes back.
      ['(cd /tmp) && echo x > src/add.ts', 'deny'],
      ['(cd /tmp && echo x > probe.txt)', 'allow'],
      ['cd /tmp; cd -; echo x > src/add.ts', 'deny'],
      ['pushd /tmp && echo x > probe.txt', 'allow'],
      // A checkout's root is a folder git could commit.
      ['cd .. && echo x > repo', 'deny'],
      // A heredoc body is data, not commands.
      ['cat > /tmp/x.mjs <<EOF\nconst f = (x) => x + 1;\nEOF', 'allow'],
    ] as const,
    ([command, expected]) =>
      t.test(command, async () => {
        await using folder = await new TemporaryFiles().directory('reviewer-');
        const repo = await repoWithSource(folder.path);

        const output = await preTool(
          'coding:reviewer',
          'Bash',
          { command },
          repo,
        );

        assert.equal(decision(output) === 'deny' ? 'deny' : 'allow', expected);
      }),
  );
});

test('the reviewer is refused a shell command that changes a repo, and may run reads and gates', async (t) => {
  await test.each(
    [
      ['git commit -m fix', 'deny'],
      ['cd /repo && git add .', 'deny'],
      ['git -C /repo stash', 'deny'],
      ['npm install', 'deny'],
      ['npm ci', 'deny'],
      ['npx nx sync', 'deny'],
      ['npx prettier --write src', 'deny'],
      ['env GIT_DIR=.git git commit -m x', 'deny'],
      ['sudo git commit -m x', 'deny'],
      ['sh -c "git commit -m x"', 'deny'],
      ['xargs git add', 'deny'],
      ['timeout 60 git commit -m x', 'deny'],
      ['git stash', 'deny'],
      ['git stash list', 'allow'],
      ['git stash show -p', 'allow'],
      ['git log --oneline -5', 'allow'],
      ['git diff HEAD~1 -- src', 'allow'],
      ['git apply --check change.patch', 'allow'],
      ['npx nx run p:test', 'allow'],
      ['npx prettier --check src', 'allow'],
    ] as const,
    ([command, expected]) =>
      t.test(command, async () => {
        const output = await preTool('coding:reviewer', 'Bash', { command });

        assert.equal(decision(output) === 'deny' ? 'deny' : 'allow', expected);
      }),
  );
});

test('a command the reviewer’s hook cannot read is refused with the route around it', async (t) => {
  await test.each(
    ['echo ${args.join(" ")}', 'g=git; $g commit -m x', '"$G" status'] as const,
    (command) =>
      t.test(command, async () => {
        const output = await preTool('coding:reviewer', 'Bash', { command });

        assert.equal(decision(output), 'deny');
        assert.match(reason(output), /coding:reviewer/);
        assert.match(
          reason(output),
          /write the script with Write, then run the file/,
        );
        assert.doesNotMatch(reason(output), /failed to evaluate/);
      }),
  );
});

test('a probe whose quoted heredoc holds what the reader cannot parse goes through for the reviewer', async () => {
  const command =
    "node --input-type=module <<'EOF'\nconst args = ['a', 'b'];\nconsole.log(`${args.join(\" \")}`);\nEOF";

  const output = await preTool('coding:reviewer', 'Bash', { command });

  assert.notEqual(decision(output), 'deny', reason(output));
});

test('other agents and the main session are not judged by the reviewer rules', async (t) => {
  await test.each(
    [undefined, 'general-purpose', 'coding:researcher'] as const,
    (agentType) =>
      t.test(String(agentType), async () => {
        const output = await hook({
          hook_event_name: 'PreToolUse',
          ...(agentType === undefined ? {} : { agent_type: agentType }),
          tool_name: 'Bash',
          tool_input: { command: 'git commit -m fix' },
          cwd: '/',
        });

        assert.notEqual(decision(output), 'deny');
      }),
  );
});

test('a reviewer hand-back with a complete report goes through', async () => {
  await using folder = await new TemporaryFiles().directory('reviewer-');
  const repo = await repoWithSource(folder.path);
  const report = join(folder.path, 'review.md');
  await writeFile(report, goodReport(repo));

  const output = await handback(
    folder.path,
    `Verdict: incorrect. Report: ${report}`,
  );

  assert.notEqual(decision(output), 'deny', reason(output));
});

test('a reviewer hand-back is refused once for each piece the report lacks', async (t) => {
  await test.each(
    [
      [
        'no Verdict line',
        (r: string) => r.replace('Verdict: incorrect', 'Answer: incorrect'),
        /no `Verdict:` line/,
      ],
      [
        'a verdict outside the set',
        (r: string) => r.replace('Verdict: incorrect', 'Verdict: mostly fine'),
        /no `Verdict:` line/,
      ],
      [
        'no Repo line',
        (r: string) => r.replace(/^Repo: .*$/m, ''),
        /no `Repo:` line/,
      ],
      [
        'no findings table',
        (r: string) => r.replace(/^\|.*$/gm, ''),
        /no findings table/,
      ],
      [
        'a severity outside the set',
        (r: string) => r.replace('| important |', '| high |'),
        /severity must be important, pre_existing or nit/,
      ],
      [
        'a vote outside the set',
        (r: string) => r.replace('| CONFIRMED |', '| LIKELY |'),
        /verdict must be CONFIRMED or PLAUSIBLE/,
      ],
      [
        'a file:line that does not resolve',
        (r: string) => r.replace('src/add.ts:2', 'src/add.ts:99'),
        /do not resolve.*src\/add\.ts:99/,
      ],
      [
        'no failure scenario',
        (r: string) => r.replace('add(1) returns 3', ''),
        /no failure scenario/,
      ],
      [
        'a CONFIRMED quote that is not at its line',
        (r: string) => r.replace('`return n + 2;`', '`return n - 2;`'),
        /quotes no line found at/,
      ],
      [
        'a PLAUSIBLE finding with nothing that would confirm it',
        (r: string) => r.replace('a caller that passes a float', ''),
        /says nothing that would confirm it/,
      ],
    ] as const,
    ([name, edit, expected]) =>
      t.test(name, async () => {
        await using folder = await new TemporaryFiles().directory('reviewer-');
        const repo = await repoWithSource(folder.path);
        const report = join(folder.path, 'review.md');
        await writeFile(report, edit(goodReport(repo)));

        const output = await handback(folder.path, `Done. Report: ${report}`);

        assert.equal(decision(output), 'deny');
        assert.match(reason(output), expected);
        assert.match(
          reason(output),
          /call SubagentHandback again; that call goes through/,
        );
      }),
  );
});

test('a reviewer hand-back over 300 words or with no report is refused', async (t) => {
  await test.each(
    [
      [
        'over 300 words',
        (report: string) => `${'word '.repeat(301)}Report: ${report}`,
        /303 words; keep it to 300/,
      ],
      [
        'no report named',
        () => 'Verdict: correct, nothing found.',
        /names no report file/,
      ],
    ] as const,
    ([name, message, expected]) =>
      t.test(name, async () => {
        await using folder = await new TemporaryFiles().directory('reviewer-');
        const repo = await repoWithSource(folder.path);
        const report = join(folder.path, 'review.md');
        await writeFile(report, goodReport(repo));

        const output = await handback(folder.path, message(report));

        assert.equal(decision(output), 'deny');
        assert.match(reason(output), expected);
      }),
  );
});

test('a second reviewer hand-back in the same turn goes through', async () => {
  await using folder = await new TemporaryFiles().directory('reviewer-');
  const earlier = {
    type: 'assistant',
    message: {
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          id: 'toolu_first',
          name: 'SubagentHandback',
          input: { message: 'Done.' },
        },
      ],
    },
  };

  const output = await handback(folder.path, 'Done. No report.', [earlier]);

  assert.notEqual(decision(output), 'deny');
});

test('a reviewer that stops with an incomplete report gets the checks as feedback', async () => {
  await using folder = await new TemporaryFiles().directory('reviewer-');
  const repo = await repoWithSource(folder.path);
  const report = join(folder.path, 'review.md');
  await writeFile(
    report,
    goodReport(repo).replace('Verdict: incorrect', 'Answer: incorrect'),
  );
  const last = {
    type: 'assistant',
    message: {
      role: 'assistant',
      content: [{ type: 'text', text: `Done. Report: ${report}` }],
    },
  };
  const session = await transcript(folder.path, [last]);

  const output = await hook({
    hook_event_name: 'SubagentStop',
    transcript_path: session,
    agent_transcript_path: join(
      folder.path,
      'session',
      'subagents',
      'agent-r1.jsonl',
    ),
    agent_id: 'r1',
    agent_type: 'coding:reviewer',
    stop_hook_active: false,
  });

  assert.match(
    feedback(output),
    /\[stop-feedback:reviewer-report-evidence\][\s\S]*no `Verdict:` line[\s\S]*your next stop goes through/,
  );
});

test('the reviewer’s check-report names what its report lacks and exits 1, and passes a complete one', async () => {
  await using folder = await new TemporaryFiles().directory('reviewer-');
  const repo = await repoWithSource(folder.path);
  const good = join(folder.path, 'good.md');
  const bad = join(folder.path, 'bad.md');
  await writeFile(good, goodReport(repo));
  await writeFile(
    bad,
    goodReport(repo).replace('Verdict: incorrect', 'Answer: incorrect'),
  );

  const passed = await run(process.execPath, [scriptEntry, good]);
  const failed = await run(process.execPath, [scriptEntry, bad]).catch(
    (error: { code: number; stdout: string }) => error,
  );

  assert.match(passed.stdout, /The report passes its checks\./);
  assert.equal('code' in failed ? failed.code : 0, 1);
  assert.match(failed.stdout, /no `Verdict:` line[\s\S]*1 to fix\./);
});

// The hand-back check-report prints after "between the lines", for a passing report.
function printedHandback(stdout: string): string | undefined {
  return stdout.match(/\n---\n([\s\S]*?)\n---\n/)?.[1];
}

test('the hand-back the reviewer’s check-report prints for a passing report goes through the hand-back hook', async () => {
  await using folder = await new TemporaryFiles().directory('reviewer-');
  const repo = await repoWithSource(folder.path);
  const report = join(folder.path, 'review.md');
  await writeFile(report, goodReport(repo));

  const { stdout } = await run(process.execPath, [scriptEntry, report]);
  const message = printedHandback(stdout);
  const output = await handback(folder.path, message ?? '');

  assert.ok(message, stdout);
  assert.notEqual(decision(output), 'deny', reason(output));
});

test('a reviewer report with many important findings still gets a hand-back of at most 300 words that says how many more are in the report', async () => {
  await using folder = await new TemporaryFiles().directory('reviewer-');
  const repo = await repoWithSource(folder.path);
  const report = join(folder.path, 'review.md');
  const rows = Array.from(
    { length: 30 },
    (_, i) =>
      `| ${i + 1} | important | PLAUSIBLE | src/add.ts:2 | ${i === 0 ? 'the step is two where one was meant, '.repeat(6) : ''}the step is two where one was meant, so every sum drifts upward by one more each call | add(1) returns 3 | a run of add(1) | return n + 1 |`,
  );
  await writeFile(
    report,
    goodReport(repo).replace(
      /\| 1 \| important[^\n]*\n\| 2 \| nit[^\n]*/,
      rows.join('\n'),
    ),
  );

  const { stdout } = await run(process.execPath, [scriptEntry, report]);
  const message = printedHandback(stdout) ?? '';
  const words = message.split(/\s+/).filter(Boolean).length;

  assert.ok(words > 0 && words <= 300, `${words} words:\n${message}`);
  assert.match(message, /\+\d+ more important findings? in the report/);
  assert.ok(
    message
      .split('\n')
      .filter((line) => line.startsWith('- #'))
      .every((line) => line.split(/\s+/).filter(Boolean).length <= 31),
    message,
  );
  assert.match(message, new RegExp(`Report: ${report}`));
});

test('the reviewer’s printed hand-back names the verdict, each important finding, the counts and the report path', async () => {
  await using folder = await new TemporaryFiles().directory('reviewer-');
  const repo = await repoWithSource(folder.path);
  const report = join(folder.path, 'review.md');
  const more = [
    '| 3 | pre_existing | PLAUSIBLE | src/add.ts:1 | an old overflow | add(2**53) loses precision | a run of add(2**53) | use bigint |',
    '| 4 | pre_existing | PLAUSIBLE | src/add.ts:1 | an old name clash | an import named add shadows it | a grep for add | rename |',
    '| 5 | nit | PLAUSIBLE | src/add.ts:1 | terse name | a reader guesses | a reader asks | rename |',
    '| 6 | nit | PLAUSIBLE | src/add.ts:1 | no export doc | a reader guesses | a reader asks | add a doc |',
  ];
  await writeFile(
    report,
    goodReport(repo).replace(/(\| 2 \| nit[^\n]*)/, ['$1', ...more].join('\n')),
  );

  const { stdout } = await run(process.execPath, [scriptEntry, report]);
  const message = printedHandback(stdout) ?? '';

  assert.match(message, /^Verdict: incorrect$/m);
  assert.match(message, /^- #1 src\/add\.ts:2: adds 2, not 1$/m);
  assert.doesNotMatch(message, /no doc comment|an old overflow/);
  assert.match(
    message,
    /6 findings \(1 important, 2 pre_existing, 3 nit; 1 CONFIRMED, 5 PLAUSIBLE\)/,
  );
  assert.match(message, new RegExp(`^Report: ${report}$`, 'm'));
});

test('the reviewer’s check-report prints no hand-back for a report that fails its checks', async () => {
  await using folder = await new TemporaryFiles().directory('reviewer-');
  const repo = await repoWithSource(folder.path);
  const report = join(folder.path, 'review.md');
  await writeFile(
    report,
    goodReport(repo).replace('Verdict: incorrect', 'Answer: incorrect'),
  );

  const failed = await run(process.execPath, [scriptEntry, report]).catch(
    (error: { code: number; stdout: string }) => error,
  );

  assert.equal('code' in failed ? failed.code : 0, 1);
  assert.equal(printedHandback(failed.stdout), undefined, failed.stdout);
});

// bundle/ is what the plugin ships; the agent runs its check-report.mjs.
test('the bundled reviewer check-report prints the hand-back', async () => {
  await using folder = await new TemporaryFiles().directory('reviewer-');
  const repo = await repoWithSource(folder.path);
  const report = join(folder.path, 'review.md');
  await writeFile(report, goodReport(repo));
  const bundled = new URL(
    '../../bundle/reviewer/check-report.mjs',
    import.meta.url,
  ).pathname;

  const { stdout } = await run(process.execPath, [bundled, report]);

  assert.match(
    printedHandback(stdout) ?? '',
    new RegExp(`^Report: ${report}$`, 'm'),
  );
});

test('a reviewer hand-back that names another .md file is judged by the report after "Report:", else by the last path', async (t) => {
  await test.each(
    [
      [
        'the other file first',
        (other: string, report: string) =>
          `Verdict: incorrect. The rule in ${other} applies.\nReport: ${report}`,
      ],
      [
        'no Report: label, the other file first',
        (other: string, report: string) =>
          `Verdict: incorrect. The rule in ${other} applies; the review is ${report}`,
      ],
      [
        'the other file last',
        (other: string, report: string) =>
          `Verdict: incorrect.\nReport: ${report}\nThe rule is in ${other}.`,
      ],
    ] as const,
    ([name, message]) =>
      t.test(name, async () => {
        await using folder = await new TemporaryFiles().directory('reviewer-');
        const repo = await repoWithSource(folder.path);
        const report = join(folder.path, 'review.md');
        await writeFile(report, goodReport(repo));
        const other = join(folder.path, 'NOTES.md');
        await writeFile(other, '# Notes\n');

        const output = await handback(folder.path, message(other, report));

        assert.notEqual(decision(output), 'deny', reason(output));
      }),
  );
});
