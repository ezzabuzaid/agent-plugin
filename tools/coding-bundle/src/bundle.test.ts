import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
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

import { TemporaryFiles } from '@zukhruf/fs';

import {
  REQUIRE_SHIM,
  bundleOptions,
  staleFiles,
  writeBundle,
} from './bundle.ts';

const bundleModule = new URL('bundle.ts', import.meta.url).href;

/** A project whose build file hands two bundles, one with a binary asset, to bundleCommand. */
async function project() {
  const folder = await new TemporaryFiles().directory('bundle-', {
    files: {
      'src/a.js': "import path from './a.wasm';\nconsole.log(path);\n",
      'src/b.js': "console.log('one');\n",
      'build.mjs': `import { bundleCommand, bundleOptions } from ${JSON.stringify(bundleModule)};
const root = import.meta.dirname;
await bundleCommand(
  {
    ...bundleOptions({ root, entries: [root + '/src/a.js'], outdir: root + '/bundle' }),
    loader: { '.wasm': 'file' },
    assetNames: '[name]',
  },
  bundleOptions({ root, entry: root + '/src/b.js', outfile: root + '/b.mjs' }),
);
`,
    },
  });
  await writeFile(join(folder.path, 'src/a.wasm'), Buffer.from([0, 0xfe]));
  return {
    path: folder.path,
    build: (...args: string[]) => {
      const { status, stdout, stderr } = spawnSync(
        process.execPath,
        ['build.mjs', ...args],
        { cwd: folder.path, encoding: 'utf8' },
      );
      return { status, stdout, stderr };
    },
    [Symbol.asyncDispose]: () => folder[Symbol.asyncDispose](),
  };
}

const passed = { status: 0, stdout: '', stderr: '' };
const staleReport = (...files: string[]) => ({
  status: 1,
  stdout: '',
  stderr: [
    'The committed bundle is not what a build of the source makes. Stale files:',
    ...files.map((file) => `  ${file}`),
    "Run the project's build target and commit the files.\n",
  ].join('\n'),
});

test('a build file writes each bundle, and its --check passes on what it wrote', async () => {
  await using probe = await project();

  const written = probe.build();
  const checked = probe.build('--check');

  assert.deepEqual(written, passed);
  assert.deepEqual(checked, passed);
  assert.deepEqual((await readdir(join(probe.path, 'bundle'))).toSorted(), [
    'a.mjs',
    'a.wasm',
  ]);
});

test('--check fails with the stale files of every bundle and writes none of them', async () => {
  await using probe = await project();
  probe.build();
  // Read as UTF-8, this byte and the one it replaces are the same character.
  await writeFile(join(probe.path, 'bundle/a.wasm'), Buffer.from([0, 0xff]));
  await writeFile(join(probe.path, 'src/b.js'), "console.log('two');\n");

  const checked = probe.build('--check');
  const again = probe.build('--check');

  assert.deepEqual(checked, staleReport('bundle/a.wasm', 'b.mjs'));
  assert.deepEqual(again, checked);
});

test('--check names each file of a bundle that was never written', async () => {
  await using probe = await project();

  const checked = probe.build('--check');

  assert.deepEqual(
    checked,
    staleReport('bundle/a.wasm', 'bundle/a.mjs', 'b.mjs'),
  );
});

