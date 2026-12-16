import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  mkdir,
  readFile,
  readdir,
  rename,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

import {
  REQUIRE_SHIM,
  bundleOptions,
  staleFiles,
  writeBundle,
} from './bundle.ts';

const run = promisify(execFile);

test('a written bundle is fresh, and a changed or missing bundle file is named stale', async () => {
  await using folder = await new TemporaryFiles().directory('bundle-');
  const entry = join(folder.path, 'main.ts');
  await writeFile(entry, "console.log('one');\n");
  const outfile = join(folder.path, 'dist/main.mjs');
  const options = bundleOptions({ root: folder.path, entry, outfile });
  await writeBundle(options);

  const fresh = await staleFiles(options);
  await writeFile(entry, "console.log('two');\n");
  const changed = await staleFiles(options);
  await writeFile(entry, "console.log('one');\n");
  await writeFile(outfile, '');
  const edited = await staleFiles(options);

  assert.deepEqual(fresh, []);
  assert.deepEqual(changed, [outfile]);
  assert.deepEqual(edited, [outfile]);
});

test('a split bundle names a chunk the build no longer makes, and a rewrite removes it', async () => {
  await using folder = await new TemporaryFiles().directory('bundle-');
  await writeFile(join(folder.path, 'shared.ts'), 'export const shared = 1;\n');
  const entries = ['a', 'b'].map((name) => join(folder.path, `${name}.ts`));
  for (const entry of entries)
    await writeFile(
      entry,
      "import { shared } from './shared.ts';\nconsole.log(shared);\n",
    );
  const outdir = join(folder.path, 'bundle');
  const options = bundleOptions({ root: folder.path, entries, outdir });
  await writeBundle(options);
  const left = join(outdir, 'chunks/old-chunk.mjs');
  await writeFile(left, '');

  const before = await staleFiles(options);
  await writeBundle(options);
  const after = await staleFiles(options);

  assert.deepEqual(before, [left]);
  assert.deepEqual(after, []);
  assert.equal((await stat(join(outdir, 'a.mjs'))).mode & 0o111, 0);
  assert.deepEqual((await readdir(outdir)).toSorted(), [
    'a.mjs',
    'b.mjs',
    'chunks',
  ]);
});

// A hook that loads a split bundle's entry while the bundle is rewritten must
// find every chunk that entry imports, so the chunks are written first.
test('a split bundle writes each entry after every chunk, so a reader of a new entry finds its chunks', async () => {
  await using folder = await new TemporaryFiles().directory('bundle-');
  await writeFile(join(folder.path, 'shared.ts'), 'export const shared = 1;\n');
  const entries = ['a', 'b'].map((name) => join(folder.path, `${name}.ts`));
  for (const entry of entries)
    await writeFile(
      entry,
      "import { shared } from './shared.ts';\nconsole.log(shared);\n",
    );
  const outdir = join(folder.path, 'bundle');

  await writeBundle(bundleOptions({ root: folder.path, entries, outdir }));

  const written = async (path: string) =>
    (await stat(path, { bigint: true })).mtimeNs;
  const chunks = await readdir(join(outdir, 'chunks'));
  assert.ok(chunks.length > 0, 'the shared module is a chunk');
  const lastChunk = (
    await Promise.all(
      chunks.map((name) => written(join(outdir, 'chunks', name))),
    )
  ).reduce((max, time) => (time > max ? time : max));
  for (const name of ['a.mjs', 'b.mjs'])
    assert.ok(
      (await written(join(outdir, name))) >= lastChunk,
      `${name} must be written after every chunk`,
    );
});

// #7199: esbuild writes each module's path as a comment relative to its
// working folder, so a staleness check run from another folder saw a fresh
// bundle as stale. The spec's root pins that folder.
test('a bundle written from one folder is fresh when checked from another', async () => {
  await using folder = await new TemporaryFiles().directory('bundle-');
  await mkdir(join(folder.path, 'src'));
  const entry = join(folder.path, 'src/main.ts');
  await writeFile(entry, "console.log('one');\n");
  const outfile = join(folder.path, 'dist/main.mjs');
  const spec = { root: folder.path, entry, outfile };
  await writeBundle(bundleOptions(spec));
  const elsewhere = join(folder.path, 'src');
  const check = `import { bundleOptions, staleFiles } from ${JSON.stringify(new URL('bundle.ts', import.meta.url).pathname)};
process.stdout.write(JSON.stringify(await staleFiles(bundleOptions(${JSON.stringify(spec)}))));`;

  const { stdout } = await run(
    process.execPath,
    ['--input-type=module', '-e', check],
    { cwd: elsewhere },
  );

  assert.deepEqual(JSON.parse(stdout), []);
});

