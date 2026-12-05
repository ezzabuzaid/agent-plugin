#!/usr/bin/env node
// SessionStart hook: Claude Code's memories and setup are shared between machines by
// Syncthing (machines repo, modules/syncthing.nix), and so are every agent's sessions.
// Before the session reads its memories and setup, wait until Syncthing needs none of
// them from the other machine; the sessions that machine is writing are not waited for.
import { globSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { stdin, stdout } from 'node:process';
import { text } from 'node:stream/consumers';
import { setTimeout } from 'node:timers/promises';

import { z } from 'zod';

// Where each install keeps config.xml: the NixOS service (configDir in modules/syncthing.nix),
// Homebrew on macOS, and Syncthing 2's own default on Linux.
const CONFIG_LOCATIONS = [
  '.config/syncthing/config.xml',
  'Library/Application Support/Syncthing/config.xml',
  '.local/state/syncthing/config.xml',
];

interface Api {
  origin: string;
  key: string;
}

// The parts of Syncthing's REST answers the hook reads.
const SystemStatus = z.object({ myID: z.string() });
const Folders = z.array(
  z.object({
    id: z.string(),
    path: z.string(),
    devices: z.array(z.object({ deviceID: z.string() })),
  }),
);
const Connections = z.object({
  connections: z.record(z.string(), z.object({ connected: z.boolean() })),
});
// /rest/db/need: the files this machine still needs, split in three lists that its pages
// cut as one (docs.syncthing.net/rest/db-need-get.html); `name` is the path from the folder
// root (fileIntfJSONMap in Syncthing's lib/api/api.go). The lists also hold each folder on
// the way to a needed file (a capture from Syncthing 2.1.7, 2026-12-05). A folder entry
// carries no content: the files inside it are what a session reads, and they are listed
// on their own.
const DIRECTORY = 'FILE_INFO_TYPE_DIRECTORY';
const NeededFiles = z.array(z.object({ name: z.string(), type: z.string() }));
const Need = z.object({ progress: NeededFiles, queued: NeededFiles, rest: NeededFiles });
const PER_PAGE = 1000;

// What sessions write as they run, in ~/.claude: all of a project folder but its memory
// (transcripts, session folders with their subagents and tool results, the sessions
// index), the file history and the tasks.
const SESSION_TRACE = /^(?:projects\/[^/]+\/(?!memory(?:\/|$))|(?:file-history|tasks)(?:\/|$))/;

// The folders that hold memories and setup, by their path in the home, and which of the
// files they need the session waits for. Any other folder holds only sessions.
const SETUP_FOLDERS = new Map<string, (name: string) => boolean>([
  ['.claude', (name) => !SESSION_TRACE.test(name)],
  ['.agents', () => true],
]);

function errorCode(error: unknown): string | undefined {
  return Error.isError(error) && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined;
}

function findApi(home: string): Api | undefined {
  for (const location of CONFIG_LOCATIONS) {
    let xml: string;
    try {
      xml = readFileSync(join(home, location), 'utf8');
    } catch (error) {
      if (errorCode(error) === 'ENOENT') continue;
      throw error;
    }
    const gui = /<gui\b(?<attributes>[^>]*)>(?<body>[\s\S]*?)<\/gui>/.exec(xml)?.groups;
    const body = gui?.body ?? '';
    const address = /<address>(?<value>[^<]+)<\/address>/.exec(body)?.groups?.value;
    const key = /<apikey>(?<value>[^<]+)<\/apikey>/.exec(body)?.groups?.value;
    if (address === undefined || key === undefined) continue;
    const scheme = /\btls="true"/.test(gui?.attributes ?? '') ? 'https' : 'http';
    return { origin: `${scheme}://${address}`, key };
  }
  return undefined;
}

// Syncthing answered, but not with what the hook reads: an HTTP error (a changed API key
// answers 403) or a body of another shape.
class UnexpectedAnswer extends Error {}

async function get<T>(
  api: Api,
  path: string,
  schema: z.ZodType<T>,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(new URL(path, api.origin), {
    headers: { 'X-API-Key': api.key },
    signal,
  });
  if (!response.ok) throw new UnexpectedAnswer(`HTTP ${response.status} for ${path}`);
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new UnexpectedAnswer(`an answer of another shape for ${path}: ${parsed.error.message}`);
  }
  return parsed.data;
}

interface Pulling {
  id: string;
  files: number;
}

// What the wait has learned so far, so a timeout can still say what was left to pull.
interface Seen {
  pulling?: Pulling[];
}

// How many memory and setup files a folder still needs, read page by page until a short one.
async function neededSetup(
  api: Api,
  id: string,
  waitsFor: (name: string) => boolean,
  signal: AbortSignal,
): Promise<number> {
  let files = 0;
  for (let page = 1; ; page++) {
    const need = await get(
      api,
      `/rest/db/need?folder=${encodeURIComponent(id)}&page=${page}&perpage=${PER_PAGE}`,
      Need,
      signal,
    );
    const entries = [...need.progress, ...need.queued, ...need.rest];
    files += entries.filter(({ name, type }) => type !== DIRECTORY && waitsFor(name)).length;
    if (entries.length < PER_PAGE) return files;
  }
}

