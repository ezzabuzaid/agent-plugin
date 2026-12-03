import { mkdir, open, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { type Readable, Writable } from 'node:stream';
import { text } from 'node:stream/consumers';

import { atomicWrite } from '@zukhruf/fs';
import { z } from 'zod';

import type { AccountEntry, KeychainAccount } from './config.ts';
import type { Credential } from './pool.ts';
import { type TokenStore, nativeCredential } from './token-store.ts';

export interface TokenFilePaths {
  /** The setup tokens, keyed by each entry's `service`, then its `account`, as the Keychain keys its items. */
  tokens: string;
  /** Claude Code's own login file. */
  credentials: string;
}

export function tokenFilePaths(): TokenFilePaths {
  return {
    tokens:
      process.env.CLAUDE_POOL_TOKENS ??
      join(homedir(), '.config', 'claude-pool', 'tokens.json'),
    credentials: join(
      process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'),
      '.credentials.json',
    ),
  };
}

/** Where `add` reads the setup token: a pipe, or a terminal it turns echo off on. */
export type TokenInput = Readable & { isTTY?: boolean };

const setupTokens = z.record(
  z.string(),
  z.record(z.string(), z.string().min(1)),
);
type SetupTokens = z.infer<typeof setupTokens>;

/** A missing file holds no tokens; a file that group or others can read is refused, as ssh refuses such a key. */
async function readTokens(path: string): Promise<SetupTokens> {
  let file;
  try {
    file = await open(path, 'r');
  } catch (error) {
    if (Error.isError(error) && 'code' in error && error.code === 'ENOENT') {
      return {};
    }
    throw error;
  }
  await using handle = file;
  const { mode } = await handle.stat();
  if ((mode & 0o077) !== 0) {
    throw new Error(
      `${path} is open to group or others (mode ${(mode & 0o777).toString(8)}); run chmod 600 ${path}`,
    );
  }
  return setupTokens.parse(JSON.parse(await handle.readFile('utf8')));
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
      throw new Error('add cancelled; the token file is unchanged', {
        cause: error,
      });
    }
    throw error;
  } finally {
    prompt.close();
    process.stderr.write('\n');
  }
}

/** The Linux store: setup tokens in one owner-only JSON file, Claude Code's login in its credentials file. */
export function tokenFile(
  paths: TokenFilePaths,
  input: TokenInput,
): TokenStore {
  return {
    async read(entry: AccountEntry): Promise<Credential> {
      if (entry.source === 'native') {
        return nativeCredential(await readFile(paths.credentials, 'utf8'));
      }
      const token = (await readTokens(paths.tokens))[entry.service]?.[
        entry.account
      ];
      if (token === undefined) {
        throw new Error(
          `no setup token for ${entry.alias} (${entry.service}, ${entry.account}) in ${paths.tokens}`,
        );
      }
      return { token, expiresAt: Number.POSITIVE_INFINITY };
    },

    /** The token comes from `input`, never an argv; the file is replaced in one step and is never readable by others. */
    async add(entry: KeychainAccount): Promise<void> {
      const tokens = await readTokens(paths.tokens);
      const token = (
        input.isTTY ? await askHidden(input) : await text(input)
      ).trim();
      if (token === '') {
        throw new Error(
          'no setup token was given; the token file is unchanged',
        );
      }
      tokens[entry.service] = {
        ...tokens[entry.service],
        [entry.account]: token,
      };
      await mkdir(dirname(paths.tokens), { recursive: true, mode: 0o700 });
      await atomicWrite(paths.tokens, `${JSON.stringify(tokens, null, 2)}\n`, {
        clock: globalThis,
        mode: 0o600,
      });
    },
  };
}
