import { hostname } from 'node:os';

import { isErrno } from '@zukhruf/fs';
import { Command, StartError } from '@zukhruf/process';
import { z } from 'zod';

export type Host =
  | { kind: 'this-machine'; label: string }
  /** `endpoint` is the host's first `ssh://` endpoint; `alias` is its host name, the Host of the SSH config. */
  | { kind: 'ssh'; label: string; endpoint: string; alias: string }
  | { kind: 'no-ssh-endpoint'; label: string };

/** The part of `rex hosts --json` the caller reads. */
const rexHosts = z.object({
  hosts: z.array(
    z.object({
      host: z.object({ label: z.string(), endpoints: z.array(z.string()) }),
    }),
  ),
});

export type KnownHosts =
  | { kind: 'listed'; hosts: Host[] }
  /** `message` is one line: what went wrong with rex, in rex's words when it gave some. */
  | { kind: 'rex-failed'; message: string };

const oneLine = (text: string) =>
  text
    .trim()
    .split(/\s*\n\s*/)
    .join(' ');

async function rexHostsJson(): Promise<string | { message: string }> {
  let run;
  try {
    run = await new Command('rex', ['hosts', '--json'], {
      env: process.env,
      clock: globalThis,
    }).run();
  } catch (error) {
    if (error instanceof StartError && isErrno(error.cause, 'ENOENT')) {
      return { message: 'rex not found on PATH; it lists the hosts to probe' };
    }
    throw error;
  }
  if (run.signal !== undefined) {
    return { message: `rex hosts ended on ${run.signal}` };
  }
  if (run.exitCode !== 0) {
    const said = oneLine(run.stderr) || oneLine(run.stdout);
    return {
      message: `rex hosts exited with ${run.exitCode}${said === '' ? '' : `: ${said}`}`,
    };
  }
  return run.stdout;
}

/** This machine, named by its host name without the domain, then every host of `rex hosts`. */
export async function knownHosts(): Promise<KnownHosts> {
  const output = await rexHostsJson();
  if (typeof output !== 'string') return { kind: 'rex-failed', ...output };
  let json: unknown;
  try {
    json = JSON.parse(output);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return {
      kind: 'rex-failed',
      message: `rex hosts printed no JSON: ${oneLine(error.message)}`,
    };
  }
  const parsed = rexHosts.safeParse(json);
  if (!parsed.success) {
    return {
      kind: 'rex-failed',
      message: `rex hosts printed JSON the caller cannot read: ${oneLine(z.prettifyError(parsed.error))}`,
    };
  }
  const { hosts } = parsed.data;
  const thisMachine: Host = {
    kind: 'this-machine',
    label: hostname().split('.')[0] ?? hostname(),
  };
  const listed: Host[] = [
    thisMachine,
    ...hosts.map(({ host }): Host => {
      const endpoint = host.endpoints.find((each) => each.startsWith('ssh://'));
      return endpoint === undefined
        ? { kind: 'no-ssh-endpoint', label: host.label }
        : {
            kind: 'ssh',
            label: host.label,
            endpoint,
            alias: new URL(endpoint).hostname,
          };
    }),
  ];
  return { kind: 'listed', hosts: listed };
}

/** The hosts each name matches by label or SSH alias, ignoring case; every host when no name is given. */
export function pickHosts(
  hosts: readonly Host[],
  names: readonly string[],
): { picked: Host[]; unknown: string[] } {
  if (names.length === 0) return { picked: [...hosts], unknown: [] };
  const matches = (host: Host, name: string) =>
    [host.label, ...(host.kind === 'ssh' ? [host.alias] : [])].some(
      (each) => each.toLowerCase() === name.toLowerCase(),
    );
  return {
    picked: hosts.filter((host) => names.some((name) => matches(host, name))),
    unknown: names.filter((name) => !hosts.some((host) => matches(host, name))),
  };
}
