import { execFile } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { type Readable, Writable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { promisify } from 'node:util';

import { atomicWrite, isErrno } from '@zukhruf/fs';

import type { AccountEntry, KeychainAccount } from './config.ts';
import type { Credential } from './pool.ts';
import { type TokenStore, nativeCredential } from './token-store.ts';

export interface CredentialStorePaths {
  /** The folder of the encrypted setup tokens, one file per credential `<service>.<account>`. */
  credstore: string;
  /** The folder systemd hands a service its decrypted credentials in (`LoadCredentialEncrypted=`); unset outside one. */
  credentialsDirectory: string | undefined;
  /** The `systemd-creds` program. */
  systemdCreds: string;
  /** Claude Code's own login file. */
  credentials: string;
}

export function credentialStorePaths(): CredentialStorePaths {
  return {
    credstore:
      process.env.CLAUDE_POOL_CREDSTORE ??
      join(homedir(), '.config', 'credstore.encrypted'),
    credentialsDirectory: process.env.CREDENTIALS_DIRECTORY,
    systemdCreds: 'systemd-creds',
    credentials: join(
      process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'),
      '.credentials.json',
    ),
  };
}

/** Where `add` reads the setup token: a pipe, or a terminal it turns echo off on. */
export type TokenInput = Readable & { isTTY?: boolean };

/** The credential name keys the token as the Keychain keys its item: by service, then account. */
const credentialName = (entry: KeychainAccount) =>
  `${entry.service}.${entry.account}`;

/** Runs `systemd-creds --user` with `input` on stdin, so no secret enters an argv. */
async function systemdCreds(
  program: string,
  args: string[],
  input: Uint8Array | string,
): Promise<Buffer> {
  const running = promisify(execFile)(program, ['--user', ...args], {
    encoding: 'buffer',
  });
  running.child.stdin?.end(input);
  return (await running).stdout;
}

async function readIfPresent(path: string): Promise<Buffer | undefined> {
  try {
    return await readFile(path);
  } catch (error) {
    if (isErrno(error, 'ENOENT')) {
      return undefined;
    }
    throw error;
  }
}

/** The service's decrypted copy first, else the sealed file decrypted here; undefined when neither holds it. */
async function readToken(
  paths: CredentialStorePaths,
  name: string,
): Promise<string | undefined> {
  if (paths.credentialsDirectory !== undefined) {
    const loaded = await readIfPresent(join(paths.credentialsDirectory, name));
    if (loaded !== undefined) {
      return loaded.toString('utf8').trim();
    }
  }
  const sealed = await readIfPresent(join(paths.credstore, name));
  if (sealed === undefined) {
    return undefined;
  }
  const token = await systemdCreds(
    paths.systemdCreds,
    ['decrypt', `--name=${name}`, '-', '-'],
    sealed,
  );
  return token.toString('utf8').trim();
}

/** The terminal echoes nothing: readline writes the line it edits to an output that drops it. */
async function askHidden(input: TokenInput): Promise<string> {
  process.stderr.write('setup token: ');
  const prompt = createInterface({
    input,
    output: new Writable({ write: (_chunk, _encoding, done) => done() }),
    terminal: true,
  });
  const cancel = new AbortController();
  prompt.on('SIGINT', () => cancel.abort());
  try {
    return await prompt.question('', { signal: cancel.signal });
  } catch (error) {
    if (cancel.signal.aborted) {
      throw new Error('add cancelled; the credential store is unchanged', {
        cause: error,
      });
    }
    throw error;
  } finally {
    prompt.close();
    process.stderr.write('\n');
  }
}

/**
 * The Linux store: each setup token a systemd encrypted credential (sealed to the machine and the user),
 * Claude Code's login in its credentials file.
 */
export function credentialStore(
  paths: CredentialStorePaths,
  input: TokenInput,
): TokenStore {
  return {
    async read(entry: AccountEntry): Promise<Credential> {
      if (entry.source === 'native') {
        return nativeCredential(await readFile(paths.credentials, 'utf8'));
      }
      const name = credentialName(entry);
      const token = await readToken(paths, name);
      if (token === undefined) {
        throw new Error(
          `no setup token for ${entry.alias}: no credential ${name} in ${paths.credstore}`,
        );
      }
      return { token, expiresAt: Number.POSITIVE_INFINITY };
    },

    /** The token comes from `input`, never an argv; the sealed file is replaced in one step and only its owner reads it. */
    async add(entry: KeychainAccount): Promise<void> {
      const token = (
        input.isTTY ? await askHidden(input) : await text(input)
      ).trim();
      if (token === '') {
        throw new Error(
          'no setup token was given; the credential store is unchanged',
        );
      }
      const name = credentialName(entry);
      const sealed = await systemdCreds(
        paths.systemdCreds,
        ['encrypt', `--name=${name}`, '-', '-'],
        token,
      );
      await mkdir(paths.credstore, { recursive: true, mode: 0o700 });
      await atomicWrite(join(paths.credstore, name), sealed, {
        clock: globalThis,
        mode: 0o600,
      });
    },
  };
}
