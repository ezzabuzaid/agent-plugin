import { subDays } from 'date-fns';

import type { BacklogRepository } from '../database/backlog-repository.ts';
import {
  type BacklogFilters,
  type BacklogItem,
  STATS_WINDOW_DAYS,
  type UpdateBacklogItem,
} from '../domain/backlog-item.ts';
import {
  type Condition,
  type ConditionInput,
  type ReadyEntry,
  readinessOf,
} from '../domain/condition.ts';
import type { ItemAction, SessionWrite } from '../domain/item-event.ts';
import { ConditionEvaluator } from '../readiness/condition-evaluator.ts';
import { resolveCurrentGitRepository } from '../repository/current-git-repository.ts';
import type { CliArguments, CliCommand } from './arguments.ts';
import { runDoctor } from './doctor.ts';
import { exploreBacklog } from './explorer.ts';
import {
  printDecisions,
  printItem,
  printItemWithConditions,
  printItems,
  printReady,
  printRepositories,
  printSessionItems,
  printStats,
} from './presentation.ts';
import {
  confirmRemoval,
  resolveId,
  resolveKind,
  resolveOptionalKind,
  resolveOptionalStatus,
  resolveOptionalWorkType,
  resolveText,
  resolveTitle,
  resolveWorkType,
} from './prompts.ts';

interface CommandContext {
  arguments: CliArguments;
  command: CliCommand;
  directory: string;
  repository: BacklogRepository;
}

interface SessionContext extends CommandContext {
  /** The Claude Code session that runs the CLI; none outside Claude Code. */
  session: string | undefined;
}

const SIMILAR_LIMIT = 10;

export async function runCommand(
  commandContext: CommandContext,
): Promise<void> {
  const context: SessionContext = {
    ...commandContext,
    session: process.env.CLAUDE_CODE_SESSION_ID || undefined,
  };
  switch (context.command) {
    case 'add':
      await addItem(context);
      return;
    case 'doctor':
      if (
        !(await runDoctor(
          context.repository,
          context.arguments.values.json ?? false,
        ))
      ) {
        process.exitCode = 1;
      }
      return;
    case 'explore':
      await exploreItems(context);
      return;
    case 'list':
      await listItems(context);
      return;
    case 'repos':
      listRepositories(context);
      return;
    case 'show':
      await showItem(context, resolveId(context.arguments.operands[0]));
      return;
    case 'stats':
      showStats(context);
      return;
    case 'update':
      updateItem(context);
      return;
    case 'done':
      setItemStatus(context, 'done');
      return;
    case 'reopen':
      setItemStatus(context, 'reopen');
      return;
    case 'remove':
      await removeItem(context);
      return;
    case 'wait':
      await addConditions(context);
      return;
    case 'ask':
      await askQuestion(context);
      return;
    case 'decide':
      await recordDecision(context);
      return;
    case 'met':
      await markMet(context);
      return;
    case 'ready':
      await listReady(context);
      return;
    case 'decisions':
      listDecisions(context);
  }
}

/** The write as an event of the session that runs the CLI, if one does. */
function writtenBy(
  { session }: SessionContext,
  action: ItemAction,
): SessionWrite | undefined {
  return session === undefined ? undefined : { session, action };
}

async function addItem(context: SessionContext) {
  const { arguments: args, repository } = context;
  const title = await resolveTitle(args.operands[0] ?? args.values.title);
  const kind = await resolveKind(args.values.kind);
  const workType = await resolveWorkType(args.values.workType);
  const target = args.values.repo
    ? repository.getRepository(args.values.repo)
    : resolveCurrentGitRepository();
  const conditions = resolveConditions(args, repository);
  const item = repository.write(writtenBy(context, 'add'), () =>
    repository.create(
      target,
      {
        title,
        kind,
        workType,
        description: args.values.description,
        source: args.values.source,
      },
      conditions,
    ),
  );
  await showItem(context, item.id);
}

