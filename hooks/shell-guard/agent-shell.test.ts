import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

// AGENT_SHELL_SCRIPT lets the suite run against a scratch copy before the live file is replaced.
const SCRIPT =
  process.env.AGENT_SHELL_SCRIPT ??
  new URL('./agent-shell.zsh', import.meta.url).pathname;

const URL_ = 'https://cache.example.test';
const TOKEN = 'fake-token';

interface World {
  origin: string | null;
  curl: 'ok' | 'fail';
  server?: string | null;
  token?: string | null;
}

// A temp folder with a git repo (or none), a TMPDIR, and fake security and curl first on PATH.
// Each fake logs its call and answers only the Keychain account or URL it was asked for.
function arrange(root: string, world: World) {
  const repo = join(root, 'repo');
  const tmp = join(root, 'tmp');
  const bin = join(root, 'bin');
  const log = join(root, 'calls.log');
  for (const dir of [repo, tmp, bin]) mkdirSync(dir);
  writeFileSync(log, '');
  if (world.origin !== null) {
    spawnSync('git', ['init', '-q'], { cwd: repo });
    spawnSync('git', ['remote', 'add', 'origin', world.origin], { cwd: repo });
  }
  const answer = (value: string | null | undefined) =>
    value === null
      ? 'echo "security: The specified item could not be found in the keychain." >&2; exit 44'
      : `echo '${value ?? ''}'`;
  writeFileSync(
    join(bin, 'security'),
    `#!/bin/sh
echo "security $*" >> '${log}'
[ "$1 $2 $3" = "find-generic-password -s nx-cache-local" ] || exit 1
case "$5" in
  NX_SELF_HOSTED_REMOTE_CACHE_SERVER) ${answer(world.server === undefined ? URL_ : world.server)} ;;
  NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN) ${answer(world.token === undefined ? TOKEN : world.token)} ;;
  *) exit 44 ;;
esac
`,
  );
  writeFileSync(
    join(bin, 'curl'),
    `#!/bin/sh
echo "curl $*" >> '${log}'
${world.curl === 'ok' ? `for a; do [ "$a" = '${URL_}/ready' ] && { echo OK; exit 0; }; done; exit 22` : 'exit 7'}
`,
  );
  chmodSync(join(bin, 'security'), 0o755);
  chmodSync(join(bin, 'curl'), 0o755);

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    TMPDIR: tmp,
  };
  delete env.NX_SELF_HOSTED_REMOTE_CACHE_SERVER;
  delete env.NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN;

  return {
    tmp,
    run() {
      const result = spawnSync(
        'zsh',
        [
          '-f',
          '-c',
          'source "$1"; print -r -- "${NX_SELF_HOSTED_REMOTE_CACHE_SERVER-unset}|${NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN-unset}"',
          'zsh',
          SCRIPT,
        ],
        { cwd: repo, env, encoding: 'utf8' },
      );
      assert.equal(result.status, 0, result.stderr);
      return { stdout: result.stdout, stderr: result.stderr };
    },
    calls(tool: 'security' | 'curl') {
      return readFileSync(log, 'utf8')
        .split('\n')
        .filter((line) => line.startsWith(`${tool} `));
    },
  };
}

function backdate(path: string, seconds: number) {
  const then = new Date(Date.now() - seconds * 1000);
  utimesSync(path, then, then);
}

test('a zukhruf checkout whose cache server answers exports the server and the token, and stamps it up', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, {
    origin: 'https://github.com/JanuaryLabs/zukhruf.git',
    curl: 'ok',
  });

  const { stdout, stderr } = world.run();

  assert.equal(stdout, `${URL_}|${TOKEN}\n`);
  assert.equal(stderr, '');
  assert.equal(world.calls('curl').length, 1);
  assert.match(
    world.calls('curl')[0]!,
    new RegExp(RegExp.escape(`${URL_}/ready`)),
  );
  assert.equal(
    readFileSync(join(world.tmp, 'nx-cache-local.up'), 'utf8').trim(),
    URL_,
  );
});

test('an ssh origin without .git counts as the same repository', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, {
    origin: 'git@github.com:ezzabuzaid/elt',
    curl: 'ok',
  });

  assert.equal(world.run().stdout, `${URL_}|${TOKEN}\n`);
});

test('a repository whose CI writes no shared cache exports nothing and calls neither security nor curl', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, {
    origin: 'https://github.com/JanuaryLabs/meddit.git',
    curl: 'ok',
  });

  assert.equal(world.run().stdout, 'unset|unset\n');
  assert.deepEqual(world.calls('security'), []);
  assert.deepEqual(world.calls('curl'), []);
});

test('a folder outside any git repository exports nothing and calls neither security nor curl', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, { origin: null, curl: 'ok' });

  assert.equal(world.run().stdout, 'unset|unset\n');
  assert.deepEqual(world.calls('security'), []);
  assert.deepEqual(world.calls('curl'), []);
});

test('a server that does not answer exports nothing, and the next command within 60 s does not probe it again', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, {
    origin: 'git@github.com:JanuaryLabs/deepagents.git',
    curl: 'fail',
  });

  const first = world.run();
  const second = world.run();

  assert.equal(first.stdout, 'unset|unset\n');
  assert.equal(first.stderr, '');
  assert.equal(second.stdout, 'unset|unset\n');
  assert.equal(world.calls('curl').length, 1);
});

test('a down stamp older than 60 s lets the next command probe the server again', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, {
    origin: 'https://github.com/JanuaryLabs/sdk-it',
    curl: 'fail',
  });
  world.run();
  backdate(join(world.tmp, 'nx-cache-local.down'), 61);

  world.run();

  assert.equal(world.calls('curl').length, 2);
});

test('an up stamp from another command within 120 s exports both without probing or reading the URL again', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, {
    origin: 'https://github.com/JanuaryLabs/zukhruf',
    curl: 'ok',
  });
  world.run();

  const { stdout } = world.run();

  assert.equal(stdout, `${URL_}|${TOKEN}\n`);
  assert.equal(world.calls('curl').length, 1);
  assert.equal(
    world
      .calls('security')
      .filter((call) => call.includes('NX_SELF_HOSTED_REMOTE_CACHE_SERVER'))
      .length,
    1,
  );
});

test('an up stamp older than 120 s makes the next command probe the server again', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, {
    origin: 'https://github.com/JanuaryLabs/zukhruf',
    curl: 'ok',
  });
  world.run();
  backdate(join(world.tmp, 'nx-cache-local.up'), 121);

  world.run();

  assert.equal(world.calls('curl').length, 2);
});

test('a missing Keychain item for the server exports nothing and prints nothing', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, {
    origin: 'https://github.com/JanuaryLabs/zukhruf.git',
    curl: 'ok',
    server: null,
    token: null,
  });

  const { stdout, stderr } = world.run();

  assert.equal(stdout, 'unset|unset\n');
  assert.equal(stderr, '');
});

test('a missing Keychain item for the token leaves the server unset too, and prints nothing', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, {
    origin: 'https://github.com/JanuaryLabs/zukhruf.git',
    curl: 'ok',
    token: null,
  });

  const { stdout, stderr } = world.run();

  assert.equal(stdout, 'unset|unset\n');
  assert.equal(stderr, '');
});
