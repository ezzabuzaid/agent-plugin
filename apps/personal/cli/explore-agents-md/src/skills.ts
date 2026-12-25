import { lstat, readFile, readdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { isUnreadable } from './unreadable.ts';

export type SkillSourceType = 'user' | 'custom' | 'plugin' | 'project';

export interface Skill {
  kind: 'skill';
  name: string;
  description?: string;
  source: string;
  sourceType: SkillSourceType;
  path: string;
  rootDir: string;
  tools?: string;
  extra: Record<string, string>;
}

/**
 * The folders that hold skills: the user's and the plugins' under Claude
 * Code's config folder `claude`, ~/.agents and cwd's.
 */
export function skillSources(home: string, claude: string, cwd: string) {
  return [
    {
      label: 'User Skills',
      path: join(claude, 'skills'),
      type: 'user',
    },
    {
      label: 'Custom Skills',
      path: join(home, '.agents/skills'),
      type: 'custom',
    },
    {
      label: 'Plugin Skills',
      path: join(claude, 'plugins/cache'),
      type: 'plugin',
    },
    {
      label: 'Project Skills',
      path: join(cwd, '.claude/skills'),
      type: 'project',
    },
  ] as const satisfies readonly {
    label: string;
    path: string;
    type: SkillSourceType;
  }[];
}

/** The top-level `key: value` pairs of a Markdown file's YAML front matter. */
export function parseFrontmatter(content: string): Record<string, string> {
  const opening = /^---\s*\n/.exec(content)?.[0];
  if (opening === undefined) return {};
  const end = content.indexOf('\n---', opening.length);
  if (end === -1) return {};
  const fields: Record<string, string> = {};
  let currentKey = '';
  let currentValue = '';
  for (const line of content.slice(opening.length, end).split('\n')) {
    const pair = /^(\w[\w-]*):\s*((?:\S.*)?)$/.exec(line);
    if (pair) {
      if (currentKey) fields[currentKey] = currentValue.trim();
      currentKey = pair[1] ?? '';
      currentValue = (pair[2] ?? '').replaceAll(/^["']|["']$/g, '');
    } else if (currentKey) {
      currentValue += ` ${line.trim()}`;
    }
  }
  if (currentKey) fields[currentKey] = currentValue.trim();
  return fields;
}

// The front matter fields a Skill holds in fields of its own.
const OWN_FIELDS = new Set(['name', 'description', 'tools']);

async function findSkillFiles(dir: string): Promise<string[]> {
  const results: string[] = [];
  try {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.nx') continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...(await findSkillFiles(full)));
      } else if (entry.name === 'SKILL.md') {
        results.push(full);
      }
    }
  } catch (error) {
    if (!isUnreadable(error)) throw error;
  }
  return results;
}

async function topLevelSkillFiles(dir: string): Promise<string[]> {
  const results: string[] = [];
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch (error) {
    if (isUnreadable(error)) return results;
    throw error;
  }
  for (const entry of entries) {
    const candidate = join(dir, entry, 'SKILL.md');
    try {
      await lstat(candidate);
      results.push(candidate);
    } catch (error) {
      if (!isUnreadable(error)) throw error;
    }
  }
  return results;
}

/**
 * Every skill of the sources, once by name (the first source wins), sorted by
 * name. Plugin skills are found at any depth of the plugin cache; the others
 * one folder below their source.
 */
export async function indexSkills(
  home: string,
  claude: string,
  cwd: string,
): Promise<Skill[]> {
  const skills: Skill[] = [];
  const seen = new Set<string>();

  for (const source of skillSources(home, claude, cwd)) {
    const files =
      source.type === 'plugin'
        ? await findSkillFiles(source.path)
        : await topLevelSkillFiles(source.path);

    for (const file of files) {
      let content: string;
      try {
        content = await readFile(file, 'utf8');
      } catch (error) {
        if (isUnreadable(error)) continue;
        throw error;
      }
      const meta = parseFrontmatter(content);
      const name =
        meta['name'] === undefined || meta['name'] === ''
          ? basename(dirname(file))
          : meta['name'];
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const { description, tools } = meta;
      skills.push({
        kind: 'skill',
        name,
        ...(description === undefined || description === ''
          ? {}
          : { description }),
        source: source.label,
        sourceType: source.type,
        path: file,
        rootDir: dirname(file),
        ...(tools === undefined ? {} : { tools }),
        extra: Object.fromEntries(
          Object.entries(meta).filter(([field]) => !OWN_FIELDS.has(field)),
        ),
      });
    }
  }

  return skills.toSorted((a, b) => a.name.localeCompare(b.name));
}
