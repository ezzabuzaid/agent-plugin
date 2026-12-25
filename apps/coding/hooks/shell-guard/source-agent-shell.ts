// Source agent-shell: a Claude Code SessionStart hook of the coding plugin
// (hooks/hooks.json) that puts agent-shell.sh in front of each Bash command.
//   node source-agent-shell.ts "$CLAUDE_ENV_FILE"
// Claude Code gives a SessionStart hook a CLAUDE_ENV_FILE and runs that file's
// text before every Bash command of the session
// (https://code.claude.com/docs/en/hooks.md, "Persist environment variables").
// The hook appends one line, `source '<this folder>/agent-shell.sh'`, once.
// It writes nothing when CLAUDE_ENV_FILE is unset or empty, and refuses a CLAUDE_ENV_FILE
// inside the git work tree that holds this file or named agent-shell.sh: the old
// settings env named the repo's agent-shell.sh as CLAUDE_ENV_FILE, and an append
// there would edit the repo. It exits 0 on every path.
import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { parseArgs } from 'node:util';

const SCRIPT = join(import.meta.dirname, 'agent-shell.sh');
const LINE = `source '${SCRIPT.replaceAll("'", "'\\''")}'`;
// The line this hook wrote from another installed version of the plugin.
const EARLIER = /^source '.*\/shell-guard\/agent-shell\.sh'$/;

function hasCode(error: unknown, code: string): boolean {
  return Error.isError(error) && 'code' in error && error.code === code;
}

function exitedWith(error: unknown, status: number): boolean {
  return Error.isError(error) && 'status' in error && error.status === status;
}

// The real path of a file that may not exist yet: its folder's real path and
// its name. A missing folder propagates, as the append would fail there too.
function realPath(file: string): string {
  try {
    return realpathSync(file);
  } catch (error) {
    if (!hasCode(error, 'ENOENT')) throw error;
    return join(realpathSync(dirname(file)), basename(file));
  }
}

// The git work tree that holds this file: the repo in a checkout, none in the
// plugin cache. git exits 128 outside a work tree.
function workTree(): string | undefined {
  try {
    const top = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: import.meta.dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env: Object.fromEntries(
        Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
      ),
    }).trim();
    return realpathSync(top);
  } catch (error) {
    if (exitedWith(error, 128)) return undefined;
    throw error;
  }
}

function inside(folder: string, file: string): boolean {
  const path = relative(folder, file);
  return path !== '' && path.split(sep)[0] !== '..' && !isAbsolute(path);
}

function readOrEmpty(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return '';
    throw error;
  }
}

function refuses(target: string): boolean {
  if (basename(target) === 'agent-shell.sh') return true;
  const tree = workTree();
  return tree !== undefined && inside(tree, target);
}

function ensureLine(target: string): void {
  const lines = readOrEmpty(target).split('\n');
  if (lines.includes(LINE)) return;

  // A session resumed after a plugin update holds the line of the old
  // version's cache folder, which goes away: replace it, keep the rest.
  const kept = lines.filter((line) => !EARLIER.test(line));
  if (kept.length === lines.length) {
    const text = lines.join('\n');
    appendFileSync(
      target,
      `${text === '' || text.endsWith('\n') ? '' : '\n'}${LINE}\n`,
    );
  } else {
    const text = kept.join('\n').replace(/\n*$/, '');
    writeFileSync(target, `${text === '' ? '' : `${text}\n`}${LINE}\n`);
  }
}

try {
  const [envFile] = parseArgs({ allowPositionals: true }).positionals;
  if (envFile !== undefined && envFile !== '') {
    const target = realPath(envFile);
    if (refuses(target)) {
      process.stderr.write(
        `source-agent-shell: CLAUDE_ENV_FILE is ${envFile}, a file of a repo or agent-shell.sh itself, so nothing is written. Remove the CLAUDE_ENV_FILE key from the env of ~/.claude/settings.json.\n`,
      );
    } else {
      ensureLine(target);
    }
  }
} catch (error) {
  process.stderr.write(
    `source-agent-shell: ${Error.isError(error) ? error.message : String(error)}\n`,
  );
}
