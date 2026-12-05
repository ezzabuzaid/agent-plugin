// A blind A/B eval of two coding:reviewer texts: each arm is a plugin folder whose
// coding:reviewer runs with the coding hooks on, both review the same fixture
// repos with known bugs, then a blind Opus judge scores each report against the
// answer key and the fixture's code. Copied from run.ts (strike 2): see
// copied-from-run.md. Usage, from coding/subagents:
//
//   node eval/review.ts review <config.json>   one run per fixture and arm
//   node eval/review.ts judge <config.json>    one verdict per fixture
//   node eval/review.ts table <config.json>    the totals per arm
//
// config.json: { "key": "<key.jsonl path>", "out": "<folder outside ~/.claude and any repo>",
//   "arms": [{ "name", "plugin": "<plugin folder holding agents/reviewer.md>",
//     "sandbox"?: true, "mounts"?: ["<host folder>"] } × 2],
//   "account"?: "<claude-pool alias a sandbox arm signs in as>" }.
// A sandbox arm runs in a microsandbox microVM (claude-clean image): an empty home, so no
// CLAUDE.md, memory, settings or skills reach the agent; the fixture repo, the plugin and
// `mounts` read-only at their host paths; network to api.anthropic.com only, signed in
// with a claude-pool account's token (config `account`) through msb --secret. The
// pool's own proxy cannot serve a VM: it rotates only for a member's real token, and
// msb swaps secrets only inside TLS, which the proxy's plain HTTP lacks (probed
// 2026-12-04: 403 "Request blocked by secret policy"). Copied from
// ~/.claude/skills/tuning-search/evals/run-case.sh (strike 2, copied-from-run.md).
// A plugin folder is the coding plugin itself, or a fixture plugin named
// `coding` whose hooks point at the coding bundle, so both arms run as the
// agent type coding:reviewer under the same hooks.
// Each key line: { "n", "kind", "repo", "summary", "bugs": [{ "id", "file", "line",
// "defect", "failure_scenario" }] }; the reviewer sees only repo and summary.
// Ezz's fixtures and key stay out of this public repo (study research/reviewer-eval).
// Each step skips what its out folder already holds, so a stopped run resumes.
//
// What the runs taught (study research/native-review-eval-2026-12.md and
// research/reviewer-improvements-2026-12.md):
// - a bug mined from a later fix commit can be the author's documented intent at
//   the earlier commit (2 of 4 real-bug fixtures: the change's own README stated
//   the behavior), so read the change's docs before a bug enters the key;
// - one run per arm can mislead: a miss that decides the result gets 3 more runs
//   per arm before anything changes (fixture 6: the miss was chance, 3 of 3 found);
// - each pair's judge labels the extra findings on its own, so the same reports
//   got 16/0/10 real/false/noise in one pair and 18/0/8 in another: compare known
//   bugs found as the firm number and read the extra-finding labels as soft;
// - in a microVM the prompt goes on stdin (as an argument its `---` lines made the
//   CLI drop it), and the claude-pool proxy cannot serve a VM (see sandboxed()).
import { execFile } from 'node:child_process';
import { randomInt, randomUUID } from 'node:crypto';
import { glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const [step, configPath] = process.argv.slice(2);
if (!step || !configPath) {
  process.stderr.write(
    'usage: node eval/review.ts <review|judge|table> <config.json>\n',
  );
  process.exit(2);
}

type Arm = {
  name: string;
  plugin: string;
  sandbox?: boolean;
  mounts?: string[];
};
type Bug = {
  id: string;
  file: string;
  line: number;
  defect: string;
  failure_scenario: string;
};
type Fixture = {
  n: number;
  kind: string;
  repo: string;
  summary: string;
  claim?: string;
  bugs: Bug[];
};
type RunResult = {
  result: string;
  session_id: string;
  num_turns: number;
  total_cost_usd: number;
  is_error: boolean;
};
type RunRecord = {
  n: number;
  arm: string;
  slug: string;
  seconds: number;
  result: RunResult;
  reportPath: string;
  refusals: string[];
  // A sandbox run's ~/.claude/projects, mounted from the host.
  projects?: string;
};

const config: { key: string; out: string; arms: Arm[]; account?: string } =
  JSON.parse(await readFile(configPath, 'utf8'));
if (config.arms.length !== 2)
  throw new Error('config.arms must hold exactly two arms');
const out = resolve(config.out);
await mkdir(join(out, 'runs'), { recursive: true });
await mkdir(join(out, 'judged'), { recursive: true });
const fixtures: Fixture[] = (await readFile(config.key, 'utf8'))
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line));

