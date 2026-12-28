// Black-box tests of close-check.mjs: each test runs the script as a child process, as the skill runs it.
//
// Seams. git is real: each test makes a throwaway repo with a bare remote and really commits and pushes there. The
// session ledger is a record that git's hooks (agent-plugin apps/personal/git-hooks/session-ledger) write and the script only reads, so
// each test writes the ledger lines of its commits and pushes into ~/.claude/ledger/<id>.jsonl under its HOME, in
// the shape that README gives; the sandbox installs the ledger in its HOME as the personal plugin's git-hooks installer does (the two hook keys in
// its git config, ~/.claude/ledger/installed-at a time before the transcript's entries), unless the test is about a
// missing install. The record reviewer's reviews are files the script only reads, so a test writes each review into
// ~/.claude/housekeeping/reviews/<sha>.md in the shape references/record-reviewer.md gives. The run log goes to the
// sandbox HOME's ~/.claude/housekeeping/runs. gh and agent-backlog are the outer seams: the script
// reaches them only as executables on PATH, and a real gh would read GitHub's live runs and a real agent-backlog the
// user's own backlog. So each test puts a stand-in executable on PATH that answers only the exact call the contract
// names and fails on any other; agent-backlog answers `items list --session session --all --json` with no item unless
// the test says otherwise. The child gets the runner's env with every input the script and git read replaced: PATH
// (the stand-ins, git, node), HOME and XDG_CONFIG_HOME (an empty folder, so no user git config or hook runs), no GIT_*
// variable and no CLAUDE_CODE_SESSION_ID. The rest passes through, so the script runs with the Node flags of the test
// process (a mutation prover's load hook among them). The test process's own env is not changed.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

const script = join(import.meta.dirname, 'close-check.mjs');
// The runner's own git, resolved once from the test process's PATH before any sandbox narrows it, at its real path.
// A fixed path such as /usr/bin/git breaks on NixOS: no file is there, and envfs serves it by looking git up on the
// caller's PATH, which in a sandbox is the sandbox's own bin/git. Under a git hook, git puts its exec path first on PATH, so this
// is the git binary itself, not the /usr/bin/git shim of macOS (#7538).
const realGit = realpathSync(
  execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim(),
);
// Outside every git repo: "Created outside repos" lists a path only when no repo holds it, so a sandbox inside the
// checkout would hide the very files that section exists for.
// Each sandbox is its own temp folder, so a run leaves no shared parent folder behind.

// The two hook keys of the session ledger (its README's Install). close-check reads only that both keys exist, so
// each command is the shell's no-op: the tests' own git commits run no ledger and record nothing. git runs a command
// with a space through sh and appends the hook's arguments ("$@"), which `:` ignores; a bare `true` would be exec'd
// without a shell and not found on the sandbox PATH, and a failing reference-transaction hook aborts the ref update.
const LEDGER_HOOKS = {
  'session-ledger-commit':
    '[hook "session-ledger-commit"]\n\tevent = post-commit\n\tcommand = : no ledger in tests\n',
  'session-ledger-ref':
    '[hook "session-ledger-ref"]\n\tevent = reference-transaction\n\tcommand = : no ledger in tests\n',
};
const SESSION_START = '2026-11-26T10:00:00.000Z';

// installedAt: the line of ~/.claude/ledger/installed-at (null: no marker); hooks: the hook keys in HOME's git config.
/** @param {{ installedAt?: string | null, hooks?: string[] }} [options] */
function sandbox({
  installedAt = '2026-11-26T09:00:00Z',
  hooks = Object.keys(LEDGER_HOOKS),
} = {}) {
  // The folder is this stack's until sandbox() returns: a setup step that throws removes it (#5881). Its path is the
  // real path: macOS links /var to /private/var.
  using setup = new DisposableStack();
  const root = setup.use(
    new TemporaryFiles().directorySync('housekeeping-close-check-'),
  ).path;
  const bin = join(root, 'bin');
  const home = join(root, 'home');
  mkdirSync(bin);
  // A Claude Code config folder always holds projects/; @deepagents/trajectory's store throws ENOENT without it.
  mkdirSync(join(home, '.claude', 'projects'), { recursive: true });
  writeFileSync(
    join(home, '.gitconfig'),
    hooks.map((name) => LEDGER_HOOKS[name]).join(''),
  );
  if (installedAt !== null) {
    mkdirSync(join(home, '.claude', 'ledger'), { recursive: true });
    writeFileSync(
      join(home, '.claude', 'ledger', 'installed-at'),
      `${installedAt}\n`,
    );
  }
  // A script that execs git at its real path, not a link to it: a git built with RUNTIME_PREFIX (Xcode's) finds its
  // helpers (git-upload-pack, which a clone runs) and templates next to the path it was started from, and from a
  // link in bin/ it looks in <root>/libexec/git-core, where none is (#7538).
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nexec '${realGit}' "$@"\n`);
  chmodSync(join(bin, 'git'), 0o755);
  const inherited = Object.entries(process.env).filter(
    ([name]) =>
      !name.startsWith('GIT_') &&
      !['CLAUDE_CODE_SESSION_ID', 'CLAUDE_CONFIG_DIR'].includes(name),
  );
  const env = {
    ...Object.fromEntries(inherited),
    PATH: bin,
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    GIT_CONFIG_NOSYSTEM: '1',
  };
  const run = (cwd, ...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
      { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
  const runBoth = (cwd, ...args) => {
    const r = spawnSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
      { cwd, env, encoding: 'utf8' },
    );
    assert.equal(r.status, 0, r.stderr);
    return r.stdout + r.stderr;
  };
  execFileSync(
    'git',
    ['init', '-q', '--bare', '-b', 'main', join(root, 'remote.git')],
    { env },
  );
  const work = join(root, 'work');
  // stderr is piped, so a failed clone's error message carries git's own reason.
  execFileSync('git', ['clone', '-q', join(root, 'remote.git'), work], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  writeFileSync(join(work, 'README.md'), 'start\n');
  run(work, 'add', 'README.md');
  run(work, 'commit', '-q', '-m', 'start');
  run(work, 'push', '-q', 'origin', 'HEAD:main');
  // A session commit: returns the real result text and the full sha.
  const commit = (file) => {
    writeFileSync(join(work, file), file);
    run(work, 'add', file);
    const result = run(work, 'commit', '-m', `add ${file}`);
    return { result, sha: run(work, 'rev-parse', 'HEAD').trim() };
  };
  const push = () => runBoth(work, 'push', 'origin', 'main');
  // The ledger file of a session id: one JSON line per fact, as the session-ledger hooks append them.
  const ledger = (facts, id = 'session') => {
    mkdirSync(join(home, '.claude', 'ledger'), { recursive: true });
    const at = '2026-11-26T10:00:00.000Z';
    writeFileSync(
      join(home, '.claude', 'ledger', `${id}.jsonl`),
      facts
        .map((fact) => `${JSON.stringify({ session: id, ...fact, at })}\n`)
        .join(''),
    );
  };
  const committed = (sha, repo = work) => ({
    kind: 'commit',
    repo,
    sha,
    ref: 'refs/heads/main',
  });
  const pushed = (sha, repo = work) => ({
    kind: 'ref',
    repo,
    ref: 'refs/remotes/origin/main',
    new: sha,
    by: 'push',
  });
  // A stand-in on PATH: prints `answers[args.join(' ')]` and exits 0, or fails on a call nobody expected.
  // A key that ends in `*` matches by prefix; an answer { stderr, status } fails with that text and code.
  const standIn = (name, answers) => {
    const file = join(bin, name);
    writeFileSync(
      file,
      `#!${process.execPath}\nconst answers = ${JSON.stringify(answers)};\nconst key = process.argv.slice(2).join(' ');\nconst found = key in answers ? key : Object.keys(answers).find((k) => k.endsWith('*') && key.startsWith(k.slice(0, -1)));\nif (found === undefined) { console.error('unexpected call: ${name} ' + key); process.exit(1); }\nconst answer = answers[found];\nif (typeof answer === 'object') { process.stderr.write(answer.stderr); process.exit(answer.status); }\nprocess.stdout.write(answer);\n`,
    );
    chmodSync(file, 0o755);
  };
  standIn('agent-backlog', { [listKey('session')]: listed() });
  // A transcript of Bash calls, each [command, result]; subagent calls go to <id>/subagents/agent-1.jsonl.
  const transcript = (calls, subagentCalls = []) => {
    const file = join(root, 'session.jsonl');
    const lines = (list) =>
      list
        .flatMap(([command, result], i) =>
          [
            {
              type: 'assistant',
              cwd: work,
              timestamp: SESSION_START,
              message: {
                content: [
                  {
                    type: 'tool_use',
                    id: `t${i}`,
                    name: 'Bash',
                    input: { command },
                  },
                ],
              },
            },
            {
              type: 'user',
              cwd: work,
              timestamp: SESSION_START,
              message: {
                content: [
                  {
                    type: 'tool_result',
                    tool_use_id: `t${i}`,
                    content: [{ type: 'text', text: result }],
                  },
                ],
              },
            },
          ]
            .map((e) => JSON.stringify(e))
            .join('\n'),
        )
        .join('\n');
    writeFileSync(file, lines(calls));
    if (subagentCalls.length) {
      mkdirSync(join(root, 'session', 'subagents'), { recursive: true });
      writeFileSync(
        join(root, 'session', 'subagents', 'agent-1.jsonl'),
        lines(subagentCalls),
      );
    }
    return file;
  };
  // A session commit of several files, each { path: content }: returns the real result text and the full sha.
  const commitFiles = (files, message = 'session change') => {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(work, path)), { recursive: true });
      writeFileSync(join(work, path), content);
    }
    run(work, 'add', '-A');
    const result = run(work, 'commit', '-m', message);
    return { result, sha: run(work, 'rev-parse', 'HEAD').trim() };
  };
  // A transcript of events, each one second after the last; subagent events go to <id>/subagents/agent-1.jsonl.
  // The transcript is <name>.jsonl, so <name> is its session id.
  //   { bash, result }             a Bash call
  //   { tool, input, detail }      another tool call; detail is the result's toolUseResult
  //   { prompt, origin }           a user prompt (origin kind, default 'human')
  //   { prompt, image: true }      a user prompt sent with a pasted image: a text block, then an image block
  //   { queued, origin }           a prompt that arrived while the agent worked: Claude Code writes it as a
  //                                queued_command attachment (origin kind, default 'human')
  //   { meta }                     a meta user entry (a loaded skill's text)
  //   { say }                      the agent's text
  //   { derivedFrom }              the entry Claude Code writes after a /clear, naming the old session id
  //   { at }                       a seconds offset for the next event (to interleave main and subagent events)
  const session = (events, subagentEvents = [], name = 'session') => {
    const file = join(root, `${name}.jsonl`);
    const lines = (list, tag) => {
      let second = 0;
      return list
        .flatMap((event, i) => {
          if ('at' in event) {
            second = event.at;
            return [];
          }
          if ('derivedFrom' in event)
            return [
              {
                type: 'derived-from',
                v: 1,
                sessionId: name,
                sessions: [
                  {
                    type: 'claude_code_session',
                    id: event.derivedFrom,
                    via: 'clear',
                  },
                ],
              },
            ];
          const timestamp = new Date(
            Date.UTC(2026, 10, 26, 10, 0, second++),
          ).toISOString();
          const id = `${tag}${i}`;
          const base = { cwd: work, timestamp };
          if ('bash' in event || 'tool' in event) {
            const [toolName, input] =
              'bash' in event
                ? ['Bash', { command: event.bash }]
                : [event.tool, event.input];
            return [
              {
                ...base,
                type: 'assistant',
                message: {
                  content: [{ type: 'tool_use', id, name: toolName, input }],
                },
              },
              {
                ...base,
                type: 'user',
                toolUseResult: event.detail,
                message: {
                  content: [
                    {
                      type: 'tool_result',
                      tool_use_id: id,
                      content: [{ type: 'text', text: event.result ?? 'ok' }],
                    },
                  ],
                },
              },
            ];
          }
          if ('prompt' in event && event.image) {
            const content = [
              { type: 'text', text: event.prompt },
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: 'image/png',
                  data: 'iVBORw0KGgo=',
                },
              },
            ];
            return [
              {
                ...base,
                type: 'user',
                origin: { kind: 'human' },
                message: { role: 'user', content },
              },
            ];
          }
          if ('prompt' in event)
            return [
              {
                ...base,
                type: 'user',
                origin: { kind: event.origin ?? 'human' },
                message: { role: 'user', content: event.prompt },
              },
            ];
          if ('queued' in event) {
            const kind = event.origin ?? 'human';
            const attachment =
              kind === 'human'
                ? {
                    type: 'queued_command',
                    prompt: event.queued,
                    commandMode: 'prompt',
                    origin: { kind },
                    timestamp,
                    humanTurn: true,
                  }
                : {
                    type: 'queued_command',
                    prompt: event.queued,
                    commandMode: kind,
                    origin: { kind },
                    timestamp,
                  };
            return [{ ...base, type: 'attachment', attachment }];
          }
          if ('meta' in event)
            return [
              {
                ...base,
                type: 'user',
                isMeta: true,
                message: {
                  role: 'user',
                  content: [{ type: 'text', text: event.meta }],
                },
              },
            ];
          return [
            {
              ...base,
              type: 'assistant',
              message: { content: [{ type: 'text', text: event.say }] },
            },
          ];
        })
        .map((e) => JSON.stringify(e))
        .join('\n');
    };
    writeFileSync(file, lines(events, 'm'));
    if (subagentEvents.length) {
      mkdirSync(join(root, name, 'subagents'), { recursive: true });
      writeFileSync(
        join(root, name, 'subagents', 'agent-1.jsonl'),
        lines(subagentEvents, 's'),
      );
    }
    return file;
  };
  // The record reviewer's review of a commit: its file's whole text.
  const review = (sha, text) => {
    mkdirSync(join(home, '.claude', 'housekeeping', 'reviews'), {
      recursive: true,
    });
    writeFileSync(
      join(home, '.claude', 'housekeeping', 'reviews', `${sha}.md`),
      text,
    );
  };
  const reviewed = (sha) => review(sha, `REVIEW ${sha}\nnone\n`);
  // The session's marks of a review's false STALE lines: the file's whole text.
  const marks = (sha, text) => {
    mkdirSync(join(home, '.claude', 'housekeeping', 'reviews'), {
      recursive: true,
    });
    writeFileSync(marksPath(home, sha), text);
  };
  // A file on disk whose last change is at `changed`: what a review's STALE line names.
  const record = (path, changed) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, 'a record\n');
    utimesSync(path, changed, changed);
  };
  // The tests of a section read its every line, so a run prints the full form (--all) unless the test passes the
  // flags itself: [] for the default short form.
  const check = (transcriptFile, flags = ['--all']) =>
    spawnSync(
      process.execPath,
      [script, '--transcript', transcriptFile, ...flags],
      { env, encoding: 'utf8' },
    );
  const owned = setup.move();
  return {
    root,
    home,
    work,
    commit,
    commitFiles,
    push,
    ledger,
    committed,
    pushed,
    session,
    standIn,
    transcript,
    review,
    reviewed,
    marks,
    record,
    check,
    run,
    [Symbol.dispose]: () => owned.dispose(),
  };
}

