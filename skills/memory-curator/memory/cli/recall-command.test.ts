import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, symlink, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

import { MODEL_CACHE_DIR } from '../model-cache.ts';

const run = promisify(execFile);
const cli = join(import.meta.dirname, '..', 'cli.ts');

// The environment of a recall under a temporary HOME: its cache, and so its index, is the
// HOME's own, and its model folder links to the shared models, so none is downloaded again.
async function recallEnvironment(home: string): Promise<NodeJS.ProcessEnv> {
  const cache = join(home, '.cache', 'memory-curator');
  await mkdir(cache, { recursive: true });
  await symlink(MODEL_CACHE_DIR, join(cache, 'transformers'), 'dir');
  const environment: NodeJS.ProcessEnv = { ...process.env, HOME: home };
  delete environment.XDG_CACHE_HOME;
  return environment;
}

test('recall with the reranker prints its results as JSON and exits 0', async () => {
  await using home = await new TemporaryFiles().directory('memory-recall-');
  const memoryDir = join(
    home.path,
    '.claude',
    'projects',
    '-Users-someone-Desktop-app',
    'memory',
  );
  await mkdir(memoryDir, { recursive: true });
  await writeFile(
    join(memoryDir, 'feedback_triage_before_fix.md'),
    '---\nname: triage-before-fix\ndescription: triage a bug before fixing it\ntype: feedback\n---\nReproduce and measure impact before you fix.\n',
  );
  await writeFile(
    join(memoryDir, 'reference_soup.md'),
    '---\nname: pumpkin-soup\ndescription: a soup recipe\ntype: reference\n---\nPumpkin soup with ginger.\n',
  );

  const { stdout } = await run(
    process.execPath,
    [cli, 'recall', 'triage a bug before fixing it', '--json'],
    { env: await recallEnvironment(home.path) },
  );

  const results = JSON.parse(stdout);
  assert.match(JSON.stringify(results[0]), /feedback_triage_before_fix/);
});

// Golden order captured 2026-12-07 from recall before its settings became a typed RecallSettings
// (agent-plugin #7435): the default settings must keep ranking this corpus exactly so.
const goldenCorpus = [
  [
    'feedback_triage_before_fix',
    'triage-before-fix',
    'triage a bug before fixing it',
    'feedback',
    'Reproduce the failure, measure its impact, then fix, defer with a condition, or close.',
  ],
  [
    'feedback_tests_aaa',
    'tests-aaa',
    'tests are arrange act assert with no lifecycle hooks',
    'feedback',
    'Write self-contained tests; teardown in try/finally or await using.',
  ],
  [
    'project_notification_router',
    'notification-router',
    'the notification router wakes a waiting session',
    'project',
    'A Stop hook waits; a macOS notification wakes the session that waits for it.',
  ],
  [
    'reference_claude_pool',
    'claude-pool',
    'plain claude routes through one pool on devbox',
    'reference',
    'The pool moves a session to a working subscription on a weekly limit.',
  ],
  [
    'feedback_no_backward_compat',
    'no-backward-compat',
    'no backward compatibility, force consumers into the package design',
    'feedback',
    'Break the API, migrate the data, no shims or aliases.',
  ],
  [
    'project_sqlite_wal',
    'sqlite-wal',
    'sqlite database is locked on first open with WAL',
    'project',
    'Set busy_timeout before journal_mode=WAL; concurrent first opens race.',
  ],
  [
    'feedback_bug_report_reproduce',
    'bug-report-reproduce',
    'when given a bug report reproduce it first',
    'feedback',
    'Point at logs and failing tests, then resolve them without hand-holding.',
  ],
  [
    'reference_soup',
    'pumpkin-soup',
    'a soup recipe',
    'reference',
    'Pumpkin soup with ginger.',
  ],
] as const;

const recallGolden = async (flags: string[]) => {
  await using home = await new TemporaryFiles().directory('memory-recall-');
  const memoryDir = join(
    home.path,
    '.claude',
    'projects',
    '-Users-someone-Desktop-app',
    'memory',
  );
  await mkdir(memoryDir, { recursive: true });
  // recall loads a folder's memories newest first, and two of these share no word with the
  // query, so their order follows the load order: each file gets its own mtime, one second
  // apart in writing order, as files that Claude Code wrote over time have.
  for (const [
    position,
    [file, name, description, type, body],
  ] of goldenCorpus.entries()) {
    const path = join(memoryDir, `${file}.md`);
    await writeFile(
      path,
      `---\nname: ${name}\ndescription: ${description}\ntype: ${type}\n---\n${body}\n`,
    );
    const written = new Date(Date.UTC(2026, 11, 7, 12, 0, position));
    await utimes(path, written, written);
  }
  const { stdout } = await run(
    process.execPath,
    [cli, 'recall', '--json', ...flags, 'how to handle a bug report'],
    { env: await recallEnvironment(home.path) },
  );
  const results: unknown = JSON.parse(stdout);
  assert.ok(Array.isArray(results), 'recall --json prints an array');
  return results.map((result: unknown) => {
    assert.ok(
      typeof result === 'object' &&
        result !== null &&
        'file' in result &&
        typeof result.file === 'string',
      'each result names its file',
    );
    return result.file;
  });
};

test('recall with the default settings ranks the golden corpus as it did before the settings refactor', async () => {
  assert.deepEqual(await recallGolden([]), [
    'feedback_bug_report_reproduce.md',
    'feedback_triage_before_fix.md',
    'project_notification_router.md',
    'feedback_tests_aaa.md',
    'feedback_no_backward_compat.md',
    'reference_soup.md',
    'reference_claude_pool.md',
    'project_sqlite_wal.md',
  ]);
});

// Without the reranker, six of these memories share no word with the query, so their BM25 rank
// is their load order (agent-plugin #7443). The order below is the one this fixed-mtime fixture
// loads; the pre-refactor recall gave the golden of an unfixed fixture, and the refactor kept its
// tie rules (a stable BM25 sort by position, RRF ties by position), reproduced in three runs.
test('recall without the reranker ranks the golden corpus as it did before the settings refactor', async () => {
  assert.deepEqual(await recallGolden(['--no-rerank']), [
    'feedback_bug_report_reproduce.md',
    'feedback_triage_before_fix.md',
    'reference_claude_pool.md',
    'feedback_no_backward_compat.md',
    'project_notification_router.md',
    'project_sqlite_wal.md',
    'feedback_tests_aaa.md',
    'reference_soup.md',
  ]);
});

test('two recall processes started at once over a new index both exit 0 with results', async () => {
  await using home = await new TemporaryFiles().directory('memory-recall-');
  const memoryDir = join(
    home.path,
    '.claude',
    'projects',
    '-Users-someone-Desktop-app',
    'memory',
  );
  await mkdir(memoryDir, { recursive: true });
  for (const [file, name, description, type, body] of goldenCorpus)
    await writeFile(
      join(memoryDir, `${file}.md`),
      `---\nname: ${name}\ndescription: ${description}\ntype: ${type}\n---\n${body}\n`,
    );
  const env = await recallEnvironment(home.path);
  const recall = () =>
    run(
      process.execPath,
      [cli, 'recall', '--json', '--no-rerank', 'how to handle a bug report'],
      { env },
    );

  const outputs = await Promise.all([recall(), recall()]);

  assert.deepEqual(
    outputs.map(({ stdout }) => {
      const results: unknown = JSON.parse(stdout);
      return Array.isArray(results) ? results.length : results;
    }),
    [8, 8],
  );
});
