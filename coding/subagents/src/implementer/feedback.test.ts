import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { chmod, mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';

// Every child runs with no GIT_* variable: inside a git hook (pre-push) git
// sets GIT_DIR and GIT_INDEX_FILE, which would point the tests' git at the
// outer checkout. Nor with an NX_* one: the outer nx run gives its tasks its
// own, and the pre-push snapshot's NX_WORKSPACE_DATA_DIRECTORY made the
// fixture's nx write its two-project graph over the outer run's, so its later
// build tasks failed with 'Could not find project' (agent-plugin cbeba30). nx
// runs without its daemon, so no test leaves one behind.
const childEnv = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.startsWith('GIT_') && !key.startsWith('NX_'),
    ),
  ),
  NX_DAEMON: 'false',
  NX_NO_CLOUD: 'true',
};
const git = promisify(execFile);
const hookEntry = new URL('../hook.ts', import.meta.url).pathname;
// The workspace's own installs: tsc, prettier and nx, as a repo has them.
const workspaceModules = new URL('../../../../node_modules', import.meta.url)
  .pathname;

// The hook as Claude Code runs it after a tool call: input on stdin, the
// feedback on stdout.
async function postEdit(
  file: string,
  {
    agent = 'coding:implementer',
    tool = 'Edit',
    extra = {},
  }: { agent?: string; tool?: string; extra?: Record<string, unknown> } = {},
) {
  const child = spawn(process.execPath, [hookEntry], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: childEnv,
  });
  child.stdin.end(
    JSON.stringify({
      hook_event_name: 'PostToolUse',
      ...(agent ? { agent_type: agent } : {}),
      tool_name: tool,
      tool_input: { file_path: file },
      tool_response: {},
      cwd: '/',
      ...extra,
    }),
  );
  const out = await text(child.stdout);
  await new Promise((done) => child.once('close', done));
  return out.trim() === '' ? undefined : JSON.parse(out);
}
function feedback(output: unknown): string {
  if (
    typeof output !== 'object' ||
    output === null ||
    !('hookSpecificOutput' in output)
  )
    return '';
  const fields = output.hookSpecificOutput;
  return typeof fields === 'object' &&
    fields !== null &&
    'additionalContext' in fields &&
    typeof fields.additionalContext === 'string'
    ? fields.additionalContext
    : '';
}

// A git checkout with one TypeScript project, its compiler and prettier.
async function checkout(path: string, modules = workspaceModules) {
  await git('git', ['init', '-q', path], { env: childEnv });
  if (modules) await symlink(modules, join(path, 'node_modules'));
  await writeFile(
    join(path, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: { strict: true, noEmit: true },
      include: ['*.ts'],
    }),
  );
}

// The subagent's transcript as Claude Code lays it out (its brief, then one
// Edit call per file it wrote earlier), and the hook input fields that name it.
async function transcript(folder: string, edited: string[]) {
  const brief = {
    type: 'user',
    message: { role: 'user', content: 'Implement the thing.' },
  };
  const calls = edited.map((file, index) => ({
    type: 'assistant',
    message: {
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          id: `toolu_${index}`,
          name: 'Edit',
          input: { file_path: file, old_string: 'a', new_string: 'b' },
        },
      ],
    },
  }));
  const session = join(folder, 'session.jsonl');
  await writeFile(session, `${JSON.stringify(brief)}\n`);
  await mkdir(join(folder, 'session', 'subagents'), { recursive: true });
  await writeFile(
    join(folder, 'session', 'subagents', 'agent-i1.jsonl'),
    `${[brief, ...calls].map((entry) => JSON.stringify(entry)).join('\n')}\n`,
  );
  return { transcript_path: session, agent_id: 'i1' };
}

