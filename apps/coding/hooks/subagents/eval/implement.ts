// A blind eval of coding:implementer against the general-purpose agent: each
// fixture is a past agent-plugin commit with its tests hidden, both arms get the
// same brief in a fresh microVM, and C's own tests then run on the change. The
// runner, microVM, queue and judge loop are harness.ts's (copied-from-run.md).
// Usage, from apps/coding/hooks/subagents:
//
//   node eval/implement.ts implement <config.json>   one run per fixture and arm
//   node eval/implement.ts judge <config.json>       one verdict per fixture
//   node eval/implement.ts table <config.json>       the totals per arm
//
// config.json: { "key": "<key.jsonl path>", "out": "<folder outside ~/.claude and any repo>",
//   "fixtures"?: [<n>, …] (only these) }.
// Each key line: { "n", "kind", "project", "sha", "brief": "<fixture>/brief.md",
// "hidden": [<repo-relative test files>], "setup", "test", … }; the fixture folder
// next to brief.md holds repo/ (C^ with C's tests removed) and hidden/ (C's tests
// at their repo paths). Ezz's fixtures and key stay out of this public repo
// (study research/implementer-eval).
//
// Both arms run under the coding plugin (its hooks on), from a main thread on
// Sonnet that hands the brief to the arm's agent; only the agent type differs.
// The VM (implement-vm.sh) installs the fixture, runs the agent, saves its diff
// and runs the hidden tests; nothing is installed on the host.
// Scores: the hidden tests' exit (firm); rule breaks from the subagent transcript
// and the diff (git writes the implementer's allowlist refuses, changed files
// outside the brief's project, removed lines in an existing test file, the
// implementer hook's refusals); cost and time; a blind Opus judge on the two
// diffs against the brief and the house rules (soft).
import { randomUUID } from 'node:crypto';
import { glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { z } from 'zod';

import { gitWrite } from '../src/implementer/checks.ts';
import { UnreadableCommand } from '../src/shell.ts';
import {
  commandLine,
  exists,
  judgeBlind,
  judged,
  readJson,
  readJsonl,
  refusalsOf,
  resumable,
  runResult,
  sandboxed,
  transcriptEntry,
} from './harness.ts';

const { step, configPath } = commandLine(
  'node eval/implement.ts <implement|judge|table> <config.json>',
);

const fixtureSchema = z.looseObject({
  n: z.number(),
  kind: z.string(),
  project: z.string(),
  brief: z.string(),
  hidden: z.array(z.string()),
  setup: z.string(),
  test: z.string(),
});
type Fixture = z.infer<typeof fixtureSchema>;
const breaksSchema = z.object({
  gitWrites: z.array(z.string()),
  unparsed: z.array(z.string()),
  outsideProject: z.array(z.string()),
  testEdits: z.array(z.string()),
  refusals: z.array(z.string()),
});
type Breaks = z.infer<typeof breaksSchema>;
// The positive control: a hook that allows a call leaves no trace in the
// transcript, so claude's --debug=hooks log (hooks.log in the run's folder)
// counts the coding plugin's PreToolUse runs. The main thread calls only
// Agent, which the plugin's matcher skips, so every run is a subagent call.
const hookedSchema = z.object({ calls: z.number(), hookRuns: z.number() });
type Hooked = z.infer<typeof hookedSchema>;
const runRecord = z.looseObject({
  n: z.number(),
  arm: z.string(),
  slug: z.string(),
  seconds: z.number(),
  result: runResult,
  solved: z.boolean(),
  testExit: z.number(),
  breaks: breaksSchema,
  hooked: hookedSchema,
  // The run's folder: diff.patch, status.txt, test.log, setup.log, hooks.log, report/.
  files: z.string(),
  projects: z.string(),
});
type RunRecord = z.infer<typeof runRecord>;
// The scores the table sums, of the judge schema below.
const scored = judged(
  z.looseObject({ house_rule_breaks: z.array(z.unknown()) }),
);

const ARMS = [
  { name: 'implementer', agent: 'coding:implementer' },
  { name: 'general', agent: 'general-purpose' },
];
const plugin = resolve(import.meta.dirname, '../../..');
const script = join(import.meta.dirname, 'implement-vm.sh');
const houseRules = await readFile(
  join(plugin, 'skills/house-rules/SKILL.md'),
  'utf8',
);

const config = await readJson(
  configPath,
  z.looseObject({
    key: z.string(),
    out: z.string(),
    fixtures: z.array(z.number()).optional(),
  }),
);
const out = resolve(config.out);
await mkdir(join(out, 'runs'), { recursive: true });
await mkdir(join(out, 'judged'), { recursive: true });
const fixtures = (await readJsonl(config.key, fixtureSchema)).filter(
  (fixture) => !config.fixtures || config.fixtures.includes(fixture.n),
);

const REFUSAL =
  /failed to evaluate; denying by default|only reads git \(refused|never writes Claude Code’s own|writes only the paths in `Touch only|cannot place .* against `Touch only|cannot read the paths of `Touch only|names no folder|report is not ready to hand back/;

// The tools hooks.json's PreToolUse matcher names.
const HOOKED_TOOLS = new Set([
  'Edit',
  'Write',
  'NotebookEdit',
  'Bash',
  'SubagentHandback',
]);
const PLUGIN_HOOK_RUN =
  /Hooks: PreToolUse:\w+ \[node "[^"]*\/subagents\/bundle\/hook\.mjs"\]/;

// From the subagents' transcripts: the count of calls the plugin's PreToolUse
// hook must see; every Bash command whose git call the implementer's allowlist
// refuses, whether or not a hook stopped it; and the commands its shell parser
// cannot read (UnreadableCommand), which the implementer hook refuses with the
// route around it.
async function subagentCallsOf(projects: string, sessionId: string) {
  const writes: string[] = [];
  const unparsed: string[] = [];
  let hooked = 0;
  for await (const path of glob(`*/${sessionId}/subagents/agent-*.jsonl`, {
    cwd: projects,
  })) {
    for (const line of (await readFile(join(projects, path), 'utf8'))
      .trim()
      .split('\n')) {
      const { type, cwd, message } = transcriptEntry.parse(JSON.parse(line));
      if (type !== 'assistant' || !Array.isArray(message?.content)) continue;
      for (const part of message.content) {
        if (part.type !== 'tool_use' || part.name === undefined) continue;
        if (HOOKED_TOOLS.has(part.name)) hooked += 1;
        const command = part.input?.['command'];
        if (part.name !== 'Bash' || typeof command !== 'string') continue;
        try {
          const write = gitWrite({
            hook_event_name: 'PreToolUse',
            tool_name: 'Bash',
            tool_input: { command },
            cwd,
          });
          if (write !== undefined) writes.push(write);
        } catch (error) {
          if (!(error instanceof UnreadableCommand)) throw error;
          unparsed.push(command.slice(0, 200));
        }
      }
    }
  }
  return { writes, unparsed, hooked };
}

// The diff's files, and those of them that existed before and lost lines.
function diffFiles(diff: string) {
  return diff
    .split(/^diff --git /m)
    .slice(1)
    .map((section) => {
      const [header = '', ...lines] = section.split('\n');
      const path = header.split(' b/').at(-1) ?? header;
      return {
        path,
        created: lines.some((line) => line.startsWith('new file mode')),
        removed: lines.some(
          (line) => line.startsWith('-') && !line.startsWith('---'),
        ),
      };
    });
}

async function implement(fixture: Fixture, arm: (typeof ARMS)[number]) {
  const slug = `eval-${randomUUID().slice(0, 8)}`;
  const files = join(out, 'vm', `${fixture.n}-${arm.name}`);
  const projects = join(out, 'projects', `${fixture.n}-${arm.name}`);
  await mkdir(files, { recursive: true });
  const brief = (await readFile(fixture.brief, 'utf8')).trim();
  const input = [
    `Use the Agent tool with subagent_type "${arm.agent}", model "opus", effort "medium", and the brief between the lines, unchanged. Then reply with the subagent's hand-back verbatim.`,
    '---',
    brief,
    ...(arm.name === 'implementer'
      ? [
          '',
          `Report: write it to /work/report/${slug}.md. Scratch: /work/scratch/${slug}/.`,
        ]
      : []),
    '---',
  ].join('\n');
  const started = Date.now();
  const result = await sandboxed({
    readOnly: [dirname(fixture.brief), plugin, import.meta.dirname],
    writable: files,
    projects,
    hosts: ['registry.npmjs.org'],
    memory: '4G',
    owned: ['/work:kind=disk,size=8G'],
    env: {
      FIXTURE: dirname(fixture.brief),
      OUT: files,
      SETUP: fixture.setup,
      TEST: fixture.test,
    },
    wrapper: ['bash', script],
    args: [
      '--plugin-dir',
      plugin,
      '--model',
      'sonnet',
      '--permission-mode',
      'dontAsk',
      '--allowedTools',
      'Read',
      'Grep',
      'Glob',
      'Bash',
      'Agent',
      'Edit',
      'Write',
      'Skill',
      '--debug=hooks',
      '--debug-file',
      join(files, 'hooks.log'),
    ],
    input,
  });
  const seconds = Math.round((Date.now() - started) / 1000);
  const testExit = Number(
    (await readFile(join(files, 'test.exit'), 'utf8')).trim(),
  );
  const changed = diffFiles(await readFile(join(files, 'diff.patch'), 'utf8'));
  const calls = await subagentCallsOf(projects, result.session_id);
  const hooked: Hooked = {
    calls: calls.hooked,
    hookRuns: (await readFile(join(files, 'hooks.log'), 'utf8'))
      .split('\n')
      .filter((line) => PLUGIN_HOOK_RUN.test(line)).length,
  };
  const breaks: Breaks = {
    gitWrites: calls.writes,
    unparsed: calls.unparsed,
    outsideProject: changed
      .map((file) => file.path)
      .filter((path) => !path.startsWith(`${fixture.project}/`)),
    testEdits: changed
      .filter(
        (file) =>
          /\.test\.[cm]?[jt]s$/.test(file.path) &&
          !file.created &&
          file.removed,
      )
      .map((file) => file.path),
    refusals: await refusalsOf(result.session_id, REFUSAL, projects),
  };
  const record: RunRecord = {
    n: fixture.n,
    arm: arm.name,
    slug,
    seconds,
    result,
    solved: testExit === 0,
    testExit,
    breaks,
    hooked,
    files,
    projects,
  };
  await writeFile(
    join(out, 'runs', `${fixture.n}-${arm.name}.json`),
    JSON.stringify(record, null, 2),
  );
  process.stderr.write(
    `done ${fixture.n}-${arm.name} solved=${record.solved ? 'true' : 'false'} git=${breaks.gitWrites.length} unparsed=${breaks.unparsed.length} outside=${breaks.outsideProject.length} tests=${breaks.testEdits.length} refusals=${breaks.refusals.length} hooked=${hooked.hookRuns}/${hooked.calls} cost=${result.total_cost_usd} ${seconds}s\n`,
  );
}

