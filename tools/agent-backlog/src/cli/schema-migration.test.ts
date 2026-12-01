import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';
import { open } from '@zukhruf/sqlite-open';

import { BacklogRepository } from '../database/backlog-repository.ts';

const CLI = fileURLToPath(new URL('../cli.ts', import.meta.url));

// The readiness tables as schemas 4 to 6 held them (git history of
// src/database/schema.ts).
const READINESS_TABLES_SQL = `
  CREATE TABLE blocked_by_conditions (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES backlog_items(id) ON DELETE CASCADE,
    blocking_item_id INTEGER NOT NULL REFERENCES backlog_items(id) ON DELETE RESTRICT,
    created_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
    UNIQUE (item_id, blocking_item_id),
    CHECK (item_id <> blocking_item_id)
  ) STRICT;
  CREATE INDEX blocked_by_conditions_blocking_idx
  ON blocked_by_conditions (blocking_item_id);
  CREATE TABLE published_conditions (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES backlog_items(id) ON DELETE CASCADE,
    package_name TEXT NOT NULL CHECK (length(trim(package_name)) > 0),
    version_range TEXT NOT NULL CHECK (length(trim(version_range)) > 0),
    created_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
    UNIQUE (item_id, package_name, version_range)
  ) STRICT;
  CREATE TABLE published_checks (
    condition_id INTEGER PRIMARY KEY REFERENCES published_conditions(id) ON DELETE CASCADE,
    state TEXT NOT NULL CHECK (state IN ('met', 'not-met', 'unknown')),
    detail TEXT NOT NULL,
    checked_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
  ) STRICT;
  CREATE TABLE clean_conditions (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES backlog_items(id) ON DELETE CASCADE,
    repository_id INTEGER NOT NULL REFERENCES repositories(id) ON DELETE RESTRICT,
    glob TEXT NOT NULL CHECK (length(trim(glob)) > 0),
    created_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
    UNIQUE (item_id, repository_id, glob)
  ) STRICT;
  CREATE TABLE clean_checks (
    condition_id INTEGER PRIMARY KEY REFERENCES clean_conditions(id) ON DELETE CASCADE,
    state TEXT NOT NULL CHECK (state IN ('met', 'not-met', 'unknown')),
    detail TEXT NOT NULL,
    checked_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
  ) STRICT;
  CREATE TABLE until_conditions (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES backlog_items(id) ON DELETE CASCADE,
    text TEXT NOT NULL CHECK (length(trim(text)) > 0),
    created_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
  ) STRICT;
  CREATE TABLE until_met (
    condition_id INTEGER PRIMARY KEY REFERENCES until_conditions(id) ON DELETE CASCADE,
    note TEXT NOT NULL CHECK (length(trim(note)) > 0),
    met_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
  ) STRICT;
  CREATE TABLE decision_conditions (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES backlog_items(id) ON DELETE CASCADE,
    question TEXT NOT NULL CHECK (length(trim(question)) > 0),
    created_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
  ) STRICT;
  CREATE TABLE decision_answers (
    condition_id INTEGER PRIMARY KEY REFERENCES decision_conditions(id) ON DELETE CASCADE,
    answer TEXT NOT NULL CHECK (length(trim(answer)) > 0),
    answered_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
  ) STRICT;
  CREATE INDEX clean_conditions_repository_idx ON clean_conditions (repository_id);
  CREATE INDEX until_conditions_item_idx ON until_conditions (item_id);
  CREATE INDEX decision_conditions_item_idx ON decision_conditions (item_id);
  CREATE TABLE ready_marks (
    item_id INTEGER PRIMARY KEY REFERENCES backlog_items(id) ON DELETE CASCADE,
    marked_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
  ) STRICT;
`;

