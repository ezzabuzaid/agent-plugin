/**
 * domain.ts — core value objects for the memory corpus.
 *
 * `@deepagents/trajectory` reads and validates each memory file (`ClaudeCodeMemory`); a file
 * that does not parse is a `Diagnostic` of its folder, never a `Memory`. `Memory` adds the
 * curation knowledge on top: the filename prefix, drift, and the embedding text. Fields are
 * declared explicitly (NOT via constructor parameter properties — those crash Node's
 * strip-only TS loader), and the package record is held behind a `#private` field.
 */
import { basename } from 'node:path';

import type {
  ClaudeCodeMemory,
  ClaudeCodeMemoryType,
  Diagnostic,
} from '@deepagents/trajectory';

export const KNOWN_TYPES = [
  'user',
  'feedback',
  'project',
  'reference',
] as const satisfies readonly ClaudeCodeMemoryType[];
export type MemType = ClaudeCodeMemoryType;
export const isType = (s: string): s is MemType =>
  KNOWN_TYPES.some((type) => type === s);

export interface MemoryInit {
  project: string;
  projectLabel: string;
  record: ClaudeCodeMemory;
}

export class Memory {
  readonly file: string;
  readonly project: string;
  readonly projectLabel: string;
  readonly #record: ClaudeCodeMemory;

  constructor(init: MemoryInit) {
    this.file = basename(init.record.path);
    this.project = init.project;
    this.projectLabel = init.projectLabel;
    this.#record = init.record;
  }

  get path(): string {
    return this.#record.path;
  }
  get name(): string {
    return this.#record.name;
  }
  get description(): string {
    return this.#record.description;
  }
  /** Type declared in the frontmatter (the source of truth). */
  get type(): MemType {
    return this.#record.type;
  }
  get body(): string {
    return this.#record.body;
  }
  /** `metadata` (nested `metadata.type`, the current template) or `flat` (top-level `type`). */
  get layout(): 'metadata' | 'flat' {
    return this.#record.layout;
  }
  /** The file's mtime. */
  get mtimeMs(): number {
    return this.#record.changed.getTime();
  }

  /** Type inferred from the filename prefix (e.g. `feedback_foo.md`). */
  get prefixType(): MemType | null {
    const i = this.file.indexOf('_');
    const seg = i === -1 ? '' : this.file.slice(0, i);
    return isType(seg) ? seg : null;
  }

  /** Filename prefix disagrees with the declared type. */
  get isDrift(): boolean {
    return this.prefixType !== null && this.prefixType !== this.type;
  }

  /** Canonical text for embedding / lexical indexing. */
  text(): string {
    return [`[${this.type}]`, this.name, this.description, this.body]
      .filter(Boolean)
      .join('\n')
      .trim();
  }
}

export interface ProjectInit {
  id: string;
  label: string;
  dir: string;
  hasIndex: boolean;
  memories: Memory[];
  diagnostics: readonly Diagnostic[];
}

export class Project {
  readonly id: string;
  readonly label: string;
  readonly dir: string;
  readonly hasIndex: boolean;
  readonly memories: Memory[];
  /** Files of the memory folder that do not parse as a memory. */
  readonly diagnostics: readonly Diagnostic[];

  constructor(init: ProjectInit) {
    this.id = init.id;
    this.label = init.label;
    this.dir = init.dir;
    this.hasIndex = init.hasIndex;
    this.memories = init.memories;
    this.diagnostics = init.diagnostics;
  }
}