const ghKey = (sha) =>
  `run list --commit ${sha} --json name,status,conclusion,url`;
function listKey(id) {
  return `items list --session ${id} --all --json`;
}
const showKey = (id) => `items inspect ${id} --json`;
// The output of `items list --json` and `items inspect --json`: each wraps its items in its noun.
function listed(...items) {
  return JSON.stringify({ items, pagination: { next: null } });
}
const shown = (item) => JSON.stringify({ item });
// Times on either side of any review a test writes: a review is born when the test runs.
const BEFORE_REVIEW = new Date('2020-01-01T00:00:00Z');
const AFTER_REVIEW = new Date('2100-01-01T00:00:00Z');
const marksPath = (home, sha) =>
  join(home, '.claude', 'housekeeping', 'reviews', `${sha}.false.md`);
const unchanged = (sha, record) =>
  `(the record has not changed since this review; fix it, or add to ~/.claude/housekeeping/reviews/${sha}.false.md: FALSE: ${record} — <the line that shows it>)`;
const lastLine = (out) => out.trimEnd().split('\n').at(-1);
// The full form in an --all output: what follows the line that announces it.
const fullForm = (out) => out.split(/^Every line follows:\n/m).at(-1);
// The lines under one heading of the full form, up to the next heading.
const section = (out, heading) => {
  const lines = fullForm(out).split('\n');
  return lines
    .slice(lines.indexOf(heading) + 1)
    .join('\n')
    .split(/\n(?=\S)/)[0];
};
const inProgress = JSON.stringify([
  { name: 'CI', status: 'in_progress', conclusion: '', url: 'https://ci/1' },
]);
const green = JSON.stringify([
  {
    name: 'CI',
    status: 'completed',
    conclusion: 'success',
    url: 'https://ci/1',
  },
]);

test('a pushed commit whose CI run is in progress is open, exit 1', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha), s.pushed(c.sha)]);
  s.reviewed(c.sha);
  s.standIn('gh', { [ghKey(c.sha)]: inProgress });

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.match(r.stdout, / {2}OPEN CI: in_progress https:\/\/ci\/1/);
  assert.equal(lastLine(r.stdout), 'Open: 1');
  assert.equal(r.status, 1, r.stderr);
});

test('all runs green and nothing unpushed prints Nothing open., exit 0', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha), s.pushed(c.sha)]);
  s.reviewed(c.sha);
  s.standIn('gh', {
    [ghKey(c.sha)]: JSON.stringify([
      {
        name: 'CI',
        status: 'completed',
        conclusion: 'success',
        url: 'https://ci/1',
      },
      {
        name: 'Release',
        status: 'completed',
        conclusion: 'success',
        url: 'https://ci/2',
      },
    ]),
  });

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.match(r.stdout, /Release: completed success/);
  assert.doesNotMatch(r.stdout, /OPEN/);
  assert.equal(lastLine(r.stdout), 'Nothing open.');
  assert.equal(r.status, 0, r.stderr);
});

// #5836: the shell guard sends test and build output to a log file, and agents push the same way
// (agent-plugin 9526d2f and 516c4f4, 2026-11-26: 4 of 6 pushes listed). The transcript shows no range at all.
test('a push whose output went to a log file is listed with its head and CI, from the ledger; a fetch is no push', () => {
  using s = sandbox();
  const start = s.run(s.work, 'rev-parse', 'HEAD').trim();
  const c = s.commit('a.txt');
  writeFileSync(join(s.root, 'push.log'), s.push());
  s.ledger([
    { ...s.pushed(start), by: 'fetch' },
    s.committed(c.sha),
    s.pushed(c.sha),
  ]);
  s.standIn('gh', { [ghKey(c.sha)]: inProgress });

  const r = s.check(
    s.transcript([
      ['git commit -m "add a.txt" > $L/commit.log 2>&1', ''],
      [
        'git push origin main > $L/push.log 2>&1; echo "push exit $?"',
        'push exit 0',
      ],
    ]),
  );

  assert.equal(
    section(r.stdout, 'Pushes'),
    `  ${s.work} main ${c.sha.slice(0, 12)}\n    OPEN CI: in_progress https://ci/1`,
  );
  assert.equal(section(r.stdout, 'Unpushed'), '  none');
});

