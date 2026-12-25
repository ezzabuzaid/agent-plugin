import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

const INSTALL = realpathSync(new URL('./install.ts', import.meta.url));
const GIT_HOOKS = realpathSync(new URL('../', import.meta.url));
const SESSION = '5f0e2d1c-3b4a-4c5d-8e6f-7a8b9c0d1e2f';
const AN_HOUR_AGO = new Date(Date.now() - 60 * 60 * 1000);

// A machine of its own: a HOME, a global git config that GIT_CONFIG_GLOBAL names, the
// plugin's data folder and Claude Code's config folder, which hooks.json passes as
// "${CLAUDE_CONFIG_DIR:-$HOME/.claude}". No variable of the runner's git or session reaches
// the installer.
function machine(root: string, claudeConfig = join(root, 'home', '.claude')) {
  const home = join(root, 'home');
  mkdirSync(home);
  const config = join(root, 'gitconfig');
  writeFileSync(
    config,
    '[user]\n\tname = t\n\temail = t@example.invalid\n[init]\n\tdefaultBranch = main\n',
  );
  const data = join(root, 'data');
  const env = {
    PATH: process.env['PATH'],
    HOME: home,
    GIT_CONFIG_GLOBAL: config,
    GIT_CONFIG_NOSYSTEM: '1',
  };
  const install = (installer = INSTALL) => {
    const result = spawnSync(
      process.execPath,
      [installer, data, claudeConfig],
      {
        cwd: root,
        env,
        encoding: 'utf8',
      },
    );
    assert.equal(result.status, 0, result.stderr);
    return result;
  };
  const hooks = () =>
    spawnSync(
      'git',
      ['config', '--file', config, '--get-regexp', String.raw`^hook\.`],
      { encoding: 'utf8' },
    )
      .stdout.trimEnd()
      .split('\n')
      .toSorted();
  const copies = () => readdirSync(join(data, 'git-hooks')).toSorted();
  const marker = join(claudeConfig, 'ledger', 'installed-at');
  return { home, config, data, env, install, hooks, copies, marker };
}

// The registration of the hooks' copy in a folder, as `git config --get-regexp` sorts it.
function registration(copy: string) {
  return [
    `hook.push-guard.command sh '${copy}/push-guard/hook.sh'`,
    'hook.push-guard.event pre-push',
    `hook.session-ledger-commit.command sh '${copy}/session-ledger/hook.sh' post-commit`,
    'hook.session-ledger-commit.event post-commit',
    `hook.session-ledger-ref.command sh '${copy}/session-ledger/hook.sh' reference-transaction`,
    'hook.session-ledger-ref.event reference-transaction',
  ];
}

// The plugin's git-hooks folder as a plugin cache holds it, which a test can change or delete.
function pluginCopy(root: string) {
  const folder = join(root, 'plugin', 'git-hooks');
  cpSync(GIT_HOOKS, folder, {
    recursive: true,
    filter: (source) =>
      !/\/(?:node_modules|out-tsc)(?:\/|$)|test-results\.xml$/.test(source),
  });
  return { folder, installer: join(folder, 'installer', 'install.ts') };
}

test('a fresh install copies the hooks into the data folder, registers them in the global config and writes installed-at', async () => {
  await using root = await new TemporaryFiles().directory('git-hooks-');
  const m = machine(root.path);

  const result = m.install();

  const [id] = m.copies();
  assert.match(id ?? '', /^[0-9a-f]{16}$/);
  assert.deepEqual(m.copies(), [id]);
  const copy = join(m.data, 'git-hooks', id ?? '');
  const runtime = [
    'push-guard/hook.sh',
    'session-ledger/hook.sh',
    'session-ledger/ledger.ts',
  ];
  assert.deepEqual(
    runtime.map((file) => ({ file, bytes: readFileSync(join(copy, file)) })),
    runtime.map((file) => ({
      file,
      bytes: readFileSync(join(GIT_HOOKS, file)),
    })),
  );
  assert.deepEqual(m.hooks(), registration(copy));
  assert.equal(result.stdout, '');
  const marker = readFileSync(m.marker, 'utf8');
  assert.match(marker, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\n$/);
  const at = Date.parse(marker.trimEnd());
  assert.ok(at > Date.now() - 60_000, marker);
  assert.ok(at <= Date.now(), marker);
});

test('installed-at goes to the Claude config folder of the second argument, not under HOME', async () => {
  await using root = await new TemporaryFiles().directory('git-hooks-');
  const claudeConfig = join(root.path, 'pool', 'claude-2');
  const m = machine(root.path, claudeConfig);

  m.install();

  assert.match(
    readFileSync(join(claudeConfig, 'ledger', 'installed-at'), 'utf8'),
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\n$/,
  );
  assert.deepEqual(readdirSync(m.home), []);
});

test('an install without the Claude config folder fails with its usage and registers nothing', async () => {
  await using root = await new TemporaryFiles().directory('git-hooks-');
  const m = machine(root.path);

  const result = spawnSync(process.execPath, [INSTALL, m.data], {
    cwd: root.path,
    env: m.env,
    encoding: 'utf8',
  });

  assert.equal(result.status, 1);
  assert.equal(
    result.stderr,
    'usage: node install.ts <data dir> <claude config dir>\n',
  );
  assert.deepEqual(m.hooks(), ['']);
});

test('a second run with the same hooks changes neither the data folder, the config nor installed-at', async () => {
  await using root = await new TemporaryFiles().directory('git-hooks-');
  const m = machine(root.path);
  m.install();
  const config = readFileSync(m.config, 'utf8');
  const copies = m.copies();
  const marker = readFileSync(m.marker, 'utf8');

  const second = m.install();

  assert.equal(readFileSync(m.config, 'utf8'), config);
  assert.deepEqual(m.copies(), copies);
  assert.equal(readFileSync(m.marker, 'utf8'), marker);
  assert.equal(second.stderr, '');
});

