export const SCHEMA_VERSION = 7;

export const REPOSITORIES_SQL = `
  CREATE TABLE repositories (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    git_common_directory TEXT NOT NULL UNIQUE
      CHECK (length(trim(git_common_directory)) > 0),
    created_at_ms INTEGER NOT NULL DEFAULT (
      CAST(unixepoch('subsec') * 1000 AS INTEGER)
    ),
    last_seen_at_ms INTEGER NOT NULL DEFAULT (
      CAST(unixepoch('subsec') * 1000 AS INTEGER)
    )
  ) STRICT;

  CREATE INDEX repositories_last_seen_idx
  ON repositories (last_seen_at_ms DESC);
`;

export const BACKLOG_ITEMS_SQL = `
  CREATE TABLE backlog_items (
    id INTEGER PRIMARY KEY,
    repository_id INTEGER NOT NULL
      REFERENCES repositories(id)
      ON DELETE RESTRICT,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    description TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL
      CHECK (kind IN ('feature', 'defect', 'risk', 'debt')),
    work_type TEXT NOT NULL
      CHECK (work_type IN ('business', 'internal', 'change', 'unplanned')),
    source TEXT,
    created_at_ms INTEGER NOT NULL DEFAULT (
      CAST(unixepoch('subsec') * 1000 AS INTEGER)
    ),
    updated_at_ms INTEGER NOT NULL DEFAULT (
      CAST(unixepoch('subsec') * 1000 AS INTEGER)
    ),
    completed_at_ms INTEGER,
    status TEXT GENERATED ALWAYS AS (
      CASE
        WHEN completed_at_ms IS NULL THEN 'open'
        ELSE 'done'
      END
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
`;

export const BACKLOG_VIEWS_SQL = `
  CREATE VIEW backlog AS
  SELECT
    items.id,
    repositories.id AS repository_id,
    repositories.name AS repository_name,
    repositories.git_common_directory,
    items.title,
    items.description,
    items.kind,
    items.work_type,
    items.status,
    items.source,
    items.created_at_ms,
    items.updated_at_ms,
    items.completed_at_ms
  FROM backlog_items AS items
  JOIN repositories
    ON repositories.id = items.repository_id;

  CREATE VIEW repository_backlog_summary AS
  SELECT
    repositories.id,
    repositories.name,
    repositories.git_common_directory,
    repositories.created_at_ms,
    repositories.last_seen_at_ms,
    COUNT(backlog_items.id) AS total_count,
    COUNT(backlog_items.id) FILTER (
      WHERE backlog_items.status = 'open'
    ) AS open_count,
    COUNT(backlog_items.id) FILTER (
      WHERE backlog_items.status = 'done'
    ) AS done_count,
    COUNT(backlog_items.id) FILTER (
      WHERE backlog_items.kind = 'defect'
        AND backlog_items.status = 'open'
    ) AS open_defect_count,
    MAX(backlog_items.updated_at_ms) AS last_item_update_ms
  FROM repositories
  LEFT JOIN backlog_items
    ON backlog_items.repository_id = repositories.id
  GROUP BY repositories.id;
`;

/**
 * Each write of an item takes the next value of one counter, in the write's
 * own transaction, and a delete leaves a tombstone at its version, so a reader
 * that saved version v reads every change after it with `version > v`.
 * SQLite runs one write transaction at a time (sqlite.org/lockingv3.html), so
 * versions rise in commit order and a reader that sees v sees every version
 * below it. `updated_at_ms` cannot be the version: it is a wall clock, and a
 * clock set back gives a later write a smaller value that a cursor never
 * reads. The counter starts at the greatest id, because an existing file gives
 * each of its items its id as its version.
 */
