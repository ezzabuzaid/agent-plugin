import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';
import z from 'zod';

import { sealedEnv } from '../testing/sealed-env.ts';

const exported = z.array(
  z.object({
    id: z.string(),
    memories: z.array(
      z.object({ file: z.string(), bodyType: z.string(), layout: z.string() }),
    ),
    diagnostics: z.array(z.object({ code: z.string(), path: z.string() })),
  }),
);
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

  const stdout = execFileSync(process.execPath, [cli, 'export'], {
    env: sealedEnv(home.path),
    encoding: 'utf8',
  });

  const [project] = exported.parse(JSON.parse(stdout));
  assert.ok(project);
  assert.deepEqual(
    project.memories.map(({ file }) => file),
    ['feedback_keep_working.md'],
  );
  assert.deepEqual(project.diagnostics, [
    {
      code: 'invalid_memory_frontmatter',
      path: join(memoryDir, 'feedback_broken.md'),
    },
  ]);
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
  const env = sealedEnv(home.path);

  const issues = execFileSync(process.execPath, [cli, 'issues'], {
    env,
    encoding: 'utf8',
  });
  const summary = execFileSync(process.execPath, [cli, 'summary'], {
    env,
    encoding: 'utf8',
  });

  assert.match(
    issues,
    /⨯ invalid_memory_field {2}feedback_no_type\.md\n {6}\S/,
  );
  assert.match(summary, /^TOTAL \(1 projects\)\s+1\s+0\s+1\s+0\s+0\s+0\s+1$/m);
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

  const stdout = execFileSync(
    process.execPath,
    [cli, 'export', '--project', 'Desktop-api'],
    { env: sealedEnv(home.path), encoding: 'utf8' },
  );

  assert.deepEqual(
    exported.parse(JSON.parse(stdout)).map(({ id }) => id),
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

  const stdout = execFileSync(process.execPath, [cli, 'export'], {
    env: sealedEnv(home.path),
    encoding: 'utf8',
  });

  const [project] = exported.parse(JSON.parse(stdout));
  assert.ok(project);
  assert.deepEqual(
    project.memories.toSorted((a, b) => a.file.localeCompare(b.file)),
    [
      { file: 'feedback_flat.md', bodyType: 'feedback', layout: 'flat' },
      { file: 'project_nested.md', bodyType: 'project', layout: 'metadata' },
    ],
  );
});
