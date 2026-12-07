import { z } from 'zod';

// Every key of process.env that claude-pool reads, checked once at boot.
const env = z.object({
  // The pool's config file; ~/.config/claude-pool/accounts.json when unset. The LaunchAgent sets it.
  CLAUDE_POOL_CONFIG: z.string().min(1).optional(),
  // Claude Code's config directory, whose settings.json install and uninstall edit and whose .credentials.json holds
  // its login on Linux; ~/.claude when unset. On macOS it adds a suffix to the Keychain service of that login.
  CLAUDE_CONFIG_DIR: z.string().min(1).optional(),
  // Claude Code's folder of its login, before CLAUDE_CONFIG_DIR; an empty one means ~/.claude and no Keychain suffix.
  CLAUDE_SECURESTORAGE_CONFIG_DIR: z.string().optional(),
  // The account of Claude Code's Keychain item on macOS; the OS user name when unset or empty.
  USER: z.string().optional(),
});

const result = env.safeParse(process.env);
if (!result.success) {
  process.stderr.write(`${z.prettifyError(result.error)}\n`);
  process.exit(1);
}

declare global {
  namespace NodeJS {
    interface ProcessEnv extends z.infer<typeof env> {}
  }
}
