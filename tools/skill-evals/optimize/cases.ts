// What run.ts, grade.ts and report.ts share: the cases of evals.json, the arms,
// the folders of a run, and the microVM run and grade of one case through
// sandboxed() of the named-agent evals' harness.
import { glob, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';

export type Case = {
  id: number;
  name: string;
  prompt: string;
  expected_output: string;
  files: string[];
  repo: { fixture: string } | { path: string };
  mounts?: { host: string; guest: string }[];
  assertions: string[];
};

export type Arm =
  | { kind: 'none'; label: 'none' }
  | { kind: 'skill'; label: string; folder: string; name: string };

export type Pins = { model: string; effort: string; permissionMode: string };

export type Grading = {
  assertion_results: { text: string; passed: boolean; evidence: string }[];
  summary: { passed: number; failed: number; total: number; pass_rate: number };
};

type ClaudeJson = {
  result?: string;
  is_error?: boolean;
  terminal_reason?: string;
  api_error_status?: number;
  api_error?: string;
  duration_ms?: number;
  num_turns?: number;
  total_cost_usd?: number;
  modelUsage?: Record<string, unknown>;
  usage?: Partial<
    Record<
      | 'input_tokens'
      | 'output_tokens'
      | 'cache_read_input_tokens'
      | 'cache_creation_input_tokens',
      number
    >
  >;
};

// The part of apps/coding/hooks/subagents/eval/harness.ts that these evals use. It is
// loaded at run time, as harness.ts loads claude-pool's config and token store, so this project
// takes no build reference on coding-subagents.
type Harness = {
  sandboxed(options: {
    readOnly: string[];
    writable: string;
    projects: string;
    args: string[];
    input: string;
    memory?: string;
    mounts?: { host: string; guest: string; readOnly: boolean }[];
    workdir?: string;
    hosts: string[];
    secrets?: { name: string; host: string; value: string }[];
  }): Promise<ClaudeJson>;
  resumable<Job extends { file: string }>(
    jobs: Job[],
    workers: number,
    work: (job: Job) => Promise<void>,
  ): Promise<void>;
};

// This folder is tools/skill-evals/optimize; the paths below are named from the repo root.
const repoRoot = resolve(import.meta.dirname, '../../..');

export const harness: Harness = await import(
  pathToFileURL(join(repoRoot, 'apps/coding/hooks/subagents/eval/harness.ts'))
    .href
);

const skill = join(repoRoot, 'apps/coding/skills/optimize');
// Run output and client fixtures stay outside the repo: agent-plugin is public.
export const workspace = join(homedir(), '.claude/skill-workspaces/optimize');
export const fixtures = join(workspace, 'fixtures');

export const isNotFound = (error: unknown) =>
  Error.isError(error) && 'code' in error && error.code === 'ENOENT';

const home = (path: string) => path.replace(/^~(?=\/)/, homedir());

export const cases: Case[] = JSON.parse(
  await readFile(join(import.meta.dirname, 'evals.json'), 'utf8'),
).evals;

export function findCase(id: number): Case {
  const found = cases.find((item) => item.id === id);
  if (!found) throw new Error(`evals.json has no case ${id}`);
  return found;
}

// `optimize` is this repo's live skill folder, `baseline:<folder>` a snapshot of
// a skill, `none` no skill. A skill is mounted under the name of its SKILL.md.
export async function parseArm(spec: string): Promise<Arm> {
  if (spec === 'none') return { kind: 'none', label: 'none' };
  const folder =
    spec === 'optimize'
      ? skill
      : spec.startsWith('baseline:')
        ? resolve(home(spec.slice('baseline:'.length)))
        : undefined;
  if (!folder)
    throw new Error(
      `arm ${spec}: name optimize, baseline:<skill folder> or none`,
    );
  const name = /^name:\s*(\S+)\s*$/m.exec(
    await readFile(join(folder, 'SKILL.md'), 'utf8'),
  )?.[1];
  if (!name) throw new Error(`${folder}/SKILL.md names no skill`);
  return {
    kind: 'skill',
    label: spec === 'optimize' ? 'optimize' : `baseline-${basename(folder)}`,
    folder,
    name,
  };
}

export const runFolder = (root: string, item: Case, label: string) =>
  join(root, `eval-${item.name}`, label);

// One case in a fresh microVM: the repo read-only at /work/<repo name>, the
// case's data at its guest path, the skill (if the arm has one) at
// /root/.claude/skills/<name>, network to claude-pool and api.openai.com
// only. Writes outputs/result.json, outputs/plans/ (the agent's plan files),
// outputs/projects/ (its transcripts), run.json and timing.json. A run that failed
// (claude's error, or a VM that gave no result) has its reason in run.json's
// `failure` and must not be graded: it holds no answer.
export async function runCase(options: {
  item: Case;
  arm: Arm;
  out: string;
  pins: Pins;
  openaiEnv: string;
  fixtures: string;
}) {
  const { item, arm, out, pins } = options;
  const repo =
    'fixture' in item.repo
      ? join(options.fixtures, item.repo.fixture)
      : home(item.repo.path);
  const guestRepo = `/work/${basename(repo)}`;
  const data = (item.mounts ?? []).map((mount) => ({
    host: home(mount.host),
    guest: mount.guest,
    readOnly: true,
  }));
  const plans = join(out, 'outputs/plans');
  // The guest needs a writable start folder; the agent starts in the repo instead.
  const scratch = join(out, 'outputs/scratch');
  await mkdir(plans, { recursive: true });
  await mkdir(scratch, { recursive: true });
  const openaiKey = parseEnv(await readFile(options.openaiEnv, 'utf8'))[
    'OPENAI_API_KEY'
  ];
  if (!openaiKey) throw new Error(`${options.openaiEnv} has no OPENAI_API_KEY`);

  const start = performance.now();
  const run = await settled(
    harness.sandboxed({
      readOnly: [],
      writable: scratch,
      projects: join(out, 'outputs/projects'),
      workdir: guestRepo,
      mounts: [
        { host: repo, guest: guestRepo, readOnly: true },
        ...data,
        { host: plans, guest: '/root/.claude/plans', readOnly: false },
        ...(arm.kind === 'skill'
          ? [
              {
                host: arm.folder,
                guest: `/root/.claude/skills/${arm.name}`,
                readOnly: true,
              },
            ]
          : []),
      ],
      args: [
        '--model',
        pins.model,
        '--effort',
        pins.effort,
        ...[...new Set(data.map((mount) => dirname(mount.guest)))].flatMap(
          (folder) => ['--add-dir', folder],
        ),
        '--permission-mode',
        pins.permissionMode,
      ],
      input: arm.kind === 'skill' ? `/${arm.name} ${item.prompt}` : item.prompt,
      hosts: [],
      secrets: [
        { name: 'OPENAI_API_KEY', host: 'api.openai.com', value: openaiKey },
      ],
    }),
  );
  const seconds = Math.round((performance.now() - start) / 1000);
  const result = run.result ?? {};
  await writeFile(
    join(out, 'outputs/result.json'),
    JSON.stringify(result, null, 1),
  );
  if (run.stderr) await writeFile(join(out, 'outputs/stderr.txt'), run.stderr);
  const failure = describeFailure(run);
  await writeFile(
    join(out, 'run.json'),
    JSON.stringify({
      case: item.id,
      arm: arm.label,
      ...pins,
      exit: run.exit,
      wall_seconds: seconds,
      ...(failure === undefined ? {} : { failure }),
    }),
  );
  const usage = result.usage ?? {};
  await writeFile(
    join(out, 'timing.json'),
    JSON.stringify(
      {
        total_tokens:
          (usage.input_tokens ?? 0) +
          (usage.output_tokens ?? 0) +
          (usage.cache_read_input_tokens ?? 0) +
          (usage.cache_creation_input_tokens ?? 0),
        duration_ms: result.duration_ms,
        num_turns: result.num_turns,
        cost_usd: result.total_cost_usd,
        models: Object.keys(result.modelUsage ?? {}),
        is_error: result.is_error,
      },
      null,
      1,
    ),
  );
  return failure === undefined
    ? { ok: true as const }
    : { ok: false as const, reason: failure };
}

type Settled = { result?: ClaudeJson; exit: number; stderr: string };

// Why a run failed: claude's own error (`is_error`, such as "api_error 429
// usage_limit_reached: You've hit your weekly limit"), else a VM that exited
// non-zero; undefined for a run that answered.
function describeFailure(run: Settled): string | undefined {
  if (run.result?.is_error) {
    const { terminal_reason, api_error_status, api_error, result } = run.result;
    const kind = [terminal_reason, api_error_status, api_error]
      .filter((part) => part !== undefined)
      .join(' ');
    return `${kind || 'error'}: ${result ?? ''}`;
  }
  if (run.exit !== 0)
    return `msb exited ${run.exit}: ${run.stderr.trim().split('\n').at(-1) ?? ''}`;
  return undefined;
}

// A run whose VM exits non-zero still has claude's JSON (or none) on stdout,
// which execFile's error carries with the exit code.
async function settled(pending: Promise<ClaudeJson>): Promise<Settled> {
  try {
    return { result: await pending, exit: 0, stderr: '' };
  } catch (error) {
    // Only an exit status counts; a spawn failure (ENOENT for a missing msb) is thrown.
    if (
      !Error.isError(error) ||
      !('code' in error) ||
      typeof error.code !== 'number' ||
      !('stdout' in error) ||
      !('stderr' in error)
    )
      throw error;
    return {
      result: parsed(String(error.stdout)),
      exit: error.code,
      stderr: String(error.stderr),
    };
  }
}

function parsed(stdout: string): ClaudeJson | undefined {
  try {
    return JSON.parse(stdout);
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

// The grader: Claude in a fresh microVM with no repo and no skill. It reads the
// run's answer and plan, marks each assertion PASS or FAIL with a quote as
// evidence, and is not told the arm. An earlier grade is kept as
// grading.v<n>.json. Writes <run>/grading.json. A failed run is not graded, and
// neither is a run whose grader failed with a claude result (a 429, say): each
// returns its reason. A grader VM that gives no claude result throws.
export async function gradeRun(options: {
  item: Case;
  out: string;
  model: string;
  effort: string;
}) {
  const { item, out } = options;
  const recorded: { failure?: string } = JSON.parse(
    await readFile(join(out, 'run.json'), 'utf8'),
  );
  if (recorded.failure !== undefined)
    return {
      ok: false as const,
      reason: `the run failed: ${recorded.failure}`,
    };
  const answer = parsed(
    await readFile(join(out, 'outputs/result.json'), 'utf8'),
  )?.result;
  const plans = await Promise.all(
    (await Array.fromAsync(glob(join(out, 'outputs/plans/*')))).map((plan) =>
      readFile(plan, 'utf8'),
    ),
  );
  const prompt = [
    'You grade the output of an AI agent that was asked to plan or answer a search-evaluation task.',
    `Task given to the agent: ${item.prompt}`,
    'Grade each assertion below as PASS or FAIL. Require concrete evidence for a PASS: quote the words of the output that show it. A label without substance is a FAIL. Judge only what the output says, not what the agent might have meant.',
    `Assertions:\n${item.assertions.map((assertion, i) => `${i + 1}. ${assertion}`).join('\n')}`,
    'Reply with JSON only, no prose: {"assertion_results": [{"text": "<assertion>", "passed": true|false, "evidence": "<quote or reason>"}]}',
    `=== AGENT ANSWER ===\n${answer ?? ''}`,
    `=== AGENT PLAN ===\n${plans.length === 0 ? '(no plan file)' : plans.join('\n\n')}`,
  ].join('\n\n');
  const grader = join(out, 'grader');
  await mkdir(grader, { recursive: true });
  const run = await settled(
    harness.sandboxed({
      readOnly: [],
      writable: grader,
      projects: join(grader, 'projects'),
      memory: '2G',
      args: ['--model', options.model, '--effort', options.effort],
      input: prompt,
      hosts: [],
    }),
  );
  if (run.result === undefined)
    throw new Error(
      `the grader of ${out} exited ${run.exit} with no claude result: ${run.stderr.trim()}`,
    );
  const failure = describeFailure(run);
  if (failure !== undefined)
    return { ok: false as const, reason: `the grader failed: ${failure}` };
  const text = run.result.result ?? '';
  let graded: Pick<Grading, 'assertion_results'>;
  try {
    graded = JSON.parse(
      text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1),
    );
  } catch (error) {
    // A grader that stops mid-reply (gate-3, 2026-12-17) fails its own job;
    // the other jobs go on, and the next start grades this one again.
    if (!(error instanceof SyntaxError)) throw error;
    await writeFile(join(grader, 'reply.txt'), text);
    return {
      ok: false as const,
      reason: `the grader's reply is not JSON (${error.message}); it is kept in ${join(grader, 'reply.txt')}`,
    };
  }
  if (!Array.isArray(graded.assertion_results)) {
    await writeFile(join(grader, 'reply.txt'), text);
    return {
      ok: false as const,
      reason: `the grader's reply has no assertion_results list; it is kept in ${join(grader, 'reply.txt')}`,
    };
  }
  const passed = graded.assertion_results.filter((r) => r.passed).length;
  const total = graded.assertion_results.length;
  const grading: Grading = {
    ...graded,
    summary: {
      passed,
      failed: total - passed,
      total,
      pass_rate: passed / total,
    },
  };
  await keepEarlier(join(out, 'grading.json'));
  await writeFile(join(out, 'grading.json'), JSON.stringify(grading, null, 1));
  return { ok: true as const, summary: grading.summary };
}

async function keepEarlier(file: string) {
  const versions = (
    await Array.fromAsync(
      glob(basename(file).replace(/\.json$/, '.v*.json'), {
        cwd: dirname(file),
      }),
    )
  ).length;
  try {
    await rename(file, file.replace(/\.json$/, `.v${versions + 1}.json`));
  } catch (error) {
    if (isNotFound(error)) return;
    throw error;
  }
}