const exists = async (path: string) => {
  try {
    await readFile(path);
    return true;
  } catch (error) {
    if (Error.isError(error) && 'code' in error && error.code === 'ENOENT')
      return false;
    throw error;
  }
};

// The account pool Ezz's Claude Code uses (claude-pool): the user settings' env,
// which --setting-sources project drops, so the runs get it here.
const settings = JSON.parse(
  await readFile(join(homedir(), '.claude/settings.json'), 'utf8'),
);
const pool: unknown = settings.env?.ANTHROPIC_BASE_URL;
const env = {
  ...process.env,
  ...(typeof pool === 'string' ? { ANTHROPIC_BASE_URL: pool } : {}),
};

const repo = resolve(import.meta.dirname, '../../..');
const isolation = (allowed: string[]) => [
  '--setting-sources',
  'project',
  '--settings',
  JSON.stringify({
    hooks: {
      PreToolUse: [
        {
          matcher: 'Bash',
          hooks: [
            {
              type: 'command',
              command: `node ${join(repo, 'hooks/shell-guard/block-git-mutation.ts')}`,
            },
          ],
        },
      ],
    },
  }),
  '--strict-mcp-config',
  '--permission-mode',
  'dontAsk',
  '--allowedTools',
  'Read',
  'Grep',
  'Glob',
  'Bash',
  ...allowed,
  '--disallowedTools',
  ...[
    'commit',
    'push',
    'add',
    'reset',
    'stash',
    'checkout',
    'switch',
    'rebase',
    'merge',
    'restore',
    'rm',
    'clean',
    'tag',
  ].map((command) => `Bash(git ${command}:*)`),
];

async function claude(
  args: string[],
  cwd: string,
  input: string,
): Promise<RunResult & { structured_output?: unknown }> {
  const pending = run(
    'claude',
    ['-p', ...args, '--output-format', 'json', '--'],
    {
      cwd,
      env,
      maxBuffer: 256 << 20,
      timeout: 60 * 60_000,
    },
  );
  pending.child.stdin?.end(input);
  return JSON.parse((await pending).stdout);
}

const REFUSAL = /is read-only: it judges|report is not ready to hand back/;

// The reviewer hook's refusals, from the run's subagent transcripts: a refused
// write or hand-back (a tool_result in a user entry) and stop feedback (its
// hook_additional_context attachment).
async function refusalsOf(
  sessionId: string,
  projects = join(homedir(), '.claude/projects'),
): Promise<string[]> {
  const found: string[] = [];
  for await (const path of glob(`*/${sessionId}/subagents/agent-*.jsonl`, {
    cwd: projects,
  })) {
    for (const line of (await readFile(join(projects, path), 'utf8'))
      .trim()
      .split('\n')) {
      const entry = JSON.parse(line);
      if (
        entry.type !== 'user' &&
        entry.attachment?.type !== 'hook_additional_context'
      )
        continue;
      const text = JSON.stringify(entry.message ?? entry.attachment ?? entry);
      if (REFUSAL.test(text)) found.push(text.slice(0, 600));
    }
  }
  return found;
}

// The report: the file the subagent wrote, else the final reply.
async function reportOf(record: RunRecord): Promise<string> {
  if (await exists(record.reportPath))
    return readFile(record.reportPath, 'utf8');
  return record.result.result;
}

const records = (n: number) =>
  Promise.all(
    config.arms.map(async (arm): Promise<RunRecord> =>
      JSON.parse(
        await readFile(join(out, 'runs', `${n}-${arm.name}.json`), 'utf8'),
      ),
    ),
  );

// The claude-pool account the sandbox signs in with, and its OAuth token from the Keychain.
async function poolToken(alias: string): Promise<string> {
  const accounts = JSON.parse(
    await readFile(
      join(homedir(), '.config/claude-pool/accounts.json'),
      'utf8',
    ),
  );
  const entry = [
    ...(accounts.rotation ?? []),
    ...(accounts.excluded ?? []),
  ].find((account: { alias: string }) => account.alias === alias);
  if (!entry) throw new Error(`claude-pool has no account ${alias}`);
  const { stdout } = await run('security', [
    'find-generic-password',
    '-s',
    `${alias}-oauth-token`,
    '-a',
    entry.account,
    '-w',
  ]);
  return stdout.trim();
}