async function addConditions(context: SessionContext) {
  const { arguments: args, repository } = context;
  const id = resolveId(args.operands[0]);
  repository.get(id);
  const conditions = resolveConditions(args, repository);
  if (conditions.length === 0) {
    throw new Error(
      'Give a condition: --after <id>, --published <package@range>, --clean <repo:glob> or --until <text>.',
    );
  }
  repository.write(writtenBy(context, 'wait'), () => {
    repository.conditions.add(id, conditions);
    return { id };
  });
  await showItem(context, id);
}

async function askQuestion(context: SessionContext) {
  const { arguments: args, repository } = context;
  const id = resolveId(args.operands[0]);
  repository.get(id);
  const question = await resolveText(args.operands[1], 'A question');
  repository.write(writtenBy(context, 'ask'), () => {
    repository.conditions.add(id, [{ kind: 'decision', question }]);
    return { id };
  });
  await showItem(context, id);
}

async function recordDecision(context: SessionContext) {
  const { arguments: args, repository } = context;
  const id = resolveId(args.operands[0]);
  repository.get(id);
  const answer = await resolveText(args.operands[1], 'An answer');
  repository.write(writtenBy(context, 'decide'), () => {
    repository.conditions.answer(id, answer);
    return { id };
  });
  await showItem(context, id);
}

async function markMet(context: SessionContext) {
  const { arguments: args, repository } = context;
  const conditionId = resolveConditionId(args.operands[0]);
  const note = await resolveText(args.values.note, 'A note');
  const { id: itemId } = repository.write(writtenBy(context, 'met'), () => ({
    id: repository.conditions.markMet(conditionId, note),
  }));
  await showItem(context, itemId);
}

async function listReady({ arguments: args, repository }: CommandContext) {
  const items = repository.list({
    repositoryId: resolveRepositoryScope(args, repository),
    status: 'open',
  });
  const conditions = await evaluateConditions(
    repository,
    items.map((item) => item.id),
  );
  const evaluated = items.map((item) => {
    const itemConditions = conditions.get(item.id) ?? [];
    return {
      item,
      conditions: itemConditions,
      readiness: readinessOf(item, itemConditions),
    };
  });
  const newlyReady = repository.conditions.markReady(
    items.map((item) => item.id),
    evaluated
      .filter((entry) => entry.readiness === 'ready')
      .map((entry) => entry.item.id),
  );
  const entries = evaluated.flatMap(
    ({ item, conditions: itemConditions, readiness }): ReadyEntry[] => {
      if (readiness === 'ready') {
        return [{ ...item, readiness, newlyReady: newlyReady.has(item.id) }];
      }
      if (readiness === 'unknown') {
        return [
          {
            ...item,
            readiness,
            unknownConditions: itemConditions.filter(
              (condition) => condition.state === 'unknown',
            ),
          },
        ];
      }
      return [];
    },
  );
  printReady(entries, args.values.json ?? false);
}

function listDecisions({ arguments: args, repository }: CommandContext) {
  printDecisions(
    repository.conditions.openDecisions(
      resolveRepositoryScope(args, repository),
    ),
    args.values.json ?? false,
  );
}

async function listItems(context: CommandContext) {
  const { arguments: args, repository } = context;
  if (args.values.session !== undefined) {
    await listSessionItems(context, args.values.session);
    return;
  }
  const items = await matchingItems(
    context,
    resolveFilters(args, repository),
  )();
  const conditions = await evaluateConditions(
    repository,
    items.filter((item) => item.status === 'open').map((item) => item.id),
  );
  printItems(
    items.map((item) => ({
      ...item,
      readiness: readinessOf(item, conditions.get(item.id) ?? []),
    })),
    args.values.json ?? false,
  );
}

