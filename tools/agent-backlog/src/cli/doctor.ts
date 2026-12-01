import type { BacklogRepository } from '../database/backlog-repository.ts';
import { SCHEMA_VERSION } from '../database/schema.ts';
import type {
  CleanCondition,
  Condition,
  PublishedCondition,
} from '../domain/condition.ts';
import type { DoctorCheck, DoctorReport } from '../domain/doctor-report.ts';
import { ConditionEvaluator } from '../readiness/condition-evaluator.ts';
import { GitWorkingTree } from '../readiness/git-working-tree.ts';
import { NpmRegistry } from '../readiness/npm-registry.ts';
import {
  GitRepositoryRequiredError,
  resolveCurrentGitRepository,
} from '../repository/current-git-repository.ts';
import { printDoctorReport } from './presentation.ts';

const LONG_WAIT_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;

export async function runDoctor(
  repository: BacklogRepository,
  json: boolean,
): Promise<boolean> {
  const diagnostics = repository.diagnose();
  const checks: DoctorCheck[] = [
    {
      label: 'Storage',
      status: 'pass',
      detail: diagnostics.databasePath,
    },
    {
      label: 'Runtime',
      status: 'pass',
      detail: `Node ${process.versions.node}, SQLite ${diagnostics.sqliteVersion}`,
    },
    createSchemaCheck(diagnostics.schemaVersion),
    createIntegrityCheck(diagnostics.integrityMessages),
    createForeignKeyCheck(diagnostics.foreignKeyViolationCount),
    createRepositoryCheck(repository, diagnostics.schemaVersion),
    ...(diagnostics.schemaVersion === SCHEMA_VERSION
      ? await createConditionChecks(repository)
      : []),
  ];
  const report: DoctorReport = {
    checks,
    ok: checks.every((check) => check.status !== 'fail'),
  };

  printDoctorReport(report, json);
  return report.ok;
}

function createSchemaCheck(schemaVersion: number): DoctorCheck {
  if (schemaVersion === SCHEMA_VERSION) {
    return {
      label: 'Schema',
      status: 'pass',
      detail: `Version ${schemaVersion}`,
    };
  }

  return {
    label: 'Schema',
    status: 'fail',
    detail: `Expected version ${SCHEMA_VERSION}, found ${schemaVersion}`,
  };
}

function createIntegrityCheck(messages: string[]): DoctorCheck {
  const ok = messages.length === 1 && messages[0] === 'ok';
  return {
    label: 'Integrity',
    status: ok ? 'pass' : 'fail',
    detail: ok ? 'PRAGMA integrity_check passed' : messages.join('; '),
  };
}

function createForeignKeyCheck(violationCount: number): DoctorCheck {
  return {
    label: 'Foreign keys',
    status: violationCount === 0 ? 'pass' : 'fail',
    detail:
      violationCount === 0
        ? 'No violations'
        : `${violationCount} ${violationCount === 1 ? 'violation' : 'violations'}`,
  };
}

function createRepositoryCheck(
  repository: BacklogRepository,
  schemaVersion: number,
): DoctorCheck {
  if (schemaVersion !== SCHEMA_VERSION) {
    return {
      label: 'Repository',
      status: 'warn',
      detail: 'Skipped because the database schema is not current',
    };
  }

  try {
    const current = resolveCurrentGitRepository();
    const registered = repository.findRepositoryByGitCommonDirectory(
      current.gitCommonDirectory,
    );

    return registered
      ? {
          label: 'Repository',
          status: 'pass',
          detail: `${registered.name} (#${registered.id}) is registered`,
        }
      : {
          label: 'Repository',
          status: 'fail',
          detail: `${current.name} is not registered; run agent-backlog list`,
        };
  } catch (error) {
    if (error instanceof GitRepositoryRequiredError) {
      return {
        label: 'Repository',
        status: 'warn',
        detail: 'Skipped because the current directory is not a Git repository',
      };
    }
    throw error;
  }
}

/**
 * The doctor is read-only, so it reads the last stored npm and Git results
 * and runs its own checks without storing them.
 */
