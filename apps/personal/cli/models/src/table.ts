import { dirname } from 'node:path';
import { styleText } from 'node:util';

import type { Model, Runs, Served } from '@zukhruf/model-discovery';

import type { FleetReport, HostProblem } from './report.ts';

const none = '—';

function humanBytes(bytes: number): string {
  const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/** The model's file, or the deepest folder that holds all its files. */
function location(model: Model): string {
  const [first, ...rest] = model.files;
  if (rest.length === 0) return first.path;
  let common = dirname(first.path);
  while (
    common !== dirname(common) &&
    !rest.every(({ path }) => path.startsWith(`${common}/`))
  ) {
    common = dirname(common);
  }
  return common;
}

function shortened(path: string, home: string | undefined): string {
  if (home === undefined || home === '' || home === '/') return path;
  if (path === home) return '~';
  return path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

/** The first name, which an owner gives when one does, and how many more the model has. */
function names(model: Model): string {
  const [first, ...rest] = model.names;
  return rest.length === 0 ? first.id : `${first.id} +${rest.length}`;
}

/** Each format of the model's files once, in file order: `gguf`, or `onnx` for a graph and its external data. */
function formats(model: Model): string {
  return [...new Set(model.files.map(({ format }) => format))].join('+');
}

function port(served: Served): string {
  return `:${new URL(served.origin).port}`;
}

function servedBy(model: Model): string {
  if (model.servedBy.length === 0) return none;
  return model.servedBy
    .map((served) => `${port(served)} ${served.status}`)
    .join(', ');
}

function columns(
  rows: readonly (readonly string[])[],
  right: ReadonlySet<number>,
) {
  const widths = rows[0]?.map((_, index) =>
    Math.max(...rows.map((row) => row[index]?.length ?? 0)),
  );
  return rows.map((row) =>
    row
      .map((cell, index) => {
        if (index === row.length - 1) return cell;
        const width = widths?.[index] ?? 0;
        return right.has(index) ? cell.padStart(width) : cell.padEnd(width);
      })
      .join('  '),
  );
}

/** What a served model's `runs` names, for the line that says no model has it. */
function runsTarget(runs: Runs, home: string | undefined): string {
  switch (runs.kind) {
    case 'file':
    case 'folder': {
      return shortened(runs.path, home);
    }
    case 'stored': {
      return `${runs.source} ${runs.id}`;
    }
    case 'unknown': {
      return 'a model it does not name';
    }
  }
}

/** Folders or files that refused their read, counted per host and reason: `--json` lists each. */
interface Refused {
  host: string;
  noun: 'folder' | 'file';
  reason: string;
  count: number;
}

function refusedLine({ noun, reason, count }: Refused): string {
  return count === 1
    ? `1 ${noun} ${reason}, --json lists it`
    : `${count} ${noun}s ${reason}, --json lists them`;
}

function problemLines(
  problems: readonly HostProblem[],
  homes: ReadonlyMap<string, string>,
): string[][] {
  const refused = new Map<string, Refused>();
  const count = (host: string, noun: Refused['noun'], reason: string) => {
    const key = `${host}\0${noun}\0${reason}`;
    const group = refused.get(key) ?? { host, noun, reason, count: 0 };
    group.count += 1;
    refused.set(key, group);
  };
  const lines: string[][] = [];
  for (const problem of problems) {
    const home = homes.get(problem.host);
    switch (problem.kind) {
      case 'host-unreachable': {
        lines.push([problem.host, `unreachable: ${problem.error}`]);
        break;
      }
      case 'folder-blocked': {
        lines.push([
          problem.host,
          `folder blocked for ${problem.seconds} s: ${shortened(problem.path, home)}`,
        ]);
        break;
      }
      case 'runs-unresolved': {
        const { served } = problem;
        lines.push([
          problem.host,
          `${served.source} ${port(served)} ${served.name} (${served.status}): runs ${runsTarget(served.runs, home)}, which no model has`,
        ]);
        break;
      }
      case 'server-unreachable': {
        lines.push([
          problem.host,
          `${problem.discoverer} ${problem.origin}: no answer (${problem.code})`,
        ]);
        break;
      }
      case 'gguf-unparsed': {
        lines.push([
          problem.host,
          `GGUF header unread: ${shortened(problem.path, home)}: ${problem.message}`,
        ]);
        break;
      }
      case 'spotlight-off': {
        lines.push([
          problem.host,
          `Spotlight does not index ${problem.volume}`,
        ]);
        break;
      }
      case 'folder-unreadable': {
        count(problem.host, 'folder', `unreadable (${problem.code})`);
        break;
      }
      case 'file-unreadable': {
        count(problem.host, 'file', `unreadable (${problem.code})`);
        break;
      }
      case 'folder-protected': {
        count(problem.host, 'folder', `protected by macOS: ${problem.remedy}`);
        break;
      }
    }
  }
  for (const group of refused.values()) {
    lines.push([group.host, refusedLine(group)]);
  }
  return lines;
}

/**
 * The models of every host as a table, each host's served models that run no model it names after its models, then
 * one line per problem; `homes` maps each host to its home folder.
 */
export function table(
  report: FleetReport,
  homes: ReadonlyMap<string, string>,
): string {
  const header = ['HOST', 'NAMES', 'FORMAT', 'SIZE', 'SERVED', 'PATH'];
  const rows = report.hosts.flatMap(({ host }) => [
    ...report.models
      .filter((model) => model.host === host)
      .map((model) => [
        host,
        names(model),
        formats(model),
        humanBytes(model.bytes),
        servedBy(model),
        shortened(location(model), homes.get(host)),
      ]),
    ...report.unattached
      .filter((served) => served.host === host)
      .map((served) => [
        host,
        served.name,
        none,
        none,
        `${port(served)} ${served.status}`,
        none,
      ]),
  ]);
  const [head = '', ...body] = columns([header, ...rows], new Set([3]));
  const out = [styleText('bold', head), ...body];
  const problems = problemLines(report.problems, homes);
  if (problems.length > 0) {
    out.push(
      '',
      styleText('bold', 'PROBLEMS'),
      ...columns(problems, new Set()),
    );
  }
  return `${out.join('\n')}\n`;
}
