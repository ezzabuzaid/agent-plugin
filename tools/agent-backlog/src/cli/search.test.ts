import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { TemporaryFiles } from '@zukhruf/fs';

const CLI = fileURLToPath(new URL('../cli.ts', import.meta.url));

// HOME points the CLI at a backlog in the test's own folder, and hides the
// login Keychain from security(1). The CLI gets no OPENROUTER_API_KEY, so no
// test reaches OpenRouter.
function agentBacklog(home: string, cwd: string, args: string[]) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => name !== 'OPENROUTER_API_KEY',
    ),
  );
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ['--no-warnings', CLI, ...args],
    { cwd, env: { ...env, HOME: home }, encoding: 'utf8' },
  );
  return { status, stdout, stderr };
}

async function gitRepository(root: string, name: string) {
  const directory = join(root, name);
  await mkdir(directory);
  execFileSync('git', ['init', '--quiet'], { cwd: directory });
  return directory;
}

function add(home: string, cwd: string, title: string) {
  const added = agentBacklog(home, cwd, [
    'add',
    title,
    '--kind',
    'defect',
    '--work-type',
    'unplanned',
    '--json',
  ]);
  assert.equal(added.status, 0, added.stdout);
  return JSON.parse(added.stdout).id;
}

test('list --search lists the items of the search index with their filters', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-search-',
  );
  const home = folder.path;
  const alpha = await gitRepository(home, 'alpha');
  const beta = await gitRepository(home, 'beta');
  const inAlpha = add(home, alpha, '@nx/dependency-checks errors in alpha');
  const inBeta = add(home, beta, '@nx/dependency-checks errors in beta');
  add(home, alpha, 'flaky reaper on CI');

  const everywhere = agentBacklog(home, alpha, [
    'list',
    '--all-repos',
    '--search',
    'dependency-checks',
    '--json',
  ]);
  const inRepository = agentBacklog(home, alpha, [
    'list',
    '--repo',
    'beta',
    '--search',
    'dependency-checks',
    '--json',
  ]);

  assert.equal(everywhere.status, 0, everywhere.stdout);
  assert.deepEqual(
    JSON.parse(everywhere.stdout)
      .map((item: { id: number }) => item.id)
      .sort(),
    [inAlpha, inBeta].sort(),
  );
  assert.deepEqual(
    JSON.parse(inRepository.stdout).map((item: { id: number }) => item.id),
    [inBeta],
  );
});

test('list --similar with no OpenRouter key fails and names both places for it', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-search-',
  );
  const home = folder.path;
  const alpha = await gitRepository(home, 'alpha');
  add(home, alpha, 'session ends after token expiry');

  const similar = agentBacklog(home, alpha, [
    'list',
    '--all-repos',
    '--similar',
    'user is signed out unexpectedly',
    '--json',
  ]);

  assert.equal(similar.status, 1);
  assert.match(
    similar.stdout,
    /OPENROUTER_API_KEY.*security add-generic-password -s openrouter -a agent-backlog/,
  );
});

test('list refuses --search with --similar, and --limit without --similar or below 1', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-search-',
  );
  const home = folder.path;
  const alpha = await gitRepository(home, 'alpha');

  const both = agentBacklog(home, alpha, [
    'list',
    '--search',
    'docker',
    '--similar',
    'docker',
  ]);
  const limitAlone = agentBacklog(home, alpha, ['list', '--limit', '3']);
  const zero = agentBacklog(home, alpha, [
    'list',
    '--similar',
    'docker',
    '--limit',
    '0',
  ]);

  assert.equal(both.status, 1);
  assert.match(both.stdout, /Use either --search or --similar, not both\./);
  assert.equal(limitAlone.status, 1);
  assert.match(limitAlone.stdout, /--limit counts the items of --similar/);
  assert.equal(zero.status, 1);
  assert.match(zero.stdout, /--limit takes a positive whole number; got "0"\./);
});

test('list --search lists the best match first', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-search-',
  );
  const home = folder.path;
  const alpha = await gitRepository(home, 'alpha');
  const medium = add(home, alpha, 'docker build fails on the arm64 runner');
  const best = add(home, alpha, 'docker docker');
  const worst = add(
    home,
    alpha,
    'docker build fails on the arm64 runner after the upgrade of the base image',
  );

  const found = agentBacklog(home, alpha, [
    'list',
    '--search',
    'docker',
    '--json',
  ]);

  assert.deepEqual(
    JSON.parse(found.stdout).map((item: { id: number }) => item.id),
    [best, medium, worst],
  );
});
