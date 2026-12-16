import { YAMLError, parse } from 'yaml';

const block = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

export type Frontmatter =
  | { kind: 'missing' }
  | { kind: 'invalid'; error: string }
  | { kind: 'parsed'; fields: Record<string, unknown> };

/**
 * Reads the YAML block between the `---` lines that open a SKILL.md, as
 * Claude Code and the Agent Skills spec read it.
 */
export function frontmatter(text: string): Frontmatter {
  const yaml = block.exec(text)?.[1];
  if (yaml === undefined) return { kind: 'missing' };
  try {
    const fields: unknown = parse(yaml);
    return isMapping(fields)
      ? { kind: 'parsed', fields }
      : { kind: 'invalid', error: 'the block is not a YAML mapping' };
  } catch (error) {
    if (error instanceof YAMLError) {
      return { kind: 'invalid', error: error.message };
    }
    throw error;
  }
}

function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
