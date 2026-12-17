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
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import {
  ClaudeCodeAdapter,
  ClaudeCodeStore,
  SessionReadError,
  type Trajectory,
  claudeCodeRoot,
} from '@deepagents/trajectory';

import {
  DATA,
  PROJECTS,
  type Query,
  type Split,
  corpusId,
  frozenMemories,
  paths,
} from './data.ts';

const source = new ClaudeCodeStore({
  root: claudeCodeRoot({ ...process.env, HOME: homedir() }),
});
// The session that designs this eval (agent-plugin #7435).
const DESIGNING_SESSIONS = new Set(['01149fe3-9a32-48cc-8c3b-a06c937802e7']);
const RECALL = /cli\.ts\s+recall\s+(?:--?[\w-]+(?:[ =]\S+)?\s+)*(["'])(.+?)\1/g;

/** The split of a query, fixed by a hash of its id so that no score can move it. */
export const splitFor = (id: string): Split => {
  const bucket = Number.parseInt(
    hash('sha256', `split-1\t${id}`, 'hex').slice(0, 8),
    16,
  );
  return bucket % 2 === 0 ? 'dev' : 'test';
};

async function freezeMemories(): Promise<{
  memories: number;
  corpus: string;
}> {
  await rm(join(DATA, 'store'), { recursive: true, force: true });
  for await (const { project, folder } of source.memoryFolders())
    await cp(folder.path, join(PROJECTS, project, 'memory'), {
      recursive: true,
      preserveTimestamps: true,
    });
  const memories = await frozenMemories();
  const rows = memories.map((memory) => {
    const id = corpusId(memory);
    if (/\s/.test(id))
      throw new Error(
        `the memory ${id} has white space in its path, which a TREC run cannot hold`,
      );
    return JSON.stringify({ _id: id, title: memory.name, text: memory.text() });
  });
  const corpus = rows.join('\n') + '\n';
  await writeFile(paths.corpus, corpus);
  return { memories: memories.length, corpus };
}

async function extractQueries(cutoff: Date): Promise<Query[]> {
  const found = new Map<
    string,
    { text: string; asked: number; project: string; first: string }
  >();
  const adapter = new ClaudeCodeAdapter();
  for await (const { session } of source.sessions({ since: new Date(0) })) {
    if (DESIGNING_SESSIONS.has(session.sessionId)) continue;
    const project = basename(dirname(session.transcriptPath));
    let trajectory: Trajectory;
    try {
      ({ trajectory } = await adapter.read(session, { subagents: false }));
    } catch (error) {
      // The package's one read error (its ADR 0009: a miner logs and skips); here, transcripts
      // with no step, such as a session closed before its first prompt.
      if (!(error instanceof SessionReadError)) throw error;
      console.warn(`skipped: ${error.message}`);
      continue;
    }
    for (const step of trajectory.steps) {
      if (step.source !== 'agent') continue;
      const { timestamp } = step;
      if (typeof timestamp !== 'string' || timestamp >= cutoff.toISOString())
        continue;
      for (const call of step.tool_calls ?? []) {
        const { command } = call.arguments;
        if (call.function_name !== 'Bash' || typeof command !== 'string')
          continue;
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
            // The earliest call's wording, so the text does not depend on the order sessions are read.
            if (timestamp < seen.first)
              Object.assign(seen, { text, first: timestamp, project });
          } else found.set(key, { text, asked: 1, project, first: timestamp });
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
const { memories, corpus } = await freezeMemories();
const queries = await extractQueries(cutoff);
await writeFile(
  paths.queries,
  queries.map((query) => JSON.stringify(query)).join('\n') + '\n',
);
await writeFile(
  paths.snapshot,
  JSON.stringify(
    {
      frozenAt: cutoff.toISOString(),
      memories,
      corpusSha256: hash('sha256', corpus, 'hex'),
      queries: queries.length,
    },
    null,
    2,
  ) + '\n',
);
console.log(
  `${memories} memories and ${queries.length} queries frozen at ${cutoff.toISOString()} (dev ${queries.filter((q) => q.metadata.split === 'dev').length}, test ${queries.filter((q) => q.metadata.split === 'test').length})`,
);
