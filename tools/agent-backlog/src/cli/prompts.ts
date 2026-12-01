import * as clack from '@clack/prompts';

import {
  BACKLOG_KINDS,
  type BacklogKind,
  type BacklogStatus,
  WORK_TYPES,
  type WorkType,
  isBacklogKind,
  isBacklogStatus,
  isWorkType,
} from '../domain/backlog-item.ts';
import { type CliCommand, isCliCommand } from './arguments.ts';

export class CliCancelledError extends Error {
  constructor() {
    super('Cancelled.');
    this.name = 'CliCancelledError';
  }
}

export async function resolveCommand(value?: string): Promise<CliCommand> {
  if (value !== undefined) {
    if (!isCliCommand(value)) {
      throw new Error(`Unknown command "${value}". Run agent-backlog --help.`);
    }
    return value;
  }

  requireInteractive('A command is required. Run agent-backlog --help.');
  const command = await clack.select<CliCommand>({
    message: 'What would you like to do?',
    options: [
      { value: 'add', label: 'Add an item' },
      { value: 'doctor', label: 'Check the installation' },
      { value: 'explore', label: 'Explore all repositories' },
      { value: 'list', label: 'List the backlog' },
      { value: 'repos', label: 'List repositories' },
      { value: 'show', label: 'Show an item' },
      { value: 'stats', label: 'Show work distribution stats' },
      { value: 'update', label: 'Update an item' },
      { value: 'done', label: 'Mark an item done' },
      { value: 'reopen', label: 'Reopen an item' },
      { value: 'remove', label: 'Remove an item' },
      { value: 'ready', label: 'List the items that are ready' },
      { value: 'wait', label: 'Add a condition to an item' },
      { value: 'ask', label: 'Ask the user a question about an item' },
      { value: 'decide', label: 'Answer a question' },
      { value: 'met', label: 'Mark an until condition met' },
      { value: 'decisions', label: 'List the questions for the user' },
    ],
  });

  return unwrapPrompt(command);
}

export async function resolveTitle(value?: string): Promise<string> {
  if (value?.trim()) return value.trim();

  requireInteractive('A title is required.');
  const title = await clack.text({
    message: 'Title',
    placeholder: 'Describe the backlog item',
    validate: (input) => (input?.trim() ? undefined : 'A title is required.'),
  });

  return unwrapPrompt(title).trim();
}

export async function resolveKind(value?: string): Promise<BacklogKind> {
  if (value !== undefined) {
    if (!isBacklogKind(value)) {
      throw new Error(
        `Unknown kind "${value}". Valid kinds: ${BACKLOG_KINDS.join(', ')}.`,
      );
    }
    return value;
  }

  requireInteractive(
    'A kind is required. Use --kind feature|defect|risk|debt.',
  );
  const kind = await clack.select<BacklogKind>({
    message: 'Kind',
    options: [
      {
        value: 'feature',
        label: 'Feature',
        hint: 'New capability or value',
      },
      {
        value: 'defect',
        label: 'Defect',
        hint: 'Existing behavior is incorrect',
      },
      {
        value: 'risk',
        label: 'Risk',
        hint: 'Security, reliability, or recurring-failure exposure',
      },
      {
        value: 'debt',
        label: 'Debt',
        hint: 'Friction that slows future work',
      },
    ],
  });

  return unwrapPrompt(kind);
}

export async function resolveWorkType(value?: string): Promise<WorkType> {
  if (value !== undefined) {
    if (!isWorkType(value)) {
      throw new Error(
        `Unknown work type "${value}". Valid work types: ${WORK_TYPES.join(', ')}.`,
      );
    }
    return value;
  }

  requireInteractive(
    'A work type is required. Use --work-type business|internal|change|unplanned.',
  );
  const workType = await clack.select<WorkType>({
    message: 'Work type',
    options: [
      {
        value: 'business',
        label: 'Business',
        hint: 'Creates direct customer or business value',
      },
      {
        value: 'internal',
        label: 'Internal',
        hint: 'Improves our own capability or tooling',
      },
      {
        value: 'change',
        label: 'Change',
        hint: 'Scheduled modification to existing behavior',
      },
      {
        value: 'unplanned',
        label: 'Unplanned',
        hint: 'Interrupt or incident — arrived outside planning',
      },
    ],
  });

  return unwrapPrompt(workType);
}

export function resolveOptionalWorkType(value?: string): WorkType | undefined {
  if (value === undefined) return undefined;
  if (!isWorkType(value)) {
    throw new Error(
      `Unknown work type "${value}". Valid work types: ${WORK_TYPES.join(', ')}.`,
    );
  }
  return value;
}

export function resolveOptionalKind(value?: string): BacklogKind | undefined {
  if (value === undefined) return undefined;
  if (!isBacklogKind(value)) {
    throw new Error(
      `Unknown kind "${value}". Valid kinds: ${BACKLOG_KINDS.join(', ')}.`,
    );
  }
  return value;
}

export function resolveOptionalStatus(
  value?: string,
): BacklogStatus | undefined {
  if (value === undefined) return undefined;
  if (!isBacklogStatus(value)) {
    throw new Error(`Unknown status "${value}". Valid statuses: open, done.`);
  }
  return value;
}

export function resolveId(value?: string): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error('A positive backlog item ID is required.');
  }
  return id;
}

/** Free text that the tool keeps exactly as given: a question, an answer, a note. */
export async function resolveText(
  value: string | undefined,
  label: string,
): Promise<string> {
  if (value?.trim()) return value;

  requireInteractive(`${label} is required.`);
  const text = await clack.text({
    message: label,
    validate: (input) => (input?.trim() ? undefined : `${label} is required.`),
  });

  return unwrapPrompt(text);
}

export async function confirmRemoval(title: string): Promise<boolean> {
  requireInteractive('Removal requires --yes in non-interactive mode.');
  const confirmed = await clack.confirm({
    message: `Remove "${title}"?`,
    active: 'Remove',
    inactive: 'Keep',
    initialValue: false,
  });

  return unwrapPrompt(confirmed);
}

export function requireInteractive(message: string): void {
  if (!process.stdin.isTTY) {
    throw new Error(message);
  }
}

function unwrapPrompt<Value>(value: Value | typeof clack.CANCEL_SYMBOL): Value {
  if (clack.isCancel(value)) {
    throw new CliCancelledError();
  }
  return value;
}
