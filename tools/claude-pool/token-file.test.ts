import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmod, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

import { add } from './accounts.ts';
import { type KeychainAccount, readConfig } from './config.ts';
import { tokenFile } from './token-file.ts';

const keychainEntry = (alias: string): KeychainAccount => ({
  alias,
  email: `${alias}@example.com`,
  source: 'keychain',
  service: `${alias}-oauth-token`,
  account: `${alias}@example.com`,
});

const piped = (text: string) => Readable.from([text]);

test('a setup token is read by its service and account', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const tokens = join(directory.path, 'tokens.json');
  await writeFile(
    tokens,
    JSON.stringify({
      'a-oauth-token': { 'a@example.com': 'token-a', 'z@example.com': 'other' },
      'b-oauth-token': { 'b@example.com': 'token-b' },
    }),
    { mode: 0o600 },
  );
  const store = tokenFile(
    { tokens, credentials: join(directory.path, '.credentials.json') },
    piped(''),
  );

  const credential = await store.read(keychainEntry('a'));

  assert.deepEqual(credential, {
    token: 'token-a',
    expiresAt: Number.POSITIVE_INFINITY,
  });
});

test('a token file that group or others can read is refused with the fix', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const tokens = join(directory.path, 'tokens.json');
  await writeFile(
    tokens,
    JSON.stringify({ 'a-oauth-token': { 'a@example.com': 'token-a' } }),
  );
  await chmod(tokens, 0o644);
  const store = tokenFile(
    { tokens, credentials: join(directory.path, '.credentials.json') },
    piped(''),
  );

  await assert.rejects(
    store.read(keychainEntry('a')),
    (error: Error) =>
      error.message.includes(tokens) &&
      error.message.includes(`chmod 600 ${tokens}`),
  );
});

test("the native token and its expiry come from Claude Code's credentials file", async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const credentials = join(directory.path, '.credentials.json');
  await writeFile(
    credentials,
    JSON.stringify({
      claudeAiOauth: {
        accessToken: 'native-token',
        refreshToken: 'refresh',
        expiresAt: 1_900_000_000_000,
        scopes: ['user:inference'],
      },
    }),
    { mode: 0o600 },
  );
  const store = tokenFile(
    { tokens: join(directory.path, 'tokens.json'), credentials },
    piped(''),
  );

  const credential = await store.read({
    alias: 'claude',
    email: 'claude@example.com',
    source: 'native',
  });

  assert.deepEqual(credential, {
    token: 'native-token',
    expiresAt: 1_900_000_000_000,
  });
});

test('the default paths follow CLAUDE_CONFIG_DIR and CLAUDE_POOL_TOKENS', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const configDir = join(directory.path, 'claude');
  const tokens = join(directory.path, 'pool-tokens.json');
  await mkdir(configDir);
  await writeFile(
    join(configDir, '.credentials.json'),
    JSON.stringify({
      claudeAiOauth: { accessToken: 'native-token', expiresAt: 42 },
    }),
    { mode: 0o600 },
  );
  await writeFile(
    tokens,
    JSON.stringify({ 'a-oauth-token': { 'a@example.com': 'token-a' } }),
    { mode: 0o600 },
  );
  const module = new URL('./token-file.ts', import.meta.url).href;
  const script = `
    import { tokenFile, tokenFilePaths } from ${JSON.stringify(module)};
    const store = tokenFile(tokenFilePaths(), process.stdin);
    const native = await store.read({
    alias: 'claude',
    email: 'claude@example.com',
    source: 'native',
  });
    const setup = await store.read(${JSON.stringify(keychainEntry('a'))});
    console.log(JSON.stringify([native.token, native.expiresAt, setup.token]));
  `;

  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--input-type=module', '--eval', script],
    {
      env: {
        ...process.env,
        CLAUDE_CONFIG_DIR: configDir,
        CLAUDE_POOL_TOKENS: tokens,
      },
    },
  );

  assert.deepEqual(JSON.parse(stdout), ['native-token', 42, 'token-a']);
});

test('add stores each token from stdin in an owner-only file and keeps the tokens before it', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const configPath = join(directory.path, 'accounts.json');
  await writeFile(
    configPath,
    `${JSON.stringify({ port: 0, rotation: [], excluded: [] })}\n`,
  );
  const paths = {
    tokens: join(directory.path, 'claude-pool', 'tokens.json'),
    credentials: join(directory.path, '.credentials.json'),
  };

  await add(
    configPath,
    { alias: 'p', email: 'p@example.com' },
    tokenFile(paths, piped('token-p\n')),
  );
  await add(
    configPath,
    { alias: 'q', email: 'q@example.com' },
    tokenFile(paths, piped('token-q\n')),
  );

  assert.equal((await stat(paths.tokens)).mode & 0o777, 0o600);
  const store = tokenFile(paths, piped(''));
  const { rotation } = await readConfig(configPath);
  const read = await Promise.all(
    rotation.map(async (entry) => (await store.read(entry)).token),
  );
  assert.deepEqual(read, ['token-p', 'token-q']);
  assert.equal((await readFile(configPath, 'utf8')).includes('token-'), false);
});

test('an entry without a stored token fails with an error that names its alias', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const tokens = join(directory.path, 'tokens.json');
  await writeFile(
    tokens,
    JSON.stringify({ 'a-oauth-token': { 'a@example.com': 'token-a' } }),
    { mode: 0o600 },
  );
  const store = tokenFile(
    { tokens, credentials: join(directory.path, '.credentials.json') },
    piped(''),
  );

  await assert.rejects(store.read(keychainEntry('p')), /no setup token for p /);
});
