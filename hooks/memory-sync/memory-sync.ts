#!/usr/bin/env node
// SessionStart hook: Claude Code's memories and setup are shared between machines by
// Syncthing (machines repo, modules/syncthing.nix). Before the session reads them, wait
// until every shared folder has pulled what the other machine changed.
import { globSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, matchesGlob } from 'node:path';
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
const FolderStatus = z.object({ state: z.string(), needFiles: z.number() });
type Folder = z.infer<typeof Folders>[number];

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
  needFiles: number;
}

// What the wait has learned so far, so a timeout can still name the shared folders and
// what was left to pull.
interface Seen {
  folders: Folder[];
  pulling?: Pulling[];
}

// Resolves once every folder shared with a connected peer is idle with nothing left to pull.
async function waitForPeers(api: Api, signal: AbortSignal, seen: Seen): Promise<string[]> {
  const { myID } = await get(api, '/rest/system/status', SystemStatus, signal);
  const folders = await get(api, '/rest/config/folders', Folders, signal);
  seen.folders = folders;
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
  for (;;) {
    const statuses = await Promise.all(
      shared.map(async (folder) => ({
        id: folder.id,
        ...(await get(
          api,
          `/rest/db/status?folder=${encodeURIComponent(folder.id)}`,
          FolderStatus,
          signal,
        )),
      })),
    );
    const pulling = statuses.filter(
      (status) => status.state !== 'idle' || status.needFiles > 0,
    );
    if (pulling.length === 0) return [];
    seen.pulling = pulling.map(({ id, needFiles }) => ({ id, needFiles }));
    await setTimeout(250, undefined, { signal });
  }
}

// fetch rejects with a TypeError whose cause is the socket's error when nothing answers.
function connectionFailure(error: unknown): string | undefined {
  return error instanceof TypeError ? errorCode(error.cause) : undefined;
}

async function syncNotes(api: Api, seen: Seen): Promise<string[]> {
  const deadline = AbortSignal.timeout(10_000);
  try {
    return await waitForPeers(api, deadline, seen);
  } catch (error) {
    const { pulling } = seen;
    // The deadline ends a fetch with a TimeoutError and the sleep between polls with an
    // AbortError, so the signal, not the error, says that time ran out.
    if (deadline.aborted) {
      return pulling
        ? [
            `Memory sync: ${pulling.map(({ id, needFiles }) => `${id} was still pulling ${needFiles} files`).join(', ')} after 10 s, so memories may be incomplete: the other machine's latest changes are still arriving.`,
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

// Where a folder's conflict copies can be: its .stignore names what it shares. A file
// line (`!/settings.json`) has its copies beside it (settings.sync-conflict-*.json); a
// folder line has them inside. A .stignore with no ! line shares everything but what
// it names, so the whole folder is searched without those names.
function conflictPatterns(ignores: string): { patterns: string[]; skip: string[] } {
  const lines = ignores
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('//') && !line.startsWith('#'));
  const shared = lines.filter((line) => line.startsWith('!/')).map((line) => line.slice(2));
  if (shared.length === 0) {
    return { patterns: ['**/*.sync-conflict-*'], skip: lines };
  }
  return {
    patterns: shared.flatMap((path) => {
      const name = basename(path);
      const extension = extname(name);
      const stem = name.slice(0, name.length - extension.length);
      return [
        `${path}/**/*.sync-conflict-*`,
        join(dirname(path), `${stem}.sync-conflict-*${extension}`),
      ];
    }),
    skip: [],
  };
}

function otherConflicts(folders: Folder[]): string[] {
  const copies = folders.flatMap((folder) => {
    let ignores = '';
    try {
      ignores = readFileSync(join(folder.path, '.stignore'), 'utf8');
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw error;
    }
    const { patterns, skip } = conflictPatterns(ignores);
    return globSync(patterns, {
      cwd: folder.path,
      exclude: (entry) => skip.some((name) => matchesGlob(basename(entry), name)),
    }).map((copy) => join(folder.path, copy));
  });
  const unique = [...new Set(copies)];
  return unique.length === 0
    ? []
    : [
        `Memory sync: both machines changed these files before they synced, and Syncthing kept the other machine's version beside each one. Merge each copy into the file it is named after, then delete the copy:\n${unique.sort().join('\n')}`,
      ];
}

await text(stdin);
const home = homedir();
const api = findApi(home);
const seen: Seen = { folders: [] };
const notes = [
  ...(api ? await syncNotes(api, seen) : []),
  ...mergeIndexConflicts(home),
  ...otherConflicts(seen.folders),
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
