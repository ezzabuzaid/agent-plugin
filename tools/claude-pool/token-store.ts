import { hash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { homedir, userInfo } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { type Readable, Writable } from 'node:stream';
import { text } from 'node:stream/consumers';

import { Entry } from '@zukhruf/keyring';
import { z } from 'zod';

import type { KeychainAccount } from './config.ts';
import type { Credential, TokenSource } from './pool.ts';

export interface TokenStore extends TokenSource {
  /** Stores a new setup token for `entry`; resolves only once it is stored. */
  add(entry: KeychainAccount): Promise<void>;
}

/** Where Claude Code keeps its own login, the token of the `native` entry. */
export type NativeLogin =
  | {
      readonly store: 'keychain';
      readonly service: string;
      readonly account: string;
    }
  | { readonly store: 'file'; readonly path: string };

/** The account of Claude Code's Keychain item when the user name holds a character outside [A-Za-z0-9._-]. */
const KEYCHAIN_FALLBACK_ACCOUNT = 'claude-code-user';

/**
 * Where Claude Code (2.1.332) keeps its login for `env` on `platform`. Its folder is CLAUDE_SECURESTORAGE_CONFIG_DIR
 * when that is set, else CLAUDE_CONFIG_DIR, else `~/.claude`. On macOS the login is the Keychain item of account $USER
 * (else the OS user name) and service `Claude Code-credentials`, followed by `-` and the first 8 hex digits of the
 * folder's sha256 when one of the two variables names the folder (#7524). Elsewhere it is the file `.credentials.json`
 * in the folder. deepagents' `packages/providers/src/claude/local-credentials.ts` holds the same rule (copy
 * ledger docs/copied-code.md C12).
 */
export function nativeLogin(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
): NativeLogin {
  const named = env.CLAUDE_SECURESTORAGE_CONFIG_DIR ?? env.CLAUDE_CONFIG_DIR;
  const configured = named === '' ? undefined : named;
  if (platform !== 'darwin') {
    return {
      store: 'file',
      path: join(configured ?? join(homedir(), '.claude'), '.credentials.json'),
    };
  }
  const suffix =
    configured === undefined
      ? ''
      : `-${hash('sha256', configured.normalize('NFC')).slice(0, 8)}`;
  const user =
    env.USER === undefined || env.USER === '' ? userInfo().username : env.USER;
  return {
    store: 'keychain',
    service: `Claude Code-credentials${suffix}`,
    account: /^[\w.-]+$/.test(user) ? user : KEYCHAIN_FALLBACK_ACCOUNT,
  };
}

/** Claude Code's own login: JSON whose `claudeAiOauth` holds the access token and its expiry in ms. */
const NativeCredentials = z.object({
  claudeAiOauth: z.object({
    accessToken: z.string().min(1),
    expiresAt: z.number(),
  }),
});

function nativeCredential(json: string): Credential {
  const stored = NativeCredentials.parse(JSON.parse(json));
  return {
    token: stored.claudeAiOauth.accessToken,
    expiresAt: stored.claudeAiOauth.expiresAt,
  };
}

async function readNative(login: NativeLogin): Promise<Credential> {
  if (login.store === 'file') {
    return nativeCredential(await readFile(login.path, 'utf8'));
  }
  const json = await new Entry(login.service, login.account).getPassword();
  if (json === undefined) {
    throw new Error(
      `no Claude Code login: the keyring holds no item of service "${login.service}" and account "${login.account}"; run claude auth login`,
    );
  }
  return nativeCredential(json);
}

/** Where `add` reads the setup token: a pipe, or a terminal it turns echo off on. */
export type TokenInput = Readable & { isTTY?: boolean };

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
      throw new Error('add cancelled; the keyring is unchanged', {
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
 * The token store of every OS: each setup token is the keyring item (@zukhruf/keyring) of its entry's service and
 * account, and Claude Code's own login is read where `native` says.
 */
export function keyringStore(
  native: NativeLogin,
  input: TokenInput,
): TokenStore {
  return {
    async read(entry) {
      if (entry.source === 'native') {
        return readNative(native);
      }
      const token = await new Entry(entry.service, entry.account).getPassword();
      if (token === undefined) {
        throw new Error(
          `no setup token for ${entry.alias}: the keyring holds no item of service "${entry.service}" and account "${entry.account}"; store it with: keyring set ${entry.service} ${entry.account}`,
        );
      }
      return { token, expiresAt: Number.POSITIVE_INFINITY };
    },

    /** The token comes from `input`, never an argv, and goes only to the keyring. */
    async add(entry) {
      const token = (
        input.isTTY ? await askHidden(input) : await text(input)
      ).trim();
      if (token === '') {
        throw new Error('no setup token was given; the keyring is unchanged');
      }
      await new Entry(entry.service, entry.account).setPassword(token);
    },
  };
}

/** The store of `serve` and `add`: this process's environment, platform and stdin. */
export function tokenStore(): TokenStore {
  return keyringStore(
    nativeLogin(process.env, process.platform),
    process.stdin,
  );
}
