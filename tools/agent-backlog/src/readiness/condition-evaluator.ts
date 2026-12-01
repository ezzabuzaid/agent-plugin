import type { ConditionRepository } from '../database/condition-repository.ts';
import type {
  CheckedCondition,
  Condition,
  ConditionCheck,
  StoredCondition,
} from '../domain/condition.ts';
import { GitWorkingTree } from './git-working-tree.ts';
import { type CheckResult, NpmRegistry } from './npm-registry.ts';

// A version on npm stays published, so a met published check is final. A
// release can land any minute after a not-met answer, and a network call per
// condition on each `ready` is the cost that the paper asks to avoid.
const PUBLISHED_RECHECK_MS = 10 * 60_000;
// Another session can commit or touch files at any moment, and git status is
// local and fast, so a clean check is kept only long enough for the commands
// of one burst of work.
const CLEAN_RECHECK_MS = 60_000;

/**
 * Gives each condition its state. With `refresh`, it runs again each npm and
 * Git check that is older than its window and stores the result; without it,
 * it reads the last stored result, and a condition never checked is unknown.
 */
export class ConditionEvaluator {
  readonly #conditions: ConditionRepository;
  readonly #refresh: boolean;
  readonly #npm = new NpmRegistry();
  readonly #git = new GitWorkingTree();

  constructor(conditions: ConditionRepository, options: { refresh: boolean }) {
    this.#conditions = conditions;
    this.#refresh = options.refresh;
  }

  /** The conditions of the given items, or of every open item, by item id. */
  async evaluate(
    itemIds?: readonly number[],
  ): Promise<Map<number, Condition[]>> {
    const nowMs = this.#conditions.nowMs();
    const runs = new Map<string, Promise<CheckResult>>();
    const evaluated = await Promise.all(
      this.#conditions
        .list(itemIds)
        .map((condition) => this.#evaluate(condition, nowMs, runs)),
    );

    const byItem = new Map<number, Condition[]>();
    for (const condition of evaluated) {
      byItem.set(condition.itemId, [
        ...(byItem.get(condition.itemId) ?? []),
        condition,
      ]);
    }
    return byItem;
  }

  async #evaluate(
    condition: StoredCondition,
    nowMs: number,
    runs: Map<string, Promise<CheckResult>>,
  ): Promise<Condition> {
    switch (condition.kind) {
      case 'blocked-by':
        return {
          ...condition,
          state: condition.blockingItemDone ? 'met' : 'not-met',
        };
      case 'until':
        return { ...condition, state: condition.met ? 'met' : 'not-met' };
      case 'decision':
        return { ...condition, state: condition.answer ? 'met' : 'not-met' };
      case 'published':
      case 'clean': {
        const check = await this.#currentCheck(condition, nowMs, runs);
        return { ...condition, check, state: check?.state ?? 'unknown' };
      }
    }
  }

  async #currentCheck(
    condition: CheckedCondition,
    nowMs: number,
    runs: Map<string, Promise<CheckResult>>,
  ): Promise<ConditionCheck | null> {
    if (!this.#refresh || !isStale(condition, nowMs)) return condition.check;

    const key =
      condition.kind === 'published'
        ? `published ${condition.packageName}@${condition.range}`
        : `clean ${condition.gitCommonDirectory} ${condition.glob}`;
    const result =
      runs.get(key) ??
      (condition.kind === 'published'
        ? this.#npm.check(condition.packageName, condition.range)
        : this.#git.checkClean(condition.gitCommonDirectory, condition.glob));
    runs.set(key, result);
    return this.#conditions.saveCheck(condition, await result);
  }
}

function isStale(condition: CheckedCondition, nowMs: number): boolean {
  if (condition.check === null) return true;
  if (condition.kind === 'published' && condition.check.state === 'met') {
    return false;
  }
  const window =
    condition.kind === 'published' ? PUBLISHED_RECHECK_MS : CLEAN_RECHECK_MS;
  return nowMs - condition.check.checkedAtMs >= window;
}
