import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';

const run = promisify(execFile);
const hookEntry = new URL('hook.ts', import.meta.url).pathname;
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
// The hook's PreToolUse decision fields, read from its JSON output.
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
  const value: unknown = Object.entries(fields).find(([key]) => key === field)?.[1];
  return typeof value === 'string' ? value : undefined;
}
const decision = (output: unknown) => specific(output, 'permissionDecision');
const reason = (output: unknown) =>
  specific(output, 'permissionDecisionReason') ?? '';

const goodReport = (cite: string) => `# Does X ship Y?

Verdict: Yes, X ships Y since 2.0.

## Findings
| Finding | Evidence | Proof |
|---|---|---|
| X exports Y | ${cite} | read |
| Y works on Node 26 | ran \`node -e …\` | probed |

## Searched
- Read fully: src/
`;

// A subagent transcript the way Claude Code writes one: the brief, then its tool calls.
const bash = (id: string, command: string) => ({
  type: 'assistant',
  message: {
    role: 'assistant',
    content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }],
  },
});
const webFetch = (id: string, url: string) => ({
  type: 'assistant',
  message: {
    role: 'assistant',
    content: [{ type: 'tool_use', id, name: 'WebFetch', input: { url } }],
  },
});
const brief = {
  type: 'user',
  message: { role: 'user', content: 'Research whether X ships Y.' },
};
const recall = bash(
  'toolu_recall',
  'node ~/.claude/skills/memory-curator/memory/cli.ts recall "X Y"',
);

async function handback(
  folder: string,
  entries: unknown[],
  message: string,
): Promise<unknown> {
  const session = join(folder, 'session.jsonl');
  await writeFile(session, `${JSON.stringify(brief)}\n`);
  await mkdir(join(folder, 'session', 'subagents'), { recursive: true });
  await writeFile(
    join(folder, 'session', 'subagents', 'agent-a1.jsonl'),
    `${[brief, ...entries].map((entry) => JSON.stringify(entry)).join('\n')}\n`,
  );
  return hook({
    hook_event_name: 'PreToolUse',
    transcript_path: session,
    agent_id: 'a1',
    agent_type: 'coding:researcher',
    tool_name: 'SubagentHandback',
    tool_use_id: 'toolu_current',
    tool_input: { message },
  });
}

test('the researcher is refused a write to a file its repo could commit', async (t) => {
  await using folder = await new TemporaryFiles().directory('researcher-');
  const repo = folder.path;
  await run('git', ['init', '-q'], { cwd: repo });
  await writeFile(join(repo, '.gitignore'), '.scratch/\n');
  await writeFile(join(repo, 'README.md'), '# repo\n');

  await test.each(
    [
      ['an existing file', 'Edit', { file_path: join(repo, 'README.md') }],
      [
        'a new file in a new folder',
        'Write',
        { file_path: join(repo, 'docs/new/notes.md') },
      ],
      ['a notebook', 'NotebookEdit', { notebook_path: join(repo, 'p.ipynb') }],
    ] as const,
    ([name, tool_name, tool_input]) =>
      t.test(name, async () => {
        const output = await hook({
          hook_event_name: 'PreToolUse',
          agent_type: 'coding:researcher',
          tool_name,
          tool_input,
        });

        assert.equal(decision(output), 'deny');
        assert.match(
          reason(output),
          /files git cannot commit[\s\S]*~\/\.claude\/scratch\/research\/<slug>\.md/,
        );
      }),
  );
});

test('the researcher writes a file git cannot commit', async (t) => {
  await using repoFolder = await new TemporaryFiles().directory('researcher-');
  await using plain = await new TemporaryFiles().directory('researcher-plain-');
  const repo = repoFolder.path;
  await run('git', ['init', '-q'], { cwd: repo });
  await writeFile(join(repo, '.gitignore'), '.scratch/\n');

  await test.each(
    [
      ['an ignored scratch path', join(repo, '.scratch/research/report.md')],
      ['a folder outside any repo', join(plain.path, 'report.md')],
    ],
    ([name, file_path]) =>
      t.test(name, async () => {
        const output = await hook({
          hook_event_name: 'PreToolUse',
          agent_type: 'coding:researcher',
          tool_name: 'Write',
          tool_input: { file_path },
        });

        assert.notEqual(decision(output), 'deny');
      }),
  );
});