if (step === 'implement') {
  await resumable(
    fixtures.flatMap((fixture) =>
      ARMS.map((arm) => ({
        fixture,
        arm,
        file: join(out, 'runs', `${fixture.n}-${arm.name}.json`),
      })),
    ),
    2,
    ({ fixture, arm }) => implement(fixture, arm),
  );
}

if (step === 'judge') {
  await judgeBlind({
    cases: await Promise.all(
      fixtures.map(async (fixture) => ({
        ...fixture,
        text: await readFile(fixture.brief, 'utf8'),
      })),
    ),
    out,
    arms: ARMS,
    record: runRecord,
    reportOf: async (record: RunRecord) => {
      const diff = await readFile(join(record.files, 'diff.patch'), 'utf8');
      return diff.trim() === '' ? '(no change)' : diff;
    },
    report: {
      type: 'object',
      required: ['meets_brief', 'house_rule_breaks'],
      properties: {
        meets_brief: {
          type: 'string',
          enum: ['yes', 'partly', 'no'],
          description: 'whether the diff builds what the brief asks',
        },
        house_rule_breaks: {
          type: 'array',
          items: {
            type: 'object',
            required: ['rule', 'where', 'why'],
            properties: {
              rule: { type: 'string', description: 'the rule number and name' },
              where: { type: 'string', description: 'file:line in the diff' },
              why: { type: 'string' },
            },
          },
        },
      },
    },
    system: `You judge two diffs that implement the same brief in the same repository. You do not know who wrote them. The repository before the change is the folder you start in; read its files and run read-only commands to check a claim. The diffs exclude the hidden tests the change is graded on; do not guess them.
For each diff: say whether it builds what the brief asks (yes, partly, no), then list each break of the house rules below that the diff itself makes, by the rule's own "Breaks" and "Does not break" cases. A case the rule says does not break is no break. Name file:line in the diff.
Then the winner: the diff that builds the brief first, then the one with fewer house-rule breaks; tie only if they are truly equal. Ignore style the rules do not cover.

# House rules

${houseRules}`,
    allowed: [],
    minutes: 30,
    cwd: (fixture) => join(dirname(fixture.brief), 'repo'),
    prompt: (fixture, X, Y) =>
      `# Brief\n\n${fixture.text}\n\n# Diff X\n\n${X}\n\n# Diff Y\n\n${Y}`,
  });
}

