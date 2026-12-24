// coding:implementer's after-edit feedback (#7087; contract checks 2 and 3 in
// study research/implementer-agent-contract.md): each Edit or Write it saves
// is checked the way the shared checkout's peers will build it, and a failure
// comes back with the tool result. A pass says nothing.
import { spawn } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

import type {
  ClaudeHookInput,
  ReminderRule,
} from '@deepagents/experimental/coding-agent-reminders';
import stripJsonComments from 'strip-json-comments';

import { subagentSteps, toolArguments } from '../transcript.ts';
import { AGENT } from './checks.ts';

// Per check. Measured 2026-12-05: a project's typecheck under 1 s, nx
// sync:check 2-8 s (agent-plugin, zukhruf). No format check: the
// format-on-write hook (apps/coding/hooks/format-on-write) runs prettier --write on the
// same tool call, in parallel and in no fixed order, so a check here would
// race it and report a file that is formatted a moment later.
const BOUND_SECONDS = 20;
const SHOWN_LINES = 30;
const TYPESCRIPT_FILE = /\.(?:ts|tsx|mts|cts)$/;
const NX_FILES = new Set(['package.json', 'project.json']);
const SHOWN_OTHER_FILES = 5;
// A diagnostic of `tsc --pretty false`; the path is relative to the program's
// folder. Its continuation lines are indented.
const DIAGNOSTIC = /^(.+?)\(\d+,\d+\): error TS\d+: /;

type Outcome = { code: number | null; output: string; timedOut: boolean };

// The child runs in its own process group, so a timeout stops everything it
// started, and none of it keeps the hook's pipes open.
function run(command: string, args: string[], cwd: string): Promise<Outcome> {
  return new Promise((done, fail) => {
    const child = spawn(command, args, {
      cwd,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let timedOut = false;
    const collect = (chunk: string) => {
      output += chunk;
    };
    child.stdout.setEncoding('utf8').on('data', collect);
    child.stderr.setEncoding('utf8').on('data', collect);
    const timer = setTimeout(() => {
      timedOut = true;
      // A child that did not start has no pid; its 'error' event ends the run.
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch (error) {
        // ESRCH: the group already exited.
        if (errnoCode(error) !== 'ESRCH') throw error;
      }
    }, BOUND_SECONDS * 1000);
    child.once('error', (error) => {
      clearTimeout(timer);
      fail(error);
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      done({ code, output, timedOut });
    });
  });
}

const errnoCode = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error
    ? error.code
    : undefined;

async function exists(path: string) {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (errnoCode(error) === 'ENOENT' || errnoCode(error) === 'ENOTDIR')
      return false;
    throw error;
  }
}

// The nearest `name` from `from` up to the checkout root.
async function nearest(from: string, root: string, name: string) {
  for (let dir = from; ; dir = dirname(dir)) {
    if (await exists(join(dir, name))) return join(dir, name);
    if (dir === root || dirname(dir) === dir) return undefined;
  }
}

async function checkoutOf(file: string) {
  const outcome = await run(
    'git',
    ['rev-parse', '--show-toplevel'],
    dirname(file),
  );
  return outcome.code === 0 ? resolve(outcome.output.trim()) : undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

// tsconfig.json and package.json as TypeScript reads them: comments and
// trailing commas allowed. A missing or unparsable file reads as {}.
// Read the same way in apps/coding/hooks/compile-guard/compile-guard.ts programs().
async function readJson(path: string): Promise<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse(
      stripJsonComments(await readFile(path, 'utf8'), { trailingCommas: true }),
    );
    return isRecord(value) ? value : {};
  } catch (error) {
    if (errnoCode(error) === 'ENOENT' || error instanceof SyntaxError)
      return {};
    throw error;
  }
}

