import { chmod, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import { type DrainContext, initLogger } from 'evlog';
import { createFsDrain } from 'evlog/fs';
import { createDrainPipeline } from 'evlog/pipeline';

export type Log = (line: string) => void;

/** The message of a caught value, which JavaScript lets be anything. */
export const messageOf = (error: unknown): string =>
  Error.isError(error) ? error.message : String(error);

/** The text log: ~/Library/Logs/claude-pool.log under launchd, which the SwiftBar menu's "Open log" opens. */
export const logOn =
  (now: () => number): Log =>
  (line) =>
    console.log(`${new Date(now()).toISOString()} ${line}`);

/** Where each request's wide event goes. `serve` wires the NDJSON files; a test keeps the events in memory. */
export interface RequestDrain {
  (context: DrainContext): void;
  /** Delivers what is still buffered; the pool calls it on close. */
  flush: () => Promise<void>;
}

/**
 * evlog keeps its drain in process-wide state that every emit reads, so the pool that starts last owns it.
 * A process runs one pool.
 */
export function initRequestLog(drain: RequestDrain): void {
  initLogger({
    env: { service: 'claude-pool' },
    // The text log is stdout; the wide events go to the drain alone.
    silent: true,
    // The pool never puts a token in an event; the built-in maskers catch one that slips in.
    redact: true,
    drain,
  });
}

/** Beside this tool, where agents look for evlog files (`.evlog/logs/<app>/*.jsonl`); evlog writes `.evlog/.gitignore` itself. */
export const requestLogDirectory = join(
  import.meta.dirname,
  '.evlog',
  'logs',
  'claude-pool',
);

/**
 * NDJSON files of one UTC day each, a new file past 10 MiB, the oldest deleted past 10 files: at most about 100 MiB.
 * evlog's fs drain takes no file mode, so the directory is owner-only (0700) and no other user reaches the files.
 * A write that still fails after the pipeline's retries costs one text log line and nothing else.
 */
export async function requestLogFiles(
  directory: string,
  log: Log,
): Promise<RequestDrain> {
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await chmod(directory, 0o700);
  } catch (error) {
    log(`request log: ${directory} not ready (${messageOf(error)})`);
  }
  return createDrainPipeline<DrainContext>({
    batch: { size: 1, intervalMs: 1_000 },
    onDropped: (events, error, reason) =>
      log(
        `request log: dropped ${events.length} event(s) (${error?.message ?? reason})`,
      ),
  })(
    createFsDrain({
      dir: directory,
      maxFiles: 10,
      maxSizePerFile: 10 * 1024 * 1024,
      pretty: false,
    }),
  );
}
