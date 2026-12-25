import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { hash, randomUUID } from 'node:crypto';
import {
  access,
  chmod,
  mkdir,
  readFile,
  readdir,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';
import { Command } from '@zukhruf/process';

// The runner's environment under a temporary HOME, without CLAUDE_CONFIG_DIR, so a run inside a
// claude-pool session reads the temporary HOME's Claude folder, not the session's.
function sealedEnv(home: string): NodeJS.ProcessEnv {
  return {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([name]) => name !== 'CLAUDE_CONFIG_DIR',
      ),
    ),
    HOME: home,
  };
}

// Git reads no config file of the user or the machine, so a hook or a signing key named there
// cannot act on a fixture repository. The user's ignore and attributes files are found through
// XDG_CONFIG_HOME, also when GIT_CONFIG_GLOBAL is set.
const NO_USER_GIT_CONFIG = {
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  XDG_CONFIG_HOME: '/dev/null',
};

const MAIN = join(import.meta.dirname, '../src/main.ts');

/** What a caller of the program sees when it ends. */
interface Ended {
  readonly exitCode: number | undefined;
  readonly stdout: string;
  readonly stderr: string;
}

/** The update-docs program, run in the folder for the user of the home. */
function updateDocs(cwd: string, home: string) {
  const run = async (argv: readonly string[]): Promise<Ended> => {
    const { exitCode, stdout, stderr } = await new Command(
      process.execPath,
      [MAIN, ...argv],
      {
        env: {
          ...sealedEnv(home),
          ...NO_USER_GIT_CONFIG,
          // With both set, Node prints a warning before the program's own stderr.
          NO_COLOR: undefined,
          FORCE_COLOR: undefined,
        },
        clock: globalThis,
        cwd,
      },
    ).run();
    return { exitCode, stdout, stderr };
  };
  return {
    run,
    /** A run that must succeed. */
    ok: async (argv: readonly string[]): Promise<Ended> => {
      const ended = await run(argv);
      assert.equal(ended.exitCode, 0, `${argv.join(' ')}: ${ended.stderr}`);
      return ended;
    },
  };
}

/** Asserts that the program refused, with a reason that starts so. */
function assertRefused({ exitCode, stdout, stderr }: Ended, reason: string) {
  assert.equal(exitCode, 2, stderr);
  assert.equal(stdout, '');
  assert.equal(stderr.slice(0, reason.length), reason);
}

async function write(root: string, files: Record<string, string>) {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
}

function git(directory: string, args: readonly string[], date?: string) {
  const { status, stdout, stderr } = spawnSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args],
    {
      cwd: directory,
      encoding: 'utf8',
      env: {
        ...process.env,
        ...NO_USER_GIT_CONFIG,
        ...(date !== undefined && {
          GIT_AUTHOR_DATE: date,
          GIT_COMMITTER_DATE: date,
        }),
      },
    },
  );
  assert.equal(status, 0, stderr);
  return stdout.trim();
}

/** Commits the files at the date, and returns the commit's sha. */
async function commit(
  directory: string,
  files: Record<string, string>,
  subject: string,
  date: string,
) {
  await write(directory, files);
  git(directory, ['add', '.']);
  git(directory, ['commit', '-q', '-m', subject], date);
  return git(directory, ['rev-parse', 'HEAD']);
}

const LEDGER_REASON =
  'it is a copy ledger, which copy-check owns: edit it by hand and run copy-check';

const REPO_CONFIG = {
  guide: 'docs/writing-package-docs.md',
  map: 'CONTEXT-MAP.md',
  refuse: [{ glob: '**/docs/copied-*.md', reason: LEDGER_REASON }],
};

/** A workspace with the pool library and the repo's config, committed once. */
async function workspace(root: string) {
  git(root, ['init', '-q']);
  return commit(
    root,
    {
      'packages/pool/project.json': JSON.stringify({
        name: 'pool',
        projectType: 'library',
      }),
      'packages/pool/package.json': JSON.stringify({ name: '@zukhruf/pool' }),
      'packages/pool/src/index.ts': 'export const pool = 1;\n',
      '.claude/update-docs.json': JSON.stringify(REPO_CONFIG),
    },
    'feat(pool): the first pool',
    '2026-01-01T00:00:00Z',
  );
}

/** Transcript lines in the shape Claude Code writes them. */
function session(cwd: string) {
  const sessionId = randomUUID();
  const common = (timestamp: string) => ({
    parentUuid: null,
    isSidechain: false,
    uuid: randomUUID(),
    timestamp,
    userType: 'external',
    entrypoint: 'cli',
    cwd,
    sessionId,
    version: '2.1.150',
    gitBranch: 'main',
  });
  return {
    mode: () =>
      JSON.stringify({
        type: 'permission-mode',
        permissionMode: 'auto',
        sessionId,
      }),
    prompt: (timestamp: string, content: string) =>
      JSON.stringify({
        ...common(timestamp),
        type: 'user',
        origin: { kind: 'human' },
        promptSource: 'typed',
        message: { role: 'user', content },
      }),
    // A prompt typed while the agent works, as Claude Code 2.1.332 writes it.
    queued: (timestamp: string, prompt: string) =>
      JSON.stringify({
        ...common(timestamp),
        type: 'attachment',
        attachment: {
          type: 'queued_command',
          prompt,
          commandMode: 'prompt',
          origin: { kind: 'human' },
          timestamp,
          humanTurn: true,
        },
      }),
    notification: (timestamp: string, content: string) =>
      JSON.stringify({
        ...common(timestamp),
        type: 'user',
        origin: { kind: 'task-notification', producer: 'session-task' },
        promptSource: 'system',
        message: { role: 'user', content },
      }),
    toolUse: (timestamp: string, input: Record<string, string>) =>
      JSON.stringify({
        ...common(timestamp),
        type: 'assistant',
        message: {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 'toolu_1', name: 'Bash', input }],
        },
      }),
    text: (timestamp: string, text: string) =>
      JSON.stringify({
        ...common(timestamp),
        type: 'assistant',
        message: { role: 'assistant', content: [{ type: 'text', text }] },
      }),
    toolResult: (timestamp: string, content: string) =>
      JSON.stringify({
        ...common(timestamp),
        type: 'user',
        message: {
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content }],
        },
      }),
    attachment: (timestamp: string, content: string) =>
      JSON.stringify({
        ...common(timestamp),
        type: 'attachment',
        attachment: { type: 'file', filename: 'README.md', content },
      }),
  };
}