export const BACKLOG_VERSION_SQL = `
  CREATE INDEX backlog_items_version_idx ON backlog_items (version);

  CREATE TABLE backlog_version (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    value INTEGER NOT NULL
  ) STRICT;

  INSERT INTO backlog_version (id, value)
  SELECT 1, coalesce(max(id), 0) FROM backlog_items;

  CREATE TABLE backlog_item_tombstones (
    item_id INTEGER PRIMARY KEY,
    version INTEGER NOT NULL
  ) STRICT;

  CREATE INDEX backlog_item_tombstones_version_idx
  ON backlog_item_tombstones (version);

  -- An id that SQLite gives again (INTEGER PRIMARY KEY re-uses the greatest
  -- deleted id) belongs to a new item, so the insert drops its tombstone.
  CREATE TRIGGER backlog_items_version_insert
  AFTER INSERT ON backlog_items
  BEGIN
    UPDATE backlog_version SET value = value + 1 WHERE id = 1;
    UPDATE backlog_items
    SET version = (SELECT value FROM backlog_version WHERE id = 1)
    WHERE id = NEW.id;
    DELETE FROM backlog_item_tombstones WHERE item_id = NEW.id;
  END;

  CREATE TRIGGER backlog_items_version_delete
  AFTER DELETE ON backlog_items
  BEGIN
    UPDATE backlog_version SET value = value + 1 WHERE id = 1;
    INSERT INTO backlog_item_tombstones (item_id, version)
    VALUES (OLD.id, (SELECT value FROM backlog_version WHERE id = 1))
    ON CONFLICT (item_id) DO UPDATE SET version = excluded.version;
  END;
`;

// Every column that a reader of the changes reads, so a status change takes a
// new version too.
export const BACKLOG_TOUCH_TRIGGER_SQL = `
  CREATE TRIGGER backlog_items_touch
  AFTER UPDATE OF
    repository_id,
    title,
    description,
    kind,
    work_type,
    source,
    completed_at_ms
  ON backlog_items
  FOR EACH ROW
  BEGIN
    UPDATE backlog_version SET value = value + 1 WHERE id = 1;
    UPDATE backlog_items
    SET
      updated_at_ms = CAST(unixepoch('subsec') * 1000 AS INTEGER),
      version = (SELECT value FROM backlog_version WHERE id = 1)
    WHERE id = NEW.id;
  END;
`;

const NOW_MS = `CAST(unixepoch('subsec') * 1000 AS INTEGER)`;
const CHECK_STATE = `state TEXT NOT NULL CHECK (state IN ('met', 'not-met', 'unknown'))`;

const READINESS_SQL = `
  CREATE TABLE blocked_by_conditions (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL
      REFERENCES backlog_items(id)
      ON DELETE CASCADE,
    blocking_item_id INTEGER NOT NULL
      REFERENCES backlog_items(id)
      ON DELETE RESTRICT,
    created_at_ms INTEGER NOT NULL DEFAULT (${NOW_MS}),
    UNIQUE (item_id, blocking_item_id),
    CHECK (item_id <> blocking_item_id)
  ) STRICT;

  CREATE INDEX blocked_by_conditions_blocking_idx
  ON blocked_by_conditions (blocking_item_id);

  CREATE TABLE published_conditions (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL
      REFERENCES backlog_items(id)
      ON DELETE CASCADE,
    package_name TEXT NOT NULL CHECK (length(trim(package_name)) > 0),
    version_range TEXT NOT NULL CHECK (length(trim(version_range)) > 0),
    created_at_ms INTEGER NOT NULL DEFAULT (${NOW_MS}),
    UNIQUE (item_id, package_name, version_range)
  ) STRICT;

  CREATE TABLE published_checks (
    condition_id INTEGER PRIMARY KEY
      REFERENCES published_conditions(id)
      ON DELETE CASCADE,
    ${CHECK_STATE},
    detail TEXT NOT NULL,
    checked_at_ms INTEGER NOT NULL DEFAULT (${NOW_MS})
  ) STRICT;

  CREATE TABLE clean_conditions (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL
      REFERENCES backlog_items(id)
      ON DELETE CASCADE,
    repository_id INTEGER NOT NULL
      REFERENCES repositories(id)
      ON DELETE RESTRICT,
    glob TEXT NOT NULL CHECK (length(trim(glob)) > 0),
    created_at_ms INTEGER NOT NULL DEFAULT (${NOW_MS}),
    UNIQUE (item_id, repository_id, glob)
  ) STRICT;

  CREATE TABLE clean_checks (
    condition_id INTEGER PRIMARY KEY
      REFERENCES clean_conditions(id)
      ON DELETE CASCADE,
    ${CHECK_STATE},
    detail TEXT NOT NULL,
    checked_at_ms INTEGER NOT NULL DEFAULT (${NOW_MS})
  ) STRICT;

  CREATE TABLE until_conditions (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL
      REFERENCES backlog_items(id)
      ON DELETE CASCADE,
    text TEXT NOT NULL CHECK (length(trim(text)) > 0),
    created_at_ms INTEGER NOT NULL DEFAULT (${NOW_MS})
  ) STRICT;

  CREATE TABLE until_met (
    condition_id INTEGER PRIMARY KEY
      REFERENCES until_conditions(id)
      ON DELETE CASCADE,
    note TEXT NOT NULL CHECK (length(trim(note)) > 0),
    met_at_ms INTEGER NOT NULL DEFAULT (${NOW_MS})
  ) STRICT;

  CREATE TABLE decision_conditions (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL
      REFERENCES backlog_items(id)
      ON DELETE CASCADE,
    question TEXT NOT NULL CHECK (length(trim(question)) > 0),
    created_at_ms INTEGER NOT NULL DEFAULT (${NOW_MS})
  ) STRICT;

  CREATE TABLE decision_answers (
    condition_id INTEGER PRIMARY KEY
      REFERENCES decision_conditions(id)
      ON DELETE CASCADE,
    answer TEXT NOT NULL CHECK (length(trim(answer)) > 0),
    answered_at_ms INTEGER NOT NULL DEFAULT (${NOW_MS})
  ) STRICT;

  CREATE INDEX clean_conditions_repository_idx ON clean_conditions (repository_id);
  CREATE INDEX until_conditions_item_idx ON until_conditions (item_id);
  CREATE INDEX decision_conditions_item_idx ON decision_conditions (item_id);

  CREATE TABLE ready_marks (
    item_id INTEGER PRIMARY KEY
      REFERENCES backlog_items(id)
      ON DELETE CASCADE,
    marked_at_ms INTEGER NOT NULL DEFAULT (${NOW_MS})
  ) STRICT;
`;

