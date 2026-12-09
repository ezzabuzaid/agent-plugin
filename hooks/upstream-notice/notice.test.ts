import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

const NOTICE = realpathSync(new URL('./notice.ts', import.meta.url));
const INSTALL = realpathSync(new URL('./install.sh', import.meta.url));

// A machine as git sees it: a HOME and a user-level git config of its own, and
// the runner's env minus every git variable, so no real config leaks in.
// `session` is the clone a Claude Code session starts in; `peer` pushes to the
// same bare remote.
function machine(root: string) {
  const home = join(root, 'home');
  mkdirSync(home);
  const config = join(root, 'gitconfig');
  writeFileSync(
    config,
    '[user]\n\tname = t\n\temail = t@example.invalid\n[init]\n\tdefaultBranch = main\n',
  );
  const env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
    ),
    HOME: home,
    GIT_CONFIG_GLOBAL: config,
    GIT_CONFIG_NOSYSTEM: '1',
  };
  const git = (cwd: string, ...args: string[]) => {
    const result = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
    return result.stdout.trim();
  };
  const commit = (cwd: string, file: string, content: string) => {
    writeFileSync(join(cwd, file), content);
    git(cwd, 'add', file);
    git(cwd, 'commit', '-q', '-m', `${file}: ${content}`);
  };
  const remote = join(root, 'remote.git');
  git(root, 'init', '-q', '--bare', remote);
  const seed = join(root, 'seed');
  mkdirSync(seed);
  git(seed, 'init', '-q');
  commit(seed, 'shared.txt', 'one');
  git(seed, 'push', '-q', remote, 'main');
  const session = join(root, 'session');
  const peer = join(root, 'peer');
  git(root, 'clone', '-q', remote, session);
  git(root, 'clone', '-q', remote, peer);
  const notice = (cwd: string) =>
    spawnSync(process.execPath, [NOTICE], {
      cwd: root,
      env,
      encoding: 'utf8',
      input: JSON.stringify({
        session_id: '0b6c3f1e-5d2a-4c8e-9f7a-1e2d3c4b5a69',
        source: 'startup',
        cwd,
      }),
    });
  return { home, env, git, commit, session, peer, notice };
}

function context(stdout: string): string {
  const output = JSON.parse(stdout);
  assert.equal(output.hookSpecificOutput.hookEventName, 'SessionStart');
  return output.hookSpecificOutput.additionalContext;
}

test('a session behind its upstream hears the commit count and the incoming files', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);
  m.commit(m.peer, 'incoming.txt', 'two');
  m.commit(m.peer, 'shared.txt', 'three');
  m.git(m.peer, 'push', '-q', 'origin', 'main');

  const result = m.notice(m.session);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    context(result.stdout),
    'main is 2 commits behind origin/main. Incoming files: incoming.txt, shared.txt. Until they are merged, an edit to these files can conflict.',
  );
});

test('a run leaves the working tree, the index and HEAD as they were', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);
  m.commit(m.peer, 'shared.txt', 'two');
  m.git(m.peer, 'push', '-q', 'origin', 'main');
  writeFileSync(join(m.session, 'shared.txt'), 'edited by a live session');
  writeFileSync(join(m.session, 'staged.txt'), 'staged');
  m.git(m.session, 'add', 'staged.txt');
  const before = {
    head: m.git(m.session, 'rev-parse', 'HEAD'),
    branch: m.git(m.session, 'rev-parse', 'refs/heads/main'),
    status: m.git(m.session, 'status', '--porcelain'),
    index: m.git(m.session, 'ls-files', '--stage'),
  };

  const result = m.notice(m.session);

  assert.match(context(result.stdout), /^main is 1 commit behind/);
  assert.deepEqual(
    {
      head: m.git(m.session, 'rev-parse', 'HEAD'),
      branch: m.git(m.session, 'rev-parse', 'refs/heads/main'),
      status: m.git(m.session, 'status', '--porcelain'),
      index: m.git(m.session, 'ls-files', '--stage'),
    },
    before,
  );
  assert.equal(
    readFileSync(join(m.session, 'shared.txt'), 'utf8'),
    'edited by a live session',
  );
  assert.equal(
    m.git(m.session, 'rev-parse', 'origin/main'),
    m.git(m.peer, 'rev-parse', 'HEAD'),
  );
});

test('a session level with its upstream hears nothing', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);

  const result = m.notice(m.session);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('a session that diverged hears both the behind and the unpushed count', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);
  m.commit(m.peer, 'incoming.txt', 'two');
  m.git(m.peer, 'push', '-q', 'origin', 'main');
  m.commit(m.session, 'local-a.txt', 'a');
  m.commit(m.session, 'local-b.txt', 'b');

  const result = m.notice(m.session);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    context(result.stdout),
    'main has diverged from origin/main: 1 commit behind and 2 unpushed commits ahead. Incoming files: incoming.txt. Until they are merged, an edit to these files can conflict.',
  );
});

const REWRITTEN =
  'origin/main was rewritten: this checkout holds the old history. Move it onto origin/main before you work; a merge would bring the old history back.';

test('a session whose upstream was replaced by a history with no common commit hears that it was rewritten', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);
  const twin = m.git(
    m.peer,
    '-c',
    'user.email=new@example.invalid',
    'commit-tree',
    m.git(m.peer, 'rev-parse', 'HEAD^{tree}'),
    '-m',
    'shared.txt: one',
  );
  m.git(m.peer, 'push', '-q', 'origin', `+${twin}:refs/heads/main`);

  const result = m.notice(m.session);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(context(result.stdout), REWRITTEN);
});

