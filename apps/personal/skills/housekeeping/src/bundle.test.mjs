import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { accessSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

import { staleFiles } from '@agent-plugin/coding-bundle';

import { options } from '../build.mjs';

// A session of one user message, in a HOME with no session ledger and a PATH with no
// agent-backlog: each script reads it through @deepagents/trajectory and lists what is open.
function run(script, root) {
  const home = join(root, 'home');
  mkdirSync(home);
  const transcript = join(root, 'session.jsonl');
  writeFileSync(
    transcript,
    `${JSON.stringify({
      type: 'user',
      cwd: root,
      timestamp: '2026-11-26T10:00:00.000Z',
      sessionId: 'session',
      message: { role: 'user', content: 'hello' },
    })}\n`,
  );
  return spawnSync(process.execPath, [script, '--transcript', transcript], {
    cwd: root,
    encoding: 'utf8',
    env: { HOME: home, PATH: '/usr/bin:/bin' },
  });
}

test('the committed bundles are what build.mjs makes of the sources', async () => {
  for (const option of options)
    assert.deepEqual(
      await staleFiles(option),
      [],
      `${option.outfile} is stale: run npm run build`,
    );
});

function runsAlone(name) {
  using root = new TemporaryFiles().directorySync('housekeeping-bundle-');
  const alone = join(root.path, 'plugin', `${name}.mjs`);
  mkdirSync(join(root.path, 'plugin'));
  copyFileSync(new URL(`../scripts/${name}.mjs`, import.meta.url), alone);

  const result = run(alone, root.path);

  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /session ledger not installed/);
}

test('close-check runs alone, with no node_modules above it, as the plugin installs it', () => {
  runsAlone('close-check');
});

test('records-check runs alone, with no node_modules above it, as the plugin installs it', () => {
  runsAlone('records-check');
});

// src/session.mjs builds the installer's path from its own URL; the bundle sits as deep as it.
test('the bundle in the checkout names the session ledger installer that exists', () => {
  using root = new TemporaryFiles().directorySync('housekeeping-bundle-');

  const result = run(
    new URL('../scripts/close-check.mjs', import.meta.url).pathname,
    root.path,
  );

  const installer = /install it: sh (\S+)/.exec(result.stdout)?.[1];
  assert.ok(installer, result.stdout + result.stderr);
  accessSync(installer);
});
