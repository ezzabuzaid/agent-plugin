// Black-box tests of records-check.mjs: each test runs the script as a child process, as the skill runs it.
//
// Seams. git is real: each test makes a throwaway repo and commits a real delete or rename (one test puts a git built
// without Perl-compatible regexes in its place, the real one for every call but -P). The session ledger is a
// record that git's hooks (agent-plugin apps/personal/git-hooks/session-ledger) write and the script only reads, so a test of the
// session's commits writes the ledger line of each commit into ~/.claude/ledger/session.jsonl under HOME, in the shape
// that README gives; the transcript (session.jsonl) gives only the session id. The project memory is a folder under
// HOME, which the child gets as its input (an empty folder per test, so no user git config, hook or memory is read;
// the ledger is installed there as the personal plugin's git-hooks installer leaves it: HOME's git config holds the two hook keys and
// ~/.claude/ledger/installed-at a time before the transcript's entries, unless the test is about a missing install);
// the test writes the memory file there the way Claude Code does.
// agent-backlog is the outer seam: a real one reads the user's own backlog, so each test puts a stand-in executable
// on PATH that answers only `items list --all --status open --json` and fails on any other call. The test process's
// own env is not changed.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

const script = join(import.meta.dirname, 'records-check.mjs');
// The runner's own git, resolved once from the test process's PATH before any sandbox narrows it, at its real path.
// A fixed path such as /usr/bin/git breaks on NixOS: no file is there, and envfs serves it by looking git up on the
// caller's PATH, which in a sandbox is the sandbox's own bin/git. Under a git hook, git puts its exec path first on PATH, so this
// is the git binary itself, not the /usr/bin/git shim of macOS (#7538).
const realGit = realpathSync(
  execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim(),
);
// Each sandbox is its own temp folder outside the checkout, so a run leaves nothing in the shared tree.

