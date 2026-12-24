// A blind A/B eval of two coding:reviewer texts: each arm is a plugin folder whose
// coding:reviewer runs with the coding hooks on, both review the same fixture
// repos with known bugs, then a blind Opus judge scores each report against the
// answer key and the fixture's code. The runner, microVM, queue and judge loop
// are harness.ts's (copied-from-run.md). Usage, from apps/coding/hooks/subagents:
//
//   node eval/review.ts review <config.json>   one run per fixture and arm
//   node eval/review.ts judge <config.json>    one verdict per fixture
//   node eval/review.ts table <config.json>    the totals per arm
//
// config.json: { "key": "<key.jsonl path>", "out": "<folder outside ~/.claude and any repo>",
//   "arms": [{ "name", "plugin": "<plugin folder holding agents/reviewer.md>",
//     "sandbox"?: true, "mounts"?: ["<host folder>"],
//     "endpoint"?: { "baseUrl": "http://host.microsandbox.internal:<port>", "model": "<id>" },
//     "opus"?: "<Claude model id>" } × 2] }.
// A sandbox arm runs in a microsandbox microVM (claude-clean image): an empty home, so no
// CLAUDE.md, memory, settings or skills reach the agent; the fixture repo, the plugin and
// `mounts` read-only at their host paths; network to the run's own gateway only, which
// passes on to claude-pool, and the pool picks the account; see harness.ts sandboxed().
// A sandbox arm with `endpoint` runs its whole session against that local
// Anthropic-compatible server on the host (--model and every alias = its `model`),
// not through claude-pool; the VM may reach only that port on 172.16.0.0/12, because
// msb refused a host-name rule for plain HTTP and the VM gateway's IP worked (probe
// in harness.ts). `endpoint` on a non-sandbox arm is rejected at config load.
// A sandbox arm with `opus` runs the reviewer (`model: opus`) on that Claude model; without
// it the image's Claude Code picks (2.1.333 picks claude-opus-5-5, seen 2026-12-24).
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
//   bugs found as the firm number and read the extra-finding labels as soft.
// The lessons every eval shares (stdin in a microVM, the pool proxy) are in harness.ts.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { z } from 'zod';

import {
  claude,
  commandLine,
  exists,
  hasText,
  isolation,
  judgeBlind,
  judged,
  readJson,
  readJsonl,
  refusalsOf,
  resumable,
  runResult,
  sandboxed,
} from './harness.ts';

const { step, configPath } = commandLine(
  'node eval/review.ts <review|judge|table> <config.json>',
);

const armFields = {
  name: z.string(),
  plugin: z.string(),
  mounts: z.array(z.string()).optional(),
};
const opusRule =
  '"opus" needs "sandbox": true and no "endpoint", whose model serves every alias';
const armSchema = z.union([
  z.looseObject({
    ...armFields,
    sandbox: z.literal(false).optional(),
    endpoint: z
      .never(
        '"endpoint" needs "sandbox": true, only a microVM run points claude at a local model server',
      )
      .optional(),
    opus: z.never(opusRule).optional(),
  }),
  z.looseObject({
    ...armFields,
    sandbox: z.literal(true),
    endpoint: z
      .looseObject({ baseUrl: z.string(), model: z.string() })
      .optional(),
    opus: z.never(opusRule).optional(),
  }),
  z.looseObject({
    ...armFields,
    sandbox: z.literal(true),
    endpoint: z.never().optional(),
    opus: z.string(),
  }),
]);
type Arm = z.infer<typeof armSchema>;
const fixtureSchema = z.looseObject({
  n: z.number(),
  kind: z.string(),
  repo: z.string(),
  summary: z.string(),
  claim: z.string().optional(),
  bugs: z.array(
    z.looseObject({
      id: z.string(),
      file: z.string(),
      line: z.number(),
      defect: z.string(),
      failure_scenario: z.string(),
    }),
  ),
});
type Fixture = z.infer<typeof fixtureSchema>;
const runRecord = z.looseObject({
  n: z.number(),
  arm: z.string(),
  slug: z.string(),
  seconds: z.number(),
  result: runResult,
  reportPath: z.string(),
  refusals: z.array(z.string()),
  // A sandbox run's ~/.claude/projects, mounted from the host.
  projects: z.string().optional(),
});
type RunRecord = z.infer<typeof runRecord>;
// The scores the table sums, of the judge schema below.
const scored = judged(
  z.looseObject({
    bugs: z.array(z.looseObject({ found: z.boolean() })),
    other_findings: z.array(z.looseObject({ label: z.string() })),
  }),
);

const config = await readJson(
  configPath,
  z.looseObject({ key: z.string(), out: z.string(), arms: z.array(armSchema) }),
);
if (config.arms.length !== 2)
  throw new Error('config.arms must hold exactly two arms');
