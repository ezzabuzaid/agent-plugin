import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';

import { staleFiles } from '@agent-plugin/coding-bundle';

import { options, wasm } from './build.ts';
import { shellTrap } from './shell-traps.ts';

// The suite runs the committed bundle, which the coding plugin's hooks.json runs (#7099).
// GIT_GUARD_SCRIPT lets it run against a scratch copy before the real hook is replaced.
const SCRIPT =
  process.env.GIT_GUARD_SCRIPT ??
  new URL('./bundle/block-git-mutation.mjs', import.meta.url).pathname;

// The runner's env without CLAUDE_CONFIG_DIR, so the hook's config folder is ~/.claude
// also when the suite runs in a claude-pool profile.
const { CLAUDE_CONFIG_DIR: _, ...RUNNER_ENV } = process.env;

// Claude Code sends the session's working directory as `cwd` with every call.
function runHook(command: string, cwd = process.cwd(), env = RUNNER_ENV) {
  const result = spawnSync('node', [SCRIPT], {
    input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd }),
    encoding: 'utf8',
    env,
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout) : null;
}

function assertBlocked(command: string, subcommand: string, reason?: RegExp) {
  const output = runHook(command);
  assert.equal(
    output?.hookSpecificOutput?.permissionDecision,
    'deny',
    `expected deny for: ${command}`,
  );
  assert.equal(output.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.match(
    output.hookSpecificOutput.permissionDecisionReason,
    new RegExp(`Blocked git ${subcommand}\\b`),
  );
  if (reason)
    assert.match(
      output.hookSpecificOutput.permissionDecisionReason,
      reason,
      command,
    );
}

const WHOLE_INDEX = /A commit without paths, or with -a or -i/;
const SHARED_INDEX = /Every session in a checkout shares \.git\/index/;
const CHECKOUT_CLONE = /AGENTS\.md forbids a clone/;
const CHECKOUT_COPY = /forbids a clone, worktree or other copy of it/;
const GUARD = /User guardrail: agents may inspect git state/;

// The hook checks for the agent's bash (CLAUDE_CODE_SHELL=bash on every machine). The zsh
// traps still guard a nested `zsh -c`, and shellTrap takes the agent's shell as its dialect,
// so these read a command as an agent zsh would.
const inZsh = (command: string) =>
  shellTrap({ command, tool: 'Bash', cwd: process.cwd(), dialect: 'zsh' });

async function assertDeniedInZsh(command: string, reason: RegExp) {
  const refusal = await inZsh(command);
  assert.ok(refusal, `expected deny in zsh for: ${command}`);
  assert.match(refusal, reason, command);
}

async function assertAllowedInZsh(command: string) {
  assert.equal(
    await inZsh(command),
    null,
    `expected allow in zsh for: ${command}`,
  );
}

function assertAllowed(command: string) {
  assert.equal(runHook(command), null, `expected allow for: ${command}`);
}

test('checks a Monitor command as it checks a Bash command, and leaves other tools alone', () => {
  const decide = (tool_name: string, tool_input: object) => {
    const result = spawnSync('node', [SCRIPT], {
      input: JSON.stringify({ tool_name, tool_input, cwd: process.cwd() }),
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout
      ? JSON.parse(result.stdout).hookSpecificOutput
      : undefined;
  };
  const monitor = (command: string) =>
    decide('Monitor', { description: 'deploy', timeout_ms: 300000, command });
  assert.match(
    monitor('git reset --hard')?.permissionDecisionReason ?? '',
    /Blocked git reset/,
  );
  assert.match(
    monitor("while true; do sed -i 's/a/b/' f; sleep 30; done")
      ?.permissionDecisionReason ?? '',
    /sed -i differs between GNU sed/,
  );
  assert.equal(
    monitor('while kill -0 123 2>/dev/null; do sleep 5; done; echo done'),
    undefined,
  );
  assert.equal(
    decide('Read', { file_path: '/tmp/git reset --hard' }),
    undefined,
  );
});

test('hands the cwd of its input to the shell checks, so a relative link lands where the session runs', () => {
  const command = 'ln -s ../../packages/pipes node_modules/@zukhruf/pipes';
  assert.match(
    runHook(command, '/Users/me/code/mutex')?.hookSpecificOutput
      ?.permissionDecisionReason ?? '',
    /makes a link by hand in \/Users\/me\/code\/mutex\/node_modules\/@zukhruf; /,
  );
  assert.equal(runHook(command, '/private/tmp/x'), null);
});

test('blocks git commit --amend, which rewrites the last commit', () => {
  assertBlocked('git commit --amend --no-edit', 'commit');
});

test('blocks git commit --amend inside a compound command', () => {
  assertBlocked('cd x && git commit --amend', 'commit');
});

test('allows a commit that names its paths', () => {
  assertAllowed('git commit -m x -- a.ts');
  assertAllowed('git commit -m x a.ts b.ts');
  assertAllowed('git commit --only -- a.txt');
  assertAllowed('git commit -m x --pathspec-from-file=paths.txt');
  assertAllowed('git -C ~/repo commit -q -F msg.txt -- src');
});

test('blocks a commit that takes the whole shared index', () => {
  assertBlocked('git commit -m x', 'commit', WHOLE_INDEX);
  assertBlocked('git commit -q -F msg.txt', 'commit', WHOLE_INDEX);
  assertBlocked('git commit -am x', 'commit', WHOLE_INDEX);
  assertBlocked('git commit --all -m x', 'commit', WHOLE_INDEX);
  assertBlocked('git commit -a -m x -- a.ts', 'commit', WHOLE_INDEX);
  assertBlocked('git commit -qam x -- a.ts', 'commit', WHOLE_INDEX);
  assertBlocked('git commit --all -m x -- a.ts', 'commit', WHOLE_INDEX);
  assertBlocked('git commit -i -m x -- a.ts', 'commit', WHOLE_INDEX);
  assertBlocked('git commit --include -m x -- a.ts', 'commit', WHOLE_INDEX);
  assertBlocked(
    'GIT_INDEX_FILE=.git/index git commit -m x',
    'commit',
    WHOLE_INDEX,
  );
  assertBlocked('git commit --amend -m x -- a.ts', 'commit', GUARD);
});

// The hook cannot read a shell variable, so `GIT_INDEX_FILE=$I` counts as the
// private index that AGENTS.md has a session make; an unset $I is not caught.
test('allows a commit from a private index and a commit dry run', () => {
  assertAllowed('GIT_INDEX_FILE=$I git commit -m x');
  assertAllowed('export GIT_INDEX_FILE=/tmp/scratch/index; git commit -m x');
  assertAllowed('git commit --dry-run');
});

// The Bash tool's shell starts from the environment the hook gets, so the guard reads a
// GIT_INDEX_FILE that Claude Code itself was started with, and the line can still unset it.
void test.each(
  [
    ['/tmp/scratch/x.index', 'git add a.ts', null],
    ['/tmp/scratch/x.index', 'unset GIT_INDEX_FILE; git add a.ts', 'add'],
    ['.git/index', 'git add a.ts', 'add'],
  ] as const,
  ([index, command, blocked]) =>
    test(`with GIT_INDEX_FILE=${index} in the hook's environment, ${command} is ${blocked === null ? 'allowed' : 'refused'}`, () => {
      const output = runHook(command, process.cwd(), {
        ...RUNNER_ENV,
        GIT_INDEX_FILE: index,
      });
      if (blocked === null) {
        assert.equal(output, null, command);
        return;
      }
      const reason = output?.hookSpecificOutput?.permissionDecisionReason;
      assert.match(reason, new RegExp(`Blocked git ${blocked}\\b`), command);
      assert.match(reason, SHARED_INDEX, command);
    }),
);

// The shell splits an unquoted expansion into fields: `$P` names each path it holds, and
// `"$P"` names one path, which the paths that `git add` staged are not.
void test.each(
  [
    [`P='a.ts b.md'; git add -- $P && git commit --only -m x -- $P`, null],
    [
      `P='a.ts b.md'; git add -- $P && git commit --only -m x -- "$P"`,
      ['add', SHARED_INDEX],
    ],
    ['E=; git $E reset --hard', ['reset', GUARD]],
  ] as const,
  ([command, blocked]) =>
    test(`field splitting: ${command} is ${blocked === null ? 'allowed' : 'refused'}`, () => {
      if (blocked === null) assertAllowed(command);
      else assertBlocked(command, blocked[0], blocked[1]);
    }),
);

test('blocks staging in the shared index that the same command does not commit', () => {
  assertBlocked('git add a.ts', 'add', SHARED_INDEX);
  assertBlocked('git add -A && git commit -m x', 'add', SHARED_INDEX);
  assertBlocked(
    'git add -A && git commit --only -m x -- a.ts',
    'add',
    SHARED_INDEX,
  );
  assertBlocked(
    'git add a.ts b.ts && git commit --only -m x -- a.ts',
    'add',
    SHARED_INDEX,
  );
  assertBlocked(
    'git commit --only -m x -- a.ts && git add a.ts',
    'add',
    SHARED_INDEX,
  );
  assertBlocked(
    'git add a.ts && git commit -m x -- a.ts.bak',
    'add',
    SHARED_INDEX,
  );
  assertBlocked(
    'git add a.ts && GIT_INDEX_FILE=/tmp/i git commit -m x -- a.ts',
    'add',
    SHARED_INDEX,
  );
  assertBlocked(
    'git add a.ts && git commit --dry-run -- a.ts',
    'add',
    SHARED_INDEX,
  );
  assertBlocked('git add a.ts && git commit -a -m x', 'add', SHARED_INDEX);
  assertBlocked('GIT_INDEX_FILE=.git/index git add a.ts', 'add', SHARED_INDEX);
  assertBlocked(
    'export GIT_INDEX_FILE=/tmp/i; unset GIT_INDEX_FILE; git add a.ts',
    'add',
    SHARED_INDEX,
  );
  assertBlocked('git rm old.ts', 'rm', SHARED_INDEX);
  assertBlocked('git mv a.ts b.ts', 'mv', SHARED_INDEX);
  assertBlocked('git apply --cached mine.patch', 'apply', SHARED_INDEX);
  // --3way implies --index unless --cached is given (git-apply(1)), so it stages (#6370).
  assertBlocked('git apply --3way mine.patch', 'apply', SHARED_INDEX);
  assertBlocked(
    'git apply -3 --exclude=package-lock.json mine.patch',
    'apply',
    SHARED_INDEX,
  );
  assertBlocked(
    'git diff --cached -- a.ts | git apply --cached',
    'apply',
    SHARED_INDEX,
  );
  assertBlocked(
    'git diff -R -- a.ts | git apply --cached',
    'apply',
    SHARED_INDEX,
  );
  assertBlocked(
    'git diff --cached -R -- a.ts | git apply --cached other.patch',
    'apply',
    SHARED_INDEX,
  );
  assertBlocked(
    'git update-index --cacheinfo 100644,abc,a.ts',
    'update-index',
    SHARED_INDEX,
  );
  assertBlocked(
    `python3 -c "import subprocess; subprocess.run(['git', 'update-index', '--cacheinfo', f'100644,{b},a.ts'])"`,
    'update-index',
    SHARED_INDEX,
  );
});

test('allows staging that the same command commits, staging in a private index, and the resync of the shared index', () => {
  assertAllowed('git add -- new.ts && git commit --only -m x -- new.ts');
  assertAllowed(
    'git add -- a.ts > /dev/null && git commit --only -m x -- a.ts 2>&1 | tail -1',
  );
  assertAllowed('git add src/a.ts && git commit -m x -- src');
  assertAllowed('git add src/a.ts && git commit -m x -- src/');
  assertAllowed('git add -A -- . && git commit -m base -- .');
  assertAllowed('git add src/a.ts && git commit -m x -- .');
  assertAllowed(
    'mv a.ts b.ts && git add -- a.ts b.ts && git commit --only -m x -- a.ts b.ts',
  );
  assertAllowed('git mv a.ts b.ts && git commit -m x -- a.ts b.ts');
  assertAllowed(
    'GIT_INDEX_FILE=$I git add a.ts && GIT_INDEX_FILE=$I git apply --cached mine.patch',
  );
  assertAllowed('export GIT_INDEX_FILE=/tmp/scratch/index; git add a.ts');
  assertAllowed(
    'git diff --cached -R --binary -- a.ts b.ts | git apply --cached',
  );
  assertAllowed('git apply --cached --check mine.patch');
  assertAllowed('GIT_INDEX_FILE=$I git apply --3way mine.patch');
  assertAllowed('git apply mine.patch');
  assertAllowed('git update-index -q --refresh');
});

test('allows a staging dry run, and reads a heredoc body as commands only when a shell runs it', () => {
  assertAllowed(
    'git add -n src && git rm -q --cached --dry-run a.ts && git mv -n a.ts b.ts',
  );
  assertBlocked('git add -N a.ts', 'add', SHARED_INDEX);
  assertAllowed(
    [
      "cat > .husky/pre-commit <<'EOF'",
      'nx run backend:build',
      'git add openapi.json',
      'EOF',
    ].join('\n'),
  );
  assertAllowed(
    [
      "git commit -F - -- a.ts <<'EOF'",
      'fix: x',
      '',
      'git reset was the cause',
      'EOF',
    ].join('\n'),
  );
  assertBlocked(
    ["bash <<'EOF'", 'git reset --hard', 'EOF'].join('\n'),
    'reset',
    GUARD,
  );
  assertBlocked(
    ["/bin/sh -s <<'EOF'", 'git checkout .', 'EOF'].join('\n'),
    'checkout',
    GUARD,
  );
  assertBlocked(
    ["env FOO=1 zsh <<'EOF'", 'git rebase main', 'EOF'].join('\n'),
    'rebase',
    GUARD,
  );
  assertBlocked(
    ["ssh host <<'EOF'", 'git stash', 'EOF'].join('\n'),
    'stash',
    GUARD,
  );
});

test('blocks a clone of a local checkout and allows a remote or bare repository', async (t) => {
  using folder = new TemporaryFiles().directorySync('git-guard-clone-');
  const dir = folder.path;
  assert.equal(spawnSync('git', ['init', '-q', join(dir, 'work')]).status, 0);
  assert.equal(
    spawnSync('git', ['init', '-q', '--bare', join(dir, 'remote.git')]).status,
    0,
  );
  const clone = (command: string, cwd = dir) =>
    runHook(command, cwd)?.hookSpecificOutput;
  await test.each(
    [
      `git clone ${join(dir, 'work')} /tmp/copy`,
      'git clone --no-local -b main ./work copy',
      `git clone file://${join(dir, 'work')} copy`,
    ],
    (command) =>
      t.test(command, () => {
        assert.match(
          clone(command)?.permissionDecisionReason ?? '',
          CHECKOUT_CLONE,
        );
      }),
  );
  assert.match(
    clone('git clone . /tmp/copy', join(dir, 'work'))
      ?.permissionDecisionReason ?? '',
    CHECKOUT_CLONE,
  );
  await test.each(
    [
      `git clone ${join(dir, 'remote.git')} work2`,
      'git clone $SRC copy',
      'git clone https://github.com/x/y.git',
      'git clone ssh://host/x.git',
      'git clone --depth 1 git@github.com:x/y.git /tmp/y',
    ],
    (command) =>
      t.test(command, () => {
        assert.equal(clone(command), undefined);
      }),
  );
});

// #7216: CLAUDE.md forbids any other copy of a repo, not only a clone. Ezz
// 2026-12-04: git archive of a commit is a read-only snapshot and stays open,
// unless it writes its archive into a checkout.
test('blocks a copy of a checkout made with cp, rsync, ditto or tar, and allows a file, a subfolder, a copy between other folders, an extract and git archive to scratch', async (t) => {
  using folder = new TemporaryFiles().directorySync('git-guard-copy-');
  const dir = folder.path;
  const work = join(dir, 'work');
  assert.equal(spawnSync('git', ['init', '-q', work]).status, 0);
  mkdirSync(join(work, 'src'));
  const copy = (command: string, cwd = dir) =>
    runHook(command, cwd)?.hookSpecificOutput?.permissionDecisionReason ?? '';
  await test.each(
    [
      [`cp -R ${work} /tmp/copy`, dir],
      ['cp -a ./work copy', dir],
      ['cp -r . /tmp/copy', work],
      [`rsync -a ${work}/ /tmp/copy`, dir],
      [`ditto ${work} /tmp/copy`, dir],
      [`tar -czf /tmp/w.tgz -C ${dir} work`, dir],
      [`tar czf /tmp/w.tgz -C ${work} .`, dir],
      [`mkdir -p /tmp/x && cp -R ${work} /tmp/x/`, dir],
      ['git archive -o ./old.tar HEAD', work],
    ] as const,
    ([command, cwd]) =>
      t.test(command, () => {
        assert.match(copy(command, cwd), CHECKOUT_COPY);
      }),
  );
  await test.each(
    [
      [`cp ${work}/README.md /tmp/readme.md`, dir],
      [`cp -R ${work}/src /tmp/src`, dir],
      ['rsync -a /tmp/a/ /tmp/b/', dir],
      // A real command (2026-12-04 transcripts): --files-from copies only the listed files.
      [
        "find packages -name '*.d.ts' | rsync -a --files-from=- . /tmp/dts/",
        work,
      ],
      [`git -C ${work} archive HEAD | tar -x -C /tmp/old`, dir],
      [`git -C ${work} archive -o /tmp/old.tar HEAD`, dir],
      ['tar -xzf /tmp/w.tgz -C /tmp/out', dir],
    ] as const,
    ([command, cwd]) =>
      t.test(command, () => {
        assert.equal(copy(command, cwd), '');
      }),
  );
});

test('allows a clone by URL from a folder that is not a repository, even of a repository checked out elsewhere', () => {
  using dir = new TemporaryFiles().directorySync('git-guard-url-clone-');
  const work = join(dir.path, 'work');
  assert.equal(spawnSync('git', ['init', '-q', work]).status, 0);
  assert.equal(
    spawnSync('git', [
      '-C',
      work,
      'remote',
      'add',
      'origin',
      'https://github.com/JanuaryLabs/zukhruf.git',
    ]).status,
    0,
  );
  const command = `git clone https://github.com/JanuaryLabs/zukhruf.git ${join(dir.path, 'copy')}`;
  assert.equal(runHook(command, dir.path), null, command);
});

test('allows a clone by URL of another repository from inside a checkout', () => {
  using dir = new TemporaryFiles().directorySync('git-guard-url-clone-');
  const work = join(dir.path, 'work');
  assert.equal(spawnSync('git', ['init', '-q', work]).status, 0);
  assert.equal(
    spawnSync('git', [
      '-C',
      work,
      'remote',
      'add',
      'origin',
      'https://github.com/JanuaryLabs/zukhruf.git',
    ]).status,
    0,
  );
  for (const url of [
    'https://github.com/JanuaryLabs/other.git',
    'https://gitlab.com/JanuaryLabs/zukhruf.git',
    'git@github.com:JanuaryLabs/zukhruf-docs.git',
    'https://github.com/JanuaryLabs/zuk.git',
  ]) {
    const command = `git clone ${url} ${join(dir.path, 'copy')}`;
    assert.equal(runHook(command, work), null, command);
  }
});

// 2026-11-15: from inside the mutex checkout an agent ran `git clone --quiet --reference <mutex>
// https://github.com/JanuaryLabs/zukhruf.git <scratch>`, a copy by URL of the repository checked out there.
test('blocks a clone by URL of the repository checked out at the session cwd, and names the routes that stay open', () => {
  using dir = new TemporaryFiles().directorySync('git-guard-url-clone-');
  const work = join(dir.path, 'work');
  assert.equal(spawnSync('git', ['init', '-q', work]).status, 0);
  assert.equal(
    spawnSync('git', [
      '-C',
      work,
      'remote',
      'add',
      'origin',
      'https://github.com/JanuaryLabs/zukhruf.git',
    ]).status,
    0,
  );
  const command = `git clone --quiet --reference ${work} https://github.com/JanuaryLabs/zukhruf.git ${join(dir.path, 'scratch')}`;
  const reason =
    runHook(command, work)?.hookSpecificOutput?.permissionDecisionReason ?? '';
  assert.match(reason, CHECKOUT_CLONE, command);
  assert.match(reason, /Every session shares one checkout/);
  assert.match(reason, /Build and test in the checkout/);
  assert.match(reason, /pre-push Build/);
  assert.match(reason, /git show <rev>:<path>/);
  assert.match(reason, /`!`/);
});

test('blocks a clone by URL of the checked-out repository in its https, ssh and scp spellings, with or without .git and in any case', () => {
  using dir = new TemporaryFiles().directorySync('git-guard-url-clone-');
  const pairs: [string, string][] = [
    [
      'https://github.com/JanuaryLabs/zukhruf.git',
      'git@github.com:JanuaryLabs/zukhruf.git',
    ],
    [
      'https://github.com/JanuaryLabs/zukhruf.git',
      'git@github.com:JanuaryLabs/zukhruf',
    ],
    [
      'https://github.com/JanuaryLabs/zukhruf.git',
      'ssh://git@github.com/JanuaryLabs/zukhruf',
    ],
    [
      'https://github.com/JanuaryLabs/zukhruf.git',
      'https://github.com/JanuaryLabs/zukhruf/',
    ],
    [
      'https://github.com/JanuaryLabs/zukhruf.git',
      'https://GitHub.com/januarylabs/Zukhruf.GIT',
    ],
    [
      'git@github.com:JanuaryLabs/zukhruf.git',
      'https://github.com/JanuaryLabs/zukhruf',
    ],
    [
      'ssh://git@github.com:22/JanuaryLabs/zukhruf',
      'https://github.com/JanuaryLabs/zukhruf.git',
    ],
  ];
  for (const [at, [origin, url]] of pairs.entries()) {
    const work = join(dir.path, `work-${at}`);
    assert.equal(spawnSync('git', ['init', '-q', work]).status, 0);
    assert.equal(
      spawnSync('git', ['-C', work, 'remote', 'add', 'origin', origin]).status,
      0,
    );
    const command = `git clone ${url} ${join(dir.path, 'copy')}`;
    assert.match(
      runHook(command, work)?.hookSpecificOutput?.permissionDecisionReason ??
        '',
      CHECKOUT_CLONE,
      `origin ${origin}: ${command}`,
    );
  }
});

test('blocks a clone by URL of the repository that a remote other than origin names', () => {
  using dir = new TemporaryFiles().directorySync('git-guard-url-clone-');
  const work = join(dir.path, 'work');
  assert.equal(spawnSync('git', ['init', '-q', work]).status, 0);
  assert.equal(
    spawnSync('git', [
      '-C',
      work,
      'remote',
      'add',
      'origin',
      'https://github.com/me/zukhruf.git',
    ]).status,
    0,
  );
  assert.equal(
    spawnSync('git', [
      '-C',
      work,
      'remote',
      'add',
      'upstream',
      'git@github.com:JanuaryLabs/zukhruf.git',
    ]).status,
    0,
  );
  const command = `git clone https://github.com/JanuaryLabs/zukhruf ${join(dir.path, 'copy')}`;
  assert.match(
    runHook(command, work)?.hookSpecificOutput?.permissionDecisionReason ?? '',
    CHECKOUT_CLONE,
    command,
  );
});

test('blocks a clone by URL from a folder inside the checkout', () => {
  using dir = new TemporaryFiles().directorySync('git-guard-url-clone-');
  const work = join(dir.path, 'work');
  assert.equal(spawnSync('git', ['init', '-q', work]).status, 0);
  assert.equal(
    spawnSync('git', [
      '-C',
      work,
      'remote',
      'add',
      'origin',
      'https://github.com/JanuaryLabs/zukhruf.git',
    ]).status,
    0,
  );
  const packages = join(work, 'packages', 'mutex');
  mkdirSync(packages, { recursive: true });
  const command = `git clone https://github.com/JanuaryLabs/zukhruf.git ${join(dir.path, 'copy')}`;
  assert.match(
    runHook(command, packages)?.hookSpecificOutput?.permissionDecisionReason ??
      '',
    CHECKOUT_CLONE,
    command,
  );
});

// --shared takes no path: it shares the objects of the clone source, which the local-folder check reads.
test('blocks a clone that borrows the objects of a checkout through --reference, whatever its URL, and allows a bare reference', async (t) => {
  using dir = new TemporaryFiles().directorySync('git-guard-url-clone-');
  const work = join(dir.path, 'work');
  const bare = join(dir.path, 'cache.git');
  assert.equal(spawnSync('git', ['init', '-q', work]).status, 0);
  assert.equal(spawnSync('git', ['init', '-q', '--bare', bare]).status, 0);
  const copy = join(dir.path, 'copy');
  await test.each(
    [
      `git clone --reference ${work} https://github.com/x/unrelated.git ${copy}`,
      `git clone --reference=${work} https://github.com/x/unrelated.git ${copy}`,
      `git clone --reference-if-able ${work} git@github.com:x/unrelated.git ${copy}`,
      `git clone --dissociate --reference-if-able=${work} https://github.com/x/unrelated.git ${copy}`,
      `git clone --shared ${work} ${copy}`,
    ],
    (command) =>
      t.test(command, () => {
        assert.match(
          runHook(command, dir.path)?.hookSpecificOutput
            ?.permissionDecisionReason ?? '',
          CHECKOUT_CLONE,
        );
      }),
  );
  const command = `git clone --reference ${bare} https://github.com/x/unrelated.git ${copy}`;
  assert.equal(runHook(command, dir.path), null, command);
});

// 2026-11-20: Ezz allowed a tag in a throwaway `git init` repo under the session scratchpad,
// whose remote is a throwaway bare repo there, so a test that arranges a tag runs locally (#6176).
const CLAUDE_TMP = join('/tmp', `claude-${process.getuid?.()}`);

test('allows git tag in a scratchpad repo with no remote or with a bare remote in the scratchpad', () => {
  mkdirSync(CLAUDE_TMP, { recursive: true });
  using project = new TemporaryFiles().directorySync('-git-guard-tag-', {
    parent: CLAUDE_TMP,
  });
  const pad = join(project.path, 'session', 'scratchpad');
  const lone = join(pad, 'lone');
  const work = join(pad, 'work');
  const bare = join(pad, 'remote.git');
  assert.equal(spawnSync('git', ['init', '-q', lone]).status, 0);
  assert.equal(spawnSync('git', ['init', '-q', work]).status, 0);
  assert.equal(spawnSync('git', ['init', '-q', '--bare', bare]).status, 0);
  assert.equal(
    spawnSync('git', ['-C', work, 'remote', 'add', 'origin', bare]).status,
    0,
  );
  mkdirSync(join(work, 'src'));
  const byFileUrl = join(pad, 'by-file-url');
  const byRelativePath = join(pad, 'by-relative-path');
  for (const [repo, url] of [
    [byFileUrl, `file://${bare}`],
    [byRelativePath, '../remote.git'],
  ] satisfies [string, string][]) {
    assert.equal(spawnSync('git', ['init', '-q', repo]).status, 0);
    assert.equal(
      spawnSync('git', ['-C', repo, 'remote', 'add', 'origin', url]).status,
      0,
    );
  }
  using outside = new TemporaryFiles().directorySync('git-guard-tag-');
  for (const [command, cwd] of [
    ['git tag v1', lone],
    ['git tag -a v1 -m v1', work],
    ['git tag -d v1', join(work, 'src')],
    ['git tag v1', byFileUrl],
    ['git tag v1', byRelativePath],
    [`git -C ${work} tag v2`, outside.path],
  ] satisfies [string, string][]) {
    assert.equal(runHook(command, cwd), null, `${command} in ${cwd}`);
  }
});

test('allows git tag in a repo under ~/.claude/scratch, also named by -C with a tilde', () => {
  const home = join(homedir(), '.claude', 'scratch');
  mkdirSync(home, { recursive: true });
  using folder = new TemporaryFiles().directorySync('git-guard-tag-', {
    parent: home,
  });
  const repo = join(folder.path, 'work');
  assert.equal(spawnSync('git', ['init', '-q', repo]).status, 0);
  assert.equal(runHook('git tag v1', repo), null, repo);
  const tilde = `~/${repo.slice(homedir().length + 1)}`;
  assert.equal(runHook(`git -C ${tilde} tag v1`, process.cwd()), null, tilde);
});

test('allows git tag in a repo under the scratch folder of CLAUDE_CONFIG_DIR, which ~/.claude/scratch stands for only when it is unset', () => {
  using config = new TemporaryFiles().directorySync('git-guard-config-');
  const repo = join(config.path, 'scratch', 'work');
  assert.equal(spawnSync('git', ['init', '-q', repo]).status, 0);

  const inProfile = runHook('git tag v1', repo, {
    ...RUNNER_ENV,
    CLAUDE_CONFIG_DIR: config.path,
  });
  const withoutProfile = runHook('git tag v1', repo);

  assert.equal(inProfile, null, repo);
  assert.equal(
    withoutProfile?.hookSpecificOutput?.permissionDecision,
    'deny',
    repo,
  );
});

test('blocks git tag in a scratchpad repo whose remote is a network URL, a checkout, or a bare repo outside the scratchpad', () => {
  mkdirSync(CLAUDE_TMP, { recursive: true });
  using project = new TemporaryFiles().directorySync('-git-guard-tag-', {
    parent: CLAUDE_TMP,
  });
  using outside = new TemporaryFiles().directorySync('git-guard-tag-');
  const pad = join(project.path, 'session', 'scratchpad');
  const bare = join(pad, 'remote.git');
  const outsideBare = join(outside.path, 'remote.git');
  const checkout = join(pad, 'checkout');
  for (const repo of [bare, outsideBare])
    assert.equal(spawnSync('git', ['init', '-q', '--bare', repo]).status, 0);
  assert.equal(spawnSync('git', ['init', '-q', checkout]).status, 0);
  const remotes: [string, string[][]][] = [
    [
      'github',
      [
        [
          'remote',
          'add',
          'origin',
          'https://github.com/JanuaryLabs/zukhruf.git',
        ],
      ],
    ],
    [
      'scp',
      [['remote', 'add', 'origin', 'git@github.com:JanuaryLabs/zukhruf.git']],
    ],
    [
      'second',
      [
        ['remote', 'add', 'origin', bare],
        [
          'remote',
          'add',
          'upstream',
          'https://github.com/JanuaryLabs/zukhruf.git',
        ],
      ],
    ],
    [
      'pushurl',
      [
        ['remote', 'add', 'origin', bare],
        [
          'remote',
          'set-url',
          '--push',
          'origin',
          'https://github.com/JanuaryLabs/zukhruf.git',
        ],
      ],
    ],
    ['checkout', [['remote', 'add', 'origin', checkout]]],
    ['outside', [['remote', 'add', 'origin', outsideBare]]],
  ];
  for (const [name, setup] of remotes) {
    const work = join(pad, name);
    assert.equal(spawnSync('git', ['init', '-q', work]).status, 0);
    for (const args of setup)
      assert.equal(spawnSync('git', ['-C', work, ...args]).status, 0);
    // Git reads `git@github.com:…` as a host, even when a folder of that name exists.
    if (name === 'scp')
      assert.equal(
        spawnSync('git', [
          'init',
          '-q',
          '--bare',
          join(work, 'git@github.com:JanuaryLabs', 'zukhruf.git'),
        ]).status,
        0,
      );
    const reason =
      runHook('git tag v1', work)?.hookSpecificOutput
        ?.permissionDecisionReason ?? '';
    assert.match(reason, /Blocked git tag\b/, name);
  }
});

test('blocks git tag in a repo outside the scratchpad, and on a repo that -C, GIT_DIR, cd or a script cwd names from a scratchpad', () => {
  mkdirSync(CLAUDE_TMP, { recursive: true });
  using project = new TemporaryFiles().directorySync('-git-guard-tag-', {
    parent: CLAUDE_TMP,
  });
  using outside = new TemporaryFiles().directorySync('git-guard-tag-');
  const pad = join(project.path, 'session', 'scratchpad');
  const scratch = join(pad, 'work');
  const real = join(outside.path, 'work');
  const notScratchpad = join(project.path, 'session', 'other', 'work');
  const literalVariable = join(pad, '$REPO');
  for (const repo of [scratch, real, notScratchpad, literalVariable])
    assert.equal(spawnSync('git', ['init', '-q', repo]).status, 0);
  const link = join(pad, 'link');
  symlinkSync(real, link);
  for (const [command, cwd] of [
    ['git tag v1', real],
    ['git tag v1', notScratchpad],
    ['git tag v1', process.cwd()],
    ['git tag v1', pad],
    [`git -C ${real} tag v1`, scratch],
    [`GIT_DIR=${join(real, '.git')} git tag v1`, scratch],
    [`git --git-dir=${join(real, '.git')} tag v1`, scratch],
    ['git -C $REPO tag v1', pad],
    ['git tag v1', link],
    [`cd ${real} && git tag v1`, scratch],
    [`pushd ${real}; git tag v1`, scratch],
    [`cd ${real} && bash -c 'git tag v1'`, scratch],
    [
      `node -e "require('child_process').execSync('git tag v1', { cwd: '${real}' })"`,
      scratch,
    ],
  ] satisfies [string, string][]) {
    const reason =
      runHook(command, cwd)?.hookSpecificOutput?.permissionDecisionReason ?? '';
    assert.match(reason, /Blocked git tag\b/, `${command} in ${cwd}`);
  }
});

test('allows git remote -v', () => {
  assertAllowed('git remote -v');
});

test('allows git remote get-url origin', () => {
  assertAllowed('git remote get-url origin');
});

test('allows git remote add', () => {
  assertAllowed('git remote add origin https://github.com/x/y.git');
});

test('allows git remote set-url', () => {
  assertAllowed('git remote set-url origin https://github.com/x/z.git');
});

test('allows git remote remove', () => {
  assertAllowed('git remote remove upstream');
});

test('allows wiring a new checkout to its remote and upstream in one command', () => {
  assertAllowed(
    'cd ~/repo && git remote add origin https://github.com/x/y.git && git fetch origin main && git branch --set-upstream-to=origin/main main',
  );
});

// #1186: these change no ref, index or file of the work tree: merge-tree writes only
// objects, stripspace is a text filter, and branch --list reads its words as patterns.
test('allows git merge-tree, git stripspace and git branch --list with patterns', () => {
  assertAllowed('git merge-tree --write-tree main HEAD');
  assertAllowed('git merge-tree --write-tree --name-only origin/main HEAD');
  assertAllowed('git stripspace < msg.txt');
  assertAllowed("git branch --list 'bug*'");
  assertAllowed("git branch -a --list 'release/*' 'hotfix/*'");
  assertAllowed("git branch -l 'bug*'");
});

test('still blocks git branch with a name and no --list', () => {
  assertBlocked("git branch 'bug-1'", 'branch');
});

test('allows git branch -u to set the upstream', () => {
  assertAllowed('git branch -u origin/main');
});

test('allows git branch --unset-upstream', () => {
  assertAllowed('git branch --unset-upstream');
});

test('still blocks git branch -D', () => {
  assertBlocked('git branch -D main', 'branch');
});

test('blocks an upstream change that also deletes a branch', () => {
  assertBlocked('git branch -u origin/main -D other', 'branch');
});

// Review #7588 F5 (Ezz 2026-12-07): `git config core.hooksPath <folder>` gets the test that
// `-c core.hooksPath=` gets: the folder is inside the repo and holds a commit or push hook.
test('allows git config core.hooksPath at a hook folder of the repo, and refuses any other folder', () => {
  using folder = new TemporaryFiles().directorySync('git-guard-hooks-path-');
  const repo = join(folder.path, 'repo');
  assert.equal(spawnSync('git', ['init', '-q', repo]).status, 0);
  mkdirSync(join(repo, '.husky'));
  writeFileSync(join(repo, '.husky', 'pre-commit'), '');
  mkdirSync(join(repo, 'empty'));
  const decision = (command: string) =>
    runHook(command, repo)?.hookSpecificOutput?.permissionDecision;
  assert.equal(decision('git config core.hooksPath .husky'), undefined);
  assert.equal(decision('git config --local core.hooksPath .husky'), undefined);
  assert.equal(decision('git config core.hooksPath /dev/null'), 'deny');
  assert.equal(decision('git config core.hooksPath empty'), 'deny');
  assert.equal(
    decision('git config --global core.hooksPath ../elsewhere'),
    'deny',
  );
  // A set beyond this repo reaches repos whose hooks the test never reads, even when the
  // folder exists here.
  assert.equal(decision('git config --global core.hooksPath .husky'), 'deny');
  assert.equal(decision('git config --system core.hooksPath .husky'), 'deny');
  assert.equal(
    decision('git config --file ../shared.cfg core.hooksPath .husky'),
    'deny',
  );
  assert.equal(
    decision('git config --global --unset core.hooksPath'),
    undefined,
  );
  assert.equal(decision('git config --unset core.hooksPath'), undefined);
});

test('allows unsetting core.hooksPath in another repo', () => {
  assertAllowed('git -C ~/repo config --unset core.hooksPath');
});

test('still blocks core.hooksPath for every repo of the user', () => {
  assertBlocked('git config --global core.hooksPath .husky', 'config');
});

test('still blocks a config write to another key', () => {
  assertBlocked('git config user.email x@y.z', 'config');
});

test('allows git count-objects', () => {
  assertAllowed('git count-objects -vH');
});

test('allows a command help page', () => {
  assertAllowed('git filter-repo --help');
});

test('allows git help', () => {
  assertAllowed('git help reset');
});

test('still blocks git filter-repo', () => {
  assertBlocked('git filter-repo --path apps', 'filter-repo');
});

test('still blocks git reset after a help flag elsewhere', () => {
  assertBlocked('git reset --hard --help', 'reset');
});

test('still blocks git reset --hard', () => {
  assertBlocked('git reset --hard', 'reset');
});

test('still allows git status', () => {
  assertAllowed('git status');
});

test('blocks a refused git command behind a wrapper option that takes a value', () => {
  assertBlocked('env -C /tmp git reset --hard', 'reset', GUARD);
  assertBlocked('env -u FOO git rebase main', 'rebase', GUARD);
  assertBlocked('env -P /usr/bin git reset --hard', 'reset', GUARD);
  assertBlocked('env -iC /tmp git reset --hard', 'reset', GUARD);
  assertBlocked('sudo -u root git reset --hard', 'reset', GUARD);
  assertBlocked('sudo --user root git reset --hard', 'reset', GUARD);
  assertBlocked('nice -n 5 git reset --hard', 'reset', GUARD);
  assertBlocked('xargs -I {} git branch -D {}', 'branch', GUARD);
  assertBlocked('time -o times.txt git reset --hard', 'reset', GUARD);
  assertBlocked('exec -a name git reset --hard', 'reset', GUARD);
});

// @zukhruf/shell 0.8.664 (zukhruf 9630595b) no longer splits env -S's string: the walk
// reports it as an unwalked script, so any env -S string is refused, read-only git too.
void test.each(
  [
    ['env -S', "env -S 'git reset --hard'"],
    ['env -iS', "env -iS 'git reset --hard'"],
    ['env -S joined to its string', "env '-Sgit reset --hard'"],
    [
      'env -S whose string holds a wrapper option',
      "env -S '-C /tmp git stash'",
    ],
    ['env -S after another option', "env -u FOO -S 'git reset --hard'"],
    ['env -S nested in env -S', `env -S "-u FOO -S 'git reset --hard'"`],
    ['env -S with read-only git', "env -S 'git status'"],
  ] as const,
  ([shape, command]) =>
    test(`refuses the string of ${shape} as a script it cannot read`, () => {
      assertDenied(
        command,
        /^Blocked: the shell guard cannot read a script this command runs \(its text depends on a value the guard cannot know\)/,
      );
    }),
);

test('blocks a refused git command behind a wrapper named by its path', () => {
  assertBlocked('/usr/bin/env -C /tmp git reset --hard', 'reset', GUARD);
});

test('reads a heredoc as commands when a wrapper with an option value runs a shell on it', () => {
  assertBlocked(
    ["env -C /tmp bash <<'EOF'", 'git reset --hard', 'EOF'].join('\n'),
    'reset',
    GUARD,
  );
});

test('allows read-only git behind wrapper options, and git as an argument of the wrapped command', () => {
  assertAllowed('env -C /tmp git status');
  assertAllowed('env FOO=1 git log');
  assertAllowed('sudo -u root git log');
  assertAllowed('env -u FOO echo git reset --hard');
});

test('allows git fetch of a remote branch', () => {
  assertAllowed('git fetch origin main --quiet');
});

test('allows git fetch with -C inside a compound command', () => {
  assertAllowed('cd x && git -C /tmp/repo fetch --prune');
});

test('allows git ls-remote', () => {
  assertAllowed('git ls-remote origin refs/heads/main');
});

test('allows git rm that the same command commits', () => {
  assertAllowed('git rm -r -q -- old && git commit --only -m x -- old');
});

test('allows git hash-object and git update-index in a private index, which stage one file without its other hunks', () => {
  assertAllowed(
    'blob=$(git show HEAD:docs/a.md | sed s/x/y/ | git hash-object -w --stdin) && GIT_INDEX_FILE=$I git update-index --cacheinfo "100644,$blob,docs/a.md"',
  );
});

test('blocks git stash, which moves working-tree changes away', () => {
  assertBlocked('git stash', 'stash');
});

test('blocks git stash push with a message', () => {
  assertBlocked('git stash push -m x', 'stash');
});

test('blocks git stash pop in another repo', () => {
  assertBlocked('git -C /tmp stash pop', 'stash');
});

test('blocks git stash inside a compound command', () => {
  assertBlocked('cd x && git stash', 'stash');
});

test('blocks git stash inside bash -c', () => {
  assertBlocked('bash -c "git stash"', 'stash');
});

test('allows git stash list', () => {
  assertAllowed('git stash list');
});

test('allows git stash show -p', () => {
  assertAllowed('git stash show -p');
});

test('allows git interpret-trailers --parse, which only reads a message and prints its trailers', () => {
  assertAllowed('git interpret-trailers --parse < message.txt');
  assertAllowed(
    'printf "x\\n\\nCo-authored-by: a <a@b>\\n" | git interpret-trailers --parse',
  );
  assertAllowed('git interpret-trailers --parse message.txt');
});

test('blocks git interpret-trailers that writes a file or adds a trailer', () => {
  assertBlocked(
    'git interpret-trailers --parse --in-place message.txt',
    'interpret-trailers',
    GUARD,
  );
  assertBlocked(
    'git interpret-trailers --in-place --trailer "x: y" message.txt',
    'interpret-trailers',
    GUARD,
  );
  assertBlocked(
    'git interpret-trailers --trailer "x: y" message.txt',
    'interpret-trailers',
    GUARD,
  );
});

test('blocks the call when its input is not JSON', () => {
  const result = spawnSync('node', [SCRIPT], {
    input: 'not json',
    encoding: 'utf8',
  });
  assert.equal(result.status, 2, result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /could not read its input/);
});

test('blocks git read-tree that would write the shared index or the working tree', () => {
  assertBlocked('git read-tree HEAD', 'read-tree');
  assertBlocked('GIT_INDEX_FILE=.git/index git read-tree HEAD', 'read-tree');
  assertBlocked(
    'GIT_INDEX_FILE="$PWD/.git/index" git read-tree HEAD',
    'read-tree',
  );
  assertBlocked(
    'GIT_INDEX_FILE=/Users/me/repo/.git/index git read-tree HEAD',
    'read-tree',
  );
  assertBlocked(
    'GIT_INDEX_FILE=/tmp/x/index git read-tree -u HEAD',
    'read-tree',
  );
  assertBlocked(
    'GIT_INDEX_FILE=/tmp/x/index git read-tree -m -u HEAD',
    'read-tree',
  );
  assertBlocked(
    'GIT_INDEX_FILE=/tmp/x/index git read-tree -mu HEAD',
    'read-tree',
  );
});

test('allows git read-tree into a private index named on the same command', () => {
  assertAllowed('GIT_INDEX_FILE=/tmp/scratch/index git read-tree HEAD');
  assertAllowed(
    'cd repo && GIT_INDEX_FILE="$I" git read-tree HEAD && GIT_INDEX_FILE="$I" git apply --cached my.patch',
  );
});

test('blocks a commit or push that skips the repo hooks', () => {
  assertBlocked('git commit --no-verify -m x -- a.ts', 'commit');
  assertBlocked('git commit -n -m x -- a.ts', 'commit');
  assertBlocked('git commit -nm x -- a.ts', 'commit');
  assertBlocked('git commit --no-v -m x -- a.ts', 'commit');
  assertBlocked(
    'git add a.ts && git commit -m "fix" --no-verify -- a.ts',
    'commit',
  );
  assertBlocked('git push --no-verify origin main', 'push');
});

test('allows a push dry run and a message that only mentions the flag', () => {
  assertAllowed('git push -n origin main');
  assertAllowed('git commit -mn -- a.ts');
  assertAllowed(
    'git commit -m "explain why -n and --no-verify are blocked" -- a.ts',
  );
});

test('allows --no-verify on a commit dry run, which runs no hook', () => {
  assertAllowed('git commit --dry-run --no-verify -- a.ts');
  assertAllowed('git commit --dry --no-verify');
  assertAllowed(
    'git commit --dry-run --porcelain --no-verify --pathspec-from-file=paths.txt',
  );
  assertBlocked('git commit --no-verify -m x -- --dry-run', 'commit');
});

test('blocks git that a script runs where the Bash command does not show it', () => {
  assertBlocked(
    `node -e "require('node:child_process').execSync('git reset --hard')"`,
    'reset',
  );
  assertBlocked(
    `node --input-type=module --eval "import { execFileSync } from 'node:child_process'; execFileSync('git', ['rebase', 'main'])"`,
    'rebase',
  );
  assertBlocked(
    `python3 -c "import subprocess; subprocess.run(['git', 'checkout', '.'])"`,
    'checkout',
  );
  assertBlocked(`python -c "import os; os.system('git stash')"`, 'stash');
  assertBlocked(
    [
      "node <<'EOF'",
      "const { execSync } = require('node:child_process');",
      "execSync('git restore src/a.ts');",
      'EOF',
    ].join('\n'),
    'restore',
  );
  assertBlocked(
    `bun -p "require('node:child_process').execSync('git switch main')"`,
    'switch',
  );
  assertBlocked(
    `deno eval "import { execSync } from 'node:child_process'; execSync('git merge x')"`,
    'merge',
  );
  assertBlocked(
    [
      "tsx <<'EOF'",
      "import { execSync } from 'node:child_process';",
      "execSync('git stash');",
      'EOF',
    ].join('\n'),
    'stash',
  );
});

test('reads a git argument list past an item that is not a string literal', () => {
  assertAllowed(
    [
      "python3 - <<'EOF'",
      'import subprocess',
      "root = '/repo'",
      "subprocess.run(['git', '-C', root, 'show', 'HEAD:README.md'], check=True)",
      "subprocess.run(['git', '-C', root, 'log', '--format', f'%H,{fmt},%s'])",
      'EOF',
    ].join('\n'),
  );
  assertAllowed(
    `python3 -c "import subprocess; subprocess.run(['git', *args])"`,
  );
  assertBlocked(
    `python3 -c "import subprocess; subprocess.run(['git', '-C', root, 'reset', '--hard'])"`,
    'reset',
  );
  assertBlocked(
    `python3 -c "import subprocess; subprocess.run(['git', '-C', os.path.join(a, b), 'checkout', '.'])"`,
    'checkout',
  );
});

test('allows a script that writes source code holding a git call, and still reads the code after a stray quote', () => {
  assertAllowed(
    [
      "python3 - <<'EOF'",
      "p = 'src/push.test.ts'",
      's = open(p).read()',
      's = s.replace("""old""", """',
      "execFileSync('git', ['config', 'user.email', 'x@y.z'], { cwd: folder });",
      '""")',
      'open(p, "w").write(s)',
      'EOF',
    ].join('\n'),
  );
  assertBlocked(
    [
      "python3 - <<'EOF'",
      'import subprocess',
      "# don't keep the edit",
      "subprocess.run(['git', 'checkout', '--', 'a.ts'])",
      'EOF',
    ].join('\n'),
    'checkout',
  );
});

test('allows a script that runs read-only git, or only mentions git', () => {
  assertAllowed(
    `node -e "console.log(require('node:child_process').execSync('git status --short').toString())"`,
  );
  assertAllowed(
    `python3 -c "import subprocess; print(subprocess.run(['git', 'log', '-1']).returncode)"`,
  );
  assertAllowed(`node -e "console.log('git reset is blocked by the hook')"`);
  assertAllowed(`grep -n "execSync('git reset" src/*.ts`);
});

function assertDenied(command: string, reason: RegExp) {
  const output = runHook(command);
  assert.equal(
    output?.hookSpecificOutput?.permissionDecision,
    'deny',
    `expected deny for: ${command}`,
  );
  assert.match(output.hookSpecificOutput.permissionDecisionReason, reason);
}

// #8665: a script the walk does not read may run any git, so the hook refuses it.
const UNWALKED = /cannot read a script this command runs/;
const NESTED_PUSH = Array.from({ length: 5 }).reduce<string>(
  (script) => `bash -c '${script.replaceAll("'", String.raw`'\''`)}'`,
  'git push',
);
void test.each(
  [
    ['a git push nested 5 shells deep', NESTED_PUSH],
    ['an eval of a variable', 'eval "$x"'],
    [
      'a called function that evals an argument the walk cannot know',
      `f() { eval "$1"; }; f "$x"`,
    ],
  ] as const,
  ([shape, command]) =>
    test(`refuses ${shape}`, () => {
      assertDenied(command, UNWALKED);
    }),
);

// #8706: the guard reaches the git that really runs, or refuses the line.
void test.each(
  [
    [
      'a -c string whose known value holds the subcommand',
      `sub='reset --hard'; bash -c "git $sub"`,
    ],
    ['nice -N', 'nice -5 git reset --hard'],
    ['nice --adjustment=N', 'nice --adjustment=5 git reset --hard'],
    ['env --debug', 'env --debug git reset --hard'],
    ['env --default-signal=SIG', 'env --default-signal=PIPE git reset --hard'],
    ['an alias defined on the same line', 'alias git=true; git reset --hard'],
    ['the program docker exec runs', 'docker exec c git reset --hard'],
    [
      'an alias whose value ends in a blank, which expands the next word too',
      "alias sudo='sudo '\nalias g=git\nsudo g reset --hard",
    ],
    [
      'a docker run option that takes no value',
      'docker run --disable-content-trust img git reset --hard',
    ],
    [
      'a short docker run option that takes no value',
      'docker run -q img git reset --hard',
    ],
    ['xargs -i', 'xargs -i git reset --hard {}'],
    // #8726
    ["a trap's action", "trap 'git reset --hard' EXIT"],
    ['a known value split into the program word', 'x="git reset"; $x --hard'],
    ['npx -c', "npx -c 'git reset --hard'"],
    ['pnpm exec in shell mode', "pnpm exec -c 'git reset --hard'"],
    [
      'the last of two heredocs, which bash reads',
      "bash <<'EOF' <<'END'\nls\nEOF\ngit reset --hard\nEND",
    ],
  ] as const,
  ([shape, command]) =>
    test(`blocks the git behind ${shape}`, () => {
      assertBlocked(command, 'reset', GUARD);
    }),
);

void test.each(
  [
    ['a -c string with an unknown value', 'bash -c "git $x"', UNWALKED],
    [
      'an unquoted heredoc to bash with an unknown value',
      'bash <<EOF\ngit $x\nEOF',
      UNWALKED,
    ],
    [
      'a wrapper option the guard does not know',
      'nice --bogus git push',
      /cannot tell which command this runs/,
    ],
    [
      'an xargs option the guard does not know',
      'xargs --bogus git reset --hard',
      /cannot tell which command this runs/,
    ],
    [
      'an ssh option the guard does not know',
      'ssh -j h git push',
      /cannot tell which command this runs/,
    ],
    // #8726
    ["a value ssh's command does not know", 'ssh h "git $x"', UNWALKED],
    ["a value watch's command does not know", 'watch "git $x"', UNWALKED],
    ['pnpx -c of a script it does not know', 'pnpx -c "git $x"', UNWALKED],
    ['a program output piped into bash', 'curl https://x | bash', UNWALKED],
    ['a file piped into sh -s', 'cat s.sh | sh -s', UNWALKED],
    [
      'an echo of an unknown value piped into bash',
      'echo "git $x" | bash',
      UNWALKED,
    ],
    [
      'a printf of an unknown value piped into bash',
      String.raw`printf '%s\n' "$x" | bash`,
      UNWALKED,
    ],
    ['a trap action it does not know', 'trap "$x" EXIT', UNWALKED],
    [
      'a brace expansion in the program word',
      '{git,reset,--hard}',
      /cannot tell which program this runs/,
    ],
    [
      'a glob in the program word',
      '/usr/bin/gi? reset --hard',
      /cannot tell which program this runs/,
    ],
    // #9275
    [
      'a csh -c string',
      "csh -c 'git push'",
      /^Blocked: the shell guard cannot read a script this command runs \(csh is a shell whose language it does not read\): csh -c 'git push'; write the command out\./,
    ],
    [
      'a tcsh -c string',
      "tcsh -c 'rm -rf x'",
      /^Blocked: the shell guard cannot read a script this command runs \(tcsh is a shell whose language it does not read\): tcsh -c 'rm -rf x'; write the command out\./,
    ],
    [
      'a csh that a python script starts',
      String.raw`python -c "import os; os.system('git status; csh -c git\\ push')"`,
      /^Blocked a script the guard cannot read \(csh -c git push\)\. A shell command that a node or python script of this command runs starts a shell whose language the guard does not read/,
    ],
  ] as const,
  ([shape, command, reason]) =>
    test(`refuses ${shape}`, () => {
      assertDenied(command, reason);
    }),
);

test('allows an alias that names itself, spelled out once', () => {
  assertAllowed(`alias ls='ls -a'\nls x`);
});

void test.each(
  [
    [
      'a for loop over literal words, which gives its variable each word',
      'for p in a b; do bash -c "cd packages/$p && npm test"; done',
    ],
    ['arithmetic of literals in a -c string', 'bash -c "echo $((1+2)); ls"'],
    ["GNU nice's obsolete --N", 'nice --10 npm test'],
    // #8726
    [
      'a literal heredoc that cat pipes into bash',
      "cat <<'EOF' | bash\nls\nEOF",
    ],
    ['a literal echo piped into bash', 'echo ls | bash'],
    ['an ssh command of literal words', 'ssh h ls'],
    ['an ssh command that is one quoted script', 'ssh h "cd /x && ls"'],
    ["a trap's action that runs no git", "trap 'rm -f /tmp/x' EXIT"],
    ['watch of literal words', 'watch -n 5 npm test'],
    // #9275: bash is a shell the walk reads.
    ['a bash -c string of read-only git', "bash -c 'git status'"],
  ] as const,
  ([shape, command]) =>
    test(`allows ${shape}`, () => {
      assertAllowed(command);
    }),
);

test('blocks a variable that zsh would read with a modifier because a colon and a letter follow it', async () => {
  await assertDeniedInZsh('npx nx run $p:lint', /zsh/);
  await assertDeniedInZsh(
    'for p in a b; do npx nx run $p:typecheck; done',
    /\$\{p\}:typecheck/,
  );
  await assertDeniedInZsh('git show $P:libs/x.ts', /zsh/);
  await assertDeniedInZsh('echo "$dir:src"', /zsh/);
});

test('allows braced, single-quoted, escaped and non-modifier uses of a variable before a colon', async () => {
  await assertAllowedInZsh('npx nx run "${p}:lint"');
  await assertAllowedInZsh(`echo '$p:lint'`);
  await assertAllowedInZsh('echo \\$p:lint');
  await assertAllowedInZsh('curl http://$HOST:8080/health');
  await assertAllowedInZsh('PATH=$PATH:/usr/local/bin node x.js');
  await assertAllowedInZsh(
    ["cat > notes.md <<'EOF'", 'run nx run $p:lint', 'EOF'].join('\n'),
  );
});

test('allows a variable before a colon and a letter that zsh does not read as a modifier', async () => {
  await assertAllowedInZsh('for p in a b; do npx nx run $p:build; done');
  await assertAllowedInZsh('jq ".[$c:packages]" x.json');
  await assertAllowedInZsh(
    'echo "$PICKED:ok $S1:deny $img:bootstrap $p:prisma"',
  );
});

test('blocks a modifier that zsh reads through a g, f or w prefix or a substitution', async () => {
  await assertDeniedInZsh('npx nx run $p:generate', /`:ge` modifier/);
  await assertDeniedInZsh('npx nx run $p:watch', /`:wa` modifier/);
  await assertDeniedInZsh('npx nx run $p:serve', /`:s` modifier/);
});

test('reads quotes inside $( ) apart from the quotes around it, and skips comments', async () => {
  await assertAllowedInZsh(
    `K="$(grep '^K=' .env | cut -d= -f2- | tr -d '"')" node -e 'const done = (why) => why'`,
  );
  await assertAllowedInZsh(
    'echo "$s: $(grep -vE "function $s|const $s =" f | wc -l)"',
  );
  await assertAllowedInZsh("echo ok # $p:lint don't");
  await assertDeniedInZsh('echo "$(echo $p:lint)"', /`:l` modifier/);
  await assertDeniedInZsh('x=$(echo $p:lint)', /`:l` modifier/);
  await assertDeniedInZsh('echo "$(date)" $p:lint', /`:l` modifier/);
  await assertDeniedInZsh('echo "$(npx nx run $p:test)"', /`:t` modifier/);
});

test('blocks an assignment to the zsh names status and path', async () => {
  await assertDeniedInZsh(
    'status=$(curl -s -o /dev/null -w "%{http_code}" x)',
    /zsh keeps `status`/,
  );
  await assertDeniedInZsh('f() { local status=1; }', /zsh keeps `status`/);
  await assertDeniedInZsh('read -r id status <<< "1 ok"', /zsh keeps `status`/);
  await assertDeniedInZsh(
    'for path in a b; do echo $path; done',
    /zsh ties `path`/,
  );
  await assertDeniedInZsh('x=1; path=/tmp/x; ls', /zsh ties `path`/);
  await assertDeniedInZsh('if true; then status=1; fi', /zsh keeps `status`/);
  for (const word of [
    'typeset',
    'declare',
    'export',
    'readonly',
    'integer',
    'float',
  ]) {
    await assertDeniedInZsh(`${word} status=1`, /zsh keeps `status`/);
  }
  await assertDeniedInZsh(
    'select path in a b; do break; done',
    /zsh ties `path`/,
  );
  await assertDeniedInZsh('path+=(/opt/bin)', /zsh ties `path`/);
  await assertDeniedInZsh('read -d , status <<< "a,b"', /zsh keeps `status`/);
  await assertDeniedInZsh(
    'while read -r status; do :; done < f',
    /zsh keeps `status`/,
  );
});

test('allows status and path as arguments, in quotes, in another shell or language, and in a heredoc', async () => {
  await assertAllowedInZsh('echo status=done && jq ".status=1" f.json');
  await assertAllowedInZsh(
    `curl -w "status=%{http_code}" x && node -e "const path = 1"`,
  );
  await assertAllowedInZsh('STATUS=1 my_status=2 PATH_X=3 env');
  await assertAllowedInZsh(`bash -c 'status=1; echo $status'`);
  await assertAllowedInZsh(
    ['cat > run.sh <<EOF', 'status=1', 'path=/tmp', 'EOF'].join('\n'),
  );
  await assertAllowedInZsh('read -r run_state <<< ok');
  await assertAllowedInZsh('read -r -d path line <<< x');
  await assertAllowedInZsh('"status=1" env');
});

test('blocks a commit whose message carries an attribution trailer', async () => {
  const { writeFileSync } = await import('node:fs');
  using folder = new TemporaryFiles().directorySync('git-guard-');
  const dir = folder.path;
  const message = join(dir, 'msg.txt');
  writeFileSync(
    message,
    'feat: x\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n',
  );
  assertBlocked(
    'git commit -m "feat: x\n\nCo-Authored-By: Claude <noreply@anthropic.com>" -- a.ts',
    'commit',
  );
  assertBlocked(
    [
      "git commit -F - -- a.ts <<'EOF'",
      'feat: x',
      '',
      'Claude-Session: 1234',
      'EOF',
    ].join('\n'),
    'commit',
  );
  assertBlocked(`git commit -F ${message} -- a.ts`, 'commit');
  assertBlocked(`git commit --file ${message} -- a.ts`, 'commit');
  assertBlocked(`git commit --file=${message} -- a.ts`, 'commit');
  assertBlocked(`git commit -F${message} -- a.ts`, 'commit');
  const relative = runHook(
    'git commit -F msg.txt -- a.ts',
    dir,
  )?.hookSpecificOutput;
  assert.equal(
    relative?.permissionDecision,
    'deny',
    'expected deny for a message file relative to the session cwd',
  );
});

test('allows a commit that only mentions Claude, and a log search for a trailer', () => {
  assertAllowed(
    'git commit -m "fix: drop the Claude attribution from the brief" -- a.ts',
  );
  assertAllowed('git log --grep="Co-Authored-By:" --oneline');
});

void test.each(
  ['git reset --hard HEAD~1', 'git checkout -b fix/x'],
  (command) =>
    test(`a blocked ${command} names the routes that stay open`, () => {
      const reason =
        runHook(command)?.hookSpecificOutput?.permissionDecisionReason ?? '';
      assert.match(reason, /git show HEAD:<path> > <path>/);
      assert.match(reason, /git for-each-ref/);
      assert.match(reason, /current branch/);
      assert.match(reason, /fix forward/);
      assert.match(reason, /`!`/);
    }),
);

const PIPED_COMMIT = /A pipe after git commit hides its exit status/;

// 2026-11-07: `git commit … | tail -1 && agent-backlog done 3915` closed a ticket although the
// pre-commit hook refused the commit, because the pipeline's status was tail's.
test('blocks a piped git commit that a later && depends on, unless pipefail is set', () => {
  assertBlocked(
    'git add -- a.ts && git commit --only -m x -- a.ts 2>&1 | tail -1 && agent-backlog items complete 3915',
    'commit',
    PIPED_COMMIT,
  );
  assertBlocked(
    'git commit --only -m x -- a.ts | grep -v notice && echo done',
    'commit',
    PIPED_COMMIT,
  );
  assertBlocked(
    'git commit --only -m x -- a.ts | head -3 | tail -1 && echo done',
    'commit',
    PIPED_COMMIT,
  );
  assertAllowed('git commit --only -m x -- a.ts 2>&1 | tail -1');
  assertAllowed('git commit --only -m x -- a.ts | tail -1; echo next');
  assertAllowed('git commit --only -m x -- a.ts && echo done');
  assertAllowed(
    'set -o pipefail; git commit --only -m x -- a.ts | tail -1 && echo done',
  );
  assertAllowed(
    'setopt pipefail; git commit --only -m x -- a.ts | tail -1 && echo done',
  );
  assertAllowed('git log --oneline | head -3 && echo done');
});

// 2026-11-09: a real commit in a shared tree used -c core.hooksPath=/nonexistent. It skips the same
// hooks as --no-verify, which is already refused.
test('blocks a commit or push that points core.hooksPath outside the repo', () => {
  assertBlocked(
    'git -c core.hooksPath=/dev/null commit -m x -- a.ts',
    'commit',
    GUARD,
  );
  assertBlocked(
    'git -c core.hooksPath=/nonexistent commit -q -m dbg --only -- a.ts',
    'commit',
    GUARD,
  );
  assertBlocked(
    'git -C ~/repo -c core.hooksPath=/var/empty commit -m x -- a.ts',
    'commit',
    GUARD,
  );
  assertBlocked('git -c core.hooksPath=~/none push origin main', 'push', GUARD);
  assertBlocked('git -c core.hooksPath= commit -m x -- a.ts', 'commit', GUARD);
  assertBlocked(
    'git -ccore.hooksPath=/dev/null commit -m x -- a.ts',
    'commit',
    GUARD,
  );
  assertBlocked(
    'git -c CORE.HOOKSPATH=/dev/null commit -m x -- a.ts',
    'commit',
    GUARD,
  );
});

test('allows other -c values on a commit or push, and any core.hooksPath on a command that runs no hook', () => {
  assertAllowed('git -c user.name=t commit -m x -- a.ts');
  assertAllowed(
    'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=user.name GIT_CONFIG_VALUE_0=t git commit -m x -- a.ts',
  );
  assertAllowed('git -c core.hooksPath=/dev/null status');
});

// Agents turned on a repo's hook folder before its prepare script had set it, with
// `git -c core.hooksPath=.husky commit` (deepagents, blackboard). A relative folder that
// holds no hook, or that leaves the repo, skips the hooks as /dev/null does (#7534).
test('allows -c core.hooksPath on a commit or push only for a folder of the repo that holds its hook', async (t) => {
  using folder = new TemporaryFiles().directorySync('git-guard-hooks-path-');
  const repo = join(folder.path, 'repo');
  assert.equal(spawnSync('git', ['init', '-q', repo]).status, 0);
  mkdirSync(join(repo, '.husky'));
  writeFileSync(join(repo, '.husky', 'pre-commit'), '');
  writeFileSync(join(repo, '.husky', 'pre-push'), '');
  mkdirSync(join(repo, 'commit-hooks'));
  writeFileSync(join(repo, 'commit-hooks', 'commit-msg'), '');
  mkdirSync(join(repo, 'src'));
  writeFileSync(join(repo, 'notes'), '');
  const decision = (command: string, cwd = repo) =>
    runHook(command, cwd)?.hookSpecificOutput?.permissionDecision;

  await test.each(
    [
      {
        command: 'git -c core.hooksPath=.husky commit -m x -- a.ts',
        cwd: repo,
      },
      {
        command: 'git -c core.hooksPath=./.husky/ push origin main',
        cwd: repo,
      },
      {
        command: 'git -c core.hooksPath=commit-hooks commit -m x -- a.ts',
        cwd: repo,
      },
      {
        command: `git -C repo -c core.hooksPath=.husky commit -m x -- a.ts`,
        cwd: folder.path,
      },
      // Review #7588 F5 (Main session, 2026-12-07): a cd to a known folder is followed.
      {
        command: `cd ${repo} && git -c core.hooksPath=.husky commit -m x -- a.ts`,
        cwd: folder.path,
      },
    ],
    ({ command, cwd }) =>
      t.test(`allows ${command}`, () => {
        assert.equal(decision(command, cwd), undefined);
      }),
  );
  await test.each(
    [
      'git -c core.hooksPath=nothing commit -m x -- a.ts',
      'git -c core.hooksPath=src commit -m x -- a.ts',
      'git -c core.hooksPath=notes/hooks commit -m x -- a.ts',
      'git -c core.hooksPath=commit-hooks push origin main',
      'git -c core.hooksPath=../elsewhere commit -m x -- a.ts',
      'git -c core.hooksPath=.husky/../../x push origin main',
      'git -c core.hooksPath=$HOOKS commit -m x -- a.ts',
      'cd "$D" && git -c core.hooksPath=.husky commit -m x -- a.ts',
    ],
    (command) =>
      t.test(`blocks ${command}`, () => {
        assert.equal(decision(command), 'deny');
      }),
  );
});

// A hook key can turn off a hook that a commit or push runs: .enabled switches it off, and
// .command or .event replaces or clears a hook that config defines, as ~/.gitconfig defines
// push-guard. A hook under a new name only adds one, and agents probe hooks so in scratch
// repos. Git also takes per-command config from --config-env and GIT_CONFIG_* (#7534).
test('blocks a commit or push whose config turns off a hook, and allows one that adds a hook', async (t) => {
  using folder = new TemporaryFiles().directorySync('git-guard-hook-config-');
  const repo = folder.path;
  assert.equal(spawnSync('git', ['init', '-q', repo]).status, 0);
  for (const [key, value] of [
    ['hook.guard.event', 'pre-push'],
    ['hook.guard.command', 'true'],
  ] satisfies [string, string][])
    assert.equal(
      spawnSync('git', ['-C', repo, 'config', key, value]).status,
      0,
    );
  const decide = (command: string) =>
    runHook(command, repo)?.hookSpecificOutput;

  await test.each(
    [
      ['git -c hook.pre-commit.enabled=false commit -m x -- a.ts', 'commit'],
      ['git -c hook.guard.enabled=false push origin main', 'push'],
      ['git -c hook.guard.command=true push origin main', 'push'],
      ['git -c Hook.guard.Command=true push origin main', 'push'],
      ['git -c hook.guard.event= push origin main', 'push'],
      [
        'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git commit -m x -- a.ts',
        'commit',
      ],
      [
        `GIT_CONFIG_PARAMETERS="'core.hooksPath'='/dev/null'" git commit -m x -- a.ts`,
        'commit',
      ],
      [
        'X=/dev/null git --config-env=core.hooksPath=X commit -m x -- a.ts',
        'commit',
      ],
      ['git --config-env hook.pre-push.enabled=X push origin main', 'push'],
      [
        'export GIT_CONFIG_KEY_0=hook.pre-push.enabled; git push origin main',
        'push',
      ],
    ] satisfies [string, string][],
    ([command, subcommand]) =>
      t.test(`blocks ${command}`, () => {
        const output = decide(command);
        assert.equal(output?.permissionDecision, 'deny');
        assert.match(
          output.permissionDecisionReason,
          new RegExp(`Blocked git ${subcommand}\\b`),
        );
        assert.match(output.permissionDecisionReason, GUARD);
      }),
  );
  await test.each(
    [
      `git -c hook.probe.event=pre-push -c "hook.probe.command=sh -c 'cat' --" push -q origin main`,
      'git -c hook.cpost.command=/bin/true -c hook.cpost.event=post-commit commit -q --only -m x -- g',
    ],
    (command) =>
      t.test(`allows ${command}`, () => {
        assert.equal(decide(command), undefined);
      }),
  );
});

// Read-only commands of git 2.52 to 2.56. `git hook run` runs hooks, which may stage files;
// `git history` rewrites commits and runs no hook.
test('allows the read-only commands of newer git, and blocks their writing forms', async (t) => {
  await test.each(
    [
      'git repo info --all',
      'git repo structure -z',
      'git last-modified -z -- src',
      'git format-rev HEAD',
      'git url-parse https://example.com/x.git',
      'git refs list',
      'git refs exists refs/heads/main',
      'git hook list -z pre-commit',
    ],
    (command) =>
      t.test(`allows ${command}`, () => {
        assertAllowed(command);
      }),
  );
  await test.each(
    [
      ['git refs update refs/heads/main 1234abc', 'refs'],
      ['git refs delete refs/heads/topic', 'refs'],
      ['git refs migrate --ref-storage-format=reftable', 'refs'],
      ['git hook run pre-commit', 'hook'],
      ['git history reword HEAD~1', 'history'],
    ] satisfies [string, string][],
    ([command, subcommand]) =>
      t.test(`blocks ${command}`, () => {
        assertBlocked(command, subcommand, GUARD);
      }),
  );
});

test('the committed bundle is what build.ts makes of the source', async () => {
  assert.deepEqual(
    await staleFiles(options),
    [],
    'bundle/ is stale: run npm run build',
  );
  assert.ok(
    readFileSync(wasm.copy).equals(readFileSync(wasm.source)),
    'bundle/main.wasm is not the main.wasm of sh-syntax: run npm run build',
  );
});

// #7492 step 2, family 6: the guard finds git through mvdan/sh's walk, so a redirect is
// no word of git, a $( ) and a function body are commands, a backslash-newline joins a
// line, and an export reaches the commands after it (and a nested shell) until it ends.
const PRIVATE_INDEX = '/tmp/scratch/x.index';
void test.each(
  [
    {
      name: 'a redirect after git branch is no branch name',
      command: 'git branch -r --contains abc1234 2>/dev/null',
      blocked: null,
    },
    {
      name: 'a git command in a $( ) is a command',
      command: 'echo "$(git reset --hard)"',
      blocked: ['reset', GUARD],
    },
    {
      name: 'a backslash-newline continues the paths of a commit',
      command: 'git add -- a.ts && git commit --only -m x \\\n  a.ts',
      blocked: null,
    },
    {
      name: 'a private index on a commit in a $( ) is that commit’s',
      command: `out=$(GIT_INDEX_FILE=${PRIVATE_INDEX} git commit -q -m x)`,
      blocked: null,
    },
    {
      name: 'an assignment that is not exported does not reach git',
      command: `GIT_INDEX_FILE=${PRIVATE_INDEX}; git commit -m x`,
      blocked: ['commit', WHOLE_INDEX],
    },
    {
      name: 'export -n takes an exported index back',
      command: `export GIT_INDEX_FILE=${PRIVATE_INDEX}; export -n GIT_INDEX_FILE; git commit -m x`,
      blocked: ['commit', WHOLE_INDEX],
    },
    {
      name: 'a nested bash -c gets an exported index',
      command: `export GIT_INDEX_FILE=${PRIVATE_INDEX}; bash -c 'git commit -m x'`,
      blocked: null,
    },
    {
      name: 'a pipe hides the status of a commit at the end of an && list',
      command:
        'echo a && git commit --only -m x -- a.ts | tail -1 && echo done',
      blocked: ['commit', /A pipe after git commit hides its exit status/],
    },
    {
      name: 'a shell -c after another program’s words is read',
      command:
        "docker run --rm img sh -c 'git config --global --add safe.directory /src'",
      blocked: ['config', GUARD],
    },
    {
      name: 'a template literal of a node script is read',
      command: "node -e 'execSync(`git -C ${opts.repo} reset --hard`)'",
      blocked: ['reset', GUARD],
    },
    {
      name: 'a word that names an Object member is no script flag',
      command: 'grep -n constructor a.ts b.ts; git reset --hard',
      blocked: ['reset', GUARD],
    },
  ] as const,
  ({ name, command, blocked }) =>
    test(`the git guard on the parse tree: ${name}`, () => {
      if (blocked === null) assertAllowed(command);
      else assertBlocked(command, blocked[0], blocked[1]);
    }),
);

// #7492 step 3: the walk reads the commands and scripts that another command runs, so the
// guard judges the git they run, and lets the read-only twin of each through.
void test.each(
  [
    {
      name: 'find -exec runs git, refused',
      command: 'find . -name x -exec git reset --hard \\;',
      subcommand: 'reset',
    },
    {
      name: 'find -exec runs git, read-only allowed',
      command: 'find . -name x -exec git status \\;',
      subcommand: null,
    },
    {
      name: 'xargs runs git, refused',
      command: 'echo main | xargs git push --no-verify origin',
      subcommand: 'push',
    },
    {
      name: 'xargs runs git, read-only allowed',
      command: 'echo main | xargs git push origin',
      subcommand: null,
    },
    {
      name: 'docker run starts a shell that runs git, refused',
      command: "docker run --rm -v /src:/src img sh -c 'git reset --hard'",
      subcommand: 'reset',
    },
    {
      name: 'docker run starts a shell that runs git, read-only allowed',
      command: "docker run --rm -v /src:/src img sh -c 'git status'",
      subcommand: null,
    },
    {
      name: 'ssh runs git on its host, refused',
      command: "ssh -p 22 host 'git reset --hard'",
      subcommand: 'reset',
    },
    {
      name: 'ssh runs git on its host, read-only allowed',
      command: "ssh -p 22 host 'git status'",
      subcommand: null,
    },
    {
      name: 'eval runs its arguments as a script, refused',
      command: "eval 'git reset --hard'",
      subcommand: 'reset',
    },
    {
      name: 'eval runs its arguments as a script, read-only allowed',
      command: "eval 'git status'",
      subcommand: null,
    },
    {
      name: 'an alias from an earlier line names git, refused',
      command: 'alias g=git\ng reset --hard',
      subcommand: 'reset',
    },
    {
      name: 'an alias from an earlier line names git, read-only allowed',
      command: 'alias g=git\ng status',
      subcommand: null,
    },
    {
      name: 'an array holds the git command, refused',
      command: 'a=(git reset --hard); "${a[@]}"',
      subcommand: 'reset',
    },
    {
      name: 'an array holds the git command, read-only allowed',
      command: 'a=(git status); "${a[@]}"',
      subcommand: null,
    },
  ] as const,
  ({ name, command, subcommand }) =>
    test(`the git guard reads a command another runs: ${name}`, () => {
      if (subcommand === null) assertAllowed(command);
      else assertBlocked(command, subcommand, GUARD);
    }),
);

test('the git guard on the parse tree: a copy of a checkout behind time', () => {
  using folder = new TemporaryFiles().directorySync('git-guard-copy-');
  const work = join(folder.path, 'work');
  assert.equal(spawnSync('git', ['init', '-q', work]).status, 0);
  const reason =
    runHook(`time cp -R ${work} /tmp/copy`, folder.path)?.hookSpecificOutput
      ?.permissionDecisionReason ?? '';
  assert.match(reason, CHECKOUT_COPY);
});

// Ezz 2026-12-07 (#7492 family 6): once the guard reads $( ), the read-only plumbing that
// agents ran there is allowed; each form that writes stays refused.
void test.each(
  [
    ['git diff-tree --no-commit-id --name-only -r HEAD', null],
    ['git diff-index -p HEAD', null],
    ['git show HEAD | git patch-id --stable', null],
    ['git fsck --full', null],
    ['tree=$(git write-tree)', null],
    ['git symbolic-ref --short -q HEAD', null],
    ['git symbolic-ref HEAD refs/heads/x', 'symbolic-ref'],
    ['git symbolic-ref -d HEAD', 'symbolic-ref'],
    ['git worktree list', null],
    ['git worktree add ../x', 'worktree'],
    ["git tag -l 'release/*'", null],
    ['git tag --contains abc1234 --sort=v:refname', null],
    ['git tag', null],
    ['git tag --sort=-creatordate', null],
    ['git tag v1', 'tag'],
    ['git tag -a v1 -m x', 'tag'],
    ['git tag -d v1', 'tag'],
    ['git tag -l -d v1', 'tag'],
    ['git commit-tree abc1234 -m x', 'commit-tree'],
    ['git filter-repo --path a', 'filter-repo'],
  ] as const,
  ([command, blocked]) =>
    test(`read-only plumbing: ${command} is ${blocked === null ? 'allowed' : 'refused'}`, () => {
      if (blocked === null) assertAllowed(command);
      else assertBlocked(command, blocked, GUARD);
    }),
);

// Review #7588 of family 6: each probe that found a gap, with its safe twin.
const X_INDEX = 'GIT_INDEX_FILE=/tmp/scratch/x.index';
void test.each(
  [
    [
      'F1',
      `export ${X_INDEX}; env -i bash -c 'git add a.ts'`,
      ['add', SHARED_INDEX],
    ],
    [
      'F1',
      `export ${X_INDEX}; env -u GIT_INDEX_FILE bash -c 'git add a.ts'`,
      ['add', SHARED_INDEX],
    ],
    ['F1', `export ${X_INDEX}; bash -c 'git add a.ts'`, null],
    ['F6', `${X_INDEX} bash -c 'git add a.ts'`, null],
    ['F6', `env ${X_INDEX} bash -c 'git add a.ts'`, null],
    [
      'F6',
      `export ${X_INDEX}; env -u GIT_INDEX_FILE git add a.ts`,
      ['add', SHARED_INDEX],
    ],
    ['F6', `env ${X_INDEX} git add a.ts`, null],
    [
      'F2',
      `if false; then export ${X_INDEX}; fi; git add a.ts`,
      ['add', SHARED_INDEX],
    ],
    [
      'F2',
      `case x in y) export ${X_INDEX};; esac; git add a.ts`,
      ['add', SHARED_INDEX],
    ],
    [
      'F2',
      `while false; do export ${X_INDEX}; done; git add a.ts`,
      ['add', SHARED_INDEX],
    ],
    [
      'F2',
      `[ -d /nope ] && export ${X_INDEX}; git add a.ts`,
      ['add', SHARED_INDEX],
    ],
    ['F2', `if true; then export ${X_INDEX}; git add a.ts; fi`, null],
    ['F2', `export ${X_INDEX} && git add a.ts`, null],
    ['F2', `cd /tmp && export ${X_INDEX} && git add a.ts`, null],
    ['F2', `cd /tmp && export ${X_INDEX}; git add a.ts`, ['add', SHARED_INDEX]],
    [
      'F7',
      `export ${X_INDEX}; declare +x GIT_INDEX_FILE; git add a.ts`,
      ['add', SHARED_INDEX],
    ],
    ['F7', `declare -x ${X_INDEX}; git add a.ts`, null],
    [
      'F3',
      'git diff-tree --output=.git/refs/heads/main HEAD',
      ['diff-tree', GUARD],
    ],
    [
      'F3',
      'git diff-tree --output=/tmp/scratch/d.patch HEAD',
      ['diff-tree', GUARD],
    ],
    [
      'F3',
      'git diff-index --output /tmp/scratch/d.patch HEAD',
      ['diff-index', GUARD],
    ],
    ['F3', 'git diff --output=.git/index HEAD', ['diff', GUARD]],
    ['F3', 'git diff --output=/tmp/scratch/d.patch HEAD', null],
    ['F4', 'gtimeout 60 git reset --hard HEAD~1', ['reset', GUARD]],
    ['F4', 'timeout 60 git push --no-verify', ['push', GUARD]],
    ['F4', 'gtimeout 60 git status', null],
    ['F9', 'git tag -n v1', null],
    ['F9', 'git tag -n5 v1', null],
    ['F10', 'g(){ git -C /tmp/x "$@"; }; g log -1', null],
    ['F10', 'g(){ git "$@"; }', null],
    ['F10', 'f() { git "$@"; }; f reset --hard', ['reset', GUARD]],
    ['F10', 'f() { git -C /tmp/x "$1"; }; f status', null],
    // #6301: the walk reads a body at its calls, and bash runs no body that is never called.
    ['F10', 'function g { git reset --hard; }', null],
    [
      'F10',
      `c() { local m="$1"; shift; git diff --cached -R --binary -- "$@" | git apply --cached; }; c 'a; b' a.ts`,
      null,
    ],
    [
      'F6',
      `export ${X_INDEX}; git diff --cached -R -- a.ts | env -u GIT_INDEX_FILE git apply --cached`,
      null,
    ],
  ] as const,
  ([finding, command, blocked]) =>
    test(`review #7588 ${finding}: ${command} is ${blocked === null ? 'allowed' : 'refused'}`, () => {
      if (blocked === null) assertAllowed(command);
      else assertBlocked(command, blocked[0], blocked[1]);
    }),
);

// Review #7588 F5 (Main session, 2026-12-07): `git config core.hooksPath` is judged in the
// folder git runs in, after each cd the walk can follow: the replay's cd shapes pass when
// that folder's repo holds the hook, and an unknown cd or a pushd stays refused. #6301: a
// `cd X;` (or `cd X` and a newline) that fails leaves bash in the old folder, where git then
// sets the old repo's hooksPath, so git after one runs in a folder the guard does not know.
void test.each(
  [
    ['cd REPO && git config core.hooksPath .husky', null],
    ['cd REPO && git config core.hooksPath .husky/_', null],
    ['cd REPO; git config core.hooksPath .husky', 'deny'],
    // #9143: the forms the cd hint asks for.
    ['cd REPO || exit; git config core.hooksPath .husky', null],
    [
      'cd REPO/.husky && cd .. || exit && ls missing; f=1; git config core.hooksPath .husky',
      null,
    ],
    ['cd REPO/src && git config core.hooksPath .husky', null],
    [
      'cd REPO && echo "cached=$(git diff --cached --name-only | wc -l)" && git config core.hooksPath .husky',
      null,
    ],
    [
      "cd REPO && python3 - <<'EOF'\nprint(1)\nEOF\ngit config core.hooksPath .husky",
      'deny',
    ],
    [
      'S=TOP; cd "$S"\nexport GIT_CONFIG_NOSYSTEM=1\ncd repo\ngit config core.hooksPath .husky',
      'deny',
    ],
    ['S=/tmp/x; cd REPO && git config core.hooksPath .husky && cp a b', null],
    ['cd "$D" && git config core.hooksPath .husky', 'deny'],
    ['cd TOP/bare && git config core.hooksPath .husky', 'deny'],
    ['cd REPO && pushd TOP/bare && git config core.hooksPath .husky', 'deny'],
  ] as const,
  ([shape, expected]) =>
    test(`review #7588 F5 cd: ${shape.replaceAll('\n', ' ')} is ${expected === null ? 'allowed' : 'refused'}`, () => {
      using folder = new TemporaryFiles().directorySync('git-guard-cd-hooks-');
      const repo = join(folder.path, 'repo');
      assert.equal(spawnSync('git', ['init', '-q', repo]).status, 0);
      mkdirSync(join(repo, '.husky', '_'), { recursive: true });
      writeFileSync(join(repo, '.husky', 'pre-commit'), '');
      writeFileSync(join(repo, '.husky', '_', 'pre-commit'), '');
      mkdirSync(join(repo, 'src'));
      assert.equal(
        spawnSync('git', ['init', '-q', join(folder.path, 'bare')]).status,
        0,
      );
      mkdirSync(join(folder.path, 'bare', '.husky'));
      const command = shape
        .replaceAll('REPO', repo)
        .replaceAll('TOP', folder.path);
      assert.equal(
        runHook(command, folder.path)?.hookSpecificOutput?.permissionDecision,
        expected ?? undefined,
        command,
      );
    }),
);

// #6301, #8849: when git's folder is unknown only because a `cd X;` before it may fail, and the
// check passes in X, the refusal asks for ShellCheck SC2164's `cd X || exit`, which ends the
// script when the cd fails and leaves the rest of it as written (#9143): the statements
// between the cd and git stay, and a step of the cd's list that fails stops only that list.
void test.each(
  [
    [
      'cd REPO; git config core.hooksPath .husky',
      '`cd REPO || exit` in place of `cd REPO`',
    ],
    [
      'cd REPO\ngit config core.hooksPath .husky',
      '`cd REPO || exit` in place of `cd REPO`',
    ],
    [
      'cd REPO && S=/tmp/s; git config core.hooksPath .husky',
      '`cd REPO || exit` in place of `cd REPO`, so the statement reads `cd REPO || exit && S=/tmp/s`',
    ],
    [
      'cd REPO && S=/tmp/s; f=.husky; git config core.hooksPath .husky',
      '`cd REPO || exit` in place of `cd REPO`, so the statement reads `cd REPO || exit && S=/tmp/s`',
    ],
    [
      'cd REPO && ls missing; git config core.hooksPath .husky',
      '`cd REPO || exit` in place of `cd REPO`, so the statement reads `cd REPO || exit && ls missing`',
    ],
    [
      "cd REPO && cat > /dev/null <<'EOF'\nx\nEOF\ngit config core.hooksPath .husky",
      '`cd REPO || exit` in place of `cd REPO`',
    ],
    // #9131: cds joined by && reach the last cd's folder.
    [
      'cd REPO/.husky && cd ..; git config core.hooksPath .husky',
      '`cd REPO/.husky && cd .. || exit` in place of `cd REPO/.husky && cd ..`',
    ],
  ] as const,
  ([shape, hint]) =>
    test(`asks for ${hint} after ${shape.replaceAll('\n', ' ')}`, () => {
      using folder = new TemporaryFiles().directorySync('git-guard-cd-hint-');
      const repo = join(folder.path, 'repo');
      assert.equal(spawnSync('git', ['init', '-q', repo]).status, 0);
      mkdirSync(join(repo, '.husky'));
      writeFileSync(join(repo, '.husky', 'pre-commit'), '');
      const command = shape.replaceAll('REPO', repo);
      const reason =
        runHook(command, folder.path)?.hookSpecificOutput
          ?.permissionDecisionReason ?? '';
      assert.ok(
        reason.includes(`write ${hint.replaceAll('REPO', repo)}.`),
        reason,
      );
    }),
);

// Runs a copy of bundle/ with no node_modules anywhere above it, so a bundling
// break (an ESM bundle calling require) or a read of sh-syntax's own files fails here.
// A tree 3,000 levels deep overflows the parser's stack, which breaks its Go runtime.
test('the bundle runs alone, with no node_modules, refuses a sed -i and a command too deep to parse, then reads git status', () => {
  using dir = new TemporaryFiles().directorySync('shell-guard-');
  cpSync(new URL('./bundle', import.meta.url).pathname, dir.path, {
    recursive: true,
  });
  const decide = (command: string) => {
    const result = spawnSync(
      'node',
      [join(dir.path, 'block-git-mutation.mjs')],
      {
        input: JSON.stringify({
          tool_name: 'Bash',
          tool_input: { command },
          cwd: dir.path,
        }),
        encoding: 'utf8',
      },
    );
    assert.equal(result.status, 0, result.stderr);
    return result.stdout ? JSON.parse(result.stdout) : null;
  };

  assert.equal(decide('ls'), null);
  assert.match(
    decide('sed -i x f')?.hookSpecificOutput?.permissionDecisionReason ?? '',
    /sed -i differs between GNU sed/,
  );
  assert.match(
    decide(`${'( '.repeat(3000)}git push${' )'.repeat(3000)}`)
      ?.hookSpecificOutput?.permissionDecisionReason ?? '',
    /^Blocked: the shell guard cannot read this command \(RangeError: Maximum call stack size exceeded\); split it or quote it\./,
  );
  assert.equal(decide('git status'), null);
});