// The ledger is not installed: the git-hooks installer has not run (no installed-at), or a hook key was removed.
const NOT_INSTALLED =
  /^ {2}OPEN session ledger not installed \(no \S+\/\.claude\/ledger\/installed-at, or hook\.session-ledger-commit\.command or hook\.session-ledger-ref\.command not in git's global config\): the commits and pushes of this session were not read; install it: start a Claude Code session with the personal plugin enabled \(its SessionStart git-hooks installer registers both keys and writes installed-at\)$/;

// R20 (#7514): a nightly run broke on the session's change; its run is on a later head than any pushed sha.
test("a scheduled workflow's runs on the pushed branch since the first push are read: a failed run is open with its head, a workflow with no run yet is to mark", () => {
  using s = sandbox();
  const c = s.commitFiles({
    '.github/workflows/ci.yml': 'name: CI\non: push\n',
    '.github/workflows/monthly.yml':
      "name: 'Monthly #1' # slow\non:\n  schedule:\n    - cron: 0 5 1 * * # the first\n    - cron: '0 5 15 * *'\n",
    '.github/workflows/nightly.yml':
      "name: Nightly\non:\n  schedule:\n    - cron: '17 3 * * *'\n",
    '.github/workflows/weekly.yaml':
      'on:\n  schedule:\n    - cron: "0 5 * * 1" # Mondays\n',
  });
  s.push();
  s.ledger([s.committed(c.sha), s.pushed(c.sha)]);
  s.reviewed(c.sha);
  const scheduled = (file) =>
    `run list --workflow ${file} --branch main --event schedule --created >=2026-11-26T10:00:00Z --json name,status,conclusion,url,headSha`;
  s.standIn('gh', {
    [ghKey(c.sha)]: green,
    [scheduled('monthly.yml')]: '[]',
    [scheduled('nightly.yml')]: JSON.stringify([
      {
        name: 'Nightly',
        status: 'completed',
        conclusion: 'failure',
        url: 'https://ci/9',
        headSha: 'abcdef0123456789',
      },
    ]),
    [scheduled('weekly.yaml')]: '[]',
  });

  const r = s.check(s.session([{ bash: 'ls', result: 'README.md' }]));

  assert.equal(
    section(r.stdout, 'Pushes'),
    [
      `  ${s.work} main ${c.sha.slice(0, 12)}`,
      '    CI: completed success https://ci/1',
      `  ${s.work} main: scheduled workflows since 2026-11-26T10:00:00Z`,
      '    CHECK Monthly #1: no scheduled run since the push (cron 0 5 1 * *, 0 5 15 * *)',
      '    OPEN Nightly: completed failure https://ci/9 (head abcdef012345)',
      '    CHECK weekly.yaml: no scheduled run since the push (cron 0 5 * * 1)',
    ].join('\n'),
  );
});

test('a scheduled workflow is named by its top-level name as the file writes it, a number too, not by the name of a step', () => {
  using s = sandbox();
  const c = s.commitFiles({
    '.github/workflows/nightly.yml':
      "on:\n  schedule:\n    - cron: '17 3 * * *'\njobs:\n  a:\n    steps:\n      - name: Step\n        run: ls\nname: 1.10\n",
  });
  s.push();
  s.ledger([s.committed(c.sha), s.pushed(c.sha)]);
  s.reviewed(c.sha);
  s.standIn('gh', { [ghKey(c.sha)]: green, 'run list --workflow *': '[]' });

  const r = s.check(s.session([{ bash: 'ls', result: 'README.md' }]));

  assert.match(
    section(r.stdout, 'Pushes'),
    /^ {4}CHECK 1\.10: no scheduled run since the push \(cron 17 3 \* \* \*\)$/m,
  );
});

test('a schedule written in flow style is read as a scheduled workflow', () => {
  using s = sandbox();
  const c = s.commitFiles({
    '.github/workflows/nightly.yml':
      "name: Nightly\non:\n  schedule: [{ cron: '0 0 * * *' }]\n",
  });
  s.push();
  s.ledger([s.committed(c.sha), s.pushed(c.sha)]);
  s.reviewed(c.sha);
  s.standIn('gh', { [ghKey(c.sha)]: green, 'run list --workflow *': '[]' });

  const r = s.check(s.session([{ bash: 'ls', result: 'README.md' }]));

  assert.match(
    section(r.stdout, 'Pushes'),
    /^ {4}CHECK Nightly: no scheduled run since the push \(cron 0 0 \* \* \*\)$/m,
  );
});

test("a workflow that is not valid YAML is open with its file and the parser's message, and the other workflows are still read", () => {
  using s = sandbox();
  const c = s.commitFiles({
    '.github/workflows/broken.yml': 'name: [Broken\non: push\n',
    '.github/workflows/draft.yml': 'name: Draft\n',
    '.github/workflows/empty.yml': '',
    '.github/workflows/nightly.yml':
      "name: Nightly\non:\n  schedule:\n    - cron: '17 3 * * *'\n",
  });
  s.push();
  s.ledger([s.committed(c.sha), s.pushed(c.sha)]);
  s.reviewed(c.sha);
  s.standIn('gh', { [ghKey(c.sha)]: green, 'run list --workflow *': '[]' });

  const r = s.check(s.session([{ bash: 'ls', result: 'README.md' }]));

  const pushes = section(r.stdout, 'Pushes');
  assert.ok(
    pushes.includes(
      `\n  OPEN could not read .github/workflows/broken.yml of ${s.work} at ${c.sha.slice(0, 12)}: Flow sequence in block collection must be sufficiently indented`,
    ),
    pushes,
  );
  assert.match(pushes, /^ {4}CHECK Nightly: no scheduled run since the push/m);
  assert.doesNotMatch(pushes, /draft|empty/i);
  assert.equal(r.status, 1);
});

test('a workflow whose schedule list is empty is no scheduled workflow', () => {
  using s = sandbox();
  const c = s.commitFiles({
    '.github/workflows/none.yml': 'name: None\non:\n  schedule: []\n',
  });
  s.push();
  s.ledger([s.committed(c.sha), s.pushed(c.sha)]);
  s.reviewed(c.sha);
  s.standIn('gh', { [ghKey(c.sha)]: green, 'run list --workflow *': '[]' });

  const r = s.check(s.session([{ bash: 'ls', result: 'README.md' }]));

  assert.doesNotMatch(section(r.stdout, 'Pushes'), /None|scheduled/);
});

test('a workflow whose schedule is not a list of cron entries is open with its file, and the other workflows are still read', () => {
  using s = sandbox();
  const c = s.commitFiles({
    '.github/workflows/map.yml':
      "name: Map\non:\n  schedule:\n    cron: '0 0 * * *'\n",
    '.github/workflows/nightly.yml':
      "name: Nightly\non:\n  schedule:\n    - cron: '17 3 * * *'\n",
  });
  s.push();
  s.ledger([s.committed(c.sha), s.pushed(c.sha)]);
  s.reviewed(c.sha);
  s.standIn('gh', { [ghKey(c.sha)]: green, 'run list --workflow *': '[]' });

  const r = s.check(s.session([{ bash: 'ls', result: 'README.md' }]));

  const pushes = section(r.stdout, 'Pushes');
  assert.ok(
    pushes.includes(
      `\n  OPEN could not read .github/workflows/map.yml of ${s.work} at ${c.sha.slice(0, 12)}: on.schedule is not a list of cron entries`,
    ),
    pushes,
  );
  assert.match(pushes, /^ {4}CHECK Nightly: no scheduled run since the push/m);
  assert.equal(r.status, 1);
});

test('a scheduled run read that hits the REST rate limit is read through gh api graphql, from the check suites of the branch', () => {
  using s = sandbox();
  const c = s.commitFiles({
    '.github/workflows/nightly.yml':
      "name: Nightly\non:\n  schedule:\n    - cron: '17 3 * * *'\n",
  });
  s.push();
  s.run(
    s.work,
    'remote',
    'add',
    'github',
    'https://github.com/example/work.git',
  );
  s.ledger([
    s.committed(c.sha),
    { ...s.pushed(c.sha), ref: 'refs/remotes/github/main' },
  ]);
  s.reviewed(c.sha);
  const run = (event, path, createdAt, conclusion, url) => ({
    status: 'COMPLETED',
    conclusion,
    workflowRun: {
      event,
      url,
      createdAt,
      file: { path },
      workflow: { name: 'Nightly' },
    },
  });
  s.standIn('gh', {
    [ghKey(c.sha)]: green,
    [`run list --workflow nightly.yml --branch main --event schedule --created >=2026-11-26T10:00:00Z --json name,status,conclusion,url,headSha`]:
      {
        stderr: 'HTTP 403: API rate limit exceeded for user ID 1.\n',
        status: 1,
      },
    'api graphql*': JSON.stringify({
      data: {
        repository: {
          ref: {
            target: {
              history: {
                nodes: [
                  {
                    oid: 'abcdef0123456789',
                    checkSuites: {
                      nodes: [
                        run(
                          'schedule',
                          '.github/workflows/nightly.yml',
                          '2026-11-27T03:17:00Z',
                          'FAILURE',
                          'https://ci/9',
                        ),
                        run(
                          'push',
                          '.github/workflows/nightly.yml',
                          '2026-11-27T04:00:00Z',
                          'SUCCESS',
                          'https://ci/10',
                        ),
                        run(
                          'schedule',
                          '.github/workflows/nightly.yml',
                          '2026-11-25T03:17:00Z',
                          'SUCCESS',
                          'https://ci/8',
                        ),
                      ],
                    },
                  },
                ],
              },
            },
          },
        },
      },
    }),
  });

  const r = s.check(s.session([{ bash: 'ls', result: 'README.md' }]));

  assert.match(
    r.stdout,
    / {4}OPEN Nightly: completed failure https:\/\/ci\/9 \(head abcdef012345\)/,
  );
  assert.doesNotMatch(r.stdout, /ci\/10|ci\/8|could not read the scheduled/);
});

test('with no installed-at marker, one open line says the ledger is not installed, the commits and pushes were not read, and how to install it', () => {
  using s = sandbox({ installedAt: null });
  const c = s.commit('a.txt');
  s.ledger([s.committed(c.sha)]);

  const r = s.check(
    s.transcript([
      ['git commit -m x', c.result],
      ['git push origin main', s.push()],
    ]),
  );

  assert.match(section(r.stdout, 'Pushes'), NOT_INSTALLED);
  assert.equal(section(r.stdout, 'Unpushed'), '  not read: no session ledger');
  assert.equal(lastLine(r.stdout), 'Open: 1');
  assert.equal(r.status, 1, r.stderr);
});

test('an installed-at marker that holds no time reads as no install', () => {
  using s = sandbox({ installedAt: 'soon' });

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.match(section(r.stdout, 'Pushes'), NOT_INSTALLED);
  assert.equal(lastLine(r.stdout), 'Open: 1');
});

test('with a ledger hook key missing from git config, the same open line says the ledger is not installed', () => {
  using s = sandbox({ hooks: ['session-ledger-commit'] });
  const c = s.commit('a.txt');
  s.ledger([s.committed(c.sha)]);

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.match(section(r.stdout, 'Pushes'), NOT_INSTALLED);
  assert.equal(lastLine(r.stdout), 'Open: 1');
});

test('a chain id that began before installed-at is open with its start and installed-at; one that began after is not', () => {
  using s = sandbox({ installedAt: '2026-11-26T10:00:30Z' });
  s.standIn('agent-backlog', {
    [listKey('new')]: listed(),
    [listKey('old')]: listed(),
  });
  s.session(
    [{ say: 'working' }, { at: 45 }, { say: 'still working' }],
    [],
    'old',
  );

  const r = s.check(
    s.session(
      [{ derivedFrom: 'old' }, { at: 60 }, { say: 'continuing' }],
      [],
      'new',
    ),
  );

  assert.equal(
    section(r.stdout, 'Pushes'),
    '  OPEN old began 2026-11-26T10:00:00.000Z, before the session ledger was installed (2026-11-26T10:00:30.000Z): its commits and pushes before then were not read; list them with git log --since=2026-11-26T10:00:00.000Z in each repo it worked in, check each is pushed and its CI read, and review each (SKILL.md Finish)\n  none',
  );
  assert.equal(lastLine(r.stdout), 'Open: 1');
});

test('a STALE line whose file has not changed since the review is open and says how to settle it', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.record(join(s.home, 'notes.md'), BEFORE_REVIEW);
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: ~/notes.md:12 — says pushes are parsed from output\n`,
  );

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    `  OPEN ${s.work} ${c.sha.slice(0, 8)}: ~/notes.md:12 — says pushes are parsed from output ${unchanged(c.sha, '~/notes.md:12')}`,
  );
  assert.equal(lastLine(r.stdout), 'Open: 1');
  assert.equal(r.status, 1, r.stderr);
});

test('a STALE line whose file changed after the review is settled: the commit prints one fact line with the count', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.record(join(s.work, 'docs', 'guide.md'), AFTER_REVIEW);
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: docs/guide.md:3 — still names the old file\n`,
  );

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    `  ${s.work} ${c.sha.slice(0, 8)}: 1 stale record settled`,
  );
  assert.equal(lastLine(r.stdout), 'Nothing open.');
  assert.equal(r.status, 0, r.stderr);
});

test('a STALE line that names a backlog item is settled when the item was updated after the review, and open when it was not', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(),
    [showKey(41)]: shown({
      ...shownItem(41),
      updatedAtMs: AFTER_REVIEW.getTime(),
    }),
    [showKey(42)]: shown({
      ...shownItem(42),
      updatedAtMs: BEFORE_REVIEW.getTime(),
    }),
  });
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: #41 — says to parse push ranges\nSTALE: #42 — says to parse push output\n`,
  );

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    [
      `  OPEN ${s.work} ${c.sha.slice(0, 8)}: #42 — says to parse push output ${unchanged(c.sha, '#42')}`,
      `  ${s.work} ${c.sha.slice(0, 8)}: 1 stale record settled`,
    ].join('\n'),
  );
  assert.equal(lastLine(r.stdout), 'Open: 1');
});

test('a STALE line whose file is gone or whose backlog item is done is settled', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(),
    [showKey(41)]: shown({
      ...shownItem(41),
      status: 'done',
      updatedAtMs: BEFORE_REVIEW.getTime(),
    }),
  });
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: docs/gone.md:3 — still names the old file\nSTALE: #41 — says to parse push ranges\n`,
  );

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    `  ${s.work} ${c.sha.slice(0, 8)}: 2 stale records settled`,
  );
  assert.equal(lastLine(r.stdout), 'Nothing open.');
});

test('a STALE line whose record cannot be read is a CHECK line with the reason, never settled', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(),
    [showKey(41)]: { stderr: 'the backlog is locked\n', status: 1 },
  });
  mkdirSync(join(s.work, 'docs'));
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: #41 — says to parse push ranges\nSTALE: docs/ — names the old file\nSTALE: README.md/part.md:2 — names the old file\n`,
  );

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    [
      `  CHECK ${s.work} ${c.sha.slice(0, 8)}: #41 — says to parse push ranges (could not read the record: the backlog is locked)`,
      `  CHECK ${s.work} ${c.sha.slice(0, 8)}: docs/ — names the old file (could not read the record: it is a folder)`,
      `  CHECK ${s.work} ${c.sha.slice(0, 8)}: README.md/part.md:2 — names the old file (could not read the record: ENOTDIR: not a directory, stat '${join(s.work, 'README.md', 'part.md')}')`,
    ].join('\n'),
  );
  assert.equal(lastLine(r.stdout), 'Nothing open. To mark: 3');
  assert.equal(r.status, 0, r.stderr);
});

test('a STALE line whose first word is neither a path nor a backlog item is a CHECK line', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: memory still names the old file\nSTALE: #next — names the old file\nSTALE: ~/other: docs/guide.md:5 — names the old file\n`,
  );

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    [
      `  CHECK ${s.work} ${c.sha.slice(0, 8)}: memory still names the old file`,
      `  CHECK ${s.work} ${c.sha.slice(0, 8)}: #next — names the old file`,
      `  CHECK ${s.work} ${c.sha.slice(0, 8)}: ~/other: docs/guide.md:5 — names the old file`,
    ].join('\n'),
  );
  assert.equal(lastLine(r.stdout), 'Nothing open. To mark: 3');
});

test('a FALSE line in the marks file of a review settles the STALE line it names and no other', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.record(join(s.work, 'docs', 'right.md'), BEFORE_REVIEW);
  s.record(join(s.work, 'docs', 'wrong.md'), BEFORE_REVIEW);
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: docs/right.md:2 — names the old file\nSTALE: docs/wrong.md:3 — names the old file\n`,
  );
  s.marks(c.sha, 'FALSE: docs/right.md:2 — line 2 is a dated history entry\n');

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    [
      `  OPEN ${s.work} ${c.sha.slice(0, 8)}: docs/wrong.md:3 — names the old file ${unchanged(c.sha, 'docs/wrong.md:3')}`,
      `  ${s.work} ${c.sha.slice(0, 8)}: 1 stale record settled`,
    ].join('\n'),
  );
  assert.equal(lastLine(r.stdout), 'Open: 1');
});

test('a FALSE line inside the review file settles nothing', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.record(join(s.work, 'docs', 'guide.md'), BEFORE_REVIEW);
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: docs/guide.md:3 — names the old file\nFALSE: docs/guide.md:3 — line 3 is a dated history entry\n`,
  );

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    `  OPEN ${s.work} ${c.sha.slice(0, 8)}: docs/guide.md:3 — names the old file ${unchanged(c.sha, 'docs/guide.md:3')}`,
  );
});

