/**
 * run.ts — runs configurations of the recall space and writes one TREC run file for each.
 *
 *   npx nx run memory-curator:eval-run -- --slice           the 12 cells of the first decision
 *   npx nx run memory-curator:eval-run -- --smoke           every level of every factor, once
 *   npx nx run memory-curator:eval-run -- --sample 20 --seed 31957
 *   npx nx run memory-curator:eval-run -- --ids <id>,<id>
 *
 * Each query returns its top 10, the depth of nDCG@10 and of a TREC DL pool, into a TREC run file
 * and a cost file. A smoke run only proves that each level runs: it asks three queries over the
 * first 100 memories and writes smoke/<id>.json, never a run file the judge or the score reads.
 */
import { hash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { loadavg } from 'node:os';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';

import { type Configuration, grid, sample } from '@littlebit/search-space';
import { defaultRng } from '@zukhruf/random';
import { Linear } from '@zukhruf/statistics';

import type { Memory } from '../memory/domain.ts';
import { MODEL_CACHE_DIR } from '../memory/model-cache.ts';
import { MemoryIndex } from '../memory/retrieval/memory-index.ts';
import { RecallSearch } from '../memory/retrieval/recall-search.ts';
import type {
  DenseSettings,
  IndexedText,
  RecallSettings,
} from '../memory/retrieval/settings.ts';
import { corpusId, frozenMemories, paths, readQueries } from './data.ts';
import { type RecallValues, recallSettings, recallSpace } from './space.ts';

type RecallConfiguration = Configuration<typeof recallSpace.factors>;

const TOP = 10;
const SMOKE_QUERIES = 3;
const SMOKE_MEMORIES = 100;

// The 12 cells of the first decision: three embedders × reranker off or on × chunking off or on,
// everything else as recall ships (agent-plugin #7435).
const sliceEmbedders = new Map([
  ['bge-small-en-v1.5:q8:512', '510/128'],
  ['embeddinggemma-2:q4:2048', '512/128'],
  ['qwen3-embedding-0.6b:q8:2048', '512/128'],
]);
const inSlice = (values: RecallValues) =>
  values.text === 'full' &&
  values.search === 'hybrid' &&
  values.bm25 === '1.5/0.75' &&
  values.rrfK === 60 &&
  sliceEmbedders.has(values.embedder) &&
  (values.chunking === 'off' ||
    values.chunking === sliceEmbedders.get(values.embedder)) &&
  (values.reranker === 'off' ||
    (values.reranker === 'ms-marco-MiniLM-L-6-v2' &&
      values.depth === 40 &&
      values.textChars === 1500));

// The fewest configurations, in grid order, that use each level of each factor at least once.
function smokeCover(): RecallConfiguration[] {
  const pairs = (values: RecallValues) =>
    Object.entries(values).map(
      ([factor, value]) => `${factor}=${String(value)}`,
    );
  const all = new Set<string>();
  const walk = (factors: object) => {
    for (const [name, levels] of Object.entries(factors)) {
      if (!Array.isArray(levels)) continue;
      for (const level of levels) {
        if (typeof level !== 'object' || level === null || !('value' in level))
          continue;
        all.add(`${name}=${String(level.value)}`);
        if (
          'factors' in level &&
          typeof level.factors === 'object' &&
          level.factors !== null
        )
          walk(level.factors);
      }
    }
  };
  walk(recallSpace.factors);
  const chosen: RecallConfiguration[] = [];
  const covered = new Set<string>();
  for (const configuration of grid(recallSpace)) {
    if (covered.size === all.size) break;
    const fresh = pairs(configuration.values).filter(
      (pair) => !covered.has(pair),
    );
    if (fresh.length === 0) continue;
    chosen.push(configuration);
    for (const pair of fresh) covered.add(pair);
  }
  return chosen;
}

function select(): { configurations: RecallConfiguration[]; smoke: boolean } {
  const { values } = parseArgs({
    options: {
      slice: { type: 'boolean' },
      smoke: { type: 'boolean' },
      sample: { type: 'string' },
      seed: { type: 'string' },
      ids: { type: 'string' },
    },
  });
  if (values.slice)
    return {
      configurations: [...grid(recallSpace)].filter((c) => inSlice(c.values)),
      smoke: false,
    };
  if (values.smoke) return { configurations: smokeCover(), smoke: true };
  if (values.sample !== undefined)
    return {
      configurations: sample(
        recallSpace,
        Number(values.sample),
        defaultRng(Number(values.seed ?? 31957)),
      ),
      smoke: false,
    };
  if (values.ids !== undefined) {
    const wanted = new Set(values.ids.split(','));
    return {
      configurations: [...grid(recallSpace)].filter((c) => wanted.has(c.id)),
      smoke: false,
    };
  }
  throw new Error(
    'name the configurations: --slice, --smoke, --sample <n> [--seed <s>] or --ids <id>,…',
  );
}

// One index for each indexed text, embedder and chunking, so cells that share them share their
// vectors; an index holds the memories of its last refresh, so a smoke run keeps its own.
const denseKey = (text: IndexedText, dense: DenseSettings) =>
  hash('sha256', JSON.stringify({ text, dense }), 'hex').slice(0, 16);

// The search of a configuration, after its index, if it has one, is refreshed.
async function recallSearch(
  settings: RecallSettings,
  memories: readonly Memory[],
  smoke: boolean,
): Promise<{ search: RecallSearch; embedded: number }> {
  const { search } = settings;
  if (search.kind === 'bm25')
    return {
      search: RecallSearch.over({
        settings: { ...settings, search },
        memories,
        models: MODEL_CACHE_DIR,
      }),
      embedded: 0,
    };
  const key = denseKey(settings.text, search.dense);
  const index = await MemoryIndex.create({
    path: paths.index(smoke ? `smoke-${key}` : key),
    memories,
    text: settings.text,
    dense: search.dense,
    models: MODEL_CACHE_DIR,
  });
  const { embedded } = await index.refresh();
  return {
    search: RecallSearch.over({
      settings: { ...settings, search },
      memories,
      models: MODEL_CACHE_DIR,
      index,
    }),
    embedded,
  };
}

// numpy's median: the mean of the two middle values when the count is even.
const median = (values: readonly number[]) =>
  new Linear().of(
    values.toSorted((a, b) => a - b),
    0.5,
  );

async function writeJson(file: string, value: unknown) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(value, null, 2) + '\n');
}