/** @param {{ backlog?: { id: number, repositoryName: string, title: string, description: string }[], installed?: boolean }} [options] */
function sandbox({ backlog = [], installed = true } = {}) {
  // The folder is this stack's until sandbox() returns: a setup step that throws removes it (#5881). Its path is the
  // real path: macOS links /var to /private/var.
  using setup = new DisposableStack();
  const root = setup.use(
    new TemporaryFiles().directorySync('housekeeping-records-check-'),
  ).path;
  const bin = join(root, 'bin');
  const home = join(root, 'home');
  mkdirSync(bin);
  mkdirSync(home);
  // A script that execs git at its real path, not a link to it: a git built with RUNTIME_PREFIX (Xcode's) finds its
  // helpers and templates next to the path it was started from, and from a link in bin/ it looks in
  // <root>/libexec/git-core, where none is (#7538; close-check.test.mjs's sandbox does the same).
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nexec '${realGit}' "$@"\n`);
  chmodSync(join(bin, 'git'), 0o755);
  if (installed) {
    // The keys the git-hooks installer registers; the tests' git runs without CLAUDE_CODE_SESSION_ID, so each hook ends at once.
    writeFileSync(
      join(home, '.gitconfig'),
      '[hook "session-ledger-commit"]\n\tevent = post-commit\n\tcommand = : ledger\n[hook "session-ledger-ref"]\n\tevent = reference-transaction\n\tcommand = : ledger\n',
    );
    mkdirSync(join(home, '.claude', 'ledger'), { recursive: true });
    writeFileSync(
      join(home, '.claude', 'ledger', 'installed-at'),
      '2026-11-26T09:00:00Z\n',
    );
  }
  const standIn = join(bin, 'agent-backlog');
  writeFileSync(
    standIn,
    `#!${process.execPath}\nif (process.argv.slice(2).join(' ') !== 'items list --all --status open --json') { console.error('unexpected call'); process.exit(1); }\nprocess.stdout.write(${JSON.stringify(JSON.stringify({ items: backlog, pagination: { next: null } }))});\n`,
  );
  chmodSync(standIn, 0o755);
  // NODE_OPTIONS passes through, so a write-test mutation run's --import carrier reaches the child.
  const passed = Object.entries(process.env).filter(
    ([name]) => name === 'NODE_OPTIONS',
  );
  const env = {
    ...Object.fromEntries(passed),
    PATH: bin,
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    GIT_CONFIG_NOSYSTEM: '1',
  };
  const work = join(root, 'work');
  const git = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
      { cwd: work, env, encoding: 'utf8' },
    );
  mkdirSync(join(work, 'src'), { recursive: true });
  git('init', '-q', '-b', 'main');
  const write = (path, text) => {
    mkdirSync(dirname(join(work, path)), { recursive: true });
    writeFileSync(join(work, path), text);
  };
  write('src/old-name.ts', 'export {};\n');
  git('add', '.');
  git('commit', '-q', '-m', 'start');
  // Claude Code's project folder for the repo: each non-alphanumeric character of its path becomes '-'.
  const memory = (name, text) => {
    const dir = join(
      home,
      '.claude',
      'projects',
      work.replace(/[^A-Za-z0-9]/g, '-'),
      'memory',
    );
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, name), text);
    return join(dir, name);
  };
  // A transcript of one Bash call; `timestamp` is when the session began.
  const transcript = (
    command,
    result,
    timestamp = '2026-11-26T10:00:00.000Z',
  ) => {
    const file = join(root, 'session.jsonl');
    writeFileSync(
      file,
      [
        {
          type: 'assistant',
          cwd: work,
          timestamp,
          message: {
            content: [
              { type: 'tool_use', id: 't1', name: 'Bash', input: { command } },
            ],
          },
        },
        {
          type: 'user',
          cwd: work,
          timestamp,
          message: {
            content: [
              {
                type: 'tool_result',
                tool_use_id: 't1',
                content: [{ type: 'text', text: result }],
              },
            ],
          },
        },
      ]
        .map((e) => JSON.stringify(e))
        .join('\n'),
    );
    return file;
  };
  // The ledger line of each commit, as the session-ledger post-commit hook appends it: a sha of the work repo, or
  // `{ repo, sha }` of another.
  const ledger = (...commits) => {
    mkdirSync(join(home, '.claude', 'ledger'), { recursive: true });
    const at = '2026-11-26T10:00:00.000Z';
    writeFileSync(
      join(home, '.claude', 'ledger', 'session.jsonl'),
      commits
        .map((commit) =>
          typeof commit === 'string' ? { repo: work, sha: commit } : commit,
        )
        .map(
          ({ repo, sha }) =>
            `${JSON.stringify({ session: 'session', kind: 'commit', repo, sha, ref: 'refs/heads/main', at })}\n`,
        )
        .join(''),
    );
  };
  // Another repo beside the work repo, with no commit yet.
  const repo = (name) => {
    const dir = join(root, name);
    mkdirSync(dir);
    const run = (...args) =>
      execFileSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
        { cwd: dir, env, encoding: 'utf8' },
      );
    run('init', '-q', '-b', 'main');
    return {
      dir,
      git: run,
      write: (path, text) => {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), text);
      },
      head: () => run('rev-parse', 'HEAD').trim(),
    };
  };
  const head = () => git('rev-parse', 'HEAD').trim();
  const check = (...args) =>
    spawnSync(process.execPath, [script, ...args], { env, encoding: 'utf8' });
  const owned = setup.move();
  return {
    bin,
    work,
    git,
    write,
    memory,
    transcript,
    ledger,
    repo,
    head,
    check,
    [Symbol.dispose]: () => owned.dispose(),
  };
}

const lastLine = (out) => out.trimEnd().split('\n').at(-1);

// A commit known only from the ledger: its output went to a log file, so the transcript shows no `[main <sha>]`.
test('a path deleted by a commit that only the ledger knows, still named in a doc and in a memory, is listed, exit 1', () => {
  using s = sandbox();
  s.write('docs/guide.md', '# Guide\n\nThe entry is `src/old-name.ts`.\n');
  const note = s.memory(
    'note.md',
    'See [it](src/old-name.ts) for the entry.\n',
  );
  s.git('add', 'docs/guide.md');
  s.git('rm', '-q', 'src/old-name.ts');
  s.git('commit', '-q', '-m', 'remove old-name');
  s.ledger(s.head());

  const r = s.check(
    '--transcript',
    s.transcript('git commit -m "remove old-name" > $L/commit.log 2>&1', ''),
  );

  assert.match(r.stdout, /: src\/old-name\.ts\n/);
  assert.ok(r.stdout.includes(`${join(s.work, 'docs/guide.md')}:3`), r.stdout);
  assert.ok(r.stdout.includes(`${note}:1`), r.stdout);
  assert.equal(lastLine(r.stdout), 'Stale mentions: 2');
  assert.equal(r.status, 1, r.stderr);
});

