import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

import { staleFiles } from '@agent-plugin/coding-bundle';
import { TemporaryFiles } from '@zukhruf/fs';
import { TcpEndpoint } from '@zukhruf/net';
import { HttpServer } from '@zukhruf/net/http';
import { test } from '@zukhruf/parameterized-test';

import { options } from './build.ts';

const run = promisify(execFile);
// The suite runs the committed bundle, which settings.json runs (#7099).
const SCRIPT = new URL('./bundle/memory-sync.mjs', import.meta.url).pathname;
const API_KEY = 'test-api-key';
const ME = 'ZKIOHWU-DQM7CCU-RY24BDN-RLMHR6J-6IADLV5-ZLOSVJZ-RAOCPBQ-CC7PIQI';
const PEER = 'RXV5VR6-7XEEIWS-Y2UOWOX-EFPJBI4-B2FWCVS-U5EHLHH-UYF3VPG-4CBB7AJ';

// Answers captured from Syncthing 2.1.7 on the Mac (2026-12-04), trimmed to a few fields
// beside the ones the hook reads. No device was connected then, so the connection entry
// has the fields of Syncthing's REST docs for /rest/system/connections.
const SYSTEM_STATUS = {
  myID: ME,
  pathSeparator: '/',
  uptime: 8600,
  startTime: '2026-12-04T14:49:22+03:00',
  guiAddressUsed: '127.0.0.1:8384',
};
const FOLDER = {
  label: '',
  type: 'sendreceive',
  paused: false,
  fsWatcherDelayS: 10,
  rescanIntervalS: 3600,
};
const DEVICE = { introducedBy: '', encryptionPassword: '' };
const CONNECTIONS_TOTAL = {
  at: '2026-12-04T17:12:42+03:00',
  inBytesTotal: 0,
  outBytesTotal: 0,
};
const CONNECTION = {
  at: '2026-12-04T17:12:42+03:00',
  inBytesTotal: 0,
  outBytesTotal: 0,
  startedAt: '2026-12-04T17:00:00+03:00',
  paused: false,
  clientVersion: 'v2.1.7',
  address: '100.117.62.64:22000',
  type: 'tcp-client',
  isLocal: false,
  crypto: 'TLS1.3-TLS_AES_128_GCM_SHA256',
};

// Entries of /rest/db/need captured from two Syncthing 2.1.7 instances on 2026-12-05
// (one sharing a ~/.claude with a memory and a transcript, the other pulling it), trimmed
// to a few fields beside the `name` and `type` the hook reads. The need list holds the
// folders on the way to a file as entries of their own, beside the files.
const CAPTURED_FILE = {
  name: 'projects/-Users-x/memory/MEMORY.md',
  type: 'FILE_INFO_TYPE_FILE',
  size: 18,
  deleted: false,
  modified: '2026-12-05T19:00:19.7792162+03:00',
  modifiedBy: 'RPTGGYB',
  sequence: 4,
  version: ['RPTGGYB:1796486424'],
  permissions: '0644',
  numBlocks: 1,
};
const CAPTURED_DIRECTORY = {
  name: 'projects/-Users-x/memory',
  type: 'FILE_INFO_TYPE_DIRECTORY',
  size: 0,
  deleted: false,
  modified: '2026-12-05T19:00:19.77908245+03:00',
  modifiedBy: 'RPTGGYB',
  sequence: 3,
  version: ['RPTGGYB:1796486424'],
  permissions: '0755',
  numBlocks: 0,
};
type Entry = typeof CAPTURED_FILE;
const directory = (name: string): Entry => ({ ...CAPTURED_DIRECTORY, name });
// A file the other machine deleted: the same entry, marked deleted.
const deletedFile = (name: string): Entry => ({ ...CAPTURED_FILE, name, deleted: true });

// The files a folder still needs at one poll, in the three lists of /rest/db/need: a name
// stands for a file entry. A function gets the perpage the hook asked for, so a test can
// fill a whole page.
type Need = { progress?: (string | Entry)[]; queued?: (string | Entry)[]; rest?: (string | Entry)[] };
type Poll = Need | ((perpage: number) => Need);

const SECTIONS = ['progress', 'queued', 'rest'] as const;

