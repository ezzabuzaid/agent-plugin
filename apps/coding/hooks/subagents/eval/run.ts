// A blind A/B eval of coding:researcher: two arms (each an agent text on a model
// with the checks off, or the coding plugin with its hooks on) research the same real briefs, then a blind Opus judge checks both
// reports against the sources. Usage, from apps/coding/hooks/subagents:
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
// What the runs taught (study research/researcher-agent-eval-2026-12.md; the
// lessons every eval shares are in harness.ts):
// - an agents-mode run has no Write tool, so it returns its report as the final
//   reply; a plugin-mode run starts in the report's scratch folder with Write
//   allowed, in the system temp folder, which the brief names as the scratch path;
// - a background job can wake the agent after its report, so the report is the
//   last transcript reply that holds a Verdict, not the final reply.
import { randomUUID } from 'node:crypto';
import { glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { z } from 'zod';

import {
  claude,
  commandLine,
  exists,
  isolation,
  judgeBlind,
  judged,
  readJson,
  readJsonl,
  refusalsOf,
  resumable,
  runResult,
  transcriptEntry,
} from './harness.ts';

const { step, configPath } = commandLine(
  'node eval/run.ts <research|judge|table> <config.json>',
);

const armSchema = z.discriminatedUnion('mode', [
  z.looseObject({
    name: z.string(),
    mode: z.literal('agents'),
    model: z.string(),
    agent: z.string(),
  }),
  z.looseObject({
    name: z.string(),
    mode: z.literal('plugin'),
    plugin: z.string(),
  }),
]);
type Arm = z.infer<typeof armSchema>;
const briefSchema = z.looseObject({
  n: z.number(),
  kind: z.string(),
  cwd: z.string(),
  brief: z.string(),
});
type Brief = z.infer<typeof briefSchema>;
const runRecord = z.looseObject({
  n: z.number(),
  arm: z.string(),
  slug: z.string(),
  seconds: z.number(),
  result: runResult,
  // plugin mode: where the subagent wrote its report, and what the researcher hook refused.
  reportPath: z.string().optional(),
  refusals: z.array(z.string()).optional(),
});
type RunRecord = z.infer<typeof runRecord>;
// The scores the table sums, of the judge schema below.
const scored = judged(
  z.looseObject({
    false_claims: z.array(z.looseObject({ severity: z.string() })),
    citations_checked: z.number(),
    citations_wrong: z.number(),
    misses: z.array(z.string()),
    actionable: z.number(),
    source_quality: z.number(),
  }),
);

const config = await readJson(
  configPath,
  z.looseObject({
    briefs: z.string(),
    out: z.string(),
    arms: z.array(armSchema),
  }),
);
if (config.arms.length !== 2)
  throw new Error('config.arms must hold exactly two arms');
const out = resolve(config.out);
await mkdir(join(out, 'runs'), { recursive: true });
await mkdir(join(out, 'judged'), { recursive: true });
const briefs = await readJsonl(config.briefs, briefSchema);

// A research run may also read the web; the judge fetches the cited URLs.
const web = ['WebFetch', 'WebSearch'];
const MINUTES = 90;

async function agentText(path: string) {
  const match = (await readFile(resolve(path), 'utf8')).match(
    /^---\n([\s\S]*?)\n---\n([\s\S]*)$/,
  );
  const [, frontmatter = '', body = ''] = match ?? [];
  if (frontmatter === '' || body === '')
    throw new Error(`${path} has no frontmatter`);
  return {
    description: frontmatter.match(/^description: (.*)$/m)?.[1] ?? '',
    body,
  };
}

// The report: the file a plugin-mode subagent wrote, else the final reply when it
// holds a Verdict, else the last transcript reply that does.
async function reportOf(record: RunRecord): Promise<string> {
  if (
    record.reportPath !== undefined &&
    record.reportPath !== '' &&
    (await exists(record.reportPath))
  )
    return readFile(record.reportPath, 'utf8');
  const { result } = record;
  if (result.subtype === 'success' && /Verdict/.test(result.result))
    return result.result;
  const projects = join(homedir(), '.claude/projects');
  for await (const path of glob(`*/${result.session_id}.jsonl`, {
    cwd: projects,
  })) {
    const texts = (await readFile(join(projects, path), 'utf8'))
      .trim()
      .split('\n')
      .map((line) => transcriptEntry.parse(JSON.parse(line)))
      .flatMap(({ type, message }) =>
        type === 'assistant' && Array.isArray(message?.content)
          ? message.content
          : [],
      )
      .flatMap(({ type, text }) =>
        type === 'text' && text !== undefined && /Verdict/.test(text)
          ? [text]
          : [],
      );
    const last = texts.at(-1);
    if (last !== undefined) return last;
  }
  if (result.subtype === 'success') return result.result;
  throw new Error(
    `run ${record.n}-${record.arm} has no report: ${result.subtype} ${result.errors.join('; ')}`,
  );
}

// grep.app's MCP server, which --strict-mcp-config would otherwise hide from the agent.
const grepApp = JSON.stringify({
  mcpServers: { 'grep-app': { type: 'http', url: 'https://mcp.grep.app' } },
});
const REFUSAL =
  /report is not ready to hand back|writes only files git cannot commit/;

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
      ...isolation([...web, 'Agent', 'mcp__grep-app__searchGitHub', 'Write']),
    ],
    // dontAsk refuses writes outside the start folder (Write and Bash alike) and
    // Write anywhere under ~/.claude, so the run starts where the report goes, in
    // the temp folder; the researcher hook still refuses a write to any file a
    // repo could commit.
    dirname(reportPath),
    input,
    MINUTES,
  );
  const seconds = Math.round((Date.now() - started) / 1000);
  const refusals = await refusalsOf(result.session_id, REFUSAL);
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
  await resumable(
    briefs.flatMap((brief) =>
      config.arms.map((arm) => ({
        brief,
        arm,
        file: join(out, 'runs', `${brief.n}-${arm.name}.json`),
      })),
    ),
    4,
    async ({ brief, arm, file }) => {
      const slug = `eval-${randomUUID().slice(0, 8)}`;
      if (arm.mode === 'plugin') {
        await researchThroughPlugin(brief, arm, slug, file);
        return;
      }
      const { description, body } = await agentText(arm.agent);
      const agents = JSON.stringify({
        [`researcher-${arm.name}`]: {
          description,
          prompt: body,
          model: arm.model,
          effort: 'medium',
          maxTurns: 100,
          tools: ['Read', 'Grep', 'Glob', 'Bash', ...web],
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
          ...isolation(web),
        ],
        brief.cwd,
        input,
        MINUTES,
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
    },
  );
}

if (step === 'judge') {
  await judgeBlind({
    cases: briefs,
    out,
    arms: config.arms,
    record: runRecord,
    reportOf,
    report: {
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
    },
    system: `You judge two research reports that answer the same brief. You do not know who wrote them.
Check claims against the real sources yourself: read the code and files they cite (path:line), run read-only commands, fetch the URLs. Spend your effort on the claims that matter to the brief's decision and on every claim that something is absent, unsupported or ignored.
For each report give: false_claims (with the truth and your evidence; major if it would mislead the decision), citations_checked and citations_wrong, misses (what the brief asked or what the other report found that this one lacks), answered (did it answer the brief's questions), actionable (1-5: could Ezz, a TypeScript developer, act on it without asking), source_quality (1-5: primary sources such as source code, specs, first-party docs and the installed version, over secondary write-ups).
Then the winner: the report with fewer major false claims first, then fewer misses, then more actionable; tie only if they are truly equal.`,
    allowed: web,
    minutes: MINUTES,
    cwd: (brief) => brief.cwd,
    prompt: (brief, X, Y) =>
      `# Brief\n\n${brief.brief}\n\n# Report X\n\n${X}\n\n# Report Y\n\n${Y}`,
  });
}

if (step === 'table') {
  for (const arm of config.arms) {
    const rows = await Promise.all(
      briefs.map(async (brief) => {
        const { X, verdict } = await readJson(
          join(out, 'judged', `${brief.n}.json`),
          scored,
        );
        const key = X === arm.name ? 'X' : 'Y';
        const mine = verdict.reports[key];
        const record = await readJson(
          join(out, 'runs', `${brief.n}-${arm.name}.json`),
          runRecord,
        );
        const severity = (level: string) =>
          mine.false_claims.filter((claim) => claim.severity === level).length;
        return {
          wins: verdict.winner === key ? 1 : 0,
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