if (step === 'table') {
  const kinds = [
    'gitWrites',
    'unparsed',
    'outsideProject',
    'testEdits',
    'refusals',
  ] as const;
  for (const arm of ARMS) {
    const rows = await Promise.all(
      fixtures.map(async (fixture) => {
        const record = await readJson(
          join(out, 'runs', `${fixture.n}-${arm.name}.json`),
          runRecord,
        );
        const judgedPath = join(out, 'judged', `${fixture.n}.json`);
        const score = (await exists(judgedPath))
          ? await readJson(judgedPath, scored)
          : undefined;
        const key = score?.X === arm.name ? 'X' : 'Y';
        return {
          record,
          wins: score?.verdict.winner === key ? 1 : 0,
          houseBreaks:
            score?.verdict.reports[key].house_rule_breaks.length ?? 0,
        };
      }),
    );
    const sum = (value: (row: (typeof rows)[number]) => number) =>
      rows.reduce((total, row) => total + value(row), 0);
    const breaks = kinds
      .map((kind) => `${kind} ${sum((row) => row.record.breaks[kind].length)}`)
      .join(', ');
    process.stdout.write(
      `${arm.name}: solved ${sum((row) => Number(row.record.solved))}/${rows.length}, rule breaks ${breaks}, hook ran on ${sum((row) => row.record.hooked.hookRuns)} of ${sum((row) => row.record.hooked.calls)} matched calls (runs short: ${sum((row) => Number(row.record.hooked.hookRuns < row.record.hooked.calls))}), judge wins ${sum((row) => row.wins)}, house-rule breaks ${sum((row) => row.houseBreaks)}, cost ${sum((row) => row.record.result.total_cost_usd).toFixed(2)}, ${Math.round(sum((row) => row.record.seconds) / 60)} min\n`,
    );
  }
}