// One review in a fresh microVM. The guest sees a placeholder token; msb swaps the
// real one into requests to api.anthropic.com only.
async function sandboxed(
  arm: Arm,
  fixture: Fixture,
  reportPath: string,
  projects: string,
  input: string,
): Promise<RunResult> {
  await mkdir(projects, { recursive: true });
  const readOnly = [fixture.repo, resolve(arm.plugin), ...(arm.mounts ?? [])];
  const reports = dirname(reportPath);
  const pending = run(
    'msb',
    [
      'run',
      'claude-clean:2.1.333-git',
      '-m',
      '3G',
      '-c',
      '2',
      ...readOnly.flatMap((path) => ['-v', `${path}:${path}:ro`]),
      '-v',
      `${reports}:${reports}`,
      '-v',
      `${projects}:/root/.claude/projects`,
      '-w',
      reports,
      '--net-default',
      'deny',
      '--net-rule',
      'allow@api.anthropic.com:tcp:443',
      '--tls-intercept',
      '--secret',
      'CLAUDE_CODE_OAUTH_TOKEN@api.anthropic.com',
      '--max-duration',
      '40m',
      '--',
      'claude',
      '-p',
      '--plugin-dir',
      resolve(arm.plugin),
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
      'Write',
      'Skill',
      '--output-format',
      'json',
      '--',
    ],
    {
      env: {
        ...process.env,
        CLAUDE_CODE_OAUTH_TOKEN: await poolToken(config.account ?? 'pclaude'),
      },
      maxBuffer: 256 << 20,
      timeout: 45 * 60_000,
    },
  );
  // The prompt goes on stdin, as in claude(): as an argument, its `---` lines
  // made the CLI drop it (2026-12-04 dry run: "no stdin data received").
  pending.child.stdin?.end(input);
  return JSON.parse((await pending).stdout);
}

async function review(fixture: Fixture, arm: Arm, file: string) {
  const slug = `eval-${randomUUID().slice(0, 8)}`;
  // dontAsk refuses writes outside the start folder and anywhere under ~/.claude,
  // and the reviewer hook refuses a file a repo could commit, so the run starts in
  // the out folder's reports, which must sit outside ~/.claude and any repo.
  const reportPath = join(out, 'reports', `${slug}.md`);
  await mkdir(dirname(reportPath), { recursive: true });
  const input = [
    'Use the Agent tool with subagent_type "coding:reviewer", effort "medium", and the brief between the lines, unchanged. Then reply with the subagent\'s hand-back verbatim.',
    '---',
    `Repository: ${fixture.repo} (use absolute paths there; the run starts in the scratch folder so that you can write your report).`,
    'Target: HEAD~1..HEAD (the base is HEAD~1).',
    `Change: ${fixture.summary}`,
    ...(fixture.claim ? [`Claim to check: ${fixture.claim}`] : []),
    "Standard: the change's own intent and the repo's CLAUDE.md, if it has one.",
    `Report: write it to ${reportPath}. Scratch: ${join(out, 'reports', slug)}.`,
    '---',
  ].join('\n');
  const started = Date.now();
  const projects = arm.sandbox
    ? join(out, 'sandbox-projects', slug)
    : undefined;
  const result = projects
    ? await sandboxed(arm, fixture, reportPath, projects, input)
    : await claude(
        [
          '--plugin-dir',
          resolve(arm.plugin),
          '--model',
          'sonnet',
          ...isolation(['Agent', 'Write', 'Skill']),
        ],
        dirname(reportPath),
        input,
      );
  const seconds = Math.round((Date.now() - started) / 1000);
  const refusals = await refusalsOf(result.session_id, projects);
  const record: RunRecord = {
    n: fixture.n,
    arm: arm.name,
    slug,
    seconds,
    result,
    reportPath,
    refusals,
    ...(projects ? { projects } : {}),
  };
  await writeFile(file, JSON.stringify(record, null, 2));
  process.stderr.write(
    `done ${fixture.n}-${arm.name} refusals=${refusals.length} cost=${result.total_cost_usd} ${seconds}s\n`,
  );
}

