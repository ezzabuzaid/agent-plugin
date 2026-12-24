#!/usr/bin/env node
// The `marketplace:check` target of a folder with a
// `.claude-plugin/marketplace.json`, run in that folder. Claude Code fills in
// `${CLAUDE_PLUGIN_ROOT}` in a plugin's hooks/hooks.json and agents, and
// `${CLAUDE_SKILL_DIR}` in a SKILL.md, with the folder it copied the plugin
// or skill to; a path below either that the plugin does not ship fails only
// when a session runs it. For each plugin whose source is a folder of this
// repository, the check fails on each such path, by the files the plugin ships
// from git: those git tracks or would track, so an ignored build output does
// not count.
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';

import { localPlugins } from './marketplace.ts';

const variable =
  /\$(?:\{(CLAUDE_PLUGIN_ROOT|CLAUDE_SKILL_DIR)\}|(CLAUDE_PLUGIN_ROOT|CLAUDE_SKILL_DIR))((?:\/[\w.@+-]+)+)/g;

const problems: string[] = [];
for (const folder of localPlugins(
  await readFile('.claude-plugin/marketplace.json', 'utf8'),
)) {
  problems.push(...(await pluginProblems(normalize(folder))));
}

if (problems.length > 0) {
  console.error(
    [
      'A path that Claude Code fills in must name a file or folder its plugin ships (tracked by git, not ignored):',
      ...problems.map((problem) => `  ${problem}`),
    ].join('\n'),
  );
  process.exitCode = 1;
}

async function pluginProblems(folder: string): Promise<string[]> {
  const listed = (...args: string[]) =>
    execFileSync('git', ['ls-files', '-z', ...args, '--', '.'], {
      cwd: folder,
      encoding: 'utf8',
    })
      .split('\0')
      .filter((file) => file.length > 0);
  const deleted = new Set(listed('--deleted'));
  const shipped = listed('--cached', '--others', '--exclude-standard').filter(
    (file) => !deleted.has(file),
  );
  const ships = (target: string) =>
    shipped.some((file) => file === target || file.startsWith(`${target}/`));
  const sources = shipped.filter(
    (file) =>
      file === 'hooks/hooks.json' ||
      /^agents\/[^/]+\.md$/.test(file) ||
      /^skills\/(?:.+\/)?SKILL\.md$/.test(file),
  );

  const found: string[] = [];
  for (const file of sources.toSorted()) {
    const text = await readFile(join(folder, file), 'utf8');
    for (const [index, line] of text.split('\n').entries()) {
      for (const match of line.matchAll(variable)) {
        const name = [match[1], match[2]].includes('CLAUDE_SKILL_DIR')
          ? 'CLAUDE_SKILL_DIR'
          : 'CLAUDE_PLUGIN_ROOT';
        // A path at the end of a sentence keeps its full stop out.
        const path = (match[3] ?? '').replace(/\.+$/, '');
        const where = `${join(folder, file)}:${index + 1}: $\{${name}}${path}`;
        if (name === 'CLAUDE_SKILL_DIR' && !file.endsWith('SKILL.md')) {
          found.push(`${where}: only a SKILL.md gets CLAUDE_SKILL_DIR.`);
          continue;
        }
        const base = name === 'CLAUDE_SKILL_DIR' ? dirname(file) : '.';
        const target = normalize(join(base, path.slice(1)));
        if (!ships(target)) {
          found.push(`${where}: ${folder} ships no ${target}.`);
        }
      }
    }
  }
  return found;
}
