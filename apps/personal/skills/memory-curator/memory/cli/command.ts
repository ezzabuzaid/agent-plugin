/**
 * command.ts — the Command pattern contract.
 *
 * Each subcommand is a self-registering object: it knows how to wire itself onto the cac
 * program and execute. `CommandContext` carries shared dependencies (one store, the
 * cache paths) so commands don't each reconstruct them.
 */
import type { ClaudeCodeStore } from '@deepagents/trajectory';
import type { CAC } from 'cac';

import { KNOWN_TYPES, type MemType, isType } from '../domain.ts';

export interface CommandContext {
  store: ClaudeCodeStore;
  cache: {
    /** The folder of the SQLite files of recall's index. */
    index: string;
    /** The SQLite file of every vector that the model gave. */
    vectors: string;
    transformers: string;
  };
}

export interface MemoryCommand {
  register(cli: CAC, ctx: CommandContext): void;
}

/** What cac gives for an option: a number for a numeric value, 0 for an empty one, a list for a repeated option. */
export type OptionValue = string | number | readonly (string | number)[];

/** Options shared by every command (registered globally on the cac program). */
export interface GlobalCliOptions {
  project?: OptionValue;
  type?: OptionValue;
  stale?: OptionValue;
  print?: boolean;
}

/** The project filter of a report; cac reads an empty value as 0, and 0 filters nothing. */
export function parseProject(
  project: OptionValue | undefined,
): string | undefined {
  return project === undefined || project === 0 ? undefined : String(project);
}

export function parseType(t: OptionValue | undefined): MemType | undefined {
  if (t === undefined) return undefined;
  if (typeof t !== 'string' || !isType(t))
    throw new Error(
      `--type must be one of ${KNOWN_TYPES.join('|')}, got "${String(t)}"`,
    );
  return t;
}