/** The items that a session wrote, each with the session's writes to it. */
async function listSessionItems(
  { arguments: args, repository }: CommandContext,
  session: string,
) {
  if (!session.trim()) throw new Error('--session takes a session id.');
  if (args.values.search !== undefined || args.values.similar !== undefined) {
    throw new Error('Use either --session or a search, not both.');
  }
  const items = repository.listWrittenBy(
    session,
    resolveFilters(args, repository),
  );
  const conditions = await evaluateConditions(
    repository,
    items.filter((item) => item.status === 'open').map((item) => item.id),
  );
  const events = repository.eventsOf(
    session,
    items.map((item) => item.id),
  );
  printSessionItems(
    items.map((item) => ({
      ...item,
      readiness: readinessOf(item, conditions.get(item.id) ?? []),
      sessionEvents: events.get(item.id) ?? [],
    })),
    args.values.json ?? false,
  );
}

async function exploreItems(context: CommandContext) {
  const { arguments: args, repository } = context;
  await exploreBacklog(
    repository,
    matchingItems(context, resolveFilters(args, repository, true)),
  );
}

/**
 * The items that the filters and the words of --search or the text of
 * --similar select, best match first. Each call searches again, so it sees
 * every write before it.
 */
function matchingItems(
  context: CommandContext,
  filters: BacklogFilters,
): () => Promise<BacklogItem[]> {
  const { arguments: args, directory, repository } = context;
  const words = args.values.search?.trim();
  const similar = args.values.similar?.trim();
  if (words && similar) {
    throw new Error('Use either --search or --similar, not both.');
  }
  if (args.values.limit !== undefined && !similar) {
    throw new Error('--limit counts the items of --similar; give --similar.');
  }
  const limit = resolveLimit(args.values.limit);
  // The search modules load only when a search runs, so the other commands
  // pay nothing for them.
  const searchModules = async () => {
    const [{ BacklogSearch }, openRouter] = await Promise.all([
      import('../search/backlog-search.ts'),
      import('../search/openrouter-embedding-model.ts'),
    ]);
    const apiKey = await openRouter.openRouterApiKey(
      process.env,
      process.platform,
    );
    const search = new BacklogSearch({
      directory,
      repository,
      model: openRouter.openRouterEmbeddingModel(apiKey),
      clock: globalThis,
    });
    return { apiKey, openRouter, search };
  };

  if (words) {
    return async () => {
      const { search } = await searchModules();
      return repository.items(await search.keywords(words, filters));
    };
  }
  if (similar) {
    return async () => {
      const { apiKey, openRouter, search } = await searchModules();
      if (apiKey === undefined)
        throw new openRouter.OpenRouterKeyMissingError();
      const found = await search.similar(similar, filters, limit);
      if (found.found === 'by words') {
        const { warning } = found;
        process.stderr.write(
          `${warning.name} [${warning.code}]: ${warning.message}\n`,
        );
      }
      return repository.items(found.ids);
    };
  }
  return async () => repository.list(filters);
}

function resolveLimit(value?: string): number {
  if (value === undefined) return SIMILAR_LIMIT;
  const limit = Number(value);
  if (!Number.isSafeInteger(limit) || limit <= 0) {
    throw new Error(`--limit takes a positive whole number; got "${value}".`);
  }
  return limit;
}

function listRepositories({ arguments: args, repository }: CommandContext) {
  printRepositories(repository.listRepositories(), args.values.json ?? false);
}

async function showItem(
  { arguments: args, repository }: CommandContext,
  id: number,
) {
  const item = repository.get(id);
  const conditions = (await evaluateConditions(repository, [id])).get(id) ?? [];
  printItemWithConditions(
    item,
    readinessOf(item, conditions),
    conditions,
    args.values.json ?? false,
  );
}

function showStats({ arguments: args, repository }: CommandContext) {
  const sinceMs = subDays(new Date(), STATS_WINDOW_DAYS).getTime();
  const stats = repository.stats(
    resolveRepositoryScope(args, repository),
    sinceMs,
  );
  printStats(stats, args.values.json ?? false);
}