async function transcript(home: string, folder: string, lines: string[]) {
  const path = join('.claude', 'projects', folder, `${randomUUID()}.jsonl`);
  await write(home, { [path]: `${lines.join('\n')}\n` });
  return join(home, path);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** The JSON object that a tool printed, or a line of a transcript holds. */
function parsed(text: string): Record<string, unknown> {
  const value: unknown = JSON.parse(text);
  assert.ok(isObject(value), text);
  return value;
}

function records(stdout: string): Record<string, unknown>[] {
  return stdout.split('\n').filter(Boolean).map(parsed);
}

/**
 * A workspace a docs commit can land in: the pool and lease packages, their
 * docs, and a committer identity in the repo's config.
 */
async function docsWorkspace(root: string) {
  await workspace(root);
  git(root, ['config', 'user.name', 't']);
  git(root, ['config', 'user.email', 't@example.com']);
  await commit(
    root,
    {
      'packages/lease/project.json': JSON.stringify({
        name: 'lease',
        projectType: 'library',
      }),
      'packages/lease/package.json': JSON.stringify({ name: '@zukhruf/lease' }),
      'packages/pool/README.md': '# pool\n',
      'packages/pool/docs/old.md': '# old\n',
      'packages/pool/docs/copied-from-lease.md': '# Copied from lease\n',
      'docs/copied-code.md': '# Copied code\n',
      'CONTEXT-MAP.md': '# Context map\n',
    },
    'chore: docs workspace',
    '2026-01-02T00:00:00Z',
  );
}

/** The folder of the repo's ledger, claims and run reports, as repo prints it. */
async function state(tool: ReturnType<typeof updateDocs>): Promise<string> {
  const { stdout } = await tool.ok(['repo']);
  return String(parsed(stdout)['state']);
}

function sha256(text: string): string {
  return hash('sha256', text);
}

function head(root: string): string {
  return git(root, ['rev-parse', 'HEAD']);
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (Error.isError(error) && 'code' in error && error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

test('finish rejects a report with an empty title, names the field, and leaves the ledger as it was', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await workspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await write(home.path, {
    'good.json': JSON.stringify({
      committed: [],
      queued: [],
      blocked: [],
      open: [
        { title: 'Document campaigns', target: 'packages/pool/README.md' },
      ],
    }),
    'bad.json': JSON.stringify({
      committed: [],
      queued: [],
      blocked: [],
      open: [{ title: ' ', target: 'packages/pool/README.md' }],
    }),
  });
  await tool.ok([
    'finish',
    'pool',
    '--started',
    '2026-06-01T00:00:00Z',
    '--report',
    join(home.path, 'good.json'),
  ]);
  const ledger = join(await state(tool), 'ledger.json');
  const before = await readFile(ledger, 'utf8');

  // Act
  const rejected = await tool.run([
    'finish',
    'pool',
    '--started',
    '2026-07-01T00:00:00Z',
    '--report',
    join(home.path, 'bad.json'),
  ]);

  // Assert
  assertRefused(
    rejected,
    `The report ${join(home.path, 'bad.json')} is invalid at open[0].title: `,
  );
  assert.equal(await readFile(ledger, 'utf8'), before);
});

test('finish rejects a report with an unknown key and a wrong type, each by its field path', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await workspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await write(home.path, {
    'extra.json': JSON.stringify({
      committed: [],
      queued: [],
      blocked: [{ title: 'x', target: 'y', reason: 'z', severity: 1 }],
      open: [],
    }),
    'type.json': JSON.stringify({
      committed: [],
      queued: [],
      blocked: [],
      open: [{ title: 7, target: 'packages/pool/README.md' }],
    }),
  });
  const finish = (report: string) =>
    tool.run([
      'finish',
      'pool',
      '--started',
      '2026-06-01T00:00:00Z',
      '--report',
      join(home.path, report),
    ]);

  // Act
  const extra = await finish('extra.json');
  const type = await finish('type.json');

  // Assert
  assertRefused(
    extra,
    `The report ${join(home.path, 'extra.json')} is invalid at blocked[0].severity: `,
  );
  assertRefused(
    type,
    `The report ${join(home.path, 'type.json')} is invalid at open[0].title: `,
  );
  await assert.rejects(readFile(join(await state(tool), 'ledger.json')), {
    code: 'ENOENT',
  });
});

test('a transcript bundle keeps the prompt, tool input and assistant text that name the package, and drops echoes, task notifications and tool runs', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await using app = await new TemporaryFiles().directory('update-docs-app-');
  await workspace(repo.path);
  const work = session(app.path);
  await transcript(home.path, '-work', [
    work.mode(),
    work.prompt('2026-03-01T10:00:00Z', 'why does @zukhruf/pool drop a job?'),
    work.toolUse('2026-03-01T10:00:01Z', {
      command: 'cat packages/pool/src/index.ts',
    }),
    work.toolResult(
      '2026-03-01T10:00:02Z',
      'export const pool = 1; // packages/pool/',
    ),
    work.attachment('2026-03-01T10:00:03Z', '# @zukhruf/pool'),
    work.notification(
      '2026-03-01T10:00:03Z',
      '<task-notification>\n<summary>tests of @zukhruf/pool passed</summary>\n</task-notification>',
    ),
    work.text('2026-03-01T10:00:04Z', 'The @zukhruf/pool owner settles jobs.'),
    work.prompt('2026-03-01T10:00:05Z', 'and the lease package?'),
  ]);
  const run = session(repo.path);
  await transcript(home.path, '-work', [
    run.prompt(
      '2026-03-02T10:00:00Z',
      '<command-message>update-docs</command-message>\n<command-name>/update-docs</command-name>\n<command-args>pool</command-args>',
    ),
    run.prompt('2026-03-02T10:00:01Z', 'update @zukhruf/pool docs'),
  ]);
  const hook = session(join(home.path, '.claude', 'hooks'));
  await transcript(home.path, '-hooks', [
    hook.prompt('2026-03-03T10:00:00Z', 'judge @zukhruf/pool'),
  ]);
  const tool = updateDocs(repo.path, home.path);

  // Act
  const { stdout } = await tool.ok(['evidence', 'pool']);

  // Assert
  const found = records(stdout).filter(({ source }) => source === 'transcript');
  assert.deepEqual(
    found.map(({ kind, text }) => ({ kind, text })),
    [
      { kind: 'prompt', text: 'why does @zukhruf/pool drop a job?' },
      { kind: 'assistant-text', text: 'The @zukhruf/pool owner settles jobs.' },
      {
        kind: 'tool-input',
        text: JSON.stringify({ command: 'cat packages/pool/src/index.ts' }),
      },
    ],
  );
  const [file = '', uuid] = String(found[0]?.ref).split('#');
  assert.match(file, /^-work\/[\da-f-]+\.jsonl$/);
  const cited = records(
    await readFile(join(home.path, '.claude', 'projects', file), 'utf8'),
  ).find((entry) => entry['uuid'] === uuid);
  assert.deepEqual(cited?.['message'], {
    role: 'user',
    content: 'why does @zukhruf/pool drop a job?',
  });
  assert.equal(found[0]?.cwd, app.path);
});

test('a prompt the user typed while the agent worked, naming the package, is a prompt record', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await using app = await new TemporaryFiles().directory('update-docs-app-');
  await workspace(repo.path);
  const work = session(app.path);
  await transcript(home.path, '-work', [
    work.prompt('2026-03-01T10:00:00Z', 'fix the build'),
    work.toolUse('2026-03-01T10:00:01Z', { command: 'npm test' }),
    work.toolResult('2026-03-01T10:00:02Z', 'ok'),
    work.queued(
      '2026-03-01T10:00:03Z',
      'side note: does @zukhruf/pool retry a job?',
    ),
  ]);
  const tool = updateDocs(repo.path, home.path);

  // Act
  const { stdout } = await tool.ok(['evidence', 'pool']);

  // Assert
  assert.deepEqual(
    records(stdout)
      .filter(({ source }) => source === 'transcript')
      .map(({ kind, text }) => ({ kind, text })),
    [{ kind: 'prompt', text: 'side note: does @zukhruf/pool retry a job?' }],
  );
});

test('--since drops the transcript lines and files older than the start', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await workspace(repo.path);
  const recent = session(repo.path);
  await transcript(home.path, '-work', [
    recent.prompt('2026-04-01T00:00:00Z', 'old: @zukhruf/pool'),
    recent.prompt('2026-06-01T00:00:00Z', 'new: @zukhruf/pool'),
  ]);
  const stale = session(repo.path);
  const staleFile = await transcript(home.path, '-work', [
    stale.prompt('2026-06-02T00:00:00Z', 'stale file: @zukhruf/pool'),
  ]);
  const old = new Date('2026-04-01T00:00:00Z');
  await utimes(staleFile, old, old);
  const tool = updateDocs(repo.path, home.path);

  // Act
  const { stdout } = await tool.ok([
    'evidence',
    'pool',
    '--since',
    '2026-05-01T00:00:00Z',
  ]);

  // Assert
  assert.deepEqual(
    records(stdout)
      .filter(({ source }) => source === 'transcript')
      .map(({ text }) => text),
    ['new: @zukhruf/pool'],
  );
});

test('a repo a session ran in that declares the package gives its call sites; one that does not, or is excluded, gives none', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await using consumer = await new TemporaryFiles().directory(
    'update-docs-app-',
  );
  await using bystander = await new TemporaryFiles().directory(
    'update-docs-other-',
  );
  await using excluded = await new TemporaryFiles().directory(
    'update-docs-off-',
  );
  await workspace(repo.path);
  for (const [root, manifest] of [
    [consumer.path, { dependencies: { '@zukhruf/pool': '*' } }],
    [bystander.path, { dependencies: { lodash: '*' } }],
    [excluded.path, { dependencies: { '@zukhruf/pool': '*' } }],
  ] as const) {
    git(root, ['init', '-q']);
    await commit(
      root,
      {
        'package.json': JSON.stringify(manifest),
        'src/jobs.ts': "import { Pool } from '@zukhruf/pool';\n",
      },
      'feat: jobs',
      '2026-02-01T00:00:00Z',
    );
  }
  for (const root of [
    consumer.path,
    bystander.path,
    join(excluded.path, 'src'),
  ]) {
    const elsewhere = session(root);
    await transcript(home.path, root.replaceAll('/', '-'), [
      elsewhere.prompt('2026-02-02T00:00:00Z', 'fix the build'),
    ]);
  }
  await write(home.path, {
    '.claude/plans/update-docs/config.json': JSON.stringify({
      exclude: [excluded.path],
    }),
  });
  const tool = updateDocs(repo.path, home.path);

  // Act
  const { stdout } = await tool.ok(['evidence', 'pool']);

  // Assert
  assert.deepEqual(
    records(stdout)
      .filter(({ source }) => source === 'consumer-site')
      .map(({ repo: found, ref, text }) => ({ repo: found, ref, text })),
    [
      {
        repo: consumer.path,
        ref: `${consumer.path}/src/jobs.ts:1`,
        text: "import { Pool } from '@zukhruf/pool';",
      },
    ],
  );
});

