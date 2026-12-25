import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

const LEDGER = realpathSync(new URL('./ledger.ts', import.meta.url));
const HOOK = realpathSync(new URL('./hook.sh', import.meta.url));
const SESSION = '0b6c3f1e-5d2a-4c8e-9f7a-1e2d3c4b5a69';

// A machine as git sees it: a HOME of its own, a user-level config that
// registers the ledger as the personal plugin's git-hooks installer does with
// Ezz's --global config (with this folder's hook.sh), and its installed-at, a
// TMPDIR of its own (so the fixture repos are not in the system temp folder
// for the hook) given through a symlink, as macOS gives /var/folders for
// /private/var/folders, and a `node` first on PATH that logs each start before it
// runs the real node. Every git call gets this env object, so no real config,
// git variable, session id or Claude config folder leaks in; a test that gives
// claudeConfigDir sets CLAUDE_CONFIG_DIR to it.
function machine(
  root: string,
  session: string | undefined,
  claudeConfigDir?: string,
) {
  const home = join(root, 'home');
  mkdirSync(home);
  const tmp = join(root, 'tmp');
  mkdirSync(tmp);
  symlinkSync(tmp, join(root, 'tmp-link'));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const starts = join(root, 'node-starts');
  writeFileSync(
    join(bin, 'node'),
    `#!/bin/sh\nprintf '%s\\n' "$*" >> '${starts}'\nexec '${process.execPath}' "$@"\n`,
    { mode: 0o755 },
  );
  const path = process.env['PATH'];
  if (path === undefined) throw new Error('the runner has no PATH');
  const config = join(root, 'gitconfig');
  writeFileSync(
    config,
    [
      '[user]\n\tname = t\n\temail = t@example.invalid\n[init]\n\tdefaultBranch = main\n',
      `[hook "session-ledger-commit"]\n\tcommand = sh '${HOOK}' post-commit\n\tevent = post-commit\n`,
      `[hook "session-ledger-ref"]\n\tcommand = sh '${HOOK}' reference-transaction\n\tevent = reference-transaction\n`,
    ].join(''),
  );
  const ledgerDir = join(home, '.claude', 'ledger');
  mkdirSync(ledgerDir, { recursive: true });
  writeFileSync(join(ledgerDir, 'installed-at'), '2026-11-26T00:00:00Z\n');
  // The runner's env minus every git variable, the runner's own session id and
  // its Claude config folder (a claude-pool session sets one).
  const env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([key]) =>
          !key.startsWith('GIT_') &&
          key !== 'CLAUDE_CODE_SESSION_ID' &&
          key !== 'CLAUDE_CONFIG_DIR',
      ),
    ),
    HOME: home,
    TMPDIR: join(root, 'tmp-link'),
    PATH: `${bin}:${path}`,
    GIT_CONFIG_GLOBAL: config,
    GIT_CONFIG_NOSYSTEM: '1',
    ...(session === undefined ? {} : { CLAUDE_CODE_SESSION_ID: session }),
    ...(claudeConfigDir === undefined
      ? {}
      : { CLAUDE_CONFIG_DIR: claudeConfigDir }),
  };
  const run = (cwd: string, ...args: string[]) =>
    spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  const git = (cwd: string, ...args: string[]) => {
    const result = run(cwd, ...args);
    assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
    return result.stdout.trim();
  };
  const ledger = () => {
    if (session === undefined) throw new Error('a machine with no session');
    return readLedger(join(ledgerDir, `${session}.jsonl`));
  };
  const nodeStarts = () =>
    existsSync(starts)
      ? readFileSync(starts, 'utf8').trimEnd().split('\n')
      : [];
  return {
    home,
    tmp,
    run,
    git,
    ledgerDir,
    ledger,
    nodeStarts,
  };
}

type LedgerLine = Record<string, unknown> & { at: string };

