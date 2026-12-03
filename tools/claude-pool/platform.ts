import { keychain } from './keychain.ts';
import { tokenFile, tokenFilePaths } from './token-file.ts';
import type { TokenStore } from './token-store.ts';

/** The one place that picks the token store: the Keychain on macOS, owner-only files on Linux. */
export function tokenStore(): TokenStore {
  switch (process.platform) {
    case 'darwin':
      return keychain;
    case 'linux':
      return tokenFile(tokenFilePaths(), process.stdin);
    default:
      throw new Error(
        `claude-pool stores tokens on macOS and Linux only, not on ${process.platform}`,
      );
  }
}