test('a package commit that changes only Markdown is no evidence, and one that changes code is', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  const first = await workspace(repo.path);
  await commit(
    repo.path,
    { 'packages/pool/README.md': '# pool\n' },
    'docs(pool): the readme',
    '2026-02-01T00:00:00Z',
  );
  const code = await commit(
    repo.path,
    {
      'packages/pool/src/index.ts': 'export const pool = 2;\n',
      'packages/pool/README.md': '# pool, 2\n',
    },
    'fix(pool): two',
    '2026-03-01T00:00:00Z',
  );
  const tool = updateDocs(repo.path, home.path);

  // Act
  const { stdout } = await tool.ok(['evidence', 'pool']);

  // Assert
  assert.deepEqual(
    records(stdout)
      .filter(({ source }) => source === 'package-commit')
      .map(({ ref, text }) => ({ ref, text })),
    [
      {
        ref: code,
        text: 'fix(pool): two\npackages/pool/README.md\npackages/pool/src/index.ts',
      },
      {
        ref: first,
        text: 'feat(pool): the first pool\npackages/pool/package.json\npackages/pool/project.json\npackages/pool/src/index.ts',
      },
    ],
  );
});

test("delta right after finish lists nothing for the project, though the run's docs commit and session name it", async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await workspace(repo.path);
  const docs = await commit(
    repo.path,
    { 'packages/pool/README.md': 'Use @zukhruf/pool for jobs.\n' },
    'docs(pool): campaigns',
    '2026-06-01T01:00:00Z',
  );
  const run = session(repo.path);
  await transcript(home.path, '-work', [
    run.prompt('2026-06-01T00:00:01Z', '/coding:update-docs pool'),
    run.toolUse('2026-06-01T00:30:00Z', {
      command: 'node tools/update-docs/src/main.ts evidence pool',
    }),
    run.text('2026-06-01T00:40:00Z', 'Updated packages/pool/README.md.'),
  ]);
  await write(home.path, {
    'report.json': JSON.stringify({
      committed: [{ sha: docs, subject: 'docs(pool): campaigns' }],
      queued: [],
      blocked: [],
      open: [],
    }),
  });
  const tool = updateDocs(repo.path, home.path);
  await tool.ok([
    'finish',
    'pool',
    '--started',
    '2026-06-01T00:00:00Z',
    '--report',
    join(home.path, 'report.json'),
  ]);

  // Act
  const { stdout } = await tool.ok(['delta']);

  // Assert
  assert.deepEqual(JSON.parse(stdout), { changed: [], neverRun: [] });
  assert.deepEqual(await readdir(join(await state(tool), 'runs')), [
    '2026-06-01T00-00-00Z-pool.json',
  ]);
});

test('delta counts a code commit made after the last run, and lists projects that never ran', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await workspace(repo.path);
  await commit(
    repo.path,
    {
      'packages/lease/project.json': JSON.stringify({
        name: 'lease',
        projectType: 'library',
      }),
      'packages/lease/package.json': JSON.stringify({ name: '@zukhruf/lease' }),
    },
    'feat(lease): the first lease',
    '2026-01-02T00:00:00Z',
  );
  await write(home.path, {
    'report.json': JSON.stringify({
      committed: [],
      queued: [],
      blocked: [],
      open: [],
    }),
  });
  const tool = updateDocs(repo.path, home.path);
  await tool.ok([
    'finish',
    'pool',
    '--started',
    '2026-06-01T00:00:00Z',
    '--report',
    join(home.path, 'report.json'),
  ]);
  await commit(
    repo.path,
    { 'packages/pool/src/index.ts': 'export const pool = 3;\n' },
    'fix(pool): three',
    '2026-07-01T00:00:00Z',
  );

  // Act
  const { stdout } = await tool.ok(['delta']);

  // Assert
  assert.deepEqual(JSON.parse(stdout), {
    changed: [
      {
        project: 'pool',
        lastRun: '2026-06-01T00:00:00Z',
        counts: { packageCommit: 1, consumerCommit: 0, transcript: 0 },
      },
    ],
    neverRun: ['lease'],
  });
});

test('the projects are the tracked project.json files of type library wherever they sit, and neither an application nor an ignored copy of a library is one', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await workspace(repo.path);
  await commit(
    repo.path,
    {
      'libs/queue/project.json': JSON.stringify({
        name: 'queue',
        projectType: 'library',
      }),
      'libs/queue/package.json': JSON.stringify({ name: '@acme/queue' }),
      'apps/site/project.json': JSON.stringify({
        name: 'site',
        projectType: 'application',
      }),
      'apps/site/package.json': JSON.stringify({ name: 'site' }),
    },
    'feat: a queue library and a site',
    '2026-01-02T00:00:00Z',
  );
  // An installed package may ship its own project.json.
  await commit(
    repo.path,
    { '.gitignore': 'node_modules\n' },
    'chore: ignore node_modules',
    '2026-01-03T00:00:00Z',
  );
  await write(repo.path, {
    'node_modules/@acme/copy/project.json': JSON.stringify({
      name: 'copy',
      projectType: 'library',
    }),
    'node_modules/@acme/copy/package.json': JSON.stringify({
      name: '@acme/copy',
    }),
  });
  const tool = updateDocs(repo.path, home.path);

  // Act
  const { stdout } = await tool.ok(['delta']);

  // Assert
  assert.deepEqual(JSON.parse(stdout), {
    changed: [],
    neverRun: ['pool', 'queue'],
  });
});

test("repo prints the folder that holds this repo's state, and the guide and map its config names; a repo with no config gets neither repo nor claim and is told the file to write", async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await using bare = await new TemporaryFiles().directory('update-docs-bare-');
  await workspace(repo.path);
  git(bare.path, ['init', '-q']);
  await commit(
    bare.path,
    {
      'packages/pool/project.json': JSON.stringify({
        name: 'pool',
        projectType: 'library',
      }),
      'packages/pool/package.json': JSON.stringify({ name: '@acme/pool' }),
      'packages/pool/README.md': '# pool\n',
    },
    'feat(pool): the first pool',
    '2026-01-01T00:00:00Z',
  );
  const tool = (root: string) => updateDocs(root, home.path);
  const missing = `This repo has no ${join(bare.path, '.claude/update-docs.json')}: `;

  // Act
  const { stdout } = await tool(repo.path).ok(['repo']);

  // Assert
  const printed = parsed(stdout);
  assert.deepEqual(
    { guide: printed['guide'], map: printed['map'] },
    { guide: 'docs/writing-package-docs.md', map: 'CONTEXT-MAP.md' },
  );
  assert.equal(
    dirname(String(printed['state'])),
    join(home.path, '.claude/plans/update-docs'),
  );
  assertRefused(await tool(bare.path).run(['repo']), missing);
  assertRefused(
    await tool(bare.path).run(['claim', 'pool', 'packages/pool/README.md']),
    missing,
  );
});

test('open exits 0 and prints each open item, and exits 1 when every item is blocked or there are none', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await workspace(repo.path);
  await write(home.path, {
    'open.json': JSON.stringify({
      committed: [],
      queued: [],
      blocked: [],
      open: [
        { title: 'Document campaigns', target: 'packages/pool/README.md' },
      ],
    }),
    'blocked.json': JSON.stringify({
      committed: [],
      queued: [],
      blocked: [
        {
          title: 'Document campaigns',
          target: 'packages/pool/README.md',
          reason: 'needs Docker',
        },
      ],
      open: [],
    }),
  });
  const tool = updateDocs(repo.path, home.path);
  const finish = (report: string) =>
    tool.ok([
      'finish',
      'pool',
      '--started',
      '2026-06-01T00:00:00Z',
      '--report',
      join(home.path, report),
    ]);

  // Act
  const none = await tool.run(['open']);
  await finish('open.json');
  const open = await tool.ok(['open']);
  await finish('blocked.json');
  const blocked = await tool.run(['open']);

  // Assert
  assert.deepEqual(none, { exitCode: 1, stdout: '', stderr: '' });
  assert.deepEqual(open, {
    exitCode: 0,
    stdout: 'pool: Document campaigns (packages/pool/README.md)\n',
    stderr: '',
  });
  assert.deepEqual(blocked, { exitCode: 1, stdout: '', stderr: '' });
});