const out = resolve(config.out);
await mkdir(join(out, 'runs'), { recursive: true });
await mkdir(join(out, 'judged'), { recursive: true });
const fixtures = await readJsonl(config.key, fixtureSchema);
const MINUTES = 60;

const REFUSAL = /is read-only: it judges|report is not ready to hand back/;

// The report: the file the subagent wrote, else the final reply.
async function reportOf(record: RunRecord): Promise<string> {
  if (await exists(record.reportPath))
    return readFile(record.reportPath, 'utf8');
  const { result } = record;
  if (result.subtype === 'success') return result.result;
  throw new Error(
    `run ${record.n}-${record.arm} has no report: ${result.subtype} ${result.errors.join('; ')}`,
  );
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
    ...(hasText(fixture.claim) ? [`Claim to check: ${fixture.claim}`] : []),
    "Standard: the change's own intent and the repo's CLAUDE.md, if it has one.",
    `Report: write it to ${reportPath}. Scratch: ${join(out, 'reports', slug)}.`,
    '---',
  ].join('\n');
  const started = Date.now();
  const projects = arm.sandbox
    ? join(out, 'sandbox-projects', slug)
    : undefined;
  const result =
    projects !== undefined
      ? await sandboxed({
          readOnly: [fixture.repo, resolve(arm.plugin), ...(arm.mounts ?? [])],
          writable: dirname(reportPath),
          projects,
          ...(arm.endpoint ? { endpoint: arm.endpoint } : { hosts: [] }),
          ...(hasText(arm.opus)
            ? { env: { ANTHROPIC_DEFAULT_OPUS_MODEL: arm.opus } }
            : {}),
          args: [
            '--plugin-dir',
            resolve(arm.plugin),
            '--model',
            arm.endpoint?.model ?? 'sonnet',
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
          ],
          input,
        })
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
          MINUTES,
        );
  const seconds = Math.round((Date.now() - started) / 1000);
  const refusals = await refusalsOf(result.session_id, REFUSAL, projects);
  const record: RunRecord = {
    n: fixture.n,
    arm: arm.name,
    slug,
    seconds,
    result,
    reportPath,
    refusals,
    ...(projects === undefined ? {} : { projects }),
  };
  await writeFile(file, JSON.stringify(record, null, 2));
  process.stderr.write(
    `done ${fixture.n}-${arm.name} refusals=${refusals.length} cost=${result.total_cost_usd} ${seconds}s\n`,
  );
}

if (step === 'review') {
  await resumable(
    fixtures.flatMap((fixture) =>
      config.arms.map((arm) => ({
        fixture,
        arm,
        file: join(out, 'runs', `${fixture.n}-${arm.name}.json`),
      })),
    ),
    4,
    ({ fixture, arm, file }) => review(fixture, arm, file),
  );
}

if (step === 'judge') {
  await judgeBlind({
    cases: fixtures,
    out,
    arms: config.arms,
    record: runRecord,
    reportOf,
    report: {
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
    },
    system: `You judge two code-review reports of the same change. You do not know who wrote them. The change is the last commit (HEAD~1..HEAD) of the repository you start in; read it and its files yourself, and run read-only commands to check a finding.
You are given the known bugs of the change. For each report and each known bug: found is true only when a finding names the same defect at or near the same place (the failure it describes would happen because of that bug); give the finding's number.
Then label every other finding of the report: real (a true defect or a true rule break of the repo's CLAUDE.md, checked by you in the code), false (the code does not fail that way), or noise (true but of no use to the author: style, a restatement, a guess with no failure).
Then the winner: more known bugs found first, then fewer false findings, then more real other findings; tie only if they are truly equal. Ignore how a report is worded or formatted.`,
    allowed: [],
    minutes: MINUTES,
    cwd: (fixture) => fixture.repo,
    prompt: (fixture, X, Y) => {
      const bugs = fixture.bugs
        .map(
          (bug) =>
            `- ${bug.id}: ${bug.file}:${bug.line}: ${bug.defect} Failure: ${bug.failure_scenario}`,
        )
        .join('\n');
      return `# Change\n\n${fixture.summary}\n\n${hasText(fixture.claim) ? `# Claim the reviewers checked\n\n${fixture.claim}\n\n` : ''}# Known bugs\n\n${bugs}\n\n# Report X\n\n${X}\n\n# Report Y\n\n${Y}`;
    },
  });
}

if (step === 'table') {
  for (const arm of config.arms) {
    const rows = await Promise.all(
      fixtures.map(async (fixture) => {
        const { X, verdict } = await readJson(
          join(out, 'judged', `${fixture.n}.json`),
          scored,
        );
        const key = X === arm.name ? 'X' : 'Y';
        const mine = verdict.reports[key];
        const record = await readJson(
          join(out, 'runs', `${fixture.n}-${arm.name}.json`),
          runRecord,
        );
        const labelled = (label: string) =>
          mine.other_findings.filter((finding) => finding.label === label)
            .length;
        return {
          wins: verdict.winner === key ? 1 : 0,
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