// Resolves once no folder of memories or setup shared with a connected peer needs a
// memory or setup file.
async function waitForPeers(
  api: Api,
  home: string,
  signal: AbortSignal,
  seen: Seen,
): Promise<string[]> {
  const { myID } = await get(api, '/rest/system/status', SystemStatus, signal);
  const folders = await get(api, '/rest/config/folders', Folders, signal);
  const { connections } = await get(api, '/rest/system/connections', Connections, signal);
  const shared = folders.filter((folder) =>
    folder.devices.some(
      (device) => device.deviceID !== myID && connections[device.deviceID]?.connected,
    ),
  );
  if (shared.length === 0) {
    return [
      'Memory sync: the other machine is not connected to Syncthing, so memories may be stale: what it changed since the last sync is not here yet.',
    ];
  }
  // Syncthing keeps a folder path as it was typed, so ~ stands for the home.
  const watched = shared.flatMap(({ id, path }) => {
    const waitsFor = [...SETUP_FOLDERS].find(
      ([folder]) => resolve(path.replace(/^~(?=\/|$)/, home)) === join(home, folder),
    )?.[1];
    return waitsFor ? [{ id, waitsFor }] : [];
  });
  for (;;) {
    const counts = await Promise.all(
      watched.map(async ({ id, waitsFor }) => ({
        id,
        files: await neededSetup(api, id, waitsFor, signal),
      })),
    );
    const pulling = counts.filter(({ files }) => files > 0);
    if (pulling.length === 0) return [];
    seen.pulling = pulling;
    await setTimeout(250, undefined, { signal });
  }
}

// fetch rejects with a TypeError whose cause is the socket's error when nothing answers.
function connectionFailure(error: unknown): string | undefined {
  return error instanceof TypeError ? errorCode(error.cause) : undefined;
}

async function syncNotes(api: Api, home: string): Promise<string[]> {
  const seen: Seen = {};
  const deadline = AbortSignal.timeout(10_000);
  try {
    return await waitForPeers(api, home, deadline, seen);
  } catch (error) {
    const { pulling } = seen;
    // The deadline ends a fetch with a TimeoutError and the sleep between polls with an
    // AbortError, so the signal, not the error, says that time ran out.
    if (deadline.aborted) {
      return pulling
        ? [
            `Memory sync: ${pulling.map(({ id, files }) => `${id} was still pulling ${files} memory and setup files`).join(', ')} after 10 s, so memories may be incomplete: the other machine's latest changes are still arriving.`,
          ]
        : [
            `Memory sync: Syncthing at ${api.origin} did not answer within 10 s, so memories are not synced with the other machine.`,
          ];
    }
    if (error instanceof UnexpectedAnswer) {
      return [
        `Memory sync: Syncthing at ${api.origin} answered with ${error.message}, so memories are not synced with the other machine.`,
      ];
    }
    const failure = connectionFailure(error);
    if (failure === undefined) throw error;
    return [
      `Memory sync: Syncthing at ${api.origin} did not answer (${failure}), so memories are not synced with the other machine. Check the service: brew services list (Mac) or systemctl status syncthing (devbox).`,
    ];
  }
}

// MEMORY.md is an index with one line per memory, so a conflict copy merges by adding the
// lines the index lacks. Syncthing names copies by date and time, so name order is the
// order they were made in. globSync returns names sorted today (libuv's scandir sorts, on
// APFS and ext4 alike), but Node does not promise it, so the order is set here.
function mergeIndexConflicts(home: string): string[] {
  const copies = globSync('.claude/projects/*/memory/MEMORY.sync-conflict-*.md', {
    cwd: home,
  }).sort();
  const added = new Map<string, string[]>();
  for (const copy of copies) {
    const index = join(home, dirname(copy), 'MEMORY.md');
    let current = '';
    try {
      current = readFileSync(index, 'utf8');
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw error;
    }
    const lines = new Set(current.split('\n'));
    const missing = readFileSync(join(home, copy), 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '' && !lines.has(line));
    if (missing.length > 0) {
      const separator = current === '' || current.endsWith('\n') ? '' : '\n';
      writeFileSync(index, `${current}${separator}${missing.join('\n')}\n`);
      const relative = join(dirname(copy), 'MEMORY.md');
      added.set(relative, [...(added.get(relative) ?? []), ...missing]);
    }
    rmSync(join(home, copy));
  }
  return [...added].map(
    ([index, lines]) =>
      `Memory sync: ~/${index} had a conflict copy from the other machine; these lines were added from it:\n${lines.join('\n')}`,
  );
}

await text(stdin);
const home = homedir();
const api = findApi(home);
const notes = [
  ...(api ? await syncNotes(api, home) : []),
  ...mergeIndexConflicts(home),
];
if (notes.length > 0) {
  stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext: notes.join('\n\n'),
      },
    }),
  );
}
