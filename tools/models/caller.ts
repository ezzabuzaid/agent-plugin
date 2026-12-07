import { ErrGroup } from '@zukhruf/async';

import { knownHosts, pickHosts } from './hosts.ts';
import type { FleetReport } from './report.ts';
import { type HostResult, bundleProbe, probeHost } from './run-host.ts';
import { table } from './table.ts';

function fleetOf(results: readonly HostResult[]): FleetReport {
  const report: FleetReport = { hosts: [], models: [], problems: [] };
  for (const result of results) {
    if (result.kind === 'unreachable') {
      report.problems.push({
        kind: 'host-unreachable',
        host: result.host,
        error: result.error,
      });
      continue;
    }
    const { host } = result;
    const { platform, walk, models, problems } = result.report;
    report.hosts.push({ host, platform, walk });
    report.models.push(...models.map((model) => ({ ...model, host })));
    report.problems.push(...problems.map((problem) => ({ ...problem, host })));
  }
  const order = results.map(({ host }) => host);
  report.models.sort(
    (a, b) =>
      order.indexOf(a.host) - order.indexOf(b.host) || b.bytes - a.bytes,
  );
  return report;
}

/**
 * Probes this machine and each host of `rex hosts`, or those `names` picks, at once, and prints one report.
 * Returns the exit code: 1 when rex gives no host list or for a name no host has, 2 when a host gave no report or a folder blocked the walk, else 0.
 */
export async function caller(
  names: readonly string[],
  json: boolean,
): Promise<number> {
  const known = await knownHosts();
  if (known.kind === 'rex-failed') {
    process.stderr.write(`models: ${known.message}\n`);
    return 1;
  }
  const { hosts } = known;
  const { picked, unknown } = pickHosts(hosts, names);
  if (unknown.length > 0) {
    process.stderr.write(
      `models: no host is named ${unknown.join(', ')}; hosts: ${hosts.map(({ label }) => label).join(', ')}\n`,
    );
    return 1;
  }
  const bundle = await bundleProbe();
  const results = await ErrGroup.map(
    picked,
    { limit: Infinity, signal: undefined },
    (host) => probeHost(host, bundle),
  );
  const report = fleetOf(results);
  if (json) {
    process.stdout.write(`${JSON.stringify(report, undefined, 2)}\n`);
  } else {
    const homes = new Map(
      results.flatMap((result) =>
        result.kind === 'answered' ? [[result.host, result.home]] : [],
      ),
    );
    process.stdout.write(table(report, homes));
  }
  const partial = report.problems.some(
    ({ kind }) => kind === 'host-unreachable' || kind === 'folder-blocked',
  );
  return partial ? 2 : 0;
}