test('a build file refuses an argument it does not know and writes nothing', async () => {
  await using probe = await project();

  const { status, stderr } = probe.build('--chekc');

  assert.equal(status, 1);
  assert.match(stderr, /Unknown option '--chekc'/);
  assert.equal(existsSync(join(probe.path, 'b.mjs')), false);
});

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
  const entryTimes = await Promise.all(
    ['a.mjs', 'b.mjs'].map((name) => written(join(outdir, name))),
  );
  assert.ok(
    entryTimes.every((time) => time >= lastChunk),
    'each entry must be written after every chunk',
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

  const stdout = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', check],
    { cwd: elsewhere, encoding: 'utf8' },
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

  const stdout = execFileSync(process.execPath, [outfile], {
    encoding: 'utf8',
  });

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
  const written = new AbortController();
  const missing: string[] = [];
  const partial: string[] = [];
  const reader = (async () => {
    while (!written.signal.aborted) {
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
  written.abort();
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

/** A project whose build file splits two entries, the first a program with a #! line, each with its own banner. */
async function bannerProject() {
  const folder = await new TemporaryFiles().directory('bundle-', {
    files: {
      'shared.ts': 'export const shared = 1;\n',
      'cli.ts':
        "#!/usr/bin/env node\nimport { shared } from './shared.ts';\nconsole.log('cli ' + shared);\n",
      'plain.ts':
        "import { shared } from './shared.ts';\nconsole.log('plain', shared);\n",
      'build.mjs': `import { bundleCommand, bundleOptions } from ${JSON.stringify(bundleModule)};
const root = import.meta.dirname;
await bundleCommand({
  ...bundleOptions(
    {
      root,
      entries: [root + '/cli.ts', root + '/plain.ts'],
      outdir: root + '/bundle',
      entryBanners: {
        [root + '/cli.ts']: ['// cli: line one', '// cli: line two'],
        [root + '/plain.ts']: ['// plain: its contract'],
      },
    },
    ['// every file'],
  ),
  loader: { '.wasm': 'file' },
});
`,
    },
  });
  return {
    path: folder.path,
    build: (...args: string[]) => {
      const { status, stdout, stderr } = spawnSync(
        process.execPath,
        ['build.mjs', ...args],
        { cwd: folder.path, encoding: 'utf8' },
      );
      return { status, stdout, stderr };
    },
    [Symbol.asyncDispose]: () => folder[Symbol.asyncDispose](),
  };
}

// Breaks when an entry's banner reaches another output, as esbuild's own banner
// does, when the every-file banner is lost, or when a #! line leaves line 1.
test('each entry file of a split bundle starts with its own banner, and a chunk has only the every-file banner', async () => {
  await using probe = await bannerProject();

  const written = probe.build();

  assert.deepEqual(written, passed);
  const bundle = join(probe.path, 'bundle');
  const lines = async (path: string) =>
    (await readFile(join(bundle, path), 'utf8')).split('\n');
  const cli = await lines('cli.mjs');
  const plain = await lines('plain.mjs');
  assert.deepEqual(cli.slice(0, 4), [
    '#!/usr/bin/env node',
    '// cli: line one',
    '// cli: line two',
    '// every file',
  ]);
  assert.deepEqual(plain.slice(0, 2), [
    '// plain: its contract',
    '// every file',
  ]);
  assert.doesNotMatch(cli.join('\n'), /\/\/ plain:/);
  assert.doesNotMatch(plain.join('\n'), /\/\/ cli:/);
  const names = await readdir(join(bundle, 'chunks'));
  const chunks = await Promise.all(
    names.map((name) => lines(join('chunks', name))),
  );
  assert.deepEqual(
    chunks.map(([first]) => first),
    ['// every file'],
  );
  assert.doesNotMatch(chunks.flat().join('\n'), /\/\/ (cli|plain):/);
});

// Breaks when the banner goes above the #! line or the mode is read from bytes
// that no longer start with it: the shell then cannot run the file.
test('an entry with a #! line and its own banner runs as a program', async () => {
  await using probe = await bannerProject();
  probe.build();

  const stdout = execFileSync(join(probe.path, 'bundle/cli.mjs'), {
    encoding: 'utf8',
  });

  assert.equal(stdout, 'cli 1\n');
});

// Breaks when the check compares with esbuild's bytes instead of the written
// ones: every entry is then stale, or a changed banner is not seen.
test('--check passes on the entry banners it wrote and names the one entry whose banner changed on disk', async () => {
  await using probe = await bannerProject();
  probe.build();
  const fresh = probe.build('--check');
  const plain = join(probe.path, 'bundle/plain.mjs');
  const text = await readFile(plain, 'utf8');
  await writeFile(plain, text.replace('its contract', 'an old contract'));

  const changed = probe.build('--check');

  assert.deepEqual(fresh, passed);
  assert.deepEqual(changed, staleReport('bundle/plain.mjs'));
});

// Breaks when the check ignores the banners of the options it is given: a new
// banner in the build file would then never reach the committed bundle.
test('a changed entry banner in the options makes that entry alone stale until it is written', async () => {
  await using folder = await new TemporaryFiles().directory('bundle-', {
    files: { 'a.ts': "console.log('a');\n", 'b.ts': "console.log('b');\n" },
  });
  const outdir = join(folder.path, 'bundle');
  const options = (contract: string) =>
    bundleOptions({
      root: folder.path,
      entries: ['./a.ts', './b.ts'],
      outdir,
      entryBanners: { './a.ts': [contract], './b.ts': ['// b'] },
    });
  await writeBundle(options('// old'));

  const before = await staleFiles(options('// new'));
  await writeBundle(options('// new'));
  const after = await staleFiles(options('// new'));

  assert.deepEqual(before, [join(outdir, 'a.mjs')]);
  assert.deepEqual(after, []);
});

// Breaks when an entry is found by its path under the link while esbuild names
// it from the real folder: the entry then has no banner.
test('an entry of a root reached through a link gets its banner', async () => {
  await using folder = await new TemporaryFiles().directory('bundle-', {
    files: { 'deep/real/a.ts': "console.log('a');\n" },
  });
  const root = join(folder.path, 'link');
  await symlink(join(folder.path, 'deep/real'), root);
  const entry = join(root, 'a.ts');

  await writeBundle(
    bundleOptions({
      root,
      entries: [entry],
      outdir: join(root, 'bundle'),
      entryBanners: { [entry]: ['// a'] },
    }),
  );

  const text = await readFile(join(root, 'bundle/a.mjs'), 'utf8');
  assert.ok(text.startsWith('// a\n'));
});

// Breaks when a mistyped key is dropped: its entry would ship with no banner.
test('an entry banner for a file that is not an entry is refused by name', () => {
  assert.throws(
    () =>
      bundleOptions({
        root: '/project',
        entries: ['/project/a.ts'],
        outdir: '/project/bundle',
        entryBanners: { 'a.ts': ['// a'] },
      }),
    { name: 'TypeError', message: /the key "a\.ts", which is not one of/ },
  );
});

// Breaks when an entry that esbuild resolves to another path loses its banner in silence.
test('a banner whose entry is written without its extension is refused, and nothing is written', async () => {
  await using folder = await new TemporaryFiles().directory('bundle-', {
    files: { 'a.ts': "console.log('a');\n" },
  });
  const outdir = join(folder.path, 'bundle');
  const options = bundleOptions({
    root: folder.path,
    entries: ['./a'],
    outdir,
    entryBanners: { './a': ['// a'] },
  });

  await assert.rejects(writeBundle(options), /No output file .* "\.\/a"/);

  assert.equal(existsSync(outdir), false);
});

// Breaks when a build file that is not type-checked loses its header in silence.
test('a build file that gives entryBanners to a single-file bundle is refused, and nothing is written', async () => {
  await using folder = await new TemporaryFiles().directory('bundle-', {
    files: {
      'main.js': "console.log('one');\n",
      'build.mjs': `import { bundleCommand, bundleOptions } from ${JSON.stringify(bundleModule)};
const root = import.meta.dirname;
await bundleCommand(
  bundleOptions({ root, entry: root + '/main.js', outfile: root + '/main.mjs', entryBanners: { [root + '/main.js']: ['// main'] } }),
);
`,
    },
  });

  const { status, stderr } = spawnSync(process.execPath, ['build.mjs'], {
    cwd: folder.path,
    encoding: 'utf8',
  });

  assert.equal(status, 1);
  assert.match(stderr, /TypeError: entryBanners is for a split bundle/);
  assert.equal(existsSync(join(folder.path, 'main.mjs')), false);
});

// Breaks when a source map is written for a file whose lines the banner moved.
test('a source map beside an entry banner is refused, and nothing is written', async () => {
  await using folder = await new TemporaryFiles().directory('bundle-', {
    files: { 'a.ts': "console.log('a');\n" },
  });
  const entry = join(folder.path, 'a.ts');
  const outdir = join(folder.path, 'bundle');
  const options = {
    ...bundleOptions({
      root: folder.path,
      entries: [entry],
      outdir,
      entryBanners: { [entry]: ['// a'] },
    }),
    sourcemap: true,
  };

  await assert.rejects(
    writeBundle(options),
    /with entryBanners or with sourcemap, not both/,
  );

  assert.equal(existsSync(outdir), false);
});
