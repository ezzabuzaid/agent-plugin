import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';

const HOOK = realpathSync(new URL('./hook.sh', import.meta.url));
const SESSION = 'a1b2c3d4-0000-4000-8000-000000000000';

// A machine of its own: a HOME, a global git config that registers this folder's
// hook.sh as the personal plugin's git-hooks installer registers its copy, and a
// TMPDIR that is a link (as macOS's /var/folders is), so the fixture repos below
// live outside it and the hook checks them.
function machine(root: string, session: string | undefined) {
  const home = join(root, 'home');
  mkdirSync(home);
  const tmp = join(root, 'tmp');
  mkdirSync(tmp);
  symlinkSync(tmp, join(root, 'tmp-link'));
  const config = join(root, 'gitconfig');
  writeFileSync(
    config,
    [
      '[user]\n\tname = t\n\temail = t@example.invalid\n[init]\n\tdefaultBranch = main\n',
      `[hook "push-guard"]\n\tcommand = sh '${HOOK}'\n\tevent = pre-push\n`,
    ].join(''),
  );
  const env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([key]) => !key.startsWith('GIT_') && key !== 'CLAUDE_CODE_SESSION_ID',
      ),
    ),
    HOME: home,
    TMPDIR: join(root, 'tmp-link'),
    GIT_CONFIG_GLOBAL: config,
    GIT_CONFIG_NOSYSTEM: '1',
    ...(session === undefined ? {} : { CLAUDE_CODE_SESSION_ID: session }),
  };
  const git = (cwd: string, ...args: string[]) =>
    spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  return { git, tmp };
}

// A work repo two commits ahead of its bare remote's main.
function aheadOfRemote(
  root: string,
  git: ReturnType<typeof machine>['git'],
  work = join(root, 'work'),
) {
  const remote = join(root, 'remote.git');
  assert.equal(git(root, 'init', '-q', '--bare', remote).status, 0);
  mkdirSync(work, { recursive: true });
  git(work, 'init', '-q');
  git(work, 'remote', 'add', 'origin', remote);
  const commit = (name: string) => {
    writeFileSync(join(work, name), name);
    git(work, 'add', '--', name);
    assert.equal(
      git(work, 'commit', '-q', '--only', '-m', name, '--', name).status,
      0,
    );
  };
  commit('a');
  assert.equal(git(work, 'push', '-q', 'origin', 'main').status, 0);
  commit('b');
  commit('c');
  return work;
}

const REFUSED =
  /push-guard: this pushes a chosen commit \(.+\) to refs\/heads\/main[\s\S]*git push origin main/;

// Ezz, 2026-11-30: "I don't want the agent to specify commits to push. I want them to
// push everything regardless if the commits belong to another session." In the 30
// days before, agents pushed a chosen commit 216 times in 31 sessions.
test("refuses an agent's push of a chosen commit, a relative ref or a detached HEAD, and moves nothing on the remote", () => {
  using dir = new TemporaryFiles().directorySync('push-guard-');
  const { git } = machine(dir.path, SESSION);
  const work = aheadOfRemote(dir.path, git);
  const before = git(work, 'ls-remote', 'origin', 'refs/heads/main').stdout;
  const sha = git(work, 'rev-parse', 'HEAD~1').stdout.trim();

  for (const spec of [`${sha}:main`, `${sha}:refs/heads/main`, 'HEAD~1:main']) {
    const push = git(work, 'push', 'origin', spec);
    assert.notEqual(push.status, 0, spec);
    assert.match(push.stderr, REFUSED, spec);
  }
  git(work, 'checkout', '-q', '--detach', 'HEAD~1');
  const detached = git(work, 'push', 'origin', 'HEAD:main');
  assert.notEqual(detached.status, 0);
  assert.match(detached.stderr, REFUSED);
  assert.equal(
    git(work, 'ls-remote', 'origin', 'refs/heads/main').stdout,
    before,
  );
});

test("allows an agent's push of the whole branch, by name or as HEAD on it, its delete of a branch, and a human's push of a chosen commit", () => {
  using dir = new TemporaryFiles().directorySync('push-guard-');
  const agent = machine(dir.path, SESSION);
  const work = aheadOfRemote(dir.path, agent.git);
  assert.equal(
    agent.git(work, 'push', '--dry-run', 'origin', 'main').status,
    0,
  );
  assert.equal(
    agent.git(work, 'push', '--dry-run', 'origin', 'HEAD:main').status,
    0,
  );
  assert.equal(agent.git(work, 'push', '-q', 'origin', 'main').status, 0);
  // A delete pushes no commit, so it is not a chosen one.
  assert.equal(
    agent.git(join(dir.path, 'remote.git'), 'branch', 'old', 'main').status,
    0,
  );
  assert.equal(
    agent.git(work, 'push', '-q', 'origin', '--delete', 'old').status,
    0,
  );

  using humanDir = new TemporaryFiles().directorySync('push-guard-');
  const human = machine(humanDir.path, undefined);
  const humanWork = aheadOfRemote(humanDir.path, human.git);
  assert.equal(
    human.git(humanWork, 'push', '-q', 'origin', 'HEAD~1:main').status,
    0,
  );
});

const WORK = 'work@example.invalid';
const WORK_REMOTE = 'dev.azure.example/Work';

