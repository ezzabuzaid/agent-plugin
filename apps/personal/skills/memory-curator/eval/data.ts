/**
 * data.ts — where the eval keeps its data, in the BEIR and TREC layouts, and how it reads them.
 *
 * eval/data/ is out of git (private memories and queries):
 *   store/.claude/projects/<project>/memory/   the frozen memories, read as recall reads them
 *   corpus.jsonl                               BEIR corpus: { _id, title, text }
 *   queries.jsonl                              BEIR queries: { _id, text, metadata }
 *   qrels/{dev,test}.tsv                       BEIR qrels: query-id, corpus-id, score (TREC DL 0–3)
 *   judgments.jsonl                            each UMBRELA answer, its grade and validity
 *   runs/<configuration id>.trec               TREC run files: qid Q0 docid rank score tag
 *   costs/<configuration id>.json              the time a configuration took over every query
 *   smoke/<configuration id>.json              whether a configuration of a smoke run ran
 *   index/<dense key>/                         the MemoryIndex of each indexed text, embedder and chunking
 *   index/smoke-<dense key>/                   the same over a smoke run's memories, so it never prunes a full one
 *   index/vectors.sqlite                       every vector of every index, by its embedder and text
 *   results/                                   the report pages
 */
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { ClaudeCodeStore } from '@deepagents/trajectory';

import type { Memory } from '../memory/domain.ts';
import { loadProjects } from '../memory/projects.ts';

export const DATA = join(import.meta.dirname, 'data');
export const STORE = join(DATA, 'store', '.claude');
export const PROJECTS = join(STORE, 'projects');
export const paths = {
  corpus: join(DATA, 'corpus.jsonl'),
  queries: join(DATA, 'queries.jsonl'),
  snapshot: join(DATA, 'snapshot.json'),
  qrels: (split: Split) => join(DATA, 'qrels', `${split}.tsv`),
  judgments: join(DATA, 'judgments.jsonl'),
  runs: join(DATA, 'runs'),
  run: (id: string) => join(DATA, 'runs', `${id}.trec`),
  cost: (id: string) => join(DATA, 'costs', `${id}.json`),
  costs: join(DATA, 'costs'),
  smoke: (id: string) => join(DATA, 'smoke', `${id}.json`),
  index: (key: string) => join(DATA, 'index', key),
  vectors: join(DATA, 'index', 'vectors.sqlite'),
  results: join(DATA, 'results'),
};

export type Split = 'dev' | 'test';

export type Query = {
  readonly _id: string;
  readonly text: string;
  readonly metadata: {
    readonly project: string;
    readonly asked: number;
    readonly first: string;
    readonly split: Split;
  };
};

export type CorpusDocument = {
  readonly _id: string;
  readonly title: string;
  readonly text: string;
};

export const lines = (file: string): unknown[] =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line): unknown => JSON.parse(line));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export function readQueries(): Query[] {
  return lines(paths.queries).map((value) => {
    if (
      !isRecord(value) ||
      typeof value._id !== 'string' ||
      typeof value.text !== 'string' ||
      !isRecord(value.metadata)
    )
      throw new Error(`queries.jsonl holds a line that is not a BEIR query`);
    const { project, asked, first, split } = value.metadata;
    if (
      typeof project !== 'string' ||
      typeof asked !== 'number' ||
      typeof first !== 'string' ||
      (split !== 'dev' && split !== 'test')
    )
      throw new Error(`the query ${value._id} has no complete metadata`);
    return {
      _id: value._id,
      text: value.text,
      metadata: { project, asked, first, split },
    };
  });
}

export function readCorpus(): Map<string, CorpusDocument> {
  return new Map(
    lines(paths.corpus).map((value) => {
      if (
        !isRecord(value) ||
        typeof value._id !== 'string' ||
        typeof value.title !== 'string' ||
        typeof value.text !== 'string'
      )
        throw new Error(
          'corpus.jsonl holds a line that is not a BEIR document',
        );
      return [
        value._id,
        { _id: value._id, title: value.title, text: value.text },
      ];
    }),
  );
}

/** The corpus id of a memory: its path under the frozen projects folder. */
export const corpusId = (memory: Pick<Memory, 'path'>) =>
  relative(PROJECTS, memory.path);

/** The frozen memories, read through the same store and loader that recall uses. */
export async function frozenMemories(): Promise<Memory[]> {
  const projects = await loadProjects(
    new ClaudeCodeStore({ root: STORE }),
    undefined,
  );
  return projects.flatMap((project) => project.memories);
}

/** The qrels of a split: for each query, its judged memories and their TREC DL grades. */
export function readQrels(split: Split): Map<string, Map<string, number>> {
  const qrels = new Map<string, Map<string, number>>();
  const [, ...rows] = readFileSync(paths.qrels(split), 'utf8')
    .split('\n')
    .filter((line) => line !== '');
  for (const row of rows) {
    const [query, document, score] = row.split('\t');
    if (query === undefined || document === undefined || score === undefined)
      throw new Error(`a qrels row of ${split} has not three columns: ${row}`);
    const grades = qrels.get(query) ?? new Map<string, number>();
    grades.set(document, Number(score));
    qrels.set(query, grades);
  }
  return qrels;
}

/** A TREC run file: for each query, its ranked documents and scores. */
export function readRun(
  id: string,
): Map<string, { id: string; score: number }[]> {
  const run = new Map<string, { id: string; score: number }[]>();
  for (const row of readFileSync(paths.run(id), 'utf8').split('\n')) {
    if (row.trim() === '') continue;
    const [query, , document, , score] = row.split(' ');
    if (query === undefined || document === undefined || score === undefined)
      throw new Error(`a row of ${id}.trec is not a TREC run row: ${row}`);
    const ranked = run.get(query) ?? [];
    ranked.push({ id: document, score: Number(score) });
    run.set(query, ranked);
  }
  return run;
}
