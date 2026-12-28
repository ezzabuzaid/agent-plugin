/**
 * cli.ts — the `memory` program entry.
 *
 * Builds the shared CommandContext, registers global filter options, lets each command
 * (Command pattern, see cli/) wire itself onto the cac program, then dispatches. Holds no
 * command logic of its own.
 *
 *   node <this skill's folder>/dist/cli.mjs <summary|list|search|issues|export|show|recall> [...]
 *
 * dist/cli.mjs is this file with its packages bundled in, made by build.ts; its entry,
 * launch.ts, finds the native packages first.
 */
import './startup.ts';

import { homedir } from 'node:os';
import { join } from 'node:path';

import { ClaudeCodeStore, claudeCodeRoot } from '@deepagents/trajectory';
import { cac } from 'cac';

import type { CommandContext } from './cli/command.ts';
import { buildCommands } from './cli/registry.ts';
import { KNOWN_TYPES } from './domain.ts';
import { CACHE_HOME, MODEL_CACHE_DIR } from './model-cache.ts';

const ctx: CommandContext = {
  store: new ClaudeCodeStore({
    root: claudeCodeRoot({ ...process.env, HOME: homedir() }),
  }),
  cache: {
    // Every copy of the skill shares the models, the vectors and the folder of the index files.
    index: join(CACHE_HOME, 'memory-curator', 'index'),
    vectors: join(CACHE_HOME, 'memory-curator', 'vectors.sqlite'),
    transformers: MODEL_CACHE_DIR,
  },
};

const cli = cac('memory');

// Shared filters as global options (apply where relevant, ignored elsewhere).
cli.option('--project <substr>', 'Only projects whose id contains substr');
cli.option('--type <t>', `Only memories of type: ${KNOWN_TYPES.join(' | ')}`);
cli.option(
  '--stale <days>',
  'Only memories not modified within the last <days> days',
);
cli.option('--print', 'Also print memory bodies (list / search / export)');

for (const command of buildCommands()) command.register(cli, ctx);

cli.help();
cli.version('1.0.0');
const { options } = cli.parse(process.argv, { run: false });
const wantsMeta = Boolean(options['help']) || Boolean(options['version']);

if (cli.matchedCommand) {
  try {
    await cli.runMatchedCommand();
  } catch (err) {
    // transformers.js downloads a model missing from the cache; offline its fetch fails.
    if (err instanceof TypeError && err.message === 'fetch failed')
      process.stderr.write(
        `A model missing from ${MODEL_CACHE_DIR} could not be downloaded from Hugging Face: ${String(err.cause)}\n`,
      );
    else
      process.stderr.write(
        `${Error.isError(err) ? err.message : String(err)}\n`,
      );
    process.exit(1);
  }
} else if (!wantsMeta) {
  // No subcommand matched (unknown or missing command) — fail loudly, never show nothing.
  const name = cli.args[0];
  // cac types an argument as text, but gives the number 0 for the 0 or '' after --print.
  const isUnknownCommand = Boolean(name);
  if (isUnknownCommand)
    process.stderr.write(`Unknown command: ${String(name)}\n\n`);
  cli.outputHelp();
  process.exit(isUnknownCommand ? 1 : 0);
}
