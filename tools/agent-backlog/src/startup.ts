import z from 'zod';

// Every key of process.env that agent-backlog reads, checked once at boot.
const env = z.object({
  // Claude Code sets it in each session; a write with it records an event of
  // that session.
  CLAUDE_CODE_SESSION_ID: z.string().optional(),
  // The key of --similar; without it the CLI reads the macOS Keychain.
  OPENROUTER_API_KEY: z.string().optional(),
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
