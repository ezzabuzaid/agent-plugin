import { keychain } from './keychain.ts';
import { credentialStore, credentialStorePaths } from './token-file.ts';
import type { TokenStore } from './token-store.ts';

/** The one place that picks the token store: the Keychain on macOS, systemd encrypted credentials on Linux. */
export function tokenStore(): TokenStore {
  switch (process.platform) {
    case 'darwin':
      return keychain;
    case 'linux':
      return credentialStore(credentialStorePaths(), process.stdin);
    default:
      throw new Error(
        `claude-pool stores tokens on macOS and Linux only, not on ${process.platform}`,
      );
  }
}
