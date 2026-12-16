import z from 'zod';

// Every key of process.env that the memory CLI reads, checked once at boot.
const env = z.object({
  // The XDG cache home that holds the models and recall's index (model-cache.ts); ~/.cache when unset.
  XDG_CACHE_HOME: z.string().optional(),
  // The personal plugin's data folder, which SKILL.md passes: launch.ts loads the native
  // packages from the set the native-deps hook installs there. Unset or empty, Node resolves
  // them from the node_modules beside the skill (the checkout).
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
