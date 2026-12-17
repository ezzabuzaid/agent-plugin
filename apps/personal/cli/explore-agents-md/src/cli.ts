#!/usr/bin/env node
import './startup.ts';

import { once } from 'node:events';
import { homedir } from 'node:os';
import { parseArgs } from 'node:util';

import * as clack from '@clack/prompts';
import { claudeCodeRoot } from '@deepagents/trajectory/root';

import {
  type AgentsMdFolder,
  defaultRoots,
  findAgentsMdFolders,
} from './agents-md.ts';
import { serve } from './server.ts';

const HOME = homedir();
const CLAUDE = claudeCodeRoot({ ...process.env, HOME });

function formatSize(bytes?: number): string {
  if (bytes === undefined) return '';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function shortenHome(path: string): string {
  return path.startsWith(HOME) ? `~${path.slice(HOME.length)}` : path;
}

function describe(folder: AgentsMdFolder): string {
  const parts: string[] = [];
  if (folder.hasClaude) {
    parts.push(
      `CLAUDE.md ${formatSize(folder.claudeSize)} (${folder.claudeModified?.slice(0, 10) ?? '?'})`,
    );
  }
  if (folder.hasAgents) {
    parts.push(
      `AGENTS.md ${formatSize(folder.agentsSize)} (${folder.agentsModified?.slice(0, 10) ?? '?'})`,
    );
  }
  return `${shortenHome(folder.path)}\n  ${parts.join(' · ')}`;
}

const USAGE = `explore-agents-md — list every folder holding a CLAUDE.md or AGENTS.md

Usage:
  explore-agents-md [--json] [--root <dir>]...
  explore-agents-md serve [--root <dir>]...

Commands:
  serve          web explorer of skills, hooks, CLAUDE.md/AGENTS.md folders
                 and rules, on PORT (3895 when unset)

Options:
  --json         machine output: raw JSON array, no chrome
  --root <dir>   override the default search roots (repeatable)
  --help         show this help
`;

const parseCliArgs = () => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        json: { type: 'boolean', default: false },
        root: { type: 'string', multiple: true },
        help: { type: 'boolean', default: false },
      },
    });
  } catch (error) {
    console.error(Error.isError(error) ? error.message : String(error));
    console.error(`\n${USAGE}`);
    return process.exit(2);
  }
};

const { values, positionals } = parseCliArgs();
const [command, ...extra] = positionals;

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

if ((command !== undefined && command !== 'serve') || extra.length > 0) {
  console.error(`Unknown command: ${positionals.join(' ')}\n\n${USAGE}`);
  process.exit(2);
}

const roots =
  values.root && values.root.length > 0
    ? values.root
    : defaultRoots(HOME, CLAUDE);

if (command === 'serve') {
  const server = serve({
    port: process.env.PORT === undefined ? 3895 : Number(process.env.PORT),
    home: HOME,
    claude: CLAUDE,
    cwd: process.cwd(),
    roots,
  });
  await once(server, 'listening');
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : '';
  console.log(`Claude Explorer running at http://localhost:${port}`);
  console.log('Press Ctrl+C to stop');
} else if (values.json) {
  console.log(JSON.stringify(await findAgentsMdFolders(roots), null, 2));
} else {
  clack.intro('explore-agents-md');
  const spin = clack.spinner();
  spin.start(`Scanning ${roots.length} root(s) for CLAUDE.md / AGENTS.md`);
  const folders = await findAgentsMdFolders(roots);
  spin.stop(`Scanned ${roots.length} root(s)`);

  for (const folder of folders) {
    clack.log.message(describe(folder));
  }

  const claudeCount = folders.filter((f) => f.hasClaude).length;
  const agentsCount = folders.filter((f) => f.hasAgents).length;
  clack.outro(
    `${folders.length} folders — ${claudeCount} CLAUDE.md, ${agentsCount} AGENTS.md`,
  );
}
