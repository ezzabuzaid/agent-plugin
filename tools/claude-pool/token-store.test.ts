import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';
import { Entry } from '@zukhruf/keyring';
import { Command, ExitError } from '@zukhruf/process';

import { add } from './accounts.ts';
import { type KeychainAccount, readConfig } from './config.ts';
import { keyringStore, nativeLogin } from './token-store.ts';

/** A setup-token entry whose keyring item no other test or program uses. */
const throwawayEntry = (): KeychainAccount => {
  const alias = `claude-pool-test-${randomUUID()}`;
  return {
    alias,
    email: `${alias}@example.com`,
    source: 'keychain',
    service: `${alias}-oauth-token`,
    account: `${alias}@example.com`,
  };
};

const piped = (token: string) => Readable.from([token]);

/** A native login a test never reads. */
const unusedNative = nativeLogin(
  { CLAUDE_CONFIG_DIR: '/nonexistent' },
  'linux',
);

const nativeJson = (accessToken: string, expiresAt: number) =>
  JSON.stringify({
    claudeAiOauth: {
      accessToken,
      refreshToken: 'refresh',
      expiresAt,
      scopes: ['user:inference'],
    },
  });

test('add stores each piped token as the keyring item of its entry, and read gives it back as a token that never expires', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const configPath = join(directory.path, 'accounts.json');
  await writeFile(
    configPath,
    `${JSON.stringify({ port: 0, rotation: [], excluded: [] })}\n`,
  );
  const [p, q] = [throwawayEntry(), throwawayEntry()];
  try {
    await add(configPath, p, keyringStore(unusedNative, piped('token-p\n')));
    await add(configPath, q, keyringStore(unusedNative, piped('token-q\n')));

    const store = keyringStore(unusedNative, piped(''));
    const { rotation } = await readConfig(configPath);
    const read = await Promise.all(
      rotation.map(async (entry) => await store.read(entry)),
    );
    assert.deepEqual(read, [
      { token: 'token-p', expiresAt: Number.POSITIVE_INFINITY },
      { token: 'token-q', expiresAt: Number.POSITIVE_INFINITY },
    ]);
    assert.deepEqual(
      rotation.map((entry) => entry.source === 'keychain' && entry.service),
      [`${p.alias}-oauth-token`, `${q.alias}-oauth-token`],
    );
    assert.equal(
      await new Entry(p.service, p.account).getPassword(),
      'token-p',
    );
    assert.equal(
      (await readFile(configPath, 'utf8')).includes('token-'),
      false,
    );
  } finally {
    await new Entry(p.service, p.account).deleteCredential();
    await new Entry(q.service, q.account).deleteCredential();
  }
});

test('read gives the token of a keyring item stored by hand', async () => {
  const entry = throwawayEntry();
  try {
    await new Entry(entry.service, entry.account).setPassword('by-hand');

    const credential = await keyringStore(unusedNative, piped('')).read(entry);

    assert.deepEqual(credential, {
      token: 'by-hand',
      expiresAt: Number.POSITIVE_INFINITY,
    });
  } finally {
    await new Entry(entry.service, entry.account).deleteCredential();
  }
});

test('an entry with no keyring item fails with an error that names its alias, its item and how to store it', async () => {
  const entry = throwawayEntry();

  await assert.rejects(keyringStore(unusedNative, piped('')).read(entry), {
    message: `no setup token for ${entry.alias}: the keyring holds no item of service "${entry.service}" and account "${entry.account}"; store it with: keyring set ${entry.service} ${entry.account}`,
  });
});

test('add with an empty token fails and stores nothing', async () => {
  const entry = throwawayEntry();
  try {
    await assert.rejects(
      keyringStore(unusedNative, piped('\n')).add(entry),
      /no setup token was given/,
    );

    assert.equal(
      await new Entry(entry.service, entry.account).getPassword(),
      undefined,
    );
  } finally {
    await new Entry(entry.service, entry.account).deleteCredential();
  }
});

