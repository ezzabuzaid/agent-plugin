import * as clack from '@clack/prompts';
import { formatDistanceToNowStrict } from 'date-fns';

import {
  type BacklogItem,
  type BacklogStats,
  type RepositorySummary,
  STATS_WINDOW_DAYS,
} from '../domain/backlog-item.ts';
import type {
  Condition,
  ConditionCheck,
  ConditionState,
  ItemWithReadiness,
  OpenDecision,
  Readiness,
  ReadyEntry,
} from '../domain/condition.ts';
import type { DoctorReport } from '../domain/doctor-report.ts';
import type { SessionItem } from '../domain/item-event.ts';

const BAR_CELL_COUNT = 10;
const BAR_FILLED_CELL = '█';
const BAR_EMPTY_CELL = '░';
const PERCENT_WIDTH = 4;

export function printItem(item: BacklogItem, json: boolean): void {
  if (json) {
    printJson(item);
    return;
  }

  clack.note(formatItem(item), `#${item.id} · ${item.kind} · ${item.workType}`);
}

export function printItemWithConditions(
  item: BacklogItem,
  readiness: Readiness,
  conditions: Condition[],
  json: boolean,
): void {
  if (json) {
    printJson({ ...item, readiness, conditions });
    return;
  }

  const lines = [formatItem(item)];
  if (conditions.length > 0) {
    lines.push('', 'Conditions', ...conditions.map(formatCondition));
  }
  clack.note(
    lines.join('\n'),
    `#${item.id} · ${item.kind} · ${item.workType} · ${readiness}`,
  );
}

export function printReady(entries: ReadyEntry[], json: boolean): void {
  if (json) {
    printJson(entries);
    return;
  }

  const ready = entries.filter((entry) => entry.readiness === 'ready');
  const unknown = entries.filter((entry) => entry.readiness === 'unknown');
  if (ready.length === 0 && unknown.length === 0) {
    clack.log.info('No item is ready.');
    return;
  }

  if (ready.length > 0) {
    clack.log.step(`Ready (${ready.length})`);
    for (const entry of ready) {
      clack.log.message(
        `#${entry.id}  ${entry.title}${entry.newlyReady ? '  · new' : ''}\n    ${entry.repositoryName} · ${entry.kind} · ${entry.workType} · ${formatAge(entry.updatedAtMs)}`,
      );
    }
  }

  if (unknown.length > 0) {
    clack.log.step(`Unknown (${unknown.length})`);
    for (const entry of unknown) {
      clack.log.message(
        [
          `#${entry.id}  ${entry.title}`,
          ...entry.unknownConditions.map(formatCondition),
        ].join('\n'),
      );
    }
  }
}

export function printDecisions(decisions: OpenDecision[], json: boolean): void {
  if (json) {
    printJson(decisions);
    return;
  }

  if (decisions.length === 0) {
    clack.log.info('No question waits for an answer.');
    return;
  }

  for (const decision of decisions) {
    clack.log.message(
      `#${decision.itemId}  ${decision.question}\n    ${decision.itemTitle}\n    ${decision.repositoryName} · asked ${formatAge(decision.createdAtMs)}`,
    );
  }
}

export function printItems(items: ItemWithReadiness[], json: boolean): void {
  if (json) {
    printJson(items);
    return;
  }

  if (items.length === 0) {
    clack.log.info('No backlog items found.');
    return;
  }

  for (const item of items) {
    clack.log.message(
      `#${item.id}  ${item.title}\n    ${item.repositoryName} · ${item.kind} · ${item.workType} · ${item.readiness} · ${formatAge(item.updatedAtMs)}`,
    );
  }
}

export function printSessionItems(items: SessionItem[], json: boolean): void {
  if (json) {
    printJson(items);
    return;
  }

  if (items.length === 0) {
    clack.log.info('The session wrote no backlog item.');
    return;
  }

  for (const item of items) {
    clack.log.message(
      `#${item.id}  ${item.title}\n    ${item.repositoryName} · ${item.kind} · ${item.workType} · ${item.readiness} · ${item.sessionEvents.map((event) => event.action).join(', ')}`,
    );
  }
}

export function printStats(stats: BacklogStats, json: boolean): void {
  if (json) {
    printJson(stats);
    return;
  }

  clack.note(formatStats(stats), 'Work distribution');
}

