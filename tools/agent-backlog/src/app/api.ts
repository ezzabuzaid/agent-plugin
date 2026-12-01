import type { RepositorySummary } from '../domain/backlog-item.ts';
import type { ItemWithReadiness } from '../domain/condition.ts';

export interface BacklogResponse {
  items: ItemWithReadiness[];
  repositories: RepositorySummary[];
  databasePath: string;
}

export async function fetchBacklog(): Promise<BacklogResponse> {
  const response = await fetch('/api/backlog');

  if (!response.ok) {
    throw new Error(`Could not load the backlog (${response.status}).`);
  }

  return response.json();
}