test('a session whose pushed commits came back as rewritten twins hears that it was rewritten, not its incoming files', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);
  m.commit(m.peer, 'work.txt', 'by the old address');
  m.git(m.peer, 'push', '-q', 'origin', 'main');
  m.git(m.session, 'pull', '-q', '--ff-only');
  const twin = m.git(
    m.peer,
    '-c',
    'user.email=new@example.invalid',
    'commit-tree',
    m.git(m.peer, 'rev-parse', 'HEAD^{tree}'),
    '-p',
    'HEAD~1',
    '-m',
    'work.txt: by the old address',
  );
  m.git(m.peer, 'push', '-q', 'origin', `+${twin}:refs/heads/main`);

  const result = m.notice(m.session);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(context(result.stdout), REWRITTEN);
});

test('a session whose pulled commits came back squashed into one, on the same base, hears that it was rewritten', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);
  const base = m.git(m.peer, 'rev-parse', 'HEAD');
  m.commit(m.peer, 'x.txt', 'x');
  m.commit(m.peer, 'y.txt', 'y');
  m.git(m.peer, 'push', '-q', 'origin', 'main');
  m.git(m.session, 'pull', '-q', '--ff-only');
  const squashed = m.git(
    m.peer,
    'commit-tree',
    m.git(m.peer, 'rev-parse', 'HEAD^{tree}'),
    '-p',
    base,
    '-m',
    'x and y',
  );
  m.git(m.peer, 'push', '-q', 'origin', `+${squashed}:refs/heads/main`);

  const result = m.notice(m.session);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(context(result.stdout), REWRITTEN);
});

test('a session whose upstream was rewound to an ancestor of HEAD hears that it was rewritten, though it is not behind', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);
  const base = m.git(m.peer, 'rev-parse', 'HEAD');
  m.commit(m.peer, 'dropped.txt', 'gone upstream');
  m.git(m.peer, 'push', '-q', 'origin', 'main');
  m.git(m.session, 'pull', '-q', '--ff-only');
  m.git(m.peer, 'push', '-q', 'origin', `+${base}:refs/heads/main`);

  const result = m.notice(m.session);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(context(result.stdout), REWRITTEN);
});

test('the same change made in both checkouts on their own is not a rewrite: the session hears that it diverged', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);
  m.commit(m.peer, 'bump.txt', 'v2');
  m.git(m.peer, 'push', '-q', 'origin', 'main');
  writeFileSync(join(m.session, 'bump.txt'), 'v2');
  m.git(m.session, 'add', 'bump.txt');
  m.git(
    m.session,
    'commit',
    '-q',
    '--date=2020-01-01T00:00:00Z',
    '-m',
    'bump.txt: v2',
  );

  const result = m.notice(m.session);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    context(result.stdout),
    'main has diverged from origin/main: 1 commit behind and 1 unpushed commit ahead. Incoming files: bump.txt. Until they are merged, an edit to these files can conflict.',
  );
});

test('more than 20 incoming files are listed as 20 and a count of the rest', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);
  for (let index = 10; index < 33; index++) {
    writeFileSync(join(m.peer, `file-${index}.txt`), String(index));
  }
  m.git(m.peer, 'add', '.');
  m.git(m.peer, 'commit', '-q', '-m', 'many');
  m.git(m.peer, 'push', '-q', 'origin', 'main');

  const result = m.notice(m.session);

  const listed = Array.from({ length: 20 }, (_, i) => `file-${i + 10}.txt`);
  assert.match(
    context(result.stdout),
    new RegExp(`Incoming files: ${listed.join(', ')} \\(\\+3 more\\)\\. `),
  );
});

test('a folder outside any git repository hears nothing and exits 0', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);

  const result = m.notice(m.home);

  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('an unreachable upstream hears nothing and exits 0, even with a stale tracking ref behind', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);
  m.commit(m.peer, 'incoming.txt', 'two');
  m.git(m.peer, 'push', '-q', 'origin', 'main');
  m.git(m.session, 'fetch', '-q', 'origin');
  m.git(
    m.session,
    'remote',
    'set-url',
    'origin',
    join(dir.path, 'missing.git'),
  );

  const result = m.notice(m.session);

  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('a detached HEAD or a branch with no upstream hears nothing', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);
  m.commit(m.peer, 'incoming.txt', 'two');
  m.git(m.peer, 'push', '-q', 'origin', 'main');
  m.git(m.session, 'switch', '-q', '--detach');
  const detached = m.notice(m.session);
  m.git(m.session, 'switch', '-q', '-c', 'local');

  const local = m.notice(m.session);

  assert.deepEqual(
    [detached.status, detached.stdout, local.status, local.stdout],
    [0, '', 0, ''],
  );
});

test('install.sh registers the hook once, however often it runs', () => {
  using dir = new TemporaryFiles().directorySync('upstream-notice-');
  const m = machine(dir.path);
  const settings = join(m.home, '.claude', 'settings.json');
  mkdirSync(join(m.home, '.claude'));
  writeFileSync(settings, JSON.stringify({ model: 'kept' }));

  const runs = [1, 2].map(() =>
    spawnSync('sh', [INSTALL], { cwd: dir.path, env: m.env, encoding: 'utf8' }),
  );

  assert.deepEqual(
    runs.map((run) => [run.status, run.stderr]),
    [
      [0, ''],
      [0, ''],
    ],
  );
  assert.deepEqual(JSON.parse(readFileSync(settings, 'utf8')), {
    model: 'kept',
    hooks: {
      SessionStart: [
        {
          matcher: 'startup|resume',
          hooks: [
            { type: 'command', command: `node '${NOTICE}'`, timeout: 15 },
          ],
        },
      ],
    },
  });
});
