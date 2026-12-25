import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';

import { type Dialect, shellTrap } from './shell-traps.ts';
import { denialReason } from './testing/denial.ts';

// The suite runs the committed bundle, which the coding plugin's hooks.json runs (#7099).
// GIT_GUARD_SCRIPT lets it run against a scratch copy before the real hook is replaced.
const SCRIPT =
  process.env.GIT_GUARD_SCRIPT ??
  new URL('./bundle/block-git-mutation.mjs', import.meta.url).pathname;

// No such folder, so the startup files of the user who runs the suite change no verdict (#9311).
// Not below the suite: the pre-push snapshot runs in a scratch folder, where links stay open.
const NO_HOME = '/no-home';

function decide(
  command: string,
  {
    tool = 'Bash',
    background = false,
    cwd = process.cwd(),
    home = NO_HOME,
  } = {},
): string | null {
  const result = spawnSync('node', [SCRIPT], {
    input: JSON.stringify({
      tool_name: tool,
      cwd,
      tool_input: background
        ? { command, run_in_background: true }
        : { command },
    }),
    encoding: 'utf8',
    env: { ...process.env, HOME: home },
  });
  assert.equal(result.status, 0, result.stderr);
  return denialReason(result.stdout);
}

function assertDenied(command: string, reason: RegExp, options = {}) {
  const decision = decide(command, options);
  assert.notEqual(decision, null, `expected deny for: ${command}`);
  assert.match(decision ?? '', reason, command);
}

function assertAllowed(command: string, options = {}) {
  assert.equal(
    decide(command, options),
    null,
    `expected allow for: ${command}`,
  );
}

test("allows a nested zsh when the user's own .zshenv sets path, and still refuses the command's own assignment", () => {
  // Arrange: the startup file as Homebrew's users write it (#9311)
  using home = new TemporaryFiles().directorySync('zshenv-');
  writeFileSync(
    join(home.path, '.zshenv'),
    'typeset -U path fpath\npath=(/opt/homebrew/bin $path)\n',
  );

  // Act and assert
  assertAllowed("zsh -c 'git status'", { home: home.path });
  assertAllowed("zsh <<'EOF'\ngit status\nEOF", { home: home.path });
  assertDenied("zsh -c 'path=/tmp/x; ls'", /zsh ties `path` to PATH/, {
    home: home.path,
  });
  assertDenied(`zsh -c 'eval "path=/tmp/x; ls"'`, /zsh ties `path` to PATH/, {
    home: home.path,
  });
});

const BT = '`';
// #9052: the refusal of a call whose relative path only the folder resolves, in a folder
// the walk does not know.
const UNKNOWN_FOLDER = (path: string, command: string) =>
  new RegExp(
    `^${RegExp.escape(`Blocked: the shell guard cannot tell which folder this runs in (a cd to one of two folders, or to a value it cannot know), and it needs the folder to read ${path}: ${command}; run it in one known folder (\`cd <folder> && ${command}\`), or write ${path} as an absolute path.`)}`,
  );
const unreadable = (where: string) =>
  `Blocked: the shell guard cannot read this command (${where}); split it or quote it.`;
const ZSH_SYNTAX =
  'Blocked: the shell guard cannot read this command: it is zsh syntax, but bash runs it.';

// The hook checks for the agent's bash (CLAUDE_CODE_SHELL=bash on every machine). The zsh
// traps still guard a nested `zsh -c`, and shellTrap takes the agent's shell as its dialect,
// so these read a command as an agent zsh would.
const inZsh = (command: string) =>
  shellTrap({ command, tool: 'Bash', cwd: process.cwd(), dialect: 'zsh' });

async function assertDeniedInZsh(command: string, reason: RegExp) {
  const refusal = await inZsh(command);
  assert.notEqual(refusal, null, `expected deny in zsh for: ${command}`);
  assert.match(refusal ?? '', reason, command);
}

async function assertAllowedInZsh(command: string) {
  assert.equal(
    await inZsh(command),
    null,
    `expected allow in zsh for: ${command}`,
  );
}

// 2026-10-26: a backlog description in double quotes ran a production `docker logs` that had just
// been denied. 2026-11-06: an unquoted heredoc ran `nx run-many -t build`.
test('denies a backtick that zsh would run: inside double quotes and in an unquoted heredoc', () => {
  const quotes = /inside double quotes zsh runs each/;
  const heredoc = /in an unquoted heredoc/;
  assertDenied(
    `agent-backlog items create --description "run ${BT}npx nx lint x${BT} first"`,
    quotes,
  );
  assertDenied(`x="a $(echo "${BT}b${BT}")"`, quotes);
  assertDenied(`cat > f <<EOF\nrun ${BT}ls${BT}\nEOF`, heredoc);
  assertDenied(`cat <<-EOF\n\t${BT}x${BT}\n\tEOF`, heredoc);
  assertDenied(
    `agent-backlog items create --description "run ${BT}ls${BT}"`,
    quotes,
    {
      tool: 'Monitor',
    },
  );
  assertDenied(`cat <<-'EOF'\n\tx\n\tEOF\necho "${BT}ls${BT}"`, quotes);
});

test('allows a backtick that stays text: single quotes, escapes and a quoted heredoc', () => {
  assertAllowed(
    `agent-backlog items create --description "$(cat <<'EOF'\nrun ${BT}npx nx lint x${BT} first, don't\nEOF\n)"`,
  );
  assertAllowed(`echo "a \\${BT}b\\${BT} c"`);
  assertAllowed(`echo 'a ${BT}b${BT}'`);
  assertAllowed(`cat > f <<'EOF'\n${BT}ls${BT}\nEOF`);
  assertAllowed(`cat > f <<\\EOF\n${BT}ls${BT}\nEOF`);
  assertAllowed(`cat > f <<"EOF"\n${BT}ls${BT}\nEOF`);
  assertAllowed(`cat <<EOF\nrun \\${BT}ls\\${BT}\nEOF`);
});

// 2026-11-07/08: two foreground watchers that the harness moved to the background held each other
// for 28 hours. The tool and the background flag do not matter, so neither limits the check.
test('denies a loop that waits on a pgrep -f pattern matching its own text, in any tool', () => {
  const watcher = /waits on a `pgrep -f` pattern that matches its own text/;
  assertDenied(
    'until ! pgrep -f "nx run a:test" >/dev/null; do sleep 5; done',
    watcher,
  );
  assertDenied('while pgrep -f "nx run a:test"; do sleep 5; done', watcher, {
    background: true,
  });
  assertDenied('until ! pgrep -f "nx run a:test"; do sleep 5; done', watcher, {
    tool: 'Monitor',
  });
  assertDenied(
    'P="nx run a"; until ! pgrep -f "$P"; do sleep 5; done',
    watcher,
  );
  assertDenied('until ! pgrep -u me -f "nx run a"; do sleep 5; done', watcher);
});

test('allows the watchers that cannot hold each other: a bracket, a PID, an exact name, one check', () => {
  assertAllowed(`until ! pgrep -f '[n]x run a:test'; do sleep 5; done`);
  assertAllowed('while kill -0 123 2>/dev/null; do sleep 5; done');
  assertAllowed('while pgrep -x node; do sleep 5; done');
  assertAllowed('pgrep -fl "nx run a:test"');
  assertAllowed(
    `cat <<'EOF'\nuntil ! pgrep -f "nx run a"; do sleep 5; done\nEOF`,
  );
  assertAllowed('until ! pgrep -f "$UNSET"; do sleep 5; done');
  assertAllowed('for p in $(pgrep -f x); do echo $p; done');
  assertAllowed(
    'for i in 1 2 3; do pgrep -f "nx run a" > /dev/null; sleep 1; done',
  );
  assertAllowed('until ! pgrep -f "a(b"; do sleep 5; done');
});

// Ezz asked four times that an agent never hold up its work on a zukhruf release (memory
// no-waiting-on-releases), and agents kept arming these loops on npm under Bash.
test('denies a Bash loop or watch that polls npm for a zukhruf release', () => {
  const wait = /this Bash loop polls npm for a zukhruf release/;
  const command = 'while true; do npm view @zukhruf/nx version; sleep 60; done';
  assert.equal(
    decide(command),
    `Blocked: this Bash loop polls npm for a zukhruf release. Watch the release with the Monitor tool instead: its watch is time-capped (${BT}timeout_ms${BT}, 30 minutes at most) and tells the session when npm has the version. To pick the work up later, file the consumer's pin as an agent-backlog item with ${BT}--published "@zukhruf/<pkg>@>=<next>"${BT}, which marks the item ready when npm has it but notifies no session. See memory no-waiting-on-releases. Command: ${command}`,
  );
  const decision = decide(command);
  assert.notEqual(decision, null);
  assert.doesNotMatch(decision ?? '', /npm pack|tarball|npm link/);
  assertDenied(
    'until v=$(npm view @zukhruf/eslint version 2>/dev/null) && [ "$v" != "0.8.43" ]; do sleep 60; done',
    wait,
  );
  assertDenied(
    'deadline=$((SECONDS+1800)); until [ "$(npm view @zukhruf/shadcn version)" = 0.8.44 ] || [ $SECONDS -gt $deadline ]; do sleep 30; done',
    wait,
  );
  assertDenied(
    'while true; do npm view @zukhruf/nx version; sleep 60; done',
    wait,
  );
  assertDenied('watch -n 60 npm view @zukhruf/eslint version', wait);
  assertDenied(`watch -n 60 'npm view @zukhruf/eslint version'`, wait);
  assertDenied(
    'until npm info --json @zukhruf/fs@0.8.23 >/dev/null 2>&1; do sleep 60; done',
    wait,
  );
  assertDenied(
    'while ! npm v "@zukhruf/fs@>=0.8.23" version | grep -q .; do sleep 60; done',
    wait,
  );
  assertDenied(
    'for i in $(seq 30); do npm show @zukhruf/nx dist-tags.latest && break; sleep 60; done',
    wait,
  );
  assertDenied(
    'P=@zukhruf/eslint; until npm view $P version | grep -q 0.8.44; do sleep 60; done',
    wait,
  );
  assertDenied(
    'until npm view @zukhruf/eslint version | grep -q 0.8.44; do sleep 60; done',
    wait,
  );
});

// 2026-12-05 (#7258), Ezz: "Monitor with a cap". A --published item wakes no session, so a
// session with nothing else to do sat idle while @zukhruf/pool 0.8.353 was already on npm.
test('allows a Monitor watch of a zukhruf release, which the tool caps at 30 minutes', () => {
  const monitor = { tool: 'Monitor' };
  assertAllowed(
    'until npm view @zukhruf/pool version | grep -qx 0.8.353; do sleep 60; done; echo "@zukhruf/pool 0.8.353 is on npm"',
    monitor,
  );
  assertAllowed(
    'while true; do npm view @zukhruf/nx version; sleep 60; done',
    monitor,
  );
  assertAllowed('watch -n 60 npm view @zukhruf/eslint version', monitor);
});

test('allows a single registry read, a loop over another package, and a loop that never calls npm', () => {
  assertAllowed('npm view @zukhruf/eslint version');
  assertAllowed('npm view @zukhruf/eslint versions --json');
  assertAllowed('until npm view react version; do sleep 60; done');
  assertAllowed('for f in packages/*/package.json; do jq -r .name $f; done');
  assertAllowed(
    'for p in eslint shadcn nx; do npm view @zukhruf/$p version; done',
  );
  assertAllowed(
    'npm view @zukhruf/eslint versions --json | while read -r v; do echo $v; done',
  );
  assertAllowed('until npm install @zukhruf/eslint; do sleep 5; done');
  assertAllowed(
    `cat <<'EOF'\nuntil npm view @zukhruf/eslint version; do sleep 60; done\nEOF`,
  );
  assertAllowed(
    `echo 'until npm view @zukhruf/eslint version; do sleep 60; done'`,
  );
});

test('denies a later && step that depends on a piped test or build', () => {
  const gated = /a pipe after a test or build hides its exit status/;
  assertDenied('nx run a:test 2>&1 | tail -3 && git push', gated);
  assertDenied('nx sync:check | tail -1 && git commit -m x -- a', gated);
  assertDenied(
    'NX_DAEMON=false caffeinate -dimsu npx nx run a:test | tail -1 && next',
    gated,
  );
  assertDenied(
    'nx run a:build | grep -E "error|fail" | head -3 && node --test x',
    gated,
  );
  assertDenied('node --test x.mjs | tail && next', gated);
  assertDenied('timeout 60 nx run a:t | tail && next', gated);
  assertDenied('gtimeout -s KILL 120 nx run a:t | tail && next', gated);
  assertDenied('nx run a:t |\n tail -1 && git push', gated);
  assertDenied("# don't\nnx run a:t | tail -1 && git push", gated);
  assertDenied('nx run a:t \\\n | tail -1 && git push', gated);
});

// A foreground pipe in last position is about 334 uses a day, and the failure text reaches the agent.
test('allows a pipe nothing depends on, and a filter that is itself the gate', () => {
  assertAllowed('nx run a:test 2>&1 | tail -40');
  assertAllowed('nx run a:test | tail -40; echo finished');
  assertAllowed('set -o pipefail; nx run a:test | tail -1 && next');
  assertAllowed(
    `nx sync:check 2>&1 | grep -q 'up to date' && git commit -m x -- a`,
  );
  assertAllowed('nx run a:test | grep Successfully && next');
  assertAllowed('nx run a:test > log 2>&1 && next');
  assertAllowed('ls | wc -l && echo done');
  assertAllowed('nx run a:t | tail -1; test ${PIPESTATUS[0]} = 0 && git push');
  assertAllowed(
    'nx run a:t | tail -1 && test ${PIPESTATUS[0]} = 0 && git push',
  );
  assertAllowed('nx run a:test --help | head && next');
  assertAllowed('nx run a:t | grep -q error && next');
  assertAllowed('# nx run a:t | tail && x\nls');
});

test('denies a piped gh run watch --exit-status, whose only output is its exit code', () => {
  assertDenied(
    'gh run watch 1 --interval 60 --exit-status | tail',
    /`--exit-status` exists only for its exit code/,
  );
  assertAllowed('gh run watch 1 --interval 60 --exit-status');
  assertAllowed('gh run watch 1 --interval 60 | tail');
  assertAllowed(
    'gh run watch 1 --interval 60 --exit-status | tail; gh run view 1 --json conclusion',
  );
});

// #7598, 2026-12-07: watches at gh's default 3 s interval spent the account's
// shared 5,000/hour REST quota, and every session's gh call failed until the reset.
test('denies gh run watch without an interval of at least 60 s, whose 3 s polls spend the shared REST quota', () => {
  const fast = /polls every 3 s/;
  assertDenied('gh run watch 1 --exit-status', fast);
  assertDenied('gh run watch 1 -R o/r --interval 30 --exit-status', fast);
  assertDenied('gtimeout 600 gh run watch 1 -i 5', fast);
  assertAllowed('gh run watch 1 --interval 60 --exit-status');
  assertAllowed('gh run watch 1 -R o/r -i 90');
  assertAllowed('gh run watch 1 --interval=120');
  assertAllowed('gh run watch --help');
});