// Syncthing's REST API as the hook reads it: it answers only the requests it knows, and
// only with the API key, so a wrong endpoint or a missing key fails the test. Each folder
// answers its polls in turn, then keeps the last one; a poll starts at page 1 of
// /rest/db/need, and the pages split the three lists as one, as Syncthing's docs say.
// `requests` records what came in. `needAnswer` answers /rest/db/need in place of the
// polls, for a Syncthing that fails there.
function syncthing(options: {
  connected: boolean;
  folders: { id: string; path: string }[];
  needs?: Record<string, Poll[]>;
  onPoll?: (folder: string, poll: number) => void;
  needAnswer?: (response: ServerResponse) => void;
}) {
  const polled = new Map<string, number>();
  const requests: string[] = [];
  const nextPoll = (folder: string, perpage: number): Need => {
    const polls = options.needs?.[folder] ?? [{}];
    const count = (polled.get(folder) ?? 0) + 1;
    polled.set(folder, count);
    options.onPoll?.(folder, count);
    const poll = polls[Math.min(count, polls.length) - 1] ?? {};
    return typeof poll === 'function' ? poll(perpage) : poll;
  };
  const current = new Map<string, Need>();
  const handler = (request: IncomingMessage, response: ServerResponse) => {
    const json = (body: unknown) => {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(body));
    };
    requests.push(request.url ?? '');
    if (request.headers['x-api-key'] !== API_KEY) {
      response.statusCode = 403;
      response.end();
      return;
    }
    const url = new URL(request.url ?? '/', 'http://syncthing');
    if (url.pathname === '/rest/system/status') return json(SYSTEM_STATUS);
    if (url.pathname === '/rest/config/folders')
      return json(
        options.folders.map((folder) => ({
          ...FOLDER,
          ...folder,
          devices: [ME, PEER].map((deviceID) => ({ deviceID, ...DEVICE })),
        })),
      );
    if (url.pathname === '/rest/system/connections')
      return json({
        connections: { [PEER]: { ...CONNECTION, connected: options.connected } },
        total: CONNECTIONS_TOTAL,
      });
    const folder = url.searchParams.get('folder') ?? '';
    const known = options.folders.some((shared) => shared.id === folder);
    if (url.pathname === '/rest/db/need' && known) {
      if (options.needAnswer) return options.needAnswer(response);
      const page = Number(url.searchParams.get('page') ?? '1');
      const perpage = Number(url.searchParams.get('perpage') ?? String(1 << 16));
      if (page === 1) current.set(folder, nextPoll(folder, perpage));
      const need = current.get(folder) ?? {};
      const all = SECTIONS.flatMap((section) =>
        (need[section] ?? []).map((entry) => ({
          section,
          entry: typeof entry === 'string' ? { ...CAPTURED_FILE, name: entry } : entry,
        })),
      );
      const slice = all.slice((page - 1) * perpage, page * perpage);
      return json({
        ...Object.fromEntries(
          SECTIONS.map((section) => [
            section,
            slice
              .filter((file) => file.section === section)
              .map(({ entry }) => entry),
          ]),
        ),
        page,
        perpage,
      });
    }
    response.statusCode = 404;
    response.end();
  };
  return { handler, requests };
}