test('claim refuses a path a peer has edited or not committed, a non-Markdown path and a path outside the project, and records nothing', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  await write(repo.path, {
    'packages/pool/README.md': '# pool, a peer is editing\n',
    'packages/pool/docs/draft.md': '# a peer has not committed this\n',
  });
  const tool = updateDocs(repo.path, home.path);
  const claim = (path: string) => tool.run(['claim', 'pool', path]);

  // Act
  const refusals = [
    await claim('packages/pool/README.md'),
    await claim('packages/pool/docs/draft.md'),
    await claim('packages/pool/src/index.ts'),
    await claim('packages/lease/README.md'),
  ];

  // Assert
  assert.deepEqual(
    refusals,
    [
      'Cannot claim packages/pool/README.md: it has uncommitted changes, maybe another session is editing it\n',
      'Cannot claim packages/pool/docs/draft.md: it has uncommitted changes, maybe another session is editing it\n',
      'Cannot claim packages/pool/src/index.ts: it is not a .md file\n',
      'Cannot claim packages/lease/README.md: it is neither under packages/pool/ nor the map CONTEXT-MAP.md\n',
    ].map((stderr) => ({ exitCode: 2, stdout: '', stderr })),
  );
  assertRefused(await tool.run(['stamp', 'pool']), 'pool has no open claim\n');
});

test("claim refuses a path a glob of the repo's config refuses, at the root or in the project, with the config's reason", async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  const claim = (path: string) => tool.run(['claim', 'pool', path]);

  // Act
  const refusals = [
    await claim('docs/copied-code.md'),
    await claim('packages/pool/docs/copied-from-lease.md'),
  ];

  // Assert
  assert.deepEqual(
    refusals,
    [
      `Cannot claim docs/copied-code.md: ${LEDGER_REASON}\n`,
      `Cannot claim packages/pool/docs/copied-from-lease.md: ${LEDGER_REASON}\n`,
    ].map((stderr) => ({ exitCode: 2, stdout: '', stderr })),
  );
  assertRefused(await tool.run(['stamp', 'pool']), 'pool has no open claim\n');
});

test("claim takes the map file the repo's config names, and refuses another file at the root", async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  await commit(
    repo.path,
    {
      '.claude/update-docs.json': JSON.stringify({
        ...REPO_CONFIG,
        map: 'GLOSSARY-MAP.md',
      }),
      'GLOSSARY-MAP.md': '# Glossary map\n',
    },
    'chore: the map is GLOSSARY-MAP.md',
    '2026-01-03T00:00:00Z',
  );
  const tool = updateDocs(repo.path, home.path);

  // Act
  const old = await tool.run(['claim', 'pool', 'CONTEXT-MAP.md']);
  assertRefused(
    old,
    'Cannot claim CONTEXT-MAP.md: it is neither under packages/pool/ nor the map GLOSSARY-MAP.md\n',
  );
  await tool.ok(['claim', 'pool', 'GLOSSARY-MAP.md']);

  // Assert
  assert.deepEqual(await tool.ok(['stamp', 'pool']), {
    exitCode: 0,
    stdout: `GLOSSARY-MAP.md sha256:${sha256('# Glossary map\n')}\n`,
    stderr: '',
  });
});

test('two repos with a project of the same name keep apart their claims and their ledgers', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using one = await new TemporaryFiles().directory('update-docs-one-');
  await using two = await new TemporaryFiles().directory('update-docs-two-');
  await docsWorkspace(one.path);
  await docsWorkspace(two.path);
  const tool = (root: string) => updateDocs(root, home.path);
  await write(home.path, {
    'report.json': JSON.stringify({
      committed: [],
      queued: [],
      blocked: [],
      open: [],
    }),
  });
  await tool(one.path).ok(['claim', 'pool', 'packages/pool/README.md']);
  await tool(one.path).ok([
    'finish',
    'pool',
    '--started',
    '2026-06-01T00:00:00Z',
    '--report',
    join(home.path, 'report.json'),
  ]);

  // Act
  await tool(two.path).ok(['claim', 'pool', 'packages/pool/README.md']);
  const shown = await tool(two.path).ok(['show', 'pool']);

  // Assert
  assert.deepEqual(JSON.parse(shown.stdout), { state: 'never-run' });
  assert.deepEqual(await tool(two.path).ok(['stamp', 'pool']), {
    exitCode: 0,
    stdout: `packages/pool/README.md sha256:${sha256('# pool\n')}\n`,
    stderr: '',
  });
});

test('claim run as a command exits 2 with the reason on stderr', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);

  // Act
  const { exitCode, stderr } = await updateDocs(repo.path, home.path).run([
    'claim',
    'pool',
    'notes.txt',
  ]);

  // Assert
  assert.equal(exitCode, 2);
  assert.equal(stderr, 'Cannot claim notes.txt: it is not a .md file\n');
});

test('a command run from a folder outside any git repository exits 2 with one line that names the folder', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using elsewhere = await new TemporaryFiles().directory(
    'update-docs-elsewhere-',
  );

  // Act
  const { exitCode, stderr } = await updateDocs(elsewhere.path, home.path).run([
    'delta',
  ]);

  // Assert
  assert.equal(exitCode, 2);
  assert.equal(
    stderr,
    `${elsewhere.path} is not inside a git repository: run update-docs from the repository whose docs it updates\n`,
  );
});

test("a command run from a folder inside the repo works on the repo's own claims", async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  await updateDocs(join(repo.path, 'packages/pool'), home.path).ok([
    'claim',
    'pool',
    'packages/pool/README.md',
  ]);

  // Act
  const stamped = await updateDocs(repo.path, home.path).ok(['stamp', 'pool']);

  // Assert
  assert.equal(
    stamped.stdout,
    `packages/pool/README.md sha256:${sha256('# pool\n')}\n`,
  );
});

test("claim refuses the context map that another project's claim holds, and a second claim of one project", async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await tool.ok(['claim', 'lease', 'CONTEXT-MAP.md']);

  // Act
  const shared = await tool.run([
    'claim',
    'pool',
    'packages/pool/README.md',
    'CONTEXT-MAP.md',
  ]);
  assertRefused(
    shared,
    'Cannot claim CONTEXT-MAP.md: the open claim of lease holds it\n',
  );
  await tool.ok(['claim', 'pool', 'packages/pool/README.md']);
  const again = await tool.run(['claim', 'pool', 'packages/pool/docs/old.md']);

  // Assert
  assertRefused(again, 'pool already has an open claim, made at ');
  assert.deepEqual(await tool.ok(['stamp', 'pool']), {
    exitCode: 0,
    stdout: `packages/pool/README.md sha256:${sha256('# pool\n')}\n`,
    stderr: '',
  });
});

test('commit refuses when a claimed file changed after the stamp, commits nothing and leaves the shared index as it was', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await tool.ok(['claim', 'pool', 'packages/pool/README.md']);
  await write(repo.path, { 'packages/pool/README.md': '# pool, drafted\n' });
  await tool.ok(['stamp', 'pool']);
  await write(repo.path, {
    'packages/pool/README.md': '# pool, drafted\n\nA peer added this.\n',
    'packages/pool/src/index.ts': 'export const pool = 2;\n',
  });
  git(repo.path, ['add', 'packages/pool/src/index.ts']);
  const before = {
    head: head(repo.path),
    index: git(repo.path, ['ls-files', '-s']),
  };

  // Act
  const committed = await tool.run([
    'commit',
    'pool',
    '--subject',
    'the readme',
  ]);

  // Assert
  assertRefused(
    committed,
    'Changed after the stamp, so another session may have edited them: packages/pool/README.md\n',
  );
  assert.deepEqual(
    { head: head(repo.path), index: git(repo.path, ['ls-files', '-s']) },
    before,
  );
  assertRefused(
    await tool.run(['commit', 'pool', '--subject', 'the readme']),
    'Changed after the stamp, so another session may have edited them: packages/pool/README.md\n',
  );
});