// 2026-10-26: the push failed, `| tail` hid it and `echo pushed` printed anyway.
test('denies a later change or success claim that depends on a piped git change', () => {
  const gated = /the pipe hides the exit status of `git /;
  assertDenied('git push origin main | tail -1 && echo pushed', gated);
  assertDenied('git pull | tail -3 && git push origin main', gated);
  assertDenied('git merge x | tail -1 && git push', gated);
  assertDenied('git rebase main | tail -1 && git push', gated);
  assertDenied('git push | tail && git log | head && echo pushed', gated);
  assertDenied('git push | tail && npm publish', gated);
  assertDenied('git push | tail && agent-backlog items complete 1', gated);
  assertDenied('git push | tail && echo landed', gated);
  assertDenied(
    'npm publish | tail && echo done',
    /the pipe hides the exit status of `npm publish`/,
  );
  assertDenied(
    'gcloud run deploy x | tail && echo deployed',
    /the pipe hides the exit status of `gcloud`/,
  );
  assertAllowed('git push origin main | tail -1 && git log -1');
  assertAllowed('git push | tail && agent-backlog items inspect 1');
  assertAllowed('set -o pipefail; git push | tail -1 && echo pushed');
  assertAllowed('git push && echo pushed');
  assertAllowed('git push --dry-run | tail && echo ok');
  assertAllowed('git push -n | tail && echo ok');
  assertAllowed('git push | tail && test ${PIPESTATUS[0]} = 0 && echo pushed');
});

test('leaves a piped git commit before && to the reason of the git guard', () => {
  assertDenied(
    'git commit -m x -- a.ts | tail -1 && echo done',
    /A pipe after git commit hides its exit status/,
  );
});

// 2026-11-03: dependents landed before their base, and history cannot be reordered.
test('denies a commit chained with ; into another change', () => {
  const chained = /a commit can be refused, and `;` runs the next step anyway/;
  assertDenied('git commit -m a -- a | tail -1; git commit -m b -- b', chained);
  assertDenied('git commit -m a -- a; git push', chained);
  assertDenied('git commit -m a -- a; npm publish', chained);
  assertDenied('git commit -m a -- a; agent-backlog items complete 1', chained);
  assertDenied('echo m | git push; git commit -m a -- a', chained);
  assertAllowed('git commit -m a -- a | tail -1; git log -1');
  assertAllowed('git commit -m a -- a && git commit -m b -- b');
  assertAllowed('git push --dry-run; git commit -m x -- a');
});

// 2026-11-08: a commit ran after a forced typecheck exited 1.
test('denies a commit that a verification only precedes with ;', () => {
  const unguarded = /a verification followed by `;` does not stop the commit/;
  assertDenied(
    'nx run-many -t typecheck --args=--force; git commit -m x -- a',
    unguarded,
  );
  assertDenied(
    'nx run a:test > f 2>&1; echo $?; git commit -m x -- a',
    unguarded,
  );
  assertDenied('tsc --noEmit; git commit -m x -- a', unguarded);
  assertDenied('eslint .; git commit -m x -- a', unguarded);
  assertDenied('prettier --check .; git commit -m x -- a', unguarded);
  assertDenied('npm test; git commit -m x -- a', unguarded);
  assertDenied('npm run lint; git commit -m x -- a', unguarded);
  assertDenied('(sleep 1) &\ntsc --noEmit; git commit -m x -- a', unguarded);
  assertAllowed('nx run a:t && git commit -m x -- a');
  assertAllowed('prettier --write a; git commit -m x -- a');
  assertAllowed('(nx run a:t > l 2>&1) &\ngit commit -m x -- a');
  assertAllowed('nx run a:t > l 2>&1 &\necho started\ngit commit -m x -- a');
  assertAllowed(
    '(nx run a:t > l 2>&1; echo "exit $?" >> l) >/dev/null 2>&1 &\ngit commit -m x -- a',
  );
});

// Whether a background failure stays visible depends on what the output prints, so no text check
// can tell: a blind judge called 29 of 30 hits of such a check good, and it was removed.
test('leaves a background run to the agent, whatever it does with the exit code', () => {
  const background = { background: true };
  assertAllowed('nx run a:e2e > log 2>&1; echo "e2e exit: $?"', background);
  assertAllowed('cargo check | tail -40', background);
  assertAllowed(
    'nx run a:t > l 2>&1; grep -E "fail|pass" l | head',
    background,
  );
});

test('denies $? read straight after a pipe, and allows the forms that read the run', () => {
  const filter = /`\$\?` here is the status of the last filter/;
  assertDenied('npx nx run a:t 2>&1 | tail -3; echo $?', filter);
  assertDenied('git push | tail -1; echo "push exit $?"', filter);
  assertAllowed('npx nx run a:t > f 2>&1; echo $?');
  assertAllowed('npx nx run a:t | tail -3; echo ${PIPESTATUS[0]}');
  assertAllowed('nx run a:t | tail -1; echo $(echo $?)');
  assertAllowed('set -o pipefail; nx run a:t | tail; echo $?');
});

test('denies PIPESTATUS where zsh expands it, and allows it where bash does', async () => {
  const bashOnly = /PIPESTATUS is bash; in zsh it is always empty/;
  await assertDeniedInZsh('a | b; echo "exit=${PIPESTATUS[0]}"', bashOnly);
  await assertDeniedInZsh('echo $PIPESTATUS', bashOnly);
  await assertDeniedInZsh('bash -c "echo ${PIPESTATUS[0]}"', bashOnly);
  await assertDeniedInZsh(
    'cat > f.sh <<EOF\necho ${PIPESTATUS[0]}\nEOF',
    bashOnly,
  );
  await assertAllowedInZsh(`bash -c 'a | b; echo \${PIPESTATUS[0]}'`);
  await assertAllowedInZsh(`cat > f.sh <<'EOF'\necho \${PIPESTATUS[0]}\nEOF`);
  await assertAllowedInZsh('echo $pipestatus[1]');
  await assertAllowedInZsh('grep PIPESTATUS file');
});

// #7382: one rule on every OS. Only a suffix attached to -i reads the same in GNU and BSD sed.
const SED_IN_PLACE = `Blocked: sed -i differs between GNU sed (Linux) and BSD sed (macOS). Write ${BT}sed -i.bak 's/a/b/' file && rm file.bak${BT}, which both read the same way, or edit the file with the Edit tool.`;

test('denies every sed -i form that GNU and BSD sed read differently', () => {
  const portable = new RegExp(RegExp.escape(SED_IN_PLACE));
  assertDenied(`sed -i 's/a/b/' f`, portable);
  assertDenied(`sed -i "/x/d" f`, portable);
  assertDenied(`sed -Ei 's/a/b/' f`, portable);
  assertDenied(`sed -i -e 's/a/b/' f`, portable);
  assertDenied(`sed -i '' 's/a/b/' f`, portable);
  assertDenied(`sed -i "" 's/a/b/' f`, portable);
  assertDenied(`sed -i'' 's/a/b/' f`, portable);
  assertDenied(`sed -i"" 's/a/b/' f`, portable);
  assertDenied(`sed -i .bak 's/a/b/' f`, portable);
  assertDenied(`sed -i "$SFX" 's/a/b/' dir/f`, portable);
  assertDenied(`sed --in-place 's/a/b/' f`, portable);
  assertDenied(`sed --in-place=.bak 's/a/b/' f`, portable);
  assertDenied(`sed -e p -i 's/a/b/' f`, portable);
  assertDenied(`find . -name x -exec sed -i 's/a/b/' {} +`, portable);
  assertDenied(`x=$(sed -i 's|a)|b|' f)`, portable);
  assertDenied(`sudo sed -i 's/a/b/' f`, portable);
  assertDenied(`cat <<EOF\nx\nEOF\nsed -i 's/a/b/' f`, portable);
});

test('allows sed -i with an attached suffix, sed without -i, and sed on another host', () => {
  assertAllowed(`sed -i.bak 's/a/b/' f && rm f.bak`);
  assertAllowed(`sed -Ei.orig 's/a+/b/' f`);
  assertAllowed(`sed -i.bak -e 's/a/b/' -e 's/c/d/' f`);
  assertAllowed(`find . -name x -exec sed -i.bak 's/a/b/' {} +`);
  assertAllowed(`ssh host "sed -i 's/a/b/' f"`);
  assertAllowed(`ssh host sed -i 's/a/b/' f`);
  assertAllowed(`sed -n 's/-i/x/p' f`);
  assertAllowed(`sed -e 's/-i/x/' f`);
  assertAllowed(`find . -name sed -i 's/a/b/'`);
});

// #7492: the rule reads the calls of the parse tree, so sed counts wherever the tree runs
// it: through xargs, fd or a find -exec past a wrapper, by its path, quoted, and in a
// script that a shell reads from a heredoc or a pipe.
void test.each(
  [
    ['xargs', `ls *.md | xargs -n1 sed -i 's/a/b/'`],
    ['fd', `fd -e md -x sed -i 's/a/b/'`],
    [
      'a find -exec past a wrapper',
      `find . -execdir sudo sed -i 's/a/b/' {} +`,
    ],
    ['its path', `/usr/bin/sed -i 's/a/b/' f`],
    ['a quoted name', `'sed' -i 's/a/b/' f`],
    ['a heredoc fed to a shell', `bash <<'EOF'\nsed -i 's/a/b/' f\nEOF`],
    ['a script piped into a shell', `echo "sed -i 's/a/b/' f" | sh`],
  ] as const,
  ([shape, command]) =>
    test(`denies sed -i wherever the parse tree runs it: ${shape}`, () => {
      assertDenied(command, new RegExp(RegExp.escape(SED_IN_PLACE)));
    }),
);

// #7217: nx starts a test runner in its own process group, so a KILL from
// timeout leaves it running (reproduced 2026-12-04); a TERM reaches it. Only nx
// is proven, so a plain npm or npx call is left alone.
test('denies a KILL timeout around nx, and allows the default TERM, another program or a plain npm call', () => {
  const kill = /timeout -s KILL` around nx leaves its test running/;
  assertDenied('gtimeout -s KILL 900 npx nx run p:test', kill);
  assertDenied('timeout -s 9 600 nx run-many -t test', kill);
  assertDenied(
    'gtimeout --signal=KILL 300 env FOO=1 npx nx affected -t test',
    kill,
  );
  assertDenied('cd /tmp/x && gtimeout -sKILL 60 pnpm nx run p:test', kill);
  assertAllowed('gtimeout 900 npx nx run p:test');
  assertAllowed('gtimeout -k 30 900 npx nx run p:test');
  assertAllowed('gtimeout -s TERM 60 npx nx run p:test');
  assertAllowed('gtimeout -s KILL 30 docker ps');
  assertAllowed('gtimeout -s KILL 30 npm view @zukhruf/pool version');
  assertAllowed('gtimeout -s KILL 60 npx vitest run');
});

test('denies a kill that picks targets by a pattern, and allows one that names them', () => {
  const pattern = /this kill picks targets by a pattern/;
  assertDenied('kill $(pgrep -f "node --test")', pattern);
  assertDenied('P=$(pgrep -f "node --test"); kill $P', pattern);
  assertDenied('for p in $(pgrep -f x); do kill $p; done', pattern);
  assertDenied('pgrep -f x | while read p; do kill $p; done', pattern);
  assertDenied('pgrep -f x | xargs kill', pattern);
  assertDenied('kill $(ps aux | grep node | cut -c1-5)', pattern);
  assertAllowed('kill 123 456');
  assertAllowed('kill -0 $(pgrep -f x)');
  assertAllowed('kill $(pgrep -P 123)');
  assertAllowed('kill $(lsof -tiTCP:3000 -sTCP:LISTEN)');
  assertAllowed('echo 123 456 | xargs kill');
  assertAllowed('kill -9 123; sleep 1; ps -p 123');
  assertAllowed('kill -s 0 $(pgrep -f x)');
  assertAllowed('pgrep -f x | xargs kill -0');
  assertAllowed(`kill $(pgrep -f 'node$')`);
  assertAllowed('kill $(ps -p 123 | grep node | cut -c1-5)');
});

