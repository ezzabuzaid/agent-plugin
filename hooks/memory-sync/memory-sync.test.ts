import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';
import { TcpEndpoint } from '@zukhruf/net';
import { HttpServer } from '@zukhruf/net/http';
import { test } from '@zukhruf/parameterized-test';

const run = promisify(execFile);
const SCRIPT = new URL('./memory-sync.ts', import.meta.url).pathname;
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
const DB_STATUS = {
  globalFiles: 0,
  localFiles: 0,
  needFiles: 0,
  needBytes: 0,
  needDeletes: 0,
  needTotalItems: 0,
  inSyncFiles: 0,
  pullErrors: 0,
  state: 'idle',
  stateChanged: '2026-12-04T17:12:39+03:00',
  errors: 0,
  version: 0,
  sequence: 0,
};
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

type FolderStatus = { state: string; needFiles: number };

// Syncthing's REST API as the hook reads it: it answers only the requests it knows, and
// only with the API key, so a wrong endpoint or a missing key fails the test. Each folder
// answers its statuses in turn, then keeps the last one. `requests` records what came in.
function syncthing(options: {
  connected: boolean;
  folders: { id: string; path: string }[];
  statuses?: Record<string, FolderStatus[]>;
  onStatus?: (folder: string, served: number) => void;
}) {
  const served = new Map<string, number>();
  const requests: string[] = [];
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
    if (
      url.pathname === '/rest/db/status' &&
      options.folders.some((known) => known.id === folder)
    ) {
      const list = options.statuses?.[folder] ?? [{ state: 'idle', needFiles: 0 }];
      const count = (served.get(folder) ?? 0) + 1;
      served.set(folder, count);
      options.onStatus?.(folder, count);
      return json({ ...DB_STATUS, ...list[Math.min(count, list.length) - 1] });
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
async function sessionStart(home: string, cwd = home): Promise<HookOutput | null> {
  const child = run(process.execPath, [SCRIPT], {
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
    assert.deepEqual(
      fake.requests.filter((url) => url.startsWith('/rest/db/status')),
      [],
    );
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

test('a folder still pulling at the limit ends the wait with a still-syncing note', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  const fake = syncthing({
    connected: true,
    folders: [{ id: 'claude-home', path: join(root, '.claude') }],
    statuses: { 'claude-home': [{ state: 'syncing', needFiles: 3 }] },
  });
  await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
  write(
    join(root, '.config/syncthing/config.xml'),
    configXml(new URL(syncthingApi.origin).host),
  );

  const output = await sessionStart(root);

  assert.match(
    contextOf(output),
    /claude-home was still pulling 3 files after 10 s.*incomplete/is,
  );
});

test('conflict copies that land while the folder pulls are merged once it is idle', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  const memory = join(root, '.claude/projects/-Users-ezz-repo/memory');
  write(join(memory, 'MEMORY.md'), '- [a](a.md) — a\n');
  const fake = syncthing({
    connected: true,
    folders: [{ id: 'claude-home', path: join(root, '.claude') }],
    statuses: {
      'claude-home': [
        { state: 'syncing', needFiles: 1 },
        { state: 'syncing', needFiles: 1 },
        { state: 'idle', needFiles: 0 },
      ],
    },
    // The pulled file lands on disk as the folder turns idle.
    onStatus: (_folder, served) => {
      if (served === 3)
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
});

test('the wait covers every shared folder, not only the first', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  const memory = join(root, '.claude/projects/-Users-ezz-repo/memory');
  write(join(memory, 'MEMORY.md'), '- [a](a.md) — a\n');
  const fake = syncthing({
    connected: true,
    folders: [
      { id: 'claude-home', path: join(root, '.claude') },
      { id: 'agents', path: join(root, '.agents') },
    ],
    statuses: {
      agents: [
        { state: 'syncing', needFiles: 2 },
        { state: 'syncing', needFiles: 1 },
        { state: 'idle', needFiles: 0 },
      ],
    },
    // The last file of the second folder lands as it turns idle.
    onStatus: (folder, served) => {
      if (folder === 'agents' && served === 3)
        write(
          join(memory, 'MEMORY.sync-conflict-20261204-135219-RXV5VR6.md'),
          '- [a](a.md) — a\n- [g](g.md) — g\n',
        );
    },
  });
  await using syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
  write(
    join(root, '.config/syncthing/config.xml'),
    configXml(new URL(syncthingApi.origin).host),
  );

  await sessionStart(root);

  assert.equal(
    readFileSync(join(memory, 'MEMORY.md'), 'utf8'),
    '- [a](a.md) — a\n- [g](g.md) — g\n',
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

// The shipped .stignore of ~/.claude (machines repo, modules/syncthing/), in part.
const CLAUDE_HOME_IGNORES = `// Only what is named with ! is shared.
/hooks/*.log
!/CLAUDE.md
!/settings.json
!/skills
!/hooks
!/plans
!/projects/*/memory
*
`;

// The shipped .stignore of ~/.agents.
const AGENTS_IGNORES = `node_modules
.cache
*.log
`;

async function sharedFolders(root: string) {
  write(join(root, '.claude/.stignore'), CLAUDE_HOME_IGNORES);
  write(join(root, '.agents/.stignore'), AGENTS_IGNORES);
  const fake = syncthing({
    connected: true,
    folders: [
      { id: 'claude-home', path: join(root, '.claude') },
      { id: 'agents', path: join(root, '.agents') },
    ],
  });
  const syncthingApi = await new HttpServer(fake.handler).serve(new TcpEndpoint());
  write(
    join(root, '.config/syncthing/config.xml'),
    configXml(new URL(syncthingApi.origin).host),
  );
  return syncthingApi;
}

const LISTED_CONFLICTS = [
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

void test.each(LISTED_CONFLICTS, ({ kind, path }) =>
  test(`a conflict copy of ${kind} is listed for Claude to merge, and kept`, async () => {
    using home = new TemporaryFiles().directorySync('memory-sync-');
    const root = home.path;
    await using _syncthingApi = await sharedFolders(root);
    write(join(root, path), "the other machine's version\n");

    const output = await sessionStart(root);

    assert.ok(contextOf(output).includes(join(root, path)), contextOf(output));
    assert.match(contextOf(output), /Merge each copy into the file it is named after, then delete the copy/);
    assert.equal(readFileSync(join(root, path), 'utf8'), "the other machine's version\n");
  }),
);

const UNSHARED_COPIES = [
  {
    kind: 'a transcript, which ~/.claude does not share',
    path: '.claude/projects/-Users-ezz-repo/s1.sync-conflict-20261204-135219-RXV5VR6.jsonl',
  },
  {
    kind: 'a file in node_modules of ~/.agents',
    path: '.agents/skills/m/node_modules/p/i.sync-conflict-20261204-135219-RXV5VR6.js',
  },
  {
    kind: 'a log, which ~/.agents does not share',
    path: '.agents/skills/m/run.sync-conflict-20261204-135219-RXV5VR6.log',
  },
];

void test.each(UNSHARED_COPIES, ({ kind, path }) =>
  test(`a file named like a conflict copy in ${kind} is not listed`, async () => {
    using home = new TemporaryFiles().directorySync('memory-sync-');
    const root = home.path;
    await using _syncthingApi = await sharedFolders(root);
    write(join(root, path), 'not shared\n');

    const output = await sessionStart(root);

    assert.equal(output, null);
  }),
);

test('a session in sync with no conflict copies gets no output', async () => {
  using home = new TemporaryFiles().directorySync('memory-sync-');
  const root = home.path;
  await using _syncthingApi = await sharedFolders(root);
  write(join(root, '.claude/projects/-Users-ezz-repo/memory/MEMORY.md'), '- [a](a.md) — a\n');

  const output = await sessionStart(root);

  assert.equal(output, null);
});
