import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { userInfo } from 'node:os';
import { promisify } from 'node:util';

import type { AccountEntry, KeychainAccount } from './config.ts';
import type { Credential } from './pool.ts';
import { type TokenStore, nativeCredential } from './token-store.ts';

const run = promisify(execFile);
const security = '/usr/bin/security';

async function findPassword(service: string, account: string): Promise<string> {
  const { stdout } = await run(security, [
    'find-generic-password',
    '-s',
    service,
    '-a',
    account,
    '-w',
  ]);
  return stdout.trim();
}

export const keychain: TokenStore = {
  async read(entry: AccountEntry): Promise<Credential> {
    if (entry.source === 'keychain') {
      return {
        token: await findPassword(entry.service, entry.account),
        expiresAt: Number.POSITIVE_INFINITY,
      };
    }
    return nativeCredential(
      await findPassword('Claude Code-credentials', userInfo().username),
    );
  },

  /**
   * `-w` last and without a value: `security` itself asks for the token on the terminal, so the token never enters
   * an argv, this process, a log or a file.
   */
  async add(entry: KeychainAccount): Promise<void> {
    if (!process.stdin.isTTY) {
      throw new Error(
        'add needs a terminal: security asks for the setup token there (piped input is not supported)',
      );
    }
    const child = spawn(
      security,
      [
        'add-generic-password',
        '-a',
        entry.account,
        '-s',
        entry.service,
        '-U',
        '-w',
      ],
      {
        stdio: 'inherit',
      },
    );
    await once(child, 'exit');
    if (child.exitCode !== 0) {
      // A child killed by a signal has no exit code (Node's 'exit' event), so the signal names the end.
      const end =
        child.exitCode === null ? child.signalCode : `exit ${child.exitCode}`;
      throw new Error(
        `security add-generic-password failed (${end}); the config is unchanged`,
      );
    }
  },
};
