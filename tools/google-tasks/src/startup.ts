import z from 'zod';

// Every key of process.env that google-tasks reads, checked once at boot.
const env = z.object({
  // The key of similar and of sync's vectors; without it the CLI reads the
  // OS's own store: the Keychain on macOS, a systemd credential on Linux.
  OPENROUTER_API_KEY: z.string().optional(),
  // The port of serve; 8347 when unset.
  PORT: z.string().optional(),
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
