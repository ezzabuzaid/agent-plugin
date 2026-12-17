import { dirname } from 'node:path';
import { styleText } from 'node:util';

import type { FleetReport, HostProblem, Model } from './report.ts';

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
  const [first, ...rest] = model.files.map(({ path }) => path);
  if (first === undefined) return none;
  if (rest.length === 0) return first;
  let common = dirname(first);
  while (
    common !== dirname(common) &&
    !rest.every((path) => path.startsWith(`${common}/`))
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

function served(model: Model): string {
  if (model.servedBy.length === 0) return none;
  return model.servedBy
    .map(({ origin, status }) => `:${new URL(origin).port} ${status}`)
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

function problemLines(
  problems: readonly HostProblem[],
  homes: ReadonlyMap<string, string>,
): string[][] {
  const unreadable = new Map<
    string,
    { host: string; code: string; count: number }
  >();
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
      case 'entry-without-file': {
        const { entry } = problem;
        lines.push([
          problem.host,
          `${entry.server} :${new URL(entry.origin).port} ${entry.name} (${entry.status}): no model file`,
        ]);
        break;
      }
      case 'folder-unreadable': {
        const key = `${problem.host}\0${problem.code}`;
        const group = unreadable.get(key) ?? {
          host: problem.host,
          code: problem.code,
          count: 0,
        };
        group.count += 1;
        unreadable.set(key, group);
        break;
      }
    }
  }
  for (const { host, code, count } of unreadable.values()) {
    lines.push([
      host,
      count === 1
        ? `1 folder unreadable (${code}), --json lists it`
        : `${count} folders unreadable (${code}), --json lists them`,
    ]);
  }
  return lines;
}

/** The models of every host as a table, then one line per problem; `homes` maps each host to its home folder. */
export function table(
  report: FleetReport,
  homes: ReadonlyMap<string, string>,
): string {
  const header = ['HOST', 'OWNER', 'MODEL', 'FORMAT', 'SIZE', 'SERVED', 'PATH'];
  const rows = report.models.map((model) => [
    model.host,
    model.owner ?? none,
    model.id,
    model.format,
    humanBytes(model.bytes),
    served(model),
    shortened(location(model), homes.get(model.host)),
  ]);
  const [head = '', ...body] = columns([header, ...rows], new Set([4]));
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
