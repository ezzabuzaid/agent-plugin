import { z } from 'zod';

// Every key of process.env that claude-pool reads, checked once at boot.
const env = z.object({
  // The pool's config file; ~/.config/claude-pool/accounts.json when unset. The LaunchAgent sets it.
  CLAUDE_POOL_CONFIG: z.string().min(1).optional(),
  // The folder of the setup tokens on Linux, each a systemd encrypted credential <service>.<account>;
  // ~/.config/credstore.encrypted when unset.
  CLAUDE_POOL_CREDSTORE: z.string().min(1).optional(),
  // Set by systemd in a service that loads credentials (LoadCredentialEncrypted=): the folder of their decrypted copies.
  CREDENTIALS_DIRECTORY: z.string().min(1).optional(),
  // Claude Code's config directory, whose settings.json install and uninstall edit and whose .credentials.json holds
  // its login on Linux; ~/.claude when unset.
  CLAUDE_CONFIG_DIR: z.string().min(1).optional(),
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