function write(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function configXml(address: string, key = API_KEY) {
  return `<configuration version="51">
    <gui enabled="true" tls="false">
        <address>${address}</address>
        <apikey>${key}</apikey>
    </gui>
</configuration>
`;
}

type HookOutput = {
  hookSpecificOutput: { hookEventName: string; additionalContext: string };
};

// The hook as Claude Code runs it: a child process with the SessionStart input on stdin,
// in a machine whose home is the temp folder. NODE_OPTIONS passes through so a test run's
// preloads reach the hook too; when it is unset, execFile leaves it out.
async function sessionStart(
  home: string,
  cwd = home,
  script = SCRIPT,
): Promise<HookOutput | null> {
  const child = run(process.execPath, [script], {
    env: { PATH: process.env.PATH, HOME: home, NODE_OPTIONS: process.env.NODE_OPTIONS },
    encoding: 'utf8',
  });
  child.child.stdin?.end(
    JSON.stringify({ hook_event_name: 'SessionStart', cwd, source: 'startup' }),
  );
  const { stdout, stderr } = await child;
  assert.equal(stderr, '');
  return stdout === '' ? null : JSON.parse(stdout);
}

const contextOf = (output: HookOutput | null) =>
  output?.hookSpecificOutput.additionalContext ?? '';

// The folders of the /rest/db/need requests that came in, in order.
const needRequests = (requests: string[]) =>
  requests
    .map((request) => new URL(request, 'http://syncthing'))
    .filter((url) => url.pathname === '/rest/db/need')
    .map((url) => url.searchParams.get('folder'));

// What a live session on the other machine keeps appending to while this one starts.
const TRANSCRIPT = 'projects/-Users-ezz-repo/0d6f1c2e-5b7a-4e3c-9a1d-2f8b6c4e7a90.jsonl';

const CONFIG_LOCATIONS = [
  { machine: 'NixOS service (devbox)', path: '.config/syncthing/config.xml' },
  {
    machine: 'Homebrew (Mac)',
    path: 'Library/Application Support/Syncthing/config.xml',
  },
  { machine: 'XDG state default', path: '.local/state/syncthing/config.xml' },
];

void test.each(CONFIG_LOCATIONS, ({ machine, path }) =>
  test(`a peer that is not connected gets a stale-memory note without a wait (${machine})`, async () => {
    using home = new TemporaryFiles().directorySync('memory-sync-');
    const root = home.path;
    const fake = syncthing({
      connected: false,
      folders: [{ id: 'claude-home', path: join(root, '.claude') }],
    });
    await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
    write(join(root, path), configXml(new URL(syncthingApi.origin).host));

    const output = await sessionStart(root);

    assert.equal(output?.hookSpecificOutput.hookEventName, 'SessionStart');
    assert.match(contextOf(output), /not connected.*memor(y|ies) may be stale/is);
    assert.deepEqual(needRequests(fake.requests), []);
  }),
);

test('a Syncthing that refuses the connection gets a not-synced note, and MEMORY.md copies still merge', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  const memory = join(root, '.claude/projects/-Users-ezz-repo/memory');
  write(join(memory, 'MEMORY.md'), '- [a](a.md) — a\n');
  write(
    join(memory, 'MEMORY.sync-conflict-20261204-135219-RXV5VR6.md'),
    '- [a](a.md) — a\n- [b](b.md) — b\n',
  );
  const closed = await (async () => {
    await using stopped = await new HttpServer((_request, response) =>
      response.end(),
    ).serve(new TcpEndpoint());
    return new URL(stopped.origin).host;
  })();
  write(join(root, '.config/syncthing/config.xml'), configXml(closed));

  const output = await sessionStart(root);

  assert.match(contextOf(output), /Syncthing .*did not answer \(ECONNREFUSED\).*not synced/is);
  assert.equal(
    readFileSync(join(memory, 'MEMORY.md'), 'utf8'),
    '- [a](a.md) — a\n- [b](b.md) — b\n',
  );
});

test('a Syncthing that answers with an error gets a note, and MEMORY.md copies still merge', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  const memory = join(root, '.claude/projects/-Users-ezz-repo/memory');
  write(join(memory, 'MEMORY.md'), '- [a](a.md) — a\n');
  write(
    join(memory, 'MEMORY.sync-conflict-20261204-135219-RXV5VR6.md'),
    '- [a](a.md) — a\n- [b](b.md) — b\n',
  );
  const fake = syncthing({
    connected: true,
    folders: [{ id: 'claude-home', path: join(root, '.claude') }],
  });
  await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
  // The key changed since config.xml was read, as after a reinstall.
  write(
    join(root, '.config/syncthing/config.xml'),
    configXml(new URL(syncthingApi.origin).host, 'an-old-key'),
  );

  const output = await sessionStart(root);

  assert.match(contextOf(output), /Syncthing .*answered with HTTP 403.*not synced/is);
  assert.equal(
    readFileSync(join(memory, 'MEMORY.md'), 'utf8'),
    '- [a](a.md) — a\n- [b](b.md) — b\n',
  );
});