// #7492: the waits and kills read the parse tree: the loop that holds a call, also through
// the $( ) of its test or `time`, the variable a kill reads, a case item, the pipeline.
const BY_PATTERN = /this kill picks targets by a pattern/;
const OWN_TEXT = /waits on a `pgrep -f` pattern that matches its own text/;
void test.each(
  [
    [
      'a kill of a variable that holds a pgrep -f among other words',
      `pids="$P $(pgrep -f 'tsx watch')"; kill $pids`,
      BY_PATTERN,
    ],
    [
      'a kill in a case item of a loop over pgrep -f',
      'for p in $(pgrep -f x); do case $p in 1) kill $p;; esac; done',
      BY_PATTERN,
    ],
    [
      'a kill of a local that holds a pgrep -f',
      'f() { local p=$(pgrep -f x); kill $p; }; f',
      BY_PATTERN,
    ],
    [
      'a pgrep -f in the $( ) of the test of a loop',
      `while [ -n "$(pgrep -f 'nx run a')" ]; do sleep 1; done`,
      OWN_TEXT,
    ],
    [
      'a pgrep -f wait behind time',
      'time until ! pgrep -f "nx run a"; do sleep 5; done',
      OWN_TEXT,
    ],
    [
      'an npm view in the words of a for loop, read once',
      'for v in $(npm view @zukhruf/nx versions); do echo $v; sleep 1; done',
      null,
    ],
    [
      'a gh run view before a piped watch',
      'gh run view 1; gh run watch 1 --interval 60 --exit-status | tail',
      /`--exit-status` exists only for its exit code/,
    ],
    [
      'a KILL timeout around nx in a case item',
      'case $x in a) gtimeout -s KILL 60 npx nx run a:test;; esac',
      /timeout -s KILL` around nx leaves its test running/,
    ],
  ] as const,
  ([shape, command, expected]) =>
    test(`${expected ? 'denies' : 'allows'} a wait or kill by the parse tree: ${shape}`, () => {
      if (expected) assertDenied(command, expected);
      else assertAllowed(command);
    }),
);

// Ezz, 2026-11-02: "Always npm install". 2026-11-14: `ln -s ../../packages/pipes
// node_modules/@zukhruf/pipes` in a checkout, one of 23 such links in past commands.
test('denies a symbolic link that ln makes in the node_modules of a checkout, in each form ln takes', () => {
  const cwd = '/Users/me/code/mutex';
  const command = 'ln -s ../../packages/pipes node_modules/@zukhruf/pipes';
  assert.equal(
    decide(command, { cwd }),
    `Blocked: this ${BT}ln -s${BT} makes a link by hand in /Users/me/code/mutex/node_modules/@zukhruf; npm never records it and the next ${BT}npm install${BT} deletes it. Run ${BT}npm install${BT} at the repo root for this repo's own workspaces, and ${BT}npm rebuild <pkg>${BT} for a ${BT}.bin${BT} link. For another checkout's package, push the package (a push to its main releases it), then ${BT}npm install${BT} the published version (${BT}npm view <pkg> version${BT} shows when npm has it). Links in a scratch folder are allowed. Command: ${command}`,
  );
  const scoped =
    /makes a link by hand in \/Users\/me\/code\/mutex\/node_modules\/@z; /;
  const top =
    /makes a link by hand in \/Users\/me\/code\/mutex\/node_modules; /;
  assertDenied('ln --symbolic ../p node_modules/@z/p', scoped, { cwd });
  assertDenied('ln -sfn ../p node_modules/@z/p', scoped, { cwd });
  assertDenied('ln -f -s ../p node_modules/@z/p', scoped, { cwd });
  assertDenied('ln -s -t node_modules/@z ../../packages/p', scoped, { cwd });
  assertDenied('ln -st node_modules/@z ../../packages/p', scoped, { cwd });
  assertDenied('ln -s --target-directory=node_modules/@z ../p', scoped, {
    cwd,
  });
  assertDenied('ln -s --target-directory node_modules/@z ../p', scoped, {
    cwd,
  });
  assertDenied('ln -s ../a ../b node_modules/@z', scoped, { cwd });
  assertDenied('ln -s ../p node_modules/', top, { cwd });
  assertDenied('ln -s -S .bak ../p node_modules/p', top, { cwd });
  assertDenied('ln -s --suffix .bak ../p node_modules/p', top, { cwd });
  assertDenied('ln -sf ../p node_modules/p 2>/dev/null || true', top, { cwd });
  assertDenied(
    'sudo ln -s ../p /Users/me/code/app/node_modules/p',
    /makes a link by hand in \/Users\/me\/code\/app\/node_modules; /,
    { cwd },
  );
  assertDenied(
    `ln -s ../p '/Users/me/code/app/node_modules/p'`,
    /makes a link by hand in \/Users\/me\/code\/app\/node_modules; /,
    { cwd },
  );
  assertDenied(
    'ln -s ../p /Users/me/code/my\\ app/node_modules/p',
    /makes a link by hand in \/Users\/me\/code\/my app\/node_modules; /,
    { cwd },
  );
  assertDenied('ln -s ../p node_modules/@z/p', scoped, {
    cwd,
    tool: 'Monitor',
  });
});

// A judge of 33 real refusals, 2026-11-16: about half linked the repo's own workspace
// package, which a plain `npm install` at the repo root links.
test('the refusal of a node_modules link names npm install at the repo root, the release route for another checkout and the scratch exemption', () => {
  const cwd = '/Users/me/code/mutex';
  const command = 'ln -s ../../packages/pipes node_modules/@zukhruf/pipes';
  assertDenied(
    command,
    new RegExp(
      `${BT}npm install${BT} at the repo root for this repo's own workspaces,`,
    ),
    { cwd },
  );
  assertDenied(
    command,
    /For another checkout's package, push the package \(a push to its main releases it\)/,
    { cwd },
  );
  const decision = decide(command, { cwd });
  assert.notEqual(decision, null);
  assert.doesNotMatch(decision ?? '', /npm link|file:|overrides/);
  assertDenied(command, /Links in a scratch folder are allowed\./, { cwd });
});

test('denies a link that an earlier cd, a variable, ~, $HOME or $PWD puts in the node_modules of a checkout', () => {
  const cwd = '/Users/me/code/mutex';
  const scratch = '/private/tmp/x';
  const app = /makes a link by hand in \/Users\/me\/code\/app\/node_modules; /;
  const home = new RegExp(
    `makes a link by hand in ${RegExp.escape(NO_HOME)}/code/app/node_modules; `,
  );
  assertDenied(
    'cd packages/x && ln -s ../../../packages/pipes node_modules/@zukhruf/pipes',
    /makes a link by hand in \/Users\/me\/code\/mutex\/packages\/x\/node_modules\/@zukhruf; /,
    { cwd },
  );
  assertDenied('cd /Users/me/code/app; ln -s ../p node_modules/p', app, {
    cwd,
  });
  assertDenied('cd /Users/me/code/app && ln -s ../p node_modules/p', app, {
    cwd: scratch,
  });
  assertDenied(
    'cd /private/tmp/x && cd /Users/me/code/app && ln -s ../p node_modules/p',
    app,
    { cwd },
  );
  assertDenied(
    'cd /Users/me/code && cd app && ln -s ../p node_modules/p',
    app,
    { cwd: scratch },
  );
  assertDenied(
    'cd /Users/me/code && cd -P app && ln -s ../p node_modules/p',
    app,
    { cwd: scratch },
  );
  assertDenied(
    'cd node_modules && ln -s ../p p',
    /makes a link by hand in \/Users\/me\/code\/mutex\/node_modules; /,
    { cwd },
  );
  assertDenied('cd && ln -s ../p code/app/node_modules/p', home, {
    cwd: scratch,
  });
  assertDenied('D=/Users/me/code/app/node_modules; ln -s ../p $D/p', app, {
    cwd,
  });
  assertDenied(
    'cd /Users/me/code/app && D="$PWD/node_modules" && ln -s ../p "$D/p"',
    app,
    { cwd: scratch },
  );
  assertDenied('cd /Users/me/code/app && ln -s ../p $PWD/node_modules/p', app, {
    cwd: scratch,
  });
  assertDenied('ln -s ../p ~/code/app/node_modules/p', home, { cwd });
  assertDenied('ln -s ../p $HOME/code/app/node_modules/p', home, { cwd });
  assertDenied('ln -s ../p "${HOME}/code/app/node_modules/p"', home, { cwd });
  // A cd in a subshell or a $( ) does not move the commands after it.
  assertDenied(
    '(cd /private/tmp/x && ls); ln -s ../p node_modules/p',
    /makes a link by hand in \/Users\/me\/code\/mutex\/node_modules; /,
    { cwd },
  );
  assertDenied(
    'X=$(cd /private/tmp/x && pwd); ln -s ../p node_modules/p',
    /makes a link by hand in \/Users\/me\/code\/mutex\/node_modules; /,
    { cwd },
  );
});

// The end of a refusal after an untested cd (#9143): ShellCheck SC2164's `|| exit` right
// after the move, and the statement as it then reads when steps follow the move in it.
const exitHint = (move: string, statement: string | null) =>
  `write ${BT}${move} || exit${BT} in place of ${BT}${move}${BT}${statement === null ? '' : `, so the statement reads ${BT}${statement}${BT}`}. Command: `;

const APP = 'cd /Users/me/code/app';

// #8849: bash runs the statement after `cd X;` in the old folder when the cd fails. #9143:
// the hint asks for `|| exit` right after the cd and leaves the rest of the script as it is,
// so a step of the cd's list that fails stops only that list, as in the script.
void test.each(
  [
    ['a ;', `${APP}; ln -s ../p node_modules/p`, APP, null],
    ['a newline', `${APP}\nln -s ../p node_modules/p`, APP, null],
    [
      'a ;, after a cd in a subshell of an earlier statement',
      `(cd /private/tmp/x && ls); ${APP}; ln -s ../p node_modules/p`,
      APP,
      null,
    ],
    [
      'an && chain it heads, then a ;',
      `${APP} && echo x; ln -s ../p node_modules/p`,
      APP,
      `${APP} || exit && echo x`,
    ],
    [
      'an && chain with a step that may fail, then a ;',
      `${APP} && git rev-parse bb25bc9; ln -s ../p node_modules/p`,
      APP,
      `${APP} || exit && git rev-parse bb25bc9`,
    ],
    [
      'an && chain it ends, then a ;',
      `mkdir -p d && ${APP}; ln -s ../p node_modules/p`,
      `mkdir -p d && ${APP}`,
      null,
    ],
    [
      'a || fallback that does not move, then a ;',
      `${APP} || echo missing; ln -s ../p node_modules/p`,
      APP,
      `${APP} || exit || echo missing`,
    ],
    [
      'an && chain with a || fallback, then a ;',
      `${APP} && ls d || mkdir d; ln -s ../p node_modules/p`,
      APP,
      `${APP} || exit && ls d || mkdir d`,
    ],
    [
      'an && chain with a heredoc, whose body the hint does not copy, then a newline',
      `${APP} && cat > /dev/null <<'EOF'\nx\nEOF\nln -s ../p node_modules/p`,
      APP,
      null,
    ],
    [
      'an && chain with a here-string, then a ;',
      `${APP} && read v <<< x; ln -s ../p node_modules/p`,
      APP,
      `${APP} || exit && read v <<< x`,
    ],
  ] as const,
  ([end, command, move, statement]) =>
    test(`a link refused after a cd and ${end} asks for || exit after the cd, read in the cd's folder`, () => {
      assertDenied(
        command,
        new RegExp(
          `in /Users/me/code/app/node_modules; .* ${RegExp.escape(exitHint(move, statement))}`,
          's',
        ),
        { cwd: '/Users/me/code/mutex' },
      );
      // Written as the hint asks, the call is read in the cd's folder, with no hint.
      const hinted = command.replace(move, `${move} || exit`);
      assertDenied(
        hinted,
        new RegExp(
          `in /Users/me/code/app/node_modules; (?:(?!old folder)[^])* Command: ${RegExp.escape(hinted)}$`,
        ),
        { cwd: '/Users/me/code/mutex' },
      );
    }),
);

// #9131: cds joined by && in one statement reach one folder when each works, each cd from
// the folder of the one before, and `|| exit` goes after the last cd.
void test.each(
  [
    [
      'a mkdir between them, then a ;',
      `${APP} && mkdir -p d && cd d; ln -s ../p node_modules/p`,
      `${APP} && mkdir -p d && cd d`,
      null,
      '/Users/me/code/app/d',
    ],
    [
      'no step between them, then a ;',
      `${APP} && cd d; ln -s ../p node_modules/p`,
      `${APP} && cd d`,
      null,
      '/Users/me/code/app/d',
    ],
    [
      'a relative cd, then an absolute one, then a ;',
      'cd app && cd /Users/me/code/x; ln -s ../p node_modules/p',
      'cd app && cd /Users/me/code/x',
      null,
      '/Users/me/code/x',
    ],
    [
      'a || fallback after them, then a ;',
      'cd /Users/me/code && cd app || echo missing; ln -s ../p node_modules/p',
      'cd /Users/me/code && cd app',
      'cd /Users/me/code && cd app || exit || echo missing',
      '/Users/me/code/app',
    ],
    [
      'a heredoc between them, whose body follows them, then a newline',
      "cd /Users/me/code && cat > /dev/null <<'EOF' && cd app\nx\nEOF\nln -s ../p node_modules/p",
      "cd /Users/me/code && cat > /dev/null <<'EOF' && cd app",
      null,
      '/Users/me/code/app',
    ],
  ] as const,
  ([shape, command, move, statement, folder]) =>
    test(`a link refused after cds joined by && with ${shape} is read in the last cd's folder and asks for || exit after the last cd, read there`, () => {
      assertDenied(
        command,
        new RegExp(
          `in ${RegExp.escape(folder)}/node_modules; .* ${RegExp.escape(exitHint(move, statement))}`,
          's',
        ),
        { cwd: '/Users/me/code/mutex' },
      );
      // Written as the hint asks, the call is read in the cd's folder, with no hint.
      const hinted = command.replace(move, `${move} || exit`);
      assertDenied(
        hinted,
        new RegExp(
          `in ${RegExp.escape(folder)}/node_modules; (?:(?!old folder)[^])* Command: ${RegExp.escape(hinted)}$`,
        ),
        { cwd: '/Users/me/code/mutex' },
      );
    }),
);

// #9131: the replay's ts71-rc-delta probes link in scratch folders.
void test.each(
  [
    [
      'a chain of two cds',
      'cd ~/.claude/scratch/research/ts71-rc-delta && mkdir -p probe-api && cd probe-api && ln -sfn ../rc/package node_modules_rc_pkg; mkdir -p node_modules && ln -sfn ../../rc/package node_modules/typescript',
    ],
    [
      'a function that links, run before and after a cd in a subshell',
      `cd ~/.claude/scratch/research/ts71-rc-delta/lsp-probe && TSC=$PWD/../inst-rc/node_modules/typescript/bin/tsc; mk(){ rm -rf p && mkdir -p p/src/api p/src/other && ln -s ../node_modules p/node_modules; echo "$1" > p/tsconfig.json; }; mk '{}'; (cd p && node $TSC -p . --pretty false); mk '{}'; (cd p && node $TSC -p . --pretty false)`,
    ],
  ] as const,
  ([shape, command]) =>
    test(`allows a scratch probe's link after ${shape}`, () => {
      assertAllowed(command, { cwd: '/Users/me/code/mutex' });
    }),
);

// The walk cannot read a relative `. file` in a folder it does not know, so the refusal of
// that unread script asks for the same `cd X || exit`.
void test.each(
  [
    ['a ;', 'cd /Users/me/code/app; . ./.env'],
    ['set -a between them', 'cd /Users/me/code/app; set -a; . ./.env; set +a'],
  ] as const,
  ([shape, command]) =>
    test(`a . of a relative file after a cd and ${shape} asks for || exit after the cd`, () => {
      assertDenied(
        command,
        new RegExp(
          `cannot read a script this command runs .*: \\. \\./\\.env; .* ${RegExp.escape(exitHint(APP, null))}`,
          's',
        ),
        { cwd: '/Users/me/code/mutex' },
      );
    }),
);

void test.each(
  [
    [
      'a cd whose operand the guard cannot know',
      'cd /Users/me/code/app; cd "$X"; ln -s ../p node_modules/p',
    ],
    [
      'one of two cds',
      'cd /private/tmp/x || cd /Users/me/code/app; ln -s ../p node_modules/p',
    ],
    [
      'cds joined by && whose last operand the guard cannot know',
      'cd /Users/me/code/app && cd "$X"; ln -s ../p node_modules/p',
    ],
    [
      'a cd on the right of a ||, which runs only when the left side fails',
      'test -d d || cd /Users/me/code/app; ln -s ../p node_modules/p',
    ],
    // The hint names the cd's statement up to the cd, which a cd inside a group or a compound
    // command does not stand in through && and || alone.
    [
      'a cd inside a { } group',
      '{ cd /Users/me/code/app; }; ln -s ../p node_modules/p',
    ],
  ] as const,
  ([shape, command]) =>
    test(`a link after ${shape} is let through`, () => {
      assertAllowed(command, { cwd: '/Users/me/code/mutex' });
    }),
);

test('allows a link in the node_modules of a scratch folder', () => {
  const cwd = '/Users/me/code/mutex';
  assertAllowed(
    'ln -sfn /Users/me/code/mutex/node_modules /private/tmp/x/node_modules',
    { cwd },
  );
  assertAllowed('ln -s ../p /private/tmp/x/node_modules/p', { cwd });
  assertAllowed('ln -s ../p /tmp/x/node_modules/p', { cwd });
  assertAllowed('ln -s ../p /var/folders/ab/T/x/node_modules/p', { cwd });
  assertAllowed('ln -s ../p ~/.claude/scratch/x/node_modules/p', { cwd });
  assertAllowed('ln -s ../p /Users/me/s/scratchpad/c/node_modules/p', { cwd });
  assertAllowed('ln -s ../p node_modules/p', { cwd: '/private/tmp/x' });
  assertAllowed('cd /private/tmp/x && ln -s ../p node_modules/p', { cwd });
  assertAllowed('(cd /private/tmp/x && ln -s ../p node_modules/p)', { cwd });
});

// Ezz, 2026-11-22: agents stop consuming an unreleased package through npm link or a
// path to another checkout; they push the package, and the push releases it.
const UNRELEASED = `Blocked: this consumes an unreleased package from another checkout (${BT}npm link <pkg>${BT}, or ${BT}npm install${BT} of a path outside this repo). Instead, push the package (a push to its main releases it), then ${BT}npm install${BT} the published version (${BT}npm view <pkg> version${BT} shows when npm has it).`;

test('denies npm link of a package or a path, in each form npm and the shell take', () => {
  const cwd = '/Users/me/code/mutex';
  assert.equal(
    decide('npm link @zukhruf/nx', { cwd }),
    `${UNRELEASED} Command: npm link @zukhruf/nx`,
  );
  const unreleased = new RegExp(RegExp.escape(UNRELEASED));
  assertDenied('npm link ../mutex/packages/nx', unreleased, { cwd });
  assertDenied('npm ln @zukhruf/nx', unreleased, { cwd });
  assertDenied('npm link -w x @a/b', unreleased, { cwd });
  assertDenied('npm link --workspace x @a/b', unreleased, { cwd });
  assertDenied('npm link --workspace=x @a/b', unreleased, { cwd });
  assertDenied('cd ~/x && npm link @a/b', unreleased, { cwd });
  assertDenied('npm --prefix packages/x link @a/b', unreleased, { cwd });
  assertDenied('npm -C packages/x link @a/b', unreleased, { cwd });
  assertDenied('npm link --save @a/b @c/d', unreleased, { cwd });
  assertDenied('sudo npm link @a/b', unreleased, { cwd });
  assertDenied('npm link @a/b', unreleased, { cwd, tool: 'Monitor' });
});

test('allows a bare npm link, which registers the current package globally, and npm unlink', () => {
  const cwd = '/Users/me/code/mutex';
  assertAllowed('npm link', { cwd });
  assertAllowed('npm link -w x', { cwd });
  assertAllowed('npm link --workspace x', { cwd });
  assertAllowed('cd ~/code/agent-backlog && npm link', { cwd });
  assertAllowed('npm unlink @a/b', { cwd });
  assertAllowed('npm unlink', { cwd });
  assertAllowed('echo "npm link @a/b"', { cwd });
  assertAllowed(`cat <<'EOF'\nnpm link @a/b\nEOF`, { cwd });
});

test('denies npm install of a path outside the repo the command runs in', () => {
  using folder = new TemporaryFiles().directorySync('checkout-');
  const cwd = folder.path;
  mkdirSync(join(cwd, '.git'));
  const unreleased = new RegExp(RegExp.escape(UNRELEASED));
  assertDenied('npm i ../other/pkg', unreleased, { cwd });
  assertDenied('npm install ../other/pkg', unreleased, { cwd });
  assertDenied('npm add /Users/me/code/other', unreleased, { cwd });
  assertDenied('npm i ~/code/other', unreleased, { cwd });
  assertDenied('npm i file:../other', unreleased, { cwd });
  assertDenied('npm i -D ../other', unreleased, { cwd });
  assertDenied('npm i -w packages/a ../other', unreleased, { cwd });
  assertDenied('npm i @zukhruf/nx ../other', unreleased, { cwd });
  assertDenied('npm i ./packages/../../other', unreleased, { cwd });
  assertDenied('cd packages/a && npm i ../../../other', unreleased, { cwd });
  assertDenied('npm i ../../../../other', unreleased, {
    cwd: join(cwd, 'packages/a/src'),
  });
  assertDenied('npm --prefix packages/a i ../other', unreleased, { cwd });
});

test('allows npm install of a published version, a path inside the repo, a global install, and any path outside a repo', () => {
  using folder = new TemporaryFiles().directorySync('checkout-');
  const cwd = folder.path;
  mkdirSync(join(cwd, '.git'));
  assertAllowed('npm i @zukhruf/nx@0.8.67', { cwd });
  assertAllowed('npm i ./packages/local-workspace', { cwd });
  assertAllowed('npm i file:./packages/local-workspace', { cwd });
  assertAllowed('npm i ../b', { cwd: join(cwd, 'packages/a') });
  assertAllowed('cd packages/a && npm i ../b', { cwd });
  assertAllowed('npm i -w ../other @zukhruf/nx', { cwd });
  assertAllowed('npm i -g ../other', { cwd });
  assertAllowed('npm i', { cwd });
  assertAllowed('npm ci', { cwd });
  using outside = new TemporaryFiles().directorySync('no-repo-');
  assertAllowed('npm i ../other', { cwd: outside.path });
});

test('allows links outside node_modules, and text that only names ln', () => {
  const cwd = '/Users/me/code/mutex';
  assertAllowed('ln -s ../a b', { cwd });
  assertAllowed('ln -s ../../node_modules/.bin/x bin/x', { cwd });
  assertAllowed('ln -s ../p node_modules/../p', { cwd });
  assertAllowed('ln ../p node_modules/p', { cwd });
  assertAllowed('echo "ln -s a node_modules/b"', { cwd });
  assertAllowed(`grep -rn 'ln -s' node_modules`, { cwd });
  assertAllowed(`cat <<'EOF'\nln -s a node_modules/b\nEOF`, { cwd });
  assertAllowed('# ln -s a node_modules/b\nls', { cwd });
});

test('allows a link whose destination the command text does not hold', () => {
  const cwd = '/Users/me/code/mutex';
  assertAllowed('ln -s ../p "$(pwd)/node_modules/p"', { cwd });
  assertAllowed(`ln -s ../p node_modules/${BT}echo x${BT}`, { cwd });
  assertAllowed(`D=${BT}pwd${BT}; ln -s ../p $D/node_modules/p`, { cwd });
  assertAllowed(
    `cd ${BT}echo /private/tmp/x${BT} && ln -s ../p node_modules/p`,
    { cwd },
  );
  assertAllowed('ln -s ../p $DEST/node_modules/p', { cwd });
  assertAllowed('D=$(pwd); ln -s ../p $D/node_modules/p', { cwd });
  assertAllowed('for p in $LIST; do ln -s ../$p node_modules/$p; done', {
    cwd,
  });
  assertAllowed('cd $X && ln -s ../p node_modules/p', { cwd });
  assertAllowed('cd - && ln -s ../p node_modules/p', { cwd });
  assertAllowed('ln -s ../p ~other/node_modules/p', { cwd });
});

// A loop over literal words gives its variable each word, so the walk knows where the link goes.
test('refuses a link into node_modules that a loop over literal words makes', () => {
  const cwd = '/Users/me/code/mutex';
  assertDenied(
    'for p in a b; do ln -s ../$p node_modules/$p; done',
    /makes a link by hand in \/Users\/me\/code\/mutex\/node_modules; /,
    { cwd },
  );
});

// Every trap finds its command with commandPositions. These are the forms it found before
// wrappers: at the start, after a shell keyword, an assignment or a plain prefix word.
test('finds a command at the start, after a shell keyword, an assignment or a plain prefix word', () => {
  const cwd = '/Users/me/code/mutex';
  const unreleased = new RegExp(RegExp.escape(UNRELEASED));
  const top =
    /makes a link by hand in \/Users\/me\/code\/mutex\/node_modules; /;
  assertDenied('if true; then npm link @a/b; fi', unreleased, { cwd });
  assertDenied('X=1 npm link @a/b', unreleased, { cwd });
  assertDenied('nohup npm link @a/b', unreleased, { cwd });
  assertDenied('command npm link @a/b', unreleased, { cwd });
  assertDenied('ls && (npm link @a/b)', unreleased, { cwd });
  assertDenied('X=$(npm link @a/b)', unreleased, { cwd });
  assertDenied('{ ln -s ../p node_modules/p; }', top, { cwd });
  assertDenied('time ln -s ../p node_modules/p', top, { cwd });
  assertDenied(
    'while true; do kill $(pgrep -f x); sleep 1; done',
    /this kill picks targets by a pattern/,
  );
  assertAllowed('echo npm link @a/b', { cwd });
  assertAllowed('command -v npm', { cwd });
  assertAllowed('builtin cd /private/tmp/x && ln -s ../p node_modules/p', {
    cwd,
  });
  assertAllowed('command cd /private/tmp/x && ln -s ../p node_modules/p', {
    cwd,
  });
});

// 2026-11: `timeout 600 npm link ../mutex/packages/docker` ran four times in deepagents and
// text2sql, because commandPositions skipped only plain prefix words, not `timeout 600`.
test('denies each refusal behind a wrapper that takes its own options: timeout, gtimeout, nice, env, caffeinate, sudo, time', () => {
  const cwd = '/Users/me/code/mutex';
  const unreleased = new RegExp(RegExp.escape(UNRELEASED));
  const link =
    /makes a link by hand in \/Users\/me\/code\/mutex\/node_modules; /;
  assertDenied('timeout 600 npm link ../x', unreleased, { cwd });
  assertDenied('gtimeout -s KILL 30 npm link @a/b', unreleased, { cwd });
  assertDenied('gtimeout -sKILL -k5 1.5m npm link @a/b', unreleased, { cwd });
  assertDenied(
    'gtimeout --signal=KILL --kill-after=5 --preserve-status 30 npm link @a/b',
    unreleased,
    { cwd },
  );
  assertDenied('gtimeout --signal KILL -- 30 npm link @a/b', unreleased, {
    cwd,
  });
  assertDenied('T=30; timeout $T npm link @a/b', unreleased, { cwd });
  assertDenied('nice -n 15 caffeinate -dimsu npm link @a/b', unreleased, {
    cwd,
  });
  assertDenied('caffeinate -i -t 600 -w 123 npm link @a/b', unreleased, {
    cwd,
  });
  assertDenied('env -u NODE_ENV timeout 600 npm link @a/b', unreleased, {
    cwd,
  });
  assertDenied('env -i A=1 "B=x y" npm link @a/b', unreleased, { cwd });
  assertDenied('sudo -u me -E npm link @a/b', unreleased, { cwd });
  assertDenied('/usr/bin/time -p npm link @a/b', unreleased, { cwd });
  assertDenied(
    'NX_DAEMON=false caffeinate -dimsu gtimeout -s KILL 560 npm link @a/b',
    unreleased,
    { cwd },
  );
  assertDenied('timeout 5 ln -s ../x node_modules/y', link, { cwd });
  assertDenied('kill 1; gtimeout -s KILL 5 ln -sfn ../x node_modules/y', link, {
    cwd,
  });
  assertDenied(
    'timeout 5 kill $(pgrep -f x)',
    /this kill picks targets by a pattern/,
  );
  assertDenied(
    'until ! timeout 5 pgrep -f "nx run a:test"; do sleep 5; done',
    /waits on a `pgrep -f` pattern that matches its own text/,
  );
  assertDenied(
    'until gtimeout 30 npm view @zukhruf/pool version | grep -q 0.8.9; do sleep 60; done',
    /this Bash loop polls npm for a zukhruf release/,
  );
  assertDenied(
    'for i in $(seq 30); do npm view @zukhruf/nx version && break; caffeinate -i sleep 60; done',
    /this Bash loop polls npm for a zukhruf release/,
  );
});

test('denies npm install of a path outside the repo behind a wrapper', () => {
  using folder = new TemporaryFiles().directorySync('checkout-');
  const cwd = folder.path;
  mkdirSync(join(cwd, '.git'));
  const unreleased = new RegExp(RegExp.escape(UNRELEASED));
  assertDenied('timeout 600 npm i ../other/pkg', unreleased, { cwd });
  assertDenied('caffeinate -dimsu npm install ../other/pkg', unreleased, {
    cwd,
  });
});

// #7492: the shared-checkout rules read the calls of the parse tree, so ln, cp, mv and npm
// count wherever the tree runs them: by a quoted name, with a quoted or ANSI-C quoted word,
// and in a script piped into a shell.
void test.each(
  [
    ['a quoted name', `'ln' -s ../p node_modules/p`],
    ['a quoted option', `ln '-s' ../p node_modules/p`],
    ['an ANSI-C quoted destination', `ln -s ../p $'node_modules/p'`],
    ['a script piped into a shell', `echo 'ln -s ../p node_modules/p' | sh`],
  ] as const,
  ([shape, command]) =>
    test(`denies a node_modules link wherever the parse tree runs it: ${shape}`, () => {
      assertDenied(
        command,
        /makes a link by hand in \/Users\/me\/code\/mutex\/node_modules; /,
        { cwd: '/Users/me/code/mutex' },
      );
    }),
);

void test.each(
  [
    ['a quoted subcommand', `npm 'link' @a/b`],
    ['a link piped into a shell', `echo 'npm link @a/b' | bash`],
    ['an ANSI-C quoted path', `npm i $'../other'`],
    ['an install piped into a shell', `echo 'npm i ../other' | bash`],
    ['a link that env -C runs in another folder', 'env -C /x npm link @a/b'],
  ] as const,
  ([shape, command]) =>
    test(`denies an unreleased package wherever the parse tree runs it: ${shape}`, () => {
      using folder = new TemporaryFiles().directorySync('checkout-');
      mkdirSync(join(folder.path, '.git'));
      assertDenied(command, new RegExp(RegExp.escape(UNRELEASED)), {
        cwd: folder.path,
      });
    }),
);

test('allows an allowed command behind a wrapper, text that only names one, and a wrapper that does not run the command', () => {
  const cwd = '/Users/me/code/mutex';
  assertAllowed('env FOO=1 npm link', { cwd });
  assertAllowed('timeout 600 npm test', { cwd });
  assertAllowed('timeout 600 npm link', { cwd });
  assertAllowed('gtimeout -s KILL 30 npm view @zukhruf/pool version', { cwd });
  assertAllowed('echo timeout 600 npm link @a/b', { cwd });
  assertAllowed('echo nohup npm link @a/b', { cwd });
  assertAllowed('timeout 600 echo npm link @a/b', { cwd });
  assertAllowed('command -v npm link', { cwd });
  // A wrapper runs cd in a child process, so the shell stays in its folder.
  assertAllowed('ln -s ../p node_modules/p', { cwd: '/private/tmp/x' });
  assertDenied(
    'nohup cd /private/tmp/x && ln -s ../p node_modules/p',
    /makes a link by hand in \/Users\/me\/code\/mutex\/node_modules; /,
    { cwd },
  );
  assertDenied(
    'timeout 5 cd /private/tmp/x && ln -s ../p node_modules/p',
    /makes a link by hand in \/Users\/me\/code\/mutex\/node_modules; /,
    { cwd },
  );
});

test('denies a bare glob qualifier, and allows it once the option is on', async () => {
  const bare = /is not a glob qualifier/;
  await assertDeniedInZsh('ls dir/*(N)', bare);
  await assertDeniedInZsh('for f in dir/*.ts(N); do echo $f; done', bare);
  await assertDeniedInZsh('ls -t *(om[1])', bare);
  await assertDeniedInZsh('ls d/*(#qN)', /needs extendedglob/);
  await assertAllowedInZsh('setopt bareglobqual; ls dir/*(N)');
  await assertAllowedInZsh('setopt extendedglob; ls d/*(#qN)');
  await assertAllowedInZsh(`ls 'dir/*(N)'`);
  await assertAllowedInZsh('a=(b c)');
  await assertAllowedInZsh('f() { ls; }');
  await assertAllowedInZsh('emulate zsh; ls dir/*(N)');
  await assertAllowedInZsh('unsetopt nobareglobqual; ls dir/*(N)');
  await assertAllowedInZsh('ls dir/*(N)x');
  await assertAllowedInZsh('a=dir/*(N)');
  await assertAllowedInZsh('echo a*(b)');
  await assertAllowedInZsh(`ls *'x'(N)`);
});

test('leaves Monitor pipelines alone, because a Monitor streams through a filter by design', () => {
  const monitor = { tool: 'Monitor' };
  assertDenied(
    `echo "${BT}ls${BT}"`,
    /inside double quotes zsh runs each/,
    monitor,
  );
  assertAllowed('nx run a:test 2>&1 | tail -3 && next', monitor);
  assertAllowed('git push | tail -1 && echo pushed', monitor);
  assertAllowed('nx run a:t | tail; echo $?', monitor);
  assertAllowed('nx run a:e2e > log; echo $?', {
    tool: 'Monitor',
    background: true,
  });
});

test('leaves other tools alone', () => {
  assertAllowed('until ! pgrep -f "nx run a"; do sleep 5; done', {
    tool: 'Read',
  });
});

// A copy of the real entry beside a file that is broken on purpose. HOME is the child's input and
// CLAUDE_CONFIG_DIR is unset, so the error goes to a log this test can read and the real log stays clean.
function withBrokenFile(
  file: string,
  source: string | null,
  run: (
    decide: (command: string) => {
      status: number | null;
      reason: string | null;
    },
    log: () => string,
  ) => void,
) {
  using folder = new TemporaryFiles().directorySync('broken-hook-');
  const dir = folder.path;
  const home = join(dir, 'home');
  mkdirSync(join(home, '.claude/hooks'), { recursive: true });
  for (const name of [
    'block-git-mutation.ts',
    'sh-wasm.ts',
    'shell-traps.ts',
    'shell-walk.ts',
  ]) {
    if (name !== file)
      copyFileSync(join(import.meta.dirname, name), join(dir, name));
  }
  if (source !== null) writeFileSync(join(dir, file), source);
  // The copies resolve the packages the hook resolves: shell-guard's own @deepagents/trajectory,
  // not the older one at the workspace root.
  for (const name of [
    '@deepagents/trajectory',
    '@zukhruf/shell',
    'sh-syntax',
  ]) {
    const link = join(dir, 'node_modules', name);
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(
      dirname(fileURLToPath(import.meta.resolve(`${name}/package.json`))),
      link,
    );
  }
  const { CLAUDE_CONFIG_DIR: _, ...env } = process.env;
  const decide = (command: string) => {
    const result = spawnSync('node', [join(dir, 'block-git-mutation.ts')], {
      input: JSON.stringify({
        tool_name: 'Bash',
        cwd: dir,
        tool_input: { command },
      }),
      encoding: 'utf8',
      env: { ...env, HOME: home },
    });
    return { status: result.status, reason: denialReason(result.stdout) };
  };
  run(decide, () =>
    readFileSync(join(home, '.claude/hooks/block-git-mutation.log'), 'utf8'),
  );
}

// #9843: the shell checks fail closed, with the error in the refusal (Ezz 2026-12-24).
const BROKEN_CHECKS: [string, string | null, RegExp][] = [
  [
    'throws when called',
    "export function shellTrap() { throw new Error('boom'); }\n",
    /^Blocked: the shell guard failed while it checked this command \(boom\)/,
  ],
  [
    'has a syntax error',
    'export function shellTrap( {\n',
    /^Blocked: the shell guard could not load shell-traps\.ts \(.+\)/,
  ],
  [
    'throws while loading',
    "throw new Error('boom');\nexport function shellTrap() { return null; }\n",
    /^Blocked: the shell guard could not load shell-traps\.ts \(boom\)/,
  ],
  [
    'is missing',
    null,
    /^Blocked: the shell guard could not load shell-traps\.ts \(Cannot find module/,
  ],
];

void test.each(BROKEN_CHECKS, ([name, source, refusal]) =>
  test(`denies every command with the error, and logs it, when shell-traps.ts ${name}`, () => {
    withBrokenFile('shell-traps.ts', source, (decide, log) => {
      for (const command of ['ls', 'git reset --hard']) {
        const { status, reason } = decide(command);
        assert.equal(status, 0);
        assert.match(reason ?? 'allowed', refusal);
        assert.ok(reason?.endsWith(`Command: ${command}`), reason ?? 'allowed');
      }
      assert.match(log(), /stage=shell-traps/);
    });
  }),
);

const BROKEN_READERS: [string, string | null][] = [
  ['has a syntax error', 'export const walkLine = ( {\n'],
  ['is missing', null],
];

void test.each(BROKEN_READERS, ([name, source]) =>
  test(`blocks every command and logs it when shell-walk.ts ${name}, because the guard cannot read them`, () => {
    withBrokenFile('shell-walk.ts', source, (decide, log) => {
      assert.deepEqual(decide('git reset --hard'), {
        status: 2,
        reason: null,
      });
      assert.deepEqual(decide('ls'), { status: 2, reason: null });
      assert.match(log(), /stage=shell-walk/);
    });
  }),
);

test('leaves = words to the shell, which reads them as text', () => {
  assertAllowed('echo ====');
  assertAllowed('echo "--- a" && echo ======== && ls');
  assertAllowed('[ "$a" == "b" ] && echo same');
  assertAllowed('echo =ls');
});

// The checks above assume this file. It runs before each Bash and Monitor command, so a broken edit
// would bring back the traps that have no check, in every new session. Each shell runs after
// the options Claude Code sets for it. In zsh, where a machine fell back to it, the file also
// says once that the shell rules expect bash.
void test.each(
  [
    ['bash', 'shopt -u extglob', ''],
    [
      'zsh',
      'setopt NO_EXTENDED_GLOB NO_BARE_GLOB_QUAL',
      'agent-shell.sh: the Bash tool runs zsh, but the shell rules expect bash; set CLAUDE_CODE_SHELL=bash in the shared settings\n',
    ],
  ] as const,
  ([shell, claudeCodeOptions, ownOutput]) =>
    test(`the real agent shell in ${shell} splits a list, keeps unmatched globs and = words as text, and reads **/ at every depth`, () => {
      using folder = new TemporaryFiles().directorySync('agent-shell-');
      const dir = folder.path;
      mkdirSync(join(dir, 'g/a/b'), { recursive: true });
      writeFileSync(join(dir, 'g/a/b/z.ts'), '');
      const script = [
        `source ${new URL('./agent-shell.sh', import.meta.url).pathname}`,
        claudeCodeOptions,
        'F="a b"; printf "%s\\n" $F | wc -l | tr -d " "',
        'echo zz*.none',
        'echo =====',
        'echo =ls',
        '[ a == a ] && echo equal',
        'echo g/**/*.ts',
        'echo reached-the-end',
      ].join('\n');

      const result = spawnSync(shell, ['-c', script], {
        cwd: dir,
        encoding: 'utf8',
      });

      assert.equal(result.stderr, ownOutput);
      assert.equal(
        result.stdout,
        [
          '2',
          'zz*.none',
          '=====',
          '=ls',
          'equal',
          'g/a/b/z.ts',
          'reached-the-end',
          '',
        ].join('\n'),
      );
    }),
);

// The guard counts every temp folder as scratch, where a backup is allowed, and the push
// snapshot that runs these tests lives in one too. So each test makes its fixture repo
// under the home folder, outside every scratch root and outside this checkout.
const BACKUP_OF_TRACKED =
  /a file git tracks, to rewrite it in place[\s\S]*mutate\.mjs/;

// 2026-11-11: a break-it loop that backed up offers' src/task.ts left its mutant there
// when a full disk failed the restore (#6711).
test('denies a cp or mv of a tracked file onto a .bak, .orig or .keep name, however its paths are spelled', () => {
  using repo = new TemporaryFiles().directorySync('shell-guard-tracked-', {
    parent: homedir(),
  });
  const cwd = join(repo.path, 'pkg');
  mkdirSync(cwd);
  writeFileSync(join(cwd, 'task.ts'), 'export const x = 1;\n');
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: repo.path }).status, 0);
  assert.equal(
    spawnSync('git', ['add', '--', 'pkg/task.ts'], { cwd: repo.path }).status,
    0,
  );

  assertDenied('cp task.ts /tmp/x.bak', BACKUP_OF_TRACKED, { cwd });
  assertDenied('cp -p task.ts /tmp/x.ts.orig', BACKUP_OF_TRACKED, { cwd });
  assertDenied('mv task.ts task.ts.keep', BACKUP_OF_TRACKED, { cwd });
  assertDenied(
    'S=/tmp/s; cp task.ts $S/x.bak && sed -i.bak "s/a/b/" task.ts',
    BACKUP_OF_TRACKED,
    { cwd },
  );
  assertDenied('cd .. && cp pkg/task.ts /tmp/x.orig', BACKUP_OF_TRACKED, {
    cwd,
  });
  assertDenied('B=/tmp/x.bak; cp task.ts $B', BACKUP_OF_TRACKED, { cwd });
  assertDenied(`cp "${join(cwd, 'task.ts')}" /tmp/x.keep`, BACKUP_OF_TRACKED, {
    cwd: '/',
  });
});

test('allows a backup of an untracked, ignored or outside file, a copy onto any other name, a restore, and a backup in a scratch folder', () => {
  using repo = new TemporaryFiles().directorySync('shell-guard-tracked-', {
    parent: homedir(),
  });
  const cwd = repo.path;
  writeFileSync(join(cwd, 'task.ts'), 'export const x = 1;\n');
  writeFileSync(join(cwd, '.gitignore'), 'node_modules\n');
  mkdirSync(join(cwd, 'node_modules/dep'), { recursive: true });
  writeFileSync(join(cwd, 'node_modules/dep/package.json'), '{}\n');
  assert.equal(spawnSync('git', ['init', '-q'], { cwd }).status, 0);
  assert.equal(
    spawnSync('git', ['add', '--', 'task.ts', '.gitignore'], { cwd }).status,
    0,
  );

  assertAllowed('cp no-such-file.ts /tmp/n.bak', { cwd });
  assertAllowed('cp node_modules/dep/package.json /tmp/p.bak', { cwd });
  assertAllowed('cp task.ts /tmp/copy.ts && ls /tmp/old.bak', { cwd });
  assertAllowed('cp /tmp/x.bak task.ts', { cwd });
  assertAllowed('cp /etc/hosts /tmp/hosts.bak', { cwd });
  using scratch = new TemporaryFiles().directorySync('scratch-');
  writeFileSync(join(scratch.path, 'x.ts'), 'export const x = 1;\n');
  assert.equal(
    spawnSync('git', ['init', '-q'], { cwd: scratch.path }).status,
    0,
  );
  assert.equal(
    spawnSync('git', ['add', '--', 'x.ts'], { cwd: scratch.path }).status,
    0,
  );
  assert.equal(
    spawnSync(
      'git',
      [
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@t',
        'commit',
        '-q',
        '--only',
        '-m',
        'x',
        '--',
        'x.ts',
      ],
      { cwd: scratch.path },
    ).status,
    0,
  );
  assertAllowed('cp x.ts x.ts.bak', { cwd: scratch.path });
});

// #7492: a backup counts wherever the parse tree runs the cp or mv.
void test.each(
  [
    ['a quoted name', `'cp' task.ts /tmp/x.bak`],
    ['an ANSI-C quoted backup', `cp task.ts $'/tmp/x.bak'`],
    ['a script piped into a shell', `echo 'mv task.ts task.ts.keep' | bash`],
  ] as const,
  ([shape, command]) =>
    test(`denies a backup of a tracked file wherever the parse tree runs it: ${shape}`, () => {
      using repo = new TemporaryFiles().directorySync('shell-guard-tracked-', {
        parent: homedir(),
      });
      writeFileSync(join(repo.path, 'task.ts'), 'export const x = 1;\n');
      assert.equal(
        spawnSync('git', ['init', '-q'], { cwd: repo.path }).status,
        0,
      );
      assert.equal(
        spawnSync('git', ['add', '--', 'task.ts'], { cwd: repo.path }).status,
        0,
      );
      assertDenied(command, BACKUP_OF_TRACKED, { cwd: repo.path });
    }),
);

// #9052: a backup after a cd in a folder the walk does not know. After `cd X && S=…;` the
// call runs in X or, when the cd fails, in the old folder with S unset; the guard reads it
// in X and asks for `cd X || exit`, which leaves S= and the statements between the cd and
// the call where they are (#9143). After one of two cds it cannot tell the folder.
void test.each(
  [
    [
      'a backup into a variable set in the cd chain',
      (repo: string) => `cd ${repo} && S=/tmp/s; cp task.ts $S/task.ts.orig`,
      (repo: string) =>
        new RegExp(
          `${BACKUP_OF_TRACKED.source}.* ${RegExp.escape(exitHint(`cd ${repo}`, `cd ${repo} || exit && S=/tmp/s`))}`,
          's',
        ),
    ],
    [
      'a source and a quoted backup held in variables, the source set between the cd and the call',
      (repo: string) =>
        `cd ${repo} && S=/tmp/s; f=task.ts; cp $f "$S/test.bak"`,
      (repo: string) =>
        new RegExp(
          `${BACKUP_OF_TRACKED.source}.* ${RegExp.escape(exitHint(`cd ${repo}`, `cd ${repo} || exit && S=/tmp/s`))}`,
          's',
        ),
    ],
    [
      'one of two cds',
      (repo: string) => `cd ${repo} || cd /tmp; cp task.ts /tmp/x.bak`,
      () => UNKNOWN_FOLDER('task.ts', 'cp task.ts /tmp/x.bak'),
    ],
  ] as const,
  ([shape, command, refusal]) =>
    test(`refuses a backup of a tracked file in a folder the walk does not know: ${shape}`, () => {
      using repo = new TemporaryFiles().directorySync('shell-guard-tracked-', {
        parent: homedir(),
      });
      writeFileSync(join(repo.path, 'task.ts'), 'export const x = 1;\n');
      assert.equal(
        spawnSync('git', ['init', '-q'], { cwd: repo.path }).status,
        0,
      );
      assert.equal(
        spawnSync('git', ['add', '--', 'task.ts'], { cwd: repo.path }).status,
        0,
      );
      assertDenied(command(repo.path), refusal(repo.path), { cwd: '/' });
    }),
);

void test.each(
  [
    [
      'an untracked source in the folder of the cd',
      (dir: string) => `cd ${dir} && S=/tmp/s; cp task.ts $S/task.ts.orig`,
    ],
    [
      'an absolute source after one of two cds',
      (dir: string) => `cd ${dir} || cd /tmp; cp ${dir}/task.ts /tmp/x.bak`,
    ],
    [
      'a copy onto another name after one of two cds',
      (dir: string) => `cd ${dir} || cd /tmp; cp task.ts /tmp/x.ts`,
    ],
    [
      'a backup on another host',
      () => `ssh devbox 'cd /a || cd /b; cp task.ts task.ts.bak'`,
    ],
  ] as const,
  ([shape, command]) =>
    test(`allows a backup in a folder the walk does not know when no tracked file can be its source: ${shape}`, () => {
      using dir = new TemporaryFiles().directorySync('shell-guard-untracked-', {
        parent: homedir(),
      });
      writeFileSync(join(dir.path, 'task.ts'), 'export const x = 1;\n');
      assertAllowed(command(dir.path), { cwd: '/' });
    }),
);

// #6392, 2026-11-28: `GIT_INDEX_FILE=<private index> npx nx affected -t test` gave 4 false
// failures: every git process the tests start inherits the variable, also the git init
// repos in their temp folders. A whole gate runs on the normal index; only the one test
// that must read the private index gets it.
const PRIVATE_INDEX_GATE =
  /GIT_INDEX_FILE reaches a whole-suite test run[\s\S]*nx run <project>:test -- <file>/;

test('denies GIT_INDEX_FILE set on, or exported before, an nx affected or run-many test run', () => {
  assertDenied(
    'GIT_INDEX_FILE=$I NX_DAEMON=false npx nx affected -t test --base=release/0.8.206',
    PRIVATE_INDEX_GATE,
  );
  assertDenied(
    'GIT_INDEX_FILE=$D/idx NX_DAEMON=false exec gtimeout -s KILL 5400 npx nx affected -t test --skip-nx-cache',
    PRIVATE_INDEX_GATE,
  );
  assertDenied(
    'export GIT_INDEX_FILE=$S/idx && git read-tree HEAD && npx nx run-many -t lint,test',
    PRIVATE_INDEX_GATE,
  );
  assertDenied(
    'GIT_INDEX_FILE=$I nx affected --target=test',
    PRIVATE_INDEX_GATE,
  );
});

test('allows GIT_INDEX_FILE on one test file, on git commands before a gate, and after it is unset', () => {
  assertAllowed(
    'GIT_INDEX_FILE=$I NX_DAEMON=false npx nx run nx:test -- src/migrations/migrations.test.ts',
  );
  assertAllowed(
    'GIT_INDEX_FILE=$I git add -- a.ts && GIT_INDEX_FILE=$I git commit -m x && npx nx affected -t test',
  );
  assertAllowed(
    'export GIT_INDEX_FILE=$S/idx; git read-tree HEAD; unset GIT_INDEX_FILE; npx nx affected -t test',
  );
  // `export "$n"` may export any name, so env -u leaves GIT_INDEX_FILE surely unset
  // while every other name may be set.
  assertAllowed(
    'export "$n"; GIT_INDEX_FILE=$I env -u GIT_INDEX_FILE nx affected -t test',
  );
  assertAllowed('GIT_INDEX_FILE=$I npx nx affected -t build');
});

// #7492: the pipe and status rules read a call's place in the parse tree: the pipeline
// it heads, the operator after it, and the statements around it, also through a group, a
// function definition, a wrapper or the $( ) of an assignment.
const GATED = /a pipe after a test or build hides its exit status/;
const PIPED_CHANGE = /the pipe hides the exit status of `git push`/;
const CHAINED = /a commit can be refused, and `;` runs the next step anyway/;
const UNGUARDED = /a verification followed by `;` does not stop the commit/;
const FILTER_STATUS = /`\$\?` here is the status of the last filter/;

void test.each(
  [
    [
      'a piped run in a subshell before &&',
      '(nx run a:t | grep x | sort -u) && git push',
      GATED,
    ],
    [
      'a piped run after a function definition',
      'f() { :; } && nx run a:t | tail && git push',
      GATED,
    ],
    [
      'a PIPESTATUS read in a later [[ ]]',
      'nx run a:t | tail && [[ ${PIPESTATUS[0]} -eq 0 ]] && git push',
      null,
    ],
    [
      'pipefail from set -euo',
      'set -euo pipefail; nx run a:t | tail && git push',
      null,
    ],
    [
      'a success claim after a function definition',
      'chmod +x h && f() { :; } && git push | tail && echo pushed',
      PIPED_CHANGE,
    ],
    [
      'a commit in a subshell, then a push',
      '(git commit -m a -- a); git push',
      CHAINED,
    ],
    [
      'a push behind a wrapper after a commit',
      'git commit -m a -- a | tail -1; timeout 60 git push',
      CHAINED,
    ],
    [
      'a commit with -c options after a commit',
      'git commit -m a -- a; git -c user.name=x commit -m b -- b',
      CHAINED,
    ],
    [
      'a verification piped inside a subshell',
      '(cd a && node --test x | grep fail); git commit -m x -- a',
      UNGUARDED,
    ],
    [
      'a verification in the $( ) of an assignment',
      'r=$(nx run a:test | tail); git commit -m x -- a',
      UNGUARDED,
    ],
    [
      'a commit in a subshell after a verification',
      'tsc --noEmit; (git commit -m x -- a)',
      UNGUARDED,
    ],
    [
      'an echo after && before the commit',
      'nx run a:t && echo ok; git commit -m x -- a',
      null,
    ],
    [
      '$? in the condition of an if',
      'nx run a:t | tail; if [ $? -ne 0 ]; then exit 1; fi',
      FILTER_STATUS,
    ],
    ['$? in an assignment', '(nx run a:t | tail); rc=$?', FILTER_STATUS],
    [
      '$? in the body of a later loop',
      'nx run a:t | tail; for i in 1; do echo $?; done',
      null,
    ],
    [
      'a piped run in the $( ) of an assignment before &&',
      'x=$(nx run a:t | tail) && git push',
      GATED,
    ],
    [
      'a piped run in the $( ) of an assignment before a test of it',
      'x=$(nx run a:t | tail) && [[ $x == *ok* ]]',
      GATED,
    ],
    [
      'a piped push in the $( ) of an assignment before a push',
      'x=$(git push | tail) && git push',
      PIPED_CHANGE,
    ],
    [
      'a piped run in the $( ) of an earlier assignment, the last substitution',
      'a=$(nx run a:t | tail) b=1 && git push',
      GATED,
    ],
    [
      'a piped run in a double-quoted $( ) of an assignment',
      'x="$(nx run a:t | tail)" && git push',
      GATED,
    ],
    [
      'a piped run in a $( ) before a later substitution',
      'a=$(nx run a:t | tail) b=$(echo ok) && git push',
      null,
    ],
    [
      'a run with no pipe in the $( ) of an assignment',
      'x=$(nx run a:t) && git push',
      null,
    ],
    [
      'a piped status in the $( ) of an assignment before ;',
      'x=$(git status | head); echo ok',
      null,
    ],
    [
      'a piped run in the $( ) of an assignment before ||',
      'x=$(nx run a:t | tail) || git push',
      null,
    ],
    [
      'a piped run in the $( ) of an export',
      'export X=$(nx run a:t | tail) && git push',
      null,
    ],
    [
      'a pipe in the $( ) of an operand',
      'npx eslint $(echo $F | grep ts) > log; echo $?',
      null,
    ],
    [
      'GIT_INDEX_FILE exported before a group',
      'export GIT_INDEX_FILE=$S/i; { npx nx affected -t test; }',
      PRIVATE_INDEX_GATE,
    ],
    [
      'GIT_INDEX_FILE given by env',
      'env GIT_INDEX_FILE="$I" npx nx run-many -t test',
      PRIVATE_INDEX_GATE,
    ],
    // The shell may make several words of an unquoted $I, so npx may not be the program.
    [
      'GIT_INDEX_FILE given by env, unquoted',
      'env GIT_INDEX_FILE=$I npx nx run-many -t test',
      /cannot tell which command this runs \(a wrapper option it does not know, or a value that is not quoted/,
    ],
    [
      'GIT_INDEX_FILE unset in the same && list',
      'export GIT_INDEX_FILE=$S/i && unset GIT_INDEX_FILE && nx affected -t test',
      null,
    ],
  ] as const,
  ([shape, command, expected]) =>
    test(`${expected ? 'denies' : 'allows'} by the place in the parse tree: ${shape}`, () => {
      if (expected) assertDenied(command, expected);
      else assertAllowed(command);
    }),
);

// #5874, 2026-12-07: agents read the close-out check through a filter in 227 of 227 runs, so a
// duty line could be cut before they read it. Ezz chose that its stdout reaches the terminal
// only: no pipe, no file, no capture.
const CLOSE_CHECK = '/opt/plugin/skills/housekeeping/scripts/close-check.mjs';
const CLOSE_CHECK_FILTERED =
  /close-check prints every duty: read it whole\. Run it without a pipe, redirect or capture; the default prints the open lines and a count per section, and --all lists every line\./;

void test.each(
  [
    ['a pipe into head', `node ${CLOSE_CHECK} | head`],
    ['a pipe into grep', `node ${CLOSE_CHECK} | grep OPEN`],
    ['a pipe into tail', `node ${CLOSE_CHECK} 2>&1 | tail -40`],
    ['a redirect to a file', `node ${CLOSE_CHECK} > out.txt`],
    ['an append to a file', `node ${CLOSE_CHECK} --all >> out.txt 2>&1`],
    ['stdout and stderr to a file', `node ${CLOSE_CHECK} &> out.txt`],
    ['stdout by number to a file', `node ${CLOSE_CHECK} 1>out.txt`],
    ['stderr joined, then cut', `node ${CLOSE_CHECK} 2>&1 | cut -c1-200`],
    ['a |& pipe', `node ${CLOSE_CHECK} |& head`],
    ['a pipe inside $( )', `out=$(node ${CLOSE_CHECK} | grep OPEN)`],
    ['a subshell piped', `(cd repo && node ${CLOSE_CHECK}) | head`],
    [
      'a subshell piped, the run not its last command',
      `(node ${CLOSE_CHECK}; echo x) | head`,
    ],
    ['a capture in $( )', `out=$(node ${CLOSE_CHECK}); echo "$out"`],
    ['a quoted capture in $( )', `out="$(node ${CLOSE_CHECK} 2>&1)"`],
    ['a capture in backticks', `out=\`node ${CLOSE_CHECK}\`; echo "$out"`],
    ['the script run directly', `${CLOSE_CHECK} | tail -5`],
    ['a timeout wrapper', `gtimeout 120 node ${CLOSE_CHECK} | head`],
    [
      'a perl alarm wrapper',
      `perl -e 'alarm 120; exec @ARGV' node ${CLOSE_CHECK} 2>&1 | tail -40`,
    ],
    [
      'a relative path after cd',
      'cd skills/housekeeping && node scripts/close-check.mjs 2>&1 | grep OPEN',
    ],
    [
      'a quoted path after an earlier step',
      `cd repo && node "/opt/my plugin/skills/housekeeping/scripts/close-check.mjs" | head`,
    ],
    ['a brace group piped', `{ node ${CLOSE_CHECK}; } | head`],
    [
      'a brace group piped, the run not its last command',
      `{ node ${CLOSE_CHECK}; echo x; } 2>&1 | tail -40`,
    ],
    ['a brace group to a file', `{ node ${CLOSE_CHECK}; } > out.txt`],
  ] as const,
  ([shape, command]) =>
    test(`denies a close-check run whose stdout goes into a filter: ${shape}`, () => {
      assertDenied(command, CLOSE_CHECK_FILTERED);
    }),
);

test('denies a filtered close-check run that a relative path names from the folder the session runs in', () => {
  assertDenied('node scripts/close-check.mjs | tail -5', CLOSE_CHECK_FILTERED, {
    cwd: '/repo/skills/housekeeping',
  });
  assertAllowed('node scripts/close-check.mjs | tail -5', {
    cwd: '/repo/tools',
  });
});
void test.each(
  [
    ['the plain run', `node ${CLOSE_CHECK}`],
    ['stderr joined into stdout', `node ${CLOSE_CHECK} 2>&1`],
    ['stderr alone to a file', `node ${CLOSE_CHECK} 2>err.txt`],
    ['stdout copied onto stderr', `node ${CLOSE_CHECK} >&2`],
    ['an argument', `node ${CLOSE_CHECK} --all`],
    ['an assignment before it', `ENV=1 node ${CLOSE_CHECK}`],
    ['a command after ;', `node ${CLOSE_CHECK}; echo done`],
    [
      'a piped command after &&',
      `node ${CLOSE_CHECK} 2>&1 && git log --oneline | head -3`,
    ],
    ['a fallback after ||', `node ${CLOSE_CHECK} || echo failed`],
    [
      'another script piped before it',
      `node scripts/records-check.mjs | tail -3; node ${CLOSE_CHECK}`,
    ],
    ['a backtick capture before it', `day=\`date +%F\`; node ${CLOSE_CHECK}`],
    [
      'a lone backtick in quoted text before it',
      `echo 'one \` here'; node ${CLOSE_CHECK}`,
    ],
    ['a read of its source', `grep -n OPEN ${CLOSE_CHECK} | head`],
    [
      'its tests',
      'node --test skills/housekeeping/scripts/close-check.test.mjs | tail -5',
    ],
    [
      'a script of that name outside housekeeping',
      'node tools/close-check.mjs | head',
    ],
    ['its name in quoted text', `echo "run node ${CLOSE_CHECK}" | head`],
    ['a brace group', `{ node ${CLOSE_CHECK}; }`],
    ['a brace group with stderr joined', `{ node ${CLOSE_CHECK}; } 2>&1`],
    [
      'a piped command after a brace group',
      `{ node ${CLOSE_CHECK}; }; echo done | head`,
    ],
  ] as const,
  ([shape, command]) =>
    test(`allows a close-check run read whole: ${shape}`, () => {
      // Outside an Nx workspace, where node --test of a project's tests is refused (#9843).
      assertAllowed(command, { cwd: '/' });
    }),
);

// #7492: the check reads the parse tree, so a filter counts wherever the tree puts it: after a
// nested shell, an if or a loop, around a <( ), on a shell that reads the run from stdin, and
// a path counts when a variable holds it.
void test.each(
  [
    ['a nested shell piped', `bash -c 'node ${CLOSE_CHECK}' | head`],
    [
      'a piped shell that runs a heredoc',
      `bash <<'EOF' | head\nnode ${CLOSE_CHECK}\nEOF`,
    ],
    ['a script piped into a shell', `echo 'node ${CLOSE_CHECK} | head' | bash`],
    ['a process substitution', `diff <(node ${CLOSE_CHECK}) old.txt`],
    ['an if clause piped', `if true; then node ${CLOSE_CHECK}; fi | head`],
    [
      'a loop sent to a file',
      `for i in 1 2; do node ${CLOSE_CHECK}; done > out.txt`,
    ],
    ['a path held in a variable', `S=${CLOSE_CHECK}; node $S | head`],
    [
      'the script run by a perl alarm',
      `perl -e 'alarm 60; exec @ARGV' ${CLOSE_CHECK} | head`,
    ],
  ] as const,
  ([shape, command]) =>
    test(`denies a close-check run whose stdout the parse tree sends into a filter: ${shape}`, () => {
      assertDenied(command, CLOSE_CHECK_FILTERED);
    }),
);

// #7489: a shell that a command starts with -c runs its string as commands, so each check
// reads the string too, and a refusal there keeps its own text.
const singleQuoted = (inner: string) => `'${inner.replaceAll("'", "'\\''")}'`;
const doubleQuoted = (inner: string) =>
  `"${inner.replace(/[\\"$`]/g, '\\$&')}"`;
