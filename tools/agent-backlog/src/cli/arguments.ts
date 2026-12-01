import { parseArgs } from 'node:util';

const CLI_COMMANDS = [
  'add',
  'doctor',
  'explore',
  'list',
  'repos',
  'show',
  'stats',
  'update',
  'done',
  'reopen',
  'remove',
  'wait',
  'ask',
  'decide',
  'met',
  'ready',
  'decisions',
] as const;

export type CliCommand = (typeof CLI_COMMANDS)[number];

export interface CliArguments {
  command?: string;
  operands: string[];
  values: {
    after?: string[];
    allRepos?: boolean;
    clean?: string[];
    description?: string;
    help?: boolean;
    json?: boolean;
    kind?: string;
    limit?: string;
    note?: string;
    published?: string[];
    repo?: string;
    search?: string;
    session?: string;
    similar?: string;
    source?: string;
    status?: string;
    title?: string;
    until?: string[];
    workType?: string;
    yes?: boolean;
  };
}

export function parseCliArguments(args: string[]): CliArguments {
  const { positionals, values: parsedValues } = parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      after: { type: 'string', multiple: true },
      clean: { type: 'string', multiple: true },
      note: { type: 'string' },
      published: { type: 'string', multiple: true },
      until: { type: 'string', multiple: true },
      'all-repos': { type: 'boolean', default: false },
      description: { type: 'string', short: 'd' },
      help: { type: 'boolean', short: 'h', default: false },
      json: { type: 'boolean', default: false },
      kind: { type: 'string', short: 'k' },
      limit: { type: 'string' },
      repo: { type: 'string', short: 'r' },
      search: { type: 'string' },
      session: { type: 'string' },
      similar: { type: 'string' },
      source: { type: 'string', short: 's' },
      status: { type: 'string' },
      title: { type: 'string', short: 't' },
      'work-type': { type: 'string', short: 'w' },
      yes: { type: 'boolean', short: 'y', default: false },
    },
  });

  const [command, ...operands] = positionals;
  return {
    command,
    operands,
    values: {
      after: parsedValues.after,
      allRepos: parsedValues['all-repos'],
      clean: parsedValues.clean,
      description: parsedValues.description,
      help: parsedValues.help,
      json: parsedValues.json,
      kind: parsedValues.kind,
      limit: parsedValues.limit,
      note: parsedValues.note,
      published: parsedValues.published,
      repo: parsedValues.repo,
      search: parsedValues.search,
      session: parsedValues.session,
      similar: parsedValues.similar,
      source: parsedValues.source,
      status: parsedValues.status,
      title: parsedValues.title,
      until: parsedValues.until,
      workType: parsedValues['work-type'],
      yes: parsedValues.yes,
    },
  };
}

export function isCliCommand(value: unknown): value is CliCommand {
  return CLI_COMMANDS.some((command) => command === value);
}
