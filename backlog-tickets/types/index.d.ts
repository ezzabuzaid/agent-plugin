/**
 * One condition of a ticket, as `agent-backlog show <id> --json` prints it: the fields the views
 * read of `Condition` in agent-backlog's `src/domain/condition.ts`.
 */
export type Condition = { state: 'met' | 'not-met' | 'unknown' } & (
  | { kind: 'blocked-by'; blockingItemId: number }
  | { kind: 'published'; packageName: string; range: string }
  | { kind: 'clean'; repositoryName: string; glob: string }
  | { kind: 'until'; text: string }
  | { kind: 'decision'; question: string }
);

/** The fields of a ticket the views show. */
export type Ticket = {
  id: number;
  title: string;
  description: string;
  kind: string;
  workType: string;
  status: string;
  readiness: string;
  repositoryName: string;
  conditions: Condition[];
};

/** Where a clicked ticket opens, chosen with /ticket-view. */
export type View = 'pane' | 'full' | 'inline' | 'band';

/** The clicked ticket: in which view, from which reply block (the inline card's anchor), and its load. */
export type Shown = { id: string; view: View; reply: string } & (
  | { state: 'loading' }
  | { state: 'loaded'; ticket: Ticket }
  | { state: 'failed'; reason: string }
);

declare module 'claude-code' {
  interface PluginState {
    'backlog-tickets': { shown: Shaped<Shown | null> };
  }
}
