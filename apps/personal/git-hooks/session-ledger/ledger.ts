// Session ledger: git's own record of each commit and each tracking-ref update
// of a Claude Code session, appended to <claude config dir>/ledger/<session>.jsonl.
// hook.sh starts it, only with a session id, outside the system temp folder,
// and for reference-transaction only in state "committed" with a line under
// refs/remotes/:
//   node ledger.ts post-commit <session> <claude config dir>
//   node ledger.ts reference-transaction <session> <claude config dir>   (stdin: "<old> <new> <ref>" lines)
// git ignores the exit of both hooks (githooks(5)); the ledger still exits 0 on
// any error, so it never blocks git.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

type Fact =
  | {
      session: string;
      kind: 'commit';
      repo: string;
      sha: string;
      ref: string | null;
      at: string;
    }
  | {
      session: string;
      kind: 'ref';
      repo: string;
      ref: string;
      new: string;
      by: RefUpdate;
      at: string;
    };

// git writes the reflog entry in the same transaction, before the "committed"
// hook runs. A push updates its tracking ref with the message "update by push"
// (git transport.c, update_tracking_ref). A fetch writes "<GIT_REFLOG_ACTION or
// 'fetch <args>'>: <fast-forward|storing head|forced-update|...>" (builtin/fetch.c),
// so pull, clone and remote update read as fetches too. Without a reflog entry
// (core.logAllRefUpdates=false) git gives no way to tell them apart.
type RefUpdate = 'push' | 'fetch' | 'unknown';

const OBJECT_ID = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
const ZERO_ID = /^0+$/;

// The exit status of a git that execFileSync started and that exited non-zero.
function exitedWith(error: unknown, status: number): boolean {
  return Error.isError(error) && 'status' in error && error.status === status;
}

function git(...args: string[]): string {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

function refUpdate(ref: string): RefUpdate {
  let subject: string;
  try {
    subject = git('log', '--walk-reflogs', '-1', '--format=%gs', ref, '--');
  } catch (error) {
    // git exits 128 for a ref with no reflog.
    if (exitedWith(error, 128)) return 'unknown';
    throw error;
  }
  if (subject === 'update by push') return 'push';
  return subject === '' ? 'unknown' : 'fetch';
}

function facts(session: string, event: string | undefined): Fact[] {
  // A local bare remote's receive-pack runs the same user-level hook.
  if (git('rev-parse', '--is-bare-repository') === 'true') return [];
  const repo = git('rev-parse', '--show-toplevel');
  const at = new Date().toISOString();
  if (event === 'post-commit') {
    let ref: string | null = null;
    try {
      ref = git('symbolic-ref', '-q', 'HEAD');
    } catch (error) {
      // detached HEAD: symbolic-ref -q exits 1
      if (!exitedWith(error, 1)) throw error;
    }
    return [
      { session, kind: 'commit', repo, sha: git('rev-parse', 'HEAD'), ref, at },
    ];
  }
  return readFileSync(0, 'utf8')
    .split('\n')
    .flatMap((line): Fact[] => {
      const [, value, ref] = line.split(' ');
      if (
        value === undefined ||
        ref === undefined ||
        !ref.startsWith('refs/remotes/') ||
        !OBJECT_ID.test(value) ||
        ZERO_ID.test(value)
      ) {
        return [];
      }
      return [
        { session, kind: 'ref', repo, ref, new: value, by: refUpdate(ref), at },
      ];
    });
}

try {
  // hook.sh passes the session id as the second argument, and starts node only
  // when it is set, and Claude Code's config folder as the third
  // ("${CLAUDE_CONFIG_DIR:-$HOME/.claude}", a copy of @deepagents/trajectory's
  // claudeCodeRoot, docs/copied-code.md C20), so the ledger reads no
  // environment and loads no schema.
  const {
    positionals: [event, session, claudeConfig],
  } = parseArgs({ allowPositionals: true });
  if (session !== undefined && session !== '') {
    const lines = facts(session, event);
    if (lines.length > 0) {
      if (claudeConfig === undefined || claudeConfig === '')
        throw new Error('no Claude config folder argument');
      const dir = join(claudeConfig, 'ledger');
      mkdirSync(dir, { recursive: true });
      appendFileSync(
        join(dir, `${session}.jsonl`),
        lines.map((fact) => JSON.stringify(fact) + '\n').join(''),
      );
    }
  }
} catch (error) {
  process.stderr.write(
    `ledger: ${Error.isError(error) ? error.message : String(error)}\n`,
  );
}
process.exitCode = 0;
