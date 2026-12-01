import type { ItemWithReadiness } from './condition.ts';

/** The commands that write an item; each write by a session records one. */
export const ITEM_ACTIONS = [
  'add',
  'update',
  'wait',
  'met',
  'ask',
  'decide',
  'done',
  'reopen',
  'remove',
] as const;

export type ItemAction = (typeof ITEM_ACTIONS)[number];

/** A write of an item that a Claude Code session makes. */
export interface SessionWrite {
  session: string;
  action: ItemAction;
}

/** A write of an item by one session, at the time of the database clock. */
export interface ItemEvent {
  action: ItemAction;
  atMs: number;
}

/** An item that a session wrote, with the session's writes, oldest first. */
export type SessionItem = ItemWithReadiness & { sessionEvents: ItemEvent[] };

export function isItemAction(value: unknown): value is ItemAction {
  return ITEM_ACTIONS.some((action) => action === value);
}
