/**
 * freeze.ts — freezes the eval's data once: the memories, the BEIR corpus and the queries.
 *
 *   npx nx run memory-curator:eval-freeze
 *
 * The queries are what agents typed into `recall` in Claude Code sessions (the TREC way of
 * writing topics from a search log). Dropped, by rule: placeholders and shell variables; the
 * queries of the session that designs this eval (it must not write its own test); and repeats,
 * where two queries hold the same set of words.
 */
import { hash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

import {
  DATA,
  PROJECTS,
  type Query,
  type Split,
  corpusId,
  frozenMemories,
  paths,
} from './data.ts';

const SOURCE = join(homedir(), '.claude', 'projects');
// The session that designs this eval (agent-plugin #7435).
const DESIGNING_SESSIONS = new Set(['01149fe3-9a32-48cc-8c3b-a06c937802e7']);
const RECALL = /cli\.ts\s+recall\s+(?:--?[\w-]+(?:[ =]\S+)?\s+)*(["'])(.+?)\1/g;

/** The split of a query, fixed by a hash of its id so that no score can move it. */
export const splitFor = (id: string): Split =>
  Number.parseInt(hash('sha256', `split-1\t${id}`, 'hex').slice(0, 8), 16) %
    2 ===
  0
    ? 'dev'
    : 'test';

async function freezeMemories(): Promise<number> {
  await rm(join(DATA, 'store'), { recursive: true, force: true });
  for (const project of await readdir(SOURCE)) {
    const folder = join(SOURCE, project, 'memory');
    if (!existsSync(folder)) continue;
    await cp(folder, join(PROJECTS, project, 'memory'), {
      recursive: true,
      preserveTimestamps: true,
    });
  }
  const memories = await frozenMemories();
  const rows = memories.map((memory) => {
    const id = corpusId(memory);
    if (/\s/.test(id))
      throw new Error(
        `the memory ${id} has white space in its path, which a TREC run cannot hold`,
      );
    return JSON.stringify({ _id: id, title: memory.name, text: memory.text() });
  });
  await writeFile(paths.corpus, rows.join('\n') + '\n');
  return memories.length;
}

async function extractQueries(cutoff: Date): Promise<Query[]> {
  const found = new Map<
    string,
    { text: string; asked: number; project: string; first: string }
  >();
  for (const project of await readdir(SOURCE)) {
    const folder = join(SOURCE, project);
    let files: string[];
    try {
      files = (await readdir(folder)).filter((file) => file.endsWith('.jsonl'));
    } catch (error) {
      if (Error.isError(error) && 'code' in error && error.code === 'ENOTDIR')
        continue;
      throw error;
    }
    for (const file of files) {
      if (DESIGNING_SESSIONS.has(file.replace(/\.jsonl$/, ''))) continue;
      const reader = createInterface({
        input: createReadStream(join(folder, file)),
      });
      for await (const line of reader) {
        if (!line.includes('recall')) continue;
        let entry: unknown;
        try {
          entry = JSON.parse(line);
        } catch {
          continue;
        }
        if (
          typeof entry !== 'object' ||
          entry === null ||
          !('timestamp' in entry) ||
          !('message' in entry)
        )
          continue;
        const { timestamp, message } = entry;
        if (typeof timestamp !== 'string' || timestamp >= cutoff.toISOString())
          continue;
        const content =
          typeof message === 'object' &&
          message !== null &&
          'content' in message
            ? message.content
            : undefined;
        if (!Array.isArray(content)) continue;
        for (const part of content) {
          if (
            typeof part !== 'object' ||
            part === null ||
            !('type' in part) ||
            part.type !== 'tool_use'
          )
            continue;
          if (!('name' in part) || part.name !== 'Bash' || !('input' in part))
            continue;
          const command =
            typeof part.input === 'object' &&
            part.input !== null &&
            'command' in part.input
              ? part.input.command
              : undefined;
          if (typeof command !== 'string') continue;
          for (const match of command.matchAll(RECALL)) {
            const text = (match[2] ?? '').trim();
            if (text === '' || text.includes('$') || /^<[^>]+>$/.test(text))
              continue;
            const key = [...new Set(text.toLowerCase().split(/\s+/))]
              .sort()
              .join(' ');
            const seen = found.get(key);
            if (seen) {
              seen.asked++;
              if (timestamp < seen.first)
                Object.assign(seen, { first: timestamp, project });
            } else
              found.set(key, { text, asked: 1, project, first: timestamp });
          }
        }
      }
    }
  }
  return [...found.values()]
    .sort((a, b) => a.first.localeCompare(b.first))
    .map(({ text, asked, project, first }, index) => {
      const id = `q${String(index + 1).padStart(3, '0')}`;
      return {
        _id: id,
        text,
        metadata: {
          project: project.replace(/^-Users-[^-]+-/, ''),
          asked,
          first,
          split: splitFor(id),
        },
      };
    });
}

const cutoff = new Date();
await mkdir(DATA, { recursive: true });
const memories = await freezeMemories();
const queries = await extractQueries(cutoff);
await writeFile(
  paths.queries,
  queries.map((query) => JSON.stringify(query)).join('\n') + '\n',
);
await writeFile(
  paths.snapshot,
  JSON.stringify(
    { frozenAt: cutoff.toISOString(), memories, queries: queries.length },
    null,
    2,
  ) + '\n',
);
console.log(
  `${memories} memories and ${queries.length} queries frozen at ${cutoff.toISOString()} (dev ${queries.filter((q) => q.metadata.split === 'dev').length}, test ${queries.filter((q) => q.metadata.split === 'test').length})`,
);