test('other agents and the main session are not judged by the researcher hook', async (t) => {
  await using folder = await new TemporaryFiles().directory('researcher-');
  const repo = folder.path;
  await run('git', ['init', '-q'], { cwd: repo });
  await writeFile(join(repo, 'README.md'), '# repo\n');

  await test.each([undefined, 'general-purpose', 'coding:docs-writer'], (agent_type) =>
    t.test(String(agent_type), async () => {
      const output = await hook({
        hook_event_name: 'PreToolUse',
        ...(agent_type === undefined ? {} : { agent_type }),
        tool_name: 'Edit',
        tool_input: { file_path: join(repo, 'README.md') },
      });

      assert.equal(output, undefined);
    }),
  );
});

test('a researcher hand-back with a complete report and a recall goes through', async () => {
  await using folder = await new TemporaryFiles().directory('researcher-');
  const cited = join(folder.path, 'x.ts');
  await writeFile(cited, 'export const y = 1;\n');
  const report = join(folder.path, 'report.md');
  await writeFile(report, goodReport(`${cited}:1`));

  const output = await handback(folder.path, [recall], `Done. Report: ${report}`);

  assert.notEqual(decision(output), 'deny');
});

test('a researcher hand-back is refused once for each missing piece of evidence', async (t) => {
  await test.each(
    [
      ['no memory recall', [bash('toolu_log', 'git log --oneline -5')], (r: string) => r, /own record was not searched/],
      [
        'a URL it never fetched',
        [recall],
        (r: string) => r.replace('ran `node -e …`', 'https://example.com/spec'),
        /never retrieved in this run[\s\S]*example\.com\/spec/,
      ],
      [
        'a path:line past the end of the file',
        [recall],
        (r: string) => r.replace(':1 |', ':99 |'),
        /do not resolve/,
      ],
      [
        'a Proof cell outside probed, read, unproven',
        [recall],
        (r: string) => r.replace('| probed |', '| likely |'),
        /Proof cells must be probed, read or unproven; found: likely/,
      ],
      [
        'no Verdict line',
        [recall],
        (r: string) => r.replace('Verdict:', 'Answer:'),
        /no `Verdict:` line/,
      ],
      [
        'no Searched section',
        [recall],
        (r: string) => r.replace('## Searched', '## Notes'),
        /no `## Searched` section/,
      ],
      [
        'an absence claim with no search list',
        [recall],
        (r: string) => r.replace('X exports Y', 'Z is not supported'),
        /claims something is absent/,
      ],
    ] as const,
    ([name, entries, edit, expected]) =>
      t.test(name, async () => {
        await using folder = await new TemporaryFiles().directory('researcher-');
        const cited = join(folder.path, 'x.ts');
        await writeFile(cited, 'export const y = 1;\n');
        const report = join(folder.path, 'report.md');
        await writeFile(report, edit(goodReport(`${cited}:1`)));

        const output = await handback(folder.path, [...entries], `Done. Report: ${report}`);

        assert.equal(decision(output), 'deny');
        assert.match(reason(output), expected);
        assert.match(reason(output), /call SubagentHandback again; that call goes through/);
      }),
  );
});

test('a fetched URL and a read GitHub repo count as retrieved', async () => {
  await using folder = await new TemporaryFiles().directory('researcher-');
  const report = join(folder.path, 'report.md');
  await writeFile(
    report,
    goodReport('https://github.com/apache/nutch/blob/main/x.java').replace(
      'ran `node -e …`',
      'https://example.com/spec#part',
    ),
  );

  const output = await handback(
    folder.path,
    [
      recall,
      webFetch('toolu_fetch', 'https://example.com/spec'),
      bash('toolu_clone', 'git clone --depth 1 https://github.com/apache/nutch'),
    ],
    `Done. Report: ${report}`,
  );

  assert.notEqual(decision(output), 'deny');
});

