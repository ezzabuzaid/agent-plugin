// The command-line flags and the environment variables of Node, from the surface snapshot.
import { isRecord } from './tree.mjs';

const PREFIX = 'cli:';
const VALUES = [undefined, true, 'optional', 'unknown'];

/**
 * How a flag takes a value: `true`, as `=value` or the next word; `'optional'`, as `=value` only;
 * `'unknown'`, `node --help` does not list it; absent, not at all.
 *
 * @typedef {true | 'optional' | 'unknown'} FlagValue
 */

/**
 * Each spelling that the snapshot has for a flag, its aliases included, and the names of the
 * variables. An entry of another shape is refused by its id.
 *
 * @param {{ apis: Record<string, unknown> }} surface
 * @returns {{ flags: Map<string, { id: string, value?: FlagValue }>, variables: Set<string> }}
 */
export function readNodeNames({ apis }) {
  const flags = new Map();
  const variables = new Set();
  for (const [id, entry] of Object.entries(apis)) {
    if (!id.startsWith(PREFIX)) continue;
    const name = id.slice(PREFIX.length);
    const refuse = (what) => new TypeError(`the surface entry ${id} ${what}`);
    if (!isRecord(entry)) throw refuse('is not an object');
    const { kind, value, aliases = [] } = entry;
    if (kind === 'env') {
      variables.add(name);
      continue;
    }
    if (kind !== 'flag')
      throw refuse(`has the kind ${JSON.stringify(kind)}, not flag or env`);
    if (!VALUES.includes(value))
      throw refuse(
        `has the value ${JSON.stringify(value)}, not true, "optional" or "unknown"`,
      );
    if (
      !Array.isArray(aliases) ||
      !aliases.every((alias) => typeof alias === 'string')
    )
      throw refuse('has aliases that are not a list of strings');
    for (const spelling of [name, ...aliases])
      flags.set(spelling, { id, ...(value !== undefined && { value }) });
  }
  return { flags, variables };
}
