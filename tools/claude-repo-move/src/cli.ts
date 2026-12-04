#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import {
  glob,
  readFile,
  readdir,
  readlink,
  realpath,
  rename,
  stat,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

import { atomicWrite } from '@zukhruf/fs';
import { Command } from '@zukhruf/process';
import z from 'zod';

const HOME = homedir();
const CLAUDE = join(HOME, '.claude');
const PROJECTS = join(CLAUDE, 'projects');
const CLAUDE_JSON = join(HOME, '.claude.json');
/** How long a running Claude session gets to overwrite ~/.claude.json before the tool reads it back. */
const SETTLE_MS = 2000;

/** The longest projects folder name Claude Code writes before it cuts the name and adds a hash. */
const MAX_NAME = 200;

/**
 * Claude Code's name for the projects folder of a working directory: each
 * character other than a letter or a digit becomes `-`. A name longer than
 * 200 characters is cut at 200 and ends with `-` and the base-36 absolute
 * value of Java's String.hashCode of the path. Read from the Claude Code CLI
 * and checked against a folder it made on 2026-12-04.
 */
function enc(path: string): string {
  const name = path.replaceAll(/[^a-zA-Z0-9]/g, '-');
  if (name.length <= MAX_NAME) return name;
  let hash = 0;
  for (let index = 0; index < path.length; index++) {
    hash = (Math.imul(31, hash) + path.charCodeAt(index)) | 0;
  }
  return `${name.slice(0, MAX_NAME)}-${Math.abs(hash).toString(36)}`;
}

function isAtOrUnder(path: string, root: string): boolean {
  return path === root || path.startsWith(`${root}/`);
}

function errorCode(error: unknown): unknown {
  return Error.isError(error) && 'code' in error ? error.code : undefined;
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return false;
    throw error;
  }
}

function command(file: string, args: readonly string[]): Command {
  return new Command(file, args, { env: process.env, clock: globalThis });
}

class Refusal extends Error {
  override readonly name = 'Refusal';
}

// --- Processes ------------------------------------------------------------

interface Cwd {
  pid: number;
  cwd: string;
}

/** macOS: lsof prints `p<pid>`, then `n<path>` of the process's cwd. */
async function cwdsByLsof(): Promise<Cwd[]> {
  const result = await command('lsof', ['-a', '-d', 'cwd', '-Fpn']).run();
  if (result.exitCode !== 0 && result.stdout === '') {
    throw new Error(`lsof failed: ${result.stderr.trim()}`);
  }
  const cwds: Cwd[] = [];
  let pid: number | undefined;
  for (const line of result.stdout.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    else if (line.startsWith('n') && pid !== undefined) {
      cwds.push({ pid, cwd: line.slice(1) });
    }
  }
  return cwds;
}

/** Linux: the /proc/<pid>/cwd links; a process that ended, or that is not ours, is passed over. */
async function cwdsByProc(): Promise<Cwd[]> {
  const pids = (await readdir('/proc')).filter((name) => /^\d+$/.test(name));
  const cwds = await Promise.all(
    pids.map(async (pid) => {
      try {
        return [{ pid: Number(pid), cwd: await readlink(`/proc/${pid}/cwd`) }];
      } catch (error) {
        const code = errorCode(error);
        if (code === 'ENOENT' || code === 'EACCES' || code === 'ESRCH') {
          return [];
        }
        throw error;
      }
    }),
  );
  return cwds.flat();
}

// --- Projects folders -----------------------------------------------------

/** The cwd of the first line of a transcript that has one. */
async function firstCwd(file: string): Promise<string | undefined> {
  const stream = createReadStream(file, 'utf8');
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      if (!line.includes('"cwd":')) continue;
      const parsed = z.object({ cwd: z.string() }).safeParse(JSON.parse(line));
      if (parsed.success) return parsed.data.cwd;
    }
    return undefined;
  } finally {
    lines.close();
    stream.destroy();
  }
}

interface Move {
  from: string;
  to: string;
}

