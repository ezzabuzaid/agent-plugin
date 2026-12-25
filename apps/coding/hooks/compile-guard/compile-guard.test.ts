import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

// The suite runs the committed bundle, which the coding plugin's hooks.json runs (#7099).
// COMPILE_GUARD_SCRIPT lets it run against a scratch copy before the real hook is replaced.
const SCRIPT =
  process.env.COMPILE_GUARD_SCRIPT ??
  new URL('./bundle/compile-guard.mjs', import.meta.url).pathname;
// The tsc of the workspace root, as a repo's own tsc would be.
const TSC = new URL('../../../../node_modules/.bin/tsc', import.meta.url)
  .pathname;

const COMPILES = 'export const answer: number = 42;\n';

function write(root: string, path: string, content: string) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

function git(root: string, ...args: string[]) {
  const result = spawnSync(
    'git',
    ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
    { encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stderr);
}

// A repo laid out like zukhruf: a solution tsconfig.json per package with a lib
// and a spec program, the repo's own tsc, and every file committed.
function sharedCheckout(root: string, { shared = true } = {}) {
  git(root, 'init', '-q', '-b', 'main');
  write(
    root,
    '.claude/settings.json',
    JSON.stringify(shared ? { env: { SHARED_CHECKOUT: '1' } } : {}),
  );
  mkdirSync(join(root, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(TSC, join(root, 'node_modules', '.bin', 'tsc'));
  write(root, '.gitignore', 'node_modules\n');
  const options = {
    strict: true,
    target: 'es2024',
    module: 'nodenext',
    types: [],
    composite: true,
    rewriteRelativeImportExtensions: true,
    rootDir: 'src',
  };
  write(
    root,
    'packages/testing/tsconfig.json',
    JSON.stringify({
      files: [],
      include: [],
      references: [
        { path: './tsconfig.lib.json' },
        { path: './tsconfig.spec.json' },
      ],
    }),
  );
  write(
    root,
    'packages/testing/tsconfig.lib.json',
    JSON.stringify({
      compilerOptions: options,
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts'],
    }),
  );
  write(
    root,
    'packages/testing/tsconfig.spec.json',
    JSON.stringify({ compilerOptions: options, include: ['src/**/*.test.ts'] }),
  );
  write(root, 'packages/testing/src/index.ts', COMPILES);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'init');
}

// The transcript records each Edit and Write as a tool_use of an assistant entry. A subagent's
// transcript sits where Claude Code writes it: <session>/subagents/agent-<id>.jsonl.
function transcript(dir: string, name: string, files: string[]) {
  const path = join(dir, `${name}.jsonl`);
  mkdirSync(dirname(path), { recursive: true });
  const lines = files.map((file_path, i) =>
    JSON.stringify({
      type: 'assistant',
      message: {
        role: 'assistant',
        content: [
          {
            type: 'tool_use',
            id: `t${i}`,
            name: i % 2 ? 'Write' : 'Edit',
            input: { file_path },
          },
        ],
      },
    }),
  );
  writeFileSync(
    path,
    [
      JSON.stringify({
        type: 'user',
        message: { role: 'user', content: 'go' },
      }),
      ...lines,
    ].join('\n') + '\n',
  );
  return path;
}

interface Refusal {
  decision: 'block';
  reason: string;
}

function isRefusal(value: unknown): value is Refusal {
  return (
    typeof value === 'object' &&
    value !== null &&
    'decision' in value &&
    value.decision === 'block' &&
    'reason' in value &&
    typeof value.reason === 'string'
  );
}

function runHook(input: object | null, script = SCRIPT): Refusal | null {
  const result = spawnSync('node', [script], {
    input: JSON.stringify(input),
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  if (result.stdout === '') return null;
  const output: unknown = JSON.parse(result.stdout);
  assert.ok(isRefusal(output), result.stdout);
  return output;
}

test('refuses the stop of an agent whose draft does not compile (TS2322, msw.ts:33 on 2026-11-24), and names the patch route', () => {
  using dir = new TemporaryFiles().directorySync('compile-guard-');
  const root = join(dir.path, 'repo');
  mkdirSync(root);
  sharedCheckout(root);
  const msw = join(root, 'packages/testing/src/msw.ts');
  write(
    root,
    'packages/testing/src/msw.ts',
    "export const port: number = 'eighty';\n",
  );

  const output = runHook({
    hook_event_name: 'Stop',
    cwd: root,
    transcript_path: transcript(dir.path, 'session', [msw]),
  });

  assert.equal(output?.decision, 'block');
  assert.match(output.reason, /packages\/testing\/src\/msw\.ts:1:14 TS2322 /);
  assert.match(output.reason, /sets SHARED_CHECKOUT/);
  assert.match(output.reason, /patch file outside the repo/);
});

test("refuses a subagent's stop from its own transcript (TS2304, Cannot find name 'SocketInterceptorConnection')", () => {
  using dir = new TemporaryFiles().directorySync('compile-guard-');
  const root = join(dir.path, 'repo');
  mkdirSync(root);
  sharedCheckout(root);
  const msw = join(root, 'packages/testing/src/msw.ts');
  write(
    root,
    'packages/testing/src/msw.ts',
    'export function connect(connection: SocketInterceptorConnection) {\n  return connection;\n}\n',
  );

  const output = runHook({
    hook_event_name: 'SubagentStop',
    cwd: root,
    transcript_path: transcript(dir.path, 'parent', []),
    agent_transcript_path: transcript(dir.path, 'parent/subagents/agent-a1', [
      msw,
    ]),
  });

  assert.equal(output?.decision, 'block');
  assert.match(
    output.reason,
    /msw\.ts:1:37 TS2304 Cannot find name 'SocketInterceptorConnection'\./,
  );
});

test('checks the spec program too, so a new test file that fails tsc is refused (docker-global-setup TS2379 case)', () => {
  using dir = new TemporaryFiles().directorySync('compile-guard-');
  const root = join(dir.path, 'repo');
  mkdirSync(root);
  sharedCheckout(root);
  const spec = join(
    root,
    'packages/testing/src/scripts/docker-global-setup.integration.test.ts',
  );
  write(
    root,
    'packages/testing/src/scripts/docker-global-setup.integration.test.ts',
    'const count: number = undefined;\nexport {};\n',
  );

  const output = runHook({
    hook_event_name: 'Stop',
    cwd: root,
    transcript_path: transcript(dir.path, 'session', [spec]),
  });

  assert.equal(output?.decision, 'block');
  assert.match(
    output.reason,
    /docker-global-setup\.integration\.test\.ts:1:7 TS2322 /,
  );
});

test('reads a solution-style tsconfig.json with comments and trailing commas, so its referenced programs are still checked', () => {
  using dir = new TemporaryFiles().directorySync('compile-guard-');
  const root = join(dir.path, 'repo');
  mkdirSync(root);
  sharedCheckout(root);
  write(
    root,
    'packages/testing/tsconfig.json',
    `// The programs live in their own files.
{
  "files": [],
  "include": [],
  /* lib first */
  "references": [
    { "path": "./tsconfig.lib.json" },
    { "path": "./tsconfig.spec.json" },
  ],
}
`,
  );
  git(root, 'commit', '-q', '-am', 'comments');
  const msw = join(root, 'packages/testing/src/msw.ts');
  write(
    root,
    'packages/testing/src/msw.ts',
    "export const port: number = 'eighty';\n",
  );

  const output = runHook({
    hook_event_name: 'Stop',
    cwd: root,
    transcript_path: transcript(dir.path, 'session', [msw]),
  });

  assert.equal(output?.decision, 'block');
  assert.match(output.reason, /packages\/testing\/src\/msw\.ts:1:14 TS2322 /);
});

test('refuses the stop when the package tsconfig.json holds null, as it does for other content that is not an object', () => {
  using dir = new TemporaryFiles().directorySync('compile-guard-');
  const root = join(dir.path, 'repo');
  mkdirSync(root);
  sharedCheckout(root);
  write(root, 'packages/testing/tsconfig.json', 'null\n');
  const msw = join(root, 'packages/testing/src/msw.ts');
  write(
    root,
    'packages/testing/src/msw.ts',
    "export const port: number = 'eighty';\n",
  );

  const output = runHook({
    hook_event_name: 'Stop',
    cwd: root,
    transcript_path: transcript(dir.path, 'session', [msw]),
  });

  assert.equal(output?.decision, 'block');
  assert.match(output.reason, /packages\/testing\/src\/msw\.ts:1:14 TS2322 /);
});

test('lets the stop go on in silence when stdin is null', () => {
  assert.equal(runHook(null), null);
});

test('lets the stop go on in silence when the transcript path is a number', () => {
  assert.equal(runHook({ hook_event_name: 'Stop', transcript_path: 5 }), null);
});

test("lets a subagent's stop go on in silence when its transcript path is a number", () => {
  assert.equal(
    runHook({ hook_event_name: 'SubagentStop', agent_transcript_path: 5 }),
    null,
  );
});

test('lets the stop go on in silence when cwd is a number and the transcript names a relative path', () => {
  using dir = new TemporaryFiles().directorySync('compile-guard-');

  assert.equal(
    runHook({
      hook_event_name: 'Stop',
      cwd: 5,
      transcript_path: transcript(dir.path, 'session', ['no-such-draft.ts']),
    }),
    null,
  );
});

test('lets the stop go on in silence when cwd is a number, even if the relative path leads from the hook folder to a draft that does not compile', () => {
  using dir = new TemporaryFiles().directorySync('compile-guard-');
  const root = join(dir.path, 'repo');
  mkdirSync(root);
  sharedCheckout(root);
  const msw = join(root, 'packages/testing/src/msw.ts');
  write(
    root,
    'packages/testing/src/msw.ts',
    "export const port: number = 'eighty';\n",
  );

  assert.equal(
    runHook({
      hook_event_name: 'Stop',
      cwd: 5,
      transcript_path: transcript(dir.path, 'session', [
        relative(process.cwd(), msw),
      ]),
    }),
    null,
  );
});

test('lets an agent stop when the files it wrote compile', () => {
  using dir = new TemporaryFiles().directorySync('compile-guard-');
  const root = join(dir.path, 'repo');
  mkdirSync(root);
  sharedCheckout(root);
  const index = join(root, 'packages/testing/src/index.ts');
  write(
    root,
    'packages/testing/src/index.ts',
    "export const answer: number = 42;\nexport const name: string = 'x';\n",
  );
  const spec = join(root, 'packages/testing/src/index.test.ts');
  write(
    root,
    'packages/testing/src/index.test.ts',
    "import { answer } from './index.ts';\nexport const doubled: number = answer * 2;\n",
  );

  assert.equal(
    runHook({
      hook_event_name: 'Stop',
      cwd: root,
      transcript_path: transcript(dir.path, 'session', [index, spec]),
    }),
    null,
  );
});

test("does not blame an agent for a peer's broken file that it did not write, in the same package", () => {
  using dir = new TemporaryFiles().directorySync('compile-guard-');
  const root = join(dir.path, 'repo');
  mkdirSync(root);
  sharedCheckout(root);
  write(
    root,
    'packages/testing/src/peer-draft.ts',
    "export const port: number = 'eighty';\n",
  );
  const index = join(root, 'packages/testing/src/index.ts');
  write(
    root,
    'packages/testing/src/index.ts',
    'export const answer: number = 43;\n',
  );

  assert.equal(
    runHook({
      hook_event_name: 'Stop',
      cwd: root,
      transcript_path: transcript(dir.path, 'session', [index]),
    }),
    null,
  );
});

test('does not check a file that the agent wrote and then committed, because only an uncommitted file is a draft', () => {
  using dir = new TemporaryFiles().directorySync('compile-guard-');
  const root = join(dir.path, 'repo');
  mkdirSync(root);
  sharedCheckout(root);
  const msw = join(root, 'packages/testing/src/msw.ts');
  write(
    root,
    'packages/testing/src/msw.ts',
    "export const port: number = 'eighty';\n",
  );
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'msw');

  assert.equal(
    runHook({
      hook_event_name: 'Stop',
      cwd: root,
      transcript_path: transcript(dir.path, 'session', [msw]),
    }),
    null,
  );
});

test('leaves a repo alone when its own .claude/settings.json does not mark it a shared checkout', () => {
  using dir = new TemporaryFiles().directorySync('compile-guard-');
  const root = join(dir.path, 'repo');
  mkdirSync(root);
  sharedCheckout(root, { shared: false });
  const msw = join(root, 'packages/testing/src/msw.ts');
  write(
    root,
    'packages/testing/src/msw.ts',
    "export const port: number = 'eighty';\n",
  );

  assert.equal(
    runHook({
      hook_event_name: 'Stop',
      cwd: root,
      transcript_path: transcript(dir.path, 'session', [msw]),
    }),
    null,
  );
});

test("reads a subagent's own transcript at SubagentStop, so the session's broken draft is not the subagent's", () => {
  using dir = new TemporaryFiles().directorySync('compile-guard-');
  const root = join(dir.path, 'repo');
  mkdirSync(root);
  sharedCheckout(root);
  const msw = join(root, 'packages/testing/src/msw.ts');
  write(
    root,
    'packages/testing/src/msw.ts',
    "export const port: number = 'eighty';\n",
  );

  const output = runHook({
    hook_event_name: 'SubagentStop',
    cwd: root,
    transcript_path: transcript(dir.path, 'parent', [msw]),
    agent_transcript_path: transcript(
      dir.path,
      'parent/subagents/agent-a1',
      [],
    ),
  });

  assert.equal(output, null);
});

// Runs a copy of bundle/ with no node_modules anywhere above it, so a bundling
// break (an ESM bundle calling require) or a missed dependency fails here.
test('the bundle runs alone, with no node_modules, and refuses the stop of a draft that does not compile', () => {
  using dir = new TemporaryFiles().directorySync('compile-guard-');
  const root = join(dir.path, 'repo');
  mkdirSync(root);
  sharedCheckout(root);
  const msw = join(root, 'packages/testing/src/msw.ts');
  write(
    root,
    'packages/testing/src/msw.ts',
    "export const port: number = 'eighty';\n",
  );
  const alone = join(dir.path, 'plugin');
  cpSync(new URL('./bundle', import.meta.url).pathname, alone, {
    recursive: true,
  });

  const output = runHook(
    {
      hook_event_name: 'Stop',
      cwd: root,
      transcript_path: transcript(dir.path, 'session', [msw]),
    },
    join(alone, 'compile-guard.mjs'),
  );

  assert.equal(output?.decision, 'block');
  assert.match(output.reason, /msw\.ts/);
});
