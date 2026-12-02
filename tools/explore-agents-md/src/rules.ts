import { readFile, readdir, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { isUnreadable } from './unreadable.ts';

export type RuleScope = 'global' | 'project';
export type RuleType = 'root' | 'rules' | 'agents' | 'skill';

export interface Rule {
  kind: 'rule';
  id: string;
  scope: RuleScope;
  ruleType: RuleType;
  absolutePath: string;
  displayLabel: string;
  preview: string[];
  source: string;
  sourceType: 'rule';
  rootDir: string;
}

// Up to three non-blank lines, each cut at 80 characters.
async function readPreview(path: string): Promise<string[]> {
  const content = await readFile(path, 'utf8');
  return content
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .slice(0, 3)
    .map((line) => (line.length > 80 ? `${line.slice(0, 77)}...` : line));
}

async function ruleAt(
  absolutePath: string,
  scope: RuleScope,
  ruleType: RuleType,
  displayLabel: string,
): Promise<Rule | undefined> {
  try {
    if (!(await stat(absolutePath)).isFile()) return undefined;
    return {
      kind: 'rule',
      id: absolutePath,
      scope,
      ruleType,
      absolutePath,
      displayLabel,
      preview: await readPreview(absolutePath),
      source: scope === 'global' ? 'Global' : 'Project',
      sourceType: 'rule',
      rootDir: dirname(absolutePath),
    };
  } catch (error) {
    if (isUnreadable(error)) return undefined;
    throw error;
  }
}

async function entriesOf(dir: string) {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (isUnreadable(error)) return [];
    throw error;
  }
}

/**
 * The instructions Claude Code loads: ~/.claude's CLAUDE.md and rules/*.md,
 * and cwd's CLAUDE.md, AGENTS.md, .claude/rules/*.md and
 * .claude/skills/<name>/SKILL.md.
 */
export async function indexRules(home: string, cwd: string): Promise<Rule[]> {
  const globalDir = join(home, '.claude');
  const candidates: Promise<Rule | undefined>[] = [
    ruleAt(join(globalDir, 'CLAUDE.md'), 'global', 'root', 'CLAUDE.md'),
  ];
  for (const entry of await entriesOf(join(globalDir, 'rules'))) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    candidates.push(
      ruleAt(
        join(globalDir, 'rules', entry.name),
        'global',
        'rules',
        `rules/${entry.name}`,
      ),
    );
  }
  candidates.push(
    ruleAt(join(cwd, 'CLAUDE.md'), 'project', 'root', 'CLAUDE.md'),
    ruleAt(join(cwd, 'AGENTS.md'), 'project', 'agents', 'AGENTS.md'),
  );
  for (const entry of await entriesOf(join(cwd, '.claude', 'rules'))) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    candidates.push(
      ruleAt(
        join(cwd, '.claude', 'rules', entry.name),
        'project',
        'rules',
        `.claude/rules/${entry.name}`,
      ),
    );
  }
  for (const entry of await entriesOf(join(cwd, '.claude', 'skills'))) {
    if (!entry.isDirectory()) continue;
    candidates.push(
      ruleAt(
        join(cwd, '.claude', 'skills', entry.name, 'SKILL.md'),
        'project',
        'skill',
        `.claude/skills/${entry.name}/SKILL.md`,
      ),
    );
  }

  const rules = await Promise.all(candidates);
  return rules.filter((rule) => rule !== undefined);
}
