import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

const SOURCE = new URL('./source-agent-shell.ts', import.meta.url).pathname;
const AGENT_SHELL = 'echo agent-shell\n';

// A plugin root holding the hook and an agent-shell.sh beside it, as the plugin
// cache does (`git: false`) or as a checkout of this repo does (`git: true`).
function pluginRoot(root: string, { git }: { git: boolean }) {
  const checkout = join(root, 'checkout');
  mkdirSync(join(checkout, 'coding', 'shell-guard'), { recursive: true });
  // Node runs the hook from its real path, which a temp folder's link (macOS /var) is not.
  const folder = realpathSync(join(checkout, 'coding', 'shell-guard'));
  if (git) {
    const init = spawnSync('git', ['init', '-q'], {
      cwd: checkout,
      encoding: 'utf8',
    });
    assert.equal(init.status, 0, init.stderr);
  }
  const hook = join(folder, 'source-agent-shell.ts');
  copyFileSync(SOURCE, hook);
  const agentShell = join(folder, 'agent-shell.sh');
  writeFileSync(agentShell, AGENT_SHELL);
  const run = (envFile?: string) =>
    spawnSync(
      process.execPath,
      envFile === undefined ? [hook] : [hook, envFile],
      { cwd: root, encoding: 'utf8' },
    );
  return {
    checkout,
    agentShell,
    line: `source '${agentShell}'`,
    run,
  };
}

test('appends the source line of its agent-shell.sh to the env file', () => {
  using dir = new TemporaryFiles().directorySync('source-agent-shell-');
  const plugin = pluginRoot(dir.path, { git: false });
  const envFile = join(dir.path, 'sessionstart-hook-0.sh');

  const result = plugin.run(envFile);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(readFileSync(envFile, 'utf8'), `${plugin.line}\n`);
});

test('a second run leaves one source line', () => {
  using dir = new TemporaryFiles().directorySync('source-agent-shell-');
  const plugin = pluginRoot(dir.path, { git: false });
  const envFile = join(dir.path, 'sessionstart-hook-0.sh');

  plugin.run(envFile);
  const result = plugin.run(envFile);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(envFile, 'utf8'), `${plugin.line}\n`);
});

test('a session resumed after a plugin update gets its line in place of the old version line, and keeps the rest', () => {
  using dir = new TemporaryFiles().directorySync('source-agent-shell-');
  const plugin = pluginRoot(dir.path, { git: false });
  const envFile = join(dir.path, 'sessionstart-hook-0.sh');
  writeFileSync(
    envFile,
    "export A=1\nsource '/plugins/cache/ezzabuzaid/coding/1.8.46/shell-guard/agent-shell.sh'\nexport B=2\n",
  );

  const result = plugin.run(envFile);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    readFileSync(envFile, 'utf8'),
    `export A=1\nexport B=2\n${plugin.line}\n`,
  );
});

test('keeps what the env file holds and starts the line on a new line', () => {
  using dir = new TemporaryFiles().directorySync('source-agent-shell-');
  const plugin = pluginRoot(dir.path, { git: false });
  const envFile = join(dir.path, 'sessionstart-hook-0.sh');
  writeFileSync(envFile, 'export A=1');

  const result = plugin.run(envFile);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(envFile, 'utf8'), `export A=1\n${plugin.line}\n`);
});

test('the written line makes bash run agent-shell.sh', () => {
  using dir = new TemporaryFiles().directorySync('source-agent-shell-');
  const plugin = pluginRoot(dir.path, { git: false });
  const envFile = join(dir.path, "it's here.sh");

  plugin.run(envFile);
  const shell = spawnSync(
    'bash',
    ['-c', `${readFileSync(envFile, 'utf8')}echo command`],
    { encoding: 'utf8' },
  );

  assert.equal(shell.status, 0, shell.stderr);
  assert.equal(shell.stdout, 'agent-shell\ncommand\n');
});

test('writes nothing and says nothing without an env file', () => {
  using dir = new TemporaryFiles().directorySync('source-agent-shell-');
  const plugin = pluginRoot(dir.path, { git: false });

  const results = [plugin.run(), plugin.run('')];

  assert.deepEqual(
    results.map(({ status, stdout, stderr }) => ({ status, stdout, stderr })),
    [
      { status: 0, stdout: '', stderr: '' },
      { status: 0, stdout: '', stderr: '' },
    ],
  );
});

test('refuses agent-shell.sh itself as the env file and leaves it unchanged', () => {
  using dir = new TemporaryFiles().directorySync('source-agent-shell-');
  const plugin = pluginRoot(dir.path, { git: false });

  const result = plugin.run(plugin.agentShell);

  assert.equal(result.status, 0);
  assert.match(result.stderr, /^source-agent-shell: CLAUDE_ENV_FILE is /);
  assert.equal(readFileSync(plugin.agentShell, 'utf8'), AGENT_SHELL);
});

test('refuses a link to agent-shell.sh as the env file', () => {
  using dir = new TemporaryFiles().directorySync('source-agent-shell-');
  const plugin = pluginRoot(dir.path, { git: false });
  const link = join(dir.path, 'env.sh');
  symlinkSync(plugin.agentShell, link);

  const result = plugin.run(link);

  assert.equal(result.status, 0);
  assert.match(result.stderr, /^source-agent-shell: /);
  assert.equal(readFileSync(plugin.agentShell, 'utf8'), AGENT_SHELL);
});

test('refuses an agent-shell.sh of another checkout, as the old settings env names', () => {
  using dir = new TemporaryFiles().directorySync('source-agent-shell-');
  const plugin = pluginRoot(dir.path, { git: false });
  const old = join(dir.path, 'agent-plugin', 'hooks', 'shell-guard');
  mkdirSync(old, { recursive: true });
  writeFileSync(join(old, 'agent-shell.sh'), AGENT_SHELL);

  const result = plugin.run(join(old, 'agent-shell.sh'));

  assert.equal(result.status, 0);
  assert.match(result.stderr, /^source-agent-shell: /);
  assert.equal(readFileSync(join(old, 'agent-shell.sh'), 'utf8'), AGENT_SHELL);
});

test('in a checkout, refuses an env file inside the repo and creates none', () => {
  using dir = new TemporaryFiles().directorySync('source-agent-shell-');
  const plugin = pluginRoot(dir.path, { git: true });
  const envFile = join(plugin.checkout, 'coding', 'env.sh');

  const result = plugin.run(envFile);

  assert.equal(result.status, 0);
  assert.match(result.stderr, /^source-agent-shell: /);
  assert.equal(existsSync(envFile), false);
});

test('in a checkout, appends to an env file outside the repo', () => {
  using dir = new TemporaryFiles().directorySync('source-agent-shell-');
  const plugin = pluginRoot(dir.path, { git: true });
  const envFile = join(dir.path, 'sessionstart-hook-0.sh');

  const result = plugin.run(envFile);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(envFile, 'utf8'), `${plugin.line}\n`);
});

test('an env file in a missing folder is reported and nothing is written', () => {
  using dir = new TemporaryFiles().directorySync('source-agent-shell-');
  const plugin = pluginRoot(dir.path, { git: false });
  const envFile = join(dir.path, 'missing', 'env.sh');

  const result = plugin.run(envFile);

  assert.equal(result.status, 0);
  assert.match(result.stderr, /^source-agent-shell: .*ENOENT/);
  assert.equal(existsSync(join(dir.path, 'missing')), false);
});
