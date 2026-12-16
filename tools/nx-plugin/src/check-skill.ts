#!/usr/bin/env node
// The `skill:check` target of each skill project: run in the skill folder,
// with `--portable` for a skill that must work in a clean room, and one
// `--nested <folder>` for each project below the skill, whose files are not
// the skill's.
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';

import { frontmatter } from './frontmatter.ts';

// A portable skill works with no CLAUDE.md, memory or local files (Ezz
// 2026-12-04, #7252; the microsandbox eval in study
// research/reviewer-improvements-2026-12.md). Naming CLAUDE.md as a concept
// is fine; pointing at a local path is not.
const local: readonly { pattern: RegExp; what: string }[] = [
  { pattern: /~\/\.claude\b/, what: 'a ~/.claude path' },
  { pattern: /\/Users\/[^/\s]+/, what: 'a home folder' },
  { pattern: /\$HOME\b|\$\{HOME\}/, what: 'a $HOME path' },
  { pattern: /\bagent-backlog\b/, what: 'the agent-backlog command' },
];

const { values } = parseArgs({
  options: {
    portable: { type: 'boolean' },
    nested: { type: 'string', multiple: true },
  },
});
const folder = basename(process.cwd());

const problems = [
  ...metadataProblems(await readFile('SKILL.md', 'utf8')),
  ...(values.portable ? await localPaths() : []),
];

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}

function metadataProblems(text: string): string[] {
  const read = frontmatter(text);
  if (read.kind === 'missing') {
    return [
      'SKILL.md: no frontmatter: open the file with a --- block that holds name and description.',
    ];
  }
  if (read.kind === 'invalid') {
    return [`SKILL.md: the frontmatter is not valid YAML: ${read.error}`];
  }
  const { name, description } = read.fields;
  const problems: string[] = [];
  if (typeof name !== 'string' || name.length === 0) {
    problems.push('SKILL.md: the frontmatter has no name.');
  } else if (name !== folder) {
    problems.push(
      `SKILL.md: name "${name}" differs from the folder name "${folder}"; the Agent Skills spec requires them equal.`,
    );
  }
  if (typeof description !== 'string' || description.trim().length === 0) {
    problems.push('SKILL.md: the frontmatter has no description.');
  }
  return problems;
}

async function localPaths(): Promise<string[]> {
  const files = execFileSync(
    'git',
    [
      'ls-files',
      '-z',
      '--cached',
      '--others',
      '--exclude-standard',
      '--',
      '.',
      ...(values.nested ?? []).map((folder) => `:(exclude,literal)${folder}`),
    ],
    { encoding: 'utf8' },
  )
    .split('\0')
    .filter((file) => file.length > 0);
  const found: string[] = [];
  for (const file of files) {
    const text = await readText(file);
    for (const [index, line] of (text ?? '').split('\n').entries()) {
      const hit = local.find(({ pattern }) => pattern.test(line));
      if (hit)
        found.push(`  ${file}:${index + 1}: ${hit.what}: ${line.trim()}`);
    }
  }
  return found.length === 0
    ? []
    : [
        'A portable skill must work with no CLAUDE.md, memory or local files, so it names no local path:',
        ...found,
        'State the rule or example in the skill itself.',
      ];
}

// A file that git still lists but the work tree deleted holds no path.
async function readText(file: string) {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (Error.isError(error) && 'code' in error && error.code === 'ENOENT')
      return undefined;
    throw error;
  }
}
