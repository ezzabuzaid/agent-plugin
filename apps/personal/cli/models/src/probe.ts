import { open, realpath } from 'node:fs/promises';
import { hostname } from 'node:os';
import { basename } from 'node:path';

import { ErrGroup } from '@zukhruf/async';
import { isErrno } from '@zukhruf/fs';
import { Command, ExitError } from '@zukhruf/process';

import { sniff } from './formats/registry.ts';
import type { Claimed, Found } from './layouts/layout.ts';
import { claimAll } from './layouts/registry.ts';
import { ownerOf } from './owners.ts';
import type { HostReport, Model, Platform, Problem } from './report.ts';
import { served } from './servers.ts';
import { walkEvent } from './walk-events.ts';

/**
 * An open folder that made no progress for this long is blocked: slow is not stuck, so a folder whose entries still
 * answer one by one is never blocked however long it stays open.
 */
const blockedAfterMs = 15_000;
/** How often the probe checks whether every open folder is blocked. */
const checkEveryMs = 1000;

interface Candidate {
  path: string;
  bytes: number;
  alias: string | undefined;
  bundle: boolean;
}

interface Walked {
  roots: string[];
  entries: number;
  seconds: number;
  candidates: Candidate[];
  problems: Problem[];
}

/**
 * Runs the walker in a child process: a blocked fs call holds a libuv thread that nothing in the process can cancel,
 * and libuv joins its threads at exit, so only a SIGKILL from outside ends a walk that a folder holds.
 */
async function walkInChild(
  entry: string,
  roots: readonly string[],
  signal: AbortSignal,
): Promise<Walked> {
  signal.throwIfAborted();
  const startedAt = performance.now();
  const walker = new Command(
    process.execPath,
    [...process.execArgv, entry, 'walk', ...roots],
    {
      name: 'walker',
      env: { ...process.env, UV_THREADPOOL_SIZE: '64' },
      clock: globalThis,
    },
  );
  await using child = await walker.start({ stdin: 'ignore' });

  /** Each open folder and the time it last made progress. */
  const open = new Map<string, number>();
  const candidates = new Map<string, Candidate>();
  const problems: Problem[] = [];
  const walkedRoots: string[] = [];
  let entries = 0;
  let killed = false;
  const kill = () => {
    killed = true;
    child.signal('SIGKILL', { to: 'group' });
  };
  signal.addEventListener('abort', kill, { once: true });

  const check = setInterval(() => {
    const now = performance.now();
    const stalled =
      open.size > 0 &&
      open
        .values()
        .every((progressedAt) => now - progressedAt >= blockedAfterMs);
    if (stalled) kill();
  }, checkEveryMs);

  try {
    for await (const line of child.lines()) {
      const event = walkEvent.parse(JSON.parse(line));
      switch (event.type) {
        case 'root': {
          walkedRoots.push(event.path);
          break;
        }
        case 'start':
        case 'progress': {
          open.set(event.path, performance.now());
          break;
        }
        case 'done': {
          open.delete(event.path);
          entries += event.entries;
          break;
        }
        case 'candidate': {
          const alias = event.alias ?? candidates.get(event.path)?.alias;
          candidates.set(event.path, { ...event, alias, bundle: false });
          break;
        }
        case 'bundle': {
          candidates.set(event.path, {
            ...event,
            alias: undefined,
            bundle: true,
          });
          break;
        }
        case 'unreadable': {
          problems.push({
            kind: 'folder-unreadable',
            path: event.path,
            code: event.code,
          });
          break;
        }
      }
    }
    const end = await child.ended;
    if (!killed && end.exitCode !== 0) {
      throw new ExitError('walker', { ...end, stderr: child.stderrTail() });
    }
  } finally {
    clearInterval(check);
    signal.removeEventListener('abort', kill);
  }
  signal.throwIfAborted();

  const now = performance.now();
  for (const [path, progressedAt] of open) {
    problems.push({
      kind: 'folder-blocked',
      path,
      seconds: Math.round((now - progressedAt) / 1000),
    });
  }
  return {
    roots: walkedRoots,
    entries,
    seconds: Math.round((now - startedAt) / 100) / 10,
    candidates: [...candidates.values()],
    problems,
  };
}

/** The first 16 bytes of a file, or undefined when it went away or refuses a read. */
async function headOf(path: string): Promise<Uint8Array | undefined> {
  try {
    await using file = await open(path);
    const head = new Uint8Array(16);
    const { bytesRead } = await file.read(head, 0, head.length, 0);
    return head.subarray(0, bytesRead);
  } catch (error) {
    if (['ENOENT', 'EACCES', 'EPERM'].some((code) => isErrno(error, code))) {
      return undefined;
    }
    throw error;
  }
}

async function sniffed(candidates: readonly Candidate[]): Promise<Found[]> {
  const found = await ErrGroup.map(
    candidates,
    { limit: 16, signal: undefined },
    async (candidate): Promise<Found | undefined> => {
      const head = candidate.bundle
        ? new Uint8Array(0)
        : await headOf(candidate.path);
      if (head === undefined) return undefined;
      const name = candidate.alias ?? basename(candidate.path);
      const format = sniff(head, name);
      return format === undefined
        ? undefined
        : {
            file: {
              path: candidate.path,
              bytes: candidate.bytes,
              format: format.name,
            },
            name,
          };
    },
  );
  return found.filter((each) => each !== undefined);
}

async function realOrUndefined(path: string): Promise<string | undefined> {
  try {
    return await realpath(path);
  } catch (error) {
    if (isErrno(error, 'ENOENT') || isErrno(error, 'ENOTDIR')) return undefined;
    throw error;
  }
}

/** Attaches each served entry to the model whose file it runs; an entry with no such file is a problem. */
async function annotate(
  models: readonly Model[],
  platform: Platform,
): Promise<Problem[]> {
  const entries = await served(platform);
  if (entries.length === 0) return [];
  const byRealPath = new Map<string, Model>();
  for (const model of models) {
    for (const file of model.files) {
      const real = await realOrUndefined(file.path);
      if (real !== undefined) byRealPath.set(real, model);
    }
  }
  const problems: Problem[] = [];
  for (const { entry, modelPath } of entries) {
    const real =
      modelPath === undefined ? undefined : await realOrUndefined(modelPath);
    const model = real === undefined ? undefined : byRealPath.get(real);
    if (model === undefined) {
      problems.push({ kind: 'entry-without-file', entry });
    } else {
      model.servedBy.push(entry);
    }
  }
  return problems;
}

function withOwner(claimed: Claimed): Model {
  const owner =
    claimed.files[0] === undefined ? undefined : ownerOf(claimed.files[0].path);
  return {
    ...claimed,
    ...(owner === undefined ? {} : { owner }),
    servedBy: [],
  };
}

/**
 * `entry` is the script that runs `walk` (host.ts, or the bundle made from it). `signal` ends the walk: its abort sends
 * SIGKILL to the walker and rejects with the reason.
 */
export async function probe(
  entry: string,
  roots: readonly string[],
  platform: Platform,
  signal: AbortSignal,
): Promise<HostReport> {
  const walked = await walkInChild(entry, roots, signal);
  const models = (await claimAll(await sniffed(walked.candidates)))
    .map(withOwner)
    .toSorted((a, b) => a.id.localeCompare(b.id));
  const serverProblems = await annotate(models, platform);
  return {
    host: hostname(),
    platform,
    models,
    problems: [...walked.problems, ...serverProblems],
    walk: {
      roots: walked.roots,
      entries: walked.entries,
      seconds: walked.seconds,
    },
  };
}