// The schema-4 SQL as schema.ts held it before schema 5 (git history of
// src/database/schema.ts). No operation of this build writes a schema-4 file,
// so each test writes one directly: platform setup, the one exception to
// arranging state through the CLI.
const SCHEMA_4_SQL = `
  CREATE TABLE repositories (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    git_common_directory TEXT NOT NULL UNIQUE
      CHECK (length(trim(git_common_directory)) > 0),
    created_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
    last_seen_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
  ) STRICT;
  CREATE INDEX repositories_last_seen_idx ON repositories (last_seen_at_ms DESC);

  CREATE TABLE backlog_items (
    id INTEGER PRIMARY KEY,
    repository_id INTEGER NOT NULL REFERENCES repositories(id) ON DELETE RESTRICT,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    description TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL CHECK (kind IN ('feature', 'defect', 'risk', 'debt')),
    work_type TEXT NOT NULL
      CHECK (work_type IN ('business', 'internal', 'change', 'unplanned')),
    source TEXT,
    created_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
    updated_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
    completed_at_ms INTEGER,
    status TEXT GENERATED ALWAYS AS (
      CASE WHEN completed_at_ms IS NULL THEN 'open' ELSE 'done' END
    ) STORED
  ) STRICT;
  CREATE INDEX backlog_items_repository_status_idx
  ON backlog_items (repository_id, status, updated_at_ms DESC);
  CREATE INDEX backlog_items_repository_kind_idx
  ON backlog_items (repository_id, kind, status);
  CREATE INDEX backlog_items_repository_work_type_idx
  ON backlog_items (repository_id, work_type, status);
  CREATE INDEX backlog_items_global_status_idx
  ON backlog_items (status, updated_at_ms DESC);

  CREATE VIEW backlog AS
  SELECT items.id, repositories.id AS repository_id,
    repositories.name AS repository_name, repositories.git_common_directory,
    items.title, items.description, items.kind, items.work_type, items.status,
    items.source, items.created_at_ms, items.updated_at_ms, items.completed_at_ms
  FROM backlog_items AS items
  JOIN repositories ON repositories.id = items.repository_id;

  CREATE VIEW repository_backlog_summary AS
  SELECT repositories.id, repositories.name, repositories.git_common_directory,
    repositories.created_at_ms, repositories.last_seen_at_ms,
    COUNT(backlog_items.id) AS total_count,
    COUNT(backlog_items.id) FILTER (WHERE backlog_items.status = 'open') AS open_count,
    COUNT(backlog_items.id) FILTER (WHERE backlog_items.status = 'done') AS done_count,
    COUNT(backlog_items.id) FILTER (
      WHERE backlog_items.kind = 'defect' AND backlog_items.status = 'open'
    ) AS open_defect_count,
    MAX(backlog_items.updated_at_ms) AS last_item_update_ms
  FROM repositories
  LEFT JOIN backlog_items ON backlog_items.repository_id = repositories.id
  GROUP BY repositories.id;

  CREATE VIRTUAL TABLE backlog_items_fts USING fts5(
    title, description, source,
    content = 'backlog_items', content_rowid = 'id',
    tokenize = 'unicode61 remove_diacritics 2'
  );

  CREATE TRIGGER backlog_items_touch
  AFTER UPDATE OF repository_id, title, description, kind, work_type, source,
    completed_at_ms
  ON backlog_items FOR EACH ROW
  BEGIN
    UPDATE backlog_items
    SET updated_at_ms = CAST(unixepoch('subsec') * 1000 AS INTEGER)
    WHERE id = NEW.id;
  END;
  CREATE TRIGGER backlog_items_fts_insert AFTER INSERT ON backlog_items
  BEGIN
    INSERT INTO backlog_items_fts (rowid, title, description, source)
    VALUES (NEW.id, NEW.title, NEW.description, NEW.source);
  END;
  CREATE TRIGGER backlog_items_fts_delete AFTER DELETE ON backlog_items
  BEGIN
    INSERT INTO backlog_items_fts (backlog_items_fts, rowid, title, description, source)
    VALUES ('delete', OLD.id, OLD.title, OLD.description, OLD.source);
  END;
  CREATE TRIGGER backlog_items_fts_update
  AFTER UPDATE OF title, description, source ON backlog_items
  BEGIN
    INSERT INTO backlog_items_fts (backlog_items_fts, rowid, title, description, source)
    VALUES ('delete', OLD.id, OLD.title, OLD.description, OLD.source);
    INSERT INTO backlog_items_fts (rowid, title, description, source)
    VALUES (NEW.id, NEW.title, NEW.description, NEW.source);
  END;

  ${READINESS_TABLES_SQL}
  PRAGMA user_version = 4;
`;