// The refusal without the command that the hook appends to it.
const refusal = (command: string) =>
  decide(command)?.replace(` Command: ${command}`, '') ?? null;
const NESTED_SHELLS = [
  ['bash -c', (inner: string) => `bash -c ${singleQuoted(inner)}`],
  ['zsh -c', (inner: string) => `zsh -c ${doubleQuoted(inner)}`],
  ['sh -c', (inner: string) => `sh -c ${singleQuoted(inner)}`],
] as const;
const REFUSED_IN_EVERY_SHELL = [
  ['close-check through a filter', `node ${CLOSE_CHECK} | head`],
  ['sed -i', "sed -i 's/a/b/' README.md"],
  ['a kill by pattern', 'kill $(pgrep -f vitest)'],
  ['npm link of a package', 'npm link @zukhruf/fs'],
  [
    'a pgrep -f wait on its own text',
    'while pgrep -f "git push origin main" >/dev/null; do sleep 5; done',
  ],
  [
    'a Bash loop polling npm for a zukhruf release',
    'until npm view @zukhruf/fs version | grep -q 0.9.0; do sleep 30; done',
  ],
  ['an && step after a piped test run', 'nx run a:test | tail -3 && echo ok'],
] as const;

void test.each(
  REFUSED_IN_EVERY_SHELL.flatMap(([family, plain]) =>
    NESTED_SHELLS.map(
      ([shell, wrap]) => [family, shell, plain, wrap(plain)] as const,
    ),
  ),
  ([family, shell, plain, nested]) =>
    test(`denies a command inside ${shell} with the refusal it gets outside: ${family}`, () => {
      const reason = refusal(plain);
      assert.notEqual(reason, null, `expected deny for: ${plain}`);
      assert.equal(refusal(nested), reason, nested);
    }),
);

