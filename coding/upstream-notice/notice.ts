// Upstream notice: a Claude Code SessionStart hook that tells a new session when
// its branch is behind its upstream, and which files the upstream side changed.
//   node notice.ts   (stdin: the SessionStart JSON, with "cwd")
// It fetches the upstream branch and changes nothing else: no working tree, no
// index, no local branch, no FETCH_HEAD. Many sessions share one checkout, so a
// pull here would change files under live peer sessions; the pre-push step
// merges at push time. It exits 0 on every path.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const FETCH_TIMEOUT_MS = 5000;
const LISTED_FILES = 20;

// The exit status of a git that execFileSync started and that exited non-zero.
function exitedWith(error: unknown, status: number): boolean {
  return Error.isError(error) && 'status' in error && error.status === status;
}

// A git that execFileSync started and that exited non-zero or was killed (the
// timeout), as opposed to a git that could not start.
function gitFailed(error: unknown): boolean {
  return (
    Error.isError(error) &&
    'status' in error &&
    (typeof error.status === 'number' ||
      ('signal' in error && typeof error.signal === 'string'))
  );
}

function lines(output: string): string[] {
  return output.split('\n').filter((line) => line !== '');
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function notice(cwd: string): string | undefined {
  const git = (args: string[], timeout?: number) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      ...(timeout === undefined ? {} : { timeout, killSignal: 'SIGKILL' }),
    }).trim();

  // The output of a git that exits with `status` is undefined: the caller
  // treats that exit as an expected answer. Any other failure propagates.
  const gitOrUndefined = (status: number, args: string[]) => {
    try {
      return git(args);
    } catch (error) {
      if (exitedWith(error, status)) return undefined;
      throw error;
    }
  };

  // A bare repository answers "false"; outside any repository git exits 128.
  if (gitOrUndefined(128, ['rev-parse', '--is-inside-work-tree']) !== 'true') {
    return;
  }
  // detached HEAD: symbolic-ref -q exits 1
  const branch = gitOrUndefined(1, ['symbolic-ref', '-q', '--short', 'HEAD']);
  if (branch === undefined) return;
  // no upstream: git config --get exits 1 for a missing key
  const remote = gitOrUndefined(1, [
    'config',
    '--get',
    `branch.${branch}.remote`,
  ]);
  const merge = gitOrUndefined(1, [
    'config',
    '--get',
    `branch.${branch}.merge`,
  ]);
  if (remote === undefined || merge === undefined) return;

  try {
    // With the remote's default refspec, a fetch of one branch also updates
    // its remote-tracking ref (git-fetch(1), "Configured remote-tracking
    // branches"). No FETCH_HEAD, no auto gc or maintenance, no submodules: a
    // peer's own fetch or merge must not see anything this run wrote.
    git(
      [
        'fetch',
        '--quiet',
        '--no-write-fetch-head',
        '--no-auto-maintenance',
        '--no-recurse-submodules',
        remote,
        merge,
      ],
      FETCH_TIMEOUT_MS,
    );
  } catch (error) {
    if (gitFailed(error)) return;
    throw error;
  }

  // exit 128: the upstream's tracking ref does not exist (a remote without the
  // default refspec)
  const upstream = gitOrUndefined(128, [
    'rev-parse',
    '--abbrev-ref',
    '--symbolic-full-name',
    '@{u}',
  ]);
  if (upstream === undefined) return;
  const rewritten = `${upstream} was rewritten: this checkout holds the old history. Move it onto ${upstream} before you work; a merge would bring the old history back.`;
  if (gitOrUndefined(1, ['merge-base', 'HEAD', '@{u}']) === undefined) {
    return rewritten;
  }
  // The rule of MergeUpstream in @zukhruf/git-hooks (zukhruf
  // packages/git-hooks/src/branch-commit.ts, ADR 0008), copied: see README.md
  // "Copied code". A commit that an earlier value of the tracking ref held
  // (its reflog: push and fetch write it), that HEAD still holds and the
  // upstream no longer does, was dropped or rewritten upstream. Checked
  // before the behind count, so a remote rewound to an ancestor of HEAD
  // counts too.
  const local = new Set(lines(git(['rev-list', 'HEAD', '--not', '@{u}'])));
  const earlier = lines(
    git([
      'reflog',
      'show',
      '--format=%H',
      git(['rev-parse', '--symbolic-full-name', '@{u}']),
      '--',
    ]),
  );
  if (earlier.some((sha) => local.has(sha))) return rewritten;
  // Without a reflog: a local commit and an upstream commit with the same
  // patch (`=`), author date, committer date and message are rewritten twins.
  // An independent change or a cherry-pick has another date.
  const keys = (side: '<' | '>') =>
    new Set(
      git([
        'log',
        '--cherry-mark',
        side === '<' ? '--left-only' : '--right-only',
        '--format=%m%x01%ad%x01%cd%x01%B%x00',
        '--date=raw',
        'HEAD...@{u}',
      ])
        .split('\0')
        .map((record) => record.trim())
        .filter((record) => record.startsWith('='))
        .map((record) => record.slice(1)),
    );
  if (!keys('<').isDisjointFrom(keys('>'))) return rewritten;
  const behind = Number(git(['rev-list', '--count', 'HEAD..@{u}']));
  if (behind === 0) return;
  const ahead = Number(git(['rev-list', '--count', '@{u}..HEAD']));
  // Three dots: what the upstream side changed since the merge base. No rename
  // detection, so a renamed file lists both its old and its new path.
  const files = git([
    'diff',
    '--name-only',
    '--no-renames',
    '-z',
    'HEAD...@{u}',
  ])
    .split('\0')
    .filter((file) => file !== '');
  const listed = files.slice(0, LISTED_FILES).join(', ');
  const more =
    files.length > LISTED_FILES
      ? ` (+${files.length - LISTED_FILES} more)`
      : '';
  const position =
    ahead === 0
      ? `${branch} is ${plural(behind, 'commit')} behind ${upstream}.`
      : `${branch} has diverged from ${upstream}: ${plural(behind, 'commit')} behind and ${plural(ahead, 'unpushed commit')} ahead.`;
  return `${position} Incoming files: ${listed}${more}. Until they are merged, an edit to these files can conflict.`;
}

try {
  const input: unknown = JSON.parse(readFileSync(0, 'utf8'));
  const cwd =
    typeof input === 'object' && input !== null && 'cwd' in input
      ? input.cwd
      : undefined;
  if (typeof cwd !== 'string') {
    throw new Error('the SessionStart input has no "cwd"');
  }
  const text = notice(cwd);
  if (text !== undefined) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'SessionStart',
          additionalContext: text,
        },
      }) + '\n',
    );
  }
} catch (error) {
  process.stderr.write(
    `upstream-notice: ${Error.isError(error) ? error.message : String(error)}\n`,
  );
}
process.exitCode = 0;