function readLedger(path: string): LedgerLine[] {
  return readFileSync(path, 'utf8')
    .trimEnd()
    .split('\n')
    .map((line) => {
      const fact: unknown = JSON.parse(line);
      if (
        typeof fact !== 'object' ||
        fact === null ||
        !('at' in fact) ||
        typeof fact.at !== 'string'
      )
        throw new TypeError(`not a ledger line: ${line}`);
      return { ...fact, at: fact.at };
    });
}

// A work repo with one commit and a local bare remote named origin.
function workWithRemote(
  root: string,
  git: (cwd: string, ...args: string[]) => string,
  work = join(root, 'work'),
) {
  const remote = join(root, 'remote.git');
  git(root, 'init', '-q', '--bare', remote);
  mkdirSync(work, { recursive: true });
  git(work, 'init', '-q');
  git(work, 'remote', 'add', 'origin', remote);
  commit(git, work, 'a', 'one');
  return { work, remote };
}

function commit(
  git: (cwd: string, ...args: string[]) => string,
  cwd: string,
  file: string,
  message: string,
) {
  writeFileSync(join(cwd, file), message);
  git(cwd, 'add', file);
  git(cwd, 'commit', '-q', '-m', message);
  return git(cwd, 'rev-parse', 'HEAD');
}

test('a rejected push writes nothing: the remote kept its own head, so no tracking ref moved', () => {
  using dir = new TemporaryFiles().directorySync('session-ledger-');
  const m = machine(dir.path, SESSION);
  const { work, remote } = workWithRemote(dir.path, m.git);
  m.git(work, 'push', '-q', 'origin', 'main');
  const peer = join(dir.path, 'peer');
  m.git(dir.path, 'clone', '-q', remote, peer);
  commit(m.git, peer, 'b', 'peer');
  m.git(peer, 'push', '-q');
  commit(m.git, work, 'c', 'mine');
  const lines = m.ledger().length;

  const push = m.run(work, 'push', '-q', 'origin', 'main');

  assert.notEqual(
    push.status,
    0,
    'the push must be rejected as non-fast-forward',
  );
  assert.equal(m.ledger().length, lines);
});

test('a push writes one ref line for refs/remotes/origin/main with the pushed sha, by push, and nothing for the bare remote', () => {
  using dir = new TemporaryFiles().directorySync('session-ledger-');
  const m = machine(dir.path, SESSION);
  const { work } = workWithRemote(dir.path, m.git);
  const head = m.git(work, 'rev-parse', 'HEAD');

  // The second refspec lands under refs/remotes/ of the bare remote, so its receive-pack has a line to record.
  const push = m.run(
    work,
    'push',
    'origin',
    'main',
    'main:refs/remotes/peer/main',
  );

  assert.equal(push.status, 0, push.stderr);
  assert.doesNotMatch(push.stderr, /^ledger: /m);
  const refs = m.ledger().filter((fact) => fact['kind'] === 'ref');
  assert.deepEqual(refs, [
    {
      session: SESSION,
      kind: 'ref',
      repo: m.git(work, 'rev-parse', '--show-toplevel'),
      ref: 'refs/remotes/origin/main',
      new: head,
      by: 'push',
      at: refs[0]?.at,
    },
  ]);
  assert.ok(Date.parse(refs[0]?.at ?? '') > Date.now() - 60_000);
});

test('a push in a repo with core.logAllRefUpdates=false writes its ref line by unknown, since only the reflog tells a push from a fetch', () => {
  using dir = new TemporaryFiles().directorySync('session-ledger-');
  const m = machine(dir.path, SESSION);
  const { work } = workWithRemote(dir.path, m.git);
  m.git(work, 'config', 'core.logAllRefUpdates', 'false');
  const head = m.git(work, 'rev-parse', 'HEAD');

  m.git(work, 'push', '-q', 'origin', 'main');

  const refs = m.ledger().filter((fact) => fact['kind'] === 'ref');
  assert.deepEqual(
    refs.map(({ ref, new: value, by }) => ({ ref, new: value, by })),
    [{ ref: 'refs/remotes/origin/main', new: head, by: 'unknown' }],
  );
});

