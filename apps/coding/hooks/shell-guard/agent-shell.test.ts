import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import { TemporaryFiles } from '@zukhruf/fs';
import { suite, test } from '@zukhruf/parameterized-test';

// AGENT_SHELL_SCRIPT lets the suite run against a scratch copy before the live file is replaced.
const SCRIPT =
  process.env.AGENT_SHELL_SCRIPT ??
  new URL('./agent-shell.sh', import.meta.url).pathname;

const URL_ = 'https://cache.example.test';
const TOKEN = 'fake-token';
const ACCOUNTS = {
  server: 'NX_SELF_HOSTED_REMOTE_CACHE_SERVER',
  token: 'NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN',
} as const;

// Linux gives the user a runtime folder (tmpfs), where the file keeps each value it read for the
// rest of the boot; macOS has none, and there each command reads the keyring.
type Runtime = 'folder' | 'none';

// Claude Code runs the command, and this file before it, in the shell CLAUDE_CODE_SHELL or SHELL
// names, so every behaviour holds in both. Each starts without rc files, as Claude Code's
// non-interactive `-c` does.
type Shell = 'bash' | 'zsh';
const START = { bash: ['--norc', '--noprofile', '-c'], zsh: ['-f', '-c'] };
// All the file prints on its own. The guard checks every command as bash, so in zsh, where a
// machine fell back to it, the file says so once and carries on.
const OWN_OUTPUT = {
  bash: '',
  zsh: 'agent-shell.sh: the Bash tool runs zsh, but the shell rules expect bash; set CLAUDE_CODE_SHELL=bash in the shared settings\n',
};
// Prints the two variables, then any helper function or variable of the file still defined.
const PROBE =
  'source "$1"; printf "%s|%s\\n" "${NX_SELF_HOSTED_REMOTE_CACHE_SERVER-unset}" "${NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN-unset}"; case $(typeset -f) in *__agent_shell*) echo leaked ;; esac; typeset -p origin url token up down keyring runtime cache mtime 2>/dev/null; true';

interface World {
  shell: Shell;
  runtime: Runtime;
  origin: string | null;
  curl: 'ok' | 'fail';
  server?: string | null;
  token?: string | null;
}

