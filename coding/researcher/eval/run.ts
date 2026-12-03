// A blind A/B eval of coding:researcher: two arms (each an agent text on a model
// with the checks off, or the coding plugin with its hooks on) research the same real briefs, then a blind Opus judge checks both
// reports against the sources. Usage, from coding/researcher:
//
//   node eval/run.ts research <config.json>   one run per brief and arm
//   node eval/run.ts judge <config.json>      one verdict per brief
//   node eval/run.ts table <config.json>      the totals per arm
//
// config.json: { "briefs": "<jsonl path>", "out": "<folder>",
//   "arms": [two arms] }, each arm one of:
//   { "name", "mode": "agents", "model", "agent": "<agent .md path>" }  the agent text as the main
//     thread under the name researcher-<name>: the plugin's hooks do not act on it (checks off);
//   { "name", "mode": "plugin", "plugin": "<coding plugin folder>" }  a short Sonnet main prompt calls
//     coding:researcher from --plugin-dir, so its hooks run (checks on) and each run records the
//     hook's refusals from the subagent transcript.
// Each briefs line: { "n", "kind", "cwd", "brief" }. Ezz's briefs stay out of
// this public repo (study research/researcher-eval/briefs.jsonl). Each step
// skips what its out folder already holds, so a stopped run resumes.
//
// What the runs taught (study research/researcher-agent-eval-2026-12.md and the
// memory reference_headless_eval_isolation):
// - `--setting-sources project` keeps Ezz's user hooks out but also drops the
//   user settings' env, so ANTHROPIC_BASE_URL (claude-pool) is forwarded here;
// - plain Bash plus git-write deny rules: a per-command allow-list refused
//   compound commands, and block-git-mutation lets a commit with paths through;
// - headless dontAsk refuses every write outside the start folder (Write and Bash
//   redirects alike): an agents-mode run returns its report as the final reply,
//   and a plugin-mode run starts in the report's scratch folder with Write allowed;
// - headless dontAsk also refuses Write anywhere under ~/.claude, even in the start
//   folder with Write allowed (probe 2026-12-03), so a plugin-mode report goes to
//   the system temp folder, which the brief names as the scratch path;
// - one stop feedback lands as three transcript entries; only the hook's context
//   attachment and refused tool results count as refusals;
// - a background job can wake the agent after its report, so the report is the
//   last transcript reply that holds a Verdict, not the final reply.
import { execFile } from 'node:child_process';
import { randomInt, randomUUID } from 'node:crypto';
import { glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const [step, configPath] = process.argv.slice(2);
if (!step || !configPath) {
  process.stderr.write(
    'usage: node eval/run.ts <research|judge|table> <config.json>\n',
  );
  process.exit(2);
}

type Arm =
  | { name: string; mode: 'agents'; model: string; agent: string }
  | { name: string; mode: 'plugin'; plugin: string };
type Brief = { n: number; kind: string; cwd: string; brief: string };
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
  // plugin mode: where the subagent wrote its report, and what the researcher hook refused.
  reportPath?: string;
  refusals?: string[];
};

const config: { briefs: string; out: string; arms: Arm[] } = JSON.parse(
  await readFile(configPath, 'utf8'),
);
if (config.arms.length !== 2)
  throw new Error('config.arms must hold exactly two arms');
const out = resolve(config.out);
await mkdir(join(out, 'runs'), { recursive: true });
await mkdir(join(out, 'judged'), { recursive: true });
const briefs: Brief[] = (await readFile(config.briefs, 'utf8'))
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
  'WebFetch',
  'WebSearch',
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
      timeout: 90 * 60_000,
    },
  );
  pending.child.stdin?.end(input);
  return JSON.parse((await pending).stdout);
}

async function agentText(path: string) {
  const match = (await readFile(resolve(path), 'utf8')).match(
    /^---\n([\s\S]*?)\n---\n([\s\S]*)$/,
  );
  if (!match?.[1] || !match[2]) throw new Error(`${path} has no frontmatter`);
  return {
    description: match[1].match(/^description: (.*)$/m)?.[1] ?? '',
    body: match[2],
  };
}

