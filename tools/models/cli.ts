#!/usr/bin/env node
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { probe } from './probe.ts';
import type { Platform } from './report.ts';
import { defaultRoots } from './roots.ts';
import { walk } from './walk.ts';

const usage = `usage: models <command>
  probe [ROOT...]   find every model file under each ROOT (default: the folders people and their programs use) and
                    print one JSON report
  walk [ROOT...]    the walker that probe runs in a child process: JSON lines`;

const { positionals } = parseArgs({ allowPositionals: true, strict: true });
const [command, ...rest] = positionals;
const roots = rest.map((root) => resolve(root));

function platformOf(platform: NodeJS.Platform): Platform {
  if (platform === 'darwin' || platform === 'linux') return platform;
  process.stderr.write(`models: ${platform} is not supported\n`);
  return process.exit(1);
}

switch (command) {
  case 'probe': {
    const platform = platformOf(process.platform);
    const report = await probe(
      roots.length > 0 ? roots : await defaultRoots(platform),
      platform,
    );
    process.stdout.write(`${JSON.stringify(report, undefined, 2)}\n`);
    break;
  }
  case 'walk': {
    await walk(roots, (event) => {
      process.stdout.write(`${JSON.stringify(event)}\n`);
    });
    break;
  }
  default: {
    process.stderr.write(`${usage}\n`);
    process.exitCode = 2;
  }
}