const { configurations, smoke } = select();
const memories = (await frozenMemories()).slice(
  0,
  smoke ? SMOKE_MEMORIES : undefined,
);
const queries = readQueries().slice(0, smoke ? SMOKE_QUERIES : undefined);
console.log(
  `${configurations.length} configurations × ${queries.length} queries over ${memories.length} memories`,
);

for (const [position, configuration] of configurations.entries()) {
  const settings = recallSettings(configuration.values);
  const rows: string[] = [];
  const latencyMs: Record<string, number> = {};
  const timing = { corpusMs: 0 };
  const started = performance.now();
  try {
    const { search, embedded } = await recallSearch(settings, memories, smoke);
    if (embedded > 0) timing.corpusMs = performance.now() - started;
    for (const query of queries) {
      const before = performance.now();
      const { ranked } = await search.search(query.text, TOP);
      latencyMs[query._id] = Math.round(performance.now() - before);
      ranked.forEach(({ item, score }, rank) =>
        rows.push(
          `${query._id} Q0 ${corpusId(item)} ${rank + 1} ${score} ${configuration.id.slice(0, 12)}`,
        ),
      );
    }
  } catch (error) {
    console.error(
      `FAILED ${configuration.id} ${JSON.stringify(configuration.values)}: ${String(error)}`,
    );
    await writeJson(
      smoke ? paths.smoke(configuration.id) : paths.cost(configuration.id),
      { values: configuration.values, failed: String(error) },
    );
    continue;
  }
  if (smoke) {
    await writeJson(paths.smoke(configuration.id), {
      values: configuration.values,
      totalMs: Math.round(performance.now() - started),
    });
  } else {
    await mkdir(dirname(paths.run(configuration.id)), { recursive: true });
    await writeFile(paths.run(configuration.id), rows.join('\n') + '\n');
    await writeJson(paths.cost(configuration.id), {
      values: configuration.values,
      queries: queries.length,
      corpusEmbedMs: Math.round(timing.corpusMs),
      queryMedianMs: Math.round(median(Object.values(latencyMs))),
      latencyMs,
      totalMs: Math.round(performance.now() - started),
      // The peak of the whole process so far: one cell's own peak only for a run of one --ids.
      processPeakRssMb: Math.round(process.resourceUsage().maxRSS / 1024),
      // The 1-minute load average of the machine when the configuration ended: a time measured
      // while other work ran is slower, and only this says so (agent-plugin #7584).
      loadAverage: Number(loadavg()[0]?.toFixed(1)),
    });
  }
  console.log(
    `${position + 1}/${configurations.length} ${configuration.id.slice(0, 12)} ${JSON.stringify(configuration.values)}`,
  );
}
