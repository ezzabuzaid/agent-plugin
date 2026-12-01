import type { BacklogItem } from './backlog-item.ts';

export type ConditionState = 'met' | 'not-met' | 'unknown';

/** The readiness of an item; a done item no longer waits on anything. */
export type Readiness = 'ready' | 'waiting' | 'unknown' | 'done';

export interface ConditionCheck {
  state: ConditionState;
  detail: string;
  checkedAtMs: number;
}

interface StoredConditionBase {
  id: number;
  itemId: number;
  createdAtMs: number;
}

export interface BlockedByCondition extends StoredConditionBase {
  kind: 'blocked-by';
  blockingItemId: number;
  blockingItemDone: boolean;
}

export interface PublishedCondition extends StoredConditionBase {
  kind: 'published';
  packageName: string;
  range: string;
  check: ConditionCheck | null;
}

export interface CleanCondition extends StoredConditionBase {
  kind: 'clean';
  repositoryId: number;
  repositoryName: string;
  gitCommonDirectory: string;
  glob: string;
  check: ConditionCheck | null;
}

export interface UntilCondition extends StoredConditionBase {
  kind: 'until';
  text: string;
  met: { note: string; metAtMs: number } | null;
}

export interface DecisionCondition extends StoredConditionBase {
  kind: 'decision';
  question: string;
  answer: { text: string; answeredAtMs: number } | null;
}

export type StoredCondition =
  | BlockedByCondition
  | PublishedCondition
  | CleanCondition
  | UntilCondition
  | DecisionCondition;

export type CheckedCondition = PublishedCondition | CleanCondition;

export type Condition = StoredCondition & { state: ConditionState };

export type ConditionInput =
  | { kind: 'blocked-by'; blockingItemId: number }
  | { kind: 'published'; packageName: string; range: string }
  | { kind: 'clean'; repositoryId: number; glob: string }
  | { kind: 'until'; text: string }
  | { kind: 'decision'; question: string };

export type ItemWithReadiness = BacklogItem & { readiness: Readiness };

/** An item that `ready` lists: ready, or held only by unknown conditions. */
export type ReadyEntry =
  | (BacklogItem & { readiness: 'ready'; newlyReady: boolean })
  | (BacklogItem & { readiness: 'unknown'; unknownConditions: Condition[] });

export interface OpenDecision {
  conditionId: number;
  itemId: number;
  itemTitle: string;
  repositoryName: string;
  question: string;
  createdAtMs: number;
}

export function readinessOf(
  item: BacklogItem,
  conditions: readonly Condition[],
): Readiness {
  if (item.status === 'done') return 'done';
  if (conditions.some((condition) => condition.state === 'not-met')) {
    return 'waiting';
  }
  if (conditions.some((condition) => condition.state === 'unknown')) {
    return 'unknown';
  }
  return 'ready';
}