// A temp folder with a git repo (or none), a TMPDIR, a HOME, a fake curl first on PATH, and a
// checkout of this repository with a fake keyring command in node_modules/.bin, which the file
// finds from CLAUDE_ENV_FILE. Each fake logs its call. The fake keyring answers only an item of
// service nx-cache-local that it holds, and a miss prints nothing and exits 1, as the real one does.
function arrange(root: string, world: World) {
  const repo = join(root, 'repo');
  const tmp = join(root, 'tmp');
  const home = join(root, 'home');
  const runtime = join(root, 'runtime');
  const bin = join(root, 'bin');
  const checkout = join(root, 'agent-plugin');
  const envFile = join(
    checkout,
    'plugins',
    'coding',
    'hooks',
    'shell-guard',
    'agent-shell.sh',
  );
  const keyringBin = join(checkout, 'node_modules', '.bin');
  const log = join(root, 'calls.log');
  for (const dir of [repo, tmp, home, bin, keyringBin, join(envFile, '..')])
    mkdirSync(dir, { recursive: true });
  if (world.runtime === 'folder') mkdirSync(runtime, { mode: 0o700 });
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
    value === null ? 'exit 1' : `echo '${value}'`;
  writeFileSync(
    join(keyringBin, 'keyring'),
    `#!/bin/sh
echo "keyring $*" >> '${log}'
[ "$1 $2 $#" = "get nx-cache-local 3" ] || exit 64
case "$3" in
  ${ACCOUNTS.server}) ${answer(values.server)} ;;
  ${ACCOUNTS.token}) ${answer(values.token)} ;;
  *) exit 1 ;;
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
  chmodSync(join(keyringBin, 'keyring'), 0o755);
  chmodSync(join(bin, 'curl'), 0o755);

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    TMPDIR: tmp,
    HOME: home,
    XDG_RUNTIME_DIR: runtime,
    CLAUDE_ENV_FILE: envFile,
  };
  delete env.NX_SELF_HOSTED_REMOTE_CACHE_SERVER;
  delete env.NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN;
  delete env.BASH_ENV;

  return {
    tmp,
    runtime,
    env,
    run(runEnv: NodeJS.ProcessEnv = env) {
      const result = spawnSync(
        world.shell,
        [...START[world.shell], PROBE, world.shell, SCRIPT],
        { cwd: repo, env: runEnv, encoding: 'utf8' },
      );
      assert.equal(result.status, 0, result.stderr);
      return { stdout: result.stdout, stderr: result.stderr };
    },
    calls(tool: 'keyring' | 'curl') {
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

const SHELLS = ['bash', 'zsh'] as const;

void suite.each(
  SHELLS.flatMap((shell) =>
    (['folder', 'none'] as const).map((runtime) => [shell, runtime] as const),
  ),
  ([shell, runtime]) =>
    suite(`in ${shell}, runtime folder: ${runtime}`, () => {
      test('a zukhruf checkout whose cache server answers exports the server and the token, and stamps it up', () => {
        using root = new TemporaryFiles().directorySync('agent-shell-');
        const world = arrange(root.path, {
          shell,
          runtime,
          origin: 'https://github.com/JanuaryLabs/zukhruf.git',
          curl: 'ok',
        });

        const { stdout, stderr } = world.run();

        assert.equal(stdout, `${URL_}|${TOKEN}\n`);
        assert.equal(stderr, OWN_OUTPUT[shell]);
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
          shell,
          runtime,
          origin: 'git@github.com:ezzabuzaid/elt',
          curl: 'ok',
        });

        assert.equal(world.run().stdout, `${URL_}|${TOKEN}\n`);
      });

      test('a repository whose CI writes no shared cache exports nothing, reads no secret and calls no curl', () => {
        using root = new TemporaryFiles().directorySync('agent-shell-');
        const world = arrange(root.path, {
          shell,
          runtime,
          origin: 'https://github.com/JanuaryLabs/meddit.git',
          curl: 'ok',
        });

        assert.equal(world.run().stdout, 'unset|unset\n');
        assert.deepEqual(world.calls('keyring'), []);
        assert.deepEqual(world.calls('curl'), []);
      });

      test('a folder outside any git repository exports nothing, reads no secret and calls no curl', () => {
        using root = new TemporaryFiles().directorySync('agent-shell-');
        const world = arrange(root.path, {
          shell,
          runtime,
          origin: null,
          curl: 'ok',
        });

        assert.equal(world.run().stdout, 'unset|unset\n');
        assert.deepEqual(world.calls('keyring'), []);
        assert.deepEqual(world.calls('curl'), []);
      });

      test('a server that does not answer exports nothing, and the next command within 60 s does not probe it again', () => {
        using root = new TemporaryFiles().directorySync('agent-shell-');
        const world = arrange(root.path, {
          shell,
          runtime,
          origin: 'git@github.com:JanuaryLabs/deepagents.git',
          curl: 'fail',
        });

        const first = world.run();
        const second = world.run();

        assert.equal(first.stdout, 'unset|unset\n');
        assert.equal(first.stderr, OWN_OUTPUT[shell]);
        assert.equal(second.stdout, 'unset|unset\n');
        assert.equal(world.calls('curl').length, 1);
      });

      test('a down stamp older than 60 s lets the next command probe the server again', () => {
        using root = new TemporaryFiles().directorySync('agent-shell-');
        const world = arrange(root.path, {
          shell,
          runtime,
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
          shell,
          runtime,
          origin: 'https://github.com/JanuaryLabs/zukhruf',
          curl: 'ok',
        });
        world.run();

        const { stdout } = world.run();

        assert.equal(stdout, `${URL_}|${TOKEN}\n`);
        assert.equal(world.calls('curl').length, 1);
        assert.equal(
          world
            .calls('keyring')
            .filter((call) => call.includes(ACCOUNTS.server)).length,
          1,
        );
      });

      test('an up stamp older than 120 s makes the next command probe the server again', () => {
        using root = new TemporaryFiles().directorySync('agent-shell-');
        const world = arrange(root.path, {
          shell,
          runtime,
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
          shell,
          runtime,
          origin: 'https://github.com/JanuaryLabs/zukhruf.git',
          curl: 'ok',
          server: null,
          token: null,
        });

        const { stdout, stderr } = world.run();

        assert.equal(stdout, 'unset|unset\n');
        assert.equal(stderr, OWN_OUTPUT[shell]);
      });

      test('a missing secret for the token leaves the server unset too, and prints nothing', () => {
        using root = new TemporaryFiles().directorySync('agent-shell-');
        const world = arrange(root.path, {
          shell,
          runtime,
          origin: 'https://github.com/JanuaryLabs/zukhruf.git',
          curl: 'ok',
          token: null,
        });

        const { stdout, stderr } = world.run();

        assert.equal(stdout, 'unset|unset\n');
        assert.equal(stderr, OWN_OUTPUT[shell]);
      });

      test('the keyring command of the checkout that CLAUDE_ENV_FILE names reads each item of service nx-cache-local', () => {
        using root = new TemporaryFiles().directorySync('agent-shell-');
        const world = arrange(root.path, {
          shell,
          runtime,
          origin: 'https://github.com/JanuaryLabs/zukhruf.git',
          curl: 'ok',
        });

        world.run();

        assert.deepEqual(world.calls('keyring'), [
          `keyring get nx-cache-local ${ACCOUNTS.server}`,
          `keyring get nx-cache-local ${ACCOUNTS.token}`,
        ]);
      });

      test('with no CLAUDE_ENV_FILE it reads no secret, exports nothing and prints nothing', () => {
        using root = new TemporaryFiles().directorySync('agent-shell-');
        const world = arrange(root.path, {
          shell,
          runtime,
          origin: 'https://github.com/JanuaryLabs/zukhruf.git',
          curl: 'ok',
        });
        const { CLAUDE_ENV_FILE: _unset, ...env } = world.env;

        const { stdout, stderr } = world.run(env);

        assert.equal(stdout, 'unset|unset\n');
        assert.equal(stderr, OWN_OUTPUT[shell]);
        assert.deepEqual(world.calls('keyring'), []);
      });
    }),
);

void test.each(SHELLS, (shell) =>
  test(`in ${shell} with a runtime folder the next command reads the values from it and runs no keyring`, () => {
    using root = new TemporaryFiles().directorySync('agent-shell-');
    const world = arrange(root.path, {
      shell,
      runtime: 'folder',
      origin: 'https://github.com/JanuaryLabs/zukhruf.git',
      curl: 'ok',
    });
    world.run();
    backdate(join(world.tmp, 'nx-cache-local.up'), 121);

    const { stdout } = world.run();

    assert.equal(stdout, `${URL_}|${TOKEN}\n`);
    assert.equal(world.calls('keyring').length, 2);
    assert.equal(world.calls('curl').length, 2);
  }),
);

void test.each(SHELLS, (shell) =>
  test(`in ${shell} each value in the runtime folder is readable by its owner alone`, () => {
    using root = new TemporaryFiles().directorySync('agent-shell-');
    const world = arrange(root.path, {
      shell,
      runtime: 'folder',
      origin: 'https://github.com/JanuaryLabs/zukhruf.git',
      curl: 'ok',
    });

    world.run();

    for (const account of Object.values(ACCOUNTS)) {
      const cached = join(
        world.runtime,
        'agent-shell',
        `nx-cache-local.${account}`,
      );
      assert.equal(statSync(cached).mode & 0o777, 0o600, account);
    }
  }),
);

void test.each(SHELLS, (shell) =>
  test(`in ${shell} with no runtime folder each command reads the keyring and writes no value to a file`, () => {
    using root = new TemporaryFiles().directorySync('agent-shell-');
    const world = arrange(root.path, {
      shell,
      runtime: 'none',
      origin: 'https://github.com/JanuaryLabs/zukhruf.git',
      curl: 'ok',
    });
    world.run();
    backdate(join(world.tmp, 'nx-cache-local.up'), 121);

    const { stdout } = world.run();

    assert.equal(stdout, `${URL_}|${TOKEN}\n`);
    assert.equal(world.calls('keyring').length, 4);
    assert.equal(existsSync(world.runtime), false);
  }),
);

test('in zsh it prints one line on stderr that the shell rules expect bash, and still exports the cache variables', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, {
    shell: 'zsh',
    runtime: 'folder',
    origin: 'https://github.com/JanuaryLabs/zukhruf.git',
    curl: 'ok',
  });

  const { stdout, stderr } = world.run();

  assert.deepEqual(stderr.split('\n'), [
    'agent-shell.sh: the Bash tool runs zsh, but the shell rules expect bash; set CLAUDE_CODE_SHELL=bash in the shared settings',
    '',
  ]);
  assert.equal(stdout, `${URL_}|${TOKEN}\n`);
});

test('in bash it prints nothing on stderr', () => {
  using root = new TemporaryFiles().directorySync('agent-shell-');
  const world = arrange(root.path, {
    shell: 'bash',
    runtime: 'folder',
    origin: 'https://github.com/JanuaryLabs/zukhruf.git',
    curl: 'ok',
  });

  const { stdout, stderr } = world.run();

  assert.equal(stderr, '');
  assert.equal(stdout, `${URL_}|${TOKEN}\n`);
});