test('a remote branch deleted by a push writes no ref line', () => {
  using dir = new TemporaryFiles().directorySync('session-ledger-');
  const m = machine(dir.path, SESSION);
  const { work } = workWithRemote(dir.path, m.git);
  m.git(work, 'push', '-q', 'origin', 'main', 'main:topic');
  const before = m.ledger();

  const push = m.run(work, 'push', '-q', 'origin', '--delete', 'topic');

  assert.equal(push.status, 0, push.stderr);
  assert.equal(push.stderr, '');
  assert.deepEqual(m.ledger(), before);
});

test('a fetch writes a ref line by fetch with the fetched sha, and none for the origin/HEAD symref or the tag it fetches in the same transaction', () => {
  using dir = new TemporaryFiles().directorySync('session-ledger-');
  const m = machine(dir.path, SESSION);
  const { work, remote } = workWithRemote(dir.path, m.git);
  m.git(work, 'push', '-q', 'origin', 'main');
  const peer = join(dir.path, 'peer');
  m.git(dir.path, 'clone', '-q', remote, peer);
  const pushed = commit(m.git, peer, 'b', 'peer');
  m.git(peer, 'tag', 'v1');
  m.git(peer, 'push', '-q', 'origin', 'main', 'v1');
  const before = m.ledger().length;

  m.git(work, 'fetch', '-q', 'origin');

  const added = m.ledger().slice(before);
  assert.deepEqual(
    added.map(({ kind, repo, ref, new: value, by }) => ({
      kind,
      repo,
      ref,
      new: value,
      by,
    })),
    [
      {
        kind: 'ref',
        repo: m.git(work, 'rev-parse', '--show-toplevel'),
        ref: 'refs/remotes/origin/main',
        new: pushed,
        by: 'fetch',
      },
    ],
  );
});

test('with no CLAUDE_CODE_SESSION_ID a commit and a push write nothing', () => {
  using dir = new TemporaryFiles().directorySync('session-ledger-');
  const m = machine(dir.path, undefined);
  const { work } = workWithRemote(dir.path, m.git);

  m.git(work, 'push', '-q', 'origin', 'main');

  assert.deepEqual(readdirSync(m.ledgerDir), ['installed-at']);
});

// Ezz, 2026-11-30 (#6672): repos under ~/Desktop/mo are recorded too, so housekeeping
// sees Meddit's commits and pushes like every other repo's.
test('a repo under ~/Desktop/mo records its commit and its push like any other repo', () => {
  using dir = new TemporaryFiles().directorySync('session-ledger-');
  const m = machine(dir.path, SESSION);
  const work = join(m.home, 'Desktop', 'mo', 'client');

  workWithRemote(dir.path, m.git, work);
  m.git(work, 'push', '-q', 'origin', 'main');

  const head = m.git(work, 'rev-parse', 'HEAD');
  const repo = m.git(work, 'rev-parse', '--show-toplevel');
  assert.deepEqual(
    m.ledger().map(({ kind, repo, sha, new: pushed, by }) => ({
      kind,
      repo,
      sha,
      new: pushed,
      by,
    })),
    [
      { kind: 'commit', repo, sha: head, new: undefined, by: undefined },
      { kind: 'ref', repo, sha: undefined, new: head, by: 'push' },
    ],
  );
});

test('a commit writes one commit line with the real sha, the branch ref and the repo top level', () => {
  using dir = new TemporaryFiles().directorySync('session-ledger-');
  const m = machine(dir.path, SESSION);
  const work = join(dir.path, 'work');
  mkdirSync(work);
  m.git(work, 'init', '-q');

  const sha = commit(m.git, work, 'a', 'one');

  const facts = m.ledger();
  assert.deepEqual(facts, [
    {
      session: SESSION,
      kind: 'commit',
      repo: m.git(work, 'rev-parse', '--show-toplevel'),
      sha,
      ref: 'refs/heads/main',
      at: facts[0]?.at,
    },
  ]);
  assert.ok(Date.parse(facts[0]?.at ?? '') > Date.now() - 60_000);
});