if (step === 'review') {
  const jobs = fixtures.flatMap((fixture) =>
    config.arms.map((arm) => ({ fixture, arm })),
  );
  const queue = jobs.values();
  const worker = async () => {
    for (const { fixture, arm } of queue) {
      const file = join(out, 'runs', `${fixture.n}-${arm.name}.json`);
      if (!(await exists(file))) await review(fixture, arm, file);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
}

if (step === 'judge') {
  const reportSchema = {
    type: 'object',
    required: ['bugs', 'other_findings'],
    properties: {
      bugs: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'found', 'finding'],
          properties: {
            id: { type: 'string' },
            found: { type: 'boolean' },
            finding: {
              type: 'string',
              description: "the report's finding number, or none",
            },
          },
        },
      },
      other_findings: {
        type: 'array',
        items: {
          type: 'object',
          required: ['finding', 'label', 'why'],
          properties: {
            finding: { type: 'string' },
            label: { type: 'string', enum: ['real', 'false', 'noise'] },
            why: { type: 'string' },
          },
        },
      },
    },
  };
  const verdictSchema = {
    type: 'object',
    required: ['reports', 'winner', 'why'],
    properties: {
      reports: {
        type: 'object',
        required: ['X', 'Y'],
        properties: { X: reportSchema, Y: reportSchema },
      },
      winner: { type: 'string', enum: ['X', 'Y', 'tie'] },
      why: { type: 'string' },
    },
  };
  const system = `You judge two code-review reports of the same change. You do not know who wrote them. The change is the last commit (HEAD~1..HEAD) of the repository you start in; read it and its files yourself, and run read-only commands to check a finding.
You are given the known bugs of the change. For each report and each known bug: found is true only when a finding names the same defect at or near the same place (the failure it describes would happen because of that bug); give the finding's number.
Then label every other finding of the report: real (a true defect or a true rule break of the repo's CLAUDE.md, checked by you in the code), false (the code does not fail that way), or noise (true but of no use to the author: style, a restatement, a guess with no failure).
Then the winner: more known bugs found first, then fewer false findings, then more real other findings; tie only if they are truly equal. Ignore how a report is worded or formatted.`;
  const queue = fixtures.values();
  const worker = async () => {
    for (const fixture of queue) {
      const file = join(out, 'judged', `${fixture.n}.json`);
      if (await exists(file)) continue;
      const arms = await Promise.all(
        (await records(fixture.n)).map(async (record) => ({
          arm: record.arm,
          report: (await reportOf(record)).replaceAll(record.slug, 'REPORT'),
        })),
      );
      const [X, Y] =
        randomInt(2) === 1 ? [arms[1], arms[0]] : [arms[0], arms[1]];
      if (!X || !Y)
        throw new Error(`fixture ${fixture.n} lacks a run of each arm`);
      const bugs = fixture.bugs
        .map(
          (bug) =>
            `- ${bug.id}: ${bug.file}:${bug.line}: ${bug.defect} Failure: ${bug.failure_scenario}`,
        )
        .join('\n');
      const result = await claude(
        [
          '--model',
          'opus',
          '--effort',
          'high',
          ...isolation([]),
          '--system-prompt',
          system,
          '--json-schema',
          JSON.stringify(verdictSchema),
        ],
        fixture.repo,
        `# Change\n\n${fixture.summary}\n\n${fixture.claim ? `# Claim the reviewers checked\n\n${fixture.claim}\n\n` : ''}# Known bugs\n\n${bugs}\n\n# Report X\n\n${X.report}\n\n# Report Y\n\n${Y.report}`,
      );
      await writeFile(
        file,
        JSON.stringify(
          {
            n: fixture.n,
            kind: fixture.kind,
            X: X.arm,
            Y: Y.arm,
            verdict: result.structured_output,
            cost: result.total_cost_usd,
          },
          null,
          2,
        ),
      );
      process.stderr.write(`judged ${fixture.n}\n`);
    }
  };
  await Promise.all(Array.from({ length: 2 }, worker));
}

if (step === 'table') {
  type Scored = {
    bugs: { found: boolean }[];
    other_findings: { label: string }[];
  };
  for (const arm of config.arms) {
    const rows = await Promise.all(
      fixtures.map(async (fixture) => {
        const judged = JSON.parse(
          await readFile(join(out, 'judged', `${fixture.n}.json`), 'utf8'),
        );
        const key = judged.X === arm.name ? 'X' : 'Y';
        const mine: Scored = judged.verdict.reports[key];
        const record: RunRecord = JSON.parse(
          await readFile(
            join(out, 'runs', `${fixture.n}-${arm.name}.json`),
            'utf8',
          ),
        );
        const labelled = (label: string) =>
          mine.other_findings.filter((finding) => finding.label === label)
            .length;
        return {
          wins: judged.verdict.winner === key ? 1 : 0,
          found: mine.bugs.filter((bug) => bug.found).length,
          bugs: fixture.bugs.length,
          real: labelled('real'),
          false: labelled('false'),
          noise: labelled('noise'),
          refusals: record.refusals.length,
          cost: record.result.total_cost_usd,
          seconds: record.seconds,
        };
      }),
    );
    const sum = (field: keyof (typeof rows)[number]) =>
      rows.reduce((total, row) => total + row[field], 0);
    process.stdout.write(
      `${arm.name}: wins ${sum('wins')}/${fixtures.length}, known bugs found ${sum('found')}/${sum('bugs')}, other findings real ${sum('real')} false ${sum('false')} noise ${sum('noise')}, refusals ${sum('refusals')}, cost ${sum('cost').toFixed(2)}, ${Math.round(sum('seconds') / 60)} min\n`,
    );
  }
}
