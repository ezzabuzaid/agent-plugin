import z from 'zod';

// Every key of process.env that the memory CLI reads, checked once at boot.
const env = z.object({
  // The XDG cache home that holds the models and recall's index (model-cache.ts); ~/.cache when unset.
  XDG_CACHE_HOME: z.string().optional(),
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
