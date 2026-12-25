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
// - a VM's Claude goes through claude-pool like the host's sessions, so the pool
//   picks the subscription (Ezz 2026-12-17: "just use the pool"). The pool rotates
//   only a caller it knows as a member, by its bearer, and msb swaps secrets only
//   inside TLS, which the pool's plain HTTP lacks (probed 2026-12-04: 403 "Request
//   blocked by secret policy"), so the guest gets the host login's access token as
//   is, through `-e NAME` (msb copies the host's value; probed 2026-12-17 on msb
//   0.8.5), never in an argv;
// - msb domain rules match an HTTPS host only with --tls-intercept: without it
//   registry.npmjs.org resolved but the connection was reset (probed 2026-12-05);
// - a VM reaches a host server only by IP rule: under --net-default deny the rule
//   allow@host.microsandbox.internal:tcp:<port> got msb's 403 for plain HTTP, while
//   allow@172.16.0.5:tcp:<port> reached the host's 127.0.0.1 server and the internet
//   stayed blocked (msb 0.7.16, probed 2026-12-06). Each VM's gateway sits in its own
//   /30 (172.16.0.5 and 172.16.0.9 for two parallel VMs), and the name
//   host.microsandbox.internal resolves to the VM's own one (msb 0.8.5, probed
//   2026-12-17), so a guest names the host by that name and the rule is
//   172.16.0.0/12 on the one port. All three facts held on msb 0.8.7 (probed 2026-12-24).
// - up to msb 0.7.16, `ls -l` on a mounted folder said "Permission denied" for each entry
//   it listed, and a weak model took the repo for a locked one (#9985); 0.8.7 does not.
import { execFile } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { once } from 'node:events';
import { glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { TcpEndpoint } from '@zukhruf/net';
import { z } from 'zod';

export const hasText = (value: string | undefined): value is string =>
  value !== undefined && value !== '';

/** The two words every eval takes, `<step> <config.json>`; without both it prints the usage and exits with 2. */
export function commandLine(usage: string) {
  const {
    positionals: [step, configPath],
  } = parseArgs({ allowPositionals: true });
  if (!hasText(step) || !hasText(configPath)) {
    process.stderr.write(`usage: ${usage}\n`);
    process.exit(2);
  }
  return { step, configPath };
}

// A program's stdout, with `input` on its stdin. It rejects at a non-zero exit with
// execFile's error plus `stdout` and `stderr`, which the bare callback leaves out: the
// optimize evals read claude's own error from them, and a crash prints them.
function run(
  file: string,
  args: string[],
  input: string,
  options: { cwd?: string; env: NodeJS.ProcessEnv; timeout: number },
): Promise<string> {
  return new Promise((done, fail) => {
    const child = execFile(
      file,
      args,
      { ...options, maxBuffer: 256 << 20 },
      (error: Error | null, stdout, stderr) => {
        if (error === null) done(stdout);
        else fail(Object.assign(error, { stdout, stderr }));
      },
    );
    child.stdin?.end(input);
  });
}

const parseJson = <T>(
  text: string,
  schema: z.ZodType<T>,
  refusal: string,
): T => {
  try {
    return schema.parse(JSON.parse(text));
  } catch (error) {
    throw new Error(refusal, { cause: error });
  }
};

const resultFields = {
  session_id: z.string(),
  num_turns: z.number(),
  total_cost_usd: z.number(),
  is_error: z.boolean(),
};
// What `claude -p --output-format json` prints: SDKResultMessage of the Agent SDK (0.3.351).
// Only a success has a final reply, and structured_output with --json-schema.
export const runResult = z.discriminatedUnion('subtype', [
  z.looseObject({
    ...resultFields,
    subtype: z.literal('success'),
    result: z.string(),
    structured_output: z.unknown().optional(),
  }),
  z.looseObject({
    ...resultFields,
    subtype: z.enum([
      'error_during_execution',
      'error_max_turns',
      'error_max_budget_usd',
      'error_max_structured_output_retries',
    ]),
    errors: z.array(z.string()),
  }),
]);
export type RunResult = z.infer<typeof runResult>;

const parseResult = (stdout: string): RunResult =>
  parseJson(
    stdout,
    runResult,
    `claude gave no result: ${stdout.slice(0, 200)}`,
  );

// A line of a Claude Code transcript, the parts the evals read.
export const transcriptEntry = z.looseObject({
  type: z.unknown().optional(),
  cwd: z.string().optional(),
  attachment: z.unknown().optional(),
  message: z
    .looseObject({
      content: z
        .union([
          z.string(),
          z.array(
            z.looseObject({
              type: z.string(),
              text: z.string().optional(),
              name: z.string().optional(),
              input: z.record(z.string(), z.unknown()).optional(),
            }),
          ),
        ])
        .nullish(),
    })
    .nullish(),
});
const hookContext = z.looseObject({
  type: z.literal('hook_additional_context'),
});

/** out/judged/<n>.json, as judgeBlind writes it; `report` is the score of one report. */
export const judged = <Report extends z.ZodType>(report: Report) =>
  z.looseObject({
    X: z.string(),
    verdict: z.looseObject({
      winner: z.enum(['X', 'Y', 'tie']),
      reports: z.object({ X: report, Y: report }),
    }),
  });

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

export const readJson = async <T>(
  path: string,
  schema: z.ZodType<T>,
): Promise<T> =>
  parseJson(await readFile(path, 'utf8'), schema, `${path} is not valid`);

export const readJsonl = async <T>(
  path: string,
  schema: z.ZodType<T>,
): Promise<T[]> => {
  const text = await readFile(path, 'utf8');
  const lines = text.trim().split('\n');
  const first = text.trimEnd().split('\n').length - lines.length + 1;
  return lines.map((line, index) =>
    parseJson(line, schema, `${path}:${first + index} is not valid`),
  );
};

// The account pool Ezz's Claude Code uses (claude-pool): the user settings' env,
// which --setting-sources project drops, so the runs get it here.
const settings = await readJson(
  join(homedir(), '.claude/settings.json'),
  z.looseObject({ env: z.record(z.string(), z.unknown()).optional() }),
);
const pool = settings.env?.['ANTHROPIC_BASE_URL'];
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
): Promise<RunResult> {
  const stdout = await run(
    'claude',
    ['-p', ...args, '--output-format', 'json', '--'],
    input,
    { cwd, env, timeout: minutes * 60_000 },
  );
  return parseResult(stdout);
}