// A solution-style tsconfig.json (files: [], references) checks nothing
// itself; its references inside the package are the programs. Copied from
// apps/coding/hooks/compile-guard/compile-guard.ts programs() (docs/copied-code.md).
async function programs(tsconfig: string): Promise<string[]> {
  const pkg = dirname(tsconfig);
  const config = await readJson(tsconfig);
  const empty = (value: unknown) =>
    value === undefined || (Array.isArray(value) && value.length === 0);
  const solution =
    Array.isArray(config['files']) &&
    config['files'].length === 0 &&
    empty(config['include']);
  const references = config['references'];
  if (!solution || !Array.isArray(references)) return [tsconfig];
  const paths = references
    .map((reference: unknown) =>
      isRecord(reference) && typeof reference['path'] === 'string'
        ? resolve(pkg, reference['path'])
        : '',
    )
    .map((path) =>
      path.endsWith('.json') ? path : join(path, 'tsconfig.json'),
    )
    .filter((path) => path.startsWith(pkg + sep));
  const found = await Promise.all(paths.map(exists));
  return paths.filter((_, index) => found[index]);
}

// The repo's own compiler: tsgo when a package.json from the project up to the
// checkout root declares @typescript/native-preview, else tsc. The binary is
// the nearest node_modules/.bin one, as nx's run-commands puts it on PATH.
async function compilerOf(project: string, root: string) {
  let name = 'tsc';
  for (let dir = project; ; dir = dirname(dir)) {
    const pkg = await readJson(join(dir, 'package.json'));
    const declared = [pkg['dependencies'], pkg['devDependencies']].some(
      (deps) =>
        typeof deps === 'object' &&
        deps !== null &&
        '@typescript/native-preview' in deps,
    );
    if (declared) name = 'tsgo';
    if (declared || dir === root || dirname(dir) === dir) break;
  }
  return nearest(project, root, join('node_modules', '.bin', name));
}

type Kind = 'typecheck' | 'sync';
type Failure = { kind: Kind; check: string; outcome: Outcome; count?: string };
// Type errors in files the implementer has not edited: a caller its change
// broke, or another session's draft.
type Others = { count: number; files: string[] };
type Result = { failures: Failure[]; others: Others };

const NO_ISSUES: Result = { failures: [], others: { count: 0, files: [] } };

// Splits a program's diagnostics into those in the implementer's own files
// (and those with no file, such as a config error), kept as output lines, and
// those in other files.
function split(output: string, program: string, yours: Set<string>) {
  const own: string[] = [];
  const others: string[] = [];
  let mine = true;
  for (const line of output.trimEnd().split('\n')) {
    const match = DIAGNOSTIC.exec(line);
    if (match) {
      const path = resolve(dirname(program), match[1] ?? '');
      mine = yours.has(path);
      if (!mine) others.push(path);
    } else if (!/^\s/.test(line)) mine = true;
    if (mine) own.push(line);
  }
  return { own, others };
}

async function typecheck(
  file: string,
  root: string,
  yours: Set<string>,
): Promise<Result> {
  const tsconfig = await nearest(dirname(file), root, 'tsconfig.json');
  if (tsconfig === undefined) return NO_ISSUES;
  const compiler = await compilerOf(dirname(tsconfig), root);
  if (compiler === undefined) return NO_ISSUES;
  const results = await Promise.all(
    (await programs(tsconfig)).map(async (program) => {
      const check = `${basename(compiler)} --noEmit -p ${relative(root, program)}`;
      // No .tsbuildinfo is read or written: nx's typecheck owns those.
      const outcome = await run(
        compiler,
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
        dirname(program),
      );
      if (outcome.code === 0 || outcome.timedOut)
        return {
          failure: outcome.timedOut
            ? { kind: 'typecheck' as const, check, outcome }
            : undefined,
          others: [],
        };
      const { own, others } = split(outcome.output, program, yours);
      const errors = own.filter((line) => /error TS\d+:/.test(line)).length;
      return {
        failure:
          own.length === 0
            ? undefined
            : {
                kind: 'typecheck' as const,
                check,
                outcome: { ...outcome, output: own.join('\n') },
                count: `${errors} error${errors === 1 ? '' : 's'}`,
              },
        others,
      };
    }),
  );
  const others = results.flatMap((result) => result.others);
  return {
    failures: results.flatMap(({ failure }) => (failure ? [failure] : [])),
    others: {
      count: others.length,
      files: [...new Set(others.map((path) => relative(root, path)))],
    },
  };
}

// The edited file and every file the agent's Edit and Write calls named.
async function yoursOf(input: ClaudeHookInput, file: string) {
  const steps = (await subagentSteps(input)) ?? [];
  return new Set(
    [
      file,
      ...['Edit', 'Write'].flatMap((name) =>
        toolArguments(steps, name).map(({ file_path: path }) => path),
      ),
    ].flatMap((path) => (typeof path === 'string' ? [resolve(path)] : [])),
  );
}