// Writes a file and commits it, as `email` (author and committer) unless `author`
// names someone else.
function commitAs(
  git: ReturnType<typeof machine>['git'],
  work: string,
  name: string,
  email: string,
  author?: string,
) {
  writeFileSync(join(work, name), name);
  git(work, 'add', '--', name);
  const result = git(
    work,
    '-c',
    `user.email=${email}`,
    'commit',
    '-q',
    ...(author === undefined ? [] : [`--author=${author}`]),
    '-m',
    name,
    '--',
    name,
  );
  assert.equal(result.status, 0, result.stderr);
}

const CARRIES =
  /push-guard: refs\/heads\/main carries commits by work@example\.invalid/;

// Ezz, 2026-12-08: the work address is for work repos only. Months of personal commits
// went out with it, and history rewritten off a remote comes back with the next
// merge pull, so the rule holds for every push, a human's too.
void test.each(
  [
    { pusher: 'a human', session: undefined, as: 'author', author: undefined },
    {
      pusher: 'a human',
      session: undefined,
      as: 'committer',
      author: 't <t@example.invalid>',
    },
    { pusher: 'an agent', session: SESSION, as: 'author', author: undefined },
    {
      pusher: 'an agent',
      session: SESSION,
      as: 'committer',
      author: 't <t@example.invalid>',
    },
  ],
  (row) =>
    test(`refuses ${row.pusher}'s push of a commit with the work address as ${row.as} to a remote outside the work remotes, and moves nothing on the remote`, () => {
      using dir = new TemporaryFiles().directorySync('push-guard-');
      const { git } = machine(dir.path, row.session);
      const work = aheadOfRemote(dir.path, git);
      git(work, 'config', '--global', 'push-guard.workEmail', WORK);
      git(work, 'config', '--global', 'push-guard.workRemote', WORK_REMOTE);
      commitAs(git, work, 'w', WORK, row.author);
      const before = git(work, 'ls-remote', 'origin', 'refs/heads/main').stdout;

      const push = git(work, 'push', 'origin', 'main');

      assert.notEqual(push.status, 0);
      assert.match(push.stderr, CARRIES);
      assert.equal(
        git(work, 'ls-remote', 'origin', 'refs/heads/main').stdout,
        before,
      );
    }),
);

test('refuses a merge pull that brings back history rewritten off the remote, and a force push from a checkout that has not fetched the rewrite', () => {
  using dir = new TemporaryFiles().directorySync('push-guard-');
  const { git } = machine(dir.path, undefined);
  const old = aheadOfRemote(dir.path, git);
  commitAs(git, old, 'w', WORK);
  assert.equal(git(old, 'push', '-q', 'origin', 'main').status, 0);

  // The rewrite: another checkout replaces the work-address commit and forces it.
  const rewritten = join(dir.path, 'rewritten');
  assert.equal(
    git(dir.path, 'clone', '-q', join(dir.path, 'remote.git'), rewritten)
      .status,
    0,
  );
  git(rewritten, 'reset', '-q', '--hard', 'HEAD~1');
  commitAs(git, rewritten, 'w2', 't@example.invalid');
  assert.equal(
    git(rewritten, 'push', '-q', '--force', 'origin', 'main').status,
    0,
  );
  const after = git(old, 'ls-remote', 'origin', 'refs/heads/main').stdout;

  git(old, 'config', '--global', 'push-guard.workEmail', WORK);
  const force = git(old, 'push', '--force', 'origin', 'main');
  assert.notEqual(force.status, 0);
  assert.match(force.stderr, CARRIES);

  assert.equal(
    git(old, 'pull', '-q', '--no-rebase', '--no-edit', 'origin', 'main').status,
    0,
  );
  const merged = git(old, 'push', 'origin', 'main');
  assert.notEqual(merged.status, 0);
  assert.match(merged.stderr, CARRIES);
  assert.equal(
    git(old, 'ls-remote', 'origin', 'refs/heads/main').stdout,
    after,
  );
});

test('allows the work address to a work remote, a new branch whose work-address commits the remote already has, and every push when no work address is set', () => {
  using dir = new TemporaryFiles().directorySync('push-guard-');
  const { git } = machine(dir.path, undefined);
  const work = aheadOfRemote(dir.path, git);
  commitAs(git, work, 'w', WORK);
  assert.equal(git(work, 'push', '-q', 'origin', 'main').status, 0);

  git(work, 'config', '--global', 'push-guard.workEmail', WORK);
  git(work, 'config', '--global', 'push-guard.workRemote', 'remote.git');
  commitAs(git, work, 'w2', WORK);
  assert.equal(git(work, 'push', '-q', 'origin', 'main').status, 0);

  git(work, 'config', '--global', '--unset-all', 'push-guard.workRemote');
  git(work, 'config', '--global', 'push-guard.workRemote', WORK_REMOTE);
  git(work, 'checkout', '-q', '-b', 'feature');
  commitAs(git, work, 'f', 't@example.invalid');
  assert.equal(git(work, 'push', '-q', 'origin', 'feature').status, 0);
});

test("allows an agent's push of a chosen commit in a repo under the temp folder, as a test suite's fixture pushes", () => {
  using dir = new TemporaryFiles().directorySync('push-guard-');
  const { git, tmp } = machine(dir.path, SESSION);
  const work = aheadOfRemote(dir.path, git, join(tmp, 'fixture'));
  assert.equal(git(work, 'push', '-q', 'origin', 'HEAD~1:main').status, 0);
});