function updateItem(context: SessionContext) {
  const { arguments: args, repository } = context;
  const id = resolveId(args.operands[0]);
  const input: UpdateBacklogItem = {
    title: args.values.title,
    description: args.values.description,
    kind: resolveOptionalKind(args.values.kind),
    workType: resolveOptionalWorkType(args.values.workType),
    source: args.values.source,
  };
  const item = repository.write(writtenBy(context, 'update'), () =>
    repository.update(id, input),
  );
  printItem(item, args.values.json ?? false);
}

function setItemStatus(context: SessionContext, action: 'done' | 'reopen') {
  const { arguments: args, repository } = context;
  const id = resolveId(args.operands[0]);
  const item = repository.write(writtenBy(context, action), () =>
    repository.setStatus(id, action === 'done' ? 'done' : 'open'),
  );
  printItem(item, args.values.json ?? false);
}

async function removeItem(context: SessionContext) {
  const { arguments: args, repository } = context;
  const id = resolveId(args.operands[0]);
  const existing = repository.get(id);
  const confirmed = args.values.yes || (await confirmRemoval(existing.title));

  if (!confirmed) return;

  const item = repository.write(writtenBy(context, 'remove'), () =>
    repository.remove(id),
  );
  printItem(item, args.values.json ?? false);
}

function evaluateConditions(
  repository: BacklogRepository,
  itemIds: readonly number[],
): Promise<Map<number, Condition[]>> {
  return new ConditionEvaluator(repository.conditions, {
    refresh: true,
  }).evaluate(itemIds);
}

function resolveFilters(
  args: CliArguments,
  repository: BacklogRepository,
  allRepositoriesByDefault = false,
): BacklogFilters {
  return {
    kind: resolveOptionalKind(args.values.kind),
    workType: resolveOptionalWorkType(args.values.workType),
    repositoryId: resolveRepositoryScope(
      args,
      repository,
      allRepositoriesByDefault,
    ),
    status: resolveOptionalStatus(args.values.status),
  };
}

function resolveRepositoryScope(
  args: CliArguments,
  repository: BacklogRepository,
  allRepositoriesByDefault = false,
): number | undefined {
  if (args.values.allRepos && args.values.repo) {
    throw new Error('Use either --all-repos or --repo, not both.');
  }

  if (args.values.repo) {
    return repository.getRepository(args.values.repo).id;
  }

  if (!args.values.allRepos && !allRepositoriesByDefault) {
    return repository.registerRepository(resolveCurrentGitRepository()).id;
  }

  return undefined;
}

function resolveConditions(
  args: CliArguments,
  repository: BacklogRepository,
): ConditionInput[] {
  return [
    ...(args.values.after ?? []).map((value): ConditionInput => {
      const blockingItemId = resolveId(value.replace(/^#/, ''));
      repository.get(blockingItemId);
      return { kind: 'blocked-by', blockingItemId };
    }),
    ...(args.values.published ?? []).map((value): ConditionInput => {
      const separator = value.lastIndexOf('@');
      if (separator <= 0 || separator === value.length - 1) {
        throw new Error(
          `--published takes package@range, for example @zukhruf/docker@>=0.8.11; got "${value}".`,
        );
      }
      return {
        kind: 'published',
        packageName: value.slice(0, separator),
        range: value.slice(separator + 1),
      };
    }),
    ...(args.values.clean ?? []).map((value): ConditionInput => {
      const separator = value.indexOf(':');
      if (separator <= 0 || separator === value.length - 1) {
        throw new Error(
          `--clean takes repo:glob, for example deepagents:apps/docs/**; got "${value}".`,
        );
      }
      return {
        kind: 'clean',
        repositoryId: repository.getRepository(value.slice(0, separator)).id,
        glob: value.slice(separator + 1),
      };
    }),
    ...(args.values.until ?? []).map((value): ConditionInput => {
      if (!value.trim()) throw new Error('--until takes the text of an event.');
      return { kind: 'until', text: value };
    }),
  ];
}

function resolveConditionId(value?: string): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error('A positive condition ID is required.');
  }
  return id;
}
