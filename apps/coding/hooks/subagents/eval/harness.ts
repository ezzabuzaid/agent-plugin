// The harness of the named-agent evals (run.ts, review.ts and implement.ts):
// the claude-pool env, the isolation flags, the local and microVM runs of
// `claude -p`, the hook refusals from the subagent transcripts, the resumable
// worker queue and the blind X/Y judge loop. Each eval keeps its own arms,
// prompts, judge schema, report lookup and table. Extracted at strike 3: see
// copied-from-run.md.
//
// What the runs taught (study research/researcher-agent-eval-2026-12.md,
// research/implementer-eval/README.md and the memory reference_headless_eval_isolation):
// - `--setting-sources project` keeps Ezz's user hooks out but also drops the
//   user settings' env, so ANTHROPIC_BASE_URL (claude-pool) is forwarded here;
// - plain Bash plus git-write deny rules: a per-command allow-list refused
//   compound commands, and block-git-mutation lets a commit with paths through;
// - headless dontAsk refuses every write outside the start folder (Write and Bash
//   redirects alike) and Write anywhere under ~/.claude, even in the start folder
//   with Write allowed (probe 2026-12-03), so a run that writes a report starts in
//   the report's folder, outside ~/.claude and any repo;
// - one stop feedback lands as three transcript entries; only the hook's context
//   attachment and refused tool results count as refusals;
// - the prompt goes on stdin: as an argument in a microVM its `---` lines made
//   the CLI drop it (2026-12-04 dry run: "no stdin data received");
// - the claude-pool proxy cannot serve a microVM: it rotates only for a member's
//   real token, and msb swaps secrets only inside TLS, which the proxy's plain
//   HTTP lacks (probed 2026-12-04: 403 "Request blocked by secret policy"), so a
//   VM signs in with one pool account's token (claude-pool's store) through msb --secret;
// - msb domain rules match an HTTPS host only with --tls-intercept: without it
//   registry.npmjs.org resolved but the connection was reset (probed 2026-12-05);
// - a VM reaches a host model server only by IP: under --net-default deny the rule
//   allow@host.microsandbox.internal:tcp:<port> got msb's 403 for plain HTTP, while
//   allow@172.16.0.5:tcp:<port> reached the host's 127.0.0.1 server and the internet
//   stayed blocked (msb 0.7.16, probed 2026-12-06). The gateway is 172.16.0.5 in a
//   172.16.0.4/30 and parallel VMs may get other /30s, so the rule is 172.16.0.0/12
//   on that one port.
import { execFile } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

export type RunResult = {
  result: string;
  session_id: string;
  num_turns: number;
  total_cost_usd: number;
  is_error: boolean;
};

export const exists = async (path: string) => {
  try {
    await readFile(path);
    return true;
  } catch (error) {
    if (Error.isError(error) && 'code' in error && error.code === 'ENOENT')
      return false;
    throw error;
  }
};

export const readJsonl = async <T>(path: string): Promise<T[]> =>
  (await readFile(path, 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));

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

const repo = resolve(import.meta.dirname, '../../../../..');

// The flags of a local run: no user settings, the block-git-mutation hook, no MCP
// server but the ones a run names, dontAsk with Read, Grep, Glob and Bash plus
// `allowed`, and git writes denied.
export const isolation = (allowed: string[]) => [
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
              command: `node ${join(repo, 'apps/coding/hooks/shell-guard/bundle/block-git-mutation.mjs')}`,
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

// One local `claude -p` run through claude-pool, the prompt on stdin.
export async function claude(
  args: string[],
  cwd: string,
  input: string,
  minutes: number,
): Promise<RunResult & { structured_output?: unknown }> {
  const pending = run(
    'claude',
    ['-p', ...args, '--output-format', 'json', '--'],
    {
      cwd,
      env,
      maxBuffer: 256 << 20,
      timeout: minutes * 60_000,
    },
  );
  pending.child.stdin?.end(input);
  return JSON.parse((await pending).stdout);
}

// The part of tools/claude-pool/token-store.ts that poolToken uses. It is loaded at run time, as
// run-case.sh does, so this project takes no build reference on tools/claude-pool.
type ClaudePoolTokenStore = {
  tokenStore(): { read(entry: unknown): Promise<{ token: string }> };
};

// The claude-pool account a microVM signs in with, and its OAuth token from claude-pool's own
// store (the OS keyring, through @zukhruf/keyring).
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
  const { tokenStore }: ClaudePoolTokenStore = await import(
    pathToFileURL(join(repo, 'tools/claude-pool/token-store.ts')).href
  );
  return (await tokenStore().read(entry)).token;
}

