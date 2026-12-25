#!/usr/bin/env node
// Stop and SubagentStop hook. In a shared checkout, other sessions build from
// the files on disk, so an agent may not stop while a TypeScript file that it
// wrote, and that is still uncommitted, does not compile.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { stdin } from 'node:process';
import { text } from 'node:stream/consumers';

import {
  ClaudeCodeAdapter,
  ClaudeCodeSession,
  ClaudeCodeSubagent,
  SessionReadError,
} from '@deepagents/trajectory';
import stripJsonComments from 'strip-json-comments';

interface HookInput {
  hook_event_name?: unknown;
  cwd?: unknown;
  transcript_path?: unknown;
  agent_transcript_path?: unknown;
}

interface CompileError {
  file: string;
  line: string;
  column: string;
  code: string;
  message: string;
}

// The marker is the repo's own: `"env": { "SHARED_CHECKOUT": "1" }` in its
// committed .claude/settings.json, so no shared file lists repos.
const MARKER = 'SHARED_CHECKOUT';
const WRITE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const TYPESCRIPT_FILE = /\.[cm]?tsx?$/;
const DIAGNOSTIC = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/;
const SHOWN_ERRORS = 20;

async function readInput(): Promise<HookInput> {
  const raw = await text(stdin);
  if (raw.trim() === '') return {};
  const input: unknown = JSON.parse(raw);
  return isRecord(input) ? input : {};
}

// A subagent's own transcript holds only its own tool calls; the session's
// transcript holds the session's, without its subagents'.
function sessionOf(
  input: HookInput,
): ClaudeCodeSession | ClaudeCodeSubagent | undefined {
  if (input.hook_event_name === 'SubagentStop') {
    const path = input.agent_transcript_path;
    return typeof path === 'string' && path !== ''
      ? ClaudeCodeSubagent.fromTranscriptPath(path)
      : undefined;
  }
  const path = input.transcript_path;
  return typeof path === 'string' && path !== ''
    ? ClaudeCodeSession.fromTranscriptPath(path)
    : undefined;
}

// A transcript that is not there yet, or holds no step, has no steps; any other
// read error goes to the fail-open catch below, which logs it.
async function stepsOf(session: ClaudeCodeSession | ClaudeCodeSubagent) {
  try {
    const { trajectory } = await new ClaudeCodeAdapter().read(session, {
      subagents: false,
    });
    return trajectory.steps;
  } catch (error) {
    if (
      error instanceof SessionReadError &&
      (error.cause === undefined || errnoCode(error.cause) === 'ENOENT')
    )
      return [];
    throw error;
  }
}

// The TypeScript files the agent's Edit, Write, MultiEdit and NotebookEdit calls named.
async function writtenFiles(
  session: ClaudeCodeSession | ClaudeCodeSubagent,
  cwd: unknown,
): Promise<Set<string>> {
  const files = new Set<string>();
  for (const step of await stepsOf(session)) {
    if (step.source !== 'agent') continue;
    for (const call of step.tool_calls ?? []) {
      if (!WRITE_TOOLS.has(call.function_name)) continue;
      const path =
        call.arguments['file_path'] ?? call.arguments['notebook_path'];
      if (typeof path !== 'string' || !TYPESCRIPT_FILE.test(path)) continue;
      // A relative path has no folder to start from, so there is nothing to check.
      if (typeof cwd !== 'string' && !isAbsolute(path)) return new Set();
      const file = typeof cwd === 'string' ? resolve(cwd, path) : resolve(path);
      // A file that is gone cannot fail to compile; git names the rest by their real path.
      if (existsSync(file)) files.add(realpathSync(file));
    }
  }
  return files;
}

function errnoCode(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'code' in error
    ? error.code
    : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function git(cwd: string, args: string[]) {
  return spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
}

function repoRoot(file: string): string | undefined {
  const result = git(dirname(file), ['rev-parse', '--show-toplevel']);
  return result.status === 0 ? resolve(result.stdout.trim()) : undefined;
}

function isSharedCheckout(root: string): boolean {
  try {
    const settings: unknown = JSON.parse(
      readFileSync(join(root, '.claude', 'settings.json'), 'utf8'),
    );
    if (!isRecord(settings) || !isRecord(settings['env'])) return false;
    const value = settings['env'][MARKER];
    return (
      typeof value === 'string' &&
      value !== '' &&
      value !== '0' &&
      value !== 'false'
    );
  } catch {
    return false;
  }
}

// Committed files compiled at their commit; only an uncommitted file can be a
// draft that this agent left behind.
function uncommitted(root: string, files: string[]): Set<string> {
  const result = git(root, [
    'status',
    '--porcelain=v1',
    '-z',
    '--untracked-files=all',
    '--',
    ...files.map((file) => relative(root, file)),
  ]);
  const dirty = new Set<string>();
  if (result.status !== 0) return dirty;
  const fields = result.stdout.split('\0').values();
  for (const field of fields) {
    if (field.length < 4) continue;
    dirty.add(resolve(root, field.slice(3)));
    // A rename or copy names its source in the next field.
    if (field.startsWith('R') || field.startsWith('C')) fields.next();
  }
  return dirty;
}

function nearest(from: string, root: string, name: string): string | undefined {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, name))) return join(dir, name);
    if (dir === root || dirname(dir) === dir) return undefined;
  }
}