/** The projects folders whose sessions ran at or under `from`, matched by the cwd in their transcripts, never by a name prefix. */
async function folderMoves(from: string, to: string): Promise<Move[]> {
  if (!(await exists(PROJECTS))) return [];
  const moves: Move[] = [];
  for (const entry of await readdir(PROJECTS, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const folder = join(PROJECTS, entry.name);
    const cwds = new Set<string>();
    for (const name of await readdir(folder)) {
      if (!name.endsWith('.jsonl')) continue;
      const cwd = await firstCwd(join(folder, name));
      if (cwd !== undefined) cwds.add(cwd);
    }
    // Claude deletes old transcripts; a folder left without any is known by its exact name.
    if (cwds.size === 0 && entry.name === enc(from)) cwds.add(from);
    const ours = [...cwds].filter((cwd) => isAtOrUnder(cwd, from));
    if (ours.length === 0) continue;
    const targets = new Set(
      ours.map((cwd) => enc(`${to}${cwd.slice(from.length)}`)),
    );
    const [target] = targets;
    if (target === undefined || targets.size > 1) {
      throw new Refusal(
        `${folder} holds sessions of several folders under ${from}: ${ours.join(', ')}`,
      );
    }
    const others = [...cwds].filter(
      (cwd) => !isAtOrUnder(cwd, from) && enc(cwd) !== target,
    );
    if (others.length > 0) {
      throw new Refusal(
        `${folder} also holds sessions of ${others.join(', ')}, which do not move`,
      );
    }
    if (target === entry.name) continue;
    if (await exists(join(PROJECTS, target))) {
      throw new Refusal(`${join(PROJECTS, target)} already exists`);
    }
    moves.push({ from: folder, to: join(PROJECTS, target) });
  }
  return moves;
}

// --- ~/.claude.json -------------------------------------------------------

const ClaudeJson = z.looseObject({
  projects: z.record(z.string(), z.unknown()).optional(),
});

async function readClaudeJson() {
  try {
    return ClaudeJson.parse(JSON.parse(await readFile(CLAUDE_JSON, 'utf8')));
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return undefined;
    throw error;
  }
}

function keyMoves(
  projects: Readonly<Record<string, unknown>>,
  from: string,
  to: string,
): Move[] {
  const moves = Object.keys(projects)
    .filter((key) => isAtOrUnder(key, from))
    .map((key) => ({ from: key, to: `${to}${key.slice(from.length)}` }));
  for (const move of moves) {
    if (move.to in projects) {
      throw new Refusal(`~/.claude.json already has the key ${move.to}`);
    }
  }
  return moves;
}

// --- agent-backlog --------------------------------------------------------

const BacklogRepos = z.array(
  z.object({ id: z.number(), gitCommonDirectory: z.string() }),
);

async function backlogId(from: string): Promise<number | undefined> {
  const result = await command('agent-backlog', ['repos', '--json']).run();
  if (result.exitCode !== 0) {
    throw new Refusal(`agent-backlog repos --json failed: ${result.output}`);
  }
  const repos = BacklogRepos.parse(JSON.parse(result.stdout));
  return repos.find((repo) => repo.gitCommonDirectory === join(from, '.git'))
    ?.id;
}

// --- Text -----------------------------------------------------------------

interface Replacement {
  pattern: RegExp;
  by: string;
}

/** `from` where no folder-name character goes on before or after it, so `<from>-x` stays. */
function pathPattern(from: string): RegExp {
  return new RegExp(
    `(?<![A-Za-z0-9._-])${RegExp.escape(from)}(?![A-Za-z0-9_-]|\\.[A-Za-z0-9_-])`,
    'g',
  );
}

/** The path, and the name of each projects folder that moved: never `enc(from)` as a prefix, which can be a sibling repo's folder. */
function replacements(
  from: string,
  to: string,
  folders: readonly Move[],
): Replacement[] {
  return [
    { pattern: pathPattern(from), by: to },
    ...folders.map((folder) => ({
      pattern: new RegExp(
        `(?<![A-Za-z0-9-])${RegExp.escape(basename(folder.from))}(?![A-Za-z0-9-])`,
        'g',
      ),
      by: basename(folder.to),
    })),
  ];
}

async function textFiles(): Promise<string[]> {
  const files = [join(CLAUDE, 'CLAUDE.md'), join(CLAUDE, 'settings.json')];
  if (!(await exists(PROJECTS))) return files;
  const memories = await Array.fromAsync(
    glob('*/memory/*.md', { cwd: PROJECTS }),
    (file) => join(PROJECTS, file),
  );
  return [...files, ...memories];
}

async function textChanges(
  all: readonly Replacement[],
): Promise<{ path: string; content: string }[]> {
  const changes: { path: string; content: string }[] = [];
  for (const path of await textFiles()) {
    let text: string;
    try {
      text = await readFile(path, 'utf8');
    } catch (error) {
      if (errorCode(error) === 'ENOENT') continue;
      throw error;
    }
    const content = all.reduce(
      (current, { pattern, by }) => current.replaceAll(pattern, by),
      text,
    );
    if (content !== text) changes.push({ path, content });
  }
  return changes;
}

// --- Report ---------------------------------------------------------------

async function toplevel(path: string): Promise<string | undefined> {
  if (!(await exists(path))) return undefined;
  const result = await command('git', [
    '-C',
    path,
    'rev-parse',
    '--show-toplevel',
  ]).run();
  return result.exitCode === 0 ? result.stdout.trim() : undefined;
}

/** The tracked files of the checkouts Claude knows that still name `from`. */
async function stillNaming(
  checkouts: Iterable<string>,
  from: string,
): Promise<string[]> {
  const repos = new Set<string>();
  for (const path of checkouts) {
    const top = await toplevel(path);
    if (top !== undefined) repos.add(top);
  }
  const found: string[] = [];
  for (const repo of [...repos].sort()) {
    const result = await command('git', [
      '-C',
      repo,
      'grep',
      '-lzF',
      '-e',
      from,
    ]).run();
    if (result.exitCode === 1) continue;
    if (result.exitCode !== 0) {
      throw new Error(`git grep in ${repo} failed: ${result.stderr.trim()}`);
    }
    for (const name of result.stdout.split('\0').filter(Boolean)) {
      const file = join(repo, name);
      if (pathPattern(from).test(await readFile(file, 'utf8'))) {
        found.push(file);
      }
    }
  }
  return found;
}

// --- Main -----------------------------------------------------------------

/**
 * The real path. The <to> of a move and the <from> of a repair do not exist,
 * and their folders may not either, so the real path of the nearest folder
 * that exists is joined with the rest of the path (so /tmp/x stays
 * /private/tmp/x on macOS); only ENOENT walks up a folder.
 */
async function absolute(path: string): Promise<string> {
  const rest: string[] = [];
  let current = resolve(path);
  for (;;) {
    try {
      return join(await realpath(current), ...rest);
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw error;
    }
    rest.unshift(basename(current));
    current = dirname(current);
  }
}

interface Step {
  name: string;
  run: () => Promise<void>;
}

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { 'dry-run': { type: 'boolean', default: false } },
  });
  const [fromArg, toArg] = positionals;
  if (fromArg === undefined || toArg === undefined || positionals.length > 2) {
    process.stderr.write('usage: claude-repo-move <from> <to> [--dry-run]\n');
    return 2;
  }
  const from = await absolute(fromArg);
  const to = await absolute(toArg);
  const say = (line: string): void => {
    process.stdout.write(`${line}\n`);
  };

  // Step 1: every refusal comes before the first change.
  let repair = false;
  let folders: Move[];
  let keys: Move[];
  let id: number | undefined;
  try {
    if (await exists(from)) {
      if (await exists(to)) throw new Refusal(`${to} already exists`);
      const cwds =
        process.platform === 'linux' ? await cwdsByProc() : await cwdsByLsof();
      const inside = cwds.filter(({ cwd }) => isAtOrUnder(cwd, from));
      if (inside.length > 0) {
        throw new Refusal(
          [
            ...inside.map(
              ({ pid, cwd }) =>
                `process ${pid} has its working directory in ${cwd}`,
            ),
            `end them, and run this from outside ${from}`,
          ].join('\n'),
        );
      }
    } else {
      if ((await toplevel(to)) !== to) {
        throw new Refusal(
          `${from} does not exist and ${to} is not a git checkout, so there is nothing to move or repair`,
        );
      }
      repair = true;
    }
    folders = await folderMoves(from, to);
    keys = keyMoves((await readClaudeJson())?.projects ?? {}, from, to);
    id = await backlogId(from);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    process.stderr.write(`refused: ${error.message}\nnothing was changed\n`);
    return 1;
  }
  const texts = replacements(from, to, folders);
  const repairLine = `repair: ${from} is gone and ${to} is a checkout; the checkout stays`;
  const noRow = `no agent-backlog repo for ${join(from, '.git')}: skipped`;

  if (values['dry-run']) {
    say(repair ? repairLine : `would move checkout ${from} -> ${to}`);
    for (const move of folders) {
      say(`would move folder ${move.from} -> ${move.to}`);
    }
    for (const move of keys) {
      say(`would move ~/.claude.json key ${move.from} -> ${move.to}`);
    }
    say(
      id === undefined
        ? noRow
        : `would run agent-backlog repos move ${id} ${to}`,
    );
    for (const change of await textChanges(texts)) {
      say(`would replace in ${change.path}`);
    }
    return 0;
  }

  const steps: Step[] = [
    {
      name: 'checkout',
      run: async () => {
        if (repair) return say(repairLine);
        await rename(from, to);
        say(`moved checkout ${from} -> ${to}`);
      },
    },
    {
      name: 'projects folders',
      run: async () => {
        for (const move of folders) {
          await rename(move.from, move.to);
          say(`moved folder ${move.from} -> ${move.to}`);
        }
      },
    },
    {
      name: '~/.claude.json',
      run: async () => {
        if (keys.length === 0) return;
        const json = await readClaudeJson();
        const moved = new Map(keys.map((key) => [key.from, key.to]));
        const projects = Object.fromEntries(
          Object.entries(json?.projects ?? {}).map(([key, value]) => [
            moved.get(key) ?? key,
            value,
          ]),
        );
        await atomicWrite(
          CLAUDE_JSON,
          `${JSON.stringify({ ...json, projects }, null, 2)}\n`,
          { clock: globalThis },
        );
        // Running Claude sessions rewrite the whole file without a lock: read it back once they had the time to.
        await sleep(SETTLE_MS);
        const after = (await readClaudeJson())?.projects ?? {};
        const lost = keys.filter(
          (key) => !(key.to in after) || key.from in after,
        );
        if (lost.length > 0) {
          throw new Error(
            `the ~/.claude.json change was lost: another writer, such as a running Claude session, rewrote the file; keys not moved: ${lost.map((key) => key.from).join(', ')}. End every Claude session and run the same command again (repair mode)`,
          );
        }
        for (const key of keys) {
          say(`moved ~/.claude.json key ${key.from} -> ${key.to}`);
        }
      },
    },
    {
      name: 'agent-backlog',
      run: async () => {
        if (id === undefined) return say(noRow);
        const result = await command('agent-backlog', [
          'repos',
          'move',
          String(id),
          to,
        ]).run();
        if (result.exitCode !== 0) {
          throw new Error(
            `agent-backlog repos move ${id} ${to} ended with ${result.exitCode ?? result.signal}: ${result.output.trim()}`,
          );
        }
        say(`moved agent-backlog repo ${id} -> ${to}`);
      },
    },
    {
      name: 'text',
      run: async () => {
        for (const change of await textChanges(texts)) {
          await atomicWrite(change.path, change.content, { clock: globalThis });
          say(`replaced in ${change.path}`);
        }
      },
    },
    {
      name: 'report',
      run: async () => {
        const known = Object.keys((await readClaudeJson())?.projects ?? {});
        for (const file of await stillNaming([...known, to], from)) {
          say(`still names ${from}: ${file}`);
        }
      },
    },
  ];

  for (const [index, step] of steps.entries()) {
    try {
      await step.run();
    } catch (error) {
      const message = Error.isError(error) ? error.message : String(error);
      const done = steps.slice(0, index).map(({ name }) => name);
      process.stderr.write(
        [
          `failed at step ${index + 2} (${step.name}): ${message}`,
          `done: ${done.length === 0 ? 'nothing' : done.join(', ')}`,
          `not done: ${steps
            .slice(index)
            .map(({ name }) => name)
            .join(', ')}`,
          '',
        ].join('\n'),
      );
      return 1;
    }
  }
  return 0;
}

process.exitCode = await main();
