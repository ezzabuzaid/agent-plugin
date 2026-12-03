import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { atomicWrite } from '@zukhruf/fs';
import { z } from 'zod';

const alias = z.string().min(1);
/** The email of the Claude account the entry logs in to: the pool knows a caller it holds no token of by this email. */
const email = z.email();

const nativeAccount = z.strictObject({
  alias,
  email,
  source: z.literal('native'),
});

const keychainAccount = z.strictObject({
  alias,
  email,
  source: z.literal('keychain'),
  service: z.string().min(1),
  account: z.string().min(1),
});

const accountEntry = z.discriminatedUnion('source', [
  nativeAccount,
  keychainAccount,
]);
export type AccountEntry = z.infer<typeof accountEntry>;
export type NativeAccount = z.infer<typeof nativeAccount>;
export type KeychainAccount = z.infer<typeof keychainAccount>;

/** Emails match without regard to case, as the account system treats them. */
export const sameEmail = (left: string, right: string) =>
  left.toLowerCase() === right.toLowerCase();

const poolConfig = z
  .strictObject({
    port: z.int().min(0).max(65_535),
    /** Absent means https://api.anthropic.com. */
    upstream: z.url({ protocol: /^https?$/ }).optional(),
    rotation: z.array(accountEntry),
    excluded: z.array(accountEntry),
  })
  .superRefine((config, context) => {
    const aliases = new Set<string>();
    const emails = new Map<string, string>();
    for (const entry of [...config.rotation, ...config.excluded]) {
      if (aliases.has(entry.alias)) {
        context.addIssue({
          code: 'custom',
          message: `alias "${entry.alias}" appears more than once`,
        });
      }
      aliases.add(entry.alias);
      const owner = emails.get(entry.email.toLowerCase());
      if (owner !== undefined) {
        context.addIssue({
          code: 'custom',
          message: `accounts "${owner}" and "${entry.alias}" have the same email ${entry.email}; each account needs its own`,
        });
      }
      emails.set(entry.email.toLowerCase(), entry.alias);
    }
    if (
      config.rotation.filter((entry) => entry.source === 'native').length > 1
    ) {
      context.addIssue({
        code: 'custom',
        message: 'only one native account can be in the rotation',
      });
    }
  });
export type PoolConfig = z.infer<typeof poolConfig>;

export const defaultUpstream = 'https://api.anthropic.com';

export function configPath(): string {
  return (
    process.env.CLAUDE_POOL_CONFIG ??
    join(homedir(), '.config', 'claude-pool', 'accounts.json')
  );
}

/** The alias of the entry an issue's path points into, read from the file as written: the entry did not parse. */
function aliasAt(
  raw: unknown,
  path: readonly PropertyKey[],
): string | undefined {
  const entry = path
    .slice(0, 2)
    .reduce<unknown>(
      (node, key) =>
        typeof node === 'object' && node !== null
          ? Reflect.get(node, key)
          : undefined,
      raw,
    );
  const named = z.object({ alias: z.string() }).safeParse(entry);
  return named.success ? named.data.alias : undefined;
}

/** An entry's email issue names the entry by its alias and says what to write, since the path alone is an index. */
function explain(error: z.ZodError, raw: unknown): string {
  const issues = error.issues.map((issue) => {
    const [list, , field] = issue.path;
    const entryAlias = aliasAt(raw, issue.path);
    if (field !== 'email' || entryAlias === undefined) {
      return issue;
    }
    const problem =
      issue.code === 'invalid_type'
        ? 'has no email'
        : `has an email that is not valid (${issue.message})`;
    return {
      ...issue,
      message: `account "${entryAlias}" in ${String(list)} ${problem}; add "email": "<the email of the Claude account it logs in to>" to its entry`,
    };
  });
  return z.prettifyError(new z.ZodError(issues));
}

export async function readConfig(path: string): Promise<PoolConfig> {
  const raw: unknown = JSON.parse(await readFile(path, 'utf8'));
  const parsed = poolConfig.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`${path}: ${explain(parsed.error, raw)}`);
  }
  return parsed.data;
}

/** Readers of the file never see half of it. Owner-only: it names each account's email. */
export async function writeConfig(
  path: string,
  config: PoolConfig,
): Promise<void> {
  await atomicWrite(
    path,
    `${JSON.stringify(poolConfig.parse(config), null, 2)}\n`,
    { clock: globalThis, mode: 0o600 },
  );
}
