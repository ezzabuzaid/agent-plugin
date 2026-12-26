import { readFile } from 'node:fs/promises';
import { text } from 'node:stream/consumers';

import { timeout, untilAborted } from '@zukhruf/async';
import { Command, ExitError } from '@zukhruf/process';
import { ExitError as SshExitError } from '@zukhruf/ssh';
import { OpenSshConfig } from '@zukhruf/ssh/config';
import { z } from 'zod';

import type { Host } from './hosts.ts';
import { type HostReport, hostReport } from './report.ts';

const deadlineMs = 10 * 60_000;

/**
 * Reads the lengths of the probe and the walker on the first line of stdin and then exactly that many bytes into a
 * new temporary folder, splits them into `models.mjs` and the `walker.mjs` that its DiskWalk starts from beside it,
 * prints the home folder (the table shortens it to `~`) and runs the probe on the rest of stdin, which the caller holds
 * open until the report arrives: its end, when the caller closes the session or dies, ends the probe. The folder goes
 * at every end of the shell, also on a signal (the keeper of a local run stops the group with SIGTERM). The template
 * makes both mktemps honor TMPDIR: macOS's ignores it without one.
 * `read` takes a pipe a byte at a time in every shell; GNU `head -c` reads no byte past the count, BSD's may, so the
 * two files come in one frame that nothing follows and the split reads that file, not the pipe; `head -c` returns at
 * the count without waiting for the end of stdin.
 */
const script =
  't=$(mktemp -d "${TMPDIR:-/tmp}/models.XXXXXX") || exit; trap \'rm -rf "$t"\' EXIT; trap \'exit 143\' HUP INT TERM; read -r p w && head -c "$((p + w))" > "$t/frame" && head -c "$p" "$t/frame" > "$t/models.mjs" && tail -c "$w" "$t/frame" > "$t/walker.mjs" && rm "$t/frame" && printf \'%s\\n\' "$HOME" && node "$t/models.mjs" probe';

/** The two files of the probe, as build.ts writes them. */
export interface ProbeBundle {
  readonly probe: Buffer;
  readonly walker: Buffer;
}

/** The bundle as the script reads it: the probe's and the walker's lengths in bytes on a line, then their bytes. */
function framed({ probe, walker }: ProbeBundle): Buffer {
  return Buffer.concat([
    Buffer.from(`${probe.length} ${walker.length}\n`),
    probe,
    walker,
  ]);
}

export type HostResult =
  | { kind: 'answered'; host: string; home: string; report: HostReport }
  | { kind: 'unreachable'; host: string; error: string };

/**
 * The probe: host.ts and everything it imports, as one ES module that Node runs from any folder, and the walker that
 * its DiskWalk starts from beside it. build.ts makes both (dist/probe.mjs and dist/walker.mjs, committed): the plugin
 * cache that runs models has neither esbuild nor the source's packages. Source (src/) and bundle (dist/cli.mjs) are
 * one folder below the project, so one relative URL finds each from both.
 */
export async function probeBundle(): Promise<ProbeBundle> {
  const [probe, walker] = await Promise.all([
    readFile(new URL('../dist/probe.mjs', import.meta.url)),
    readFile(new URL('../dist/walker.mjs', import.meta.url)),
  ]);
  return { probe, walker };
}

async function runHere(
  label: string,
  bundle: ProbeBundle,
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
  alias: string,
  bundle: ProbeBundle,
  signal: AbortSignal,
): Promise<string> {
  const config = await OpenSshConfig.resolve(alias, {
    environment: process.env,
    signal,
  });
  await using client = await config.dial({ clock: globalThis, signal });
  await using session = client.newSession();
  const stderr: Buffer[] = [];
  session.stderr.on('data', (chunk: Buffer) => {
    stderr.push(chunk);
  });
  await session.start(script);
  session.stdin.write(framed(bundle));
  const ran = Promise.all([
    text(session.stdout).finally(() => {
      session.stdin.end();
    }),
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
 * report. Every failure of one host (no connection, a failed probe, the deadline, no JSON, a wrong shape) is that
 * host's result, so the other hosts go on.
 */
export async function probeHost(
  host: Host,
  bundle: ProbeBundle,
): Promise<HostResult> {
  using deadline = timeout(deadlineMs, { clock: globalThis });
  try {
    const stdout =
      host.kind === 'this-machine'
        ? await runHere(host.label, bundle, deadline.signal)
        : await runOverSsh(host.label, bundle, deadline.signal);
    const newline = stdout.indexOf('\n');
    const report = hostReport.safeParse(JSON.parse(stdout.slice(newline + 1)));
    if (!report.success) {
      // One line of the table, and no more of it than a failed probe prints.
      const faults = z.prettifyError(report.error).replaceAll(/\n\s*/g, ' ');
      throw new Error(`its report has a wrong shape: ${faults.slice(0, 2000)}`);
    }
    return {
      kind: 'answered',
      host: host.label,
      home: stdout.slice(0, newline),
      report: report.data,
    };
  } catch (error) {
    return { kind: 'unreachable', host: host.label, error: describe(error) };
  }
}