test('a basename-only or longer-path match is not listed', () => {
  using s = sandbox();
  s.write(
    'docs/guide.md',
    'old-name.ts\npackages/x/src/old-name.ts\nsrc/old-name.tsx\n',
  );
  s.memory('note.md', 'the old-name.ts file\n');
  s.git('add', 'docs/guide.md');
  s.git('rm', '-q', 'src/old-name.ts');
  s.git('commit', '-q', '-m', 'remove old-name');
  s.ledger(s.head());

  const r = s.check('--transcript', s.transcript('ls', 'README.md'));

  assert.equal(r.stdout, 'No stale mention.\n');
  assert.equal(r.status, 0, r.stderr);
});

test('the old path of a rename named in an open backlog item is listed, with --repo and --since', () => {
  using s = sandbox({
    backlog: [
      {
        id: 7,
        repositoryName: 'work',
        title: 'tidy the entry',
        description: 'Done when src/old-name.ts exports nothing.',
      },
      {
        id: 8,
        repositoryName: 'work',
        title: 'unrelated',
        description: 'src/new-name.ts is fine',
      },
    ],
  });
  const since = s.git('rev-parse', 'HEAD').trim();
  s.git('mv', 'src/old-name.ts', 'src/new-name.ts');
  s.git('commit', '-q', '-m', 'rename');

  const r = s.check('--repo', s.work, '--since', since);

  assert.match(r.stdout, /: src\/old-name\.ts\n {2}#7 description \(work\)\n/);
  assert.doesNotMatch(r.stdout, /#8/);
  assert.equal(lastLine(r.stdout), 'Stale mentions: 1');
  assert.equal(r.status, 1, r.stderr);
});

// #6991: a commit that rebuilt a 1.25 MB bundle stopped the script with 'spawnSync git ENOBUFS'
// (git show of the file past execFileSync's 1 MiB default buffer).
test('a removed export of a file over 1 MiB still named in a doc is listed, exit 1', () => {
  using s = sandbox();
  const padding = '// padding line of a committed bundle\n'.repeat(40_000);
  s.write('dist/bundle.mjs', `export const bundledLogin = 1;\n${padding}`);
  s.write('AGENTS.md', '# Agents\n\nThe bundle exports `bundledLogin`.\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'add bundle');
  s.write('dist/bundle.mjs', `export const other = 1;\n${padding}`);
  s.git('add', 'dist/bundle.mjs');
  s.git('commit', '-q', '-m', 'rebuild bundle');
  s.ledger(s.head());

  const r = s.check('--transcript', s.transcript('ls', 'README.md'));

  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /: export bundledLogin \(dist\/bundle\.mjs\)\n/);
  assert.ok(r.stdout.includes(`${join(s.work, 'AGENTS.md')}:3`), r.stdout);
});

test('a removed export still named in a doc, a memory and an open backlog item is listed, exit 1', () => {
  using s = sandbox({
    backlog: [
      {
        id: 11,
        repositoryName: 'work',
        title: 'call warehouseLogin() from the host',
        description: '',
      },
      {
        id: 12,
        repositoryName: 'work',
        title: 'unrelated',
        description: 'the login lives in the host',
      },
    ],
  });
  s.write(
    'src/login.ts',
    'export function warehouseLogin() {\n  return {};\n}\nexport const keep = 1;\n',
  );
  s.write(
    'AGENTS.md',
    '# Agents\n\nThe warehouse package holds the login: `warehouseLogin()`.\n',
  );
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'add login');
  const note = s.memory('note.md', 'Read the login with warehouseLogin.\n');
  s.write('src/login.ts', 'export const keep = 1;\n');
  s.git('add', 'src/login.ts');
  s.git('commit', '-q', '-m', 'drop warehouseLogin');
  s.ledger(s.head());

  const r = s.check('--transcript', s.transcript('ls', 'README.md'));

  assert.match(r.stdout, /: export warehouseLogin \(src\/login\.ts\)\n/);
  assert.ok(r.stdout.includes(`${join(s.work, 'AGENTS.md')}:3`), r.stdout);
  assert.ok(r.stdout.includes(`${note}:1`), r.stdout);
  assert.match(r.stdout, / {2}#11 title \(work\)\n/);
  assert.doesNotMatch(r.stdout, /#12|export keep/);
  assert.equal(lastLine(r.stdout), 'Stale mentions: 3');
  assert.equal(r.status, 1, r.stderr);
});

test('the old name of a renamed export and a removed module.exports key are listed', () => {
  using s = sandbox();
  s.write('src/a.ts', 'export async function loadAll() {}\n');
  s.write(
    'src/b.cjs',
    'module.exports = {\n  start,\n  halt: () => {},\n  nested: { inner: 1 },\n};\n',
  );
  s.write(
    'docs/api.md',
    'Call loadAll first.\nThen `halt()`.\nnested stays.\n',
  );
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'api');
  const since = s.git('rev-parse', 'HEAD').trim();
  s.write('src/a.ts', 'export async function loadEvery() {}\n');
  s.write(
    'src/b.cjs',
    'module.exports = {\n  start,\n  nested: { inner: 1 },\n};\n',
  );
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'rename');

  const r = s.check('--repo', s.work, '--since', since);

  assert.match(
    r.stdout,
    /: export loadAll \(src\/a\.ts\)\n {2}\S+docs\/api\.md:1\n/,
  );
  assert.match(
    r.stdout,
    /: export halt \(src\/b\.cjs\)\n {2}\S+docs\/api\.md:2\n/,
  );
  assert.equal(lastLine(r.stdout), 'Stale mentions: 2');
  assert.equal(r.status, 1, r.stderr);
});

test('a removed export that another file still declares at HEAD is not listed', () => {
  using s = sandbox();
  s.write(
    'src/login.ts',
    'export function warehouseLogin() {}\nexport const retries = 3;\nexport const timeoutMs = 5000;\n',
  );
  s.write('src/host.ts', 'export const port = 8080;\n');
  s.write('AGENTS.md', 'The host calls warehouseLogin.\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'add');
  const since = s.git('rev-parse', 'HEAD').trim();
  s.git('rm', '-q', 'src/login.ts');
  s.write(
    'src/host.ts',
    'export const port = 8080;\nexport function warehouseLogin() {}\n',
  );
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'move the login to the host');

  const r = s.check('--repo', s.work, '--since', since);

  assert.equal(r.stdout, 'No stale mention.\n');
  assert.equal(r.status, 0, r.stderr);
});

// #5835: a name as common as `decide` or `test` fills more than execFileSync's 1 MiB buffer with the lines naming it.
test('a removed export that the repo still names in over 1 MiB of lines at HEAD is not listed, beside one no file names', () => {
  using s = sandbox();
  s.write(
    'src/flow.ts',
    'export function decide() {}\nexport function retire() {}\nexport const keep = 1;\n',
  );
  s.write('src/calls.ts', 'decide();\n'.repeat(200_000));
  s.write('README.md', 'Call `decide()`, then `retire()`.\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'add');
  const since = s.head();
  s.write('src/flow.ts', 'export const keep = 1;\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'drop decide and retire from flow');

  const r = s.check('--repo', s.work, '--since', since);

  assert.equal(
    r.stdout,
    `${s.work}: export retire (src/flow.ts)\n  ${join(s.work, 'README.md')}:1\nStale mentions: 1\n`,
    r.stderr,
  );
  assert.equal(r.status, 1, r.stderr);
});

// git reads the name inside a Perl-compatible pattern, where `$` is an anchor, `.` any character and `(` a group.
test('a removed name holding $, -, . or ( is looked up at HEAD as written', () => {
  using s = sandbox();
  s.write(
    'src/store.ts',
    'export const $store = {};\nexport const keep = 1;\n',
  );
  s.write('src/other.ts', 'export const $store = {};\n');
  s.write(
    'hooks/rules/stop.ts',
    "export const rules = [\n  { id: 'x.y(z)', run() {} },\n  { id: 'kept-rule', run() {} },\n  { id: 'open(', run() {} },\n];\n",
  );
  s.write(
    'hooks/rules/more.ts',
    "export const rules = [{ id: 'kept-rule', run() {} }];\n",
  );
  s.write('src/near.ts', 'xAy(z);\nx.yz;\n');
  s.write('README.md', '`$store`, `kept-rule`, `x.y(z)` and `open(`.\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'add');
  const since = s.head();
  s.write('src/store.ts', 'export const keep = 1;\n');
  s.write('hooks/rules/stop.ts', 'export const rules = [];\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'drop $store from store and the stop rules');

  const r = s.check('--repo', s.work, '--since', since);

  const readme = join(s.work, 'README.md');
  assert.equal(
    r.stdout,
    `${s.work}: rule id x.y(z) (hooks/rules/stop.ts)\n  ${readme}:1\n${s.work}: rule id open( (hooks/rules/stop.ts)\n  ${readme}:1\nStale mentions: 2\n`,
    r.stderr,
  );
  assert.equal(r.status, 1, r.stderr);
});

test("a git built without Perl-compatible regexes is a read error that names git's message, exit 2", () => {
  using s = sandbox();
  s.write(
    'src/flow.ts',
    'export function retire() {}\nexport const keep = 1;\n',
  );
  s.write('README.md', 'Call `retire()`.\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'add');
  const since = s.head();
  s.write('src/flow.ts', 'export const keep = 1;\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'drop retire');
  // The git of a build without USE_LIBPCRE: the same, except that -P fails with its own message and status.
  rmSync(join(s.bin, 'git'));
  writeFileSync(
    join(s.bin, 'git'),
    `#!/bin/sh\ncase " $* " in *" -P "*) echo "fatal: cannot use Perl-compatible regexes when not compiled with USE_LIBPCRE" >&2; exit 128;; esac\nexec '${realGit}' "$@"\n`,
  );
  chmodSync(join(s.bin, 'git'), 0o755);

  const r = s.check('--repo', s.work, '--since', since);

  assert.equal(r.stdout, '');
  assert.match(
    r.stderr,
    /^records-check: git grep -P .*: fatal: cannot use Perl-compatible regexes when not compiled with USE_LIBPCRE\n$/,
  );
  assert.equal(r.status, 2);
});

test('a word that only contains a removed name, or a plain-word name in prose, is not listed', () => {
  using s = sandbox();
  s.write('src/run.ts', 'export function stop() {}\nexport const go = 1;\n');
  s.write(
    'docs/guide.md',
    '`stopRules`, `unstop`, `stop_all` and the `stop-hook` stay.\n`$stop` and `stop$` too.\nThen stop the run in prose.\n',
  );
  s.memory('note.md', 'See stopRules.\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'add');
  const since = s.git('rev-parse', 'HEAD').trim();
  s.write('src/run.ts', 'export const go = 1;\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'drop stop');

  const r = s.check('--repo', s.work, '--since', since);

  assert.equal(r.stdout, 'No stale mention.\n');
  assert.equal(r.status, 0, r.stderr);
});

test('a rule id removed from a rules file and still named in a doc is listed', () => {
  using s = sandbox();
  s.write(
    'hooks/rules/stop.ts',
    "export const rules = [\n  { id: 'close-check-before-safe-to-close', run() {} },\n  { id: 'kept-rule', run() {} },\n];\n",
  );
  s.write(
    'hooks/README.md',
    '| `close-check-before-safe-to-close` | blocks a claim |\n| `kept-rule` | stays |\n',
  );
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'rules');
  const since = s.git('rev-parse', 'HEAD').trim();
  s.write(
    'hooks/rules/stop.ts',
    "export const rules = [\n  { id: 'kept-rule', run() {} },\n];\n",
  );
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'drop the rule');

  const r = s.check('--repo', s.work, '--since', since);

  assert.match(
    r.stdout,
    /: rule id close-check-before-safe-to-close \(hooks\/rules\/stop\.ts\)\n {2}\S+hooks\/README\.md:1\n/,
  );
  assert.equal(lastLine(r.stdout), 'Stale mentions: 1');
  assert.equal(r.status, 1, r.stderr);
});

test('a CLI flag removed from its option parsing, and one removed from its usage text, still named in a doc are listed', () => {
  using s = sandbox();
  s.write(
    'bin/tool.mjs',
    "#!/usr/bin/env node\n// Usage: tool [--repo <path>] [--dry-run]\nimport { parseArgs } from 'node:util';\nconst { values } = parseArgs({ options: { repo: { type: 'string' }, since: { type: 'string' } }, strict: false });\n",
  );
  s.write(
    'README.md',
    'Run `tool --repo . --since v1`.\nAdd --dry-run to print only.\nThe --since-tag form is another tool.\n',
  );
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'cli');
  const since = s.git('rev-parse', 'HEAD').trim();
  s.write(
    'bin/tool.mjs',
    "#!/usr/bin/env node\n// Usage: tool [--repo <path>]\nimport { parseArgs } from 'node:util';\nconst { values } = parseArgs({ options: { repo: { type: 'string' } } });\n",
  );
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'drop --since and --dry-run');

  const r = s.check('--repo', s.work, '--since', since);

  assert.match(
    r.stdout,
    /: flag --since \(bin\/tool\.mjs\)\n {2}\S+README\.md:1\n/,
  );
  assert.match(
    r.stdout,
    /: flag --dry-run \(bin\/tool\.mjs\)\n {2}\S+README\.md:2\n/,
  );
  assert.equal(lastLine(r.stdout), 'Stale mentions: 2');
  assert.equal(r.status, 1, r.stderr);
});

test('a flag that another CLI still declares only as a parseArgs key is not listed', () => {
  using s = sandbox();
  s.write(
    'bin/old.mjs',
    "#!/usr/bin/env node\n// Usage: old [--since <rev>]\nimport { parseArgs } from 'node:util';\nparseArgs({ options: { since: { type: 'string' } } });\n",
  );
  s.write(
    'bin/new.mjs',
    "#!/usr/bin/env node\nimport { parseArgs } from 'node:util';\nparseArgs({ options: { since: { type: 'string' } } });\n",
  );
  s.write('README.md', 'Pass --since.\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'cli');
  const since = s.git('rev-parse', 'HEAD').trim();
  s.git('rm', '-q', 'bin/old.mjs');
  s.git('commit', '-q', '-m', 'drop old');

  const r = s.check('--repo', s.work, '--since', since);

  assert.equal(r.stdout, 'No stale mention.\n');
  assert.equal(r.status, 0, r.stderr);
});

// A CLI folder that a session commit moves to another repo: the file kept as is (same blob) and one changed on the way.
const MOVED_CLI =
  "#!/usr/bin/env node\n// Usage: tool [--search <text>]\nimport { parseArgs } from 'node:util';\nexport function resolveId(id) { return id; }\nparseArgs({ options: { search: { type: 'string' } } });\n";
const MOVED_NOTES = 'export function noteOf(id) { return id; }\n';
const MOVED_README =
  'Run `tool --search x`; `resolveId` and `noteOf` read ids.\nSee tools/cli/src/cli.mjs and tools/cli/src/notes.mjs.\n';

test('a folder moved to another repo by a session commit lists no flag or export, and each old path with its new one', () => {
  using s = sandbox();
  s.write('tools/cli/src/cli.mjs', MOVED_CLI);
  s.write('tools/cli/src/notes.mjs', MOVED_NOTES);
  s.write('README.md', MOVED_README);
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'cli');
  const other = s.repo('other');
  other.write('apps/cli/src/cli.mjs', MOVED_CLI);
  other.write('apps/cli/src/notes.mjs', `// Notes.\n${MOVED_NOTES}`);
  other.git('add', '.');
  other.git('commit', '-q', '-m', 'cli moves here');
  s.git('rm', '-q', '-r', 'tools/cli');
  s.git('commit', '-q', '-m', 'cli moves out');
  s.ledger({ repo: other.dir, sha: other.head() }, s.head());

  const r = s.check('--transcript', s.transcript('git commit', ''));

  assert.ok(
    r.stdout.includes(
      `: tools/cli/src/cli.mjs -> ${join(other.dir, 'apps/cli/src/cli.mjs')}\n  ${join(s.work, 'README.md')}:2\n`,
    ),
    r.stdout,
  );
  assert.ok(
    r.stdout.includes(
      `: tools/cli/src/notes.mjs -> ${join(other.dir, 'apps/cli/src/notes.mjs')}\n  ${join(s.work, 'README.md')}:2\n`,
    ),
    r.stdout,
  );
  assert.doesNotMatch(r.stdout, /flag |export /);
  assert.equal(lastLine(r.stdout), 'Stale mentions: 2');
  assert.equal(r.status, 1, r.stderr);
});

test('a name the moved file no longer declares in the other repo is still listed', () => {
  using s = sandbox();
  s.write('tools/cli/src/cli.mjs', MOVED_CLI);
  s.write('tools/cli/src/notes.mjs', MOVED_NOTES);
  s.write('README.md', MOVED_README);
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'cli');
  const other = s.repo('other');
  other.write('apps/cli/src/cli.mjs', MOVED_CLI);
  other.write(
    'apps/cli/src/notes.mjs',
    'export function noteFor(id) { return id; }\n',
  );
  other.git('add', '.');
  other.git('commit', '-q', '-m', 'cli moves here');
  s.git('rm', '-q', '-r', 'tools/cli');
  s.git('commit', '-q', '-m', 'cli moves out');
  s.ledger({ repo: other.dir, sha: other.head() }, s.head());

  const r = s.check('--transcript', s.transcript('git commit', ''));

  assert.match(
    r.stdout,
    /: export noteOf \(tools\/cli\/src\/notes\.mjs\)\n {2}\S+README\.md:1\n/,
  );
  assert.doesNotMatch(r.stdout, /flag --search|export resolveId/);
  assert.equal(lastLine(r.stdout), 'Stale mentions: 3');
  assert.equal(r.status, 1, r.stderr);
});

test('the same file added in another repo by a commit outside the session ledger is no move', () => {
  using s = sandbox();
  s.write('tools/cli/src/cli.mjs', MOVED_CLI);
  s.write('README.md', MOVED_README);
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'cli');
  const other = s.repo('other');
  other.write('apps/cli/src/cli.mjs', MOVED_CLI);
  other.git('add', '.');
  other.git('commit', '-q', '-m', 'an unrelated copy');
  s.git('rm', '-q', '-r', 'tools/cli');
  s.git('commit', '-q', '-m', 'cli goes');
  s.ledger(s.head());

  const r = s.check('--transcript', s.transcript('git commit', ''));

  assert.match(r.stdout, /: tools\/cli\/src\/cli\.mjs\n/);
  assert.match(r.stdout, /: flag --search \(tools\/cli\/src\/cli\.mjs\)\n/);
  assert.match(r.stdout, /: export resolveId \(tools\/cli\/src\/cli\.mjs\)\n/);
  assert.equal(r.status, 1, r.stderr);
});

const HISTORY =
  'In decisions (history: keep the text; add a status paragraph only if the decision changed)';

test('mentions in ADRs go under the history heading, one line per ADR file with the names it mentions', () => {
  using s = sandbox();
  s.write(
    'src/login.ts',
    'export function warehouseLogin() {}\nexport const retryLimit = 3;\nexport const keep = 1;\n',
  );
  s.write(
    'packages/w/docs/adr/0001-login.md',
    '# Login\n\nThe host calls `warehouseLogin()`.\nThen warehouseLogin again, with retryLimit.\n',
  );
  s.write('packages/w/docs/adr/0002-retries.md', 'warehouseLogin retries.\n');
  s.write('README.md', 'Call warehouseLogin.\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'add');
  const since = s.git('rev-parse', 'HEAD').trim();
  s.write('src/login.ts', 'export const keep = 1;\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'drop the login');

  const r = s.check('--repo', s.work, '--since', since);

  const adr = (file) => join(s.work, 'packages/w/docs/adr', file);
  assert.equal(
    r.stdout,
    [
      `${s.work}: export warehouseLogin (src/login.ts)`,
      `  ${join(s.work, 'README.md')}:1`,
      HISTORY,
      `  ${adr('0001-login.md')}: export warehouseLogin, export retryLimit`,
      `  ${adr('0002-retries.md')}: export warehouseLogin`,
      'Stale mentions: 1',
      '',
    ].join('\n'),
  );
  assert.equal(r.status, 1, r.stderr);
});

test('a removed name that only ADRs mention is no stale mention, exit 0', () => {
  using s = sandbox();
  s.write(
    'src/login.ts',
    'export function warehouseLogin() {}\nexport const keep = 1;\n',
  );
  s.write('docs/adr/0001-login.md', 'The host calls warehouseLogin.\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'add');
  const since = s.git('rev-parse', 'HEAD').trim();
  s.write('src/login.ts', 'export const keep = 1;\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'drop the login');

  const r = s.check('--repo', s.work, '--since', since);

  assert.equal(
    r.stdout,
    `${HISTORY}\n  ${join(s.work, 'docs/adr/0001-login.md')}: export warehouseLogin\nNo stale mention.\n`,
  );
  assert.equal(r.status, 0, r.stderr);
});

test('an ADR in a subfolder of docs/adr goes under the history heading, while a doc outside it stays a stale mention', () => {
  using s = sandbox();
  s.write(
    'src/login.ts',
    'export function warehouseLogin() {}\nexport const keep = 1;\n',
  );
  s.write(
    'packages/w/docs/adr/report/0004-login.md',
    'The host calls warehouseLogin.\n',
  );
  s.write('packages/w/docs/guide.md', 'Call warehouseLogin.\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'add');
  const since = s.git('rev-parse', 'HEAD').trim();
  s.write('src/login.ts', 'export const keep = 1;\n');
  s.git('add', '.');
  s.git('commit', '-q', '-m', 'drop the login');

  const r = s.check('--repo', s.work, '--since', since);

  assert.equal(
    r.stdout,
    [
      `${s.work}: export warehouseLogin (src/login.ts)`,
      `  ${join(s.work, 'packages/w/docs/guide.md')}:1`,
      HISTORY,
      `  ${join(s.work, 'packages/w/docs/adr/report/0004-login.md')}: export warehouseLogin`,
      'Stale mentions: 1',
      '',
    ].join('\n'),
  );
  assert.equal(r.status, 1, r.stderr);
});

test('with the ledger not installed, the unread commits are printed with the install command and count as one', () => {
  using s = sandbox({ installed: false });
  s.write('docs/guide.md', 'The entry is `src/old-name.ts`.\n');
  s.git('add', 'docs/guide.md');
  s.git('rm', '-q', 'src/old-name.ts');
  const committed = s.git('commit', '-m', 'remove old-name');

  const r = s.check(
    '--transcript',
    s.transcript('git commit -m "remove old-name"', committed),
  );

  assert.match(
    r.stdout,
    /^session ledger not installed \(no \S+\/\.claude\/ledger\/installed-at, or hook\.session-ledger-commit\.command or hook\.session-ledger-ref\.command not in git's global config\): the commits and pushes of this session were not read; install it: start a Claude Code session with the personal plugin enabled \(its SessionStart git-hooks installer registers both keys and writes installed-at\)\nStale mentions: 1\n$/,
  );
  assert.equal(r.status, 1, r.stderr);
});

test('a session that began before the ledger was installed is printed and counts as one, beside the commits the ledger has', () => {
  using s = sandbox();
  s.write('docs/guide.md', 'The entry is `src/old-name.ts`.\n');
  s.git('add', 'docs/guide.md');
  s.git('rm', '-q', 'src/old-name.ts');
  s.git('commit', '-q', '-m', 'remove old-name');
  s.ledger(s.head());

  const r = s.check(
    '--transcript',
    s.transcript('ls', 'README.md', '2026-11-26T08:00:00.000Z'),
  );

  assert.ok(r.stdout.includes(`${join(s.work, 'docs/guide.md')}:1`), r.stdout);
  assert.ok(
    r.stdout.includes(
      'session began 2026-11-26T08:00:00.000Z, before the session ledger was installed (2026-11-26T09:00:00.000Z): its commits and pushes before then were not read; list them with git log --since=2026-11-26T08:00:00.000Z in each repo it worked in, check each is pushed and its CI read, and review each (SKILL.md Finish)\n',
    ),
    r.stdout,
  );
  assert.equal(lastLine(r.stdout), 'Stale mentions: 2');
  assert.equal(r.status, 1, r.stderr);
});

// #5881: a setup step that throws must not leave the sandbox's folder behind. A child runs one test of this file with a
// preload that makes git init throw, the first git call of sandbox(); the child's temp root is a folder of its own, so
// what is left there is that run's alone. The preload stubs only that call: making git itself fail through the
// sandbox's own inputs would need a sandbox option no other test uses.
test('a sandbox whose setup throws leaves no folder in the temp root', () => {
  using temp = new TemporaryFiles().directorySync(
    'housekeeping-records-check-tmpdir-',
  );
  const root = temp.path;
  const failGitInit =
    "import cp from 'node:child_process'; import { syncBuiltinESMExports } from 'node:module'; const real = cp.execFileSync; cp.execFileSync = (file, args, ...rest) => { if (file === 'git' && args.includes('init')) throw new Error('git init failed (#5881)'); return real(file, args, ...rest); }; syncBuiltinESMExports();";
  // NODE_TEST_CONTEXT would make the child report to this runner's protocol, and FORCE_COLOR (set by nx) would color
  // the summary lines this test matches; NODE_OPTIONS passes through.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => key !== 'NODE_TEST_CONTEXT' && key !== 'FORCE_COLOR',
    ),
  );
  const r = spawnSync(
    process.execPath,
    [
      `--import=data:text/javascript,${encodeURIComponent(failGitInit)}`,
      '--test-name-pattern=^a basename-only or longer-path match is not listed$',
      import.meta.filename,
    ],
    { env: { ...env, TMPDIR: root }, encoding: 'utf8' },
  );

  assert.match(r.stdout, /git init failed \(#5881\)/, r.stdout + r.stderr);
  assert.match(r.stdout, /^ℹ fail 1$/m);
  assert.deepEqual(readdirSync(root), []);
});