const NEED_FAILURES = [
  {
    answer: 'HTTP 500',
    needAnswer: (response: ServerResponse) => {
      response.statusCode = 500;
      response.end();
    },
    note: /Syncthing .*answered with HTTP 500 for \/rest\/db\/need.*not synced/is,
  },
  {
    answer: 'a body of another shape',
    needAnswer: (response: ServerResponse) => {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ progress: 'x', queued: [], rest: [], page: 1, perpage: 1000 }));
    },
    note: /Syncthing .*answered with an answer of another shape for \/rest\/db\/need.*not synced/is,
  },
];

void test.each(NEED_FAILURES, ({ answer, needAnswer, note }) =>
  test(`a need list that answers with ${answer} gets a note, and MEMORY.md copies still merge`, async () => {
    using home = new TemporaryFiles().directorySync('memory-sync-');
    const root = home.path;
    const memory = join(root, '.claude/projects/-Users-ezz-repo/memory');
    write(join(memory, 'MEMORY.md'), '- [a](a.md) — a\n');
    write(
      join(memory, 'MEMORY.sync-conflict-20261204-135219-RXV5VR6.md'),
      '- [a](a.md) — a\n- [b](b.md) — b\n',
    );
    const fake = syncthing({
      connected: true,
      folders: [{ id: 'claude-home', path: join(root, '.claude') }],
      needAnswer,
    });
    await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
    write(
      join(root, '.config/syncthing/config.xml'),
      configXml(new URL(syncthingApi.origin).host),
    );

    const output = await sessionStart(root);

    assert.match(contextOf(output), note);
    assert.equal(
      readFileSync(join(memory, 'MEMORY.md'), 'utf8'),
      '- [a](a.md) — a\n- [b](b.md) — b\n',
    );
  }),
);

test('a Syncthing that accepts but never answers ends the wait at its limit with a note', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  await using silent = await new HttpServer(() => {
    // Holds every request open, as a wedged Syncthing would.
  }).serve(new TcpEndpoint());
  write(join(root, '.config/syncthing/config.xml'), configXml(new URL(silent.origin).host));

  const output = await sessionStart(root);

  assert.match(contextOf(output), /Syncthing .*did not answer within 10 s.*not synced/is);
});

// What the other machine's live sessions write all the time: never waited for.
const SESSION_TRACES = [
  { kind: 'a transcript', folder: 'claude-home', name: TRANSCRIPT },
  {
    kind: 'a subagent transcript in a session folder',
    folder: 'claude-home',
    name: 'projects/-Users-ezz-repo/0d6f1c2e-5b7a-4e3c-9a1d-2f8b6c4e7a90/subagents/agent-a1b2c3.jsonl',
  },
  {
    kind: "a project's sessions index",
    folder: 'claude-home',
    name: 'projects/-Users-ezz-repo/sessions-index.json',
  },
  {
    kind: 'a file-history file',
    folder: 'claude-home',
    name: 'file-history/0d6f1c2e-5b7a-4e3c-9a1d-2f8b6c4e7a90/3f2a9c1b8e7d6a54@v2',
  },
  {
    kind: 'a tasks file',
    folder: 'claude-home',
    name: 'tasks/0d6f1c2e-5b7a-4e3c-9a1d-2f8b6c4e7a90/1.json',
  },
  {
    kind: 'a file of a ~/.codex/sessions folder',
    folder: 'codex-sessions',
    name: '2026/12/05/rollout-2026-12-05T10-00-00-0d6f1c2e-5b7a-4e3c-9a1d-2f8b6c4e7a90.jsonl',
  },
];

void test.each(SESSION_TRACES, ({ kind, folder, name }) =>
  test(`a needed file that is ${kind} is not waited for, with nothing said`, async () => {
    using home = new TemporaryFiles().directorySync('memory-sync-');
    const root = home.path;
    const fake = syncthing({
      connected: true,
      folders: [
        { id: 'claude-home', path: join(root, '.claude') },
        { id: 'codex-sessions', path: join(root, '.codex/sessions') },
      ],
      needs: { [folder]: [{ queued: [name] }] },
    });
    await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
    write(
      join(root, '.config/syncthing/config.xml'),
      configXml(new URL(syncthingApi.origin).host),
    );

    const output = await sessionStart(root);

    assert.equal(output, null);
    // One look at the memory and setup folder; a sessions-only folder is never asked.
    assert.deepEqual(needRequests(fake.requests), ['claude-home']);
  }),
);

