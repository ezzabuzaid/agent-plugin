import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

const run = promisify(execFile);
const cli = join(import.meta.dirname, '..', 'cli.ts');

const flat =
  '---\nname: keep-working\ndescription: keep working\ntype: feedback\n---\nStart every independent item.\n';

async function createMemoryDir(home: string, project: string) {
  const memoryDir = join(home, '.claude', 'projects', project, 'memory');
  await mkdir(memoryDir, { recursive: true });
  return memoryDir;
}

test('export reports a file whose frontmatter does not parse as a diagnostic, not as a memory', async () => {
  await using home = await new TemporaryFiles().directory('memory-report-');
  const memoryDir = await createMemoryDir(
    home.path,
    '-Users-someone-Desktop-app',
  );
  await writeFile(join(memoryDir, 'feedback_keep_working.md'), flat);
  await writeFile(
    join(memoryDir, 'feedback_broken.md'),
    '---\nname: broken\ndescription: a: b: c\ntype: feedback\n---\nBody.\n',
  );

  const { stdout } = await run(process.execPath, [cli, 'export'], {
    env: { ...process.env, HOME: home.path },
  });

  const [project] = JSON.parse(stdout);
  assert.deepEqual(
    project.memories.map((m: { file: string }) => m.file),
    ['feedback_keep_working.md'],
  );
  assert.deepEqual(
    project.diagnostics.map((d: { code: string; path: string }) => [
      d.code,
      d.path,
    ]),
    [['invalid_memory_frontmatter', join(memoryDir, 'feedback_broken.md')]],
  );
});

test('issues and summary name the file that does not parse', async () => {
  await using home = await new TemporaryFiles().directory('memory-report-');
  const memoryDir = await createMemoryDir(
    home.path,
    '-Users-someone-Desktop-app',
  );
  await writeFile(join(memoryDir, 'MEMORY.md'), '- [Keep](keep.md)\n');
  await writeFile(join(memoryDir, 'feedback_keep_working.md'), flat);
  await writeFile(
    join(memoryDir, 'feedback_no_type.md'),
    '---\nname: no-type\ndescription: no type\n---\nBody.\n',
  );
  const env = { ...process.env, HOME: home.path };

  const issues = await run(process.execPath, [cli, 'issues'], { env });
  const summary = await run(process.execPath, [cli, 'summary'], { env });

  assert.match(
    issues.stdout,
    /⨯ invalid_memory_field {2}feedback_no_type\.md\n {6}\S/,
  );
  assert.match(
    summary.stdout,
    /^TOTAL \(1 projects\)\s+1\s+0\s+1\s+0\s+0\s+0\s+1$/m,
  );
});

test('export loads only the projects whose id contains the --project filter', async () => {
  await using home = await new TemporaryFiles().directory('memory-report-');
  for (const project of [
    '-Users-someone-Desktop-app',
    '-Users-someone-Desktop-api',
  ]) {
    const memoryDir = await createMemoryDir(home.path, project);
    await writeFile(join(memoryDir, 'feedback_keep_working.md'), flat);
  }

  const { stdout } = await run(
    process.execPath,
    [cli, 'export', '--project', 'Desktop-api'],
    { env: { ...process.env, HOME: home.path } },
  );

  assert.deepEqual(
    JSON.parse(stdout).map((p: { id: string }) => p.id),
    ['-Users-someone-Desktop-api'],
  );
});

test('export loads memories in both the flat and the metadata layout', async () => {
  await using home = await new TemporaryFiles().directory('memory-report-');
  const memoryDir = await createMemoryDir(
    home.path,
    '-Users-someone-Desktop-app',
  );
  await writeFile(join(memoryDir, 'feedback_flat.md'), flat);
  await writeFile(
    join(memoryDir, 'project_nested.md'),
    '---\nname: nested\ndescription: nested layout\nmetadata:\n  node_type: memory\n  type: project\n---\nNested body.\n',
  );

  const { stdout } = await run(process.execPath, [cli, 'export'], {
    env: { ...process.env, HOME: home.path },
  });

  const [project] = JSON.parse(stdout);
  assert.deepEqual(
    project.memories
      .map((m: { file: string; bodyType: string; layout: string }) => [
        m.file,
        m.bodyType,
        m.layout,
      ])
      .sort(),
    [
      ['feedback_flat.md', 'feedback', 'flat'],
      ['project_nested.md', 'project', 'metadata'],
    ],
  );
});