// A solution-style tsconfig.json (files: [], references) checks nothing itself;
// its references inside the package are the programs, such as lib and spec.
// It is read as TypeScript reads it: comments and trailing commas allowed.
// Read the same way in apps/coding/hooks/subagents/src/implementer/feedback.ts readJson().
function programs(tsconfig: string): string[] {
  const pkg = dirname(tsconfig);
  let config: unknown;
  try {
    config = JSON.parse(
      stripJsonComments(readFileSync(tsconfig, 'utf8'), {
        trailingCommas: true,
      }),
    );
  } catch {
    return [tsconfig];
  }
  if (!isRecord(config)) return [tsconfig];
  const { files, include, references } = config;
  const empty = (value: unknown) =>
    value === undefined || (Array.isArray(value) && value.length === 0);
  const solution = Array.isArray(files) && files.length === 0 && empty(include);
  if (!solution || !Array.isArray(references)) return [tsconfig];
  return references
    .map((reference: unknown) =>
      isRecord(reference) && typeof reference['path'] === 'string'
        ? resolve(pkg, reference['path'])
        : '',
    )
    .map((path) =>
      path.endsWith('.json') ? path : join(path, 'tsconfig.json'),
    )
    .filter((path) => path.startsWith(pkg + sep) && existsSync(path));
}

function compileErrors(tsc: string, program: string): CompileError[] {
  const cwd = dirname(program);
  // A tsc that could not start has no stdout, which @types/node leaves out.
  const result: { stdout?: string | null } = spawnSync(
    tsc,
    [
      '--noEmit',
      '--composite',
      'false',
      '--incremental',
      'false',
      '--pretty',
      'false',
      '-p',
      program,
    ],
    {
      cwd,
      encoding: 'utf8',
      timeout: 50_000,
    },
  );
  const errors: CompileError[] = [];
  for (const line of (result.stdout ?? '').split('\n')) {
    const match = DIAGNOSTIC.exec(line);
    if (!match) continue;
    // Every group of DIAGNOSTIC takes part in a match, so no default is used.
    const [, file = '', lineNumber = '', column = '', code = '', message = ''] =
      match;
    errors.push({
      file: isAbsolute(file) ? file : resolve(cwd, file),
      line: lineNumber,
      column,
      code,
      message,
    });
  }
  return errors;
}

function refusal(
  root: string,
  files: string[],
  errors: CompileError[],
): string {
  const shown = errors
    .slice(0, SHOWN_ERRORS)
    .map(
      (error) =>
        `- ${relative(root, error.file)}:${error.line}:${error.column} ${error.code} ${error.message}`,
    );
  if (errors.length > SHOWN_ERRORS)
    shown.push(`- and ${errors.length - SHOWN_ERRORS} more`);
  const yours = files.map((file) => relative(root, file)).join(' ');
  return [
    `Files you wrote in ${root} do not compile. This repo is a shared checkout (its .claude/settings.json sets ${MARKER}): other sessions build from these files, so your draft breaks their runs.`,
    ...shown,
    'Before you stop, make these files compile. If the work cannot compile yet, move it out of the repo: save it as a patch file outside the repo (for example `git diff -- <file>` for a tracked file, a copy for a new file), take it back out of the checkout, and apply it when it compiles; then commit it at once.',
    `Your uncommitted TypeScript files here: ${yours}`,
  ].join('\n');
}

async function check(input: HookInput): Promise<string | undefined> {
  const session = sessionOf(input);
  if (!session) return undefined;
  const byRoot = new Map<string, string[]>();
  const cwd = input.cwd ?? process.cwd();
  for (const file of await writtenFiles(session, cwd)) {
    const root = repoRoot(file);
    if (root !== undefined)
      byRoot.set(root, [...(byRoot.get(root) ?? []), file]);
  }
  const reasons: string[] = [];
  for (const [root, files] of byRoot) {
    if (!isSharedCheckout(root)) continue;
    const own = uncommitted(root, files);
    if (own.size === 0) continue;
    const runs = new Map<string, string>();
    for (const file of own) {
      const tsconfig = nearest(dirname(file), root, 'tsconfig.json');
      if (tsconfig === undefined) continue;
      const tsc = nearest(
        dirname(tsconfig),
        root,
        join('node_modules', '.bin', 'tsc'),
      );
      if (tsc === undefined) continue;
      for (const program of programs(tsconfig)) runs.set(program, tsc);
    }
    const errors = new Map<string, CompileError>();
    for (const [program, tsc] of runs) {
      for (const error of compileErrors(tsc, program)) {
        if (own.has(error.file))
          errors.set(
            `${error.file}:${error.line}:${error.column}:${error.code}`,
            error,
          );
      }
    }
    if (errors.size > 0)
      reasons.push(refusal(root, [...own], [...errors.values()]));
  }
  return reasons.length > 0 ? reasons.join('\n\n') : undefined;
}

try {
  const reason = await check(await readInput());
  if (reason !== undefined)
    process.stdout.write(JSON.stringify({ decision: 'block', reason }));
} catch (error) {
  // Fail open: a broken guard must not trap an agent in its stop.
  process.stderr.write(
    `compile-guard: ${Error.isError(error) ? (error.stack ?? error.message) : String(error)}\n`,
  );
}