test('needed folders of the memory path are not waited for, with nothing said', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  // The folder entries of the captured need list; the files inside them are listed apart.
  const fake = syncthing({
    connected: true,
    folders: [{ id: 'claude-home', path: join(root, '.claude') }],
    needs: {
      'claude-home': [
        {
          rest: [
            directory('projects'),
            directory('projects/-Users-x'),
            directory('projects/-Users-x/memory'),
          ],
        },
      ],
    },
  });
  await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
  write(
    join(root, '.config/syncthing/config.xml'),
    configXml(new URL(syncthingApi.origin).host),
  );

  const output = await sessionStart(root);

  assert.equal(output, null);
  assert.deepEqual(needRequests(fake.requests), ['claude-home']);
});

// A memory or setup file the other machine changed, still on its way while its live
// sessions keep appending to their transcripts, there and in ~/.codex/sessions: the folder
// needs `waiting` until the file lands, and `landed` after.
const MEMORY_FILE = 'projects/-Users-ezz-repo/memory/design.md';
const SETUP_FILES: {
  kind: string;
  folder: { id: string; path: string };
  waiting: Need;
  landed: Need;
}[] = [
  {
    kind: 'memory file',
    folder: { id: 'claude-home', path: '.claude' },
    waiting: { progress: [TRANSCRIPT], queued: [MEMORY_FILE] },
    landed: { progress: [TRANSCRIPT] },
  },
  {
    kind: 'memory file that Syncthing is pulling now',
    folder: { id: 'claude-home', path: '.claude' },
    waiting: { progress: [MEMORY_FILE], queued: [TRANSCRIPT] },
    landed: { queued: [TRANSCRIPT] },
  },
  {
    kind: 'deletion of a memory file',
    folder: { id: 'claude-home', path: '.claude' },
    waiting: { progress: [TRANSCRIPT], queued: [deletedFile(MEMORY_FILE)] },
    landed: { progress: [TRANSCRIPT] },
  },
  {
    kind: 'memory file of a folder whose path is written with ~',
    folder: { id: 'claude-home', path: '~/.claude' },
    waiting: { progress: [TRANSCRIPT], queued: [MEMORY_FILE] },
    landed: { progress: [TRANSCRIPT] },
  },
  {
    kind: 'setup file in ~/.agents',
    folder: { id: 'agents', path: '.agents' },
    waiting: { queued: ['skills/rex/SKILL.md'] },
    landed: {},
  },
  {
    kind: 'file in ~/.agents with the path of a ~/.claude session trace',
    folder: { id: 'agents', path: '.agents' },
    waiting: { rest: ['projects/x/y.md'] },
    landed: {},
  },
];

void test.each(SETUP_FILES, ({ kind, folder, waiting, landed }) =>
  test(`a needed ${kind} is waited for until Syncthing no longer needs it`, async () => {
    using home = new TemporaryFiles().directorySync('memory-sync-');
    const root = home.path;
    const memory = join(root, '.claude/projects/-Users-ezz-repo/memory');
    write(join(memory, 'MEMORY.md'), '- [a](a.md) — a\n');
    const path = folder.path.startsWith('~') ? folder.path : join(root, folder.path);
    const fake = syncthing({
      connected: true,
      folders: [
        { id: 'codex-sessions', path: join(root, '.codex/sessions') },
        { id: folder.id, path },
      ],
      needs: {
        'codex-sessions': [{ progress: ['2026/12/05/rollout-2026-12-05T10-00-00.jsonl'] }],
        [folder.id]: [waiting, waiting, landed],
      },
      // The pulled file lands on disk as it leaves the need list.
      onPoll: (polled, poll) => {
        if (polled === folder.id && poll === 3)
          write(
            join(memory, 'MEMORY.sync-conflict-20261204-135219-RXV5VR6.md'),
            '- [a](a.md) — a\n- [f](f.md) — f\n',
          );
      },
    });
    await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
    write(
      join(root, '.config/syncthing/config.xml'),
      configXml(new URL(syncthingApi.origin).host),
    );

    const output = await sessionStart(root);

    assert.equal(
      readFileSync(join(memory, 'MEMORY.md'), 'utf8'),
      '- [a](a.md) — a\n- [f](f.md) — f\n',
    );
    assert.deepEqual(readdirSync(memory), ['MEMORY.md']);
    assert.doesNotMatch(contextOf(output), /still pulling|stale|did not answer/);
  }),
);

