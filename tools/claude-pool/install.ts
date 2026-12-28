import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { poll } from '@zukhruf/async';
import { atomicWrite } from '@zukhruf/fs';
import { type AbsolutePath, Launchd, isAbsolutePath } from '@zukhruf/launchd';
import { z } from 'zod';

import { configPath, readConfig } from './config.ts';

const label = 'com.ezzabuzaid.claude-pool';
/**
 * A stop lets answers in flight finish this long (ms). It must end before launchd's SIGKILL, so the pool still writes
 * its state: launchd caps an agent's ExitTimeOut at 60 s (macOS 27.2: the job file said 130, `launchctl print` showed
 * 60). It is also well inside Claude Code's ~170 s retry of a refused connection.
 */
export const stopGrace = 50_000;
/**
 * The checkout is under ~/Desktop, which macOS privacy control (TCC) closes to launchd jobs: any other node blocks in
 * open() at module load. This binary holds Full Disk Access; context-compiler's LaunchAgent runs on it for the same reason.
 */
const node = '/Users/ezzabuzaid/.nvm/versions/node/v26.13.0/bin/node';

function absolute(path: string): AbsolutePath {
  if (!isAbsolutePath(path)) throw new Error(`not an absolute path: ${path}`);
  return path;
}

/**
 * Claude Code's user settings: every session reads `env` from here, and a running session picks up a change.
 * The folder is a copy of @deepagents/trajectory's claudeCodeRoot (docs/copied-code.md C20).
 */
function settingsPath(): string {
  return join(
    process.env.CLAUDE_CONFIG_DIR === undefined ||
      process.env.CLAUDE_CONFIG_DIR === ''
      ? join(homedir(), '.claude')
      : process.env.CLAUDE_CONFIG_DIR,
    'settings.json',
  );
}

/** Only `env` is read; every other key passes through as it is. */
const claudeSettings = z.looseObject({
  env: z.record(z.string(), z.string()).optional(),
});

/** Sets or removes `env.ANTHROPIC_BASE_URL` and nothing else; the file round-trips byte for byte otherwise. */
async function setBaseUrl(url: string | undefined): Promise<void> {
  const path = settingsPath();
  const settings = claudeSettings.parse(
    JSON.parse(await readFile(path, 'utf8')),
  );
  if (url === undefined) {
    if (settings.env?.ANTHROPIC_BASE_URL === undefined) return;
    delete settings.env.ANTHROPIC_BASE_URL;
  } else {
    settings.env = { ...settings.env, ANTHROPIC_BASE_URL: url };
  }
  await atomicWrite(path, `${JSON.stringify(settings, null, 2)}\n`, {
    clock: globalThis,
    mode: (await stat(path)).mode & 0o777,
  });
}

/** True once the pool answers its status endpoint; a refused connection means it is still starting. */
async function answers(origin: string): Promise<true | undefined> {
  try {
    return (await fetch(`${origin}/_pool/status`)).ok || undefined;
  } catch {
    return undefined;
  }
}

/** Elsewhere the OS config runs `claude-pool serve` (a systemd user service on Linux), so these commands change nothing. */
function requireLaunchd(command: 'install' | 'uninstall'): void {
  if (process.platform !== 'darwin') {
    throw new Error(
      `${command} drives launchd, which ${process.platform} does not have; there the OS config (systemd on Linux) manages the claude-pool service`,
    );
  }
}

/** Starts the pool under launchd, waits until it answers, and only then points Claude Code's settings at it. */
export async function install(): Promise<string> {
  requireLaunchd('install');
  const config = configPath();
  const { port } = await readConfig(config);
  const log = absolute(join(homedir(), 'Library', 'Logs', 'claude-pool.log'));
  await Launchd.agents({ clock: globalThis }).install({
    Label: label,
    ProgramArguments: [
      node,
      fileURLToPath(new URL('./cli.ts', import.meta.url)),
      'serve',
    ],
    EnvironmentVariables: { CLAUDE_POOL_CONFIG: config },
    WorkingDirectory: absolute(homedir()),
    KeepAlive: true,
    // launchd sends SIGKILL this many seconds after SIGTERM (launchd.plist(5)); without the key it showed 5. The cap is 60.
    ExitTimeOut: stopGrace / 1000 + 10,
    ProcessType: 'Interactive',
    StandardOutPath: log,
    StandardErrorPath: log,
  });
  const origin = `http://127.0.0.1:${port}`;
  const clock = globalThis;
  const ready = await poll(() => answers(origin), {
    interval: 250,
    signal: undefined,
    clock,
    deadline: clock.performance.now() + 15_000,
  });
  if (!ready) {
    throw new Error(
      `the pool did not answer on ${origin}; settings left unchanged (see ~/Library/Logs/claude-pool.log)`,
    );
  }
  await setBaseUrl(origin);
  return origin;
}

/** The reverse order: sessions stop using the pool first, then the pool stops. */
export async function uninstall(): Promise<void> {
  requireLaunchd('uninstall');
  await setBaseUrl(undefined);
  await Launchd.agents({ clock: globalThis })
    .service(label)
    .uninstall({ signal: AbortSignal.timeout(30_000) });
}