test('a FALSE line without the line that shows it settles nothing', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.record(join(s.work, 'docs', 'guide.md'), BEFORE_REVIEW);
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: docs/guide.md:3 — names the old file\n`,
  );
  s.marks(c.sha, 'FALSE: docs/guide.md:3\n');

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    `  OPEN ${s.work} ${c.sha.slice(0, 8)}: docs/guide.md:3 — names the old file ${unchanged(c.sha, 'docs/guide.md:3')}`,
  );
});

test('a marks file that cannot be read is an open line that names it, and marks nothing', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.record(join(s.work, 'docs', 'guide.md'), BEFORE_REVIEW);
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: docs/guide.md:3 — names the old file\n`,
  );
  mkdirSync(marksPath(s.home, c.sha));

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    [
      `  OPEN ${s.work} ${c.sha.slice(0, 8)}: could not read ${marksPath(s.home, c.sha)}: EISDIR: illegal operation on a directory, read`,
      `  OPEN ${s.work} ${c.sha.slice(0, 8)}: docs/guide.md:3 — names the old file ${unchanged(c.sha, 'docs/guide.md:3')}`,
    ].join('\n'),
  );
  assert.equal(lastLine(r.stdout), 'Open: 2');
});

test('a marks file without a review leaves the commit not reviewed', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.marks(c.sha, 'FALSE: docs/guide.md:3 — line 3 is a dated history entry\n');

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    `  OPEN ${s.work} ${c.sha}: not reviewed for stale records (run the record reviewer for this full sha, SKILL.md Finish)`,
  );
});

test('a later change of the review file does not move the time of the review', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.record(join(s.work, 'docs', 'fixed.md'), new Date(Date.now() + 3_600_000));
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: docs/fixed.md:1 — names the old file\n`,
  );
  utimesSync(
    join(s.home, '.claude', 'housekeeping', 'reviews', `${c.sha}.md`),
    AFTER_REVIEW,
    AFTER_REVIEW,
  );

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    `  ${s.work} ${c.sha.slice(0, 8)}: 1 stale record settled`,
  );
});

test('a STALE line whose backlog item was not updated since the review is settled by a condition added, answered or met after it, and not by an older one', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  const old = BEFORE_REVIEW.getTime();
  const later = AFTER_REVIEW.getTime();
  const item = (id, condition) =>
    shown({ ...shownItem(id, [condition]), updatedAtMs: old });
  const question = { id: 1, kind: 'decision', question: 'Which name?' };
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(),
    [showKey(41)]: item(41, { ...thirdConsumer, createdAtMs: later }),
    [showKey(42)]: item(42, {
      ...question,
      createdAtMs: old,
      answer: { text: 'the new one', answeredAtMs: later },
      state: 'met',
    }),
    [showKey(43)]: item(43, {
      ...thirdConsumer,
      createdAtMs: old,
      met: { note: 'third', metAtMs: later },
      state: 'met',
    }),
    [showKey(44)]: item(44, {
      ...question,
      createdAtMs: old,
      answer: null,
      state: 'not-met',
    }),
  });
  s.review(
    c.sha,
    `REVIEW ${c.sha}\n${[41, 42, 43, 44].map((id) => `STALE: #${id} — says to wait\n`).join('')}`,
  );

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    [
      `  OPEN ${s.work} ${c.sha.slice(0, 8)}: #44 — says to wait ${unchanged(c.sha, '#44')}`,
      `  ${s.work} ${c.sha.slice(0, 8)}: 3 stale records settled`,
    ].join('\n'),
  );
});

test('the short form shows each open STALE line whole and does not count the settled ones', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.record(join(s.work, 'docs', 'fixed.md'), AFTER_REVIEW);
  s.record(join(s.work, 'docs', 'open.md'), BEFORE_REVIEW);
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: docs/fixed.md:1 — names the old file\nSTALE: docs/open.md:2 — names the old file\n`,
  );

  const r = s.check(s.transcript([['ls', 'README.md']]), []);

  assert.equal(
    r.stdout,
    [
      'Stale records',
      `  OPEN ${s.work} ${c.sha.slice(0, 8)}: docs/open.md:2 — names the old file ${unchanged(c.sha, 'docs/open.md:2')}`,
      'Open: 1',
      '',
    ].join('\n'),
  );
});

test('a commit whose review is none prints no stale record', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);
  s.review(c.sha, `REVIEW ${c.sha}\nnone\n`);

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(section(r.stdout, 'Stale records'), '  none');
  assert.equal(lastLine(r.stdout), 'Nothing open.');
});

test('a commit with no review is open as not reviewed for stale records, named by the full sha its review must have', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha)]);

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    `  OPEN ${s.work} ${c.sha}: not reviewed for stale records (run the record reviewer for this full sha, SKILL.md Finish)`,
  );
  assert.equal(lastLine(r.stdout), 'Open: 1');
  assert.equal(r.status, 1);
});

test('a review whose first line is not REVIEW <its sha> is open as unreadable, and so is one with no STALE line and no none', () => {
  using s = sandbox();
  const wrong = s.commit('a.txt');
  const empty = s.commit('b.txt');
  s.push();
  s.ledger([s.committed(wrong.sha), s.committed(empty.sha)]);
  s.review(wrong.sha, `REVIEW ${empty.sha}\nSTALE: x — y\n`);
  s.review(empty.sha, `REVIEW ${empty.sha}\n`);
  const file = (sha) =>
    join(s.home, '.claude', 'housekeeping', 'reviews', `${sha}.md`);

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    [
      `  OPEN ${s.work} ${wrong.sha.slice(0, 8)}: unreadable review ${file(wrong.sha)}: it must start with "REVIEW ${wrong.sha}", then STALE lines or none`,
      `  OPEN ${s.work} ${empty.sha.slice(0, 8)}: unreadable review ${file(empty.sha)}: it must start with "REVIEW ${empty.sha}", then STALE lines or none`,
    ].join('\n'),
  );
  assert.equal(lastLine(r.stdout), 'Open: 2');
});

test('a commit that answers a review and changes only the records its STALE lines name is not listed as not reviewed', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: docs/guide.md:3 — still names a.txt's old name\nSTALE: ${join(s.work, 'AGENTS.md')}:1 — says a.txt is optional\nSTALE: #5831 — still says to add a.txt\n`,
  );
  const fix = s.commitFiles(
    { 'docs/guide.md': 'new name\n', 'AGENTS.md': 'a.txt is required\n' },
    `docs: fix the stale records\n\nAnswers-review: ${c.sha}`,
  );
  utimesSync(join(s.work, 'docs', 'guide.md'), AFTER_REVIEW, AFTER_REVIEW);
  utimesSync(join(s.work, 'AGENTS.md'), AFTER_REVIEW, AFTER_REVIEW);
  s.push();
  s.ledger([s.committed(c.sha), s.committed(fix.sha)]);
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(),
    [showKey(5831)]: shown({
      ...shownItem(5831),
      updatedAtMs: BEFORE_REVIEW.getTime(),
    }),
  });

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    [
      `  OPEN ${s.work} ${c.sha.slice(0, 8)}: #5831 — still says to add a.txt ${unchanged(c.sha, '#5831')}`,
      `  ${s.work} ${c.sha.slice(0, 8)}: 2 stale records settled`,
      `  ${s.work} ${fix.sha.slice(0, 8)}: answers a review and changes only the records its STALE lines name`,
    ].join('\n'),
  );
});

test('a commit that names a review but changes a file no STALE line of it names is open as not reviewed, with that file', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.review(
    c.sha,
    `REVIEW ${c.sha}\nSTALE: docs/guide.md:3 — still names a.txt's old name\n`,
  );
  const fix = s.commitFiles(
    { 'docs/guide.md': 'new name\n', 'b.txt': 'more work\n' },
    `docs: fix the stale records\n\nAnswers-review: ${c.sha}`,
  );
  utimesSync(join(s.work, 'docs', 'guide.md'), AFTER_REVIEW, AFTER_REVIEW);
  s.push();
  s.ledger([s.committed(c.sha), s.committed(fix.sha)]);

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    [
      `  ${s.work} ${c.sha.slice(0, 8)}: 1 stale record settled`,
      `  OPEN ${s.work} ${fix.sha}: not reviewed for stale records: it answers ${c.sha.slice(0, 8)}, but changes b.txt, which no STALE line of that review names (run the record reviewer for this full sha, SKILL.md Finish)`,
    ].join('\n'),
  );
  assert.equal(lastLine(r.stdout), 'Open: 1');
});

test('a commit whose Answers-review names a review with no STALE line is open as not reviewed', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.reviewed(c.sha);
  const fix = s.commitFiles(
    { 'docs/guide.md': 'new name\n' },
    `docs: fix\n\nAnswers-review: ${c.sha}`,
  );
  s.push();
  s.ledger([s.committed(c.sha), s.committed(fix.sha)]);

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Stale records'),
    `  OPEN ${s.work} ${fix.sha}: not reviewed for stale records: its Answers-review ${c.sha} names no review with STALE lines (run the record reviewer for this full sha, SKILL.md Finish)`,
  );
});

const runLogPath = (s, id) =>
  join(s.home, '.claude', 'housekeeping', 'runs', `${id}.log`);
const runLog = (s, id) => readFileSync(runLogPath(s, id), 'utf8');
const block = (ids, out) =>
  String.raw`=== \d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z close-check ${ids}\n` +
  RegExp.escape(out);

test("a run appends one block to the run log of the chain's first id: a header with the chain ids, then the full form", () => {
  using s = sandbox();
  s.standIn('agent-backlog', {
    [listKey('new')]: listed(),
    [listKey('old')]: listed(),
  });
  s.session([{ prompt: 'ship it' }], [], 'old');

  const r = s.check(
    s.session([{ derivedFrom: 'old' }, { prompt: 'continue' }], [], 'new'),
  );

  assert.match(
    runLog(s, 'new'),
    new RegExp(`^${block('new,old', fullForm(r.stdout))}$`),
  );
  assert.equal(lastLine(r.stdout), 'Nothing open. To mark: 2');
  assert.equal(r.status, 0, r.stderr);
});

test('a second run appends a second block after the first', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.ledger([s.committed(c.sha)]);
  const transcript = s.transcript([['ls', 'README.md']]);
  const first = s.check(transcript);
  s.reviewed(c.sha);

  const second = s.check(transcript);

  assert.notEqual(first.stdout, second.stdout);
  assert.match(
    runLog(s, 'session'),
    new RegExp(
      `^${block('session', fullForm(first.stdout))}${block('session', fullForm(second.stdout))}$`,
    ),
  );
  assert.equal(second.status, 1, second.stderr);
});

test('a run log that cannot be written is one open line naming its path; the rest of the output is printed', () => {
  using s = sandbox();
  mkdirSync(join(s.home, '.claude', 'housekeeping'), { recursive: true });
  writeFileSync(
    join(s.home, '.claude', 'housekeeping', 'runs'),
    'a file where the folder should be',
  );

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.match(
    section(r.stdout, 'Run log'),
    new RegExp(
      `^  OPEN could not append to ${RegExp.escape(join(s.home, '.claude', 'housekeeping', 'runs', 'session.log'))}: `,
    ),
  );
  assert.match(
    r.stdout,
    /^Open: 1\nRun log\n {2}OPEN could not append to .*\nEvery line follows:\nSession\n {2}session\nPushes\n {2}none\n/,
  );
  assert.equal(lastLine(r.stdout), 'Open: 1');
  assert.equal(r.status, 1);
});

test('with the ledger installed, no ledger file is a session with no commit and no push: nothing open', () => {
  using s = sandbox();

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(section(r.stdout, 'Pushes'), '  none');
  assert.equal(section(r.stdout, 'Unpushed'), '  none');
  assert.equal(lastLine(r.stdout), 'Nothing open.');
  assert.equal(r.status, 0, r.stderr);
});

test('a push whose gh run list hits the REST rate limit reads its CI through gh api graphql, which has its own quota', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.run(
    s.work,
    'remote',
    'add',
    'github',
    'https://github.com/example/work.git',
  );
  s.ledger([
    s.committed(c.sha),
    { ...s.pushed(c.sha), ref: 'refs/remotes/github/main' },
  ]);
  s.reviewed(c.sha);
  s.standIn('gh', {
    [ghKey(c.sha)]: {
      stderr:
        'failed to get runs: HTTP 403: API rate limit exceeded for user ID 1.\n',
      status: 1,
    },
    'api graphql*': JSON.stringify({
      data: {
        repository: {
          object: {
            checkSuites: {
              nodes: [
                {
                  status: 'COMPLETED',
                  conclusion: 'SUCCESS',
                  workflowRun: {
                    url: 'https://ci/1',
                    workflow: { name: 'CI' },
                  },
                },
              ],
            },
          },
        },
      },
    }),
  });

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.match(r.stdout, / {2}CI: completed success https:\/\/ci\/1/);
  assert.doesNotMatch(r.stdout, /could not read CI/);
  assert.equal(lastLine(r.stdout), 'Nothing open.');
  assert.equal(r.status, 0, r.stderr);
});