// Run 2 of the 2026-12-03 checks-on eval: a .md URL before the report path was
// taken for the report, and a good hand-back was refused.
test('a .md URL in the hand-back is not taken for the report path', async () => {
  await using folder = await new TemporaryFiles().directory('researcher-');
  const cited = join(folder.path, 'x.ts');
  await writeFile(cited, 'export const y = 1;\n');
  const report = join(folder.path, 'report.md');
  await writeFile(report, goodReport(`${cited}:1`));
  const url = 'https://raw.githubusercontent.com/o/r/main/docs/spans.md';

  const output = await handback(
    folder.path,
    [recall, webFetch('toolu_fetch', url)],
    `Done; the spec is ${url}. Report: ${report}`,
  );

  assert.notEqual(decision(output), 'deny', reason(output));
});

// Runs 1 and 3 of the fourth checks-on eval (2026-12-03): URL templates and
// values in code (`https://github.com/<repo>/blob/<SHA>/<path>`, a prefix a tool
// accepts) were taken for citations. Like lychee without --include-verbatim, a
// URL in inline code or a fenced block is not a citation.
test('a URL in inline code or a fenced block is not taken for a citation', async () => {
  await using folder = await new TemporaryFiles().directory('researcher-');
  const cited = join(folder.path, 'x.ts');
  await writeFile(cited, 'export const y = 1;\n');
  const report = join(folder.path, 'report.md');
  await writeFile(
    report,
    `${goodReport(`${cited}:1`)}
Values: \`https://docs.google.com/spreadsheets/\` and \`https://github.com/<repo>/blob/<SHA>/<path>\`.

\`\`\`yaml
tests: https://example.com/tests.csv
\`\`\`
`,
  );

  const output = await handback(folder.path, [recall], `Done. Report: ${report}`);

  assert.notEqual(decision(output), 'deny', reason(output));
});

test('a second researcher hand-back in the same turn goes through', async () => {
  await using folder = await new TemporaryFiles().directory('researcher-');
  const earlier = {
    type: 'assistant',
    message: {
      role: 'assistant',
      content: [
        { type: 'tool_use', id: 'toolu_first', name: 'SubagentHandback', input: { message: 'Done.' } },
      ],
    },
  };

  const output = await handback(folder.path, [earlier], 'Done. No report.');

  assert.notEqual(decision(output), 'deny');
});

test('the agent’s check-report names what its report lacks and exits 1', async () => {
  await using folder = await new TemporaryFiles().directory('researcher-');
  const report = join(folder.path, 'report.md');
  await writeFile(report, goodReport('n/a').replace('Verdict:', 'Answer:'));

  const result = await run(process.execPath, [scriptEntry, report]).catch(
    (error: { code: number; stdout: string }) => error,
  );

  assert.equal('code' in result ? result.code : 0, 1);
  assert.match(result.stdout, /no `Verdict:` line[\s\S]*1 to fix\.[\s\S]*hand-back also checks/);
});

test('the agent’s check-report passes a complete report and exits 0', async () => {
  await using folder = await new TemporaryFiles().directory('researcher-');
  const cited = join(folder.path, 'x.ts');
  await writeFile(cited, 'export const y = 1;\n');
  const report = join(folder.path, 'report.md');
  await writeFile(report, goodReport(`${cited}:1`));

  const { stdout } = await run(process.execPath, [scriptEntry, report]);

  assert.match(stdout, /The report passes its checks\./);
});

// A researcher's SubagentStop as Claude Code sends it (captured 2026-12-03 from
// a plugin agent): no last message, so the hook reads the agent's transcript.
async function stop(
  folder: string,
  entries: unknown[],
  reply: string,
  extra: Record<string, unknown> = {},
): Promise<unknown> {
  const session = join(folder, 'session.jsonl');
  const agentPath = join(folder, 'session', 'subagents', 'agent-a1.jsonl');
  await writeFile(session, `${JSON.stringify(brief)}\n`);
  await mkdir(join(folder, 'session', 'subagents'), { recursive: true });
  const last = { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: reply }] } };
  await writeFile(agentPath, `${[brief, ...entries, last].map((entry) => JSON.stringify(entry)).join('\n')}\n`);
  return hook({
    hook_event_name: 'SubagentStop',
    transcript_path: session,
    agent_transcript_path: agentPath,
    agent_id: 'a1',
    agent_type: 'coding:researcher',
    stop_hook_active: false,
    ...extra,
  });
}
const feedback = (output: unknown) => specific(output, 'additionalContext') ?? '';