/**
 * Each write of an item by a Claude Code session (CLAUDE_CODE_SESSION_ID)
 * leaves one event, so a session can list the items it touched. An event
 * outlives its item: `remove` records one, so item_id has no foreign key, as
 * backlog_item_tombstones has none. An id that SQLite gives again belongs to a
 * new item, so the insert drops the events of the old one.
 */
const ITEM_EVENTS_SQL = `
  CREATE TABLE item_events (
    item_id INTEGER NOT NULL,
    session TEXT NOT NULL CHECK (length(trim(session)) > 0),
    action TEXT NOT NULL CHECK (
      action IN ('add', 'update', 'wait', 'met', 'ask', 'decide', 'done', 'reopen', 'remove')
    ),
    at_ms INTEGER NOT NULL DEFAULT (${NOW_MS})
  ) STRICT;

  CREATE INDEX item_events_session_idx ON item_events (session);

  CREATE TRIGGER item_events_reused_id
  AFTER INSERT ON backlog_items
  BEGIN
    DELETE FROM item_events WHERE item_id = NEW.id;
  END;
`;

export const SCHEMA_SQL = [
  REPOSITORIES_SQL,
  BACKLOG_ITEMS_SQL,
  BACKLOG_VERSION_SQL,
  BACKLOG_VIEWS_SQL,
  BACKLOG_TOUCH_TRIGGER_SQL,
  READINESS_SQL,
  ITEM_EVENTS_SQL,
].join('\n');

/**
 * The SQL that takes a file from the schema of its key to the next schema.
 * A file at schema 0 is new and takes SCHEMA_SQL.
 */
export const SCHEMA_UPGRADES: ReadonlyMap<number, string> = new Map([
  [
    4,
    [
      `ALTER TABLE backlog_items
       ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
       UPDATE backlog_items SET version = id;
       DROP TRIGGER backlog_items_touch;`,
      BACKLOG_VERSION_SQL,
      BACKLOG_TOUCH_TRIGGER_SQL,
    ].join('\n'),
  ],
  // The search index moved to search.sqlite, which an elt pipeline keeps
  // (src/search), so the backlog keeps no full-text index of its own.
  [
    5,
    `DROP TRIGGER backlog_items_fts_insert;
     DROP TRIGGER backlog_items_fts_delete;
     DROP TRIGGER backlog_items_fts_update;
     DROP TABLE backlog_items_fts;`,
  ],
  [6, ITEM_EVENTS_SQL],
]);