test('a missing gh is an open item, not silence', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  // The push went to a GitHub remote, so it has CI to read (a remote on disk has none).
  s.run(
    s.work,
    'remote',
    'add',
    'github',
    'https://github.com/example/work.git',
  );
  s.ledger([
    s.committed(c.sha),
    { ...s.pushed(c.sha), ref: 'refs/remotes/github/main' },
  ]);
  s.reviewed(c.sha);

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.match(
    r.stdout,
    new RegExp(
      `OPEN could not read CI for ${c.sha.slice(0, 12)}: gh not found`,
    ),
  );
  assert.equal(lastLine(r.stdout), 'Open: 1');
  assert.equal(r.status, 1);
});

test('a push to a remote that is a folder on disk has no CI: printed as no CI, not open, when gh cannot read it', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  s.ledger([s.committed(c.sha), s.pushed(c.sha)]);
  s.reviewed(c.sha);

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.match(
    r.stdout,
    new RegExp(
      `main ${c.sha.slice(0, 12)}\\n    no CI: origin is a local repository \\(${join(s.root, 'remote.git')}\\)\\n`,
    ),
  );
  assert.doesNotMatch(r.stdout, /could not read CI/);
  assert.equal(lastLine(r.stdout), 'Nothing open.');
});

test('a push from a repo path that no longer exists is open as repo path not found, not gh not found', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.push();
  const gone = join(s.root, 'gone');
  s.ledger([s.pushed(c.sha, gone)]);

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.match(
    r.stdout,
    new RegExp(
      `${gone} main ${c.sha.slice(0, 12)}\\n    OPEN repo path not found: ${gone}\\n`,
    ),
  );
  assert.doesNotMatch(r.stdout, /gh not found/);
  assert.equal(lastLine(r.stdout), 'Open: 1');
});

test("the session's unpushed commit is open and a peer's unpushed commit is not listed", () => {
  using s = sandbox();
  const mine = s.commit('mine.txt');
  const peer = s.commit('peer.txt');
  s.ledger([s.committed(mine.sha)]);
  s.reviewed(mine.sha);

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.match(
    r.stdout,
    new RegExp(`OPEN ${s.work} main ${mine.sha.slice(0, 12)} add mine.txt`),
  );
  assert.doesNotMatch(r.stdout, new RegExp(peer.sha.slice(0, 7)));
  assert.equal(lastLine(r.stdout), 'Open: 1');
  assert.equal(r.status, 1);
});

// After a /clear the context gets a new CLAUDE_CODE_SESSION_ID and the new transcript names the old one
// (round 3, 2026-11-26: bdbfc940-… derived from 4e0ac864-…).
test('a session after /clear lists the commits, pushes, items and requests of the session it was derived from', () => {
  using s = sandbox();
  const pushedCommit = s.commit('a.txt');
  s.push();
  const unpushed = s.commit('b.txt');
  s.ledger(
    [
      s.committed(pushedCommit.sha),
      s.pushed(pushedCommit.sha),
      s.committed(unpushed.sha),
    ],
    'old',
  );
  s.standIn('gh', { [ghKey(pushedCommit.sha)]: green });
  s.standIn('agent-backlog', {
    [listKey('new')]: listed(),
    [listKey('old')]: listed(sessionItem(41)),
    [showKey(41)]: shown(shownItem(41)),
  });
  s.session([{ prompt: 'ship round 3' }], [], 'old');

  const r = s.check(
    s.session([{ derivedFrom: 'old' }, { prompt: 'continue' }], [], 'new'),
  );

  assert.equal(section(r.stdout, 'Session'), '  new\n  old');
  assert.equal(
    section(r.stdout, 'Pushes'),
    `  ${s.work} main ${pushedCommit.sha.slice(0, 12)}\n    CI: completed success https://ci/1`,
  );
  assert.equal(
    section(r.stdout, 'Unpushed'),
    `  OPEN ${s.work} main ${unpushed.sha.slice(0, 12)} add b.txt`,
  );
  assert.equal(
    section(r.stdout, 'Filed'),
    '  1 item you filed in this session (agent-backlog items list --session new --all)',
  );
  assert.equal(
    section(r.stdout, 'Requests'),
    '  CHECK ship round 3\n  CHECK continue',
  );
});

test('a session derived from an id whose transcript is gone is open for that id, and its ledger is still read', () => {
  using s = sandbox();
  const c = s.commit('a.txt');
  s.ledger([s.committed(c.sha)], 'old');
  s.reviewed(c.sha);
  s.standIn('agent-backlog', {
    [listKey('new')]: listed(),
    [listKey('old')]: listed(),
  });

  const r = s.check(
    s.session([{ derivedFrom: 'old' }, { say: 'continuing' }], [], 'new'),
  );

  assert.equal(
    section(r.stdout, 'Session'),
    '  new\n  OPEN old: no transcript found, its calls not read',
  );
  assert.equal(
    section(r.stdout, 'Unpushed'),
    `  OPEN ${s.work} main ${c.sha.slice(0, 12)} add a.txt`,
  );
  assert.equal(lastLine(r.stdout), 'Open: 2');
});

// An item as `items list --session <id> --json` prints it, and as `items inspect <id> --json` prints it (agent-backlog
// d8799aefa; its sessionEvents' actions are the stored write names, not the command words).
const sessionItem = (id, readiness = 'ready', actions = ['add']) => ({
  id,
  title: `item ${id}`,
  repositoryName: 'work',
  status: readiness === 'done' ? 'done' : 'open',
  readiness,
  sessionEvents: actions.map((action, n) => ({
    action,
    atMs: 1795000000000 + n,
  })),
});
const shownItem = (id, conditions = []) => ({
  id,
  title: `item ${id}`,
  repositoryName: 'work',
  status: 'open',
  readiness: 'ready',
  conditions,
});
const untilMet = {
  id: 1,
  itemId: 41,
  kind: 'until',
  text: 'a third consumer',
  met: { note: 'third', metAtMs: 1795000000000 },
  state: 'met',
};
// A waiting item as `items inspect --json` prints it, and its conditions in the shapes `conditions list --json` gives.
const waitingItem = (id, conditions) => ({
  ...shownItem(id, conditions),
  readiness: 'waiting',
});
const until = (id, text) => ({
  id,
  itemId: 43,
  kind: 'until',
  text,
  met: null,
  state: 'not-met',
});
const thirdConsumer = until(2, 'a third consumer');
const blockedBy = (id, blockingItemId, done = false) => ({
  id,
  itemId: 43,
  kind: 'blocked-by',
  blockingItemId,
  blockingItemDone: done,
  state: done ? 'met' : 'not-met',
});
const blocker = (id, readiness) => ({
  ...shownItem(id),
  status: readiness === 'done' ? 'done' : 'open',
  readiness,
});

test("each of the session's ready items with a condition is open and says how to settle it; its waiting and done items are not listed there", () => {
  using s = sandbox();
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(
      sessionItem(41),
      sessionItem(43, 'waiting', ['wait']),
      sessionItem(44, 'done', ['done']),
    ),
    [showKey(41)]: shown(shownItem(41, [untilMet])),
    [showKey(43)]: shown(waitingItem(43, [thirdConsumer])),
  });

  const r = s.check(
    s.transcript([
      [
        'agent-backlog items create --title "item 41" --kind defect --work-type internal --event "a third consumer"',
        '',
      ],
    ]),
  );

  assert.equal(
    section(r.stdout, 'Ready items'),
    '  OPEN #41 item 41 (work): start it if the user asked for this work in the session, or record on the item why it waits (agent-backlog conditions add 41 --question "<question for the user>" | --event "<what must happen>" | --blocked-by <item>)',
  );
  assert.doesNotMatch(section(r.stdout, 'Ready items'), /#43|#44/);
  assert.doesNotMatch(r.stdout, /#44/);
  assert.equal(lastLine(r.stdout), 'Open: 1');
  assert.equal(r.status, 1);
});

test('the items the session filed are one fact line with their count, nothing to mark in either form; an item it only updated is not counted', () => {
  using s = sandbox();
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(
      sessionItem(41),
      sessionItem(42, 'ready', ['add', 'update']),
      sessionItem(45, 'ready', ['update']),
    ),
    [showKey(41)]: shown(shownItem(41)),
    [showKey(42)]: shown(shownItem(42)),
    [showKey(45)]: shown(shownItem(45)),
  });
  const file = s.transcript([['ls', 'README.md']]);

  const all = s.check(file);
  const short = s.check(file, []);

  assert.equal(
    section(all.stdout, 'Filed'),
    '  2 items you filed in this session (agent-backlog items list --session session --all)',
  );
  assert.equal(lastLine(all.stdout), 'Nothing open.');
  assert.equal(all.status, 0, all.stderr);
  assert.equal(short.stdout, 'Nothing open.\n');
});

test('a session that filed no item prints none under Filed', () => {
  using s = sandbox();
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(sessionItem(45, 'ready', ['update'])),
    [showKey(45)]: shown(shownItem(45)),
  });

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(section(r.stdout, 'Filed'), '  none');
});

test('a filed item whose conditions cannot be read is open, and is still counted under Filed', () => {
  using s = sandbox();
  s.standIn('agent-backlog', { [listKey('session')]: listed(sessionItem(41)) });

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Ready items'),
    '  OPEN could not read the conditions of #41: unexpected call: agent-backlog items inspect 41 --json\n  none',
  );
  assert.equal(
    section(r.stdout, 'Filed'),
    '  1 item you filed in this session (agent-backlog items list --session session --all)',
  );
  assert.equal(r.status, 1, r.stderr);
});

// #5834: an add whose JSON result a jq stage reshaped printed no card, so the old output parser missed #5833.
test('an item added through a jq pipe is counted under Filed', () => {
  using s = sandbox();
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(sessionItem(41)),
    [showKey(41)]: shown(shownItem(41)),
  });

  const r = s.check(
    s.transcript([
      [
        'agent-backlog items create --title "item 41" --kind defect --work-type internal --json | jq -r \'"#\\(.item.id) \\(.item.title)"\'',
        '#41 item 41\n',
      ],
    ]),
  );

  assert.equal(
    section(r.stdout, 'Filed'),
    '  1 item you filed in this session (agent-backlog items list --session session --all)',
  );
});

test("a failed read of the session's backlog items is open", () => {
  using s = sandbox();
  s.standIn('agent-backlog', {});

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Ready items'),
    '  OPEN could not read the backlog items of session session: unexpected call: agent-backlog items list --session session --all --json\n  none',
  );
  assert.equal(lastLine(r.stdout), 'Open: 1');
});

// #8952: #8889 waited on zukhruf #8921, which was ready with no session working on it.
test('a waiting item whose blocker is ready and named by no live session is open, under its item in the short form', () => {
  using s = sandbox();
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(sessionItem(43, 'waiting', ['wait'])),
    [showKey(43)]: shown(waitingItem(43, [blockedBy(1, 50)])),
    [showKey(50)]: shown(blocker(50, 'ready')),
  });

  const r = s.check(s.transcript([['ls', 'README.md']]), []);

  assert.equal(
    r.stdout,
    [
      'Waiting items',
      '  #43 item 43 (work)',
      '    OPEN blocked by #50 item 50 (work): open, ready; no session changed in the last 12 hours names #50',
      'Open: 1',
      '',
    ].join('\n'),
  );
  assert.equal(r.status, 1, r.stderr);
});

test("a ready blocker that a live session's transcript names is printed with that session, not open; the session's own transcript does not count", () => {
  using s = sandbox();
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(sessionItem(43, 'waiting', ['wait'])),
    [showKey(43)]: shown(waitingItem(43, [blockedBy(1, 50), blockedBy(2, 51)])),
    [showKey(50)]: shown(blocker(50, 'ready')),
    [showKey(51)]: shown(blocker(51, 'ready')),
  });
  const project = join(s.home, '.claude', 'projects', '-peer');
  mkdirSync(project, { recursive: true });
  writeFileSync(
    join(project, 'peer.jsonl'),
    `${JSON.stringify({
      type: 'user',
      cwd: '/peer/repo',
      timestamp: SESSION_START,
      message: { role: 'user', content: 'take #50 now; #510 is not it' },
    })}\n`,
  );
  writeFileSync(
    join(project, 'session.jsonl'),
    `${JSON.stringify({ type: 'user', cwd: s.work, message: { role: 'user', content: 'wait on #51' } })}\n`,
  );

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.match(
    section(r.stdout, 'Waiting items'),
    /^ {2}#43 item 43 \(work\)\n {4}blocked by #50 item 50 \(work\): open, ready; named by session peer in \/peer\/repo \(changed \S+\)\n {4}OPEN blocked by #51 item 51 \(work\): open, ready; no session changed in the last 12 hours names #51$/,
  );
  assert.equal(lastLine(r.stdout), 'Open: 1');
});

