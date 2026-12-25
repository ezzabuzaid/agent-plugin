/** recall-command.ts — `recall <query>`: hybrid RAG recall (the heavy command). */
import type { CAC } from 'cac';

import { loadProjects } from '../projects.ts';
import { RecallPresenter } from '../reporting/recall-presenter.ts';
import { MemoryIndex } from '../retrieval/memory-index.ts';
import {
  type RecallFilter,
  RecallSearch,
  matches,
} from '../retrieval/recall-search.ts';
import {
  RECALL_DEFAULTS,
  type RerankerSettings,
} from '../retrieval/settings.ts';
import {
  type CommandContext,
  type GlobalCliOptions,
  type MemoryCommand,
  type OptionValue,
  parseType,
} from './command.ts';

interface RecallCliOptions extends GlobalCliOptions {
  k: OptionValue;
  candidates: OptionValue;
  rerank: boolean;
  json?: boolean;
}

export class RecallCommand implements MemoryCommand {
  register(cli: CAC, ctx: CommandContext): void {
    cli
      .command(
        'recall <...query>',
        'Hybrid RAG recall over all memories (local, no API keys)',
      )
      .option('--k <n>', 'Number of results to return', { default: 8 })
      .option('--candidates <n>', 'Fused candidates to rerank', { default: 40 })
      .option(
        '--rerank',
        'Cross-encoder rerank (default on; use --no-rerank to disable)',
        { default: true },
      )
      .option('--json', 'Machine-readable output')
      .action((query: string[], opts: RecallCliOptions) =>
        this.#run(ctx, query, opts),
      );
  }

  async #run(
    ctx: CommandContext,
    query: string[],
    opts: RecallCliOptions,
  ): Promise<void> {
    const q = query.join(' ').trim();
    if (!q) throw new Error('a query is required: memory recall "<query>"');
    const type = parseType(opts.type);
    const log = (s: string) => {
      if (!opts.json) process.stderr.write(s + '\n');
    };

    // The index holds every memory, so the filters narrow only what a search reads.
    const projects = await loadProjects(ctx.store);
    const memories = projects.flatMap((p) => p.memories);
    const project = opts.project;
    const scope =
      project === undefined
        ? projects
        : projects.filter((p) => p.id.includes(String(project)));
    const filter: RecallFilter = {
      ...(type === undefined ? {} : { type }),
      ...(project === undefined ? {} : { projects: scope.map((p) => p.id) }),
    };
    const searched = memories.filter((m) => matches(m, filter));
    if (!searched.length) {
      process.stderr.write('No memories matched the project/type filters.\n');
      process.exit(1);
    }
    log(`Loaded ${searched.length} memories from ${scope.length} projects.`);

    const reranker: RerankerSettings = opts.rerank
      ? { ...RECALL_DEFAULTS.reranker, depth: Number(opts.candidates) }
      : { kind: 'off' };
    const settings = { ...RECALL_DEFAULTS, reranker };
    const index = await MemoryIndex.create({
      path: ctx.cache.index,
      memories,
      text: settings.text,
      dense: settings.search.dense,
      models: ctx.cache.transformers,
    });
    const { embedded } = await index.refresh();
    log(
      `Embedded ${embedded} new/changed (reused ${memories.length - embedded} cached).`,
    );

    const search = RecallSearch.over({
      settings,
      memories,
      filter,
      models: ctx.cache.transformers,
      index,
    });
    if (opts.rerank) log('Reranking candidates with the cross-encoder…');
    const result = await search.search(q, Number(opts.k));

    process.stdout.write(
      (opts.json
        ? new RecallPresenter().json(result)
        : new RecallPresenter().text(result, q)) + '\n',
    );
  }
}
