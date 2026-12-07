import { Command, ExitError } from '@zukhruf/process';
import { z } from 'zod';

import type { Platform, ServedEntry } from './report.ts';

/** Process names of model servers. Only their ports are asked: another server's `/v1/models` (a proxy of a hosted API) lists no local model. */
const modelServers = new Set([
  'llama',
  'llama-server',
  'ollama',
  'omlx',
  'lms',
  'lm studio',
]);

interface Listener {
  server: string;
  port: number;
}

/** `lsof -F pcn`: a `p<pid>` line, then `c<command>`, then for each socket `f<fd>` and `n<address>`. */
function lsofListeners(output: string): Listener[] {
  const listeners: Listener[] = [];
  let server = '';
  for (const line of output.split('\n')) {
    if (line.startsWith('c')) server = line.slice(1);
    if (line.startsWith('n')) {
      listeners.push({
        server,
        port: Number(line.slice(line.lastIndexOf(':') + 1)),
      });
    }
  }
  return listeners;
}

/** `ss -ltnpH`: `LISTEN 0 4096 127.0.0.1:9931 0.0.0.0:* users:(("llama-server",pid=1,fd=3))`. */
function ssListeners(output: string): Listener[] {
  return output
    .split('\n')
    .filter((line) => line.trim() !== '')
    .flatMap((line) => {
      const local = line.trim().split(/\s+/)[3] ?? '';
      const server = /users:\(\("(?<name>[^"]+)"/.exec(line)?.groups?.name;
      return server === undefined
        ? []
        : [{ server, port: Number(local.slice(local.lastIndexOf(':') + 1)) }];
    });
}

async function listeners(platform: Platform): Promise<Listener[]> {
  const [file, args, parse] =
    platform === 'darwin'
      ? ([
          'lsof',
          ['-nP', '-iTCP', '-sTCP:LISTEN', '+c', '0', '-Fpcn'],
          lsofListeners,
        ] as const)
      : (['ss', ['-ltnpH'], ssListeners] as const);
  const run = await new Command(file, args, {
    env: process.env,
    clock: globalThis,
  }).run();
  // lsof exits with 1 when no socket matches.
  if (run.exitCode !== 0 && !(file === 'lsof' && run.exitCode === 1)) {
    throw new ExitError(file, run);
  }
  return parse(run.stdout);
}

const status = z.object({
  value: z.enum(['loaded', 'loading', 'unloaded', 'sleeping']),
  args: z.array(z.string()).optional(),
  preset: z.string().optional(),
  failed: z.boolean().optional(),
});

const modelList = z.object({
  data: z.array(z.object({ id: z.string(), status: status.optional() })),
});

type Listed = z.infer<typeof modelList>['data'][number];

/** The model file a llama.cpp router entry runs: `--model <path>` in its arguments, or `model = <path>` in its preset. */
function modelPath({ id, status }: Listed): string | undefined {
  const args = status?.args ?? [];
  const flag = args.findIndex((arg) => arg === '--model' || arg === '-m');
  if (flag !== -1 && args[flag + 1] !== undefined) return args[flag + 1];
  const preset = /^\s*model\s*=\s*(?<path>.+?)\s*$/m.exec(status?.preset ?? '');
  if (preset?.groups?.path !== undefined) return preset.groups.path;
  // A llama-server with one model and no alias names the model by its path.
  return id.startsWith('/') ? id : undefined;
}

async function listed(origin: string): Promise<Listed[]> {
  let response;
  try {
    response = await fetch(`${origin}/v1/models`, {
      signal: AbortSignal.timeout(2000),
    });
  } catch (error) {
    // Refused, reset or silent: not a model server.
    if (
      error instanceof TypeError ||
      (error instanceof DOMException && error.name === 'TimeoutError')
    ) {
      return [];
    }
    throw error;
  }
  if (!response.ok) return [];
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) return [];
    throw error;
  }
  const parsed = modelList.safeParse(body);
  return parsed.success ? parsed.data.data : [];
}

export interface Served {
  entry: ServedEntry;
  /** The model file the server names for the entry, when it names one. */
  modelPath: string | undefined;
}

/** Every entry of each model server listening on this host. */
export async function served(platform: Platform): Promise<Served[]> {
  const ports = new Map<number, string>();
  for (const { server, port } of await listeners(platform)) {
    if (modelServers.has(server.toLowerCase())) ports.set(port, server);
  }
  const perServer = await Promise.all(
    [...ports].map(async ([port, server]) => {
      const origin = `http://127.0.0.1:${port}`;
      return (await listed(origin)).map((each): Served => ({
        entry: {
          server,
          origin,
          name: each.id,
          status:
            each.status?.failed === true
              ? 'failed'
              : (each.status?.value ?? 'loaded'),
        },
        modelPath: modelPath(each),
      }));
    }),
  );
  return perServer.flat();
}