test("commit makes one docs commit of exactly the claimed paths that changed, keeps a peer's staged file staged and out of it, and leaves the claimed paths clean", async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await tool.ok([
    'claim',
    'pool',
    'packages/pool/README.md',
    'packages/pool/docs/recipe.md',
    'packages/pool/docs/old.md',
    'CONTEXT-MAP.md',
  ]);
  const unwritten = await tool.ok(['stamp', 'pool']);
  await write(repo.path, {
    'packages/pool/README.md': '# pool\n\nCampaigns.\n',
    'packages/pool/docs/recipe.md': '# Run a campaign\n',
  });
  await rm(join(repo.path, 'packages/pool/docs/old.md'));
  const written = await tool.ok(['stamp', 'pool']);
  await write(repo.path, {
    'packages/pool/src/index.ts': 'export const pool = 2;\n',
  });
  git(repo.path, ['add', 'packages/pool/src/index.ts']);
  const base = head(repo.path);

  // Act
  const { stdout } = await tool.ok([
    'commit',
    'pool',
    '--subject',
    'document campaigns',
    '--body',
    'Campaigns run jobs in waves.',
  ]);

  // Assert
  assert.equal(
    unwritten.stdout,
    [
      `packages/pool/README.md sha256:${sha256('# pool\n')}`,
      'packages/pool/docs/recipe.md absent',
      `packages/pool/docs/old.md sha256:${sha256('# old\n')}`,
      `CONTEXT-MAP.md sha256:${sha256('# Context map\n')}`,
      '',
    ].join('\n'),
  );
  assert.equal(
    written.stdout,
    [
      `packages/pool/README.md sha256:${sha256('# pool\n\nCampaigns.\n')}`,
      `packages/pool/docs/recipe.md sha256:${sha256('# Run a campaign\n')}`,
      'packages/pool/docs/old.md absent',
      `CONTEXT-MAP.md sha256:${sha256('# Context map\n')}`,
      '',
    ].join('\n'),
  );
  assert.equal(stdout, `${head(repo.path)}\n`);
  assert.equal(git(repo.path, ['rev-parse', 'HEAD^']), base);
  assert.equal(
    git(repo.path, ['log', '-1', '--format=%B']),
    'docs(pool): document campaigns\n\nCampaigns run jobs in waves.',
  );
  assert.equal(
    git(repo.path, ['show', '--name-status', '--format=', 'HEAD']),
    [
      'M\tpackages/pool/README.md',
      'D\tpackages/pool/docs/old.md',
      'A\tpackages/pool/docs/recipe.md',
    ].join('\n'),
  );
  assert.equal(
    git(repo.path, ['diff', '--cached', '--name-only']),
    'packages/pool/src/index.ts',
  );
  assert.equal(
    git(repo.path, [
      'status',
      '--porcelain',
      '--',
      'packages/pool/README.md',
      'packages/pool/docs',
      'CONTEXT-MAP.md',
    ]),
    '',
  );
  assertRefused(await tool.run(['stamp', 'pool']), 'pool has no open claim\n');
});

test('a failing pre-commit hook stops the commit, leaves the shared index as it was and keeps the claim, and the hook reads the commit of the claimed paths alone', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await tool.ok(['claim', 'pool', 'CONTEXT-MAP.md']);
  await write(repo.path, {
    'CONTEXT-MAP.md': '# Context map\n\n| pool | jobs |\n',
    'packages/pool/src/index.ts': 'export const pool = 2;\n',
  });
  git(repo.path, ['add', 'packages/pool/src/index.ts']);
  await tool.ok(['stamp', 'pool']);
  const hook = join(repo.path, '.git/hooks/pre-commit');
  const seen = join(home.path, 'staged-in-hook.txt');
  await write(repo.path, {
    '.git/hooks/pre-commit': `#!/bin/sh\ngit diff --cached --name-only > '${seen}'\necho 'refused by the hook' >&2\nexit 1\n`,
  });
  await chmod(hook, 0o755);
  const before = {
    head: head(repo.path),
    index: git(repo.path, ['ls-files', '-s']),
  };

  // Act
  const refused = await tool.run([
    'commit',
    'pool',
    '--subject',
    'the pool row',
  ]);
  const indexAfterRefusal = git(repo.path, ['ls-files', '-s']);
  await rm(hook);
  const { stdout } = await tool.ok([
    'commit',
    'pool',
    '--subject',
    'the pool row',
  ]);

  // Assert
  assertRefused(refused, 'git commit failed; nothing was committed:\n');
  assert.match(refused.stderr, /refused by the hook/);
  assert.equal(indexAfterRefusal, before.index);
  assert.equal(await readFile(seen, 'utf8'), 'CONTEXT-MAP.md\n');
  assert.equal(git(repo.path, ['rev-parse', `${stdout.trim()}^`]), before.head);
  assert.equal(
    git(repo.path, ['log', '-1', '--format=%s', '--name-only']),
    'docs(pool): the pool row\n\nCONTEXT-MAP.md',
  );
  assert.equal(
    git(repo.path, ['diff', '--cached', '--name-only']),
    'packages/pool/src/index.ts',
  );
});

test('commit refuses with no stamp, a subject the commit-msg hook would refuse, and no changed path, and keeps the claim', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await tool.ok(['claim', 'pool', 'packages/pool/README.md']);
  const before = head(repo.path);

  // Act
  const unstamped = await tool.run([
    'commit',
    'pool',
    '--subject',
    'the readme',
  ]);
  assertRefused(unstamped, 'commit needs a stamp of packages/pool/README.md: ');
  await tool.ok(['stamp', 'pool']);
  const scoped = await tool.run([
    'commit',
    'pool',
    '--subject',
    'campaigns (#3840): waves',
  ]);
  const unchanged = await tool.run([
    'commit',
    'pool',
    '--subject',
    'the readme',
  ]);

  // Assert
  assertRefused(scoped, 'The subject "campaigns (#3840): waves" holds "): ", ');
  assertRefused(unchanged, 'No claimed path of pool differs from HEAD; ');
  assert.equal(head(repo.path), before);
  await tool.ok(['stamp', 'pool']);
});

test('release --revert puts a drafted file back and deletes a created one', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await tool.ok([
    'claim',
    'pool',
    'packages/pool/README.md',
    'packages/pool/docs/recipe.md',
  ]);
  await write(repo.path, {
    'packages/pool/README.md': '# pool, a rejected draft\n',
    'packages/pool/docs/recipe.md': '# A rejected recipe\n',
  });
  await tool.ok(['stamp', 'pool']);

  // Act
  await tool.ok(['release', 'pool', '--revert']);

  // Assert
  assert.equal(
    await readFile(join(repo.path, 'packages/pool/README.md'), 'utf8'),
    '# pool\n',
  );
  assert.equal(
    await exists(join(repo.path, 'packages/pool/docs/recipe.md')),
    false,
  );
  assert.equal(git(repo.path, ['status', '--porcelain', '--', 'packages']), '');
  assertRefused(await tool.run(['stamp', 'pool']), 'pool has no open claim\n');
});

test('release --revert refuses without a stamp and when a file changed after the stamp, and reverts nothing', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await tool.ok([
    'claim',
    'pool',
    'packages/pool/README.md',
    'packages/pool/docs/recipe.md',
  ]);
  await write(repo.path, {
    'packages/pool/README.md': '# pool, a rejected draft\n',
    'packages/pool/docs/recipe.md': '# A rejected recipe\n',
  });
  const unstamped = await tool.run(['release', 'pool', '--revert']);
  assertRefused(
    unstamped,
    'release --revert needs a stamp of packages/pool/README.md, packages/pool/docs/recipe.md: ',
  );
  await tool.ok(['stamp', 'pool']);
  await write(repo.path, {
    'packages/pool/README.md': '# pool, a peer rewrote it\n',
  });

  // Act
  const reverted = await tool.run(['release', 'pool', '--revert']);

  // Assert
  assertRefused(
    reverted,
    'Changed after the stamp, so another session may have edited them: packages/pool/README.md\n',
  );
  assert.equal(
    await readFile(join(repo.path, 'packages/pool/README.md'), 'utf8'),
    '# pool, a peer rewrote it\n',
  );
  assert.equal(
    await readFile(join(repo.path, 'packages/pool/docs/recipe.md'), 'utf8'),
    '# A rejected recipe\n',
  );
});

