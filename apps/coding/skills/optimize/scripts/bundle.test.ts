import assert from 'node:assert/strict';
import { access, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';
import { Command } from '@zukhruf/process';

import { writeToy } from './testing/cli.ts';

/** Runs a script of the bundle, which must exit with 0, and gives its stdout. */
async function run(script: string, args: readonly string[], cwd: string) {
  const ended = await new Command(process.execPath, [script, ...args], {
    env: process.env,
    clock: globalThis,
    cwd,
  }).run();
  assert.equal(ended.exitCode, 0, ended.stderr);
  return ended.stdout;
}

test('the bundles run alone, with no node_modules above them, as the plugin installs them', async () => {
  await using plugin = await new TemporaryFiles().directory('optimize-');
  const dist = join(plugin.path, 'dist');
  await cp(new URL('dist', import.meta.url), dist, { recursive: true });
  const work = join(plugin.path, 'work');
  await mkdir(work);
  const experiment = await writeToy(work);
  const script = (name: string) => join(dist, `${name}.mjs`);

  const timed = await run(
    script('time'),
    ['--runs', '2', '--', process.execPath, '-e', '0'],
    work,
  );
  const swept = await run(
    script('sweep'),
    [experiment, '--replicates', '2'],
    work,
  );
  await run(script('compare'), ['--json', 'compare.json'], work);
  await writeFile(join(work, 'grades.qrels'), 'q1 0 a 1\n');
  await writeFile(
    join(work, 'bm25.run'),
    'q1 Q0 b 1 2 bm25\nq1 Q0 a 2 1 bm25\n',
  );
  const scored = await run(
    script('score'),
    ['--qrels', 'grades.qrels', 'bm25.run'],
    work,
  );

  assert.match(timed, /\| 2 \| [\d.]+ ms \|/);
  assert.match(scored, /^\| bm25 \| 1 \| 0\.6309 \| 0\.5 \| 0\.1 \|$/m);
  const next = /^next: node (\S+) --db /m.exec(swept)?.[1];
  assert.equal(next, script('compare'));
  await access(next);
  assert.partialDeepStrictEqual(
    JSON.parse(await readFile(join(work, 'compare.json'), 'utf8')),
    { rows: [{ label: 'baseline', kind: 'baseline' }] },
  );
});
