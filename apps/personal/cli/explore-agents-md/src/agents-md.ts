import { type Dirent } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';

import { isUnreadable } from './unreadable.ts';

/**
 * The folders a scan reads when no root is given: Claude Code's config folder
 * `claude` and the usual code folders under the home.
 */
export function defaultRoots(home: string, claude: string): string[] {
  return [
    claude,
    join(home, 'Desktop'),
    join(home, 'Documents'),
    join(home, 'Projects'),
    join(home, 'repos'),
    join(home, 'code'),
    join(home, 'dev'),
    join(home, 'work'),
    join(home, 'src'),
  ];
}

const SKIP_DIRS = new Set([
  'node_modules',
  '.nx',
  '.git',
  '.next',
  '.nuxt',
  '.cache',
  '.turbo',
  'dist',
  'build',
  '.output',
  'coverage',
  '.venv',
  'venv',
  '__pycache__',
  '.terraform',
  '.pulumi',
]);

const MAX_DEPTH = 6;

/** A folder that holds a CLAUDE.md, an AGENTS.md or both. */
export interface AgentsMdFolder {
  path: string;
  relativePath: string;
  root: string;
  hasClaude: boolean;
  hasAgents: boolean;
  claudeSize?: number;
  agentsSize?: number;
  claudeModified?: string;
  agentsModified?: string;
}

async function listFolder(dir: string): Promise<Dirent[] | undefined> {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (isUnreadable(error)) return undefined;
    throw error;
  }
}

async function fileStat(
  path: string,
): Promise<{ size: number; mtime: Date } | undefined> {
  try {
    const { size, mtime } = await stat(path);
    return { size, mtime };
  } catch (error) {
    if (isUnreadable(error)) return undefined;
    throw error;
  }
}

async function searchDirectory(
  dir: string,
  root: string,
  results: AgentsMdFolder[],
  depth: number,
): Promise<void> {
  if (depth <= 0) return;
  const entries = await listFolder(dir);
  if (!entries) return;

  const names = new Set(
    entries.filter((entry) => entry.isFile()).map((entry) => entry.name),
  );
  const hasClaude = names.has('CLAUDE.md');
  const hasAgents = names.has('AGENTS.md');
  if (hasClaude || hasAgents) {
    const claudeStat = hasClaude
      ? await fileStat(join(dir, 'CLAUDE.md'))
      : undefined;
    const agentsStat = hasAgents
      ? await fileStat(join(dir, 'AGENTS.md'))
      : undefined;
    results.push({
      path: dir,
      relativePath: relative(root, dir) || basename(dir),
      root,
      hasClaude,
      hasAgents,
      claudeSize: claudeStat?.size,
      agentsSize: agentsStat?.size,
      claudeModified: claudeStat?.mtime.toISOString(),
      agentsModified: agentsStat?.mtime.toISOString(),
    });
  }

  for (const entry of entries) {
    if (
      entry.isDirectory() &&
      !SKIP_DIRS.has(entry.name) &&
      (entry.name === '.claude' || !entry.name.startsWith('.'))
    ) {
      await searchDirectory(join(dir, entry.name), root, results, depth - 1);
    }
  }
}

/**
 * Every folder under the roots, six levels deep, that holds a CLAUDE.md or an
 * AGENTS.md, sorted by path. Build output, dependencies and hidden folders
 * other than `.claude` are skipped; a folder found under two roots is
 * reported once, under the first.
 */
export async function findAgentsMdFolders(
  roots: readonly string[],
): Promise<AgentsMdFolder[]> {
  const results: AgentsMdFolder[] = [];
  for (const root of new Set(roots.map((root) => resolve(root)))) {
    await searchDirectory(root, root, results, MAX_DEPTH);
  }

  const seen = new Set<string>();
  return results
    .filter((folder) => {
      if (seen.has(folder.path)) return false;
      seen.add(folder.path);
      return true;
    })
    .toSorted((a, b) => a.path.localeCompare(b.path));
}