test('a claim of a project whose run died after stamping one draft refuses with the commands that undo it, and running them puts back the stamped draft, gives back the untouched path and keeps the unstamped draft claimed', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await tool.ok([
    'claim',
    'pool',
    'packages/pool/README.md',
    'packages/pool/docs/old.md',
    'packages/pool/docs/recipe.md',
  ]);
  await write(repo.path, { 'packages/pool/README.md': '# pool, drafted\n' });
  await tool.ok(['stamp', 'pool', 'packages/pool/README.md']);
  // The run dies while its second writer writes the recipe.
  await write(repo.path, {
    'packages/pool/docs/recipe.md': '# A recipe, half',
  });

  // Act
  const refused = await tool.run(['claim', 'pool', 'packages/pool/README.md']);
  assertRefused(refused, 'pool already has an open claim, made at ');
  for (const line of refused.stderr.split('\n')) {
    if (line.startsWith('  release ')) {
      await tool.ok(line.trim().split(' '));
    }
  }

  // Assert
  assert.equal(
    await readFile(join(repo.path, 'packages/pool/README.md'), 'utf8'),
    '# pool\n',
  );
  assert.equal(
    await readFile(join(repo.path, 'packages/pool/docs/recipe.md'), 'utf8'),
    '# A recipe, half',
  );
  assert.ok(
    refused.stderr.includes('git diff -- packages/pool/docs/recipe.md'),
    refused.stderr,
  );
  assert.deepEqual(await tool.ok(['stamp', 'pool']), {
    exitCode: 0,
    stdout: `packages/pool/docs/recipe.md sha256:${sha256('# A recipe, half')}\n`,
    stderr: '',
  });
});

test('a stamp of one claimed path lets release --revert put that path back, while release --revert and commit refuse a path with no stamp and name it', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await tool.ok([
    'claim',
    'pool',
    'packages/pool/README.md',
    'packages/pool/docs/old.md',
  ]);
  await write(repo.path, {
    'packages/pool/README.md': '# pool, a rejected draft\n',
    'packages/pool/docs/old.md': '# old, still being written\n',
  });
  await tool.ok(['stamp', 'pool', 'packages/pool/README.md']);

  // Act
  const reverted = await tool.run([
    'release',
    'pool',
    '--revert',
    'packages/pool/docs/old.md',
  ]);
  const committed = await tool.run([
    'commit',
    'pool',
    '--subject',
    'the readme',
  ]);
  assertRefused(
    reverted,
    'release --revert needs a stamp of packages/pool/docs/old.md: ',
  );
  assertRefused(
    committed,
    'commit needs a stamp of packages/pool/docs/old.md: ',
  );
  await tool.ok(['release', 'pool', '--revert', 'packages/pool/README.md']);

  // Assert
  assert.equal(
    await readFile(join(repo.path, 'packages/pool/README.md'), 'utf8'),
    '# pool\n',
  );
  assert.equal(
    await readFile(join(repo.path, 'packages/pool/docs/old.md'), 'utf8'),
    '# old, still being written\n',
  );
  assert.equal(
    git(repo.path, ['log', '-1', '--format=%s']),
    'chore: docs workspace',
  );
});

test('a second stamp of a path its writer rewrote lets commit take the rewrite', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await tool.ok(['claim', 'pool', 'packages/pool/README.md']);
  await write(repo.path, { 'packages/pool/README.md': '# pool, rejected\n' });
  await tool.ok(['stamp', 'pool', 'packages/pool/README.md']);
  await write(repo.path, { 'packages/pool/README.md': '# pool, rewritten\n' });
  await tool.ok(['stamp', 'pool', 'packages/pool/README.md']);

  // Act
  const { stdout } = await tool.ok([
    'commit',
    'pool',
    '--subject',
    'the readme says what pool is',
  ]);

  // Assert
  assert.equal(
    git(repo.path, ['show', `${stdout.trim()}:packages/pool/README.md`]),
    '# pool, rewritten',
  );
});

test("release --revert of a draft that another session changed after its stamp refuses and shows the draft's own lines, not the other session's", async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await tool.ok(['claim', 'pool', 'packages/pool/README.md']);
  await write(repo.path, {
    'packages/pool/README.md': '# pool\n\nA line of the draft.\n',
  });
  await tool.ok(['stamp', 'pool', 'packages/pool/README.md']);
  await write(repo.path, {
    'packages/pool/README.md':
      '# pool\n\nA line of the draft.\n\nA line of another session.\n',
  });

  // Act
  const refused = await tool.run([
    'release',
    'pool',
    '--revert',
    'packages/pool/README.md',
  ]);

  // Assert
  assertRefused(
    refused,
    'Changed after the stamp, so another session may have edited them: packages/pool/README.md\n',
  );
  assert.ok(refused.stderr.includes('+A line of the draft.'), refused.stderr);
  assert.ok(!refused.stderr.includes('another session.'), refused.stderr);
  assert.equal(
    await readFile(join(repo.path, 'packages/pool/README.md'), 'utf8'),
    '# pool\n\nA line of the draft.\n\nA line of another session.\n',
  );
});

test("release --revert of a draft whose file another session committed after the claim refuses and shows the draft's own lines", async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await tool.ok(['claim', 'pool', 'packages/pool/README.md']);
  const draft = '# pool\n\nA line of the draft.\n';
  await write(repo.path, { 'packages/pool/README.md': draft });
  await tool.ok(['stamp', 'pool', 'packages/pool/README.md']);
  // Another session commits its own version of the file, as a commit through
  // a private index does, and leaves the draft in the working tree.
  await commit(
    repo.path,
    { 'packages/pool/README.md': '# pool\n\nA line of another session.\n' },
    'docs(pool): another session',
    '2026-01-03T00:00:00Z',
  );
  await write(repo.path, { 'packages/pool/README.md': draft });

  // Act
  const refused = await tool.run([
    'release',
    'pool',
    '--revert',
    'packages/pool/README.md',
  ]);

  // Assert
  assertRefused(
    refused,
    'A commit changed them since the claim: packages/pool/README.md\n',
  );
  assert.ok(refused.stderr.includes('+A line of the draft.'), refused.stderr);
  assert.equal(
    await readFile(join(repo.path, 'packages/pool/README.md'), 'utf8'),
    draft,
  );
});

test('release without --revert gives back the listed paths, or all of them, and leaves the files as they are', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await docsWorkspace(repo.path);
  const tool = updateDocs(repo.path, home.path);
  await tool.ok([
    'claim',
    'pool',
    'packages/pool/README.md',
    'packages/pool/docs/old.md',
  ]);
  await write(repo.path, { 'packages/pool/README.md': '# pool, kept\n' });

  // Act
  await tool.ok(['release', 'pool', 'packages/pool/README.md']);
  const rest = await tool.ok(['stamp', 'pool']);
  await tool.ok(['release', 'pool']);

  // Assert
  assert.equal(
    rest.stdout,
    `packages/pool/docs/old.md sha256:${sha256('# old\n')}\n`,
  );
  assertRefused(await tool.run(['stamp', 'pool']), 'pool has no open claim\n');
  assert.equal(
    await readFile(join(repo.path, 'packages/pool/README.md'), 'utf8'),
    '# pool, kept\n',
  );
});

test('a session in the workspace gives its prompts and assistant texts but no tool input, and a consumer session gives its tool input', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await using app = await new TemporaryFiles().directory('update-docs-app-');
  await workspace(repo.path);
  const own = session(join(repo.path, 'packages', 'pool'));
  await transcript(home.path, '-work', [
    own.prompt('2026-03-01T10:00:00Z', 'make @zukhruf/pool settle jobs'),
    own.toolUse('2026-03-01T10:00:01Z', {
      command: 'cat packages/pool/src/index.ts',
    }),
    own.text('2026-03-01T10:00:02Z', 'The @zukhruf/pool owner settles jobs.'),
  ]);
  const root = session(repo.path);
  await transcript(home.path, '-work', [
    root.prompt('2026-03-01T11:00:00Z', 'release'),
    root.toolUse('2026-03-01T11:00:01Z', { command: 'npm view @zukhruf/pool' }),
  ]);
  const consumer = session(app.path);
  await transcript(home.path, '-app', [
    consumer.prompt('2026-03-02T10:00:00Z', 'fix the build'),
    consumer.toolUse('2026-03-02T10:00:01Z', {
      command: "grep -r '@zukhruf/pool' src",
    }),
  ]);
  // A folder whose name starts with the workspace's is not inside it.
  const sibling = `${repo.path}-app`;
  await mkdir(sibling);
  await using _sibling = {
    [Symbol.asyncDispose]: () => rm(sibling, { recursive: true, force: true }),
  };
  const beside = session(sibling);
  await transcript(home.path, '-beside', [
    beside.prompt('2026-03-03T10:00:00Z', 'fix the build'),
    beside.toolUse('2026-03-03T10:00:01Z', { command: 'ls @zukhruf/pool' }),
  ]);
  const tool = updateDocs(repo.path, home.path);

  // Act
  const { stdout } = await tool.ok(['evidence', 'pool']);

  // Assert
  assert.deepEqual(
    records(stdout)
      .filter(({ source }) => source === 'transcript')
      .map(({ kind, text, cwd }) => ({ kind, text, cwd })),
    [
      {
        kind: 'prompt',
        text: 'make @zukhruf/pool settle jobs',
        cwd: join(repo.path, 'packages', 'pool'),
      },
      {
        kind: 'assistant-text',
        text: 'The @zukhruf/pool owner settles jobs.',
        cwd: join(repo.path, 'packages', 'pool'),
      },
      {
        kind: 'tool-input',
        text: JSON.stringify({ command: 'ls @zukhruf/pool' }),
        cwd: sibling,
      },
      {
        kind: 'tool-input',
        text: JSON.stringify({ command: "grep -r '@zukhruf/pool' src" }),
        cwd: app.path,
      },
    ],
  );
});