test('a memory file on the second page of the need list is waited for', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  const memory = join(root, '.claude/projects/-Users-ezz-repo/memory');
  write(join(memory, 'MEMORY.md'), '- [a](a.md) — a\n');
  // A full first page of transcripts, then the memory file.
  const transcripts = (perpage: number) =>
    Array.from({ length: perpage }, (_, index) => `projects/-Users-ezz-repo/${index}.jsonl`);
  const fake = syncthing({
    connected: true,
    folders: [{ id: 'claude-home', path: join(root, '.claude') }],
    needs: {
      'claude-home': [
        (perpage) => ({ queued: transcripts(perpage), rest: ['projects/-Users-ezz-repo/memory/design.md'] }),
        (perpage) => ({ queued: transcripts(perpage), rest: ['projects/-Users-ezz-repo/memory/design.md'] }),
        (perpage) => ({ queued: transcripts(perpage) }),
      ],
    },
    onPoll: (_folder, poll) => {
      if (poll === 3)
        write(
          join(memory, 'MEMORY.sync-conflict-20261204-135219-RXV5VR6.md'),
          '- [a](a.md) — a\n- [p](p.md) — p\n',
        );
    },
  });
  await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
  write(
    join(root, '.config/syncthing/config.xml'),
    configXml(new URL(syncthingApi.origin).host),
  );

  const output = await sessionStart(root);

  assert.equal(
    readFileSync(join(memory, 'MEMORY.md'), 'utf8'),
    '- [a](a.md) — a\n- [p](p.md) — p\n',
  );
  assert.doesNotMatch(contextOf(output), /still pulling|stale|did not answer/);
});

test('memory and setup files still needed at the limit end the wait with a note per folder', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  const fake = syncthing({
    connected: true,
    folders: [
      { id: 'claude-home', path: join(root, '.claude') },
      { id: 'agents', path: join(root, '.agents') },
    ],
    needs: {
      'claude-home': [
        {
          progress: [TRANSCRIPT],
          queued: ['projects/-Users-ezz-repo/memory/design.md', 'tasks/a/1.json'],
        },
      ],
      agents: [{ queued: ['skills/rex/SKILL.md', 'skills/rex/scripts/run.ts'] }],
    },
  });
  await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
  write(
    join(root, '.config/syncthing/config.xml'),
    configXml(new URL(syncthingApi.origin).host),
  );

  const output = await sessionStart(root);

  assert.match(
    contextOf(output),
    /claude-home was still pulling 1 memory and setup files, agents was still pulling 2 memory and setup files after 10 s.*incomplete/is,
  );
});

test('a machine without Syncthing and nothing to merge starts the session with no output', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  write(join(home.path, '.claude/projects/-repo/memory/MEMORY.md'), '- [a](a.md) — a\n');

  const output = await sessionStart(home.path);

  assert.equal(output, null);
});

test('a machine without Syncthing still merges the MEMORY.md copies on disk', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const memory = join(home.path, '.claude/projects/-Users-ezz-repo/memory');
  write(join(memory, 'MEMORY.md'), '- [a](a.md) — a\n');
  write(
    join(memory, 'MEMORY.sync-conflict-20261204-135219-RXV5VR6.md'),
    '- [a](a.md) — a\n- [h](h.md) — h\n',
  );

  const output = await sessionStart(home.path);

  assert.equal(
    readFileSync(join(memory, 'MEMORY.md'), 'utf8'),
    '- [a](a.md) — a\n- [h](h.md) — h\n',
  );
  assert.doesNotMatch(contextOf(output), /Syncthing/);
});