async function createConditionChecks(
  repository: BacklogRepository,
): Promise<DoctorCheck[]> {
  const conditions = [
    ...(
      await new ConditionEvaluator(repository.conditions, {
        refresh: false,
      }).evaluate()
    ).values(),
  ].flat();
  const nowMs = repository.conditions.nowMs();

  return [
    await createPublishedPackageCheck(
      conditions.filter(
        (condition): condition is Condition & PublishedCondition =>
          condition.kind === 'published',
      ),
    ),
    await createCleanRepositoryCheck(
      conditions.filter(
        (condition): condition is Condition & CleanCondition =>
          condition.kind === 'clean',
      ),
    ),
    createLongWaitCheck(conditions, nowMs),
    createTriggerProseCheck(
      repository.conditions.listTriggerProseWithoutConditions(),
    ),
  ];
}

async function createPublishedPackageCheck(
  conditions: PublishedCondition[],
): Promise<DoctorCheck> {
  const npm = new NpmRegistry();
  const packageNames = [
    ...new Set(conditions.map((condition) => condition.packageName)),
  ];
  const answers = await Promise.all(
    packageNames.map(async (packageName) => ({
      packageName,
      answer: await npm.exists(packageName),
    })),
  );
  const problems = answers.flatMap(({ packageName, answer }) => {
    if (answer.state === 'met') return [];
    const items = conditions
      .filter((condition) => condition.packageName === packageName)
      .map((condition) => `#${condition.itemId}`)
      .join(', ');
    return [`${answer.detail} (${items})`];
  });

  return problems.length === 0
    ? {
        label: 'Published conditions',
        status: 'pass',
        detail: `${packageNames.length} ${packageNames.length === 1 ? 'package is' : 'packages are'} on npm`,
      }
    : {
        label: 'Published conditions',
        status: 'warn',
        detail: problems.join('; '),
      };
}

async function createCleanRepositoryCheck(
  conditions: CleanCondition[],
): Promise<DoctorCheck> {
  const git = new GitWorkingTree();
  const answers = await Promise.all(
    conditions.map(async (condition) => ({
      condition,
      answer: await git.checkClean(
        condition.gitCommonDirectory,
        condition.glob,
      ),
    })),
  );
  const problems = answers
    .filter(({ answer }) => answer.state === 'unknown')
    .map(
      ({ condition, answer }) =>
        `#${condition.itemId} names ${condition.repositoryName}, whose checkout the tool cannot read: ${answer.detail}`,
    );

  return problems.length === 0
    ? {
        label: 'Clean conditions',
        status: 'pass',
        detail: `${conditions.length} ${conditions.length === 1 ? 'condition names a readable checkout' : 'conditions name readable checkouts'}`,
      }
    : {
        label: 'Clean conditions',
        status: 'warn',
        detail: problems.join('; '),
      };
}

function createLongWaitCheck(
  conditions: Condition[],
  nowMs: number,
): DoctorCheck {
  const waiting = conditions.filter(
    (condition) =>
      condition.state !== 'met' &&
      nowMs - condition.createdAtMs >= LONG_WAIT_DAYS * DAY_MS,
  );

  return waiting.length === 0
    ? {
        label: 'Long waits',
        status: 'pass',
        detail: `No condition is still not met after ${LONG_WAIT_DAYS} days`,
      }
    : {
        label: 'Long waits',
        status: 'warn',
        detail: `Not met after ${LONG_WAIT_DAYS} days: ${waiting.map((condition) => `#${condition.itemId} (${condition.kind})`).join(', ')}`,
      };
}

function createTriggerProseCheck(itemIds: number[]): DoctorCheck {
  return itemIds.length === 0
    ? {
        label: 'Trigger prose',
        status: 'pass',
        detail: 'Every open item that names a trigger has a condition',
      }
    : {
        label: 'Trigger prose',
        status: 'warn',
        detail: `${itemIds.length} open ${itemIds.length === 1 ? 'item says' : 'items say'} "Trigger:" but ${itemIds.length === 1 ? 'has' : 'have'} no condition: ${itemIds.map((id) => `#${id}`).join(', ')}`,
      };
}