void test.each(
  [
    ['a wrapper', `gtimeout 60 bash -c 'sed -i "s/a/b/" f'`],
    ['a path and an option cluster', `/bin/bash -lc 'sed -i "s/a/b/" f'`],
    ['set options', `env A=1 bash -euo pipefail -c 'sed -i "s/a/b/" f'`],
    ['a nested -c inside it', `bash -c "zsh -c 'sed -i s/a/b/ f'"`],
    ['an escaped single quote', "bash -c 'sed -i '\\''s/a/b/'\\'' f'"],
  ] as const,
  ([shape, command]) =>
    test(`denies a refused command in a nested shell started with ${shape}`, () => {
      assertDenied(command, new RegExp(RegExp.escape(SED_IN_PLACE)));
    }),
);

// The walk does not know the value of "$folder", so a nested shell started after `cd
// "$folder"` runs in a folder it does not know, where it cannot read the relative path (#9052).
test('reads a nested command string in the folder the nested shell starts in, and refuses it in a folder the walk does not know', () => {
  const run = `bash -c 'node scripts/close-check.mjs | head'`;
  assertDenied(`cd /repo/skills/housekeeping && ${run}`, CLOSE_CHECK_FILTERED, {
    cwd: '/repo/tools',
  });
  assertAllowed(run, { cwd: '/repo/tools' });
  assertDenied(
    `cd "$folder" && ${run}`,
    UNKNOWN_FOLDER(
      'scripts/close-check.mjs',
      'node scripts/close-check.mjs | head',
    ),
    { cwd: '/repo/tools' },
  );
});

