import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

import { add } from './accounts.ts';
import { type KeychainAccount, readConfig } from './config.ts';
import { type CredentialStorePaths, credentialStore } from './token-file.ts';

const keychainEntry = (alias: string): KeychainAccount => ({
  alias,
  email: `${alias}@example.com`,
  source: 'keychain',
  service: `${alias}-oauth-token`,
  account: `${alias}@example.com`,
});

const piped = (text: string) => Readable.from([text]);

/**
 * A stand-in for `systemd-creds --user`: `encrypt --name=<n> - -` seals stdin under its name, `decrypt --name=<n> - -`
 * opens only a blob sealed under the same name, as the real one does. Each argv goes to `argv.log` beside it.
 */
async function fakeSystemdCreds(folder: string): Promise<string> {
  const program = join(folder, 'systemd-creds');
  const log = join(folder, 'argv.log');
  await writeFile(
    program,
    `#!${process.execPath}
import { appendFileSync } from 'node:fs';
import { text } from 'node:stream/consumers';
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n');
const name = args.find((arg) => arg.startsWith('--name=')).slice('--name='.length);
const input = await text(process.stdin);
if (args[0] !== '--user') { process.stderr.write('not --user\\n'); process.exit(1); }
if (args[1] === 'encrypt') {
  process.stdout.write('sealed:' + name + ':' + Buffer.from(input).toString('base64'));
} else {
  const [tag, sealedName, body] = input.split(':');
  if (tag !== 'sealed' || sealedName !== name) { process.stderr.write('credential name mismatch\\n'); process.exit(1); }
  process.stdout.write(Buffer.from(body, 'base64'));
}
`,
    { mode: 0o755 },
  );
  return program;
}

async function storePaths(folder: string): Promise<CredentialStorePaths> {
  const bin = join(folder, 'bin');
  await mkdir(bin);
  return {
    credstore: join(folder, 'credstore.encrypted'),
    credentialsDirectory: undefined,
    systemdCreds: await fakeSystemdCreds(bin),
    credentials: join(folder, '.credentials.json'),
  };
}

test('add seals each token from stdin as its own owner-only credential and read opens it', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const configPath = join(directory.path, 'accounts.json');
  await writeFile(
    configPath,
    `${JSON.stringify({ port: 0, rotation: [], excluded: [] })}\n`,
  );
  const paths = await storePaths(directory.path);

  await add(
    configPath,
    { alias: 'p', email: 'p@example.com' },
    credentialStore(paths, piped('token-p\n')),
  );
  await add(
    configPath,
    { alias: 'q', email: 'q@example.com' },
    credentialStore(paths, piped('token-q\n')),
  );

  assert.deepEqual((await readdir(paths.credstore)).sort(), [
    'p-oauth-token.p@example.com',
    'q-oauth-token.q@example.com',
  ]);
  assert.equal((await stat(paths.credstore)).mode & 0o777, 0o700);
  const sealed = join(paths.credstore, 'p-oauth-token.p@example.com');
  assert.equal((await stat(sealed)).mode & 0o777, 0o600);
  assert.equal((await readFile(sealed, 'utf8')).includes('token-p'), false);
  const store = credentialStore(paths, piped(''));
  const { rotation } = await readConfig(configPath);
  const read = await Promise.all(
    rotation.map(async (entry) => (await store.read(entry)).token),
  );
  assert.deepEqual(read, ['token-p', 'token-q']);
  const argv = await readFile(join(directory.path, 'bin', 'argv.log'), 'utf8');
  assert.equal(argv.includes('token-'), false);
  assert.equal((await readFile(configPath, 'utf8')).includes('token-'), false);
});

test('a setup token never expires', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const paths = await storePaths(directory.path);
  await credentialStore(paths, piped('token-a')).add(keychainEntry('a'));

  const credential = await credentialStore(paths, piped('')).read(
    keychainEntry('a'),
  );

  assert.deepEqual(credential, {
    token: 'token-a',
    expiresAt: Number.POSITIVE_INFINITY,
  });
});

test("inside a service the token comes from systemd's credentials directory, without decrypting", async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const loaded = join(directory.path, 'credentials');
  await mkdir(loaded);
  await writeFile(join(loaded, 'a-oauth-token.a@example.com'), 'token-a', {
    mode: 0o400,
  });
  const store = credentialStore(
    {
      credstore: join(directory.path, 'credstore.encrypted'),
      credentialsDirectory: loaded,
      systemdCreds: join(directory.path, 'no-such-program'),
      credentials: join(directory.path, '.credentials.json'),
    },
    piped(''),
  );

  const { token } = await store.read(keychainEntry('a'));

  assert.equal(token, 'token-a');
});