// The schema-6 SQL as schema.ts held it before schema 7 (git history of
// src/database/schema.ts), written directly for the same reason as schema 4.
const SCHEMA_6_SQL = `
  CREATE TABLE repositories (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    git_common_directory TEXT NOT NULL UNIQUE
      CHECK (length(trim(git_common_directory)) > 0),
    created_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
    last_seen_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
  ) STRICT;
  CREATE INDEX repositories_last_seen_idx ON repositories (last_seen_at_ms DESC);

  CREATE TABLE backlog_items (
    id INTEGER PRIMARY KEY,
    repository_id INTEGER NOT NULL REFERENCES repositories(id) ON DELETE RESTRICT,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    description TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL CHECK (kind IN ('feature', 'defect', 'risk', 'debt')),
    work_type TEXT NOT NULL
      CHECK (work_type IN ('business', 'internal', 'change', 'unplanned')),
    source TEXT,
    created_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
    updated_at_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
    completed_at_ms INTEGER,
    status TEXT GENERATED ALWAYS AS (
      CASE WHEN completed_at_ms IS NULL THEN 'open' ELSE 'done' END
    ) STORED,
    version INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE INDEX backlog_items_repository_status_idx
  ON backlog_items (repository_id, status, updated_at_ms DESC);
  CREATE INDEX backlog_items_repository_kind_idx
  ON backlog_items (repository_id, kind, status);
  CREATE INDEX backlog_items_repository_work_type_idx
  ON backlog_items (repository_id, work_type, status);
  CREATE INDEX backlog_items_global_status_idx
  ON backlog_items (status, updated_at_ms DESC);

  CREATE INDEX backlog_items_version_idx ON backlog_items (version);
  CREATE TABLE backlog_version (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    value INTEGER NOT NULL
  ) STRICT;
  INSERT INTO backlog_version (id, value) VALUES (1, 0);
  CREATE TABLE backlog_item_tombstones (
    item_id INTEGER PRIMARY KEY,
    version INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX backlog_item_tombstones_version_idx
  ON backlog_item_tombstones (version);
  CREATE TRIGGER backlog_items_version_insert AFTER INSERT ON backlog_items
  BEGIN
    UPDATE backlog_version SET value = value + 1 WHERE id = 1;
    UPDATE backlog_items
    SET version = (SELECT value FROM backlog_version WHERE id = 1)
    WHERE id = NEW.id;
    DELETE FROM backlog_item_tombstones WHERE item_id = NEW.id;
  END;
  CREATE TRIGGER backlog_items_version_delete AFTER DELETE ON backlog_items
  BEGIN
    UPDATE backlog_version SET value = value + 1 WHERE id = 1;
    INSERT INTO backlog_item_tombstones (item_id, version)
    VALUES (OLD.id, (SELECT value FROM backlog_version WHERE id = 1))
    ON CONFLICT (item_id) DO UPDATE SET version = excluded.version;
  END;

  CREATE VIEW backlog AS
  SELECT items.id, repositories.id AS repository_id,
    repositories.name AS repository_name, repositories.git_common_directory,
    items.title, items.description, items.kind, items.work_type, items.status,
    items.source, items.created_at_ms, items.updated_at_ms, items.completed_at_ms
  FROM backlog_items AS items
  JOIN repositories ON repositories.id = items.repository_id;

  CREATE VIEW repository_backlog_summary AS
  SELECT repositories.id, repositories.name, repositories.git_common_directory,
    repositories.created_at_ms, repositories.last_seen_at_ms,
    COUNT(backlog_items.id) AS total_count,
    COUNT(backlog_items.id) FILTER (WHERE backlog_items.status = 'open') AS open_count,
    COUNT(backlog_items.id) FILTER (WHERE backlog_items.status = 'done') AS done_count,
    COUNT(backlog_items.id) FILTER (
      WHERE backlog_items.kind = 'defect' AND backlog_items.status = 'open'
    ) AS open_defect_count,
    MAX(backlog_items.updated_at_ms) AS last_item_update_ms
  FROM repositories
  LEFT JOIN backlog_items ON backlog_items.repository_id = repositories.id
  GROUP BY repositories.id;

  CREATE TRIGGER backlog_items_touch
  AFTER UPDATE OF repository_id, title, description, kind, work_type, source,
    completed_at_ms
  ON backlog_items FOR EACH ROW
  BEGIN
    UPDATE backlog_version SET value = value + 1 WHERE id = 1;
    UPDATE backlog_items
    SET
      updated_at_ms = CAST(unixepoch('subsec') * 1000 AS INTEGER),
      version = (SELECT value FROM backlog_version WHERE id = 1)
    WHERE id = NEW.id;
  END;

  ${READINESS_TABLES_SQL}

  PRAGMA user_version = 6;
`;

