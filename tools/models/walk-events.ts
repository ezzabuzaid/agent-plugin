import { z } from 'zod';

/** One JSON line of the walker child. */
export const walkEvent = z.discriminatedUnion('type', [
  /** A root that exists, so the walk enters it. */
  z.object({ type: z.literal('root'), path: z.string() }),
  z.object({ type: z.literal('start'), path: z.string() }),
  /** An open folder answered: a batch of its listing came back or a stat of one of its entries finished. At most once a second per folder. */
  z.object({ type: z.literal('progress'), path: z.string() }),
  z.object({
    type: z.literal('done'),
    path: z.string(),
    entries: z.number(),
  }),
  /** A file, or the target of a symbolic link whose own name (the alias) makes it a candidate. */
  z.object({
    type: z.literal('candidate'),
    path: z.string(),
    bytes: z.number(),
    alias: z.string().optional(),
  }),
  /** A Core ML folder: one candidate with the bytes of everything in it. */
  z.object({ type: z.literal('bundle'), path: z.string(), bytes: z.number() }),
  z.object({
    type: z.literal('unreadable'),
    path: z.string(),
    code: z.string(),
  }),
]);

export type WalkEvent = z.infer<typeof walkEvent>;