test('a line a resumed session copied from an earlier one is given once, by the earlier session', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await using app = await new TemporaryFiles().directory('update-docs-app-');
  await workspace(repo.path);
  const first = session(app.path);
  const firstFile = await transcript(home.path, '-app', [
    first.prompt('2026-03-01T10:00:00Z', 'why does @zukhruf/pool drop a job?'),
    first.toolUse('2026-03-01T10:00:01Z', { command: 'cat @zukhruf/pool' }),
  ]);
  const resumed = session(app.path);
  await transcript(home.path, '-app', [
    resumed.prompt(
      '2026-03-01T10:00:00Z',
      'why does @zukhruf/pool drop a job?',
    ),
    resumed.toolUse('2026-03-01T10:00:01Z', { command: 'cat @zukhruf/pool' }),
    resumed.text('2026-03-02T10:00:00Z', 'cat @zukhruf/pool'),
  ]);
  const tool = updateDocs(repo.path, home.path);

  // Act
  const { stdout } = await tool.ok(['evidence', 'pool']);

  // Assert
  const firstSession = firstFile.split('/').at(-1)?.replace('.jsonl', '');
  assert.deepEqual(
    records(stdout)
      .filter(({ source }) => source === 'transcript')
      .map(({ kind, session: id }) => ({ kind, first: id === firstSession })),
    [
      { kind: 'prompt', first: true },
      { kind: 'assistant-text', first: false },
      { kind: 'tool-input', first: true },
    ],
  );
});

test('a session gives at most 12 records, its prompts and then its newest others, and a tool input is cut at 800 characters', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await using app = await new TemporaryFiles().directory('update-docs-app-');
  await workspace(repo.path);
  const long = (length: number) =>
    `@zukhruf/pool ${'x'.repeat(length - '@zukhruf/pool '.length)}`;
  const work = session(app.path);
  await transcript(home.path, '-app', [
    work.prompt('2026-03-01T10:00:00Z', long(1400)),
    ...Array.from({ length: 14 }, (_, index) =>
      work.toolUse(`2026-03-01T10:01:${String(index).padStart(2, '0')}Z`, {
        command: `step ${index} of @zukhruf/pool`,
      }),
    ),
    work.text('2026-03-01T10:02:00Z', long(1400)),
    work.toolUse('2026-03-01T10:03:00Z', { command: long(2000) }),
    work.prompt('2026-03-01T10:04:00Z', 'and @zukhruf/pool leases?'),
  ]);
  const tool = updateDocs(repo.path, home.path);

  // Act
  const { stdout } = await tool.ok(['evidence', 'pool']);

  // Assert
  const found = records(stdout).filter(({ source }) => source === 'transcript');
  assert.deepEqual(
    found.map(({ kind, text }) => [kind, String(text).length]),
    [
      ['prompt', 'and @zukhruf/pool leases?'.length],
      ['prompt', 1400],
      ['assistant-text', 1400],
      ['tool-input', 801],
      ...Array.from({ length: 8 }, (_, index) => [
        'tool-input',
        JSON.stringify({ command: `step ${13 - index} of @zukhruf/pool` })
          .length,
      ]),
    ],
  );
});

test('a session gives the lines before its first /update-docs command and none from it on', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await using app = await new TemporaryFiles().directory('update-docs-app-');
  await workspace(repo.path);
  const work = session(app.path);
  await transcript(home.path, '-app', [
    work.prompt('2026-03-01T10:00:00Z', 'why does @zukhruf/pool drop a job?'),
    work.text('2026-03-01T10:00:01Z', 'The @zukhruf/pool owner settles jobs.'),
    work.prompt('2026-03-01T10:00:02Z', '<command-name>/clear</command-name>'),
    work.prompt('2026-03-01T10:00:02.500Z', 'now @zukhruf/pool docs'),
    work.prompt(
      '2026-03-01T10:00:03Z',
      '<command-message>coding:update-docs</command-message>\n<command-name>/coding:update-docs</command-name>\n<command-args>pool @zukhruf/pool</command-args>',
    ),
    work.toolUse('2026-03-01T10:00:04Z', { command: 'cat @zukhruf/pool' }),
    work.prompt('2026-03-01T10:00:05Z', 'also @zukhruf/pool leases'),
  ]);
  const tool = updateDocs(repo.path, home.path);

  // Act
  const { stdout } = await tool.ok(['evidence', 'pool']);

  // Assert
  assert.deepEqual(
    records(stdout)
      .filter(({ source }) => source === 'transcript')
      .map(({ text }) => text),
    [
      'now @zukhruf/pool docs',
      'why does @zukhruf/pool drop a job?',
      'The @zukhruf/pool owner settles jobs.',
    ],
  );
});

test("show prints a project's ledger entry or that it never ran, and finish replaces the queued candidates and adds the commits", async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  const first = await workspace(repo.path);
  const second = await commit(
    repo.path,
    { 'packages/pool/README.md': '# pool\n' },
    'docs(pool): the readme',
    '2026-02-01T00:00:00Z',
  );
  const report = (committed: unknown[], queued: unknown[]) =>
    JSON.stringify({ committed, queued, blocked: [], open: [] });
  await write(home.path, {
    'one.json': report(
      [{ sha: first, subject: 'feat(pool): the first pool' }],
      [
        {
          kind: 'adr',
          title: 'Why campaigns',
          evidence: ['-work/a.jsonl:2'],
          reason: 'an ADR needs a watched run',
        },
      ],
    ),
    'two.json': report(
      [{ sha: second, subject: 'docs(pool): the readme' }],
      [
        {
          kind: 'stale-claim',
          title: 'README says jobs never retry',
          evidence: [first],
          reason: 'needs docker',
        },
      ],
    ),
    'bad.json': report(
      [],
      [{ kind: 'docker-recipe', title: 't', evidence: [], reason: 'r' }],
    ),
  });
  const tool = updateDocs(repo.path, home.path);
  const finish = (file: string, started: string) => [
    'finish',
    'pool',
    '--started',
    started,
    '--report',
    join(home.path, file),
  ];

  // Act
  const never = await tool.ok(['show', 'pool']);
  await tool.ok(finish('one.json', '2026-06-01T00:00:00Z'));
  await tool.ok(finish('two.json', '2026-07-01T00:00:00Z'));
  const shown = await tool.ok(['show', 'pool']);
  const bad = await tool.run(finish('bad.json', '2026-08-01T00:00:00Z'));

  // Assert
  assertRefused(
    bad,
    `The report ${join(home.path, 'bad.json')} is invalid at queued[0].kind: `,
  );
  assert.deepEqual(JSON.parse(never.stdout), { state: 'never-run' });
  assert.deepEqual(JSON.parse(shown.stdout), {
    lastRun: '2026-07-01T00:00:00Z',
    commits: [
      {
        sha: first,
        subject: 'feat(pool): the first pool',
        at: '2026-01-01T00:00:00Z',
      },
      {
        sha: second,
        subject: 'docs(pool): the readme',
        at: '2026-02-01T00:00:00Z',
      },
    ],
    queued: [
      {
        kind: 'stale-claim',
        title: 'README says jobs never retry',
        evidence: [first],
        reason: 'needs docker',
      },
    ],
    open: [],
    blocked: [],
  });
});

