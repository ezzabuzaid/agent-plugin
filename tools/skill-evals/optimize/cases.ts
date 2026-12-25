// What run.ts, grade.ts and report.ts share: the cases of evals.json, the arms,
// the folders of a run, and the microVM run and grade of one case through
// sandboxed() of the named-agent evals' harness.
import { glob, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';

import evals from './evals.json' with { type: 'json' };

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

// The part of apps/coding/hooks/subagents/eval/harness.ts that these evals use. It is
// loaded at run time, as harness.ts loads claude-pool's config and token store, so this project
// takes no build reference on coding-subagents. The schema of claude's result stays there:
// here the result is unknown, and field() reads the parts that these evals record.
type Harness = {
  hasText(value: string | undefined): value is string;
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
  }): Promise<unknown>;
  resumable<Job extends { file: string }>(
    jobs: Job[],
    workers: number,
    work: (job: Job) => Promise<void>,
  ): Promise<void>;
};

// This folder is tools/skill-evals/optimize; the paths below are named from the repo root.
const repoRoot = resolve(import.meta.dirname, '../../..');

const loaded = <Module>(file: string): Promise<Module> =>
  import(pathToFileURL(join(repoRoot, file)).href);

export const harness: Harness = await loaded(
  'apps/coding/hooks/subagents/eval/harness.ts',
);

const skill = join(repoRoot, 'apps/coding/skills/optimize');
// Run output and client fixtures stay outside the repo: agent-plugin is public.
export const workspace = join(homedir(), '.claude/skill-workspaces/optimize');
export const fixtures = join(workspace, 'fixtures');

export const isNotFound = (error: unknown) =>
  Error.isError(error) && 'code' in error && error.code === 'ENOENT';

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;

/** A field of parsed JSON, undefined when the JSON has none. */
export const field = (json: unknown, name: string): unknown =>
  isRecord(json) ? json[name] : undefined;

/** A field as a message shows it: text as it is, any other value as JSON. */
export const shown = (value: unknown): string =>
  typeof value === 'string' ? value : JSON.stringify(value);

/** Claude's final reply; an error result has none. */
function reply(result: unknown): string {
  const text = field(result, 'result');
  return typeof text === 'string' ? text : '';
}

const home = (path: string) => path.replace(/^~(?=\/)/, homedir());

export const cases: Case[] = evals.evals;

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
  if (folder === undefined)
    throw new Error(
      `arm ${spec}: name optimize, baseline:<skill folder> or none`,
    );
  const name = /^name:\s*(\S+)\s*$/m.exec(
    await readFile(join(folder, 'SKILL.md'), 'utf8'),
  )?.[1];
  if (name === undefined) throw new Error(`${folder}/SKILL.md names no skill`);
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
  if (!harness.hasText(openaiKey))
    throw new Error(`${options.openaiEnv} has no OPENAI_API_KEY`);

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
  const usage = field(result, 'usage');
  const tokens = (name: string) => {
    const count = field(usage, name);
    return typeof count === 'number' ? count : 0;
  };
  await writeFile(
    join(out, 'timing.json'),
    JSON.stringify(
      {
        total_tokens:
          tokens('input_tokens') +
          tokens('output_tokens') +
          tokens('cache_read_input_tokens') +
          tokens('cache_creation_input_tokens'),
        duration_ms: field(result, 'duration_ms'),
        num_turns: field(result, 'num_turns'),
        cost_usd: field(result, 'total_cost_usd'),
        models: Object.keys(field(result, 'modelUsage') ?? {}),
        is_error: field(result, 'is_error'),
      },
      null,
      1,
    ),
  );
  return failure === undefined
    ? { ok: true as const }
    : { ok: false as const, reason: failure };
}

/** `result` is claude's JSON as it was printed, or undefined when its output is no JSON. */
type Settled = { result: unknown; exit: number; stderr: string };

// Why a run failed: claude's own error (`is_error`, such as "api_error 429
// usage_limit_reached: You've hit your weekly limit"), else a VM that exited
// non-zero; undefined for a run that answered.
function describeFailure(run: Settled): string | undefined {
  if (field(run.result, 'is_error') === true) {
    const kind = ['terminal_reason', 'api_error_status', 'api_error']
      .map((name) => field(run.result, name))
      .filter((part) => part !== undefined)
      .map((part) => shown(part ?? ''))
      .join(' ');
    return `${kind || 'error'}: ${reply(run.result)}`;
  }
  if (run.exit !== 0)
    return `msb exited ${run.exit}: ${run.stderr.trim().split('\n').at(-1) ?? ''}`;
  return undefined;
}

// A run whose VM exits non-zero still has claude's JSON (or none) on stdout,
// which execFile's error carries with the exit code.
async function settled(pending: Promise<unknown>): Promise<Settled> {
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

function parsed(stdout: string): unknown {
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
  const recorded: unknown = JSON.parse(
    await readFile(join(out, 'run.json'), 'utf8'),
  );
  const failed = field(recorded, 'failure');
  if (failed !== undefined)
    return {
      ok: false as const,
      reason: `the run failed: ${shown(failed)}`,
    };
  const answer = reply(
    parsed(await readFile(join(out, 'outputs/result.json'), 'utf8')),
  );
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
    `=== AGENT ANSWER ===\n${answer}`,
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
  const text = reply(run.result);
  let graded: unknown;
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
  const results = field(graded, 'assertion_results');
  if (!isRecord(graded) || !Array.isArray(results)) {
    await writeFile(join(grader, 'reply.txt'), text);
    return {
      ok: false as const,
      reason: `the grader's reply has no assertion_results list; it is kept in ${join(grader, 'reply.txt')}`,
    };
  }
  const passed = results.filter((one) => Boolean(field(one, 'passed'))).length;
  const total = results.length;
  const summary = {
    passed,
    failed: total - passed,
    total,
    pass_rate: passed / total,
  };
  await keepEarlier(join(out, 'grading.json'));
  await writeFile(
    join(out, 'grading.json'),
    JSON.stringify({ ...graded, summary }, null, 1),
  );
  return { ok: true as const, summary };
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