test('an until condition that names no item, version, user act or third consumer is open as no trigger named', () => {
  using s = sandbox();
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(sessionItem(43, 'waiting', ['wait'])),
    [showKey(43)]: shown(
      waitingItem(43, [
        until(1, 'no running session was started from the nix package'),
        thirdConsumer,
        until(3, "Ezz's go to extract"),
      ]),
    ),
  });

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Waiting items'),
    [
      '  #43 item 43 (work)',
      '    OPEN until "no running session was started from the nix package": no trigger named',
      '    until "a third consumer"',
      `    until "Ezz's go to extract"`,
    ].join('\n'),
  );
  assert.equal(lastLine(r.stdout), 'Open: 1');
});

// #8952: #8916 waited on an @zukhruf/shell release that npm already had.
test('an until condition whose named item is done, or whose named version npm has, is open as met, not resolved', () => {
  using s = sandbox();
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(sessionItem(43, 'waiting', ['wait'])),
    [showKey(43)]: shown(
      waitingItem(43, [
        until(1, 'the release that holds #50 part 5 is on npm'),
        until(2, 'npm has @x/shell@>0.8.611 with the async walk'),
        until(3, 'a released hub contains huggingface.js PR #2989 and #51'),
        until(4, 'npm has @x/shell@>9.0.0'),
      ]),
    ),
    [showKey(50)]: shown(blocker(50, 'done')),
    [showKey(51)]: shown(blocker(51, 'waiting')),
  });
  s.standIn('npm', {
    'view @x/shell@>0.8.611 version --json':
      '[\n  "0.8.612",\n  "0.8.613"\n]\n',
    'view @x/shell@>9.0.0 version --json': '"9.0.1"\n',
  });

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Waiting items'),
    [
      '  #43 item 43 (work)',
      '    OPEN until "the release that holds #50 part 5 is on npm": met, not resolved: #50 is done (agent-backlog conditions resolve 1 --message <what happened>)',
      '    OPEN until "npm has @x/shell@>0.8.611 with the async walk": met, not resolved: npm has @x/shell@0.8.613 (agent-backlog conditions resolve 2 --message <what happened>)',
      '    until "a released hub contains huggingface.js PR #2989 and #51": #51 is open',
      '    OPEN until "npm has @x/shell@>9.0.0": met, not resolved: npm has @x/shell@9.0.1 (agent-backlog conditions resolve 4 --message <what happened>)',
    ].join('\n'),
  );
  assert.equal(lastLine(r.stdout), 'Open: 3');
});

test("a waiting item's met conditions are shown as done, not open, beside the one it still waits on", () => {
  using s = sandbox();
  s.standIn('agent-backlog', {
    [listKey('session')]: listed(sessionItem(43, 'waiting', ['wait'])),
    [showKey(43)]: shown(
      waitingItem(43, [
        blockedBy(1, 50, true),
        {
          id: 2,
          itemId: 43,
          kind: 'published',
          packageName: '@x/shell',
          range: '>0.8.611',
          check: {
            state: 'met',
            detail: '@x/shell@0.8.613 is published',
            checkedAtMs: 1795000000000,
          },
          state: 'met',
        },
        { ...untilMet, id: 3 },
        blockedBy(4, 51),
      ]),
    ),
    [showKey(51)]: shown(blocker(51, 'waiting')),
  });

  const r = s.check(s.transcript([['ls', 'README.md']]));

  assert.equal(
    section(r.stdout, 'Waiting items'),
    [
      '  #43 item 43 (work)',
      '    done: blocked by #50, which is done',
      '    done: published @x/shell@>0.8.611: @x/shell@0.8.613 is published',
      '    done: until "a third consumer": third',
      '    blocked by #51 item 51 (work): open, waiting; no session changed in the last 12 hours names #51',
    ].join('\n'),
  );
  assert.equal(lastLine(r.stdout), 'Nothing open.');
  assert.equal(r.status, 0, r.stderr);
});

test('a transcript that does not exist is a read error, exit 2', () => {
  using s = sandbox();

  const r = s.check(join(s.root, 'missing.jsonl'));

  assert.equal(
    r.stderr,
    `close-check: could not read the transcript: ${join(s.root, 'missing.jsonl')}\n`,
  );
  assert.equal(r.status, 2);
});

// A subagent's calls are the session's work: a duty list that skipped them would hide its edits and test runs.
test('a subagent transcript that cannot be read is a read error, exit 2', () => {
  using s = sandbox();
  const file = s.session(
    [{ bash: 'ls', result: 'README.md' }],
    [{ bash: 'ls', result: 'README.md' }],
  );
  const subagent = join(s.root, 'session', 'subagents', 'agent-1.jsonl');
  chmodSync(subagent, 0o000);

  const r = s.check(file);

  assert.match(r.stderr, new RegExp(RegExp.escape(subagent)));
  assert.equal(r.status, 2);
});

test('the docs of a package the session committed to, that its commits did not change, are listed to mark', () => {
  using s = sandbox();
  s.commitFiles({
    'AGENTS.md': 'rules',
    'packages/p/package.json': '{"name":"p"}',
    'packages/p/README.md': 'p',
    'packages/p/CONTEXT.md': 'words',
    'packages/p/docs/adr/0001-a.md': 'adr',
    'packages/p/docs/adr/0002-b.md': 'adr',
    'packages/p/docs/adr/README.txt': 'not an adr',
    'packages/q/package.json': '{"name":"q"}',
    'packages/q/README.md': 'q',
  });
  s.push();
  const c = s.commitFiles({
    'packages/p/src/a.ts': 'export const a = 1;',
    'packages/p/CONTEXT.md': 'new words',
  });
  s.push();
  s.ledger([s.committed(c.sha), s.pushed(c.sha)]);
  s.reviewed(c.sha);
  s.standIn('gh', { [ghKey(c.sha)]: green });

  const r = s.check(s.session([{ bash: 'ls', result: 'README.md' }]));

  assert.equal(
    section(r.stdout, 'Docs of changed packages'),
    [
      `  ${s.work}`,
      '    CHECK packages/p/README.md',
      '    CHECK packages/p/docs/adr (2 decisions): a decision this change overturns gets a status paragraph',
      '    CHECK AGENTS.md',
    ].join('\n'),
  );
  // The committed package had no test run after its commit: Tests of touched packages holds the one open line.
  assert.equal(lastLine(r.stdout), 'Open: 1 To mark: 3');
});

test("a package's ADR folder stays one line when the session changed some of its ADRs, and says how many", () => {
  using s = sandbox();
  s.commitFiles({
    'packages/p/package.json': '{"name":"p"}',
    'packages/p/docs/adr/0001-a.md': 'adr',
    'packages/p/docs/adr/0002-b.md': 'adr',
    'packages/p/docs/adr/0003-c.md': 'adr',
  });
  s.push();
  const first = s.commitFiles({
    'packages/p/src/a.ts': 'export const a = 1;',
    'packages/p/docs/adr/0001-a.md': 'Superseded.\n\nadr',
  });
  const second = s.commitFiles({
    'packages/p/docs/adr/0004-d.md': 'new decision',
  });
  s.ledger([s.committed(first.sha), s.committed(second.sha)]);

  const r = s.check(s.session([{ bash: 'ls', result: 'README.md' }]));

  assert.equal(
    section(r.stdout, 'Docs of changed packages'),
    `  ${s.work}\n    CHECK packages/p/docs/adr (4 decisions, 2 changed by this session): a decision this change overturns gets a status paragraph`,
  );
});

