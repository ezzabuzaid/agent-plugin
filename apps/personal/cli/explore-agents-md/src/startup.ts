import z from 'zod';

// Every key of process.env that explore-agents-md reads, checked once at boot.
const env = z.object({
  // The port of serve; 3895 when unset.
  PORT: z.string().regex(/^\d+$/).optional(),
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