// #9052: after `cd A || cd B` the folder is one of two, and the guard cannot tell which, so a
// relative path that only the folder resolves to the close-out check is refused with a way
// to name one folder.
const ONE_OF_TWO = 'cd /a/housekeeping 2>/dev/null || cd /b/housekeeping';

void test.each(
  [
    ['the node script', 'node scripts/close-check.mjs 2>&1 | tail -60'],
    ['the script run directly', 'scripts/close-check.mjs | head'],
    ['a nested shell', `bash -c 'node scripts/close-check.mjs | head'`],
  ] as const,
  ([shape, run]) =>
    test(`refuses a filtered close-check run that a relative path names after one of two cds, and asks for one folder: ${shape}`, () => {
      const inner = run.startsWith('bash')
        ? 'node scripts/close-check.mjs | head'
        : run;
      assertDenied(
        `${ONE_OF_TWO}; ${run}`,
        UNKNOWN_FOLDER('scripts/close-check.mjs', inner),
        { cwd: '/repo/tools' },
      );
    }),
);

void test.each(
  [
    ['an absolute path', `node ${CLOSE_CHECK} | head`, CLOSE_CHECK_FILTERED],
    [
      'a path that names housekeeping',
      'node skills/housekeeping/scripts/close-check.mjs | head',
      CLOSE_CHECK_FILTERED,
    ],
    ['an absolute path outside housekeeping', 'node /x/close-check.mjs | head'],
    ['a run read whole', 'node scripts/close-check.mjs'],
    ['a script of another name', 'node scripts/records-check.mjs | tail -3'],
    [
      'a script path whose value the walk does not know',
      'node "$D/close-check.mjs" | head',
    ],
  ] as const,
  ([shape, run, refusal]) =>
    test(`decides a close-check run after one of two cds as in a known folder: ${shape}`, () => {
      const command = `${ONE_OF_TWO}; ${run}`;
      if (refusal) assertDenied(command, refusal, { cwd: '/repo/tools' });
      else assertAllowed(command, { cwd: '/repo/tools' });
    }),
);

