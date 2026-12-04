import { chmod, mkdir } from 'node:fs/promises';
import { isIPv6 } from 'node:net';
import { join } from 'node:path';

import { type DrainContext, initLogger } from 'evlog';
import { createFsDrain } from 'evlog/fs';
import { createDrainPipeline } from 'evlog/pipeline';

export type Log = (line: string) => void;

/**
 * The message of a caught value, which JavaScript lets be anything. A connect that fails on every address of a host is
 * an AggregateError with no message (#7181), so an error without one is named by its name, its code and the distinct
 * codes and addresses of its inner errors: `AggregateError ETIMEDOUT (ETIMEDOUT 160.79.104.10:443)`.
 */
export function messageOf(error: unknown): string {
  if (!Error.isError(error)) return String(error);
  if (error.message !== '') return error.message;
  const inner =
    error instanceof AggregateError
      ? [...new Set(error.errors.map((each: unknown) => innerOf(each)))]
      : [];
  return [
    error.name,
    codeOf(error),
    inner.length > 0 ? `(${inner.join(', ')})` : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(' ');
}

const codeOf = (error: Error): string | undefined =>
  'code' in error && typeof error.code === 'string' ? error.code : undefined;

/** An inner error of a failed connect: its code and the address it tried, as `ETIMEDOUT 160.79.104.10:443`. */
function innerOf(error: unknown): string {
  if (!Error.isError(error)) return String(error);
  const code = codeOf(error);
  if (code === undefined) return messageOf(error);
  if (!('address' in error) || typeof error.address !== 'string') return code;
  const host = isIPv6(error.address) ? `[${error.address}]` : error.address;
  return 'port' in error && typeof error.port === 'number'
    ? `${code} ${host}:${error.port}`
    : `${code} ${host}`;
}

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