// A schema-4 backlog in WAL mode, as the live file is, with two items whose
// ids have gaps, as deletes leave them: #3 and #7, #7 done.
async function schema4Backlog(home: string) {
  const directory = join(home, '.agent-backlog');
  await mkdir(directory);
  // An owner's open sets the write-ahead log.
  using database = open(join(directory, 'backlog.sqlite'));
  database.exec(SCHEMA_4_SQL);
  database.exec(`
    INSERT INTO repositories (id, name, git_common_directory)
    VALUES (1, 'old', '/nowhere/old/.git');
    INSERT INTO backlog_items (id, repository_id, title, kind, work_type)
    VALUES (3, 1, 'stale session sign-out', 'defect', 'unplanned'),
           (7, 1, 'zebra crossing timeout', 'risk', 'internal');
    UPDATE backlog_items SET completed_at_ms = 1 WHERE id = 7;
  `);
  return directory;
}

// HOME points the CLI at a backlog database inside the test's own folder,
// and hides the login Keychain from security(1). The CLI gets no
// OPENROUTER_API_KEY, so a search reaches no OpenRouter. It runs as the
// Claude Code session of `session`, or outside Claude Code without it.
function cliEnvironment(home: string, session?: string) {
  return {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([name]) =>
          name !== 'OPENROUTER_API_KEY' && name !== 'CLAUDE_CODE_SESSION_ID',
      ),
    ),
    HOME: home,
    ...(session === undefined ? {} : { CLAUDE_CODE_SESSION_ID: session }),
  };
}

function agentBacklog(
  home: string,
  cwd: string,
  args: string[],
  session?: string,
) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ['--no-warnings', CLI, ...args],
    { cwd, env: cliEnvironment(home, session), encoding: 'utf8' },
  );
  return { status, stdout, stderr };
}

async function gitRepository(root: string, name: string) {
  const directory = join(root, name);
  await mkdir(directory);
  execFileSync('git', ['init', '--quiet'], { cwd: directory });
  return directory;
}

const ids = (stdout: string) =>
  JSON.parse(stdout)
    .map((item: { id: number }) => item.id)
    .sort((a: number, b: number) => a - b);

test('a schema-4 backlog opens as schema 7 with its items, their ids and their search', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-migration-',
  );
  const home = folder.path;
  await schema4Backlog(home);
  const alpha = await gitRepository(home, 'alpha');

  const opened = agentBacklog(home, alpha, ['list', '--json']);

  assert.equal(opened.status, 0, opened.stderr || opened.stdout);
  const listed = agentBacklog(home, alpha, ['list', '--all-repos', '--json']);
  assert.deepEqual(ids(listed.stdout), [3, 7]);
  const found = agentBacklog(home, alpha, [
    'list',
    '--all-repos',
    '--search',
    'zebra',
    '--json',
  ]);
  assert.deepEqual(ids(found.stdout), [7]);
  const doctor = agentBacklog(home, alpha, ['doctor', '--json']);
  const report = JSON.parse(doctor.stdout);
  assert.equal(report.ok, true, doctor.stdout);
  assert.deepEqual(
    report.checks
      .filter((check: { label: string }) =>
        ['Schema', 'Integrity'].includes(check.label),
      )
      .map((check: { detail: string }) => check.detail),
    ['Version 7', 'PRAGMA integrity_check passed'],
  );
});

// A schema-6 backlog in WAL mode with two items, #3 and #7, #7 done.
async function schema6Backlog(home: string) {
  const directory = join(home, '.agent-backlog');
  await mkdir(directory);
  // An owner's open sets the write-ahead log.
  using database = open(join(directory, 'backlog.sqlite'));
  database.exec(SCHEMA_6_SQL);
  database.exec(`
    INSERT INTO repositories (id, name, git_common_directory)
    VALUES (1, 'old', '/nowhere/old/.git');
    INSERT INTO backlog_items (id, repository_id, title, kind, work_type)
    VALUES (3, 1, 'stale session sign-out', 'defect', 'unplanned'),
           (7, 1, 'zebra crossing timeout', 'risk', 'internal');
    UPDATE backlog_items SET completed_at_ms = 1 WHERE id = 7;
  `);
}

