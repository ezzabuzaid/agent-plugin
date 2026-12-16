#!/usr/bin/env node
// Status line wrapper: records the context use that Claude Code gives the status line
// in ~/.claude/context-meter/<session id>.json (agent-plugin's apps/coding/mods/e2e.py reads
// it to prove a rollover), then shows the open-island status line with the same input.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';

const STATUS_LINE = '/Users/ezzabuzaid/.open-island/bin/open-island-statusline';

const input = await text(process.stdin);
const child = spawn(STATUS_LINE, { stdio: ['pipe', 'inherit', 'inherit'] });
child.stdin.end(input);

const { session_id, context_window } = JSON.parse(input);
const directory = join(homedir(), '.claude', 'context-meter');
await mkdir(directory, { recursive: true });
await writeFile(
  join(directory, `${session_id}.json`),
  JSON.stringify({ usedPercentage: context_window.used_percentage }),
);

const [code] = await once(child, 'exit');
process.exitCode = code;
