#!/usr/bin/env node
import { parseArgs } from 'node:util';

const usage = `usage: models [HOST...] [--json]
  [HOST...]         the models of this machine and of each Host of ~/.ssh/config, or of each HOST (this machine's
                    name or a Host alias): a table, or with --json one JSON report
  probe [ROOT...]   find every model file under each ROOT (default: the folders people and their programs use) and
                    print one JSON report
  walk [ROOT...]    the walker that probe runs in a child process: JSON lines`;

function parsed() {
  try {
    return parseArgs({
      allowPositionals: true,
      strict: true,
      options: { json: { type: 'boolean', default: false } },
    });
  } catch (error) {
    if (
      Error.isError(error) &&
      'code' in error &&
      typeof error.code === 'string' &&
      error.code.startsWith('ERR_PARSE_ARGS_')
    ) {
      process.stderr.write(`models: ${error.message}\n${usage}\n`);
      return process.exit(1);
    }
    throw error;
  }
}

const { values, positionals } = parsed();

// Each side loads only its own modules: the probe's entry is what the caller bundles and runs on every host.
if (positionals[0] === 'probe' || positionals[0] === 'walk') {
  await import('./host.ts');
} else {
  const { caller } = await import('./caller.ts');
  process.exitCode = await caller(positionals, values.json);
}
