import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

import { timeout, untilAborted } from '@zukhruf/async';
import { Command, ExitError } from '@zukhruf/process';
import { ExitError as SshExitError } from '@zukhruf/ssh';
import { OpenSshConfig } from '@zukhruf/ssh/config';
import { build } from 'esbuild';

import type { Host } from './hosts.ts';
import type { HostReport } from './report.ts';

const deadlineMs = 10 * 60_000;

/**
 * Reads the bundle's length on the first line of stdin and then exactly that many bytes into a new temporary folder,
 * prints the home folder (the table shortens it to `~`) and runs the probe on the rest of stdin, which the caller holds
 * open until the report arrives: its end, when the caller closes the session or dies, ends the probe. The folder goes
 * at every end of the shell, also on a signal (the keeper of a local run stops the group with SIGTERM). The template
 * makes both mktemps honor TMPDIR: macOS's ignores it without one.
 * `read` takes a pipe a byte at a time in every shell; GNU `head -c` reads no byte past the count, BSD's may, but
 * nothing follows the bundle, and both return at the count without waiting for the end of stdin.
 */
const script =
  't=$(mktemp -d "${TMPDIR:-/tmp}/models.XXXXXX") || exit; trap \'rm -rf "$t"\' EXIT; trap \'exit 143\' HUP INT TERM; read -r n && head -c "$n" > "$t/models.mjs" && printf \'%s\\n\' "$HOME" && node "$t/models.mjs" probe';

/** The bundle as the script reads it: its length in bytes on a line, then the bytes. */
function framed(bundle: string): Buffer {
  const bytes = Buffer.from(bundle);
  return Buffer.concat([Buffer.from(`${bytes.length}\n`), bytes]);
}

export type HostResult =
  | { kind: 'answered'; host: string; home: string; report: HostReport }
  | { kind: 'unreachable'; host: string; error: string };

/** The probe's entry and everything it imports, as one ES module that Node runs from any folder. */
export async function bundleProbe(): Promise<string> {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('host.ts', import.meta.url))],
    write: false,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node26',
    logLevel: 'warning',
  });
  const [bundle] = outputFiles;
  if (bundle === undefined) throw new Error('esbuild wrote no bundle');
  return bundle.text;
}

async function runHere(
  label: string,
  bundle: string,
  signal: AbortSignal,
): Promise<string> {
  await using run = await new Command('/bin/sh', ['-c', script], {
    env: process.env,
    clock: globalThis,
    name: label,
  }).start({ stdout: 'stream' });
  run.stdin.write(framed(bundle));
  let stdout;
  try {
    stdout = await untilAborted(text(run.stdout), signal);
  } finally {
    run.stdin.end();
  }
  const end = await untilAborted(run.ended, signal);
  if (end.exitCode !== 0) {
    throw new ExitError(label, { ...end, stderr: run.stderrTail() });
  }
  return stdout;
}

async function runOverSsh(
  endpoint: string,
  bundle: string,
  signal: AbortSignal,
): Promise<string> {
  const config = await OpenSshConfig.resolve(endpoint, {
    environment: process.env,
    signal,
  });
  await using client = await config.dial({ clock: globalThis, signal });
  await using session = client.newSession();
  const stderr: Buffer[] = [];
  session.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
  await session.start(script);
  session.stdin.write(framed(bundle));
  const ran = Promise.all([
    text(session.stdout).finally(() => session.stdin.end()),
    session.wait(),
  ]);
  try {
    const [stdout] = await untilAborted(ran, signal);
    return stdout;
  } catch (error) {
    if (!(error instanceof SshExitError)) throw error;
    throw new Error(
      `${error.message}: ${Buffer.concat(stderr).toString().trim().slice(-2000)}`,
      { cause: error },
    );
  } finally {
    // The end of stdin ends the probe, also when the deadline came first.
    session.stdin.end();
  }
}

function describe(error: unknown): string {
  if (error instanceof AggregateError && error.message === '') {
    return error.errors.map(describe).join('; ');
  }
  return Error.isError(error) ? error.message : String(error);
}

/**
 * Runs the bundle's probe on the host, this machine through `/bin/sh` and a remote host over SSH, and parses its
 * report. Every failure of one host (no connection, a failed probe, the deadline, no JSON) is that host's result, so
 * the other hosts go on.
 */
export async function probeHost(
  host: Host,
  bundle: string,
): Promise<HostResult> {
  using deadline = timeout(deadlineMs, { clock: globalThis });
  try {
    if (host.kind === 'no-ssh-endpoint') {
      throw new Error('rex lists no ssh:// endpoint for this host');
    }
    const stdout =
      host.kind === 'this-machine'
        ? await runHere(host.label, bundle, deadline.signal)
        : await runOverSsh(host.endpoint, bundle, deadline.signal);
    const newline = stdout.indexOf('\n');
    const report: HostReport = JSON.parse(stdout.slice(newline + 1));
    return {
      kind: 'answered',
      host: host.label,
      home: stdout.slice(0, newline),
      report,
    };
  } catch (error) {
    return { kind: 'unreachable', host: host.label, error: describe(error) };
  }
}
