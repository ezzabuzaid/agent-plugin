/**
 * The probe's own entry: `probe [ROOT...]`. build.ts bundles this file (dist/probe.mjs, with the package's walker
 * beside it as dist/walker.mjs) and the caller runs that bundle on every host, this machine included, so it imports
 * nothing the caller needs (ssh, esbuild).
 */
import { fstatSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import {
  AppFolders,
  DiskWalk,
  HuggingFaceCache,
  LlamaCppRouter,
  LmStudio,
  ModelInventory,
  Ollama,
  Omlx,
  type Platform,
  ProcessListeners,
  defaultRoots,
} from '@zukhruf/model-discovery';

import type { HostReport } from './report.ts';

const usage = `usage: models probe [ROOT...]
  find the models of this machine: its stores, its model servers and every model file under each ROOT (default: the
  folders people and their programs use); print one JSON report; with stdin a pipe, it stops when the pipe closes`;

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

/**
 * This machine's inventory: its Hugging Face cache, Ollama and LM Studio in their default folders under the home
 * folder, the model servers that listen here, the folders where apps keep models, and a walk of `roots`.
 */
async function inventory(platform: Platform, signal: AbortSignal) {
  const home = homedir();
  const clock = globalThis;
  const env = process.env;
  const listening = {
    kind: 'listening',
    listeners: new ProcessListeners({ platform, clock, env }),
  } as const;
  return await new ModelInventory([
    new HuggingFaceCache({ cacheDir: join(home, '.cache/huggingface/hub') }),
    new Ollama({
      modelsDir: join(home, '.ollama/models'),
      endpoint: listening,
      clock,
    }),
    new LmStudio({
      modelsDir: join(home, '.lmstudio/models'),
      endpoint: listening,
      clock,
    }),
    new LlamaCppRouter({ endpoint: listening, clock }),
    new Omlx({ endpoint: listening, clock }),
    new AppFolders({
      home,
      applications:
        platform === 'darwin'
          ? ['/Applications', join(home, 'Applications')]
          : [],
    }),
    new DiskWalk({
      roots: roots.length > 0 ? roots : await defaultRoots(platform),
      clock,
      env,
    }),
  ]).list(signal);
}

switch (command) {
  case 'probe': {
    const platform = platformOf(process.platform);
    using lifeline = stdinLifeline();
    try {
      const report: HostReport = {
        host: hostname(),
        platform,
        ...(await inventory(platform, lifeline.signal)),
      };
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
  default: {
    process.stderr.write(`${usage}\n`);
    process.exitCode = 1;
  }
}