export function printRepositories(
  repositories: RepositorySummary[],
  json: boolean,
): void {
  if (json) {
    printJson(repositories);
    return;
  }

  if (repositories.length === 0) {
    clack.log.info('No repositories have registered a backlog yet.');
    return;
  }

  for (const repository of repositories) {
    clack.log.message(
      `${repository.name}\n    #${repository.id} · ${repository.openCount} open · ${repository.doneCount} done`,
    );
  }
}

export function printDoctorReport(report: DoctorReport, json: boolean): void {
  if (json) {
    printJson(report);
    return;
  }

  for (const check of report.checks) {
    const message = `${check.label}: ${check.detail}`;
    if (check.status === 'pass') clack.log.success(message);
    if (check.status === 'warn') clack.log.warn(message);
    if (check.status === 'fail') clack.log.error(message);
  }
}

export function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function formatStats(stats: BacklogStats): string {
  const lines = [
    'Open by work type',
    formatDistribution(stats.openByWorkType, stats.openTotal),
    '',
    'Open by kind',
    formatDistribution(stats.openByKind, stats.openTotal),
    '',
    `Completed last ${STATS_WINDOW_DAYS} days`,
  ];

  if (stats.doneSinceTotal === 0) {
    lines.push('  No items completed in this window.');
  } else {
    const unplannedCount = stats.doneSinceByWorkType.unplanned;
    const unplannedShare = Math.round(
      (unplannedCount / stats.doneSinceTotal) * 100,
    );
    lines.push(
      `  Unplanned share: ${unplannedShare}% (${unplannedCount} of ${stats.doneSinceTotal})`,
      formatDistribution(stats.doneSinceByWorkType, stats.doneSinceTotal),
    );
  }

  return lines.join('\n');
}

function formatDistribution(
  counts: Record<string, number>,
  total: number,
): string {
  const entries = Object.entries(counts).sort(
    ([, first], [, second]) => second - first,
  );
  const labelWidth = Math.max(...entries.map(([label]) => label.length));
  const countWidth = Math.max(
    ...entries.map(([, count]) => String(count).length),
  );

  return entries
    .map(([label, count]) => {
      const share = total === 0 ? 0 : count / total;
      const filled = Math.round(share * BAR_CELL_COUNT);
      const bar =
        BAR_FILLED_CELL.repeat(filled) +
        BAR_EMPTY_CELL.repeat(BAR_CELL_COUNT - filled);
      const percent = `${Math.round(share * 100)}%`.padStart(PERCENT_WIDTH);
      return `  ${label.padEnd(labelWidth)}  ${String(count).padStart(countWidth)}  ${bar} ${percent}`;
    })
    .join('\n');
}

function formatItem(item: BacklogItem): string {
  const lines = [
    item.title,
    '',
    `${item.repositoryName} · ${item.kind} · ${item.workType} · ${item.status}`,
    `Updated ${formatAge(item.updatedAtMs)}`,
  ];

  if (item.description) lines.push('', item.description);
  if (item.source) lines.push('', `Source: ${item.source}`);

  return lines.join('\n');
}

const STATE_LABELS: Record<ConditionState, string> = {
  met: 'met',
  'not-met': 'not met',
  unknown: 'unknown',
};

function formatCondition(condition: Condition): string {
  return `  [${STATE_LABELS[condition.state]}] ${describeCondition(condition)}`;
}

function describeCondition(condition: Condition): string {
  switch (condition.kind) {
    case 'blocked-by':
      return `blocked by #${condition.blockingItemId}`;
    case 'published':
      return `published ${condition.packageName}@${condition.range}${formatCheck(condition.check)}`;
    case 'clean':
      return `clean ${condition.repositoryName}:${condition.glob}${formatCheck(condition.check)}`;
    case 'until':
      return `until #${condition.id} "${condition.text}"${condition.met ? ` · met ${formatAge(condition.met.metAtMs)}: ${condition.met.note}` : ''}`;
    case 'decision':
      return `decision "${condition.question}"${condition.answer ? ` · answered ${formatAge(condition.answer.answeredAtMs)}: ${condition.answer.text}` : ''}`;
  }
}

function formatCheck(check: ConditionCheck | null): string {
  return check
    ? ` · checked ${formatAge(check.checkedAtMs)}: ${check.detail}`
    : ' · not checked yet';
}

function formatAge(value: number): string {
  return formatDistanceToNowStrict(new Date(value), { addSuffix: true });
}
