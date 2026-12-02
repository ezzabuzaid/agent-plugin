import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

const INSTALL = new URL('./install.sh', import.meta.url).pathname;
const SESSION = 'a1b2c3d4-0000-4000-8000-000000000000';

// A machine of its own: a HOME, a global git config the installer writes the hook
// into, and a TMPDIR that is a link (as macOS's /var/folders is), so the fixture
// repos below live outside it and the hook checks them.
function machine(root: string, session: string | undefined) {
  const home = join(root, 'home');
  mkdirSync(home);
  const tmp = join(root, 'tmp');
  mkdirSync(tmp);
  symlinkSync(tmp, join(root, 'tmp-link'));
  const config = join(root, 'gitconfig');
  writeFileSync(
    config,
    '[user]\n\tname = t\n\temail = t@example.invalid\n[init]\n\tdefaultBranch = main\n',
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
  const installed = spawnSync('sh', [INSTALL], {
    cwd: root,
    env,
    encoding: 'utf8',
  });
  assert.equal(installed.status, 0, installed.stderr);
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

test("allows an agent's push of a chosen commit in a repo under the temp folder, as a test suite's fixture pushes", () => {
  using dir = new TemporaryFiles().directorySync('push-guard-');
  const { git, tmp } = machine(dir.path, SESSION);
  const work = aheadOfRemote(dir.path, git, join(tmp, 'fixture'));
  assert.equal(git(work, 'push', '-q', 'origin', 'HEAD~1:main').status, 0);
});
