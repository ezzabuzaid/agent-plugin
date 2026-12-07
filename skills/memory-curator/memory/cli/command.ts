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
    /** The SQLite file of recall's index. */
    index: string;
    transformers: string;
  };
}

export interface MemoryCommand {
  register(cli: CAC, ctx: CommandContext): void;
}

/** Options shared by every command (registered globally on the cac program). */
export interface GlobalCliOptions {
  project?: string;
  type?: string;
  stale?: string | number;
  print?: boolean;
}

export function parseType(t: string | undefined): MemType | undefined {
  if (t === undefined) return undefined;
  if (!isType(t))
    throw new Error(
      `--type must be one of ${KNOWN_TYPES.join('|')}, got "${t}"`,
    );
  return t;
}
