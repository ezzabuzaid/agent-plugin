import { glob, readFile } from 'node:fs/promises';
import { homedir, hostname } from 'node:os';
import { isAbsolute, join } from 'node:path';

import { isErrno } from '@zukhruf/fs';

export type Host =
  | { kind: 'this-machine'; label: string }
  /** `label` is a Host alias of the SSH config, which ssh resolves as it would on the command line. */
  | { kind: 'ssh'; label: string };

/**
 * The words of a config line after its keyword, as OpenSSH splits them: by spaces, a double-quoted word kept whole,
 * up to a word that starts with `#`.
 */
function words(text: string): string[] {
  const found: string[] = [];
  for (const [, quoted, bare] of text.matchAll(/"([^"]*)"|(\S+)/g)) {
    if (bare?.startsWith('#')) break;
    found.push(quoted ?? bare ?? '');
  }
  return found;
}

/** An Include pattern as a glob: `~/` is the home folder and a relative path is under ~/.ssh. */
function includeGlob(pattern: string, home: string): string {
  if (pattern.startsWith('~/')) return join(home, pattern.slice(2));
  if (isAbsolute(pattern)) return pattern;
  return join(home, '.ssh', pattern);
}

/**
 * The Host aliases of the config file at `path` and of each file its Include lines name, in file order. An Include
 * path is a glob, `~/` is the home folder and a relative path is under ~/.ssh, as OpenSSH reads it. A pattern (with
 * `*` or `?`) or a negated one names no host; a Match block names none either. A file read once is not read again.
 */
async function hostAliases(
  path: string,
  home: string,
  read: Set<string>,
): Promise<string[]> {
  if (read.has(path)) return [];
  read.add(path);
  let config;
  try {
    config = await readFile(path, 'utf8');
  } catch (error) {
    if (isErrno(error, 'ENOENT')) return [];
    throw error;
  }
  const aliases: string[] = [];
  for (const line of config.split('\n')) {
    const match =
      /^\s*(?<keyword>[^\s=#]+)(?:\s+(?:=\s*)?|=\s*)(?<rest>(?:\S.*)?)$/.exec(
        line,
      );
    const keyword = match?.groups?.keyword?.toLowerCase();
    const rest = words(match?.groups?.rest ?? '');
    if (keyword === 'host') {
      aliases.push(
        ...rest.filter((word) => !/[*?]/.test(word) && !word.startsWith('!')),
      );
    } else if (keyword === 'include') {
      for (const pattern of rest) {
        const files = (
          await Array.fromAsync(glob(includeGlob(pattern, home)))
        ).toSorted();
        for (const file of files) {
          aliases.push(...(await hostAliases(file, home, read)));
        }
      }
    }
  }
  return aliases;
}

/**
 * This machine, named by its host name without the domain, then every Host alias of the OpenSSH config of HOME,
 * once each (the first spelling, ignoring case). No config means this machine alone.
 */
export async function knownHosts(): Promise<Host[]> {
  const home = homedir();
  const aliases = await hostAliases(
    join(home, '.ssh', 'config'),
    home,
    new Set(),
  );
  const firstSpelling = new Map<string, string>();
  for (const alias of aliases) {
    const key = alias.toLowerCase();
    if (!firstSpelling.has(key)) firstSpelling.set(key, alias);
  }
  return [
    { kind: 'this-machine', label: hostname().split('.')[0] ?? hostname() },
    ...[...firstSpelling.values()].map((alias): Host => ({
      kind: 'ssh',
      label: alias,
    })),
  ];
}

/** The hosts each name matches by label, ignoring case; every host when no name is given. */
export function pickHosts(
  hosts: readonly Host[],
  names: readonly string[],
): { picked: Host[]; unknown: string[] } {
  if (names.length === 0) return { picked: [...hosts], unknown: [] };
  const matches = (host: Host, name: string) =>
    host.label.toLowerCase() === name.toLowerCase();
  return {
    picked: hosts.filter((host) => names.some((name) => matches(host, name))),
    unknown: names.filter((name) => !hosts.some((host) => matches(host, name))),
  };
}