test('MEMORY.md conflict copies add their missing lines in the order they were made, then go', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  const memory = join(root, '.claude/projects/-Users-ezz-repo/memory');
  write(join(memory, 'MEMORY.md'), '- [a](a.md) — a\n- [b](b.md) — b\n');
  // Written newest first, so creation order is the reverse of the order they were made in.
  const copies = [
    { made: '160000', lines: '- [f](f.md) — f\n' },
    { made: '150000', lines: '- [e](e.md) — e\n' },
    { made: '140102', lines: '- [a](a.md) — a\n- [d](d.md) — d\n' },
    { made: '135219', lines: '- [b](b.md) — b\n- [c](c.md) — c\n' },
  ];
  for (const { made, lines } of copies)
    write(join(memory, `MEMORY.sync-conflict-20261204-${made}-RXV5VR6.md`), lines);
  const fake = syncthing({
    connected: true,
    folders: [{ id: 'claude-home', path: join(root, '.claude') }],
  });
  await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
  write(
    join(root, '.config/syncthing/config.xml'),
    configXml(new URL(syncthingApi.origin).host),
  );

  const output = await sessionStart(root);

  assert.equal(
    readFileSync(join(memory, 'MEMORY.md'), 'utf8'),
    '- [a](a.md) — a\n- [b](b.md) — b\n- [c](c.md) — c\n- [d](d.md) — d\n- [e](e.md) — e\n- [f](f.md) — f\n',
  );
  assert.deepEqual(readdirSync(memory), ['MEMORY.md']);
  const context = contextOf(output);
  assert.match(context, /-Users-ezz-repo\/memory\/MEMORY\.md/);
  for (const letter of ['c', 'd', 'e', 'f'])
    assert.match(context, new RegExp(`- \\[${letter}\\]\\(${letter}\\.md\\) — ${letter}`));
});

const INDEX_SHAPES = [
  {
    shape: 'an index without a final newline',
    index: '- [a](a.md) — a',
    merged: '- [a](a.md) — a\n- [b](b.md) — b\n',
  },
  {
    shape: 'a memory folder without MEMORY.md',
    index: undefined,
    merged: '- [a](a.md) — a\n- [b](b.md) — b\n',
  },
];

void test.each(INDEX_SHAPES, ({ shape, index, merged }) =>
  test(`a MEMORY.md conflict copy merges into ${shape}`, async () => {
    using home = new TemporaryFiles().directorySync('memory-sync-');
    const memory = join(home.path, '.claude/projects/-Users-ezz-repo/memory');
    if (index !== undefined) write(join(memory, 'MEMORY.md'), index);
    write(
      join(memory, 'MEMORY.sync-conflict-20261204-135219-RXV5VR6.md'),
      '- [a](a.md) — a\n- [b](b.md) — b\n',
    );

    await sessionStart(home.path);

    assert.equal(readFileSync(join(memory, 'MEMORY.md'), 'utf8'), merged);
    assert.deepEqual(readdirSync(memory), ['MEMORY.md']);
  }),
);

test('a MEMORY.md conflict copy with nothing new goes, with the index unchanged and nothing said', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  const memory = join(root, '.claude/projects/-Users-ezz-repo/memory');
  write(join(memory, 'MEMORY.md'), '- [a](a.md) — a\n- [b](b.md) — b\n');
  write(join(memory, 'MEMORY.sync-conflict-20261204-135219-RXV5VR6.md'), '- [b](b.md) — b\n');
  const fake = syncthing({
    connected: true,
    folders: [{ id: 'claude-home', path: join(root, '.claude') }],
  });
  await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
  write(
    join(root, '.config/syncthing/config.xml'),
    configXml(new URL(syncthingApi.origin).host),
  );

  const output = await sessionStart(root);

  assert.equal(output, null);
  assert.equal(
    readFileSync(join(memory, 'MEMORY.md'), 'utf8'),
    '- [a](a.md) — a\n- [b](b.md) — b\n',
  );
  assert.deepEqual(readdirSync(memory), ['MEMORY.md']);
});

