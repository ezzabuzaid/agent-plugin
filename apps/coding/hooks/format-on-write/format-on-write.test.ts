import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

const HOOK = new URL('./format-on-write.ts', import.meta.url).pathname;
// The Prettier of the workspace root, as a repo's own Prettier would be.
const PRETTIER = new URL(
  '../../../../node_modules/prettier/bin/prettier.cjs',
  import.meta.url,
).pathname;

const UNFORMATTED = 'const   answer = "42";const other  =  {a:1,\nb:2}\n';
const FORMATTED_SINGLE_QUOTE =
  "const answer = '42';\nconst other = { a: 1, b: 2 };\n";

function write(root: string, path: string, content: string) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

function read(root: string, path: string) {
  return readFileSync(join(root, path), 'utf8');
}

// A repo with its own Prettier in node_modules/.bin and its own config, which
// differs from Prettier's defaults (single quotes), so the output shows which
// config decided.
function repoWithPrettier(root: string) {
  mkdirSync(join(root, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(PRETTIER, join(root, 'node_modules', '.bin', 'prettier'));
  write(root, '.prettierrc', JSON.stringify({ singleQuote: true }));
}

function runHook(input: unknown) {
  return spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify(input),
    encoding: 'utf8',
  });
}

function edited(file: string) {
  return {
    hook_event_name: 'PostToolUse',
    tool_name: 'Edit',
    tool_input: { file_path: file },
  };
}

test("formats the file that the tool call wrote with the repo's own Prettier and config", () => {
  using dir = new TemporaryFiles().directorySync('format-on-write-');
  repoWithPrettier(dir.path);
  write(dir.path, 'packages/a/src/index.ts', UNFORMATTED);

  const result = runHook(edited(join(dir.path, 'packages/a/src/index.ts')));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(
    read(dir.path, 'packages/a/src/index.ts'),
    FORMATTED_SINGLE_QUOTE,
  );
});

test("formats only that file, so a peer's unformatted file beside it stays as it is", () => {
  using dir = new TemporaryFiles().directorySync('format-on-write-');
  repoWithPrettier(dir.path);
  write(dir.path, 'src/mine.ts', UNFORMATTED);
  write(dir.path, 'src/peer.ts', UNFORMATTED);

  const result = runHook(edited(join(dir.path, 'src/mine.ts')));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(dir.path, 'src/mine.ts'), FORMATTED_SINGLE_QUOTE);
  assert.equal(read(dir.path, 'src/peer.ts'), UNFORMATTED);
});

test("leaves a file that the repo's .prettierignore lists as it is", () => {
  using dir = new TemporaryFiles().directorySync('format-on-write-');
  repoWithPrettier(dir.path);
  write(dir.path, '.prettierignore', 'vendored/\n');
  write(dir.path, 'vendored/lib.ts', UNFORMATTED);

  const result = runHook(edited(join(dir.path, 'vendored/lib.ts')));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(read(dir.path, 'vendored/lib.ts'), UNFORMATTED);
});

test('leaves a file of a type that no Prettier parser handles as it is, without an error', () => {
  using dir = new TemporaryFiles().directorySync('format-on-write-');
  repoWithPrettier(dir.path);
  write(dir.path, 'notes.unknown', 'a   b\n');

  const result = runHook(edited(join(dir.path, 'notes.unknown')));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(read(dir.path, 'notes.unknown'), 'a   b\n');
});

test('does nothing in a repo without its own Prettier, and never fetches one', () => {
  using dir = new TemporaryFiles().directorySync('format-on-write-');
  write(dir.path, 'src/index.ts', UNFORMATTED);

  const result = runHook(edited(join(dir.path, 'src/index.ts')));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(read(dir.path, 'src/index.ts'), UNFORMATTED);
});

test('fails open on a file that Prettier cannot parse: exit 0, the error on stderr, the file as it is', () => {
  using dir = new TemporaryFiles().directorySync('format-on-write-');
  repoWithPrettier(dir.path);
  write(dir.path, 'src/broken.ts', 'const   answer = ;\n');

  const result = runHook(edited(join(dir.path, 'src/broken.ts')));

  assert.equal(result.status, 0);
  assert.match(
    result.stderr,
    /^format-on-write: prettier exited 2: .*SyntaxError/s,
  );
  assert.equal(read(dir.path, 'src/broken.ts'), 'const   answer = ;\n');
});

test('does nothing on input that is the JSON value null', () => {
  const result = runHook(null);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(result.stdout, '');
});

test('fails open on input that is not JSON', () => {
  const result = spawnSync(process.execPath, [HOOK], {
    input: 'not json',
    encoding: 'utf8',
  });

  assert.equal(result.status, 0);
  assert.match(result.stderr, /^format-on-write: /);
});