// The report: the file a plugin-mode subagent wrote, else the final reply when it
// holds a Verdict, else the last transcript reply that does.
async function reportOf(record: RunRecord): Promise<string> {
  if (record.reportPath && (await exists(record.reportPath)))
    return readFile(record.reportPath, 'utf8');
  if (/Verdict/.test(record.result.result)) return record.result.result;
  const projects = join(homedir(), '.claude/projects');
  for await (const path of glob(`*/${record.result.session_id}.jsonl`, {
    cwd: projects,
  })) {
    const texts = (await readFile(join(projects, path), 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter((entry) => entry.type === 'assistant')
      .flatMap((entry) => entry.message?.content ?? [])
      .filter((part) => part.type === 'text' && /Verdict/.test(part.text))
      .map((part): string => part.text);
    const last = texts.at(-1);
    if (last) return last;
  }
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

// grep.app's MCP server, which --strict-mcp-config would otherwise hide from the agent.
const grepApp = JSON.stringify({
  mcpServers: { 'grep-app': { type: 'http', url: 'https://mcp.grep.app' } },
});
const REFUSAL =
  /report is not ready to hand back|writes only files git cannot commit/;

// The researcher hook's refusals, from the run's subagent transcripts: a refused
// write or hand-back (a tool_result in a user entry) and stop feedback (its
// hook_additional_context attachment; the hook_success attachment and the request
// blob repeat the same feedback).
async function refusalsOf(sessionId: string): Promise<string[]> {
  const projects = join(homedir(), '.claude/projects');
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

async function researchThroughPlugin(
  brief: Brief,
  arm: Extract<Arm, { mode: 'plugin' }>,
  slug: string,
  file: string,
) {
  const reportPath = join(tmpdir(), 'researcher-eval', `${slug}.md`);
  await mkdir(dirname(reportPath), { recursive: true });
  const input = [
    'Use the Agent tool with subagent_type "coding:researcher", effort "medium", and the brief between the lines, unchanged. Then reply with the subagent\'s hand-back verbatim.',
    '---',
    `Kind: ${brief.kind}`,
    `Repository: ${brief.cwd} (use absolute paths there; the run starts in the scratch folder so that you can write your report).`,
    `Report slug: ${slug} (write the report to ${reportPath}).`,
    "Scope, known facts and the question: the brief below, as written on the day it was asked; check today's sources.",
    '',
    brief.brief,
    '---',
  ].join('\n');
  const started = Date.now();
  const result = await claude(
    [
      '--plugin-dir',
      resolve(arm.plugin),
      '--model',
      'sonnet',
      '--mcp-config',
      grepApp,
      ...isolation(['Agent', 'mcp__grep-app__searchGitHub', 'Write']),
    ],
    // dontAsk refuses writes outside the start folder (Write and Bash alike) and
    // Write anywhere under ~/.claude, so the run starts where the report goes, in
    // the temp folder; the researcher hook still refuses a write to any file a
    // repo could commit.
    dirname(reportPath),
    input,
  );
  const seconds = Math.round((Date.now() - started) / 1000);
  const refusals = await refusalsOf(result.session_id);
  const record: RunRecord = {
    n: brief.n,
    arm: arm.name,
    slug,
    seconds,
    result,
    reportPath,
    refusals,
  };
  await writeFile(file, JSON.stringify(record, null, 2));
  process.stderr.write(
    `done ${brief.n}-${arm.name} refusals=${refusals.length} cost=${result.total_cost_usd} ${seconds}s\n`,
  );
}

if (step === 'research') {
  const jobs = briefs.flatMap((brief) =>
    config.arms.map((arm) => ({ brief, arm })),
  );
  const queue = jobs.values();
  const worker = async () => {
    for (const { brief, arm } of queue) {
      const file = join(out, 'runs', `${brief.n}-${arm.name}.json`);
      if (await exists(file)) continue;
      const slug = `eval-${randomUUID().slice(0, 8)}`;
      if (arm.mode === 'plugin') {
        await researchThroughPlugin(brief, arm, slug, file);
        continue;
      }
      const { description, body } = await agentText(arm.agent);
      const agents = JSON.stringify({
        [`researcher-${arm.name}`]: {
          description,
          prompt: body,
          model: arm.model,
          effort: 'medium',
          maxTurns: 100,
          tools: ['Read', 'Grep', 'Glob', 'Bash', 'WebFetch', 'WebSearch'],
        },
      });
      const input = [
        `Kind: ${brief.kind}`,
        `Report slug: ${slug}. This run has no Write tool: give the full report, in the Return shape, as your final reply (no 300-word limit), instead of writing a file.`,
        "Scope, known facts and the question: the brief below, as written on the day it was asked; check today's sources.",
        '',
        brief.brief,
      ].join('\n');
      const started = Date.now();
      const result = await claude(
        [
          '--agents',
          agents,
          '--agent',
          `researcher-${arm.name}`,
          ...isolation([]),
        ],
        brief.cwd,
        input,
      );
      const seconds = Math.round((Date.now() - started) / 1000);
      await writeFile(
        file,
        JSON.stringify(
          { n: brief.n, arm: arm.name, slug, seconds, result },
          null,
          2,
        ),
      );
      process.stderr.write(
        `done ${brief.n}-${arm.name} turns=${result.num_turns} cost=${result.total_cost_usd} ${seconds}s\n`,
      );
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
}

if (step === 'judge') {
  const report = {
    type: 'object',
    required: [
      'false_claims',
      'citations_checked',
      'citations_wrong',
      'misses',
      'answered',
      'actionable',
      'source_quality',
    ],
    properties: {
      false_claims: {
        type: 'array',
        items: {
          type: 'object',
          required: ['claim', 'truth', 'evidence', 'severity'],
          properties: {
            claim: { type: 'string' },
            truth: { type: 'string' },
            evidence: { type: 'string' },
            severity: { type: 'string', enum: ['minor', 'major'] },
          },
        },
      },
      citations_checked: { type: 'integer' },
      citations_wrong: { type: 'integer' },
      misses: { type: 'array', items: { type: 'string' } },
      answered: { type: 'boolean' },
      actionable: { type: 'integer', minimum: 1, maximum: 5 },
      source_quality: { type: 'integer', minimum: 1, maximum: 5 },
    },
  };
  const schema = {
    type: 'object',
    required: ['reports', 'winner', 'why'],
    properties: {
      reports: {
        type: 'object',
        required: ['X', 'Y'],
        properties: { X: report, Y: report },
      },
      winner: { type: 'string', enum: ['X', 'Y', 'tie'] },
      why: { type: 'string' },
    },
  };
  const system = `You judge two research reports that answer the same brief. You do not know who wrote them.
Check claims against the real sources yourself: read the code and files they cite (path:line), run read-only commands, fetch the URLs. Spend your effort on the claims that matter to the brief's decision and on every claim that something is absent, unsupported or ignored.
For each report give: false_claims (with the truth and your evidence; major if it would mislead the decision), citations_checked and citations_wrong, misses (what the brief asked or what the other report found that this one lacks), answered (did it answer the brief's questions), actionable (1-5: could Ezz, a TypeScript developer, act on it without asking), source_quality (1-5: primary sources such as source code, specs, first-party docs and the installed version, over secondary write-ups).
Then the winner: the report with fewer major false claims first, then fewer misses, then more actionable; tie only if they are truly equal.`;
  const queue = briefs.values();
  const worker = async () => {
    for (const brief of queue) {
      const file = join(out, 'judged', `${brief.n}.json`);
      if (await exists(file)) continue;
      const arms = await Promise.all(
        (await records(brief.n)).map(async (record) => ({
          arm: record.arm,
          report: (await reportOf(record)).replaceAll(record.slug, 'REPORT'),
        })),
      );
      const [X, Y] =
        randomInt(2) === 1 ? [arms[1], arms[0]] : [arms[0], arms[1]];
      if (!X || !Y) throw new Error(`brief ${brief.n} lacks a run of each arm`);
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
          JSON.stringify(schema),
        ],
        brief.cwd,
        `# Brief\n\n${brief.brief}\n\n# Report X\n\n${X.report}\n\n# Report Y\n\n${Y.report}`,
      );
      await writeFile(
        file,
        JSON.stringify(
          {
            n: brief.n,
            kind: brief.kind,
            X: X.arm,
            Y: Y.arm,
            verdict: result.structured_output,
            cost: result.total_cost_usd,
          },
          null,
          2,
        ),
      );
      process.stderr.write(`judged ${brief.n}\n`);
    }
  };
  await Promise.all(Array.from({ length: 2 }, worker));
}

if (step === 'table') {
  for (const arm of config.arms) {
    const rows = await Promise.all(
      briefs.map(async (brief) => {
        const judged = JSON.parse(
          await readFile(join(out, 'judged', `${brief.n}.json`), 'utf8'),
        );
        const key = judged.X === arm.name ? 'X' : 'Y';
        const mine = judged.verdict.reports[key];
        const record: RunRecord = JSON.parse(
          await readFile(
            join(out, 'runs', `${brief.n}-${arm.name}.json`),
            'utf8',
          ),
        );
        const severity = (level: string) =>
          mine.false_claims.filter(
            (claim: { severity: string }) => claim.severity === level,
          ).length;
        return {
          wins: judged.verdict.winner === key ? 1 : 0,
          major: severity('major'),
          minor: severity('minor'),
          misses: mine.misses.length,
          checked: mine.citations_checked,
          wrong: mine.citations_wrong,
          actionable: mine.actionable,
          sources: mine.source_quality,
          cost: record.result.total_cost_usd,
          seconds: record.seconds,
        };
      }),
    );
    const sum = (field: keyof (typeof rows)[number]) =>
      rows.reduce((total, row) => total + row[field], 0);
    const count = briefs.length;
    process.stdout.write(
      `${arm.name} (${arm.mode === 'agents' ? arm.model : 'plugin, checks on'}): wins ${sum('wins')}/${count}, major ${sum('major')}, minor ${sum('minor')}, misses ${sum('misses')}, wrong citations ${sum('wrong')}/${sum('checked')}, actionable ${(sum('actionable') / count).toFixed(2)}, source quality ${(sum('sources') / count).toFixed(2)}, cost ${sum('cost').toFixed(2)}, ${Math.round(sum('seconds') / 60)} min\n`,
    );
  }
}
