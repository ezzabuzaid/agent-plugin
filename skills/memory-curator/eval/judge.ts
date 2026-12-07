/**
 * judge.ts — grades the pooled (query, memory) pairs with UMBRELA and writes the BEIR qrels.
 *
 *   npx nx run memory-curator:eval-judge
 *
 * The pool is the top 10 of every run file (TREC DL's depth-10 pool). Only the pairs that have no
 * grade yet are judged, so a new configuration adds only the memories it alone found. The judge
 * sees the query and the memory's text, never which configuration found it or at which rank.
 * Not standard, and named so: UMBRELA's paper judged with GPT-4o; this eval's judge is Claude
 * Sonnet 5.5 (the model Ezz pins for auxiliary AI work), run through `claude -p` and the pool.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import {
  type Split,
  lines,
  paths,
  readCorpus,
  readQueries,
  readRun,
} from './data.ts';
import { umbrelaGrade, umbrelaPrompt } from './umbrela.ts';

const MODEL = 'claude-sonnet-5-5';
const POOL_DEPTH = 10;
const CONCURRENCY = 6;

type Judgment = {
  readonly 'query-id': string;
  readonly 'corpus-id': string;
  readonly score: 0 | 1 | 2 | 3;
  readonly valid: boolean;
  readonly response: string;
};

// The Claude Code settings point `claude` at the subscription pool; --setting-sources "" drops
// them, so the pool's address is passed back alone.
const settings: unknown = JSON.parse(
  readFileSync(join(homedir(), '.claude', 'settings.json'), 'utf8'),
);
const pool =
  typeof settings === 'object' &&
  settings !== null &&
  'env' in settings &&
  typeof settings.env === 'object' &&
  settings.env !== null &&
  'ANTHROPIC_BASE_URL' in settings.env
    ? String(settings.env.ANTHROPIC_BASE_URL)
    : undefined;

function ask(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'claude',
      [
        '-p',
        '--model',
        MODEL,
        '--tools',
        '',
        '--strict-mcp-config',
        '--setting-sources',
        '',
        ...(pool === undefined
          ? []
          : [
              '--settings',
              JSON.stringify({ env: { ANTHROPIC_BASE_URL: pool } }),
            ]),
        '--disable-slash-commands',
        '--no-session-persistence',
        // UMBRELA's system_message is empty.
        '--system-prompt',
        '',
        '--output-format',
        'json',
      ],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.on('error', reject);
    child.on('close', () => {
      try {
        const result: unknown = JSON.parse(out);
        if (
          typeof result !== 'object' ||
          result === null ||
          !('result' in result)
        )
          return reject(
            new Error(`the judge gave no result: ${out.slice(0, 200)}`),
          );
        if ('is_error' in result && result.is_error === true)
          return reject(new Error(String(result.result)));
        resolve(String(result.result));
      } catch (error) {
        reject(
          new Error(
            `unreadable judge output: ${out.slice(0, 200)} (${String(error)})`,
          ),
        );
      }
    });
    child.stdin.end(prompt);
  });
}

const queries = readQueries();
const corpus = readCorpus();
const judged = new Map<string, Judgment>();
const isJudgment = (value: unknown): value is Judgment =>
  typeof value === 'object' &&
  value !== null &&
  'query-id' in value &&
  typeof value['query-id'] === 'string' &&
  'corpus-id' in value &&
  typeof value['corpus-id'] === 'string' &&
  'score' in value &&
  (value.score === 0 ||
    value.score === 1 ||
    value.score === 2 ||
    value.score === 3) &&
  'valid' in value &&
  typeof value.valid === 'boolean' &&
  'response' in value &&
  typeof value.response === 'string';
if (existsSync(paths.judgments))
  for (const value of lines(paths.judgments)) {
    if (!isJudgment(value))
      throw new Error('judgments.jsonl holds a line that is not a judgment');
    judged.set(`${value['query-id']}\t${value['corpus-id']}`, value);
  }

const pooled = new Set<string>();
const runIds = existsSync(paths.runs)
  ? readdirSync(paths.runs)
      .filter((file) => file.endsWith('.trec'))
      .map((file) => file.replace(/\.trec$/, ''))
  : [];
for (const id of runIds)
  for (const [query, ranked] of readRun(id))
    for (const { id: document } of ranked.slice(0, POOL_DEPTH))
      pooled.add(`${query}\t${document}`);

const todo = [...pooled].filter((pair) => !judged.has(pair));
console.log(
  `${runIds.length} runs, ${pooled.size} pooled pairs, ${todo.length} to judge with ${MODEL}`,
);

const text = new Map(queries.map((query) => [query._id, query.text]));
const progress = { next: 0, done: 0 };
const failures: string[] = [];
await mkdir(dirname(paths.judgments), { recursive: true });
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (progress.next < todo.length) {
      const pair = todo[progress.next++] ?? '';
      const [queryId = '', corpusId = ''] = pair.split('\t');
      const query = text.get(queryId);
      const document = corpus.get(corpusId);
      if (query === undefined || document === undefined) {
        failures.push(`${pair}: not in the queries or the corpus`);
        continue;
      }
      try {
        const response = await ask(umbrelaPrompt(query, document.text));
        const { grade, valid } = umbrelaGrade(response);
        const judgment: Judgment = {
          'query-id': queryId,
          'corpus-id': corpusId,
          score: grade,
          valid,
          response,
        };
        judged.set(pair, judgment);
        await appendFile(paths.judgments, JSON.stringify(judgment) + '\n');
      } catch (error) {
        failures.push(`${pair}: ${String(error)}`);
      }
      if (++progress.done % 50 === 0)
        console.log(`${progress.done}/${todo.length}`);
    }
  }),
);

// The BEIR qrels of each split, from every judgment so far.
const splitOf = new Map(
  queries.map((query) => [query._id, query.metadata.split]),
);
for (const split of ['dev', 'test'] as const satisfies readonly Split[]) {
  const rows = [...judged.values()]
    .filter((judgment) => splitOf.get(judgment['query-id']) === split)
    .map(
      (judgment) =>
        `${judgment['query-id']}\t${judgment['corpus-id']}\t${judgment.score}`,
    );
  await mkdir(dirname(paths.qrels(split)), { recursive: true });
  await writeFile(
    paths.qrels(split),
    ['query-id\tcorpus-id\tscore', ...rows].join('\n') + '\n',
  );
}
const invalid = [...judged.values()].filter(
  (judgment) => !judgment.valid,
).length;
console.log(
  `${judged.size} judged pairs (${invalid} with no grade UMBRELA's parser could read)`,
);
if (failures.length > 0) {
  console.error(failures.slice(0, 20).join('\n'));
  process.exit(1);
}
