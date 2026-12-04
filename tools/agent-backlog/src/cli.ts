#!/usr/bin/env node
import './startup.ts';

import * as clack from '@clack/prompts';

import { parseCliArguments } from './cli/arguments.ts';
import { runCommand } from './cli/commands.ts';
import { CliCancelledError, resolveCommand } from './cli/prompts.ts';
import { getBacklogDirectory } from './config/backlog-directory.ts';
import { BacklogRepository } from './database/backlog-repository.ts';

const USAGE = `agent-backlog — a local backlog for coding agents

Usage:
  agent-backlog add <title> --kind <kind> --work-type <work-type> [options]
  agent-backlog doctor [--json]
  agent-backlog explore [filters]
  agent-backlog list [filters] [--json]
  agent-backlog list --session <id> [--repo <name|id> | --all-repos] [--json]
  agent-backlog repos [--json]
  agent-backlog show <id> [--json]
  agent-backlog stats [--repo <name|id> | --all-repos] [--json]
  agent-backlog update <id> [options]
  agent-backlog done <id> [--json]
  agent-backlog reopen <id> [--json]
  agent-backlog remove <id> [--yes] [--json]
  agent-backlog wait <id> <condition>... [--json]
  agent-backlog ask <id> <question> [--json]
  agent-backlog decide <id> <answer> [--json]
  agent-backlog met <until-condition-id> --note <text> [--json]
  agent-backlog ready [--repo <name|id> | --all-repos] [--json]
  agent-backlog decisions [--repo <name|id> | --all-repos] [--json]

Kinds (what the item is):
  feature | defect | risk | debt

Work types (how the work entered):
  business | internal | change | unplanned

Conditions (add and wait; each can repeat):
      --after <id>              Another item must be done
      --published <pkg@range>   npm must have a version in the range
      --clean <repo:glob>       The repository has no uncommitted file there
      --until <text>            An event; mark it met with met --note

Options:
  -k, --kind <kind>          Item kind
  -w, --work-type <type>     How the work entered the system
  -r, --repo <name|id>       Select a registered repository
      --all-repos            Include every registered repository
      --search <query>       Items containing every word
      --similar <text>       Items most like the text, by meaning and words
      --limit <n>            How many --similar items (default 10)
      --session <id>         Items a Claude Code session wrote, any status,
                             with its writes (sessionEvents in --json)
  -d, --description <text>  Full context
  -s, --source <text>       Agent, task, or session reference
  -t, --title <text>        Updated title
      --status <status>     open | done
      --note <text>         Why an until condition is met
      --json                Machine-readable output
  -y, --yes                 Skip removal confirmation
  -h, --help                Show this help

Sessions:
  Each write (add, update, wait, met, ask, decide, done, reopen, remove) run
  with CLAUDE_CODE_SESSION_ID set records an event of that session.

Storage:
  One global database for all repositories at ~/.agent-backlog/backlog.sqlite
  The search index at ~/.agent-backlog/search.sqlite, made again when deleted

Search by meaning (--similar):
  An OpenRouter API key in OPENROUTER_API_KEY, or in the macOS Keychain:
  security add-generic-password -s openrouter -a agent-backlog -w <key>
`;

function messageOf(error: unknown): string {
  return Error.isError(error) ? error.message : String(error);
}

async function main(): Promise<void> {
  const args = parseCliArguments(process.argv.slice(2));
  const json = args.values.json ?? false;
  try {
    await run(args, json);
  } catch (error) {
    // A --json caller reads stderr as text: one plain line, no clack frame (#7228).
    if (!json || error instanceof CliCancelledError) throw error;
    process.stderr.write(`${messageOf(error)}\n`);
    process.exitCode = 1;
  }
}

async function run(
  args: ReturnType<typeof parseCliArguments>,
  json: boolean,
): Promise<void> {
  if (args.values.help) {
    process.stdout.write(USAGE);
    return;
  }

  const directory = getBacklogDirectory();
  const command = await resolveCommand(args.command);
  const repository = new BacklogRepository(directory, {
    readOnly: command === 'doctor',
  });

  if (!json) clack.intro('agent-backlog');

  try {
    await runCommand({ arguments: args, command, directory, repository });
    if (!json) {
      clack.outro(process.exitCode === 1 ? 'Issues found.' : 'Done.');
    }
  } finally {
    repository.close();
  }
}

main().catch((error: unknown) => {
  if (error instanceof CliCancelledError) {
    clack.cancel(error.message);
    process.exitCode = 0;
    return;
  }

  clack.log.error(messageOf(error));
  process.exitCode = 1;
});