// The parts of tools/claude-pool that sandboxed() uses: its config file (the port it
// listens on, for a computer whose user settings name no pool) and its token store (the
// host's own Claude Code login, its `native` entry). They are loaded at run time, so this
// project takes no build reference on tools/claude-pool.
type ClaudePoolConfig = {
  configPath: () => string;
  readConfig: (path: string) => Promise<{ port: number }>;
};
type ClaudePoolTokenStore = {
  tokenStore: () => {
    read: (entry: { source: 'native' }) => Promise<{
      token: string;
      expiresAt: number;
    }>;
  };
};
const claudePool = <T>(file: string): Promise<T> =>
  import(pathToFileURL(join(repo, 'tools/claude-pool', file)).href);

// A run is killed after this long, so the login it starts with must outlast it.
const runMinutes = 45;

// A VM reaches only this computer, and the pool may run on another one (devbox since
// December 2026: the MacBook's runs then died with ECONNREFUSED, #9992). So each run
// listens on a free port here and passes every connection on to the pool of the user
// settings. A pool that is down fails the first dial, before the VM starts and not after
// the guest's 3 minutes of retries.
async function poolGateway() {
  const { configPath, readConfig } =
    await claudePool<ClaudePoolConfig>('config.ts');
  const address = new URL(
    typeof pool === 'string'
      ? pool
      : `http://127.0.0.1:${(await readConfig(configPath())).port}`,
  );
  const dial = () => connect(Number(address.port || 80), address.hostname);
  const probe = dial();
  await once(probe, 'connect');
  probe.destroy();
  return new TcpEndpoint().listen((guest) => {
    // A broken connection ends both sides, and the guest's Claude Code retries.
    pipeline(guest, dial(), guest, () => {});
  });
}