// An absolute path is refused in any folder, so `cd X || exit` would not help: the refusal
// after an untested cd names no cd.
test('refuses a filtered close-check run by its absolute path after an untested cd, with no cd hint', () => {
  const command = `cd /repo/skills/housekeeping; node ${CLOSE_CHECK} | head`;
  assertDenied(
    command,
    new RegExp(
      `${CLOSE_CHECK_FILTERED.source} Command: ${RegExp.escape(command)}$`,
    ),
    { cwd: '/repo/tools' },
  );
});

// The checks read the parse tree, so text the parser cannot read is refused, also when it is
// a nested script; a heredoc that is data and a zsh -c in zsh syntax stay readable. The
// refusal names where the parser stopped, or says the text is zsh syntax.
void test.each(
  [
    [
      'an unclosed substitution',
      'echo $(date',
      unreadable('line 1:6: reached EOF without matching `$(` with `)`'),
    ],
    [
      'a brace group closed without ;, which bash cannot parse but zsh can',
      `{ node ${CLOSE_CHECK} } | head`,
      ZSH_SYNTAX,
    ],
    [
      'zsh parameter flags in bash',
      'for f in ${(f)"$(ls)"}; do echo $f; done',
      ZSH_SYNTAX,
    ],
    [
      'zsh word splitting in bash',
      'for f in ${=P}; do echo $f; done',
      ZSH_SYNTAX,
    ],
    [
      'a bash -c script with an open quote',
      `bash -c 'echo "open'`,
      unreadable('line 1:6: reached EOF without closing quote `"`'),
    ],
    [
      'a heredoc fed to bash that does not parse',
      "bash <<'EOF'\necho $(\nEOF",
      unreadable('line 1:6: reached EOF without matching `$(` with `)`'),
    ],
    // The parser's wire decoder recurses once per level and overflows the stack.
    [
      'a filtered close-check inside 2,000 nested subshells',
      `${'( '.repeat(2000)}node ${CLOSE_CHECK} | head${' )'.repeat(2000)}`,
      unreadable('RangeError: Maximum call stack size exceeded'),
    ],
  ] as const,
  ([shape, command, reason]) =>
    test(`refuses a command the guard cannot read: ${shape}`, () => {
      assert.equal(refusal(command), reason);
    }),
);

// #8665: a script the walk does not read may run anything, so no check could pass it.
void test.each(
  [
    [
      'an eval of a variable',
      'eval "$x"',
      `Blocked: the shell guard cannot read a script this command runs (its text depends on a value the guard cannot know): eval "$x"; write the command out.`,
    ],
    [
      'a git push nested 5 shells deep',
      Array.from({ length: 5 }).reduce<string>(
        (script) => `bash -c ${singleQuoted(script)}`,
        'git push',
      ),
      `Blocked: the shell guard cannot read a script this command runs (it is nested more than 4 shells deep): bash -c 'git push'; write the command out.`,
    ],
    // #8706: the outer shell fills in a -c string and an unquoted heredoc before the
    // nested shell reads them, and a wrapper option outside its table hides the program.
    [
      'a -c string with an unknown value',
      'bash -c "git $x"',
      `Blocked: the shell guard cannot read a script this command runs (its text depends on a value the guard cannot know): bash -c "git $x"; write the command out.`,
    ],
    [
      'an unquoted heredoc to bash with an unknown value',
      'bash <<EOF\ngit $x\nEOF',
      `Blocked: the shell guard cannot read a script this command runs (its text depends on a value the guard cannot know): bash <<EOF\ngit $x\nEOF; write the command out.`,
    ],
    [
      'a wrapper option the guard does not know',
      'nice --bogus git push',
      `Blocked: the shell guard cannot tell which command this runs (a wrapper option it does not know, or a value that is not quoted or may be an option): nice --bogus git push; drop the option; quote the value (env A="$x" ls), with -- before it where the wrapper still reads options (timeout -- "$T" ls); or write the command out.`,
    ],
    // #8726: ssh, watch and a runner's shell mode, a shell's stdin, trap's action and the
    // program word fail closed.
    [
      "a value ssh's command does not know",
      'ssh h "git $x"',
      `Blocked: the shell guard cannot read a script this command runs (its text depends on a value the guard cannot know): ssh h "git $x"; write the command out.`,
    ],
    [
      'npx -c of a script it does not know',
      'npx -c "$x"',
      `Blocked: the shell guard cannot read a script this command runs (its text depends on a value the guard cannot know): npx -c "$x"; write the command out.`,
    ],
    [
      'a program output piped into bash',
      'curl https://x | bash',
      `Blocked: the shell guard cannot read a script this command runs (its text depends on a value the guard cannot know): curl https://x | bash; write the command out.`,
    ],
    [
      'a file fed to ssh with <',
      'ssh h < s.sh',
      `Blocked: the shell guard cannot read a script this command runs (its text depends on a value the guard cannot know): ssh h < s.sh; write the command out.`,
    ],
    [
      'a trap action it does not know',
      'trap "$x" EXIT',
      `Blocked: the shell guard cannot read a script this command runs (its text depends on a value the guard cannot know): trap "$x" EXIT; write the command out.`,
    ],
    [
      'a brace expansion in the program word',
      '{rm,-rf,/tmp/x}',
      `Blocked: the shell guard cannot tell which program this runs (brace expansion, a glob or a split by an IFS the command sets could change its name): {rm,-rf,/tmp/x}; write the program name out.`,
    ],
    // #6301: @zukhruf/shell gives a program word it cannot resolve as a command of its own.
    [
      'a variable the command does not assign in the program word',
      '$y push',
      `Blocked: the shell guard cannot tell which program this runs (its name comes from a value the guard cannot know): $y push; write the program name out.`,
    ],
    // #9275: the walk does not read the language of csh, tcsh and the other shells outside
    // bash, posix and zsh (ksh and mksh too since 0.8.665), so the script such a shell runs
    // may run anything.
    [
      'a csh -c string',
      "csh -c 'git push'",
      `Blocked: the shell guard cannot read a script this command runs (csh is a shell whose language it does not read): csh -c 'git push'; write the command out.`,
    ],
    [
      'a tcsh -c string',
      "tcsh -c 'rm -rf x'",
      `Blocked: the shell guard cannot read a script this command runs (tcsh is a shell whose language it does not read): tcsh -c 'rm -rf x'; write the command out.`,
    ],
  ] as const,
  ([shape, command, reason]) =>
    test(`refuses a script the walk does not read: ${shape}`, async () => {
      assert.equal(
        await shellTrap({
          command,
          tool: 'Bash',
          cwd: process.cwd(),
          dialect: 'bash',
        }),
        reason,
      );
    }),
);

void test.each(
  [
    [
      'zsh parameter flags in a zsh -c',
      `zsh -c 'for f in \${(f)"$(ls)"}; do echo $f; done'`,
    ],
    ['a heredoc of data that is no shell', "cat <<'EOF'\necho $(\nEOF"],
    ['a quoted string that holds broken shell', `echo 'echo $(date'`],
    // #8726: the common shapes of a script fed to a shell stay allowed.
    [
      'a literal heredoc that cat pipes into bash',
      "cat <<'EOF' | bash\nls\nEOF",
    ],
    ['a literal echo piped into bash', 'echo ls | bash'],
    ['an ssh command of literal words', 'ssh h ls'],
    ['an ssh command that is one quoted script', 'ssh h "cd /x && ls"'],
    ["a trap's action, walked as any command", "trap 'rm -f /tmp/x' EXIT"],
    ['watch of literal words', 'watch -n 5 npm test'],
    // #9275: bash is a shell the walk reads.
    ['a bash -c string', "bash -c 'git status'"],
  ] as const,
  ([shape, command]) =>
    test(`reads ${shape}`, () => {
      assertAllowed(command);
    }),
);

// A modifier, `status` and PIPESTATUS are traps of zsh: the agent's bash, a bash -c and an sh -c
// read them as written. POSIX sh has no arrays, so `${PIPESTATUS[0]}` in an sh -c does not parse.
void test.each(
  [
    ['a modifier after a variable', 'echo $p:lint', null],
    ['an assignment to status', 'status=1', null],
    [
      'PIPESTATUS',
      'a | b; echo ${PIPESTATUS[0]}',
      unreadable(
        'line 1:25: arrays are a bash/mksh/zsh feature; tried parsing as posix',
      ),
    ],
  ] as const,
  ([trap, plain, inSh]) =>
    test(`denies ${trap} inside zsh -c only`, async () => {
      const reason = await inZsh(plain);
      assert.notEqual(reason, null, `expected deny in zsh for: ${plain}`);
      assert.equal(refusal(`zsh -c ${singleQuoted(plain)}`), reason);
      assertAllowed(plain);
      assertAllowed(`bash -c ${singleQuoted(plain)}`);
      assert.equal(refusal(`sh -c ${singleQuoted(plain)}`), inSh);
    }),
);