test('a researcher that stops with an incomplete report gets the checks as feedback', async () => {
  await using folder = await new TemporaryFiles().directory('researcher-');
  const report = join(folder.path, 'report.md');
  await writeFile(report, goodReport('n/a').replace('Verdict:', 'Answer:'));

  const output = await stop(folder.path, [], `Done. Report: ${report}`);

  assert.match(
    feedback(output),
    /\[stop-feedback:researcher-report-evidence\][\s\S]*no `Verdict:` line[\s\S]*own record was not searched[\s\S]*your next stop goes through/,
  );
});

test('a researcher stop with nothing to fix, a continued stop, or a turn that handed back goes through', async (t) => {
  await test.each(
    [
      ['a complete report with a recall', [recall], {}],
      ['a continued stop', [], { stop_hook_active: true }],
      [
        'a turn that already handed back',
        [
          {
            type: 'assistant',
            message: {
              role: 'assistant',
              content: [{ type: 'tool_use', id: 'toolu_hb', name: 'SubagentHandback', input: { message: 'Done.' } }],
            },
          },
        ],
        {},
      ],
      ['another agent', [], { agent_type: 'general-purpose' }],
    ] as const,
    ([name, entries, extra]) =>
      t.test(name, async () => {
        await using folder = await new TemporaryFiles().directory('researcher-');
        const cited = join(folder.path, 'x.ts');
        await writeFile(cited, 'export const y = 1;\n');
        const report = join(folder.path, 'report.md');
        await writeFile(report, goodReport(`${cited}:1`));

        const output = await stop(folder.path, [...entries], `Done. Report: ${report}`, { ...extra });

        assert.equal(feedback(output), '');
      }),
  );
});

// bundle/ is what the plugin ships: it installs from git with no node_modules.
// The tests above run src/ so that mutation proofs reach the code; these two
// guard the bundle itself (the same pair as coding/skills/automations, #6989).
const project = new URL('..', import.meta.url).pathname;

test('the committed bundle is what npm run build makes of the source', async () => {
  await using folder = await new TemporaryFiles().directory('researcher-build-');
  const { scripts } = JSON.parse(await readFile(join(project, 'package.json'), 'utf8'));
  const command = String(scripts.build).replace('--outdir=bundle', `--outdir=${folder.path}`);

  await run('sh', ['-c', command], {
    cwd: project,
    env: { ...process.env, PATH: `${join(project, 'node_modules/.bin')}:${process.env.PATH}` },
  });
  const fresh = await readdir(folder.path, { recursive: true });
  const committed = await readdir(join(project, 'bundle'), { recursive: true });

  assert.deepEqual(committed.toSorted(), fresh.toSorted(), 'bundle/ is stale: run npm run build');
  for (const file of fresh.filter((name) => name.endsWith('.mjs')))
    assert.equal(
      await readFile(join(project, 'bundle', file), 'utf8'),
      await readFile(join(folder.path, file), 'utf8'),
      `bundle/${file} is stale: run npm run build`,
    );
});

// Runs a copy of bundle/ with no node_modules anywhere above it, so a bundling
// break (an ESM bundle calling require) or a missed dependency fails here.
test('the bundle runs alone, as the plugin installs it, and refuses a committable write', async () => {
  await using folder = await new TemporaryFiles().directory('researcher-');
  const repo = join(folder.path, 'repo');
  await mkdir(repo);
  await run('git', ['init', '-q'], { cwd: repo });
  await writeFile(join(repo, 'README.md'), '# repo\n');
  const report = join(repo, '.git', 'report.md');
  await writeFile(report, goodReport('n/a'));
  await cp(join(project, 'bundle'), join(folder.path, 'plugin'), { recursive: true });
  const bundle = (name: string) => join(folder.path, 'plugin', name);

  const child = spawn(process.execPath, [bundle('hook.mjs')], { stdio: ['pipe', 'pipe', 'inherit'] });
  child.stdin.end(
    JSON.stringify({
      hook_event_name: 'PreToolUse',
      agent_type: 'coding:researcher',
      tool_name: 'Edit',
      tool_input: { file_path: join(repo, 'README.md') },
    }),
  );
  const output = JSON.parse(await text(child.stdout));
  const { stdout } = await run(process.execPath, [bundle('check-report.mjs'), report]);

  assert.equal(decision(output), 'deny');
  assert.match(stdout, /The report passes its checks\./);
});