// R30 (#7514): a package the session edited and has not committed yet still owes its docs a look.
test('the docs of a package the session edited but did not commit are listed to mark, but a doc it edited', () => {
  using s = sandbox();
  s.commitFiles({
    'packages/p/package.json': '{"name":"p"}',
    'packages/p/README.md': 'p',
    'packages/p/CONTEXT.md': 'words',
    'packages/p/src/a.ts': '1',
  });

  const r = s.check(
    s.session([
      {
        tool: 'Edit',
        input: {
          file_path: join(s.work, 'packages/p/src/a.ts'),
          old_string: '1',
          new_string: '2',
        },
      },
      {
        tool: 'Edit',
        input: {
          file_path: join(s.work, 'packages/p/CONTEXT.md'),
          old_string: 'words',
          new_string: 'new words',
        },
      },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Docs of changed packages'),
    `  ${s.work}\n    CHECK packages/p/README.md`,
  );
});

// #7528: the repo's own AGENTS.md and CLAUDE.md are the root package's too; a line each, not two.
test('a repo whose root is a package lists its AGENTS.md and CLAUDE.md once', () => {
  using s = sandbox();
  s.commitFiles({
    'package.json': '{"name":"r"}',
    'AGENTS.md': 'rules',
    'CLAUDE.md': 'more rules',
    'src/a.ts': '1',
  });

  const r = s.check(
    s.session([
      {
        tool: 'Edit',
        input: {
          file_path: join(s.work, 'src/a.ts'),
          old_string: '1',
          new_string: '2',
        },
      },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Docs of changed packages'),
    [
      `  ${s.work}`,
      '    CHECK README.md',
      '    CHECK AGENTS.md',
      '    CHECK CLAUDE.md',
    ].join('\n'),
  );
});

test('a package edited after its last test run is open, exit 1', () => {
  using s = sandbox();
  s.commitFiles({
    'packages/p/package.json': '{"name":"@x/p"}',
    'packages/p/src/a.ts': '1',
  });
  const file = join(s.work, 'packages/p/src/a.ts');

  const r = s.check(
    s.session([
      {
        tool: 'Edit',
        input: { file_path: file, old_string: '1', new_string: '2' },
      },
      { bash: `cd ${s.work} && npx nx run @x/p:test`, result: 'pass' },
      {
        tool: 'Edit',
        input: { file_path: file, old_string: '2', new_string: '3' },
      },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Tests of touched packages'),
    `  OPEN ${join(s.work, 'packages/p')}: no test ran after the last edit (src/a.ts)`,
  );
  assert.equal(r.status, 1);
});

test("a test run for the package after its last edit, in a subagent's transcript, closes it", () => {
  using s = sandbox();
  s.commitFiles({
    'packages/p/package.json': '{"name":"@x/p"}',
    'packages/p/src/a.ts': '1',
  });

  const r = s.check(
    s.session(
      [
        {
          tool: 'Write',
          input: {
            file_path: join(s.work, 'packages/p/src/a.ts'),
            content: '2',
          },
        },
      ],
      [
        { at: 5 },
        {
          bash: `cd ${join(s.work, 'packages/p')} && node --test src/`,
          result: 'pass',
        },
      ],
    ),
  );

  assert.equal(
    section(r.stdout, 'Tests of touched packages'),
    `  ${join(s.work, 'packages/p')}: a test ran after the last edit`,
  );
  assert.equal(lastLine(r.stdout), 'Nothing open.');
});

// A test run from the repo root after the package's last edit, that reaches the package by its name or by nx's whole repo.
function assertRunClosesEdit(command) {
  using s = sandbox();
  s.commitFiles({
    'packages/p/package.json': '{"name":"@x/p"}',
    'packages/p/src/a.ts': '1',
  });

  const r = s.check(
    s.session([
      {
        tool: 'Edit',
        input: {
          file_path: join(s.work, 'packages/p/src/a.ts'),
          old_string: '1',
          new_string: '2',
        },
      },
      { bash: `cd ${s.work} && ${command}`, result: 'pass' },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Tests of touched packages'),
    `  ${join(s.work, 'packages/p')}: a test ran after the last edit`,
  );
}

test('a test run that names the package as an nx project closes its edit', () =>
  assertRunClosesEdit('npx nx run @x/p:test --skip-nx-cache'));
test('nx affected with the test target closes the edit of every package in its repo', () =>
  assertRunClosesEdit('npx nx affected -t lint test --base=HEAD~1'));
// #7528: a comma list of targets runs each, and `nx -t` is nx's run-many.
test('nx run-many -t lint,test runs the test target and closes the edit of every package in its repo', () =>
  assertRunClosesEdit('npx nx run-many -t lint,test'));
test('nx -t lint,test is nx run-many: it runs the test target and closes the edit of every package in its repo', () =>
  assertRunClosesEdit('npx nx -t lint,test'));

// One message with several calls, as Claude Code wrote one on 2026-11-27: an entry per call under the message's id,
// streamed 1.7 s apart, then the calls run in order, so the Edit's result comes back 37 s before the test's.
test('an edit and a test run made in one message: the test ran after the edit, and closes it', () => {
  using s = sandbox();
  s.commitFiles({
    'packages/p/package.json': '{"name":"@x/p"}',
    'packages/p/src/a.ts': '1',
  });
  const file = join(s.root, 'session.jsonl');
  const at = (ms) =>
    new Date(Date.UTC(2026, 10, 26, 10, 0, 0) + ms).toISOString();
  const call = (id, name, input, ms) => ({
    type: 'assistant',
    cwd: s.work,
    timestamp: at(ms),
    message: {
      id: 'msg_01',
      role: 'assistant',
      content: [{ type: 'tool_use', id, name, input }],
    },
  });
  const result = (id, detail, ms) => ({
    type: 'user',
    cwd: s.work,
    timestamp: at(ms),
    toolUseResult: detail,
    message: {
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }],
    },
  });
  const edited = join(s.work, 'packages/p/src/a.ts');
  writeFileSync(
    file,
    [
      call(
        'toolu_edit',
        'Edit',
        { file_path: edited, old_string: '1', new_string: '2' },
        720,
      ),
      call(
        'toolu_test',
        'Bash',
        { command: `cd ${s.work} && npx nx run @x/p:test` },
        2424,
      ),
      result(
        'toolu_edit',
        { filePath: edited, oldString: '1', newString: '2' },
        8795,
      ),
      result(
        'toolu_test',
        { stdout: 'pass', stderr: '', interrupted: false },
        46190,
      ),
    ]
      .map((entry) => JSON.stringify(entry))
      .join('\n'),
  );

  const r = s.check(file);

  assert.equal(
    section(r.stdout, 'Tests of touched packages'),
    `  ${join(s.work, 'packages/p')}: a test ran after the last edit`,
  );
});

// R11 (#7514): the edit was a `sed -i` the session committed; no Edit call names the file.
test('a file a session commit changed through Bash, with no test run after, is open with the file and its commit', () => {
  using s = sandbox();
  s.commitFiles({
    'packages/p/package.json': '{"name":"@x/p"}',
    'packages/p/src/a.ts': '1',
  });
  s.push();
  const c = s.commitFiles({ 'packages/p/src/a.ts': '2' });
  s.ledger([s.committed(c.sha)]);
  s.reviewed(c.sha);

  const r = s.check(
    s.session([
      { bash: `cd ${s.work} && npx nx run @x/p:test`, result: 'pass' },
      { bash: `cd ${s.work} && sed -i s/1/2/ packages/p/src/a.ts`, result: '' },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Tests of touched packages'),
    `  OPEN ${join(s.work, 'packages/p')}: no test ran after the last edit (src/a.ts, commit ${c.sha.slice(0, 8)})`,
  );
});

test("a test run after the Bash call that changed a committed file closes it, though the commit came later; git's own commands do not count as the change", () => {
  using s = sandbox();
  s.commitFiles({
    'packages/p/package.json': '{"name":"@x/p"}',
    'packages/p/src/a.ts': '1',
  });
  s.push();
  const c = s.commitFiles({ 'packages/p/src/a.ts': '2' });
  s.ledger([s.committed(c.sha)]);
  s.reviewed(c.sha);

  const r = s.check(
    s.session([
      { bash: `cd ${s.work} && sed -i s/1/2/ packages/p/src/a.ts`, result: '' },
      { bash: `cd ${s.work} && npx nx run @x/p:test`, result: 'pass' },
      {
        bash: `cd ${s.work} && git add packages/p/src/a.ts && git commit -m change`,
        result: '',
      },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Tests of touched packages'),
    `  ${join(s.work, 'packages/p')}: a test ran after the last edit`,
  );
});

// R17 (#7514): copy-check ran, then the session edited more files; its result no longer held.
test("a check that last ran in a repo before the repo's last edit is open with both times; a check run after it, or named through a shell variable, is not listed", () => {
  using s = sandbox();
  s.commitFiles({
    'packages/p/package.json': '{"name":"@x/p"}',
    'packages/p/src/a.ts': '1',
  });

  const r = s.check(
    s.session([
      { bash: `cd ${s.work} && npx nx run \${p}:lint`, result: 'ok' },
      { bash: `cd ${s.work} && npx nx run copy-check:check`, result: 'ok' },
      { bash: `cd ${s.work} && npx nx run @x/p:lint`, result: 'ok' },
      {
        tool: 'Edit',
        input: {
          file_path: join(s.work, 'packages/p/src/a.ts'),
          old_string: '1',
          new_string: '2',
        },
      },
      {
        bash: `cd ${s.work} && npx nx affected -t lint test --base=HEAD`,
        result: 'pass',
      },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Tests of touched packages'),
    [
      `  ${join(s.work, 'packages/p')}: a test ran after the last edit`,
      `  OPEN ${s.work}: copy-check:check last ran 2026-11-26T10:00:01Z, before the last edit (packages/p/src/a.ts 2026-11-26T10:00:03Z)`,
      `  OPEN ${s.work}: @x/p:lint last ran 2026-11-26T10:00:02Z, before the last edit (packages/p/src/a.ts 2026-11-26T10:00:03Z)`,
    ].join('\n'),
  );
});

// #7528: an nx command run from the repo root, then an edit of the package: the OPEN lines of Tests of touched
// packages, the repo as <repo> and without the times. A check line comes only from a typecheck, lint or check target;
// a test run before the edit is the package's own line, not a second one.
function openTestLinesAfter(command) {
  using s = sandbox();
  s.commitFiles({
    'packages/p/package.json': '{"name":"@x/p"}',
    'packages/p/src/a.ts': '1',
  });

  const r = s.check(
    s.session([
      { bash: `cd ${s.work} && ${command}`, result: 'ok' },
      {
        tool: 'Edit',
        input: {
          file_path: join(s.work, 'packages/p/src/a.ts'),
          old_string: '1',
          new_string: '2',
        },
      },
    ]),
  );

  return section(r.stdout, 'Tests of touched packages')
    .split('\n')
    .filter((line) => line.startsWith('  OPEN '))
    .map((line) =>
      line
        .slice('  OPEN '.length)
        .replaceAll(s.work, '<repo>')
        .replace(/ last ran .*/, ''),
    );
}

const UNTESTED =
  '<repo>/packages/p: no test ran after the last edit (src/a.ts)';

test('a build run before the last edit is no stale check', () =>
  assert.deepEqual(openTestLinesAfter('npx nx run @x/p:build'), [UNTESTED]));
test('a format, sync or other target run before the last edit is no stale check', () =>
  assert.deepEqual(
    openTestLinesAfter(
      'npx nx format:check && npx nx sync:check && npx nx run @x/p:e2e && npx nx run-many -t build',
    ),
    [UNTESTED],
  ));
test("a test run before the last edit is the package's line only, not a second stale-check line", () =>
  assert.deepEqual(openTestLinesAfter('npx nx run @x/p:test'), [UNTESTED]));
test('a typecheck run before the last edit is a stale check', () =>
  assert.deepEqual(openTestLinesAfter('npx nx run @x/p:typecheck'), [
    UNTESTED,
    '<repo>: @x/p:typecheck',
  ]));
test('a check target run before the last edit is a stale check', () =>
  assert.deepEqual(openTestLinesAfter('npx nx run readme-table:check'), [
    UNTESTED,
    '<repo>: readme-table:check',
  ]));
test('nx run-many -t lint,test before the last edit: lint is a stale check, test the package line', () =>
  assert.deepEqual(openTestLinesAfter('npx nx run-many -t lint,test'), [
    UNTESTED,
    '<repo>: nx run-many -t lint',
  ]));
test('nx -t lint,test is nx run-many: lint is a stale check, test the package line', () =>
  assert.deepEqual(openTestLinesAfter('npx nx -t lint,test'), [
    UNTESTED,
    '<repo>: nx run-many -t lint',
  ]));

// #5833: a test run is a child process, so the folders it leaves are in no tool call; an empty one is not in
// git status either (agent-plugin skills/scripts-scratch, 2026-11-26).
test('an untracked folder born after the session started, in a repo where the session ran a test, is listed to mark', () => {
  using s = sandbox();
  mkdirSync(join(s.work, 'scratch-left'));

  const r = s.check(s.session([{ bash: 'node --test', result: 'ok' }]));

  assert.equal(
    section(r.stdout, 'Left by test runs'),
    `  ${s.work}\n    CHECK scratch-left/`,
  );
  assert.equal(lastLine(r.stdout), 'Nothing open. To mark: 1');
});

test('an untracked folder born before the session started is not listed', () => {
  using s = sandbox();
  mkdirSync(join(s.work, 'older'));

  // The session's first call comes about ten years after the folder was born.
  const r = s.check(
    s.session([{ at: 315_360_000 }, { bash: 'node --test', result: 'ok' }]),
  );

  assert.equal(section(r.stdout, 'Left by test runs'), '  none');
});

test('an untracked folder in a repo where the session ran no test is not listed', () => {
  using s = sandbox();
  mkdirSync(join(s.work, 'scratch-left'));

  const r = s.check(s.session([{ bash: 'ls', result: 'README.md' }]));

  assert.equal(section(r.stdout, 'Left by test runs'), '  none');
});

test('what the session created outside its repos and outside ~/.claude is listed to mark, one line per folder two levels down', () => {
  using s = sandbox();
  const round = join(s.home, '.claude', 'scratch', 'round');
  for (const dir of ['clone/sub', 'runs/a/out', 'runs/b/out'])
    mkdirSync(join(round, dir), { recursive: true });
  writeFileSync(join(round, 'brief.md'), 'brief');
  writeFileSync(join(round, 'clone', 'sub', 'x.txt'), 'x');
  mkdirSync(join(s.home, '.claude', 'plans'), { recursive: true });
  writeFileSync(join(s.home, '.claude', 'plans', 'p.md'), 'plan');
  writeFileSync(join(s.work, 'in-repo.txt'), 'r');

  const r = s.check(
    s.session([
      {
        tool: 'Write',
        input: { file_path: join(round, 'brief.md'), content: 'brief' },
      },
      {
        bash: `mkdir -p ${join(round, 'clone')} ${join(round, 'gone')}`,
        result: '',
      },
      {
        tool: 'Write',
        input: {
          file_path: join(round, 'clone', 'sub', 'x.txt'),
          content: 'x',
        },
      },
      { bash: `cd ${round} && mkdir -p runs/a/out runs/b/out`, result: '' },
      {
        tool: 'Write',
        input: { file_path: join(s.work, 'in-repo.txt'), content: 'r' },
      },
      {
        tool: 'Write',
        input: {
          file_path: join(s.home, '.claude', 'plans', 'p.md'),
          content: 'plan',
        },
      },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Created outside repos'),
    `  CHECK ${round}/: brief.md, clone\n  CHECK ${join(round, 'runs')}/: a/out, b/out`,
  );
  assert.equal(lastLine(r.stdout), 'Nothing open. To mark: 2');
});

// R15 (#7514): two 5 MB dumps came from `agent-backlog items list … > …/scratchpad/backlog.json`.
test('a file a Bash redirection wrote outside the repos is listed to mark; a target with a variable or under /dev is not', () => {
  using s = sandbox();
  const round = join(s.home, '.claude', 'scratch', 'round');
  mkdirSync(round, { recursive: true });
  writeFileSync(join(round, 'backlog.json'), '[]');
  writeFileSync(join(round, 'bl.json'), '[]');

  const r = s.check(
    s.session([
      {
        bash: `agent-backlog items list --all --json > ${join(round, 'backlog.json')} 2>/dev/null`,
        result: '',
      },
      { bash: `cd ${round} && echo more >> bl.json`, result: '' },
      { bash: 'npm test > $L/test.log 2>&1', result: '' },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Created outside repos'),
    `  CHECK ${round}/: backlog.json, bl.json`,
  );
});

// R12 (#7514): a memory written with no line in its index; R9: the folder a memory went to is the agent's to judge.
test('a memory file the session wrote with no MEMORY*.md line naming it is open; one its index names is to mark; the index itself is not listed', () => {
  using s = sandbox();
  const memory = join(s.home, '.claude', 'projects', '-repo', 'memory');
  mkdirSync(memory, { recursive: true });
  writeFileSync(join(memory, 'MEMORY.md'), '- [Kept](kept.md) - a rule\n');
  writeFileSync(join(memory, 'kept.md'), 'kept');
  writeFileSync(join(memory, 'lost.md'), 'lost');
  writeFileSync(join(memory, 'echoed.md'), 'echoed');

  const r = s.check(
    s.session([
      {
        tool: 'Write',
        input: { file_path: join(memory, 'kept.md'), content: 'kept' },
      },
      {
        tool: 'Write',
        input: { file_path: join(memory, 'lost.md'), content: 'lost' },
      },
      { bash: `echo echoed > ${join(memory, 'echoed.md')}`, result: '' },
      {
        tool: 'Edit',
        input: {
          file_path: join(memory, 'MEMORY.md'),
          old_string: 'a',
          new_string: 'b',
        },
      },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Memories'),
    [
      `  OPEN ${join('-repo', 'memory', 'echoed.md')}: no MEMORY*.md line names echoed.md`,
      `  CHECK ${join('-repo', 'memory', 'kept.md')}`,
      `  OPEN ${join('-repo', 'memory', 'lost.md')}: no MEMORY*.md line names lost.md`,
    ].join('\n'),
  );
  assert.equal(r.status, 1);
});

test('a plan the session edited lists its steps and ticked boxes to mark and its empty boxes as open', () => {
  using s = sandbox();
  const plan = join(s.home, '.claude', 'plans', 'round.md');
  mkdirSync(dirname(plan), { recursive: true });
  writeFileSync(
    plan,
    '# Round\n\n## Steps\n\n1. **Build** the list.\n   - [ ] not a step box\n2. Ship it.\n\n## Verification\n\n- [x] tests pass\n- [ ] pushed\n',
  );

  const r = s.check(
    s.session([
      {
        tool: 'Edit',
        input: { file_path: plan, old_string: 'a', new_string: 'b' },
      },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Plans'),
    [
      `  ${plan}`,
      '    CHECK 1. Build the list.',
      '    OPEN [ ] not a step box',
      '    CHECK 2. Ship it.',
      '    CHECK [x] tests pass',
      '    OPEN [ ] pushed',
    ].join('\n'),
  );
  assert.equal(lastLine(r.stdout), 'Open: 2 To mark: 3');
  assert.equal(r.status, 1);
});

// A session with every line kind: two pushed heads (fact lines), one with a green run (a fact line under it) and one
// with a failed run (an OPEN line under it); a plan with a fact line (its path), OPEN and CHECK lines; a typed prompt
// (a CHECK line in Requests) and the session id (a fact line in Session). Returns the transcript, the plan's path and
// the two heads as close-check prints them.
function sessionOfEveryKind(s) {
  const greenHead = s.commit('a.txt');
  s.push();
  const redHead = s.commit('b.txt');
  s.push();
  s.ledger([
    s.committed(greenHead.sha),
    s.pushed(greenHead.sha),
    s.committed(redHead.sha),
    s.pushed(redHead.sha),
  ]);
  s.reviewed(greenHead.sha);
  s.reviewed(redHead.sha);
  s.standIn('gh', {
    [ghKey(greenHead.sha)]: green,
    [ghKey(redHead.sha)]: JSON.stringify([
      {
        name: 'CI',
        status: 'completed',
        conclusion: 'failure',
        url: 'https://ci/2',
      },
    ]),
  });
  const plan = join(s.home, '.claude', 'plans', 'round.md');
  mkdirSync(dirname(plan), { recursive: true });
  writeFileSync(
    plan,
    '1. Build it.\n2. Ship it.\n- [x] tests pass\n- [ ] pushed\n',
  );
  const file = s.session([
    { prompt: 'ship it' },
    {
      tool: 'Edit',
      input: { file_path: plan, old_string: 'a', new_string: 'b' },
    },
  ]);
  return {
    file,
    plan,
    greenHead: `${s.work} main ${greenHead.sha.slice(0, 12)}`,
    redHead: `${s.work} main ${redHead.sha.slice(0, 12)}`,
  };
}

test('by default each heading with an OPEN line prints each OPEN line with the lines it sits under, each section with CHECK lines one count line, and no other line', () => {
  using s = sandbox();
  const { file, plan, redHead } = sessionOfEveryKind(s);

  const r = s.check(file, []);

  assert.equal(
    r.stdout,
    [
      'Pushes',
      `  ${redHead}`,
      '    OPEN CI: completed failure https://ci/2',
      'Plans',
      `  ${plan}`,
      '    OPEN [ ] pushed',
      'CHECK Plans: 3 to mark (close-check --all lists them)',
      'CHECK Requests: 1 to mark (close-check --all lists them)',
      'Open: 2 To mark: 4',
      '',
    ].join('\n'),
  );
  assert.equal(r.status, 1, r.stderr);
});

test('--all prints the count, the path of the run log and each OPEN line with the lines it sits under, then every line under every heading and the count again', () => {
  using s = sandbox();
  const { file, plan, greenHead, redHead } = sessionOfEveryKind(s);

  const r = s.check(file, ['--all']);

  assert.equal(
    r.stdout,
    [
      'Open: 2 To mark: 4',
      `The whole list is in ${runLogPath(s, 'session')}`,
      'Pushes',
      `  ${redHead}`,
      '    OPEN CI: completed failure https://ci/2',
      'Plans',
      `  ${plan}`,
      '    OPEN [ ] pushed',
      'Every line follows:',
      'Session',
      '  session',
      'Pushes',
      `  ${greenHead}`,
      '    CI: completed success https://ci/1',
      `  ${redHead}`,
      '    OPEN CI: completed failure https://ci/2',
      'Unpushed',
      '  none',
      'Ready items',
      '  none',
      'Filed',
      '  none',
      'Waiting items',
      '  none',
      'Docs of changed packages',
      '  none',
      'Stale records',
      '  none',
      'Tests of touched packages',
      '  none',
      'Created outside repos',
      '  none',
      'Left by test runs',
      '  none',
      'Plans',
      `  ${plan}`,
      '    CHECK 1. Build it.',
      '    CHECK 2. Ship it.',
      '    CHECK [x] tests pass',
      '    OPEN [ ] pushed',
      'Memories',
      '  none',
      'Requests',
      '  CHECK ship it',
      'Skills',
      '  none',
      'Promises',
      '  none',
      'Open: 2 To mark: 4',
      '',
    ].join('\n'),
  );
  assert.equal(r.status, 1, r.stderr);
});

test('--all with nothing open starts with Nothing open. and the path of the run log, then prints the full form', () => {
  using s = sandbox();

  const r = s.check(s.session([{ prompt: 'ship it' }]), ['--all']);

  assert.ok(
    r.stdout.startsWith(
      `Nothing open. To mark: 1\nThe whole list is in ${runLogPath(s, 'session')}\nEvery line follows:\nSession\n  session\nPushes\n  none\n`,
    ),
    r.stdout,
  );
  assert.ok(
    r.stdout.endsWith(
      'Requests\n  CHECK ship it\nSkills\n  none\nPromises\n  none\nNothing open. To mark: 1\n',
    ),
    r.stdout,
  );
  assert.equal(r.status, 0, r.stderr);
});

test('the run log of an --all run holds the full form once, without the lines that --all prints before it', () => {
  using s = sandbox();
  const { file } = sessionOfEveryKind(s);

  const r = s.check(file, ['--all']);

  const log = runLog(s, 'session');
  assert.match(
    log,
    /^=== \S+ close-check session\nSession\n {2}session\nPushes\n/,
  );
  assert.equal(log.slice(log.indexOf('\n') + 1), fullForm(r.stdout));
});

test('a default run saves the full form to the run log', () => {
  using s = sandbox();
  const { file } = sessionOfEveryKind(s);
  s.check(file, []);

  const all = fullForm(s.check(file, ['--all']).stdout);

  assert.match(
    runLog(s, 'session'),
    new RegExp(`^${block('session', all)}${block('session', all)}$`),
  );
});

test('the last line is the same in both forms', () => {
  using s = sandbox();
  const { file } = sessionOfEveryKind(s);

  const short = s.check(file, []);
  const all = s.check(file, ['--all']);

  assert.equal(lastLine(short.stdout), lastLine(all.stdout));
  assert.equal(lastLine(short.stdout), 'Open: 2 To mark: 4');
});

test('each prompt the user typed is listed to mark; slash commands, notifications and skill text are not', () => {
  using s = sandbox();
  const long = `fix the README ${'and more '.repeat(30)}`;

  const r = s.check(
    s.session([
      { prompt: long },
      { prompt: '<command-name>/reload-plugins</command-name>' },
      {
        prompt: '<task-notification>done</task-notification>',
        origin: 'task-notification',
      },
      { meta: 'Base directory for this skill: /skills/x' },
      { prompt: 'Are you sure?' },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Requests'),
    `  CHECK ${long.replace(/\s+/g, ' ').slice(0, 159)}…\n  CHECK Are you sure?`,
  );
});

test('a prompt the user typed while the agent worked is listed to mark; a notification delivered the same way is not', () => {
  using s = sandbox();

  const r = s.check(
    s.session([
      { prompt: 'fix the README' },
      { bash: 'ls', result: 'README.md' },
      { queued: 'side note: and the CHANGELOG' },
      {
        queued: '<task-notification>done</task-notification>',
        origin: 'task-notification',
      },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Requests'),
    '  CHECK fix the README\n  CHECK side note: and the CHANGELOG',
  );
});

test('a typed prompt sent with an image is listed to mark by its text', () => {
  using s = sandbox();

  const r = s.check(
    s.session([{ prompt: 'why is this button cut off?', image: true }]),
  );

  assert.equal(
    section(r.stdout, 'Requests'),
    '  CHECK why is this button cut off?',
  );
});

test('each skill the user ran or the agent loaded is listed once to mark, but housekeeping and built-in commands', () => {
  using s = sandbox();

  const r = s.check(
    s.session([
      {
        prompt:
          '<command-message>wait-what</command-message>\n<command-name>/wait-what</command-name>',
      },
      { meta: 'Base directory for this skill: /skills/wait-what\n\nRe-pitch.' },
      { prompt: '<command-name>/reload-plugins</command-name>' },
      { tool: 'Skill', input: { skill: 'coding:write-test' } },
      { tool: 'Skill', input: { skill: 'coding:write-test' } },
      { tool: 'Skill', input: { skill: 'housekeeping' } },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Skills'),
    '  CHECK /wait-what (you ran it)\n  CHECK coding:write-test (loaded)',
  );
});

test("a promise in the agent's closing text of a turn is listed to mark, after later turns too; narration before a tool call is not", () => {
  using s = sandbox();

  const r = s.check(
    s.session([
      { prompt: 'go' },
      { say: "Next I'll read the plan." },
      { bash: 'ls', result: 'plan.md' },
      {
        say: "Done. I'll tell meddit-95 when the deploy is green. The tests pass.",
      },
      { prompt: 'next' },
      { bash: 'ls', result: 'plan.md' },
      { say: 'Done.' },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Promises'),
    "  CHECK I'll tell meddit-95 when the deploy is green.",
  );
});

test("each answer the user gave to the agent's question is listed to mark", () => {
  using s = sandbox();

  const r = s.check(
    s.session([
      {
        tool: 'AskUserQuestion',
        input: {
          questions: [
            {
              question: 'Build it now?',
              header: 'Build',
              options: [{ label: 'Build it now' }, { label: 'Later' }],
            },
          ],
        },
        // Claude Code's toolUseResult repeats the dialog's questions beside the answers keyed by their text.
        detail: {
          questions: [
            {
              question: 'Build it now?',
              header: 'Build',
              options: [{ label: 'Build it now' }, { label: 'Later' }],
            },
          ],
          answers: { 'Build it now?': 'Build it now' },
        },
      },
    ]),
  );

  assert.equal(
    section(r.stdout, 'Promises'),
    '  CHECK answer: Build it now? → Build it now',
  );
});

// #5881: a setup step that throws must not leave the sandbox's folder behind. A child runs one test of this file with a
// preload that makes git init throw, the first git call of sandbox(); the child's temp root is a folder of its own, so
// what is left there is that run's alone. The preload stubs only that call: making git itself fail through the
// sandbox's own inputs would need a sandbox option no other test uses.
test('a sandbox whose setup throws leaves no folder in the temp root', () => {
  using temp = new TemporaryFiles().directorySync(
    'housekeeping-close-check-tmpdir-',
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
      '--test-name-pattern=^all runs green and nothing unpushed prints Nothing open., exit 0$',
      import.meta.filename,
    ],
    { env: { ...env, TMPDIR: root }, encoding: 'utf8' },
  );

  assert.match(r.stdout, /git init failed \(#5881\)/, r.stdout + r.stderr);
  assert.match(r.stdout, /^ℹ fail 1$/m);
  assert.deepEqual(readdirSync(root), []);
});
