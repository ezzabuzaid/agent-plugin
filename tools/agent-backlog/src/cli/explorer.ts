import * as clack from '@clack/prompts';

import type { BacklogRepository } from '../database/backlog-repository.ts';
import type { BacklogItem } from '../domain/backlog-item.ts';
import { printItem } from './presentation.ts';
import { requireInteractive } from './prompts.ts';

const EXIT_ID = 0;

export async function exploreBacklog(
  repository: BacklogRepository,
  matching: () => Promise<BacklogItem[]>,
): Promise<void> {
  requireInteractive('The explore command requires an interactive terminal.');

  while (true) {
    const items = await matching();
    if (items.length === 0) {
      clack.log.info('No backlog items match these filters.');
      return;
    }

    const selectedId = await selectItem(items);
    if (selectedId === null || selectedId === EXIT_ID) return;

    const item = repository.get(selectedId);
    printItem(item, false);

    const action = await selectAction(item);
    if (action === 'exit' || action === null) return;
    if (action === 'toggle') {
      repository.setStatus(item.id, item.status === 'open' ? 'done' : 'open');
    }
  }
}

async function selectItem(items: BacklogItem[]): Promise<number | null> {
  const selected = await clack.autocomplete<number>({
    message: 'Search all agent backlogs',
    placeholder: 'Type a title, repository, kind, or source',
    maxItems: 12,
    options: [
      ...items.map((item) => ({
        value: item.id,
        label: `#${item.id} ${item.title}`,
        hint: `${item.repositoryName} · ${item.kind} · ${item.workType} · ${item.status}`,
      })),
      { value: EXIT_ID, label: 'Exit explorer' },
    ],
  });

  return clack.isCancel(selected) ? null : selected;
}

async function selectAction(
  item: BacklogItem,
): Promise<'back' | 'exit' | 'toggle' | null> {
  const action = await clack.select<'back' | 'exit' | 'toggle'>({
    message: 'What next?',
    options: [
      { value: 'back', label: 'Back to all items' },
      {
        value: 'toggle',
        label: item.status === 'open' ? 'Mark done' : 'Reopen',
      },
      { value: 'exit', label: 'Exit explorer' },
    ],
  });

  return clack.isCancel(action) ? null : action;
}