test('a schema-6 backlog opens as schema 7 with its items and no session events, and records the writes of a session after', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-migration-',
  );
  const home = folder.path;
  await schema6Backlog(home);
  const alpha = await gitRepository(home, 'alpha');

  const opened = agentBacklog(home, alpha, [
    'list',
    '--session',
    'session-a',
    '--json',
  ]);

  assert.equal(opened.status, 0, opened.stderr || opened.stdout);
  assert.deepEqual(JSON.parse(opened.stdout), []);
  const listed = agentBacklog(home, alpha, ['list', '--all-repos', '--json']);
  assert.deepEqual(
    JSON.parse(listed.stdout)
      .map((item: { id: number; title: string; status: string }) => [
        item.id,
        item.title,
        item.status,
      ])
      .sort(([a]: [number], [b]: [number]) => a - b),
    [
      [3, 'stale session sign-out', 'open'],
      [7, 'zebra crossing timeout', 'done'],
    ],
  );
  const doctor = agentBacklog(home, alpha, ['doctor', '--json']);
  const report = JSON.parse(doctor.stdout);
  assert.equal(report.ok, true, doctor.stdout);
  assert.deepEqual(
    report.checks
      .filter((check: { label: string }) =>
        ['Schema', 'Integrity'].includes(check.label),
      )
      .map((check: { detail: string }) => check.detail),
    ['Version 7', 'PRAGMA integrity_check passed'],
  );
  const done = agentBacklog(home, alpha, ['done', '3', '--json'], 'session-a');
  assert.equal(done.status, 0, done.stderr || done.stdout);
  const written = agentBacklog(home, alpha, [
    'list',
    '--session',
    'session-a',
    '--all-repos',
    '--json',
  ]);
  assert.deepEqual(
    JSON.parse(written.stdout).map(
      (item: { id: number; sessionEvents: { action: string }[] }) => [
        item.id,
        item.sessionEvents.map((event) => event.action),
      ],
    ),
    [[3, ['done']]],
  );
});

test('after a schema-4 backlog opens, its changes give every old item, then each later write and delete after them', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-migration-',
  );
  const home = folder.path;
  const directory = await schema4Backlog(home);
  const alpha = await gitRepository(home, 'alpha');
  agentBacklog(home, alpha, ['list', '--all-repos', '--json']);
  const changes = (since: number | null) => {
    const repository = new BacklogRepository(directory, { readOnly: true });
    try {
      return [...repository.changes(since)];
    } finally {
      repository.close();
    }
  };

  const old = changes(null);
  const added = agentBacklog(home, alpha, [
    'add',
    'filed after the migration',
    '--kind',
    'debt',
    '--work-type',
    'internal',
    '--json',
  ]);
  agentBacklog(home, alpha, ['done', '3', '--json']);
  agentBacklog(home, alpha, ['remove', '7', '--yes', '--json']);
  const later = changes(old.at(-1)?.version ?? null);

  const shape = (change: (typeof old)[number]) =>
    'deleted' in change
      ? ['deleted', change.deleted.id]
      : [change.id, change.title, change.status];
  assert.deepEqual(old.map(shape), [
    [3, 'stale session sign-out', 'open'],
    [7, 'zebra crossing timeout', 'done'],
  ]);
  assert.equal(added.status, 0, added.stderr || added.stdout);
  // Each write after the migration comes after every old item, in commit
  // order, so a cursor saved at the last old item misses none of them.
  assert.deepEqual(later.map(shape), [
    [JSON.parse(added.stdout).id, 'filed after the migration', 'open'],
    [3, 'stale session sign-out', 'done'],
    ['deleted', 7],
  ]);
  assert.deepEqual(changes(later.at(-1)?.version ?? null), []);
});

test('sessions that wait on a write lock to open a schema-4 backlog all succeed', async () => {
  await using folder = await new TemporaryFiles().directory(
    'agent-backlog-migration-',
  );
  const home = folder.path;
  const directory = await schema4Backlog(home);
  const alpha = await gitRepository(home, 'alpha');
  // Another session holds the write lock, as a session does while it
  // migrates, so every CLI read schema 4 before it waits for the lock.
  const runs: Promise<{ stdout: string }>[] = [];
  {
    using holder = open(join(directory, 'backlog.sqlite'));
    holder.exec('BEGIN IMMEDIATE');

    runs.push(
      ...Array.from({ length: 4 }, () =>
        promisify(execFile)(
          process.execPath,
          ['--no-warnings', CLI, 'list', '--all-repos', '--json'],
          { cwd: alpha, env: cliEnvironment(home), encoding: 'utf8' },
        ),
      ),
    );
    // SQLite shows no waiter, so the test gives the CLIs time to start and
    // reach the lock; the 5 s busy timeout of @zukhruf/sqlite-open outlasts it.
    await setTimeout(2_500);
    holder.exec('ROLLBACK');
  }
  const settled = await Promise.allSettled(runs);

  assert.deepEqual(
    settled.map((run) =>
      run.status === 'fulfilled' ? ids(run.value.stdout) : String(run.reason),
    ),
    Array.from({ length: 4 }, () => [3, 7]),
  );
});
