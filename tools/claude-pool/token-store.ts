import { z } from 'zod';

import type { KeychainAccount } from './config.ts';
import type { Credential, TokenSource } from './pool.ts';

export interface TokenStore extends TokenSource {
  /** Stores a new setup token for `entry`; resolves only once it is stored. */
  add(entry: KeychainAccount): Promise<void>;
}

/**
 * Claude Code's own login: JSON whose `claudeAiOauth` holds the access token and its expiry in ms. macOS keeps it in the
 * Keychain item `Claude Code-credentials`, Linux in the file `.credentials.json` of Claude Code's config directory.
 */
const NativeCredentials = z.object({
  claudeAiOauth: z.object({
    accessToken: z.string().min(1),
    expiresAt: z.number(),
  }),
});

export function nativeCredential(json: string): Credential {
  const stored = NativeCredentials.parse(JSON.parse(json));
  return {
    token: stored.claudeAiOauth.accessToken,
    expiresAt: stored.claudeAiOauth.expiresAt,
  };
}
