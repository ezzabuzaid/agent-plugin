import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

import type { Platform } from './report.ts';

const darwinRoots = [
  '/Applications',
  '/Library',
  '/Users',
  '/opt',
  '/usr/local',
];

/** Top-level folders the OS owns: the probe looks only where a person or a program they installed puts files. */
const linuxSystemFolders = new Set([
  'nix',
  'proc',
  'sys',
  'dev',
  'run',
  'boot',
  'etc',
  'usr',
  'bin',
  'sbin',
  'lib',
  'lib64',
  'mnt',
  'media',
  'lost+found',
]);

export async function defaultRoots(platform: Platform): Promise<string[]> {
  if (platform === 'darwin') return darwinRoots;
  const topLevel = await readdir('/', { withFileTypes: true });
  return [
    ...topLevel
      .filter(
        (entry) =>
          (entry.isDirectory() || entry.isSymbolicLink()) &&
          !linuxSystemFolders.has(entry.name),
      )
      .map((entry) => join('/', entry.name)),
    '/usr/local',
  ];
}