test('a check that outlives its time bound is reported with the bound', async () => {
  await using folder = await new TemporaryFiles().directory('feedback-');
  await checkout(folder.path, '');
  // A compiler that never answers: no real tsc hangs on demand.
  await mkdir(join(folder.path, 'node_modules', '.bin'), { recursive: true });
  const tsc = join(folder.path, 'node_modules', '.bin', 'tsc');
  await writeFile(tsc, '#!/bin/sh\nsleep 600\n');
  await chmod(tsc, 0o755);
  const file = join(folder.path, 'a.ts');
  await writeFile(file, 'export const x = 1;\n');

  const output = await postEdit(file);

  assert.match(
    feedback(output),
    /tsc --noEmit -p tsconfig\.json` timed out after 20 s/,
  );
});

test('an implementer edit that breaks the types gets the errors, their count and the patch route', async () => {
  await using folder = await new TemporaryFiles().directory('feedback-');
  await checkout(folder.path);
  const file = join(folder.path, 'a.ts');
  await writeFile(
    file,
    "export const x: number = 'a';\nexport const y: string = 1;\n",
  );

  const output = await postEdit(file);

  const message = feedback(output);
  assert.match(message, /a\.ts\(1,14\): error TS2322/);
  assert.match(message, /a\.ts\(2,14\): error TS2322/);
  assert.match(message, /2 errors/);
  assert.match(message, /wip\.patch/);
});

test('a TypeScript edit in a package typechecks the programs its solution-style tsconfig references, not the root', async () => {
  await using folder = await new TemporaryFiles().directory('feedback-');
  const root = folder.path;
  await git('git', ['init', '-q', root], { env: childEnv });
  await symlink(workspaceModules, join(root, 'node_modules'));
  await mkdir(join(root, 'packages', 'a'), { recursive: true });
  // The root program has no inputs: checking it instead fails another way.
  await writeFile(
    join(root, 'tsconfig.json'),
    JSON.stringify({ include: ['nothing/*.ts'] }),
  );
  await writeFile(
    join(root, 'packages', 'a', 'tsconfig.json'),
    JSON.stringify({
      files: [],
      include: [],
      references: [{ path: './tsconfig.lib.json' }],
    }),
  );
  await writeFile(
    join(root, 'packages', 'a', 'tsconfig.lib.json'),
    JSON.stringify({
      compilerOptions: { strict: true, composite: true },
      include: ['*.ts'],
    }),
  );
  const file = join(root, 'packages', 'a', 'index.ts');
  await writeFile(file, "export const x: number = 'a';\n");

  const output = await postEdit(file);

  const message = feedback(output);
  assert.match(message, /-p packages\/a\/tsconfig\.lib\.json` failed/);
  assert.match(message, /index\.ts\(1,14\): error TS2322/);
  assert.doesNotMatch(message, /TS18003/);
});

test('an edit that fails both the typecheck and the format check gets both results', async () => {
  await using folder = await new TemporaryFiles().directory('feedback-');
  await checkout(folder.path);
  const file = join(folder.path, 'a.ts');
  await writeFile(file, "export const x: number  =  'a'\n");

  const output = await postEdit(file);

  const message = feedback(output);
  assert.match(message, /a\.ts\(1,14\): error TS2322/);
  assert.match(message, /prettier --check a\.ts`/);
});

test("type errors only in a file the implementer did not edit come back as another file's, with no claim that its edit broke the checkout", async () => {
  await using folder = await new TemporaryFiles().directory('feedback-');
  await using session = await new TemporaryFiles().directory('session-');
  await checkout(folder.path);
  // A peer's draft in the same project.
  await writeFile(
    join(folder.path, 'peer.ts'),
    "export const p: number = 'a';\n",
  );
  const file = join(folder.path, 'a.ts');
  await writeFile(file, 'export const x: number = 1;\n');

  const output = await postEdit(file, {
    extra: await transcript(session.path, [file]),
  });

  const message = feedback(output);
  assert.match(
    message,
    /The project has 1 type error in files you did not edit \(peer\.ts\)/,
  );
  assert.match(message, /name them in your report’s Open/);
  assert.doesNotMatch(message, /left the checkout unsound/);
  assert.doesNotMatch(message, /wip\.patch/);
});

test('a signature change that breaks a caller the implementer did not edit names the caller as a file it did not edit', async () => {
  await using folder = await new TemporaryFiles().directory('feedback-');
  await using session = await new TemporaryFiles().directory('session-');
  await checkout(folder.path);
  await writeFile(
    join(folder.path, 'caller.ts'),
    "import { f } from './lib.ts';\n\nexport const y = f(1);\n",
  );
  await writeFile(
    join(folder.path, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        module: 'nodenext',
        allowImportingTsExtensions: true,
      },
      include: ['*.ts'],
    }),
  );
  const file = join(folder.path, 'lib.ts');
  await writeFile(file, 'export const f = (x: string): string => x;\n');

  const output = await postEdit(file, {
    extra: await transcript(session.path, [file]),
  });

  const message = feedback(output);
  assert.match(
    message,
    /1 type error in files you did not edit \(caller\.ts\)/,
  );
  assert.match(message, /If your change caused them/);
  assert.doesNotMatch(message, /left the checkout unsound/);
});

test('a type error in a file the implementer wrote earlier comes back as its own, with the patch route and no other-files block', async () => {
  await using folder = await new TemporaryFiles().directory('feedback-');
  await using session = await new TemporaryFiles().directory('session-');
  await checkout(folder.path);
  const earlier = join(folder.path, 'earlier.ts');
  await writeFile(earlier, "export const e: number = 'a';\n");
  const file = join(folder.path, 'a.ts');
  await writeFile(file, 'export const x: number = 1;\n');

  const output = await postEdit(file, {
    extra: await transcript(session.path, [earlier, file]),
  });

  const message = feedback(output);
  assert.match(message, /Your Edit of .*a\.ts left the checkout unsound/);
  assert.match(message, /earlier\.ts\(1,14\): error TS2322/);
  assert.match(message, /wip\.patch/);
  assert.doesNotMatch(message, /files you did not edit/);
});

test('a solution-style tsconfig with comments still has its referenced programs typechecked', async () => {
  await using folder = await new TemporaryFiles().directory('feedback-');
  const root = folder.path;
  await git('git', ['init', '-q', root], { env: childEnv });
  await symlink(workspaceModules, join(root, 'node_modules'));
  await writeFile(
    join(root, 'tsconfig.json'),
    `// The programs live in their own files.
{
  "files": [],
  "include": [],
  /* lib first */
  "references": [{ "path": "./tsconfig.lib.json" }],
}
`,
  );
  await writeFile(
    join(root, 'tsconfig.lib.json'),
    JSON.stringify({
      compilerOptions: { strict: true, composite: true },
      include: ['*.ts'],
    }),
  );
  const file = join(root, 'a.ts');
  await writeFile(file, "export const x: number = 'a';\n");

  const output = await postEdit(file);

  const message = feedback(output);
  assert.match(message, /-p tsconfig\.lib\.json` failed/);
  assert.match(message, /a\.ts\(1,14\): error TS2322/);
});