test('a change of the hooks moves the config to a new copy; the old copy stays for ten minutes after the move, then goes', async () => {
  await using root = await new TemporaryFiles().directory('git-hooks-');
  const m = machine(root.path);
  const plugin = pluginCopy(root.path);
  m.install(plugin.installer);
  const old = m.copies();
  assert.equal(old.length, 1);
  const oldCopy = join(m.data, 'git-hooks', ...old);
  // Old as a folder, but the config names it until the next run moves it away.
  utimesSync(oldCopy, AN_HOUR_AGO, AN_HOUR_AGO);
  const marker = readFileSync(m.marker, 'utf8');
  appendFileSync(join(plugin.folder, 'push-guard', 'hook.sh'), '# changed\n');

  m.install(plugin.installer);
  const afterMove = m.copies();
  m.install(plugin.installer);
  const afterRerun = m.copies();
  utimesSync(oldCopy, AN_HOUR_AGO, AN_HOUR_AGO);
  m.install(plugin.installer);

  const fresh = afterMove.find((id) => !old.includes(id)) ?? '';
  assert.match(fresh, /^[0-9a-f]{16}$/);
  assert.deepEqual(afterMove, [...old, fresh].toSorted());
  assert.deepEqual(afterRerun, afterMove);
  assert.deepEqual(m.copies(), [fresh]);
  assert.deepEqual(m.hooks(), registration(join(m.data, 'git-hooks', fresh)));
  assert.equal(readFileSync(m.marker, 'utf8'), marker);
});

test('a copy that the config names stays however old it is', async () => {
  await using root = await new TemporaryFiles().directory('git-hooks-');
  const m = machine(root.path);
  const plugin = pluginCopy(root.path);
  m.install(plugin.installer);
  const [old] = m.copies();
  appendFileSync(join(plugin.folder, 'push-guard', 'hook.sh'), '# changed\n');
  m.install(plugin.installer);
  const oldCommand = `sh '${join(m.data, 'git-hooks', old ?? '')}/push-guard/hook.sh'`;
  spawnSync('git', [
    'config',
    '--file',
    m.config,
    'hook.hand-made.command',
    oldCommand,
  ]);
  utimesSync(join(m.data, 'git-hooks', old ?? ''), AN_HOUR_AGO, AN_HOUR_AGO);

  m.install(plugin.installer);

  assert.equal(m.copies().length, 2);
  assert.ok(m.copies().includes(old ?? ''));
});

test('the registration that pointed into the checkout moves to the copy and keeps installed-at', async () => {
  await using root = await new TemporaryFiles().directory('git-hooks-');
  const m = machine(root.path);
  // The registration that hooks/<name>/install.sh wrote before the personal plugin installed
  // the hooks.
  const checkout = join(root.path, 'agent-plugin', 'hooks');
  appendFileSync(
    m.config,
    [
      `[hook "session-ledger-commit"]\n\tevent = post-commit\n\tcommand = sh '${checkout}/session-ledger/hook.sh' post-commit\n`,
      `[hook "session-ledger-ref"]\n\tevent = reference-transaction\n\tcommand = sh '${checkout}/session-ledger/hook.sh' reference-transaction\n`,
      `[hook "push-guard"]\n\tevent = pre-push\n\tcommand = sh '${checkout}/push-guard/hook.sh'\n`,
    ].join(''),
  );
  mkdirSync(dirname(m.marker), { recursive: true });
  writeFileSync(m.marker, '2026-11-26T09:00:00Z\n');

  const result = m.install();

  const [id] = m.copies();
  assert.deepEqual(
    m.hooks(),
    registration(join(m.data, 'git-hooks', id ?? '')),
  );
  assert.equal(readFileSync(m.marker, 'utf8'), '2026-11-26T09:00:00Z\n');
  assert.match(
    result.stderr,
    /^git-hooks: session-ledger-commit, session-ledger-ref, push-guard now run from /,
  );
});

test("a commit runs the installed session ledger from the data folder after the plugin's folder is gone", async () => {
  await using root = await new TemporaryFiles().directory('git-hooks-');
  const m = machine(root.path);
  const plugin = pluginCopy(root.path);
  m.install(plugin.installer);
  rmSync(join(root.path, 'plugin'), { recursive: true });
  // A TMPDIR of its own, so the hook does not take the work repo for a test fixture.
  const tmp = join(root.path, 'tmp');
  mkdirSync(tmp);
  const work = join(root.path, 'work');
  mkdirSync(work);
  const env = { ...m.env, TMPDIR: tmp, CLAUDE_CODE_SESSION_ID: SESSION };
  const git = (...args: string[]) => {
    const result = spawnSync('git', args, {
      cwd: work,
      env,
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
    return result;
  };
  git('init', '-q');
  writeFileSync(join(work, 'a'), 'one');
  git('add', 'a');

  const commit = git('commit', '-q', '-m', 'one');

  assert.equal(commit.stderr, '');
  const sha = git('rev-parse', 'HEAD').stdout.trim();
  const lines = readFileSync(
    join(m.home, '.claude', 'ledger', `${SESSION}.jsonl`),
    'utf8',
  )
    .trimEnd()
    .split('\n')
    .map((line): unknown => JSON.parse(line));
  assert.partialDeepStrictEqual(lines, [
    { session: SESSION, kind: 'commit', sha, ref: 'refs/heads/main' },
  ]);
});
