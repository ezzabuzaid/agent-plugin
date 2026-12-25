// Format on write: a Claude Code PostToolUse hook on Edit, Write and MultiEdit.
//   node format-on-write.ts   (stdin: the PostToolUse JSON, with tool_input.file_path)
// It runs the repo's own Prettier on the one file that the tool call wrote, so a
// later format:check or pre-commit Format step does not fail on it. It formats
// that file only: in a shared checkout, other sessions' files are not its own.
// It never downloads Prettier, and it exits 0 on every path.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { stdin } from 'node:process';
import { text } from 'node:stream/consumers';

const PRETTIER = join('node_modules', '.bin', 'prettier');
// Below the 10 s timeout of apps/coding/hooks/hooks.json, so the hook reports its own timeout.
const TIMEOUT_MS = 8000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// The folder whose node_modules/.bin holds the Prettier nearest to the file, as
// `npx prettier` run in the repo finds it. The same walk as nearest() in
// apps/coding/hooks/compile-guard/compile-guard.ts, which stops at the repo root; this
// hook has no repo root, so it stops at the file system root.
function prettierRoot(file: string): string | undefined {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    if (existsSync(join(dir, PRETTIER))) return dir;
    if (dirname(dir) === dir) return undefined;
  }
}

function format(input: unknown) {
  if (!isRecord(input) || !isRecord(input['tool_input'])) return;
  const file = input['tool_input']['file_path'];
  if (typeof file !== 'string' || !isAbsolute(file)) return;
  const root = prettierRoot(file);
  if (root === undefined) return;
  // From the folder that holds Prettier, so its .prettierignore and .gitignore
  // apply as they do to the repo's own format target. --ignore-unknown leaves a
  // file that no Prettier parser handles as it is.
  const result = spawnSync(
    join(root, PRETTIER),
    ['--write', '--ignore-unknown', '--log-level', 'warn', file],
    { cwd: root, encoding: 'utf8', timeout: TIMEOUT_MS },
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      `prettier exited ${result.status ?? result.signal ?? 'null'}: ${result.stderr.trim()}`,
    );
}

try {
  format(JSON.parse(await text(stdin)));
} catch (error) {
  // Fail open: an unformatted file is for format:check to catch, not a reason
  // to fail the agent's write.
  process.stderr.write(
    `format-on-write: ${Error.isError(error) ? error.message : String(error)}\n`,
  );
}