// The guest env and network of a run through claude-pool (see sandboxed()). The guest
// sends what the host's own sessions send: the host's Claude Code login as its bearer
// and Claude Code's x-claude-code-session-id. The pool knows that bearer as a member
// (its token, or its account's email), pins the session to an account and moves it
// when that account hits a limit; no account is named here.
async function pooled(hosts: string[], secrets: Secret[]) {
  const { tokenStore } =
    await claudePool<ClaudePoolTokenStore>('token-store.ts');
  const login = await tokenStore().read({ source: 'native' });
  // Checked before the VM starts, because a run is long and its guest cannot refresh
  // the login: an expired bearer gets a 401 from the pool mid-run.
  if (login.expiresAt < Date.now() + runMinutes * 60_000)
    throw new Error(
      `the host's Claude Code login expires at ${new Date(login.expiresAt).toISOString()}, within a run's ${runMinutes} minutes; run claude on the host to refresh it`,
    );
  const outside = [...hosts, ...secrets.map((secret) => secret.host)];
  const gateway = await poolGateway();
  const { port } = gateway.address;
  return {
    gateway,
    guest: {
      ANTHROPIC_BASE_URL: `http://host.microsandbox.internal:${port}`,
    },
    inherited: ['CLAUDE_CODE_OAUTH_TOKEN'],
    network: [
      '--net-rule',
      `allow@172.16.0.0/12:tcp:${port}`,
      '--net-rule',
      'allow@dns',
      ...outside.flatMap((host) => ['--net-rule', `allow@${host}:tcp:443`]),
      ...(outside.length > 0 ? ['--tls-intercept'] : []),
      ...secrets.flatMap((secret) => [
        '--secret',
        `${secret.name}@${secret.host}`,
      ]),
    ],
    host: {
      ...process.env,
      ...Object.fromEntries(
        secrets.map((secret) => [secret.name, secret.value]),
      ),
      CLAUDE_CODE_OAUTH_TOKEN: login.token,
    },
  };
}

// One `claude -p` run in a fresh microsandbox microVM (claude-clean image): an
// empty home, so no CLAUDE.md, memory, settings or skills reach the agent;
// `readOnly` folders mounted at their host paths, so citations resolve on the
// host; `writable` mounted at its host path as the start folder; the guest's
// ~/.claude/projects mounted out to `projects` for the transcripts. Claude goes
// through claude-pool, signed in as the host's own Claude Code login (pooled());
// network is denied except the run's own gateway to the pool (poolGateway()) and `hosts`.
// A run that installs or tests in the guest (the implementer eval) passes `wrapper`, a
// guest program handed the `claude -p …` command as its arguments, whose stdout must be
// claude's alone; `env` for its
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
        hosts: string[];
        secrets?: Secret[];
        endpoint?: never;
      }
    | {
        endpoint: Endpoint;
        hosts?: never;
        secrets?: never;
      }
  ),
): Promise<RunResult> {
  await mkdir(options.projects, { recursive: true });
  const signIn = options.endpoint
    ? local(options.endpoint)
    : await pooled(options.hosts, options.secrets ?? []);
  await using _gateway = signIn.gateway;
  const stdout = await run(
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
      ...signIn.inherited.flatMap((key) => ['-e', key]),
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
    options.input,
    { env: signIn.host, timeout: 45 * 60_000 },
  );
  return parseResult(stdout);
}

// The guest env and network of a run against a host model server (see sandboxed()).
function local({ baseUrl, model }: Endpoint) {
  const url = new URL(baseUrl);
  return {
    gateway: undefined,
    guest: {
      ANTHROPIC_BASE_URL: baseUrl,
      ANTHROPIC_API_KEY: 'local',
      ANTHROPIC_DEFAULT_OPUS_MODEL: model,
      ANTHROPIC_DEFAULT_SONNET_MODEL: model,
      ANTHROPIC_DEFAULT_HAIKU_MODEL: model,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    },
    inherited: [],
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
      const entry: unknown = JSON.parse(line);
      const { type, attachment, message } = z
        .looseObject({
          type: z.unknown().optional(),
          attachment: z.unknown().optional(),
          message: z.unknown().optional(),
        })
        .parse(entry);
      if (type !== 'user' && !hookContext.safeParse(attachment).success)
        continue;
      const text = JSON.stringify(message ?? attachment ?? entry);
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
  record: z.ZodType<Run>;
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
          const record = await readJson(
            join(options.out, 'runs', `${item.n}-${arm.name}.json`),
            options.record,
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
            verdict:
              result.subtype === 'success'
                ? result.structured_output
                : undefined,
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