test('a bundle over 120,000 bytes keeps every prompt ahead of the package commits, and ends with an omitted record that counts what was cut', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await using app = await new TemporaryFiles().directory('update-docs-app-');
  await workspace(repo.path);
  await commit(
    repo.path,
    Object.fromEntries(
      Array.from({ length: 8 }, (_, index) => [
        `packages/pool/src/f${index + 1}.ts`,
        `export const f${index + 1} = 1;\n`,
      ]),
    ),
    'feat(pool): eight files',
    '2026-02-01T00:00:00Z',
  );
  const long = (label: string) =>
    `${label} @zukhruf/pool ${'x'.repeat(1490 - label.length - 15)}`;
  for (let day = 1; day <= 6; day++) {
    const work = session(app.path);
    await transcript(home.path, '-app', [
      ...Array.from({ length: 9 }, (_, index) =>
        work.prompt(
          `2026-03-0${day}T10:00:0${index}Z`,
          long(`prompt ${day}.${index}`),
        ),
      ),
      ...Array.from({ length: 3 }, (_, index) =>
        work.text(
          // The first session's last text is the newest of all, so it is the
          // newest session though its other texts are the oldest.
          day === 1 && index === 2
            ? '2026-03-07T11:00:00Z'
            : `2026-03-0${day}T11:00:0${index}Z`,
          long(`text ${day}.${index}`),
        ),
      ),
    ]);
  }
  const tool = updateDocs(repo.path, home.path);

  // Act
  const { stdout } = await tool.ok(['evidence', 'pool']);

  // Assert
  const lines = records(stdout);
  const kept = lines.slice(0, -1);
  const last = lines.at(-1);
  const tier = ({ source, kind }: Record<string, unknown>) =>
    source === 'transcript' ? `transcript:${String(kind)}` : String(source);
  const keptOf = (name: string) =>
    kept.filter((record) => tier(record) === name).length;
  const texts = keptOf('transcript:assistant-text');
  assert.ok(Buffer.byteLength(stdout) <= 120_000);
  assert.ok(Buffer.byteLength(stdout) > 120_000 - 2000);
  assert.deepEqual(kept.map(tier), [
    ...Array.from({ length: 54 }, () => 'transcript:prompt'),
    'package-commit',
    'package-commit',
    ...Array.from({ length: texts }, () => 'transcript:assistant-text'),
  ]);
  assert.deepEqual(
    kept
      .filter((record) => tier(record) === 'transcript:prompt')
      .map(({ text }) => String(text).split(' ')[1]),
    [6, 5, 4, 3, 2, 1].flatMap((day) =>
      [8, 7, 6, 5, 4, 3, 2, 1, 0].map((index) => `${day}.${index}`),
    ),
  );
  assert.ok(texts >= 4);
  assert.ok(texts < 18);
  assert.deepEqual(
    kept
      .filter((record) => tier(record) === 'transcript:assistant-text')
      .map(({ text }) => String(text).split(' ')[1]),
    [1, 6, 5, 4, 3, 2]
      .flatMap((day) => [2, 1, 0].map((index) => `${day}.${index}`))
      .slice(0, texts),
  );
  assert.deepEqual(
    kept
      .filter(({ source }) => source === 'package-commit')
      .map(({ text }) => text),
    [
      [
        'feat(pool): eight files',
        ...Array.from(
          { length: 5 },
          (_, index) => `packages/pool/src/f${index + 1}.ts`,
        ),
        'and 3 more',
      ].join('\n'),
      'feat(pool): the first pool\npackages/pool/package.json\npackages/pool/project.json\npackages/pool/src/index.ts',
    ],
  );
  assert.equal(last?.source, 'omitted');
  const generated = {
    'transcript:prompt': 54,
    'consumer-commit': 0,
    'consumer-site': 0,
    'package-commit': 2,
    'transcript:assistant-text': 18,
    'transcript:tool-input': 0,
  };
  assert.deepEqual(
    last.omitted,
    Object.fromEntries(
      Object.entries(generated).map(([name, count]) => [
        name,
        count - keptOf(name),
      ]),
    ),
  );
  assert.equal(
    last.oldestKept,
    kept
      .map(({ ts }) => String(ts))
      .toSorted((a, b) =>
        Temporal.Instant.compare(
          Temporal.Instant.from(a),
          Temporal.Instant.from(b),
        ),
      )[0],
  );
});

test('a bundle under 120,000 bytes has every record and no omitted record', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await using app = await new TemporaryFiles().directory('update-docs-app-');
  await workspace(repo.path);
  const work = session(app.path);
  await transcript(home.path, '-app', [
    work.prompt('2026-03-01T10:00:00Z', 'why does @zukhruf/pool drop a job?'),
  ]);
  const tool = updateDocs(repo.path, home.path);

  // Act
  const { stdout } = await tool.ok(['evidence', 'pool']);

  // Assert
  assert.deepEqual(
    records(stdout).map(({ source }) => source),
    ['transcript', 'package-commit'],
  );
});

test('the omitted record counts toward the 120,000 bytes, so a bundle cut among small records still fits', async () => {
  // Arrange
  await using home = await new TemporaryFiles().directory('update-docs-home-');
  await using repo = await new TemporaryFiles().directory('update-docs-repo-');
  await using app = await new TemporaryFiles().directory('update-docs-app-');
  await workspace(repo.path);
  // 200 small code commits in one process: each package-commit line is
  // shorter than the omitted line, so the cut leaves less room than it needs.
  const branch = git(repo.path, ['symbolic-ref', 'HEAD']);
  const stream = Array.from({ length: 200 }, (_, index) => {
    const message = `fix(pool): c${index}`;
    const content = `export const c${index} = 1;\n`;
    return [
      `commit ${branch}`,
      `committer t <t@example.com> ${1_770_000_000 + index * 60} +0000`,
      `data ${Buffer.byteLength(message)}`,
      message,
      ...(index === 0 ? [`from ${branch}^0`] : []),
      `M 100644 inline packages/pool/src/c${index}.ts`,
      `data ${Buffer.byteLength(content)}`,
      content,
    ].join('\n');
  }).join('\n');
  const imported = spawnSync('git', ['fast-import', '--quiet'], {
    cwd: repo.path,
    input: `${stream}\n`,
    encoding: 'utf8',
    env: { ...process.env, ...NO_USER_GIT_CONFIG },
  });
  assert.equal(imported.status, 0, imported.stderr);
  const long = (label: string) =>
    `${label} @zukhruf/pool ${'x'.repeat(1490 - label.length - 15)}`;
  for (let day = 1; day <= 6; day++) {
    const work = session(app.path);
    await transcript(
      home.path,
      '-app',
      Array.from({ length: 9 }, (_, index) =>
        work.prompt(
          `2026-03-0${day}T10:00:0${index}Z`,
          long(`prompt ${day}.${index}`),
        ),
      ),
    );
  }
  const tool = updateDocs(repo.path, home.path);

  // Act
  const { stdout } = await tool.ok(['evidence', 'pool']);

  // Assert
  const lines = records(stdout);
  const last = lines.at(-1);
  const kept = lines.filter(({ source }) => source === 'package-commit').length;
  assert.ok(Buffer.byteLength(stdout) <= 120_000);
  assert.equal(last?.source, 'omitted');
  assert.deepEqual(last.omitted, {
    'transcript:prompt': 0,
    'consumer-commit': 0,
    'consumer-site': 0,
    'package-commit': 201 - kept,
    'transcript:assistant-text': 0,
    'transcript:tool-input': 0,
  });
});

const BUNDLE = new URL('../dist/update-docs.mjs', import.meta.url).pathname;

test('the bundle runs alone, with no node_modules beside it, as the plugin installs it', async () => {
  await using dir = await new TemporaryFiles().directory('update-docs-alone-');
  const alone = join(dir.path, 'plugin', 'update-docs.mjs');
  await mkdir(dirname(alone));
  await writeFile(alone, await readFile(BUNDLE));
  const repo = join(dir.path, 'repo');
  await mkdir(repo);
  git(repo, ['init', '-q']);

  const result = spawnSync(process.execPath, [alone, 'show', 'nothing'], {
    cwd: repo,
    encoding: 'utf8',
    env: { HOME: dir.path, PATH: process.env.PATH },
  });

  assert.match(
    result.stdout + result.stderr,
    /No library project is named "nothing"/,
  );
});