void test.each(
  [
    ['a plain pipe', `bash -c 'ls -la | head'`],
    ['a portable sed', `bash -c 'sed -i.bak "s/a/b/" f && rm f.bak'`],
    ['close-check read whole', `bash -c 'node ${CLOSE_CHECK}'`],
    ['a bare glob qualifier, which zsh -c reads', `zsh -c 'ls *(.)'`],
    [
      'a piped test run under -o pipefail',
      `bash -o pipefail -c 'nx run a:test | tail -3 && echo ok'`,
    ],
    ['a shell on another host', `ssh host bash -c 'sed -i s/a/b/ f'`],
    ['a script, not a string', `bash script.sh -c 'sed -i s/a/b/ f'`],
    ['a nested shell in quoted text', `echo "bash -c 'sed -i s/a/b/ f'"`],
  ] as const,
  ([shape, command]) =>
    test(`allows an allowed command in a nested shell: ${shape}`, () => {
      assertAllowed(command);
    }),
);

test('holds a Monitor nested shell to the checks of every shell, not the pipe checks of Bash', () => {
  assertDenied(`bash -c 'node ${CLOSE_CHECK} | head'`, CLOSE_CHECK_FILTERED, {
    tool: 'Monitor',
  });
  assertAllowed(`bash -c 'nx run a:test | tail -3 && echo ok'`, {
    tool: 'Monitor',
  });
});

// Ezz 2026-12-07: the Bash tool runs bash (CLAUDE_CODE_SHELL). Each shell keeps a pipeline's
// exit codes in its own array and reads the other's as empty, and the zsh traps hold only in
// zsh. A nested shell keeps its own dialect whatever the agent's shell is.
const PIPESTATUS_IN_ZSH = /PIPESTATUS is bash; in zsh it is always empty/;
const PIPESTATUS_IN_BASH =
  /pipestatus is zsh; in bash it is always empty[\s\S]*\$\{PIPESTATUS\[0\]\}[\s\S]*set -o pipefail/;
const zshTeaches = new RegExp(RegExp.escape('Write `${pipestatus[1]}`'));
const bashTeaches = new RegExp(RegExp.escape('Write `${PIPESTATUS[0]}`'));
const DIALECT_ROWS: [string, string, RegExp | null, RegExp | null][] = [
  // [case, command, under bash, under zsh]
  ['PIPESTATUS', 'a | b; echo ${PIPESTATUS[0]}', null, PIPESTATUS_IN_ZSH],
  [
    'pipestatus braced',
    'a | b; echo ${pipestatus[1]}',
    PIPESTATUS_IN_BASH,
    null,
  ],
  [
    'pipestatus unbraced',
    'a | b; test $pipestatus[1] = 0',
    PIPESTATUS_IN_BASH,
    null,
  ],
  ['pipestatus count', 'a | b; echo ${#pipestatus}', PIPESTATUS_IN_BASH, null],
  [
    'pipestatus in an unquoted heredoc',
    'cat > f.sh <<EOF\necho ${pipestatus[1]}\nEOF',
    PIPESTATUS_IN_BASH,
    null,
  ],
  [
    'pipestatus in a quoted heredoc',
    "cat > f.zsh <<'EOF'\necho ${pipestatus[1]}\nEOF",
    null,
    null,
  ],
  ['pipestatus in single quotes', "echo '${pipestatus[1]}'", null, null],
  ['pipestatus as text', 'grep pipestatus file', null, null],
  ['a modifier after a variable', 'nx run $p:lint', null, /`:l` modifier/],
  [
    'an assignment to status',
    'status=$(curl -s x)',
    null,
    /zsh keeps `status`/,
  ],
  ['an assignment to path', 'path=src/a.ts', null, /zsh ties `path`/],
  ['a bare glob qualifier', 'ls dir/*(N)', null, /is not a glob qualifier/],
  [
    'pipestatus in a nested zsh',
    "zsh -c 'a | b; echo ${pipestatus[1]}'",
    null,
    null,
  ],
  [
    'pipestatus in a nested bash',
    "bash -c 'a | b; echo ${pipestatus[1]}'",
    PIPESTATUS_IN_BASH,
    PIPESTATUS_IN_BASH,
  ],
  [
    'PIPESTATUS in a nested bash',
    "bash -c 'a | b; echo ${PIPESTATUS[0]}'",
    null,
    null,
  ],
  [
    'PIPESTATUS in a nested zsh',
    "zsh -c 'a | b; echo ${PIPESTATUS[0]}'",
    PIPESTATUS_IN_ZSH,
    PIPESTATUS_IN_ZSH,
  ],
  [
    '$? after a piped run',
    'npx nx run a:t | tail -3; echo $?',
    bashTeaches,
    zshTeaches,
  ],
  [
    '$? after a piped run in a nested bash',
    "bash -c 'npx nx run a:t | tail -3; echo $?'",
    bashTeaches,
    bashTeaches,
  ],
  [
    '$? after a piped run in a nested zsh',
    "zsh -c 'npx nx run a:t | tail -3; echo $?'",
    zshTeaches,
    zshTeaches,
  ],
  [
    '$? after a piped run in a nested sh, which has no pipeline array',
    "sh -c 'npx nx run a:t | tail -3; echo $?'",
    /status of the last filter, not of the run\. Redirect the run to a file\.$/,
    /status of the last filter, not of the run\. Redirect the run to a file\.$/,
  ],
];

void test.each(
  DIALECT_ROWS.flatMap(([name, command, bash, zsh]) => [
    [name, command, 'bash', bash] as const,
    [name, command, 'zsh', zsh] as const,
  ]),
  ([name, command, dialect, expected]: readonly [
    string,
    string,
    Dialect,
    RegExp | null,
  ]) =>
    test(`${expected ? 'denies' : 'allows'} ${name} when the agent's shell is ${dialect}`, async () => {
      const reason = await shellTrap({
        command,
        tool: 'Bash',
        cwd: process.cwd(),
        dialect,
      });

      if (expected) assert.match(reason ?? '', expected, command);
      else assert.equal(reason, null, command);
    }),
);

// #7492: the zsh spelling checks read the parse tree of each script a shell runs: a heredoc,
// here-string or piped text fed to a shell, as well as a -c string, each in its own language;
// an expansion wherever the tree holds it, also in arithmetic; and only the names a shell
// assigns.
void test.each(
  [
    [
      'a modifier in a heredoc fed to zsh',
      `zsh <<'EOF'\nnx run $p:lint\nEOF`,
      /`:l` modifier/,
    ],
    [
      'pipestatus in a script piped into bash',
      `echo 'a | b; echo \${pipestatus[1]}' | bash`,
      PIPESTATUS_IN_BASH,
    ],
    [
      'PIPESTATUS in a here-string fed to zsh',
      `zsh <<< 'a | b; echo \${PIPESTATUS[0]}'`,
      PIPESTATUS_IN_ZSH,
    ],
    [
      'a backtick in double quotes in a heredoc fed to bash',
      `bash <<'EOF'\necho "run ${BT}ls${BT}"\nEOF`,
      /inside double quotes zsh runs each/,
    ],
    [
      'pipestatus in arithmetic',
      'a | b; echo $(( pipestatus[1] ))',
      PIPESTATUS_IN_BASH,
    ],
    [
      'a quoted name that read fills in zsh',
      `zsh -c 'read -r "status" < f; echo $status'`,
      /zsh keeps `status`/,
    ],
    [
      'git status in a command substitution a local in zsh holds',
      `zsh -c 'local st=$(git status --short); echo $st'`,
      null,
    ],
    [
      'a modifier in a heredoc fed to bash',
      `bash <<'EOF'\nnx run $p:lint\nEOF`,
      null,
    ],
  ] as const,
  ([shape, command, expected]) =>
    test(`${expected ? 'denies' : 'allows'} zsh spelling by the parse tree: ${shape}`, () => {
      if (expected) assertDenied(command, expected);
      else assertAllowed(command);
    }),
);

// #9843: an Nx workspace whose project graph, as Nx writes it to .nx/workspace-data, holds
// `web` (apps/web) with a test target and `docs` (apps/docs) with none.
function nxWorkspace(folder: string) {
  writeFileSync(join(folder, 'nx.json'), '{}');
  mkdirSync(join(folder, '.nx/workspace-data'), { recursive: true });
  writeFileSync(
    join(folder, '.nx/workspace-data/project-graph.json'),
    JSON.stringify({
      nodes: {
        root: { data: { root: '.', targets: { test: {} } } },
        web: { data: { root: 'apps/web', targets: { test: {}, build: {} } } },
        docs: { data: { root: 'apps/docs', targets: { build: {} } } },
      },
    }),
  );
}

const BARE_NODE_TEST = /this node --test runs the tests of the Nx project web/;

void test.each(
  [
    [
      'a test file from the workspace root',
      'node --test apps/web/src/a.test.ts',
      '',
      'npx nx run web:test -- src/a.test.ts',
    ],
    [
      'a test file from the project folder, with flags around --test',
      'node --no-warnings --test --test-reporter spec src/a.test.ts',
      'apps/web',
      'npx nx run web:test -- src/a.test.ts',
    ],
    [
      'a filter, behind env assignments and timeout',
      `NODE_ENV=test timeout 60 node --test --test-name-pattern "two words" src/a.test.ts`,
      'apps/web',
      `npx nx run web:test -- src/a.test.ts --test-name-pattern "two words"`,
    ],
    [
      'after cd &&',
      'cd apps/web && node --test src/a.test.ts',
      '',
      'npx nx run web:test -- src/a.test.ts',
    ],
    [
      'after an untested cd',
      'cd apps/web; node --test src/a.test.ts',
      '',
      'npx nx run web:test -- src/a.test.ts',
    ],
    [
      'after an absolute cd, then a relative one',
      `cd {root} && node fix.mjs\ncd apps/web && gtimeout -k 30 200 node --test --test-name-pattern='a|b' src/a.test.ts 2>&1 | head -120`,
      '/',
      `npx nx run web:test -- src/a.test.ts --test-name-pattern='a|b'`,
    ],
    [
      'after a cd into one folder, then an absolute cd into the project',
      `cd /tmp/scratch; python3 fix.py\ncd {root}/apps/web\nfor i in 1 2 3; do node --test --test-reporter=tap src/a.test.ts | grep '^not ok'; done`,
      '/',
      'npx nx run web:test -- src/a.test.ts',
    ],
    [
      'after three untested cds',
      'cd apps; cd web; cd src; node --test a.test.ts',
      '',
      'npx nx run web:test -- src/a.test.ts',
    ],
    [
      'with no file, in the project folder',
      'node --test',
      'apps/web/src',
      'npx nx run web:test -- src',
    ],
    [
      'a glob, kept for the target',
      `node --test 'apps/web/src/**/*.test.ts'`,
      '',
      `npx nx run web:test -- 'src/**/*.test.ts'`,
    ],
    [
      'an absolute path from outside the workspace',
      'node --test {root}/apps/web/a.test.ts',
      '/',
      'npx nx run web:test -- a.test.ts',
    ],
    [
      'in a nested shell',
      `bash -c 'node --test apps/web/a.test.ts'`,
      '',
      'npx nx run web:test -- a.test.ts',
    ],
  ] as const,
  ([shape, command, at, fix]) =>
    test(`denies a bare node --test of an Nx project's tests: ${shape}`, () => {
      using folder = new TemporaryFiles().directorySync('nx-');
      nxWorkspace(folder.path);
      const cwd = at === '/' ? '/' : join(folder.path, at);
      const refusal = decide(command.replace('{root}', folder.path), { cwd });
      assert.match(refusal ?? '', BARE_NODE_TEST);
      assert.ok(refusal?.includes(`\`${fix}\``), refusal ?? 'allowed');
    }),
);

void test.each(
  [
    ['a project with no test target', 'node --test apps/docs/a.test.ts'],
    ['a file in no project of the workspace', 'node --test scripts/a.test.ts'],
    [
      'a probe in a folder outside the workspace',
      'node --test /tmp/probe/a.test.ts',
    ],
    [
      'node running a script, with --test as its argument',
      'node apps/web/run.js --test src/a.test.ts',
    ],
    ['node --test inside quoted text', `echo "node --test apps/web/a.test.ts"`],
    [
      'node --test in a grep pattern',
      `ps -eo args | grep -E 'node --test apps/web'`,
    ],
    [
      'node --test in a heredoc',
      `cat > /tmp/r.md <<'EOF'\n| node --test apps/web/a.test.ts | 0 |\nEOF`,
    ],
    ['the target itself', 'npx nx run web:test -- src/a.test.ts'],
    ['on another machine', `ssh host 'node --test apps/web/a.test.ts'`],
    [
      'after untested cds that start from a folder the walk cannot know',
      'cd "$UNSET_FOLDER"; cd apps/web && node --test src/a.test.ts',
    ],
    [
      'after a cd in a subshell, which moves no later folder',
      'cd /tmp/scratch; (cd apps/web); node --test src/a.test.ts',
    ],
    [
      'after a cd that runs only when another fails',
      'cd /tmp/scratch; true || cd apps/web; node --test src/a.test.ts',
    ],
  ] as const,
  ([shape, command]) =>
    test(`allows a node --test that runs no Nx project's tests bare: ${shape}`, () => {
      using folder = new TemporaryFiles().directorySync('nx-');
      nxWorkspace(folder.path);
      assertAllowed(command, { cwd: folder.path });
    }),
);

test('denies node --test in a workspace whose project graph has no nodes, and names the graph file', () => {
  using folder = new TemporaryFiles().directorySync('nx-');
  nxWorkspace(folder.path);
  const graph = join(folder.path, '.nx/workspace-data/project-graph.json');
  writeFileSync(graph, '{}');
  const refusal = decide('node --test apps/web/a.test.ts', {
    cwd: folder.path,
  });
  assert.ok(
    refusal?.includes(`the Nx project graph ${graph} has no \`nodes\``),
    refusal ?? 'allowed',
  );
});

test('denies node --test in a workspace whose project graph has a node with a root that is not text, and names the node and the graph file', () => {
  using folder = new TemporaryFiles().directorySync('nx-');
  nxWorkspace(folder.path);
  const graph = join(folder.path, '.nx/workspace-data/project-graph.json');
  writeFileSync(
    graph,
    JSON.stringify({
      nodes: { web: { data: { root: 5, targets: { test: {} } } } },
    }),
  );
  const refusal = decide('node --test 5/a.test.ts', { cwd: folder.path });
  assert.ok(
    refusal?.includes(
      `the \`root\` of the node web in the Nx project graph ${graph} is not text`,
    ),
    refusal ?? 'allowed',
  );
});

test('allows node --test in a repo with no nx.json, and in a workspace whose graph Nx has not written', () => {
  using plain = new TemporaryFiles().directorySync('plain-');
  mkdirSync(join(plain.path, 'apps/web'), { recursive: true });
  writeFileSync(join(plain.path, 'apps/web/project.json'), '{}');
  assertAllowed('node --test apps/web/a.test.ts', { cwd: plain.path });
  writeFileSync(join(plain.path, 'nx.json'), '{}');
  assertAllowed('node --test apps/web/a.test.ts', { cwd: plain.path });
});