test("off macOS the native login is Claude Code's credentials file in CLAUDE_CONFIG_DIR", async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  await writeFile(
    join(directory.path, '.credentials.json'),
    nativeJson('native-token', 1_900_000_000_000),
    { mode: 0o600 },
  );
  const store = keyringStore(
    nativeLogin({ CLAUDE_CONFIG_DIR: directory.path }, 'linux'),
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

test('off macOS CLAUDE_SECURESTORAGE_CONFIG_DIR moves the credentials file, on Windows too', () => {
  assert.deepEqual(
    nativeLogin(
      {
        CLAUDE_SECURESTORAGE_CONFIG_DIR: '/secure',
        CLAUDE_CONFIG_DIR: '/config',
      },
      'linux',
    ),
    { store: 'file', path: '/secure/.credentials.json' },
  );
  assert.equal(nativeLogin({}, 'win32').store, 'file');
});

test('on macOS without CLAUDE_CONFIG_DIR the native login is the Keychain item Claude Code-credentials of $USER', () => {
  assert.deepEqual(nativeLogin({ USER: 'ezz' }, 'darwin'), {
    store: 'keychain',
    service: 'Claude Code-credentials',
    account: 'ezz',
  });
});

test('on macOS a CLAUDE_CONFIG_DIR adds the first 8 hex digits of its sha256 to the service, as Claude Code does (#7524)', () => {
  assert.deepEqual(
    nativeLogin(
      { USER: 'ezz', CLAUDE_CONFIG_DIR: '/Users/ezz/.claude-work' },
      'darwin',
    ),
    {
      store: 'keychain',
      service: 'Claude Code-credentials-3d5fe216',
      account: 'ezz',
    },
  );
});

test('on macOS CLAUDE_SECURESTORAGE_CONFIG_DIR names the folder of the suffix in place of CLAUDE_CONFIG_DIR, and an empty one drops the suffix', () => {
  const service = (env: NodeJS.ProcessEnv) => {
    const login = nativeLogin({ USER: 'ezz', ...env }, 'darwin');
    return login.store === 'keychain' ? login.service : login.path;
  };

  assert.equal(
    service({
      CLAUDE_SECURESTORAGE_CONFIG_DIR: '/Users/ezz/.secure',
      CLAUDE_CONFIG_DIR: '/Users/ezz/.claude-work',
    }),
    'Claude Code-credentials-b58eb5c8',
  );
  assert.equal(
    service({
      CLAUDE_SECURESTORAGE_CONFIG_DIR: '',
      CLAUDE_CONFIG_DIR: '/Users/ezz/.claude-work',
    }),
    'Claude Code-credentials',
  );
});

test('on macOS a user name with a character outside [A-Za-z0-9._-] makes the account claude-code-user', () => {
  const login = nativeLogin({ USER: 'ezz abuzaid' }, 'darwin');

  assert.equal(login.store === 'keychain' && login.account, 'claude-code-user');
});

test('a Keychain native login is read from the keyring item of its service and account', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const native = nativeLogin(
    { USER: 'claude-pool-test', CLAUDE_CONFIG_DIR: directory.path },
    'darwin',
  );
  assert.equal(native.store, 'keychain');
  const item = new Entry(native.service, native.account);
  try {
    await item.setPassword(nativeJson('keychain-native', 42));

    const credential = await keyringStore(native, piped('')).read({
      alias: 'claude',
      email: 'claude@example.com',
      source: 'native',
    });

    assert.deepEqual(credential, { token: 'keychain-native', expiresAt: 42 });
  } finally {
    await item.deleteCredential();
  }
});

test('a Keychain native login with no item fails with an error that says to log in', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const native = nativeLogin(
    { USER: 'claude-pool-test', CLAUDE_CONFIG_DIR: directory.path },
    'darwin',
  );

  await assert.rejects(
    keyringStore(native, piped('')).read({
      alias: 'claude',
      email: 'claude@example.com',
      source: 'native',
    }),
    /^Error: no Claude Code login: .*; run claude auth login$/,
  );
});

test(
  "the default store reads setup tokens from the keyring and, on Linux, the native login from CLAUDE_CONFIG_DIR's file",
  {
    skip:
      process.platform === 'linux'
        ? false
        : 'on macOS the native login is a Keychain item this test does not own',
  },
  async () => {
    await using directory = await new TemporaryFiles().directory(
      'claude-pool-',
    );
    await writeFile(
      join(directory.path, '.credentials.json'),
      nativeJson('native-token', 42),
      { mode: 0o600 },
    );
    const entry = throwawayEntry();
    const module = new URL('./token-store.ts', import.meta.url).href;
    const script = `
      import { tokenStore } from ${JSON.stringify(module)};
      const store = tokenStore();
      const native = await store.read({ alias: 'claude', email: 'claude@example.com', source: 'native' });
      const setup = await store.read(${JSON.stringify(entry)});
      console.log(JSON.stringify([native.token, native.expiresAt, setup.token]));
    `;
    const { CLAUDE_SECURESTORAGE_CONFIG_DIR: _moved, ...withoutSecureStorage } =
      process.env;
    try {
      await new Entry(entry.service, entry.account).setPassword('token-a');

      const child = await new Command(
        process.execPath,
        ['--input-type=module', '--eval', script],
        {
          env: {
            ...withoutSecureStorage,
            CLAUDE_CONFIG_DIR: directory.path,
          },
          clock: globalThis,
        },
      ).run();
      if (child.signal !== undefined) throw new ExitError('tokenStore', child);
      const { stdout, stderr } = child;

      assert.equal(child.exitCode, 0, stderr);
      assert.deepEqual(JSON.parse(stdout), ['native-token', 42, 'token-a']);
    } finally {
      await new Entry(entry.service, entry.account).deleteCredential();
    }
  },
);