// The pre-push snapshot links each node_modules entry to the checkout's or to
// an install elsewhere, and esbuild wrote each dependency's path comment from
// its real path outside the project, so every committed bundle was stale there
// (agent-plugin cbeba30). A dependency is named by the path it is imported from.
test('a bundle is fresh when its dependency folder becomes a link to an install elsewhere', async () => {
  await using folder = await new TemporaryFiles().directory('bundle-');
  await using install = await new TemporaryFiles().directory('install-');
  const project = join(folder.path, 'project');
  const dependency = join(project, 'node_modules/dep');
  await mkdir(dependency, { recursive: true });
  await writeFile(
    join(dependency, 'package.json'),
    JSON.stringify({ name: 'dep', main: 'index.js' }),
  );
  await writeFile(join(dependency, 'index.js'), 'export const dep = 1;\n');
  const entry = join(project, 'main.ts');
  await writeFile(entry, "import { dep } from 'dep';\nconsole.log(dep);\n");
  const options = bundleOptions({
    root: project,
    entry,
    outfile: join(project, 'dist/main.mjs'),
  });
  await writeBundle(options);
  const installed = join(install.path, 'dep');
  await rename(dependency, installed);
  await symlink(installed, dependency);

  const stale = await staleFiles(options);

  assert.deepEqual(stale, []);
});

test('a bundle with the require shim runs a CommonJS dependency that requires a Node built-in', async () => {
  await using folder = await new TemporaryFiles().directory('bundle-');
  await mkdir(join(folder.path, 'dep'));
  await writeFile(
    join(folder.path, 'dep/index.cjs'),
    "const { sep } = require('node:path');\nmodule.exports = `sep:${sep}`;\n",
  );
  const entry = join(folder.path, 'main.ts');
  await writeFile(
    entry,
    "import dep from './dep/index.cjs';\nconsole.log(dep);\n",
  );
  const outfile = join(folder.path, 'alone/main.mjs');
  await writeBundle(
    bundleOptions({ root: folder.path, entry, outfile }, [
      '// Built by a test.',
      REQUIRE_SHIM,
    ]),
  );

  const { stdout } = await run(process.execPath, [outfile]);

  assert.equal(stdout, 'sep:/\n');
});

// A test that reads a bundle while the project's build rewrites it (nx runs a
// project's build and test at once) found no bundle folder: writeBundle emptied
// the folder first, then built into it (pre-push of agent-plugin b1b32b9, ENOENT).
test('a reader never finds the bundle folder or an entry file missing or half-written while it is rewritten', async () => {
  await using folder = await new TemporaryFiles().directory('bundle-');
  await writeFile(join(folder.path, 'shared.ts'), 'export const shared = 1;\n');
  const entries = ['a', 'b'].map((name) => join(folder.path, `${name}.ts`));
  for (const entry of entries)
    await writeFile(
      entry,
      "import { shared } from './shared.ts';\nconsole.log(shared);\n",
    );
  const outdir = join(folder.path, 'bundle');
  const options = bundleOptions({ root: folder.path, entries, outdir });
  await writeBundle(options);

  const entryFile = join(outdir, 'a.mjs');
  const whole = await readFile(entryFile, 'utf8');
  let writing = true;
  const missing: string[] = [];
  const partial: string[] = [];
  const reader = (async () => {
    while (writing) {
      for (const path of [outdir, entryFile])
        if (!existsSync(path)) missing.push(path);
      // Under a write that empties the folder this read throws ENOENT, which
      // fails the test through `await reader` below.
      const text = await readFile(entryFile, 'utf8');
      if (text !== whole) partial.push(text);
      await setImmediate();
    }
  })();
  for (let round = 0; round < 5; round++) await writeBundle(options);
  writing = false;
  await reader;

  assert.deepEqual(missing, []);
  assert.equal(partial.length, 0, 'a reader saw a half-written a.mjs');
});

// esbuild makes an output that starts with #! executable; writeBundle, which
// writes the files itself, keeps that (the automations CLI bundle is 100755).
test('a bundle file that starts with a hashbang is written executable', async () => {
  await using folder = await new TemporaryFiles().directory('bundle-');
  const entry = join(folder.path, 'cli.ts');
  await writeFile(entry, "#!/usr/bin/env node\nconsole.log('cli');\n");
  const outfile = join(folder.path, 'dist/cli.mjs');

  await writeBundle(bundleOptions({ root: folder.path, entry, outfile }));

  assert.equal((await stat(outfile)).mode & 0o111, 0o111);
});