test('an implementer edit that compiles and is formatted gets no feedback', async (t) => {
  await test.each(['Edit', 'Write'] as const, (tool) =>
    t.test(tool, async () => {
      await using folder = await new TemporaryFiles().directory('feedback-');
      await checkout(folder.path);
      const file = join(folder.path, 'a.ts');
      await writeFile(file, 'export const x: number = 1;\n');

      const output = await postEdit(file, { tool });

      assert.equal(output, undefined);
    }),
  );
});

test('an implementer edit that leaves a file unformatted gets the prettier result', async (t) => {
  await test.each(
    [
      ['a.ts', 'export const x  =  1\n'],
      ['data.json', '{"a":1,\n"b":2}\n'],
    ] as const,
    ([name, content]) =>
      t.test(name, async () => {
        await using folder = await new TemporaryFiles().directory('feedback-');
        await checkout(folder.path);
        const file = join(folder.path, name);
        await writeFile(file, content);

        const output = await postEdit(file);

        const message = feedback(output);
        assert.match(message, new RegExp(`prettier --check ${name}\``));
      }),
  );
});

test('an implementer edit of a package.json that leaves nx out of sync gets the sync:check result', async () => {
  await using folder = await new TemporaryFiles().directory('feedback-');
  const root = folder.path;
  await git('git', ['init', '-q', root], { env: childEnv });
  await symlink(workspaceModules, join(root, 'node_modules'));
  await mkdir(join(root, 'packages', 'a'), { recursive: true });
  await mkdir(join(root, 'packages', 'b'), { recursive: true });
  await writeFile(
    join(root, 'nx.json'),
    JSON.stringify({
      plugins: [
        {
          plugin: '@nx/js/typescript',
          options: { typecheck: { targetName: 'typecheck' } },
        },
      ],
    }),
  );
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: 'root', private: true, workspaces: ['packages/*'] }),
  );
  await writeFile(
    join(root, 'tsconfig.base.json'),
    JSON.stringify({
      compilerOptions: {
        composite: true,
        declaration: true,
        module: 'nodenext',
        moduleResolution: 'nodenext',
      },
    }),
  );
  await writeFile(
    join(root, 'tsconfig.json'),
    JSON.stringify({
      extends: './tsconfig.base.json',
      files: [],
      references: [{ path: './packages/a' }, { path: './packages/b' }],
    }),
  );
  for (const name of ['a', 'b']) {
    await writeFile(
      join(root, 'packages', name, 'tsconfig.json'),
      JSON.stringify({
        extends: '../../tsconfig.base.json',
        include: ['*.ts'],
      }),
    );
    await writeFile(
      join(root, 'packages', name, 'index.ts'),
      'export const x = 1;\n',
    );
    await writeFile(
      join(root, 'packages', name, 'package.json'),
      JSON.stringify({ name, version: '0.0.0' }),
    );
  }
  // a now depends on b, and a's tsconfig does not reference b yet.
  const file = join(root, 'packages', 'a', 'package.json');
  await writeFile(
    file,
    `${JSON.stringify({ name: 'a', version: '0.0.0', dependencies: { b: '*' } }, null, 2)}\n`,
  );

  const output = await postEdit(file);

  const message = feedback(output);
  assert.match(message, /nx sync:check/);
  assert.match(message, /Missing references: packages\/b\/tsconfig\.json/);
});

test('an edit by another agent or the main session gets no feedback, even when it breaks the types', async (t) => {
  await test.each(
    ['coding:reviewer', 'general-purpose', ''] as const,
    (agent) =>
      t.test(`agent ${JSON.stringify(agent)}`, async () => {
        await using folder = await new TemporaryFiles().directory('feedback-');
        await checkout(folder.path);
        const file = join(folder.path, 'a.ts');
        await writeFile(file, "export const x: number = 'a';\n");

        const output = await postEdit(file, { agent });

        assert.equal(output, undefined);
      }),
  );
});

test('an implementer write outside any git checkout, such as its scratch report, gets no feedback', async () => {
  await using folder = await new TemporaryFiles().directory('feedback-');
  // prettier is there to run; only the checkout is missing.
  await symlink(workspaceModules, join(folder.path, 'node_modules'));
  const file = join(folder.path, 'report.md');
  await writeFile(file, '#   Report\n\n*  unformatted\n');

  const output = await postEdit(file, { tool: 'Write' });

  assert.equal(output, undefined);
});