test('a repo inside TMPDIR writes nothing on commit or push', () => {
  using dir = new TemporaryFiles().directorySync('session-ledger-');
  const m = machine(dir.path, SESSION);
  const work = join(m.tmp, 'fixture');

  workWithRemote(dir.path, m.git, work);
  m.git(work, 'push', '-q', 'origin', 'main');

  assert.deepEqual(readdirSync(m.ledgerDir), ['installed-at']);
});

test("a repo under Claude Code's scratchpad root writes nothing on commit or push, also with TMPDIR elsewhere", () => {
  assert.ok(process.getuid);
  const scratchpad = `/tmp/claude-${process.getuid()}`;
  mkdirSync(scratchpad, { recursive: true, mode: 0o700 });
  using dir = new TemporaryFiles().directorySync('session-ledger-', {
    parent: scratchpad,
  });
  const m = machine(dir.path, SESSION);

  const { work } = workWithRemote(dir.path, m.git);
  m.git(work, 'push', '-q', 'origin', 'main');

  assert.deepEqual(readdirSync(m.ledgerDir), ['installed-at']);
});

test('a repo under /tmp but outside TMPDIR and the scratchpad root records its commit', () => {
  using dir = new TemporaryFiles().directorySync('session-ledger-', {
    parent: '/tmp',
  });
  const m = machine(dir.path, SESSION);
  const work = join(dir.path, 'work');
  mkdirSync(work);
  m.git(work, 'init', '-q');

  const sha = commit(m.git, work, 'a', 'one');

  assert.deepEqual(
    m.ledger().map(({ kind, sha }) => ({ kind, sha })),
    [{ kind: 'commit', sha }],
  );
});

test('a commit starts node once, for post-commit, and not for the transaction that moves its branch', () => {
  using dir = new TemporaryFiles().directorySync('session-ledger-');
  const m = machine(dir.path, SESSION);
  const work = join(dir.path, 'work');
  mkdirSync(work);
  m.git(work, 'init', '-q');

  commit(m.git, work, 'a', 'one');

  assert.deepEqual(m.nodeStarts(), [
    `${LEDGER} post-commit ${SESSION} ${join(m.home, '.claude')}`,
  ]);
});

test('with CLAUDE_CONFIG_DIR set a commit writes its line to the ledger in that folder, not under HOME', () => {
  using dir = new TemporaryFiles().directorySync('session-ledger-');
  const claudeConfigDir = join(dir.path, 'pool', 'claude-2');
  const m = machine(dir.path, SESSION, claudeConfigDir);
  const work = join(dir.path, 'work');
  mkdirSync(work);
  m.git(work, 'init', '-q');

  const sha = commit(m.git, work, 'a', 'one');

  const lines = readLedger(join(claudeConfigDir, 'ledger', `${SESSION}.jsonl`));
  assert.deepEqual(
    lines.map(({ kind, sha }) => ({ kind, sha })),
    [{ kind: 'commit', sha }],
  );
  assert.deepEqual(readdirSync(m.ledgerDir), ['installed-at']);
});

test('with CLAUDE_CONFIG_DIR empty a commit writes its line under HOME, as Claude Code reads an empty value as unset', () => {
  using dir = new TemporaryFiles().directorySync('session-ledger-');
  const m = machine(dir.path, SESSION, '');
  const work = join(dir.path, 'work');
  mkdirSync(work);
  m.git(work, 'init', '-q');

  const sha = commit(m.git, work, 'a', 'one');

  assert.deepEqual(
    m.ledger().map(({ kind, sha }) => ({ kind, sha })),
    [{ kind: 'commit', sha }],
  );
});