test('a MEMORY.md conflict copy in another project than the session is merged too', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  const session = join(root, 'Desktop/experiments/zukhruf');
  mkdirSync(session, { recursive: true });
  const other = join(root, '.claude/projects/-Users-ezz-Desktop-elt/memory');
  write(join(other, 'MEMORY.md'), '- [a](a.md) — a\n');
  write(
    join(other, 'MEMORY.sync-conflict-20261204-135219-RXV5VR6.md'),
    '- [a](a.md) — a\n- [e](e.md) — e\n',
  );
  const fake = syncthing({
    connected: true,
    folders: [{ id: 'claude-home', path: join(root, '.claude') }],
  });
  await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
  write(
    join(root, '.config/syncthing/config.xml'),
    configXml(new URL(syncthingApi.origin).host),
  );

  await sessionStart(root, session);

  assert.equal(
    readFileSync(join(other, 'MEMORY.md'), 'utf8'),
    '- [a](a.md) — a\n- [e](e.md) — e\n',
  );
  assert.deepEqual(readdirSync(other), ['MEMORY.md']);
});

// Ezz (2026-12-04): no AI in conflict handling. The same repo never runs on both machines,
// so a conflict copy of any file but MEMORY.md is left as Syncthing keeps it.
const OTHER_CONFLICTS = [
  {
    kind: 'a memory topic file',
    path: '.claude/projects/-Users-ezz-repo/memory/design.sync-conflict-20261204-135219-RXV5VR6.md',
  },
  {
    kind: 'settings.json',
    path: '.claude/settings.sync-conflict-20261204-135219-RXV5VR6.json',
  },
  {
    kind: 'a file in ~/.agents',
    path: '.agents/skills/rex/SKILL.sync-conflict-20261204-135219-RXV5VR6.md',
  },
];

void test.each(OTHER_CONFLICTS, ({ kind, path }) =>
  test(`a conflict copy of ${kind} is left to Syncthing, with nothing said`, async () => {
    using home = new TemporaryFiles().directorySync('memory-sync-');
    const root = home.path;
    const fake = syncthing({
      connected: true,
      folders: [
        { id: 'claude-home', path: join(root, '.claude') },
        { id: 'agents', path: join(root, '.agents') },
      ],
    });
    await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
    write(
      join(root, '.config/syncthing/config.xml'),
      configXml(new URL(syncthingApi.origin).host),
    );
    write(join(root, path), "the other machine's version\n");

    const output = await sessionStart(root);

    assert.equal(output, null);
    assert.equal(readFileSync(join(root, path), 'utf8'), "the other machine's version\n");
  }),
);

test('a session in sync with no conflict copies gets no output', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  const fake = syncthing({
    connected: true,
    folders: [{ id: 'claude-home', path: join(root, '.claude') }],
  });
  await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
  write(
    join(root, '.config/syncthing/config.xml'),
    configXml(new URL(syncthingApi.origin).host),
  );
  write(join(root, '.claude/projects/-Users-ezz-repo/memory/MEMORY.md'), '- [a](a.md) — a\n');

  const output = await sessionStart(root);

  assert.equal(output, null);
});

test('the committed bundle is what build.ts makes of the source', async () => {
  assert.deepEqual(await staleFiles(options), [], 'bundle/ is stale: run npm run build');
});

// Runs a copy of bundle/ with no node_modules anywhere above it, so a missed
// dependency fails here: the answers it reads from Syncthing go through zod.
test('the bundle runs alone, with no node_modules, waits for Syncthing and merges a MEMORY.md copy', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = join(home.path, 'home');
  const fake = syncthing({
    connected: true,
    folders: [{ id: 'claude-home', path: join(root, '.claude') }],
  });
  await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
  write(
    join(root, '.config/syncthing/config.xml'),
    configXml(new URL(syncthingApi.origin).host),
  );
  const memory = join(root, '.claude/projects/-Users-ezz-repo/memory');
  write(join(memory, 'MEMORY.md'), '- [a](a.md) — a\n');
  write(
    join(memory, 'MEMORY.sync-conflict-20261204-135219-RXV5VR6.md'),
    '- [a](a.md) — a\n- [h](h.md) — h\n',
  );
  const alone = join(home.path, 'plugin');
  cpSync(new URL('./bundle', import.meta.url).pathname, alone, { recursive: true });

  await sessionStart(root, root, join(alone, 'memory-sync.mjs'));

  assert.deepEqual(needRequests(fake.requests), ['claude-home']);
  assert.equal(readFileSync(join(memory, 'MEMORY.md'), 'utf8'), '- [a](a.md) — a\n- [h](h.md) — h\n');
});