// One `claude -p` run in a fresh microsandbox microVM (claude-clean image): an
// empty home, so no CLAUDE.md, memory, settings or skills reach the agent;
// `readOnly` folders mounted at their host paths, so citations resolve on the
// host; `writable` mounted at its host path as the start folder; the guest's
// ~/.claude/projects mounted out to `projects` for the transcripts. Network is
// denied except api.anthropic.com and `hosts`. The guest sees a placeholder
// token; msb swaps the pool account's real one into requests to
// api.anthropic.com only. A run that installs or tests in the guest (the
// implementer eval) passes `wrapper`, a guest program handed the `claude -p …`
// command as its arguments, whose stdout must be claude's alone; `env` for its
// parameters; `owned` for private volumes removed with the VM (`/work:kind=disk,size=8G`);
// and `memory` past the 3G default.
// A run that must not see host paths (the optimize skill's evals) passes `mounts`,
// folders at a guest path of their own (a skill at /root/.claude/skills/<name>, a
// case's data at /data, the plan folder out), `workdir` for a guest start folder
// other than `writable`, and `secrets` for keyed APIs past Anthropic's: each host is
// allowed and msb swaps the key into requests to that host only.
// A run with `endpoint` talks to a local Anthropic-compatible model server on the
// host instead: no account, token, TLS interception or Anthropic host; the network
// allows the server's port on the VM gateway and DNS only, and every model alias
// (the agent files say `model: opus`) resolves to `endpoint.model`.
export type Endpoint = { baseUrl: string; model: string };
export type Mount = { host: string; guest: string; readOnly: boolean };
export type Secret = { name: string; host: string; value: string };
export async function sandboxed(
  options: {
    readOnly: string[];
    writable: string;
    projects: string;
    args: string[];
    input: string;
    wrapper?: string[];
    env?: Record<string, string>;
    owned?: string[];
    memory?: string;
    mounts?: Mount[];
    workdir?: string;
  } & (
    | {
        account: string;
        hosts: string[];
        secrets?: Secret[];
        endpoint?: never;
      }
    | {
        endpoint: Endpoint;
        account?: never;
        hosts?: never;
        secrets?: never;
      }
  ),
): Promise<RunResult> {
  await mkdir(options.projects, { recursive: true });
  const secrets = options.secrets ?? [];
  const signIn = options.endpoint
    ? local(options.endpoint)
    : {
        guest: {},
        network: [
          ...[
            'api.anthropic.com',
            ...options.hosts,
            ...secrets.map((secret) => secret.host),
          ].flatMap((host) => ['--net-rule', `allow@${host}:tcp:443`]),
          '--tls-intercept',
          ...[
            'CLAUDE_CODE_OAUTH_TOKEN@api.anthropic.com',
            ...secrets.map((secret) => `${secret.name}@${secret.host}`),
          ].flatMap((secret) => ['--secret', secret]),
        ],
        host: {
          ...process.env,
          ...Object.fromEntries(
            secrets.map((secret) => [secret.name, secret.value]),
          ),
          CLAUDE_CODE_OAUTH_TOKEN: await poolToken(options.account),
        },
      };
  const pending = run(
    'msb',
    [
      'run',
      'claude-clean:2.1.333-git',
      '-m',
      options.memory ?? '3G',
      '-c',
      '2',
      ...options.readOnly.flatMap((path) => ['-v', `${path}:${path}:ro`]),
      ...(options.owned ?? []).flatMap((spec) => ['--mount-owned', spec]),
      ...Object.entries({ ...options.env, ...signIn.guest }).flatMap(
        ([key, value]) => ['-e', `${key}=${value}`],
      ),
      '-v',
      `${options.writable}:${options.writable}`,
      '-v',
      `${options.projects}:/root/.claude/projects`,
      ...(options.mounts ?? []).flatMap((mount) => [
        '-v',
        `${mount.host}:${mount.guest}${mount.readOnly ? ':ro' : ''}`,
      ]),
      '-w',
      options.workdir ?? options.writable,
      '--net-default',
      'deny',
      ...signIn.network,
      '--max-duration',
      '40m',
      '--',
      ...(options.wrapper ?? []),
      'claude',
      '-p',
      ...options.args,
      '--output-format',
      'json',
      '--',
    ],
    {
      env: signIn.host,
      maxBuffer: 256 << 20,
      timeout: 45 * 60_000,
    },
  );
  pending.child.stdin?.end(options.input);
  return JSON.parse((await pending).stdout);
}

