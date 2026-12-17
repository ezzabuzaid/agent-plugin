/**
 * The probe's own entry: `probe [ROOT...]` and `walk [ROOT...]`. build.ts bundles this file (dist/probe.mjs) and the caller runs that bundle on
 * every host, this machine included, so it imports nothing the caller needs (ssh, esbuild).
 */
import { fstatSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { untilAborted } from '@zukhruf/async';

import { probe } from './probe.ts';
import type { Platform } from './report.ts';
import { defaultRoots } from './roots.ts';
import { walk } from './walk.ts';

const usage = `usage: models <command>
  probe [ROOT...]   find every model file under each ROOT (default: the folders people and their programs use) and
                    print one JSON report; with stdin a pipe, it stops when the pipe closes
  walk [ROOT...]    the walker that probe runs in a child process: JSON lines`;

const { positionals } = parseArgs({ allowPositionals: true, strict: true });
const [command, ...rest] = positionals;
const roots = rest.map((root) => resolve(root));

function platformOf(platform: NodeJS.Platform): Platform {
  if (platform === 'darwin' || platform === 'linux') return platform;
  process.stderr.write(`models: ${platform} is not supported\n`);
  return process.exit(1);
}

const callerGone = 'stdin closed: the caller went away';

interface Lifeline extends Disposable {
  /** Aborts when the caller went away. */
  readonly signal: AbortSignal;
}

/**
 * The caller holds the probe's stdin open until the report arrives, so its end means the caller went away: it closed
 * the SSH session, or it died. Only a pipe or a socket comes from a caller; a terminal or /dev/null is a person's run,
 * which nothing ends. Disposing it stops the read, so the probe exits once its report is written.
 */
function stdinLifeline(): Lifeline {
  const lifeline = new AbortController();
  const stats = fstatSync(0);
  if (!stats.isFIFO() && !stats.isSocket()) {
    return { signal: lifeline.signal, [Symbol.dispose]: () => undefined };
  }
  const { stdin } = process;
  const gone = () => {
    lifeline.abort(new Error(callerGone));
  };
  stdin.once('end', gone);
  stdin.once('error', gone);
  stdin.resume();
  return {
    signal: lifeline.signal,
    [Symbol.dispose]: () => {
      stdin.off('end', gone).off('error', gone).destroy();
    },
  };
}

switch (command) {
  case 'probe': {
    const platform = platformOf(process.platform);
    using lifeline = stdinLifeline();
    try {
      const report = await untilAborted(
        probe(
          import.meta.filename,
          roots.length > 0 ? roots : await defaultRoots(platform),
          platform,
          lifeline.signal,
        ),
        lifeline.signal,
      );
      process.stdout.write(`${JSON.stringify(report, undefined, 2)}\n`);
    } catch (error) {
      if (!lifeline.signal.aborted || error !== lifeline.signal.reason) {
        throw error;
      }
      // The walker got its SIGKILL in the abort; the rest of the probe has nothing left to give.
      process.stderr.write(`models: ${callerGone}\n`);
      process.exit(1);
    }
    break;
  }
  case 'walk': {
    await walk(roots, (event) => {
      process.stdout.write(`${JSON.stringify(event)}\n`);
    });
    break;
  }
  default: {
    process.stderr.write(`${usage}\n`);
    process.exitCode = 1;
  }
}