async function syncCheck(file: string, root: string): Promise<Failure[]> {
  if (!NX_FILES.has(basename(file)) || !(await exists(join(root, 'nx.json'))))
    return [];
  const nx = join(root, 'node_modules', '.bin', 'nx');
  if (!(await exists(nx))) return [];
  const outcome = await run(nx, ['sync:check'], root);
  return outcome.code === 0 && !outcome.timedOut
    ? []
    : [{ kind: 'sync', check: 'nx sync:check', outcome }];
}

function describe({ check, outcome, count }: Failure): string {
  if (outcome.timedOut)
    return `\`${check}\` timed out after ${BOUND_SECONDS} s; its result is unknown. Run it yourself before you go on.`;
  const lines = outcome.output.trimEnd().split('\n');
  const shown = lines.slice(0, SHOWN_LINES);
  if (lines.length > SHOWN_LINES)
    shown.push(`… and ${lines.length - SHOWN_LINES} more lines`);
  return [
    `\`${check}\` failed (exit ${outcome.code ?? 'null'}${count === undefined ? '' : `, ${count}`}):`,
    ...shown,
  ].join('\n');
}

const ROUTE: Record<Kind, string> = {
  typecheck:
    'Fix the errors before your next step. A step that cannot compile yet goes to a patch in your scratch folder: `git diff -- <paths> > <scratch>/wip.patch` (a new file: `git diff --no-index /dev/null <new> >> <scratch>/wip.patch`, then remove it), `git show HEAD:<path> > <path>` for each of your files, and `git apply <scratch>/wip.patch` when it compiles.',
  sync: 'Never run `nx sync` yourself: name the out-of-sync files in Open, or make the change that brings them in sync if they are in your Touch only line.',
};

function othersBlock({ count, files }: Others): string {
  const shown = files.slice(0, SHOWN_OTHER_FILES).join(', ');
  const more =
    files.length > SHOWN_OTHER_FILES
      ? `, and ${files.length - SHOWN_OTHER_FILES} more files`
      : '';
  return `The project has ${count} type error${count === 1 ? '' : 's'} in files you did not edit (${shown}${more}). If your change caused them (a caller of what you changed), fix them as part of your step; if not, they are another session’s: do not touch them, and name them in your report’s Open.`;
}

const found = new WeakMap<
  ClaudeHookInput,
  { result: Result; tool: 'Edit' | 'Write'; file: string }
>();

export const implementerFeedback: ReminderRule[] = [
  {
    id: 'implementer-after-edit',
    target: 'tool-result',
    events: ['PostToolUse'],
    when: async (input: ClaudeHookInput) => {
      const file = input.tool_input?.['file_path'];
      const { agent_type: agent, tool_name: tool } = input;
      if (
        agent !== AGENT ||
        (tool !== 'Edit' && tool !== 'Write') ||
        typeof file !== 'string'
      )
        return false;
      const root = await checkoutOf(file);
      if (root === undefined) return false;
      const [types, sync] = await Promise.all([
        TYPESCRIPT_FILE.test(file)
          ? typecheck(file, root, await yoursOf(input, file))
          : NO_ISSUES,
        syncCheck(file, root),
      ]);
      const result = {
        failures: [...types.failures, ...sync],
        others: types.others,
      };
      found.set(input, { result, tool, file });
      return result.failures.length > 0 || result.others.count > 0;
    },
    message: (input) => {
      const edit = found.get(input);
      if (edit === undefined)
        throw new Error('message() runs only for an input its when() matched.');
      const { failures, others } = edit.result;
      const kinds = new Set(failures.map(({ kind }) => kind));
      const own =
        failures.length === 0
          ? []
          : [
              `Your ${edit.tool} of ${edit.file} left the checkout unsound for the sessions that build from it:`,
              ...failures.map(describe),
              ...[...kinds].map((kind) => ROUTE[kind]),
            ];
      return [...own, ...(others.count > 0 ? [othersBlock(others)] : [])].join(
        '\n\n',
      );
    },
  },
];
