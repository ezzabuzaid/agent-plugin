import z from 'zod';

// Every key of process.env that google-tasks reads, checked once at boot.
const env = z.object({
  // The key of similar and of sync's vectors; without it the CLI reads the
  // OS keyring item openrouter/agent-backlog through @zukhruf/keyring.
  OPENROUTER_API_KEY: z.string().optional(),
  // The port of serve; 8347 when unset.
  PORT: z.string().optional(),
  // The personal plugin's data folder, which bin/google-tasks sets: launch.ts loads the
  // native packages from the set the native-deps hook installs there. Unset or empty, Node
  // resolves them from the checkout's node_modules.
  CLAUDE_PLUGIN_DATA: z.string().optional(),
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