test('a credential the service was not handed is decrypted from the store', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const loaded = join(directory.path, 'credentials');
  await mkdir(loaded);
  const paths = await storePaths(directory.path);
  await credentialStore(paths, piped('token-a')).add(keychainEntry('a'));
  const store = credentialStore(
    { ...paths, credentialsDirectory: loaded },
    piped(''),
  );

  const { token } = await store.read(keychainEntry('a'));

  assert.equal(token, 'token-a');
});

test('an entry without a stored credential fails with an error that names its alias and credential', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const paths = await storePaths(directory.path);
  await credentialStore(paths, piped('token-a')).add(keychainEntry('a'));
  const store = credentialStore(paths, piped(''));

  await assert.rejects(
    store.read(keychainEntry('p')),
    /no setup token for p: no credential p-oauth-token\.p@example\.com in /,
  );
});

test('a credential that fails to decrypt fails the read', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const paths = await storePaths(directory.path);
  await credentialStore(paths, piped('token-a')).add(keychainEntry('a'));
  await writeFile(
    join(paths.credstore, 'p-oauth-token.p@example.com'),
    await readFile(join(paths.credstore, 'a-oauth-token.a@example.com')),
    { mode: 0o600 },
  );
  const store = credentialStore(paths, piped(''));

  await assert.rejects(
    store.read(keychainEntry('p')),
    /credential name mismatch/,
  );
});

test('add with an empty token fails and stores nothing', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const paths = await storePaths(directory.path);

  await assert.rejects(
    credentialStore(paths, piped('\n')).add(keychainEntry('a')),
    /no setup token was given/,
  );

  await assert.rejects(stat(paths.credstore), { code: 'ENOENT' });
});

test("the native token and its expiry come from Claude Code's credentials file", async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const paths = await storePaths(directory.path);
  await writeFile(
    paths.credentials,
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
  const store = credentialStore(paths, piped(''));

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

test('the default paths follow CLAUDE_CONFIG_DIR and CLAUDE_POOL_CREDSTORE, and systemd-creds is found on PATH', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const configDir = join(directory.path, 'claude');
  await mkdir(configDir);
  await writeFile(
    join(configDir, '.credentials.json'),
    JSON.stringify({
      claudeAiOauth: { accessToken: 'native-token', expiresAt: 42 },
    }),
    { mode: 0o600 },
  );
  const paths = await storePaths(directory.path);
  await credentialStore(paths, piped('token-a')).add(keychainEntry('a'));
  const module = new URL('./token-file.ts', import.meta.url).href;
  const script = `
    import { credentialStore, credentialStorePaths } from ${JSON.stringify(module)};
    const store = credentialStore(credentialStorePaths(), process.stdin);
    const native = await store.read({
      alias: 'claude',
      email: 'claude@example.com',
      source: 'native',
    });
    const setup = await store.read(${JSON.stringify(keychainEntry('a'))});
    console.log(JSON.stringify([native.token, native.expiresAt, setup.token]));
  `;
  const { CREDENTIALS_DIRECTORY: _unset, ...env } = process.env;

  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--input-type=module', '--eval', script],
    {
      env: {
        ...env,
        PATH: `${join(directory.path, 'bin')}:${process.env.PATH ?? ''}`,
        CLAUDE_CONFIG_DIR: configDir,
        CLAUDE_POOL_CREDSTORE: paths.credstore,
      },
    },
  );

  assert.deepEqual(JSON.parse(stdout), ['native-token', 42, 'token-a']);
});

test('the default credentials directory is the one systemd sets in CREDENTIALS_DIRECTORY', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const loaded = join(directory.path, 'credentials');
  await mkdir(loaded);
  await writeFile(join(loaded, 'a-oauth-token.a@example.com'), 'token-a', {
    mode: 0o400,
  });
  const module = new URL('./token-file.ts', import.meta.url).href;
  const script = `
    import { credentialStore, credentialStorePaths } from ${JSON.stringify(module)};
    const store = credentialStore(credentialStorePaths(), process.stdin);
    const setup = await store.read(${JSON.stringify(keychainEntry('a'))});
    console.log(JSON.stringify(setup.token));
  `;

  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--input-type=module', '--eval', script],
    {
      env: {
        ...process.env,
        CREDENTIALS_DIRECTORY: loaded,
        CLAUDE_POOL_CREDSTORE: join(directory.path, 'credstore.encrypted'),
      },
    },
  );

  assert.equal(JSON.parse(stdout), 'token-a');
});