// The guest env and network of a run against a host model server (see sandboxed()).
function local({ baseUrl, model }: Endpoint) {
  const url = new URL(baseUrl);
  return {
    guest: {
      ANTHROPIC_BASE_URL: baseUrl,
      ANTHROPIC_API_KEY: 'local',
      ANTHROPIC_DEFAULT_OPUS_MODEL: model,
      ANTHROPIC_DEFAULT_SONNET_MODEL: model,
      ANTHROPIC_DEFAULT_HAIKU_MODEL: model,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    },
    network: [
      '--net-rule',
      `allow@172.16.0.0/12:tcp:${url.port || (url.protocol === 'https:' ? '443' : '80')}`,
      '--net-rule',
      'allow@dns',
    ],
    host: process.env,
  };
}

// A named agent's hook refusals, from the run's subagent transcripts: a refused
// write or hand-back (a tool_result in a user entry) and stop feedback (its
// hook_additional_context attachment; the hook_success attachment and the request
// blob repeat the same feedback). `refusal` matches the agent hook's own texts.
export async function refusalsOf(
  sessionId: string,
  refusal: RegExp,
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
      if (refusal.test(text)) found.push(text.slice(0, 600));
    }
  }
  return found;
}

// `workers` workers share one queue of jobs; a job whose file the out folder
// already holds is skipped, so a stopped step resumes.
export async function resumable<Job extends { file: string }>(
  jobs: Job[],
  workers: number,
  work: (job: Job) => Promise<void>,
) {
  const queue = jobs.values();
  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (const job of queue) if (!(await exists(job.file))) await work(job);
    }),
  );
}

// The blind judge: per case, the two arms' reports (their slugs masked) go to an
// Opus judge as X and Y in a random order, and out/judged/<n>.json records which
// arm was which, the verdict and its cost. `report` is the schema of one report's
// score; the verdict adds the winner and why.
export async function judgeBlind<
  Case extends { n: number; kind: string },
  Run extends { arm: string; slug: string },
>(options: {
  cases: Case[];
  out: string;
  arms: { name: string }[];
  reportOf: (run: Run) => Promise<string>;
  system: string;
  report: object;
  allowed: string[];
  minutes: number;
  cwd: (item: Case) => string;
  prompt: (item: Case, X: string, Y: string) => string;
}) {
  const schema = {
    type: 'object',
    required: ['reports', 'winner', 'why'],
    properties: {
      reports: {
        type: 'object',
        required: ['X', 'Y'],
        properties: { X: options.report, Y: options.report },
      },
      winner: { type: 'string', enum: ['X', 'Y', 'tie'] },
      why: { type: 'string' },
    },
  };
  await resumable(
    options.cases.map((item) => ({
      item,
      file: join(options.out, 'judged', `${item.n}.json`),
    })),
    2,
    async ({ item, file }) => {
      const arms = await Promise.all(
        options.arms.map(async (arm) => {
          const record: Run = JSON.parse(
            await readFile(
              join(options.out, 'runs', `${item.n}-${arm.name}.json`),
              'utf8',
            ),
          );
          return {
            arm: record.arm,
            report: (await options.reportOf(record)).replaceAll(
              record.slug,
              'REPORT',
            ),
          };
        }),
      );
      const [X, Y] =
        randomInt(2) === 1 ? [arms[1], arms[0]] : [arms[0], arms[1]];
      if (!X || !Y) throw new Error(`case ${item.n} lacks a run of each arm`);
      const result = await claude(
        [
          '--model',
          'opus',
          '--effort',
          'high',
          ...isolation(options.allowed),
          '--system-prompt',
          options.system,
          '--json-schema',
          JSON.stringify(schema),
        ],
        options.cwd(item),
        options.prompt(item, X.report, Y.report),
        options.minutes,
      );
      await writeFile(
        file,
        JSON.stringify(
          {
            n: item.n,
            kind: item.kind,
            X: X.arm,
            Y: Y.arm,
            verdict: result.structured_output,
            cost: result.total_cost_usd,
          },
          null,
          2,
        ),
      );
      process.stderr.write(`judged ${item.n}\n`);
    },
  );
}
