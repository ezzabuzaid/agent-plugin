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

import { TemporaryFiles } from '@zukhruf/fs';
import { suite, test } from '@zukhruf/parameterized-test';

// AGENT_SHELL_SCRIPT lets the suite run against a scratch copy before the live file is replaced.
const SCRIPT =
  process.env.AGENT_SHELL_SCRIPT ??
  new URL('./agent-shell.zsh', import.meta.url).pathname;

const URL_ = 'https://cache.example.test';
const TOKEN = 'fake-token';
const ACCOUNTS = {
  server: 'NX_SELF_HOSTED_REMOTE_CACHE_SERVER',
  token: 'NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN',
} as const;

// The script picks the store from $OSTYPE; the run sets it before sourcing, so both stores are
// proven on every platform.
type Os = 'darwin' | 'linux';
const STORE = { darwin: 'security', linux: 'systemd-creds' } as const;

interface World {
  os: Os;
  origin: string | null;
  curl: 'ok' | 'fail';
  server?: string | null;
  token?: string | null;
}

// A temp folder with a git repo (or none), a TMPDIR, a HOME, and fake security, systemd-creds and
// curl first on PATH. Each fake logs its call. The fake Keychain answers only the item it was
// asked for. On Linux a missing value has no credential file in HOME; a present one holds
// "<name>:<value>", and the fake systemd-creds decrypts it from stdin only when the name matches.
function arrange(root: string, world: World) {
  const repo = join(root, 'repo');
  const tmp = join(root, 'tmp');
  const home = join(root, 'home');
  const credstore = join(home, '.config', 'credstore.encrypted');
  const runtime = join(root, 'runtime');
  const bin = join(root, 'bin');
  const log = join(root, 'calls.log');
  for (const dir of [repo, tmp, bin, credstore])
    mkdirSync(dir, { recursive: true });
  mkdirSync(runtime, { mode: 0o700 });
  writeFileSync(log, '');
  if (world.origin !== null) {
    spawnSync('git', ['init', '-q'], { cwd: repo });
    spawnSync('git', ['remote', 'add', 'origin', world.origin], { cwd: repo });
  }
  const values = {
    server: world.server === undefined ? URL_ : world.server,
    token: world.token === undefined ? TOKEN : world.token,
  };
  const answer = (value: string | null) =>
    value === null
      ? 'echo "security: The specified item could not be found in the keychain." >&2; exit 44'
      : `echo '${value}'`;
  writeFileSync(
    join(bin, 'security'),
    `#!/bin/sh
echo "security $*" >> '${log}'
[ "$1 $2 $3" = "find-generic-password -s nx-cache-local" ] || exit 1
case "$5" in
  ${ACCOUNTS.server}) ${answer(values.server)} ;;
  ${ACCOUNTS.token}) ${answer(values.token)} ;;
  *) exit 44 ;;
esac
`,
  );
  for (const key of ['server', 'token'] as const) {
    const value = values[key];
    const name = `nx-cache-local.${ACCOUNTS[key]}`;
    if (value !== null)
      writeFileSync(join(credstore, name), `${name}:${value}`);
  }
  writeFileSync(
    join(bin, 'systemd-creds'),
    `#!/bin/sh
echo "systemd-creds $*" >> '${log}'
[ "$1 $2 $4 $5 $#" = "--user decrypt - - 5" ] || exit 1
name=\${3#--name=}
sealed=$(cat)
case "$sealed" in
  "$name:"*) printf '%s\\n' "\${sealed#"$name:"}" ;;
  *) echo "systemd-creds: name mismatch" >&2; exit 1 ;;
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
  for (const tool of ['security', 'systemd-creds', 'curl'])
    chmodSync(join(bin, tool), 0o755);

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    TMPDIR: tmp,
    HOME: home,
    XDG_RUNTIME_DIR: runtime,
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
          'OSTYPE=$2; source "$1"; print -r -- "${NX_SELF_HOSTED_REMOTE_CACHE_SERVER-unset}|${NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN-unset}"; if (( $+functions[__agent_shell_secret] )); then print leaked; fi',
          'zsh',
          SCRIPT,
          world.os === 'darwin' ? 'darwin24.0' : 'linux-gnu',
        ],
        { cwd: repo, env, encoding: 'utf8' },
      );
      assert.equal(result.status, 0, result.stderr);
      return { stdout: result.stdout, stderr: result.stderr };
    },
    calls(tool: 'store' | 'curl') {
      const name = tool === 'store' ? STORE[world.os] : tool;
      return readFileSync(log, 'utf8')
        .split('\n')
        .filter((line) => line.startsWith(`${name} `));
    },
  };
}

function backdate(path: string, seconds: number) {
  const then = new Date(Date.now() - seconds * 1000);
  utimesSync(path, then, then);
}

void suite.each(['darwin', 'linux'] as const, (os) =>
  suite(`on ${os}`, () => {
    test('a zukhruf checkout whose cache server answers exports the server and the token, and stamps it up', () => {
      using root = new TemporaryFiles().directorySync('agent-shell-');
      const world = arrange(root.path, {
        os,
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
        os,
        origin: 'git@github.com:ezzabuzaid/elt',
        curl: 'ok',
      });

      assert.equal(world.run().stdout, `${URL_}|${TOKEN}\n`);
    });

    test('a repository whose CI writes no shared cache exports nothing, reads no secret and calls no curl', () => {
      using root = new TemporaryFiles().directorySync('agent-shell-');
      const world = arrange(root.path, {
        os,
        origin: 'https://github.com/JanuaryLabs/meddit.git',
        curl: 'ok',
      });

      assert.equal(world.run().stdout, 'unset|unset\n');
      assert.deepEqual(world.calls('store'), []);
      assert.deepEqual(world.calls('curl'), []);
    });

    test('a folder outside any git repository exports nothing, reads no secret and calls no curl', () => {
      using root = new TemporaryFiles().directorySync('agent-shell-');
      const world = arrange(root.path, { os, origin: null, curl: 'ok' });

      assert.equal(world.run().stdout, 'unset|unset\n');
      assert.deepEqual(world.calls('store'), []);
      assert.deepEqual(world.calls('curl'), []);
    });

    test('a server that does not answer exports nothing, and the next command within 60 s does not probe it again', () => {
      using root = new TemporaryFiles().directorySync('agent-shell-');
      const world = arrange(root.path, {
        os,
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
        os,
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
        os,
        origin: 'https://github.com/JanuaryLabs/zukhruf',
        curl: 'ok',
      });
      world.run();

      const { stdout } = world.run();

      assert.equal(stdout, `${URL_}|${TOKEN}\n`);
      assert.equal(world.calls('curl').length, 1);
      assert.equal(
        world
          .calls('store')
          .filter((call) => call.includes('NX_SELF_HOSTED_REMOTE_CACHE_SERVER'))
          .length,
        1,
      );
    });

    test('an up stamp older than 120 s makes the next command probe the server again', () => {
      using root = new TemporaryFiles().directorySync('agent-shell-');
      const world = arrange(root.path, {
        os,
        origin: 'https://github.com/JanuaryLabs/zukhruf',
        curl: 'ok',
      });
      world.run();
      backdate(join(world.tmp, 'nx-cache-local.up'), 121);

      world.run();

      assert.equal(world.calls('curl').length, 2);
    });

    test('a missing secret for the server exports nothing and prints nothing', () => {
      using root = new TemporaryFiles().directorySync('agent-shell-');
      const world = arrange(root.path, {
        os,
        origin: 'https://github.com/JanuaryLabs/zukhruf.git',
        curl: 'ok',
        server: null,
        token: null,
      });

      const { stdout, stderr } = world.run();

      assert.equal(stdout, 'unset|unset\n');
      assert.equal(stderr, '');
    });

    test('a missing secret for the token leaves the server unset too, and prints nothing', () => {
      using root = new TemporaryFiles().directorySync('agent-shell-');
      const world = arrange(root.path, {
        os,
        origin: 'https://github.com/JanuaryLabs/zukhruf.git',
        curl: 'ok',
        token: null,
      });

      const { stdout, stderr } = world.run();

      assert.equal(stdout, 'unset|unset\n');
      assert.equal(stderr, '');
    });
  }),
);

test('on Linux the credential bytes reach systemd-creds on stdin, never in its arguments', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, {
    os: 'linux',
    origin: 'https://github.com/JanuaryLabs/zukhruf.git',
    curl: 'ok',
  });

  assert.equal(world.run().stdout, `${URL_}|${TOKEN}\n`);
  assert.deepEqual(world.calls('store'), [
    `systemd-creds --user decrypt --name=nx-cache-local.${ACCOUNTS.server} - -`,
    `systemd-creds --user decrypt --name=nx-cache-local.${ACCOUNTS.token} - -`,
  ]);
});

test('on Linux the next command reads the decrypted values from the runtime folder and runs no systemd-creds', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, {
    os: 'linux',
    origin: 'https://github.com/JanuaryLabs/zukhruf.git',
    curl: 'ok',
  });
  world.run();
  backdate(join(world.tmp, 'nx-cache-local.up'), 121);

  const { stdout } = world.run();

  assert.equal(stdout, `${URL_}|${TOKEN}\n`);
  assert.equal(world.calls('store').length, 2);
  assert.equal(world.calls('curl').length, 2);
});
