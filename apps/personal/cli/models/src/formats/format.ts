import type { FormatName } from '../report.ts';

export interface Format {
  name: FormatName;
  /** The extensions that make a file a candidate at any size. */
  extensions: readonly string[];
  /** `head` is the first 16 bytes (fewer for a shorter file, none for a bundle folder); `name` is the alias when there is one. */
  sniff(head: Uint8Array, name: string): boolean;
}

/** Whether `head` holds `expected` at `offset`; a string is compared as Latin-1 bytes. */
export function holds(
  head: Uint8Array,
  offset: number,
  expected: string | readonly number[],
): boolean {
  const bytes =
    typeof expected === 'string'
      ? Array.from(expected, (character) => character.charCodeAt(0))
      : expected;
  return (
    head.length >= offset + bytes.length &&
    bytes.every((byte, index) => head[offset + index] === byte)
  );
}

export const zipMagic = 'PK\u0003\u0004';
