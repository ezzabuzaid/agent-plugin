import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  SearchSpace,
  SearchSpaceError,
  coveringArray,
  fractional,
  grid,
  neighbourhood,
  responseSurface,
  runs,
  sample,
  screening
} from "./chunks/chunk-3F5APJQF.mjs";
import {
  StaleSweepError,
  canonicalJson,
  caseIds,
  checkedScores,
  declareTables,
  defaultRng,
  exportedSplit,
  insertQualityResponses,
  insertResponses,
  insertSmoke,
  isBans,
  isDecisionRule,
  isFactorValues,
  isFactors,
  isMeasures,
  label,
  readCases,
  readMeta,
  refusedDeclaration,
  refusedSplit,
  writeMeta
} from "./chunks/chunk-DITJY4XV.mjs";
import {
  ErrGroup,
  mean,
  open
} from "./chunks/chunk-6IPOAXSM.mjs";
import "./chunks/chunk-TBPU2GFV.mjs";
import "./chunks/chunk-JO3HUCP3.mjs";

// scripts/sweep.ts
import { hash as hash2 } from "node:crypto";
import { loadavg } from "node:os";
import { extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

// node_modules/@zukhruf/fencing/dist/fencing-token.js
var FencingToken = class _FencingToken {
  value;
  constructor(value2) {
    this.value = value2;
  }
  /**
   * Reads decimal digits, the text that `toString` writes, or returns null for
   * any other text. `BigInt` alone would also accept `''`, `' 1'` and `'0x10'`,
   * and a token is never negative.
   */
  static parse(text2) {
    return /^\d+$/.test(text2) ? new _FencingToken(BigInt(text2)) : null;
  }
  isNewerThan(other) {
    return this.value > other.value;
  }
  toString() {
    return this.value.toString();
  }
};

// node_modules/@zukhruf/fencing/dist/epoch-token-source.js
var SEQUENCE_BITS = 32n;
var EPOCH_LIMIT = 1n << 31n;
var SEQUENCE_LIMIT = 1n << SEQUENCE_BITS;

// node_modules/@zukhruf/sql/dist/postgres/quote-identifier.js
function quoteIdentifier(name) {
  const bytes = Buffer.byteLength(name, "utf8");
  if (bytes > 63)
    throw new RangeError(`A Postgres identifier has at most 63 bytes; this name has ${bytes}.`);
  return `"${name.replaceAll('"', '""')}"`;
}

// node_modules/@zukhruf/checkpoint/dist/batches.js
var ROWS = 1e3;
var BYTES = 4 * 1024 * 1024;
function* batches(items, encode, bytes) {
  let batch = [];
  let size = 0;
  for (const item of items) {
    const row = encode(item);
    batch.push(row);
    size += bytes(row);
    if (batch.length === ROWS || size >= BYTES) {
      yield batch;
      batch = [];
      size = 0;
    }
  }
  if (batch.length > 0)
    yield batch;
}

// node_modules/@zukhruf/checkpoint/dist/errors.js
function describe(key) {
  return `${key.consumerGroup}/${key.stream}/${key.partition}`;
}
var CheckpointFencedError = class extends Error {
  name = "CheckpointFencedError";
  key;
  /** The epoch of the claim that can no longer commit. */
  epoch;
  constructor(key, epoch) {
    super(`Checkpoint ${describe(key)} was claimed or reset after epoch ${epoch.toString()}, so this claim cannot commit`);
    this.key = key;
    this.epoch = epoch;
  }
};
var IncompatibleCheckpointError = class extends Error {
  name = "IncompatibleCheckpointError";
  key;
  /** The version that the stored value was written with. */
  version;
  constructor(key, version, cause) {
    super(`Checkpoint ${describe(key)} holds a value of version ${version} that its format cannot read`, { cause });
    this.key = key;
    this.version = version;
  }
};
var CorruptCheckpointError = class extends Error {
  name = "CorruptCheckpointError";
  key;
  constructor(key, detail) {
    super(`Checkpoint ${describe(key)} is corrupt: ${detail}`);
    this.key = key;
  }
};

// node_modules/@zukhruf/checkpoint/dist/pages.js
var PAGE_ROWS = 2e4;
var PAGE_BYTES = 4 * 1024 * 1024;
function lastPage(rows, bytes) {
  return rows.length < PAGE_ROWS && bytes < PAGE_BYTES;
}
function cursor(key, rows, column) {
  const last = rows.at(-1)?.[column];
  if (!Buffer.isBuffer(last))
    throw new CorruptCheckpointError(key, `${column} is not bytes`);
  return last;
}

// node_modules/@zukhruf/checkpoint/dist/rows.js
function integer(key, row, column) {
  const cell = row?.[column];
  if (typeof cell === "number" && Number.isInteger(cell))
    return BigInt(cell);
  if (typeof cell === "bigint")
    return cell;
  if (typeof cell === "string" && /^-?\d+$/.test(cell))
    return BigInt(cell);
  throw new CorruptCheckpointError(key, `${column} is not an integer`);
}
function text(key, row, column) {
  const cell = row[column];
  if (typeof cell === "string")
    return cell;
  throw new CorruptCheckpointError(key, `${column} is not text`);
}
function json(key, row, column) {
  const source = text(key, row, column);
  try {
    return toJson(JSON.parse(source));
  } catch (error) {
    if (error instanceof SyntaxError)
      throw new CorruptCheckpointError(key, `${column} is not JSON`);
    throw error;
  }
}
function value(key, row) {
  return {
    version: Number(integer(key, row, "version")),
    json: json(key, row, "value")
  };
}
function named(key, row) {
  const name = json(key, row, "key");
  if (typeof name === "string")
    return name;
  throw new CorruptCheckpointError(key, "key is not a JSON string");
}
function toJson(parsed2) {
  if (parsed2 === null || typeof parsed2 === "boolean" || typeof parsed2 === "number" || typeof parsed2 === "string")
    return parsed2;
  if (Array.isArray(parsed2))
    return parsed2.map(toJson);
  if (typeof parsed2 === "object")
    return Object.fromEntries(Object.entries(parsed2).map(([name, item]) => [name, toJson(item)]));
  throw new TypeError(`JSON.parse gave ${typeof parsed2}`);
}

// node_modules/@zukhruf/checkpoint/dist/drivers/checkpoint-driver.js
function queryOptions(signal) {
  return signal === void 0 ? {} : { signal };
}

// node_modules/@zukhruf/checkpoint/dist/drivers/key-hashes.js
import { hash } from "node:crypto";
function sha256OfJson(value2) {
  return hash("sha256", JSON.stringify(value2), "buffer");
}
function digest(name) {
  return sha256OfJson(name);
}
function checkpointId(key) {
  return sha256OfJson([key.consumerGroup, key.stream, key.partition]);
}
function groupId(consumerGroup) {
  return sha256OfJson([consumerGroup]);
}
function streamId(consumerGroup, stream) {
  return sha256OfJson([consumerGroup, stream]);
}
function resetId(consumerGroup, target) {
  return target.partition === void 0 ? null : checkpointId({
    consumerGroup,
    stream: target.stream,
    partition: target.partition
  });
}

// node_modules/@zukhruf/checkpoint/dist/drivers/postgres-checkpoint-driver.js
var PostgresCheckpointDriver = class {
  #declaration;
  #checkpoints;
  #states;
  constructor(schema) {
    this.#checkpoints = `${quoteIdentifier(schema)}.zukhruf_checkpoints`;
    this.#states = `${quoteIdentifier(schema)}.zukhruf_checkpoint_states`;
    this.#declaration = {
      name: "@zukhruf/checkpoint/postgres",
      statements: [
        `CREATE TABLE ${this.#checkpoints} (id bytea PRIMARY KEY, consumer_group text NOT NULL, stream text NOT NULL, partition text NOT NULL, group_id bytea NOT NULL, stream_id bytea NOT NULL, epoch bigint NOT NULL, checkpoint_id bigint, version integer, position text)`,
        `CREATE TABLE ${this.#states} (id bytea NOT NULL, state_id bytea NOT NULL, key_id bytea NOT NULL, key text NOT NULL, version integer NOT NULL, value text NOT NULL, PRIMARY KEY (id, state_id, key_id))`
      ]
    };
  }
  async provision(database, signal) {
    await database.provision(this.#declaration, {
      rows: "keep",
      ...queryOptions(signal)
    });
  }
  async chain(value2, next) {
    return await next(await value2);
  }
  async promised(step) {
    return await step();
  }
  async transaction(database, work) {
    await database.transaction(work);
  }
  async claim(database, key, signal) {
    const [row] = await database.queryable.query(`WITH locked AS MATERIALIZED (SELECT pg_catalog.pg_advisory_xact_lock_shared($7))
       INSERT INTO ${this.#checkpoints} AS c (id, consumer_group, stream, partition, group_id, stream_id, epoch)
       SELECT $1, $2, $3, $4, $5, $6, 1 FROM locked
       ON CONFLICT (id) DO UPDATE SET epoch = c.epoch + 1
       RETURNING epoch, checkpoint_id, version, position`, [
      checkpointId(key),
      key.consumerGroup,
      key.stream,
      key.partition,
      groupId(key.consumerGroup),
      streamId(key.consumerGroup, key.stream),
      streamLock(key.consumerGroup, key.stream)
    ], queryOptions(signal));
    return row;
  }
  async get(database, key, state, keys, signal) {
    return await database.queryable.query(`SELECT key, version, value FROM ${this.#states}
       WHERE id = $1 AND state_id = $2 AND key_id = ANY($3::bytea[])`, [checkpointId(key), digest(state), keys.map(digest)], queryOptions(signal));
  }
  /** A page of the values in the order of their key hashes (ADR 0017). */
  async scan(database, key, state, signal) {
    const page = async (after) => {
      const rows = await database.queryable.query(`SELECT key_id, key, version, value FROM (
           SELECT key_id, key, version, value,
             sum(octet_length(key) + octet_length(value)) OVER (ORDER BY key_id ROWS UNBOUNDED PRECEDING) AS bytes
           FROM ${this.#states}
           WHERE id = $1 AND state_id = $2 AND key_id > $3
           ORDER BY key_id LIMIT ${PAGE_ROWS}
         ) page
         WHERE bytes - octet_length(key) - octet_length(value) < ${PAGE_BYTES}
         ORDER BY key_id`, [checkpointId(key), digest(state), after], queryOptions(signal));
      const bytes = rows.reduce((sum, row) => sum + Buffer.byteLength(text(key, row, "key")) + Buffer.byteLength(text(key, row, "value")), 0);
      return {
        rows,
        next: lastPage(rows, bytes) ? void 0 : () => page(cursor(key, rows, "key_id"))
      };
    };
    return await page(Buffer.alloc(0));
  }
  async fence(transaction2, key, signal) {
    const [row] = await transaction2.queryable.query(`SELECT epoch FROM ${this.#checkpoints} WHERE id = $1 FOR UPDATE`, [checkpointId(key)], queryOptions(signal));
    return row;
  }
  async write(transaction2, write2, signal) {
    await write2(transaction2);
    signal?.throwIfAborted();
  }
  async save(transaction2, key, checkpoint, changes, signal) {
    const id = checkpointId(key);
    const send = (sql, parameters) => transaction2.queryable.query(sql, parameters, queryOptions(signal));
    let pending = [
      send(`UPDATE ${this.#checkpoints} SET checkpoint_id = $2, version = $3, position = $4 WHERE id = $1`, [
        id,
        checkpoint.checkpointId,
        checkpoint.version,
        JSON.stringify(checkpoint.json)
      ])
    ];
    if (changes.cleared.size > 0)
      pending.push(send(`DELETE FROM ${this.#states} WHERE id = $1 AND state_id = ANY($2::bytea[])`, [id, [...changes.cleared].map(digest)]));
    for (const batch of batches(keyChanges(changes), (row) => row, changeBytes)) {
      const deleted = batch.filter((row) => row.kind === "deleted");
      const set = batch.filter((row) => row.kind === "set");
      if (deleted.length > 0)
        pending.push(send(`DELETE FROM ${this.#states} AS s USING unnest($2::bytea[], $3::bytea[]) AS t(state_id, key_id)
             WHERE s.id = $1 AND s.state_id = t.state_id AND s.key_id = t.key_id`, [
          id,
          deleted.map((row) => row.stateId),
          deleted.map((row) => row.keyId)
        ]));
      if (set.length > 0)
        pending.push(send(`INSERT INTO ${this.#states} (id, state_id, key_id, key, version, value)
             SELECT $1, s, i, k, v, j FROM unnest($2::bytea[], $3::bytea[], $4::text[], $5::integer[], $6::text[]) AS t(s, i, k, v, j)
             ON CONFLICT (id, state_id, key_id) DO UPDATE SET version = excluded.version, value = excluded.value`, [
          id,
          set.map((row) => row.stateId),
          set.map((row) => row.keyId),
          set.map((row) => row.key),
          set.map((row) => row.version),
          set.map((row) => row.value)
        ]));
      await Promise.all(pending);
      pending = [];
    }
    await Promise.all(pending);
  }
  /** A page of the checkpoints in the order of their id hashes (ADR 0017). */
  async list(database, consumerGroup, stream, signal) {
    const group = { consumerGroup, stream: stream ?? "", partition: "" };
    const page = async (after) => {
      const rows = await database.queryable.query(`SELECT id, stream, partition, checkpoint_id, epoch FROM (
           SELECT id, stream, partition, checkpoint_id, epoch,
             sum(octet_length(stream) + octet_length(partition)) OVER (ORDER BY id ROWS UNBOUNDED PRECEDING) AS bytes
           FROM ${this.#checkpoints}
           WHERE group_id = $1 AND ($2::bytea IS NULL OR stream_id = $2) AND checkpoint_id IS NOT NULL AND id > $3
           ORDER BY id LIMIT ${PAGE_ROWS}
         ) page
         WHERE bytes - octet_length(stream) - octet_length(partition) < ${PAGE_BYTES}
         ORDER BY id`, [
        groupId(consumerGroup),
        stream === void 0 ? null : streamId(consumerGroup, stream),
        after
      ], queryOptions(signal));
      const bytes = rows.reduce((sum, row) => sum + Buffer.byteLength(text(group, row, "stream")) + Buffer.byteLength(text(group, row, "partition")), 0);
      return {
        rows,
        next: lastPage(rows, bytes) ? void 0 : () => page(cursor(group, rows, "id"))
      };
    };
    return await page(Buffer.alloc(0));
  }
  async reset(transaction2, consumerGroup, target, signal) {
    await transaction2.queryable.query("SELECT pg_catalog.pg_advisory_xact_lock($1)", [streamLock(consumerGroup, target.stream)], queryOptions(signal));
    const parameters = [
      streamId(consumerGroup, target.stream),
      resetId(consumerGroup, target)
    ];
    await transaction2.queryable.query(`UPDATE ${this.#checkpoints} SET epoch = epoch + 1, checkpoint_id = NULL, version = NULL, position = NULL
       WHERE stream_id = $1 AND ($2::bytea IS NULL OR id = $2)`, parameters, queryOptions(signal));
    await transaction2.queryable.query(`DELETE FROM ${this.#states} AS s USING ${this.#checkpoints} AS c
       WHERE c.id = s.id AND c.stream_id = $1 AND ($2::bytea IS NULL OR c.id = $2)`, parameters, queryOptions(signal));
  }
};
function streamLock(consumerGroup, stream) {
  return streamId(consumerGroup, stream).readBigInt64BE();
}
function* keyChanges(changes) {
  for (const [state, keys] of changes.deleted) {
    const stateId = digest(state);
    for (const name of keys)
      yield { kind: "deleted", stateId, keyId: digest(name) };
  }
  for (const [state, values] of changes.set) {
    const stateId = digest(state);
    for (const [name, stored2] of values)
      yield {
        kind: "set",
        stateId,
        keyId: digest(name),
        key: JSON.stringify(name),
        version: stored2.version,
        value: JSON.stringify(stored2.json)
      };
  }
}
function changeBytes(row) {
  return row.kind === "deleted" ? row.keyId.length : Buffer.byteLength(row.key) + Buffer.byteLength(row.value);
}

// node_modules/@zukhruf/checkpoint/dist/drivers/sqlite-checkpoint-driver.js
var PAGE = 1e3;
var declaration = {
  name: "@zukhruf/checkpoint/sqlite",
  statements: [
    `CREATE TABLE zukhruf_checkpoints (consumer_group TEXT NOT NULL, stream TEXT NOT NULL, partition TEXT NOT NULL, epoch INTEGER NOT NULL, checkpoint_id INTEGER, version INTEGER, position TEXT, PRIMARY KEY (consumer_group, stream, partition)) STRICT`,
    `CREATE TABLE zukhruf_checkpoint_states (consumer_group TEXT NOT NULL, stream TEXT NOT NULL, partition TEXT NOT NULL, state TEXT NOT NULL, key TEXT NOT NULL, version INTEGER NOT NULL, value TEXT NOT NULL, PRIMARY KEY (consumer_group, stream, partition, state, key)) STRICT, WITHOUT ROWID`
  ]
};
var SqliteCheckpointDriver = class {
  provision(database, signal) {
    database.provision(declaration, { rows: "keep", ...queryOptions(signal) });
  }
  chain(value2, next) {
    return next(value2);
  }
  /** Runs the step at once: an async function runs to its first await. */
  async promised(step) {
    return step();
  }
  /**
   * The BEGIN IMMEDIATE of the database takes the write lock before the fence
   * reads the epoch.
   */
  transaction(database, work) {
    database.transaction(work);
  }
  claim(database, key) {
    return database.connection.prepare(`INSERT INTO zukhruf_checkpoints (consumer_group, stream, partition, epoch) VALUES (?, ?, ?, 1)
         ON CONFLICT DO UPDATE SET epoch = epoch + 1
         RETURNING epoch, checkpoint_id, version, position`).get(key.consumerGroup, key.stream, key.partition);
  }
  get(database, key, state, keys) {
    const select = database.connection.prepare(`SELECT key, version, value FROM zukhruf_checkpoint_states
       WHERE consumer_group = ? AND stream = ? AND partition = ? AND state = ? AND key = ?`);
    return keys.flatMap((name) => {
      const row = select.get(key.consumerGroup, key.stream, key.partition, state, JSON.stringify(name));
      return row === void 0 ? [] : [row];
    });
  }
  scan(database, key, state) {
    const where = [key.consumerGroup, key.stream, key.partition, state];
    const select = (after) => database.connection.prepare(`SELECT key, version, value FROM zukhruf_checkpoint_states
         WHERE consumer_group = ? AND stream = ? AND partition = ? AND state = ? ${after}
         ORDER BY key LIMIT ${PAGE}`);
    const next = select("AND key > ?");
    const page = (rows) => ({
      rows,
      next: rows.length < PAGE ? void 0 : () => page(next.all(...where, String(rows.at(-1)?.["key"])))
    });
    return page(select("").all(...where));
  }
  fence(transaction2, key) {
    return transaction2.connection.prepare(`SELECT epoch FROM zukhruf_checkpoints WHERE consumer_group = ? AND stream = ? AND partition = ?`).get(key.consumerGroup, key.stream, key.partition);
  }
  /**
   * The write returns undefined: the awaited part of an async write would run
   * after the transaction, so a write that gives anything else is refused, and
   * the commit or the reset rolls back.
   */
  write(transaction2, write2) {
    const run = write2;
    const written = run(transaction2);
    if (written !== void 0)
      throw new TypeError("The write of a SQLite commit or reset runs synchronously in its transaction, as node:sqlite does: it must return undefined, not a promise.");
  }
  /** One statement for each row: node:sqlite runs each in the process (ADR 0015, point 4). */
  save(transaction2, key, checkpoint, changes) {
    const { connection } = transaction2;
    const where = [key.consumerGroup, key.stream, key.partition];
    const clear = connection.prepare(`DELETE FROM zukhruf_checkpoint_states WHERE consumer_group = ? AND stream = ? AND partition = ? AND state = ?`);
    for (const state of changes.cleared)
      clear.run(...where, state);
    const remove = connection.prepare(`DELETE FROM zukhruf_checkpoint_states WHERE consumer_group = ? AND stream = ? AND partition = ? AND state = ? AND key = ?`);
    for (const [state, keys] of changes.deleted)
      for (const removed of keys)
        remove.run(...where, state, JSON.stringify(removed));
    const put = connection.prepare(`INSERT INTO zukhruf_checkpoint_states (consumer_group, stream, partition, state, key, version, value) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET version = excluded.version, value = excluded.value`);
    for (const [state, values] of changes.set)
      for (const [name, entry] of values)
        put.run(...where, state, JSON.stringify(name), entry.version, JSON.stringify(entry.json));
    connection.prepare(`UPDATE zukhruf_checkpoints SET checkpoint_id = ?, version = ?, position = ?
         WHERE consumer_group = ? AND stream = ? AND partition = ?`).run(checkpoint.checkpointId, checkpoint.version, JSON.stringify(checkpoint.json), ...where);
  }
  list(database, consumerGroup, stream) {
    const where = [consumerGroup, stream ?? null, stream ?? null];
    const select = (after) => database.connection.prepare(`SELECT stream, partition, checkpoint_id, epoch FROM zukhruf_checkpoints
         WHERE consumer_group = ? AND (? IS NULL OR stream = ?) AND checkpoint_id IS NOT NULL ${after}
         ORDER BY stream, partition LIMIT ${PAGE}`);
    const next = select("AND (stream, partition) > (?, ?)");
    const page = (rows) => {
      const last = rows.at(-1);
      return {
        rows,
        next: rows.length < PAGE ? void 0 : () => page(next.all(...where, String(last?.["stream"]), String(last?.["partition"])))
      };
    };
    return page(select("").all(...where));
  }
  reset(transaction2, consumerGroup, target) {
    const { connection } = transaction2;
    const partition = target.partition ?? null;
    connection.prepare(`UPDATE zukhruf_checkpoints SET epoch = epoch + 1, checkpoint_id = NULL, version = NULL, position = NULL
         WHERE consumer_group = ? AND stream = ? AND (? IS NULL OR partition = ?)`).run(consumerGroup, target.stream, partition, partition);
    connection.prepare(`DELETE FROM zukhruf_checkpoint_states
         WHERE consumer_group = ? AND stream = ? AND (? IS NULL OR partition = ?)`).run(consumerGroup, target.stream, partition, partition);
  }
};

// node_modules/@zukhruf/sql/dist/sqlserver/quote-identifier.js
function quoteIdentifier2(name) {
  if (name.length > 128)
    throw new RangeError(`A SQL Server identifier has at most 128 characters; this name has ${name.length}.`);
  return `[${name.replaceAll("]", "]]")}]`;
}

// node_modules/@zukhruf/sql/dist/sqlserver/sqlserver-error.js
var SqlServerError = class extends Error {
  number;
  state;
  severity;
  procedure;
  lineNumber;
  /** The number is on EF Core's list of transient errors: the same work can succeed when it runs again. */
  isTransient;
  cause;
  constructor(message, cause) {
    super(message.message, { cause });
    this.name = new.target.name;
    this.number = message.number;
    this.state = message.state;
    this.severity = message.class;
    this.procedure = message.procName;
    this.lineNumber = message.lineNumber;
    this.isTransient = TRANSIENT.has(message.number);
    this.cause = cause;
  }
};
var SqlServerUniqueConstraintViolationError = class extends SqlServerError {
};
var SqlServerNullConstraintViolationError = class extends SqlServerError {
};
var SqlServerTableDoesNotExistError = class extends SqlServerError {
};
var SqlServerColumnNotFoundError = class extends SqlServerError {
};
var SqlServerTransactionWriteConflictError = class extends SqlServerError {
};
var SqlServerAuthenticationFailedError = class extends SqlServerError {
};
var SqlServerDatabaseDoesNotExistError = class extends SqlServerError {
};
var SqlServerDatabaseAlreadyExistsError = class extends SqlServerError {
};
var SqlServerTooManyConnectionsError = class extends SqlServerError {
};
var SqlServerLengthMismatchError = class extends SqlServerError {
};
var SqlServerInconsistentColumnDataError = class extends SqlServerError {
};
var SqlServerInvalidInputValueError = class extends SqlServerError {
};
var SqlServerValueOutOfRangeError = class extends SqlServerError {
};
var SqlServerLockTimeoutError = class extends SqlServerError {
};
var SqlServerPermissionDeniedError = class extends SqlServerError {
};
var VALUE_OUT_OF_RANGE = [
  108,
  168,
  183,
  187,
  220,
  232,
  236,
  242,
  244,
  248,
  294,
  296,
  298,
  304,
  517,
  535,
  1007,
  1080,
  2386,
  2568,
  2570,
  2579,
  2742,
  2950,
  3194,
  3250,
  3606,
  3995,
  4079,
  4867,
  6244,
  6398,
  6937,
  6938,
  6960,
  7116,
  7135,
  7722,
  7810,
  7981,
  8115,
  8165,
  8351,
  8411,
  8727,
  8729,
  8968,
  8991,
  9109,
  9204,
  9526,
  9527,
  9746,
  9813,
  9835,
  9838,
  9839
];
var KINDS = new Map([
  [2601, SqlServerUniqueConstraintViolationError],
  [2627, SqlServerUniqueConstraintViolationError],
  [1505, SqlServerUniqueConstraintViolationError],
  [515, SqlServerNullConstraintViolationError],
  [208, SqlServerTableDoesNotExistError],
  [207, SqlServerColumnNotFoundError],
  [1205, SqlServerTransactionWriteConflictError],
  [18456, SqlServerAuthenticationFailedError],
  [18470, SqlServerAuthenticationFailedError],
  [18486, SqlServerAuthenticationFailedError],
  [18487, SqlServerAuthenticationFailedError],
  [18488, SqlServerAuthenticationFailedError],
  [4060, SqlServerDatabaseDoesNotExistError],
  [1801, SqlServerDatabaseAlreadyExistsError],
  [5828, SqlServerTooManyConnectionsError],
  [2628, SqlServerLengthMismatchError],
  [8169, SqlServerInconsistentColumnDataError],
  [8114, SqlServerInvalidInputValueError],
  [245, SqlServerInvalidInputValueError],
  [241, SqlServerInvalidInputValueError],
  ...VALUE_OUT_OF_RANGE.map((number) => [number, SqlServerValueOutOfRangeError]),
  [1222, SqlServerLockTimeoutError],
  [229, SqlServerPermissionDeniedError],
  [230, SqlServerPermissionDeniedError],
  [262, SqlServerPermissionDeniedError],
  // A permission an action needs, such as ALTER on the schema of a view that
  // sp_refreshview refreshes.
  [297, SqlServerPermissionDeniedError],
  // SQL Server 2022 and later send 300 before 297 for a server permission,
  // such as VIEW SERVER PERFORMANCE STATE.
  [300, SqlServerPermissionDeniedError]
]);
var TRANSIENT = /* @__PURE__ */ new Set([
  20,
  64,
  121,
  233,
  539,
  601,
  615,
  617,
  669,
  921,
  926,
  927,
  941,
  952,
  982,
  988,
  997,
  1203,
  1204,
  1205,
  1215,
  1216,
  1221,
  1222,
  1232,
  1404,
  1413,
  1421,
  1438,
  1532,
  1533,
  1534,
  1535,
  1807,
  2021,
  2816,
  3429,
  3635,
  3935,
  3941,
  3947,
  3948,
  3950,
  3953,
  3957,
  3960,
  3966,
  3980,
  4060,
  4117,
  4184,
  4221,
  5280,
  5529,
  6292,
  7951,
  8628,
  8645,
  8651,
  9020,
  9515,
  9985,
  10053,
  10054,
  10060,
  10922,
  10928,
  10929,
  10930,
  10936,
  11001,
  11539,
  14355,
  14817,
  14868,
  14906,
  16528,
  16554,
  16555,
  17065,
  17066,
  17067,
  17197,
  17889,
  18401,
  18858,
  19413,
  19416,
  19494,
  20041,
  21503,
  22225,
  22226,
  22335,
  22353,
  22355,
  22358,
  22427,
  22430,
  22491,
  22493,
  22498,
  22754,
  22758,
  22759,
  22760,
  22984,
  25003,
  25738,
  25740,
  30080,
  30085,
  33123,
  35216,
  35218,
  35256,
  35293,
  37202,
  37327,
  39025,
  39108,
  39110,
  39151,
  39152,
  40106,
  40143,
  40189,
  40197,
  40501,
  40540,
  40613,
  40623,
  40642,
  40648,
  40671,
  40675,
  40890,
  40903,
  40918,
  40938,
  41301,
  41302,
  41305,
  41325,
  41339,
  41383,
  41614,
  41619,
  41640,
  41700,
  41701,
  41823,
  41839,
  41840,
  42029,
  42108,
  42109,
  45153,
  45156,
  45157,
  45161,
  45179,
  45182,
  45319,
  45547,
  47132,
  47137,
  47139,
  49510,
  49802,
  49918,
  49919,
  49920,
  49977,
  49983
]);

// node_modules/@zukhruf/checkpoint/dist/drivers/sqlserver-checkpoint-driver.js
var SqlServerCheckpointDriver = class {
  #declaration;
  #checkpoints;
  #states;
  constructor(schema) {
    this.#checkpoints = `${quoteIdentifier2(schema)}.zukhruf_checkpoints`;
    this.#states = `${quoteIdentifier2(schema)}.zukhruf_checkpoint_states`;
    this.#declaration = {
      name: "@zukhruf/checkpoint/sqlserver",
      statements: [
        `CREATE TABLE ${this.#checkpoints} (id binary(32) NOT NULL PRIMARY KEY, consumer_group nvarchar(max) NOT NULL, stream nvarchar(max) NOT NULL, partition nvarchar(max) NOT NULL, group_id binary(32) NOT NULL, stream_id binary(32) NOT NULL, epoch bigint NOT NULL, checkpoint_id bigint NULL, version int NULL, position nvarchar(max) NULL)`,
        `CREATE TABLE ${this.#states} (id binary(32) NOT NULL, state_id binary(32) NOT NULL, key_id binary(32) NOT NULL, [key] nvarchar(max) NOT NULL, version int NOT NULL, value nvarchar(max) NOT NULL, PRIMARY KEY (id, state_id, key_id))`
      ]
    };
  }
  async provision(database, signal) {
    await database.provision(this.#declaration, {
      rows: "keep",
      ...queryOptions(signal)
    });
  }
  async chain(value2, next) {
    return await next(await value2);
  }
  async promised(step) {
    return await step();
  }
  async transaction(database, work) {
    await database.transaction(work);
  }
  async claim(database, key, signal) {
    const [row] = await database.queryable.query(`SET XACT_ABORT ON;
       BEGIN TRANSACTION;
       ${lockStream("Shared")}
       MERGE ${this.#checkpoints} WITH (HOLDLOCK) AS c
       USING (SELECT @id AS id) AS s ON c.id = s.id
       WHEN MATCHED THEN UPDATE SET epoch = c.epoch + 1
       WHEN NOT MATCHED THEN INSERT (id, consumer_group, stream, partition, group_id, stream_id, epoch)
         VALUES (@id, @consumerGroup, @stream, @partition, @groupId, @streamId, 1)
       OUTPUT inserted.epoch, inserted.checkpoint_id, inserted.version, inserted.position;
       COMMIT TRANSACTION;`, {
      id: checkpointId(key),
      consumerGroup: key.consumerGroup,
      stream: key.stream,
      partition: key.partition,
      groupId: groupId(key.consumerGroup),
      streamId: streamId(key.consumerGroup, key.stream),
      streamLock: streamLock2(key.consumerGroup, key.stream)
    }, queryOptions(signal));
    return row;
  }
  async get(database, key, state, keys, signal) {
    return await database.queryable.query(`SELECT [key], version, value FROM ${this.#states}
       WHERE id = @id AND state_id = @stateId AND key_id IN (SELECT CONVERT(binary(32), value, 2) FROM OPENJSON(@keys))`, {
      id: checkpointId(key),
      stateId: digest(state),
      keys: JSON.stringify(keys.map(hex))
    }, queryOptions(signal));
  }
  /** A page of the values in the order of their key hashes (ADR 0017). */
  async scan(database, key, state, signal) {
    const page = async (after) => {
      const rows = await database.queryable.query(`SELECT key_id, [key], version, value FROM (
           SELECT TOP (${PAGE_ROWS}) key_id, [key], version, value,
             SUM(DATALENGTH([key]) + DATALENGTH(value)) OVER (ORDER BY key_id ROWS UNBOUNDED PRECEDING) AS bytes
           FROM ${this.#states}
           WHERE id = @id AND state_id = @stateId AND key_id > @after
           ORDER BY key_id
         ) page
         WHERE bytes - DATALENGTH([key]) - DATALENGTH(value) < ${PAGE_BYTES}
         ORDER BY key_id`, { id: checkpointId(key), stateId: digest(state), after }, queryOptions(signal));
      const bytes = rows.reduce((sum, row) => sum + utf16(text(key, row, "key")) + utf16(text(key, row, "value")), 0);
      return {
        rows,
        next: lastPage(rows, bytes) ? void 0 : () => page(cursor(key, rows, "key_id"))
      };
    };
    return await page(Buffer.alloc(32));
  }
  async fence(transaction2, key, signal) {
    const [row] = await transaction2.queryable.query(`SELECT epoch FROM ${this.#checkpoints} WITH (UPDLOCK, HOLDLOCK) WHERE id = @id`, { id: checkpointId(key) }, queryOptions(signal));
    return row;
  }
  async write(transaction2, write2, signal) {
    await write2(transaction2);
    signal?.throwIfAborted();
  }
  /** Batches with OPENJSON, one request at a time (ADR 0015). */
  async save(transaction2, key, checkpoint, changes, signal) {
    const { queryable } = transaction2;
    const id = checkpointId(key);
    for (const state of changes.cleared)
      await queryable.query(`DELETE FROM ${this.#states} WHERE id = @id AND state_id = @stateId`, { id, stateId: digest(state) }, queryOptions(signal));
    for (const [state, keys] of changes.deleted)
      for (const batch of batches(keys, hex, (keyHash) => keyHash.length))
        await queryable.query(`DELETE FROM ${this.#states}
           WHERE id = @id AND state_id = @stateId AND key_id IN (SELECT CONVERT(binary(32), value, 2) FROM OPENJSON(@keys))`, { id, stateId: digest(state), keys: JSON.stringify(batch) }, queryOptions(signal));
    for (const [state, values] of changes.set)
      for (const batch of batches(values, stateRow, stateRowBytes))
        await queryable.query(`MERGE ${this.#states} WITH (HOLDLOCK) AS s
           USING (SELECT CONVERT(binary(32), key_id, 2) AS key_id, [key], version, value
                  FROM OPENJSON(@rows) WITH (key_id char(64), [key] nvarchar(max), version int, value nvarchar(max))) AS r
           ON s.id = @id AND s.state_id = @stateId AND s.key_id = r.key_id
           WHEN MATCHED THEN UPDATE SET version = r.version, value = r.value
           WHEN NOT MATCHED THEN INSERT (id, state_id, key_id, [key], version, value)
             VALUES (@id, @stateId, r.key_id, r.[key], r.version, r.value);`, { id, stateId: digest(state), rows: JSON.stringify(batch) }, queryOptions(signal));
    await queryable.query(`UPDATE ${this.#checkpoints} SET checkpoint_id = @checkpointId, version = @version, position = @position WHERE id = @id`, {
      id,
      checkpointId: checkpoint.checkpointId,
      version: checkpoint.version,
      position: JSON.stringify(checkpoint.json)
    }, queryOptions(signal));
  }
  /** A page of the checkpoints in the order of their id hashes (ADR 0017). */
  async list(database, consumerGroup, stream, signal) {
    const group = { consumerGroup, stream: stream ?? "", partition: "" };
    const page = async (after) => {
      const rows = await database.queryable.query(`SELECT id, stream, partition, checkpoint_id, epoch FROM (
           SELECT TOP (${PAGE_ROWS}) id, stream, partition, checkpoint_id, epoch,
             SUM(DATALENGTH(stream) + DATALENGTH(partition)) OVER (ORDER BY id ROWS UNBOUNDED PRECEDING) AS bytes
           FROM ${this.#checkpoints}
           WHERE group_id = @groupId AND (@streamId IS NULL OR stream_id = @streamId) AND checkpoint_id IS NOT NULL AND id > @after
           ORDER BY id
         ) page
         WHERE bytes - DATALENGTH(stream) - DATALENGTH(partition) < ${PAGE_BYTES}
         ORDER BY id`, {
        groupId: groupId(consumerGroup),
        streamId: stream === void 0 ? null : streamId(consumerGroup, stream),
        after
      }, queryOptions(signal));
      const bytes = rows.reduce((sum, row) => sum + utf16(text(group, row, "stream")) + utf16(text(group, row, "partition")), 0);
      return {
        rows,
        next: lastPage(rows, bytes) ? void 0 : () => page(cursor(group, rows, "id"))
      };
    };
    return await page(Buffer.alloc(32));
  }
  async reset(transaction2, consumerGroup, target, signal) {
    await transaction2.queryable.query(`${lockStream("Exclusive")}
       UPDATE ${this.#checkpoints} SET epoch = epoch + 1, checkpoint_id = NULL, version = NULL, position = NULL
       WHERE stream_id = @streamId AND (@id IS NULL OR id = @id);
       DELETE s FROM ${this.#states} AS s JOIN ${this.#checkpoints} AS c ON c.id = s.id
       WHERE c.stream_id = @streamId AND (@id IS NULL OR c.id = @id);`, {
      streamId: streamId(consumerGroup, target.stream),
      id: resetId(consumerGroup, target),
      streamLock: streamLock2(consumerGroup, target.stream)
    }, queryOptions(signal));
  }
};
function streamLock2(consumerGroup, stream) {
  return `@zukhruf/checkpoint ${streamId(consumerGroup, stream).toHex()}`;
}
function lockStream(mode) {
  return `DECLARE @locked int;
       EXEC @locked = sys.sp_getapplock @Resource = @streamLock, @LockMode = '${mode}', @LockOwner = 'Transaction';
       IF @locked < 0 THROW 51000, N'The lock of a stream of @zukhruf/checkpoint was not granted.', 1;`;
}
function utf16(value2) {
  return 2 * value2.length;
}
function hex(name) {
  return digest(name).toHex();
}
function stateRow([name, stored2]) {
  return {
    key_id: hex(name),
    key: JSON.stringify(name),
    version: stored2.version,
    value: JSON.stringify(stored2.json)
  };
}
function stateRowBytes(written) {
  return Buffer.byteLength(written.key) + Buffer.byteLength(written.value);
}

// node_modules/@zukhruf/checkpoint/dist/checkpoints.js
var drivers = {
  sqlite: () => new SqliteCheckpointDriver(),
  postgres: (database) => new PostgresCheckpointDriver(database.schema),
  sqlserver: (database) => new SqlServerCheckpointDriver(database.schema)
};
var Checkpoints = class {
  #database;
  #driver;
  constructor(database) {
    this.#database = database;
    this.#driver = drivers[database.engine](database);
  }
  /**
   * Raises the epoch of the key in one atomic write, and gives it with the
   * checkpoint of the key, if it has one. A read of its own before the write
   * would miss a commit of the older owner that comes between the two.
   */
  async claim(key, options) {
    const signal = options?.signal;
    const row = await this.#run(signal, () => this.#driver.claim(this.#database, key, signal));
    const epoch = new FencingToken(integer(key, row, "epoch"));
    if (row === void 0 || row["checkpoint_id"] === null)
      return { epoch, stored: void 0 };
    return {
      epoch,
      stored: {
        checkpointId: Number(integer(key, row, "checkpoint_id")),
        version: Number(integer(key, row, "version")),
        json: json(key, row, "position")
      }
    };
  }
  async get(key, state, keys, options) {
    const signal = options?.signal;
    const rows = await this.#run(signal, () => this.#driver.get(this.#database, key, state, keys, signal));
    return new Map(rows.map((row) => [named(key, row), value(key, row)]));
  }
  /** The values of one map state, a page at a time. */
  async *scan(key, state, options) {
    const signal = options?.signal;
    for await (const row of this.#pages(signal, () => this.#driver.scan(this.#database, key, state, signal)))
      yield [named(key, row), value(key, row)];
  }
  /**
   * In one transaction: checks that the stored epoch is `epoch`, else throws
   * `CheckpointFencedError` and writes nothing; runs `write`; writes the
   * checkpoint and the changes (ADRs 0007 and 0020). On SQLite the whole
   * transaction ends before the call returns.
   */
  async commit(key, epoch, checkpoint, changes, options) {
    const signal = options?.signal;
    const write2 = options?.write;
    const driver = this.#driver;
    await this.#run(signal, () => driver.transaction(this.#database, (transaction2) => driver.chain(driver.fence(transaction2, key, signal), (row) => {
      if (row === void 0 || integer(key, row, "epoch") !== epoch.value)
        throw new CheckpointFencedError(key, epoch);
      const save = () => driver.save(transaction2, key, checkpoint, changes, signal);
      return write2 === void 0 ? save() : driver.chain(driver.write(transaction2, write2, signal), save);
    })));
  }
  /** The partitions of the group that have a checkpoint, a page at a time. */
  async *list(consumerGroup, options) {
    const signal = options?.signal;
    for await (const row of this.#pages(signal, () => this.#driver.list(this.#database, consumerGroup, options?.stream, signal))) {
      const key = {
        consumerGroup,
        stream: String(row["stream"]),
        partition: String(row["partition"])
      };
      yield {
        stream: key.stream,
        partition: key.partition,
        checkpointId: Number(integer(key, row, "checkpoint_id")),
        epoch: new FencingToken(integer(key, row, "epoch"))
      };
    }
  }
  /**
   * In one transaction: raises the epoch of each key of one partition, or of
   * each partition of a stream, and removes its checkpoint and map states;
   * then runs `write`, also when there was no key (ADR 0023). On SQLite the
   * whole transaction ends before the call returns.
   */
  async reset(consumerGroup, target, options) {
    const signal = options?.signal;
    const write2 = options?.write;
    const driver = this.#driver;
    await this.#run(signal, () => driver.transaction(this.#database, (transaction2) => {
      const removed = driver.reset(transaction2, consumerGroup, target, signal);
      return write2 === void 0 ? removed : driver.chain(removed, () => driver.write(transaction2, write2, signal));
    }));
  }
  /**
   * Provisions the two tables (ADR 0021), then runs the verb. Nothing awaits
   * between the steps on SQLite, so the verb runs before the call returns.
   */
  #run(signal, verb) {
    const driver = this.#driver;
    return driver.promised(() => {
      signal?.throwIfAborted();
      return driver.chain(driver.provision(this.#database, signal), verb);
    });
  }
  /** The rows of each page; no statement stays open between two rows. */
  async *#pages(signal, first) {
    let page = await this.#run(signal, first);
    for (; ; ) {
      yield* page.rows;
      if (page.next === void 0)
        return;
      page = await this.#driver.promised(page.next);
    }
  }
};

// node_modules/@zukhruf/checkpoint/dist/checkpoint-store.js
var bridge = {
  checkpoints: () => {
    throw new Error("checkpoint: the CheckpointStore class has not loaded");
  }
};
var CheckpointStore = class {
  #checkpoints;
  constructor(database) {
    this.#checkpoints = new Checkpoints(database);
  }
  static {
    bridge.checkpoints = (store) => store.#checkpoints;
  }
};
function verbs(store) {
  return bridge.checkpoints(store);
}

// node_modules/@zukhruf/checkpoint/dist/map-state.js
var MapStateView = class {
  #checkpoints;
  #key;
  #name;
  #format;
  #pending;
  constructor(checkpoints, key, name, format, pending) {
    this.#checkpoints = checkpoints;
    this.#key = key;
    this.#name = name;
    this.#format = format;
    this.#pending = pending;
  }
  async get(key, options) {
    options?.signal?.throwIfAborted();
    const pending = this.#pending.get(this.#name);
    const change = pending?.values.get(key);
    if (change !== void 0)
      return change === null ? void 0 : this.#decode(change);
    if (pending?.kind === "replace")
      return void 0;
    const stored2 = await this.#checkpoints.get(this.#key, this.#name, [key], options);
    const value2 = stored2.get(key);
    return value2 === void 0 ? void 0 : this.#decode(value2);
  }
  async has(key, options) {
    options?.signal?.throwIfAborted();
    const pending = this.#pending.get(this.#name);
    const change = pending?.values.get(key);
    if (change !== void 0)
      return change !== null;
    if (pending?.kind === "replace")
      return false;
    const stored2 = await this.#checkpoints.get(this.#key, this.#name, [key], options);
    return stored2.has(key);
  }
  async *entries(options) {
    options?.signal?.throwIfAborted();
    const pending = this.#pending.get(this.#name);
    if (pending?.kind !== "replace") {
      for await (const [key, value2] of this.#checkpoints.scan(this.#key, this.#name, options)) {
        if (!pending?.values.has(key))
          yield [key, this.#decode(value2)];
      }
    }
    for (const [key, change] of pending?.values ?? []) {
      if (change !== null)
        yield [key, this.#decode(change)];
    }
  }
  set(key, value2) {
    this.#changes().set(key, {
      version: this.#format.version,
      json: this.#format.encode(value2)
    });
  }
  delete(key) {
    this.#changes().set(key, null);
  }
  clear() {
    this.#pending.set(this.#name, { kind: "replace", values: /* @__PURE__ */ new Map() });
  }
  #changes() {
    const pending = this.#pending.get(this.#name);
    if (pending !== void 0)
      return pending.values;
    const values = /* @__PURE__ */ new Map();
    this.#pending.set(this.#name, { kind: "over", values });
    return values;
  }
  #decode(value2) {
    try {
      return this.#format.decode(value2.version, value2.json);
    } catch (cause) {
      throw new IncompatibleCheckpointError(this.#key, value2.version, cause);
    }
  }
};

// node_modules/@zukhruf/checkpoint/dist/partition-context.js
var PartitionContext = class {
  consumerGroup;
  stream;
  partition;
  epoch;
  /**
   * The checkpoint that the claim read, or undefined when the partition had
   * none. A commit gives the new checkpoint.
   */
  checkpoint;
  #checkpoints;
  #key;
  #format;
  #pending = /* @__PURE__ */ new Map();
  #checkpointId;
  constructor(store, key, epoch, format, checkpoint) {
    this.#checkpoints = verbs(store);
    this.#key = key;
    this.consumerGroup = key.consumerGroup;
    this.stream = key.stream;
    this.partition = key.partition;
    this.epoch = epoch;
    this.#format = format;
    this.checkpoint = checkpoint;
    this.#checkpointId = checkpoint?.checkpointId ?? 0;
  }
  /**
   * The map state of `name` in this partition (ADR 0006). Each call gives a
   * view over the same values and changes, read and written with `format`.
   */
  state(name, format) {
    return new MapStateView(this.#checkpoints, this.#key, name, format, this.#pending);
  }
  /**
   * Saves the position, the changes of each map state and the next checkpoint
   * id, all of them or none (ADR 0007). With `write`, the store runs it in the
   * same transaction, after it checks the epoch. A commit that throws keeps
   * the changes, so that a retry commits them.
   */
  async commit(position, options) {
    options?.signal?.throwIfAborted();
    const checkpointId2 = this.#checkpointId + 1;
    await this.#checkpoints.commit(this.#key, this.epoch, {
      checkpointId: checkpointId2,
      version: this.#format.version,
      json: this.#format.encode(position)
    }, this.#changes(), options);
    this.#pending.clear();
    this.#checkpointId = checkpointId2;
    return { position, checkpointId: checkpointId2 };
  }
  #changes() {
    const cleared = /* @__PURE__ */ new Set();
    const deleted = /* @__PURE__ */ new Map();
    const set = /* @__PURE__ */ new Map();
    for (const [name, pending] of this.#pending) {
      if (pending.kind === "replace")
        cleared.add(name);
      const removed = /* @__PURE__ */ new Set();
      const written = /* @__PURE__ */ new Map();
      for (const [key, value2] of pending.values) {
        if (value2 === null)
          removed.add(key);
        else
          written.set(key, value2);
      }
      if (removed.size > 0)
        deleted.set(name, removed);
      if (written.size > 0)
        set.set(name, written);
    }
    return { cleared, deleted, set };
  }
};

// node_modules/@zukhruf/checkpoint/dist/consumer-group.js
var ConsumerGroup = class {
  name;
  #store;
  #checkpoints;
  constructor(name, store) {
    this.name = name;
    this.#store = store;
    this.#checkpoints = verbs(store);
  }
  /**
   * Takes the partition with a new epoch, which fences each older claim, and
   * reads its checkpoint in the same statement (ADRs 0005, 0008 and 0019).
   */
  async claim(partition, format, options) {
    options?.signal?.throwIfAborted();
    const key = {
      consumerGroup: this.name,
      stream: partition.stream,
      partition: partition.partition
    };
    const { epoch, stored: stored2 } = await this.#checkpoints.claim(key, options);
    return new PartitionContext(this.#store, key, epoch, format, stored2 === void 0 ? void 0 : {
      position: decode(key, format, stored2),
      checkpointId: stored2.checkpointId
    });
  }
  /** The partitions of this group that have a checkpoint (ADR 0009). */
  async *list(options) {
    options?.signal?.throwIfAborted();
    yield* this.#checkpoints.list(this.name, options);
  }
  /**
   * Removes the checkpoint and the map states of one partition, or of each
   * partition of a stream, and fences their live owners (ADR 0009). With
   * `write`, the store runs it in the same transaction, after it raises the
   * epochs, also when there is no checkpoint to remove (ADR 0023).
   */
  async reset(target, options) {
    options?.signal?.throwIfAborted();
    await this.#checkpoints.reset(this.name, target, options);
  }
};
function decode(key, format, stored2) {
  try {
    return format.decode(stored2.version, stored2.json);
  } catch (cause) {
    throw new IncompatibleCheckpointError(key, stored2.version, cause);
  }
}

// node_modules/@zukhruf/schema-drift/dist/sqlite/sqlite-declaration.js
import { randomUUID } from "node:crypto";

// node_modules/@zukhruf/sql/dist/sqlite/quote-identifier.js
function quoteIdentifier3(name) {
  if (name.includes("\0"))
    throw new RangeError(`A SQLite identifier cannot hold a NUL, which ends the SQL text; this name holds one at index ${name.indexOf("\0")}.`);
  return `"${name.replaceAll('"', '""')}"`;
}

// node_modules/@zukhruf/sqlite-transaction/dist/transaction.js
var SAVEPOINT = "zukhruf_transaction";
function transaction(database, work, options) {
  const owns = !database.isTransaction;
  database.exec(owns ? `BEGIN ${options.mode.toUpperCase()}` : `SAVEPOINT ${SAVEPOINT}`);
  try {
    const result = work();
    if (thenable(result))
      throw new TypeError("A transaction function cannot return a promise");
    database.exec(owns ? "COMMIT" : `RELEASE ${SAVEPOINT}`);
    return result;
  } catch (error) {
    if (database.isTransaction)
      database.exec(owns ? "ROLLBACK" : `ROLLBACK TO ${SAVEPOINT}; RELEASE ${SAVEPOINT}`);
    throw error;
  }
}
function thenable(value2) {
  return typeof value2 === "object" && value2 !== null && "then" in value2 && typeof value2.then === "function";
}

// node_modules/@zukhruf/schema-drift/dist/ownership.js
function declarationName(options) {
  const name = options?.name;
  if (typeof name !== "string" || name.length === 0)
    throw new TypeError(`A declaration needs a name: '<npm package>/<declaration>'. It got ${String(name)}.`);
  return name;
}
function refuseOthers(name, declared) {
  const others = [];
  for (const { qualified: qualified2, kind: kind2, owner } of declared) {
    const other = `${qualified2} (${kind2}) belongs to '${String(owner)}'`;
    if (kind2 !== "schema" && owner !== null && owner !== name)
      others.push(other);
  }
  if (others.length > 0)
    throw new Error(`An object of the declaration belongs to another declaration: ${others.join(", ")}.`);
}

// node_modules/@zukhruf/schema-drift/dist/schema-drift-error.js
var SchemaDriftError = class extends Error {
  name = "SchemaDriftError";
  objects;
  constructor(objects) {
    super([
      "The database does not store the declaration as declared:",
      ...objects.map((object) => object.drift === "removed" ? `  ${object.name} (${object.kind}) is removed and has ${object.rows} rows.` : `  ${object.name} (${object.kind}) is ${object.drift}.`),
      objects.some(({ drift }) => drift === "removed") ? "Move the rows, or apply with rows: 'replace'." : "Apply the declaration."
    ].join("\n"));
    this.objects = objects;
  }
};

// node_modules/@zukhruf/schema-drift/dist/sqlite/sqlite-declaration.js
var SCHEMA = "main";
var LEDGER = "zukhruf_schema_drift";
var LEDGER_TABLE = `CREATE TABLE ${LEDGER} (name TEXT NOT NULL COLLATE NOCASE, kind TEXT NOT NULL, owner TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ')), PRIMARY KEY (kind, name)) STRICT, WITHOUT ROWID`;
var SqliteDeclaration = class {
  // The statements as the caller gave them, in order, frozen, so a package can
  // compose another package's declaration into its own.
  statements;
  #name;
  #objects;
  #devDatabase;
  // name owns each object of the declaration: the package gives it,
  // '<npm package>/<declaration>', the same on every host (ADR 0002).
  // devDatabase opens the empty database in memory. SQLite keeps modules,
  // functions and collations on the connection, so the connection that makes
  // the objects must have those that the statements use (ADR 0005). apply can
  // open it again. The declaration closes it each time.
  constructor(statements, options) {
    this.#name = declarationName(options);
    this.#devDatabase = options.devDatabase ?? (() => open(":memory:"));
    using blank = this.#devDatabase();
    empty(blank);
    this.statements = Object.freeze([...statements]);
    this.#objects = this.statements.map((statement) => declare(blank, statement));
  }
  // The drift of the declaration, and each declared object that the database
  // does not store as declared, in the order of the declaration (ADR 0008).
  drift(database) {
    const objects = this.#objects.flatMap((object) => {
      const found = stored(database, object);
      if (found === void 0)
        return [{ name: object.name, kind: kind(object), drift: "missing" }];
      if (same(object, found))
        return [];
      return [{ name: object.name, kind: kind(object), drift: "stale" }];
    });
    const leftovers = this.#removed(database).flatMap(({ found }) => found === void 0 ? [] : [{ name: found.object.name, kind: kind(found.object) }]).toSorted((left, right) => order(left.kind, right.kind) || order(left.name, right.name));
    if (objects.length === 0)
      return { drift: "fits", objects, leftovers };
    const none = objects.length === this.#objects.length && objects.every(({ drift }) => drift === "missing");
    return { drift: none ? "missing" : "stale", objects, leftovers };
  }
  // A package calls check when it opens, and runs no DDL (ADR 0007).
  check(database) {
    const { drift, objects } = this.drift(database);
    if (drift !== "fits")
      throw new SchemaDriftError(objects);
  }
  // Creates the objects the database does not store. When any stored object
  // differs from its declaration, rows 'replace' replaces every object of the
  // declaration, with its rows: a table can refer to another, and SQLite drops
  // a table only after nothing refers to its rows. Rows 'keep' makes each stale
  // object again, and moves the rows of a stale table into the new one (ADR
  // 0003). Works inside the caller's transaction, or in a write of its own.
  // Each index and trigger on a declared table that the declaration does not
  // name is dropped, with each rows option, as sqlpackage, Atlas and Prisma
  // drop them (ADR 0002); an object on any other table stays. The host gives
  // rows each time it applies, because it knows whether its rows can be made
  // again (ADR 0007).
  apply(database, options) {
    const { rows } = options;
    const given = rows;
    if (given !== "replace" && given !== "keep")
      throw new TypeError(`apply needs rows: 'replace' or 'keep'. It has no default. It got ${String(given)}.`);
    if (this.drift(database).drift === "fits" && this.#undeclared(database).length === 0 && this.#claimed(database) && this.#removed(database).length === 0)
      return;
    const unchecked = rows === "keep" && this.#keepNeedsForeignKeysOff(database);
    const owns = !database.isTransaction;
    if (unchecked && !owns)
      throw new Error("Keeping the rows of a table that other tables reference needs foreign keys off, which SQLite cannot change inside a transaction. Call apply outside a transaction, or turn foreign keys off before it.");
    const change = (accept) => transaction(database, () => {
      const owners = this.#owners(database);
      refuseOthers(this.#name, this.#objects.map((object, index) => ({
        qualified: object.name,
        kind: owners?.[index]?.kind ?? kind(object),
        owner: owners?.[index]?.owner ?? null
      })));
      if (rows === "keep") {
        for (const { object, found } of this.#stale(database))
          if (virtual(object) || virtual(found))
            throw new Error(`The virtual table ${object.name} cannot keep its rows: declare it in its own declaration, and apply that one with rows: 'replace'.`);
      }
      const removed = this.#removed(database);
      if (rows === "keep") {
        const dropped = [
          ...removed.flatMap(({ found }) => found === void 0 ? [] : [found.object]),
          ...this.#stale(database).flatMap(({ object, found }) => object.type === "table" ? [] : [found])
        ];
        const full = dropped.flatMap(({ type, name }) => {
          if (type !== "table")
            return [];
          const count2 = Number(database.prepare(`SELECT count(*) AS n FROM ${qualified(name)}`).get()?.n);
          return count2 === 0 ? [] : [
            {
              name,
              kind: "table",
              drift: "removed",
              rows: count2
            }
          ];
        });
        if (full.length > 0)
          throw new SchemaDriftError(full);
      }
      const views = compiled(database);
      const triggered = writable(database);
      const goneTables = removed.flatMap(({ found }) => found?.object.type === "table" ? [found.object] : []);
      const gone = new Set(goneTables.map(({ name }) => name.toLowerCase()));
      for (const type of ["trigger", "view", "index"])
        for (const { found } of removed)
          if (found?.object.type === type && !gone.has(found.table.toLowerCase())) {
            drop(database, found.object);
            if (type === "view")
              views.delete(found.object.name);
          }
      for (const object of this.#undeclared(database))
        drop(database, object);
      const stale = this.#stale(database);
      for (const { object, found } of stale)
        if (found.type === "view" && object.type !== "view")
          views.delete(found.name);
      if (rows === "keep") {
        const rebuilt = this.#keep(database, stale, owns ? "INSERT OR ABORT" : "INSERT");
        this.#create(database);
        verify(database, rebuilt, views);
      } else {
        if (stale.length > 0)
          for (const object of this.#objects.toReversed()) {
            const found = stored(database, object);
            if (found !== void 0)
              drop(database, found);
          }
        this.#create(database);
      }
      for (const table of goneTables) {
        const referrer = database.prepare(`SELECT "s"."name" FROM sqlite_schema AS "s", pragma_foreign_key_list("s"."name", '${SCHEMA}') AS "f" WHERE "s"."type" = 'table' AND lower("f"."table") = lower(?)`).all(table.name).map(({ name }) => String(name)).find((name) => !gone.has(name.toLowerCase()));
        if (referrer !== void 0)
          throw new Error(`${referrer} references ${table.name}, which the declaration no longer names.`);
      }
      for (const table of dependentsFirst(database, goneTables))
        drop(database, table);
      if (goneTables.length > 0)
        for (const view of views)
          try {
            database.prepare(`SELECT * FROM ${qualified(view)} WHERE 0`);
          } catch (error) {
            throw new Error(`The removal of ${goneTables.map(({ name }) => name).join(", ")} breaks the view ${view}.`, { cause: error });
          }
      for (const table of triggers(database))
        if (triggered.has(table))
          write(database, table);
      this.#record(database);
      accept();
    }, { mode: "immediate" });
    if (unchecked) {
      withoutForeignKeys(database, () => change(() => void 0));
      return;
    }
    try {
      change(() => void 0);
    } catch (error) {
      if (!owns || rows !== "keep" || !foreignKeysOn(database) || !refused(error))
        throw error;
      withoutForeignKeys(database, () => change(() => this.#tryWrites(database, error)));
    }
  }
  // Compiles the writes of each table that the database stores, with foreign
  // keys on. SQLite then looks for each parent table and its key, compiles the
  // triggers and the actions of the foreign keys, and gives an error for what
  // is not there (https://sqlite.org/foreignkeys.html#fk_indexes). It cannot
  // turn foreign keys on in the transaction of apply, so the writes compile in
  // a dev database that has the stored objects and no row. They compile in the
  // database too: only it has its own functions, settings and TEMP triggers.
  // Foreign keys are off there, but a table that only the action of a foreign
  // key writes gets a write of its own, a TEMP table too, and an INSERT of the
  // defaults, which only SET DEFAULT compiles. What else only the connection
  // has, the two cannot see (ADR 0003).
  #tryWrites(database, firstTry) {
    using dev = this.#devDatabase();
    const objects = database.prepare(`SELECT "type", "name", "sql" FROM sqlite_schema WHERE "name" NOT GLOB 'sqlite_*' AND "name" NOT IN (SELECT "name" FROM pragma_table_list WHERE "schema" = '${SCHEMA}' AND "type" = 'shadow') ORDER BY rowid`).all().map(({ type, name, sql }) => ({
      type: String(type),
      name: String(name),
      sql: String(sql)
    }));
    for (const next of ["table", "index", "view", "virtual table", "trigger"])
      for (const object of objects)
        if (kind(object) === next)
          try {
            create(dev, object.sql);
          } catch (error) {
            throw new Error(`The dev database cannot make ${object.name}, so apply cannot try its writes with foreign keys on. Give a devDatabase that has the modules, functions and collations of the database. The first try failed with: ${firstTry.message}`, { cause: error });
          }
    dev.exec("PRAGMA foreign_keys = ON");
    Object.assign(dev.limits, database.limits);
    for (const { name } of database.prepare(`SELECT "name" FROM pragma_table_list WHERE "schema" = 'temp' AND "type" = 'table' AND "name" NOT GLOB 'sqlite_*'`).all())
      write(database, String(name), "temp");
    for (const object of objects)
      if (kind(object) === "table") {
        write(database, object.name);
        database.prepare(`INSERT INTO ${qualified(object.name)} DEFAULT VALUES`);
        write(dev, object.name);
      }
  }
  // The objects that the ledger says this name owns and that the declaration
  // no longer names, each with what the database stores under its name. A
  // table that becomes a view under its name is stale, not removed.
  #removed(database) {
    if (stored(database, { type: "table", name: LEDGER }) === void 0)
      return [];
    const declared = new Set(this.#objects.map(({ type, name }) => namespaced(type, name)));
    return database.prepare(`SELECT kind, name FROM ${qualified(LEDGER)} WHERE owner = ?`).all(this.#name).map((row) => ({ kind: String(row.kind), name: String(row.name) })).filter((row) => !declared.has(namespaced(row.kind, row.name))).map((row) => {
      const found = present(database, row);
      const owned = found !== void 0 && ledgerRow(database, found.object)?.owner === this.#name;
      return { ...row, found: owned ? found : void 0 };
    });
  }
  // Whether the ledger holds a row of this name for each declared object, of
  // its kind.
  #claimed(database) {
    const owners = this.#owners(database);
    return owners !== void 0 && this.#objects.every((object, index) => owners[index]?.owner === this.#name && owners[index].kind === kind(object));
  }
  // The ledger row that owns the name of each declared object, in the order of
  // the declaration, or undefined when the database has no ledger. The lookup
  // in sqlite_schema predicts rather than tries: a read of a missing table
  // fails only with SQLite's generic error 1.
  #owners(database) {
    if (stored(database, { type: "table", name: LEDGER }) === void 0)
      return void 0;
    return this.#objects.map((object) => ledgerRow(database, object));
  }
  // The ledger records the name that owns each declared object, as a kubectl
  // ApplySet records its members (ADR 0002). It holds no checksum: drift
  // compares the stored text with the dev database (ADR 0008). An object of a
  // version before the ledger gets the row of the first declaration that
  // names it.
  #record(database) {
    if (stored(database, { type: "table", name: LEDGER }) === void 0)
      create(database, LEDGER_TABLE);
    const declared = new Set(this.#objects.map((object) => `${kind(object)} ${object.name.toLowerCase()}`));
    const forget = database.prepare(`DELETE FROM ${qualified(LEDGER)} WHERE owner = ? AND kind = ? AND name = ?`);
    for (const { kind: owned, name } of database.prepare(`SELECT kind, name FROM ${qualified(LEDGER)} WHERE owner = ?`).all(this.#name))
      if (!declared.has(`${String(owned)} ${String(name).toLowerCase()}`))
        forget.run(this.#name, String(owned), String(name));
    const row = database.prepare(`INSERT INTO ${qualified(LEDGER)} (name, kind, owner) VALUES (?, ?, ?) ON CONFLICT (kind, name) DO UPDATE SET name = excluded.name, owner = excluded.owner, applied_at = excluded.applied_at`);
    for (const object of this.#objects)
      row.run(object.name, kind(object), this.#name);
  }
  #keepNeedsForeignKeysOff(database) {
    return foreignKeysOn(database) && this.#stale(database).some(({ object, found }) => object.type === "table" && found.type === "table" && referenced(database, found.name));
  }
  // The indexes and triggers on the declared tables that the declaration does
  // not name. An index that the CREATE TABLE makes for a PRIMARY KEY or a
  // UNIQUE has no SQL in sqlite_schema, so it is never one of them.
  #undeclared(database) {
    const tables = new Set(this.#objects.filter(({ type }) => type === "table").map(({ name }) => name.toLowerCase()));
    const declared = new Set(this.#objects.map(({ type, name }) => namespaced(type, name)));
    return database.prepare(`SELECT "type", "name", "sql", "tbl_name" FROM sqlite_schema WHERE "type" IN ('index', 'trigger') AND "sql" IS NOT NULL`).all().filter(({ type, name, tbl_name }) => tables.has(String(tbl_name).toLowerCase()) && !declared.has(namespaced(type, name))).map(({ type, name, sql }) => ({
      type: String(type),
      name: String(name),
      sql: String(sql)
    }));
  }
  #create(database) {
    for (const object of this.#objects)
      if (stored(database, object) === void 0)
        create(database, object.sql);
  }
  #stale(database) {
    return this.#objects.flatMap((object) => {
      const found = stored(database, object);
      return found !== void 0 && !same(object, found) ? [{ object, found }] : [];
    });
  }
  // Drops each stale index, trigger and view, and each index and trigger on a
  // stale table, rebuilds each stale table, and gives the names of the rebuilt
  // tables. SQLite keeps PRAGMA
  // legacy_alter_table after a rollback, so the old value comes back in any
  // case.
  #keep(database, stale, insert) {
    const tables = stale.filter(({ object, found }) => object.type === "table" && found.type === "table");
    for (const entry of stale) {
      if (tables.includes(entry))
        continue;
      const found = stored(database, entry.found);
      if (found !== void 0)
        drop(database, found);
    }
    if (tables.length === 0)
      return [];
    for (const { found } of tables)
      for (const { type, name } of database.prepare(`SELECT "type", "name" FROM sqlite_schema WHERE "type" IN ('index', 'trigger') AND "sql" IS NOT NULL AND lower("tbl_name") = lower(?)`).all(found.name))
        drop(database, { type: String(type), name: String(name) });
    const legacy = Number(database.prepare("PRAGMA legacy_alter_table").get()?.legacy_alter_table);
    database.exec("PRAGMA legacy_alter_table = ON");
    try {
      for (const { object, found } of tables)
        this.#rebuild(database, object, found, insert);
    } finally {
      database.exec(`PRAGMA legacy_alter_table = ${legacy}`);
    }
    return tables.map(({ object }) => object.name);
  }
  // Renames the stored table away, makes it from its declared text, and copies
  // the columns that both have, by name. With legacy_alter_table on, the
  // rename leaves the references of other tables, views and triggers to the
  // name. A column only the declaration has gets its default, and a column
  // only the stored table has is discarded. The indexes and triggers on the
  // table are gone before it, and apply makes the declared ones again when it
  // makes the missing objects.
  #rebuild(database, object, found, insert) {
    const old = `${found.name}_${randomUUID().replaceAll("-", "")}`;
    database.exec(`ALTER TABLE ${qualified(found.name)} RENAME TO ${quoteIdentifier3(old)}`);
    const counter = sequence(database, old);
    create(database, object.sql);
    const columns = new Set(names(database, object.name).map((name) => name.toLowerCase()));
    const shared = names(database, old).filter((name) => columns.has(name.toLowerCase())).map(quoteIdentifier3);
    const into = [...shared];
    const from = [...shared];
    const target = rowid(database, object.name);
    const source = rowid(database, old);
    if (target !== void 0 && source !== void 0) {
      into.unshift(target);
      from.unshift(source);
    }
    if (into.length > 0)
      database.exec(`${insert} INTO ${qualified(object.name)} (${into.join(", ")}) SELECT ${from.join(", ")} FROM ${qualified(old)}`);
    if (counter !== void 0)
      database.prepare(`UPDATE ${qualified("sqlite_sequence")} SET "seq" = ? WHERE "name" = ?`).run(counter, object.name);
    database.exec(`DROP TABLE ${qualified(old)}`);
  }
};
function empty(blank) {
  const object = blank.prepare('SELECT "name" FROM sqlite_schema').get();
  if (object !== void 0)
    throw new Error(`The dev database must be empty. It holds ${String(object.name)}.`);
}
function declare(blank, element) {
  const last = Number(blank.prepare('SELECT coalesce(max(rowid), 0) AS "last" FROM sqlite_schema').get()?.last);
  const statement = blank.prepare(element);
  statement.run();
  if (holds(blank, element.slice(statement.sourceSQL.length)))
    throw new Error(`An element of a declaration holds one statement. This element holds more: ${element}`);
  const made = blank.prepare('SELECT "type", "name", "sql" FROM sqlite_schema WHERE rowid > ? ORDER BY rowid').get(last);
  if (made === void 0)
    throw new Error(`An element of a declaration makes one object. This element makes none: ${element}`);
  return {
    type: String(made.type),
    name: String(made.name),
    sql: String(made.sql)
  };
}
function holds(database, text2) {
  try {
    return database.prepare(text2).sourceSQL !== "";
  } catch (error) {
    return Error.isError(error) && "code" in error && error.code === "ERR_SQLITE_ERROR";
  }
}
function same(object, found) {
  return tokens(object.sql) === tokens(found.sql);
}
function tokens(sql) {
  const tight = /* @__PURE__ */ new Set(["(", ")", ",", ";"]);
  let text2 = "";
  let previous = "";
  let gap = false;
  for (const [token] of sql.matchAll(/[ \t\n\f\r]+|--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|[\s\S]/gy)) {
    if (/^(?:[ \t\n\f\r]|--|\/\*)/.test(token)) {
      gap = true;
      continue;
    }
    if (gap && text2 !== "" && !tight.has(previous) && !tight.has(token))
      text2 += " ";
    text2 += token;
    previous = token;
    gap = false;
  }
  return text2;
}
function virtual(object) {
  return /^CREATE VIRTUAL TABLE /i.test(object.sql);
}
function kind(object) {
  if (virtual(object))
    return "virtual table";
  switch (object.type) {
    case "table":
    case "index":
    case "view":
    case "trigger":
      return object.type;
    default:
      throw new Error(`sqlite_schema lists ${object.name} with the type ${object.type}.`);
  }
}
function rowid(database, table) {
  const list = database.prepare(`SELECT "wr" FROM pragma_table_list(?) WHERE "schema" = '${SCHEMA}'`).get(table);
  if (Number(list?.wr) === 1)
    return void 0;
  const columns = new Set(names(database, table).map((name) => name.toLowerCase()));
  return ["rowid", "_rowid_", "oid"].find((name) => !columns.has(name));
}
function sequence(database, table) {
  if (stored(database, { type: "table", name: "sqlite_sequence" }) === void 0)
    return void 0;
  const row = database.prepare(`SELECT "seq" FROM ${qualified("sqlite_sequence")} WHERE "name" = ?`).get(table);
  return row === void 0 ? void 0 : Number(row.seq);
}
function namespaced(type, name) {
  return `${String(type === "trigger")} ${String(name).toLowerCase()}`;
}
function ledgerRow(database, object) {
  const rows = database.prepare(`SELECT kind, name, owner FROM ${qualified(LEDGER)} WHERE name = ?`).all(object.name).filter((row) => namespaced(row.kind, row.name) === namespaced(object.type, object.name)).map((row) => ({ kind: String(row.kind), owner: String(row.owner) }));
  const holder = kind(stored(database, object) ?? object);
  return rows.find((row) => row.kind === holder) ?? rows[0];
}
function stored(database, { type, name }) {
  const row = database.prepare(`SELECT "type", "name", "sql" FROM sqlite_schema WHERE lower("name") = lower(?)`).all(name).find((row2) => namespaced(row2.type, row2.name) === namespaced(type, name));
  return row === void 0 ? void 0 : { type: String(row.type), name: String(row.name), sql: String(row.sql) };
}
function qualified(name, schema = SCHEMA) {
  return `${schema}.${quoteIdentifier3(name)}`;
}
function create(database, sql) {
  database.exec(sql.replace(/^CREATE (?:UNIQUE |VIRTUAL )?(?:TABLE|INDEX|VIEW|TRIGGER) /, (head) => `${head}${SCHEMA}.`));
}
function drop(database, object) {
  database.exec(`DROP ${object.type.toUpperCase()} ${qualified(object.name)}`);
}
function names(database, table, schema = SCHEMA) {
  return database.prepare(`SELECT "name" FROM pragma_table_info(?, ?)`).all(table, schema).map(({ name }) => String(name));
}
function compiled(database) {
  return new Set(database.prepare(`SELECT "name" FROM sqlite_schema WHERE "type" = 'view'`).all().map(({ name }) => String(name)).filter((name) => {
    try {
      database.prepare(`SELECT * FROM ${qualified(name)} WHERE 0`);
      return true;
    } catch {
      return false;
    }
  }));
}
function write(database, table, schema = SCHEMA) {
  const columns = names(database, table, schema).map(quoteIdentifier3);
  const name = qualified(table, schema);
  database.prepare(`DELETE FROM ${name} WHERE 0`);
  database.prepare(`INSERT INTO ${name} (${columns.join(", ")}) SELECT ${columns.join(", ")} FROM ${name} WHERE 0`);
  database.prepare(`UPDATE ${name} SET ${columns.map((column) => `${column} = ${column}`).join(", ")} WHERE 0`);
}
function triggers(database) {
  return new Set(database.prepare(`SELECT DISTINCT "tbl_name" FROM sqlite_schema WHERE "type" = 'trigger'`).all().map(({ tbl_name }) => String(tbl_name)));
}
function writable(database) {
  return new Set([...triggers(database)].filter((table) => {
    try {
      write(database, table);
      return true;
    } catch {
      return false;
    }
  }));
}
function verify(database, tables, views) {
  if (tables.length > 0) {
    const broken = database.prepare(`PRAGMA ${SCHEMA}.foreign_key_check`).get();
    if (broken !== void 0)
      throw new Error(`The kept rows break a foreign key: row ${String(broken.rowid)} of ${String(broken.table)} refers to a row of ${String(broken.parent)} that does not exist.`);
  }
  for (const table of tables)
    write(database, table);
  for (const view of views)
    try {
      database.prepare(`SELECT * FROM ${qualified(view)} WHERE 0`);
    } catch (error) {
      throw new Error(`The rebuild breaks the view ${view}.`, {
        cause: error
      });
    }
}
function referenced(database, table) {
  return database.prepare(`SELECT 1 FROM sqlite_schema AS "s", pragma_foreign_key_list("s"."name", '${SCHEMA}') AS "f" WHERE "s"."type" = 'table' AND lower("f"."table") = lower(?)`).get(table) !== void 0;
}
function foreignKeysOn(database) {
  return Number(database.prepare("PRAGMA foreign_keys").get()?.foreign_keys) === 1;
}
function withoutForeignKeys(database, work) {
  database.exec("PRAGMA foreign_keys = OFF");
  try {
    work();
  } finally {
    database.exec("PRAGMA foreign_keys = ON");
  }
}
function refused(error) {
  return Error.isError(error) && "errcode" in error && [1, 19].includes(Number(error.errcode) % 256);
}
function present(database, row) {
  const found = database.prepare(`SELECT "type", "name", "sql", "tbl_name" FROM sqlite_schema WHERE lower("name") = lower(?) AND "sql" IS NOT NULL`).all(row.name).find(({ type, name }) => namespaced(type, name) === namespaced(row.kind, row.name));
  return found === void 0 ? void 0 : {
    object: {
      type: String(found.type),
      name: String(found.name),
      sql: String(found.sql)
    },
    table: String(found.tbl_name)
  };
}
function dependentsFirst(database, tables) {
  const left = [...tables];
  const ordered = [];
  while (left.length > 0) {
    const index = left.findIndex((table) => !left.some((other) => other !== table && database.prepare(`SELECT 1 FROM pragma_foreign_key_list(?, '${SCHEMA}') WHERE lower("table") = lower(?)`).get(other.name, table.name) !== void 0));
    ordered.push(...left.splice(index === -1 ? 0 : index, 1));
  }
  return ordered;
}
function order(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

// node_modules/@zukhruf/database/dist/declaration-names.js
var DeclarationNames = class {
  #statements = /* @__PURE__ */ new Map();
  /** Keeps the statements of a new name; throws a TypeError when a kept name has other statements. */
  claim(declaration2) {
    const statements = this.#statements.get(declaration2.name);
    if (statements === void 0)
      this.#statements.set(declaration2.name, [...declaration2.statements]);
    else if (!sameStatements(statements, declaration2.statements))
      throw new TypeError(`Two declarations have the name '${declaration2.name}' and other statements: each store's declaration needs a name of its own.`);
  }
};
function sameStatements(kept, given) {
  return kept.length === given.length && kept.every((statement, at) => statement === given[at]);
}

// node_modules/@zukhruf/database/dist/sqlite/sqlite-database-transaction.js
var SqliteDatabaseTransaction = class {
  /** The engine, by which a store picks its driver. */
  engine = "sqlite";
  /** The connection of the database, inside the open transaction. */
  connection;
  constructor(connection) {
    this.connection = connection;
  }
};

// node_modules/@zukhruf/database/dist/sqlite/sqlite-database.js
var SqliteDatabase = class {
  /** The engine, by which a store picks its driver. */
  engine = "sqlite";
  /** The connection that the host built; a store's driver runs on it. */
  connection;
  #migrate;
  #names = new DeclarationNames();
  /** The names whose provision fits; one that threw is not kept. */
  #provisioned = /* @__PURE__ */ new Set();
  /** The declarations provisioned in the open transaction. */
  #inTransaction = /* @__PURE__ */ new Set();
  constructor(connection, options) {
    this.connection = connection;
    this.#migrate = options?.migrate ?? true;
  }
  /**
   * Runs work in a transaction, synchronously, as node:sqlite is: commits when
   * work returns and gives back its value, rolls back when it throws and
   * rethrows. Work gets the database of the transaction, which no store takes
   * (ADR 0004). A work that returns a promise is refused with a TypeError and
   * rolled back: its awaits would let other statements of the connection run
   * inside the transaction.
   */
  transaction(work) {
    this.connection.exec("BEGIN IMMEDIATE");
    this.#inTransaction.clear();
    try {
      const value2 = synchronous(work(new SqliteDatabaseTransaction(this.connection)));
      this.connection.exec("COMMIT");
      return value2;
    } catch (error) {
      if (this.connection.isTransaction)
        this.connection.exec("ROLLBACK");
      for (const name of this.#inTransaction)
        this.#provisioned.delete(name);
      throw error;
    } finally {
      this.#inTransaction.clear();
    }
  }
  /**
   * Makes the declaration fit once for every store of this database: applies
   * it with rows, or only checks it when the database was built with
   * `migrate: false`. A store calls it before its first statement. It is
   * synchronous, as node:sqlite is, so a store's synchronous read provisions
   * first (ADR 0002): a drift throws `SchemaDriftError`, and an aborted signal
   * throws before anything runs. One connection is one session, so a
   * provision during a transaction makes its objects in that transaction, and
   * its rollback undoes them: the provision is then forgotten, and the next
   * operation runs it again.
   */
  provision(declaration2, options) {
    options.signal?.throwIfAborted();
    this.#names.claim(declaration2);
    if (this.#provisioned.has(declaration2.name))
      return;
    const made = new SqliteDeclaration(declaration2.statements, {
      name: declaration2.name
    });
    if (this.#migrate)
      made.apply(this.connection, { rows: options.rows });
    else
      made.check(this.connection);
    this.#provisioned.add(declaration2.name);
    if (this.connection.isTransaction)
      this.#inTransaction.add(declaration2.name);
  }
};
function synchronous(value2) {
  if (typeof value2 === "object" && value2 !== null && "then" in value2 && typeof value2.then === "function")
    throw new TypeError("The work of a SQLite transaction runs synchronously, as node:sqlite does: it cannot return a promise.");
  return value2;
}

// node_modules/@zukhruf/shutdown/dist/shutdown.js
import { convertProcessSignalToExitCode } from "node:util";
import { isMainThread } from "node:worker_threads";
var terminationSignals = [
  "SIGINT",
  "SIGTERM",
  "SIGHUP"
];
var TerminationSignalReceived = class extends DOMException {
  terminationSignal;
  constructor(terminationSignal) {
    super(`The process received ${terminationSignal}`, "AbortError");
    this.terminationSignal = terminationSignal;
  }
};
var isPidOne = isMainThread && process.pid === 1;
var execveRefused = /* @__PURE__ */ new Set([
  "ENOENT",
  "EACCES",
  "ERR_ACCESS_DENIED"
]);
function endWithoutTheThreadPool() {
  try {
    process.execve?.("/bin/sh", ["sh", "-c", `exit ${Number(process.exitCode) & 255}`], {});
  } catch (error) {
    if (!Error.isError(error) || !("code" in error) || !execveRefused.has(error.code)) {
      throw error;
    }
  }
}
function endAtSecondCrash(error) {
  console.error(error);
  process.exit(1);
}
var Shutdown = class {
  #controller = new AbortController();
  // A second termination signal gets the default action (ADR 0002). The
  // crash listeners stay: see #onCrash.
  #onTerminationSignal = (signal) => {
    this.#stopListeningForSignals();
    this.#controller.abort(new TerminationSignalReceived(signal));
  };
  // With a listener, Node.js does not write the error, so the package does
  // (ADR 0003). A crash after a termination signal ends the process at once:
  // process.exit() emits 'exit', and there the process dies by the signal.
  // The default of Node.js would lose the error: with no listener, it emits
  // 'exit' before it writes the error (lib/internal/process/execution.js).
  #onCrash = (error) => {
    console.error(error);
    if (this.#controller.signal.reason instanceof TerminationSignalReceived) {
      process.exit();
    }
    this.#stopListeningForSignals();
    this.#stopListeningForCrashes();
    if (isPidOne) {
      process.on("uncaughtException", endAtSecondCrash);
      process.on("unhandledRejection", endAtSecondCrash);
    }
    this.#controller.abort(error);
  };
  // After the cleanup, the process dies by the termination signal that caused
  // the shutdown (ADR 0001). The other listeners for that signal go first, or
  // one of them would take it. The kernel does not apply the default action
  // to PID 1, so there the process lives on, and it exits with the code that a
  // shell shows for the signal. After a crash, the exit code is 1 (ADR 0003).
  #onExit = () => {
    const cause = this.#controller.signal.reason;
    if (cause instanceof TerminationSignalReceived) {
      process.removeAllListeners(cause.terminationSignal);
      process.kill(process.pid, cause.terminationSignal);
      process.exitCode = convertProcessSignalToExitCode(cause.terminationSignal);
    } else if (this.#controller.signal.aborted) {
      const { exitCode } = process;
      if (exitCode === void 0 || exitCode === null || exitCode === 0)
        process.exitCode = 1;
    }
    if (isPidOne && this.#controller.signal.aborted) {
      endWithoutTheThreadPool();
    }
  };
  constructor() {
    for (const signal of terminationSignals) {
      process.on(signal, this.#onTerminationSignal);
    }
    process.on("uncaughtException", this.#onCrash);
    process.on("unhandledRejection", this.#onCrash);
    process.on("exit", this.#onExit);
  }
  get signal() {
    return this.#controller.signal;
  }
  #stopListeningForSignals() {
    for (const signal of terminationSignals) {
      process.off(signal, this.#onTerminationSignal);
    }
  }
  #stopListeningForCrashes() {
    process.off("uncaughtException", this.#onCrash);
    process.off("unhandledRejection", this.#onCrash);
  }
  // A stop request that came before the end of the scope stays. Each listener
  // left after it ends the process by its cause, so the end of the scope
  // removes none of them.
  [Symbol.dispose]() {
    if (this.#controller.signal.aborted) {
      return;
    }
    this.#stopListeningForSignals();
    this.#stopListeningForCrashes();
    process.off("exit", this.#onExit);
    this.#controller.abort(new DOMException("The shutdown scope ended", "AbortError"));
  }
};

// scripts/sweep.ts
var usage = `Usage: node scripts/dist/sweep.mjs <experiment.ts> [--design screening] [--seed 1] [--replicates N] [--limit 1] [--db sweep.sqlite] [--smoke]

Runs the configurations of a design in a seeded random order, each replicate
shuffled on its own, and stores each response in SQLite. A stopped sweep
(Ctrl-C) resumes where its last commit ended when run again with the same
design, seed and replicates.

<experiment.ts> exports plain data and one function, and needs no package
(scripts/experiment.ts has its types). A timing experiment
(assets/experiment.ts is a template) exports:
  factors    each factor a list of levels [{ value, source }, ...] or a range
             { type: 'int' | 'float', low, high, step? | log?, source }
  bans       optional: [{ when: { factor: [values] | { gt, gte, lt, lte } },
             source }, ...], the combinations that cannot run
  baseline   the values of the configuration every variant is compared with
  measure    (values, signal, { smoke }) => Promise<{ value: number; output: string }>
             value is the response; output is what the run returned, held
             to the baseline's output (the oracle)

A quality experiment (assets/quality-experiment.ts is a template) exports
factors, bans and baseline, and:
  measures   [{ name, higherIsBetter }, ...], each measure and its direction
  rule       { success: [names], guardrails: [{ measure, margin: { absolute }
             | { relative } }], secondaries: [names] }: the DecisionRule of
             @zukhruf/evals that decides ship or dont-ship. It names every
             measure; the database stores it, with the measures, before the
             first run and refuses a later run whose rule or measures differ
  measure    (values, signal, { smoke }) => Promise<{ [measure]: { [case id]:
             score } }>: the score of each case, the same cases in every
             configuration; the labels it scores against are the oracle
  split      { test: [case ids] }: the cases held out of the choice; every
             other case is a dev case. compare decides on the dev cases, and
             compare --test scores the test cases once, for the dev winner
             and the runner-up. A design of three or more configurations
             needs it: choosing the best of several on the cases you report
             favours the luckiest one, so sweep refuses it without a split.
             Two configurations under a rule fixed in advance need none. The
             database stores it and refuses a later run whose split differs

  --design D       screening (default): few runs, balanced per factor, that
                   show which factors matter (a range: its low and high)
                   neighbourhood: each change of one factor of the baseline
                   grid | sample=N | response-surface[=face-centered|box-behnken]
                   | fractional=K | covering=T; the baseline is always added
  --seed N         seeds the run order, screening and sample= (default 1)
  --replicates N   runs of the whole design, each shuffled (default 10 for
                   timing, 1 for quality: its cases are the pairing unit, and
                   the replicates of a case are averaged)
  --limit N        runs at once (default 1; keep 1 for timings)
  --db PATH        the SQLite file (default sweep.sqlite)
  --smoke          runs each configuration once with { smoke: true }, so
                   measure can read a subset, and records it in the db's
                   smoke table, which compare never reads; takes no
                   --replicates
  -h, --help       print this help`;
var UsageError = class extends Error {
  name = "UsageError";
};
var RefusedError = class extends Error {
  name = "RefusedError";
};
function count(text2, what) {
  const value2 = Number(text2);
  if (text2 === void 0 || !Number.isInteger(value2) || value2 < 1) {
    throw new UsageError(
      `${what} must be a whole number of at least 1, not "${text2 ?? "undefined"}".`
    );
  }
  return value2;
}
function parseDesign(text2) {
  const [kind2, argument] = text2.split("=", 2);
  switch (kind2) {
    case "screening":
    case "neighbourhood":
    case "grid": {
      if (argument !== void 0) {
        throw new UsageError(`--design ${kind2} takes no "=".`);
      }
      return { kind: kind2 };
    }
    case "sample": {
      return { kind: kind2, n: count(argument, "--design sample=N") };
    }
    case "fractional": {
      return { kind: kind2, reduction: count(argument, "--design fractional=K") };
    }
    case "covering": {
      return { kind: kind2, strength: count(argument, "--design covering=T") };
    }
    case "response-surface": {
      if (argument === void 0 || argument === "face-centered" || argument === "box-behnken") {
        return { kind: kind2, design: argument ?? "face-centered" };
      }
      throw new UsageError(
        `--design response-surface takes =face-centered or =box-behnken, not "=${argument}".`
      );
    }
    default: {
      throw new UsageError(`Unknown --design "${text2}".`);
    }
  }
}
function designName(design) {
  switch (design.kind) {
    case "screening":
    case "neighbourhood":
    case "grid": {
      return design.kind;
    }
    case "sample": {
      return `sample=${design.n}`;
    }
    case "response-surface": {
      return `response-surface=${design.design}`;
    }
    case "fractional": {
      return `fractional=${design.reduction}`;
    }
    case "covering": {
      return `covering=${design.strength}`;
    }
  }
}
function generated(design, space, baseline, seed) {
  switch (design.kind) {
    case "screening": {
      return screening(space, { random: defaultRng(seed) });
    }
    case "neighbourhood": {
      return neighbourhood(space, baseline);
    }
    case "grid": {
      return [...grid(space)];
    }
    case "sample": {
      return sample(space, design.n, defaultRng(seed));
    }
    case "response-surface": {
      return responseSurface(space, { design: design.design });
    }
    case "fractional": {
      return fractional(space, { reduction: design.reduction });
    }
    case "covering": {
      return coveringArray(space, { strength: design.strength });
    }
  }
}
function designed(design, space, baseline, seed) {
  try {
    return generated(design, space, baseline, seed);
  } catch (error) {
    if (!(error instanceof SearchSpaceError)) throw error;
    throw new UsageError(`--design ${designName(design)}: ${error.message}`);
  }
}
function isMeasure(value2) {
  return typeof value2 === "function";
}
var imported = (file) => import(pathToFileURL(resolve(file)).href);
async function loadExperiment(file) {
  const {
    factors,
    bans = [],
    baseline,
    measure,
    measures,
    rule,
    split
  } = await imported(file);
  if (!isFactors(factors) || !isBans(bans) || !isFactorValues(baseline) || !isMeasure(measure)) {
    throw new UsageError(
      `${file} must export factors (an object of factors), optionally bans (a list), baseline (its values) and measure(values, signal, trial).`
    );
  }
  const declared = { ...declaredSpace(file, factors, bans, baseline), measure };
  if (measures === void 0 && rule === void 0) {
    if (split !== void 0) {
      throw new UsageError(
        `${file}: split holds out cases of a quality experiment; a timing experiment has no cases.`
      );
    }
    return { ...declared, kind: "timing" };
  }
  if (!isMeasures(measures) || !isDecisionRule(rule)) {
    throw new UsageError(
      `${file}: a quality experiment exports both measures ([{ name, higherIsBetter }, ...]) and rule ({ success, guardrails, secondaries }).`
    );
  }
  const refused2 = refusedDeclaration({ rule, measures });
  if (refused2 !== void 0) throw new UsageError(`${file}: ${refused2}`);
  const quality = { ...declared, kind: "quality", rule, measures };
  if (split === void 0) return quality;
  const exported = exportedSplit(split);
  if ("refused" in exported) {
    throw new UsageError(`${file}: ${exported.refused}`);
  }
  return { ...quality, split: exported.split };
}
function declaredSpace(file, factors, bans, baseline) {
  try {
    const space = new SearchSpace(factors, { bans });
    return { space, baseline: space.configuration(baseline) };
  } catch (error) {
    if (!(error instanceof SearchSpaceError)) throw error;
    throw new UsageError(`${file}: ${error.message}`);
  }
}
async function measured(experiment, values, signal, trial) {
  const result = await experiment.measure(values, signal, trial);
  if (typeof result === "object" && result !== null && "value" in result && typeof result.value === "number" && Number.isFinite(result.value) && "output" in result && typeof result.output === "string") {
    return { value: result.value, output: result.output };
  }
  throw new TypeError(
    `measure(${JSON.stringify(values)}) gave ${JSON.stringify(result)}; it must give { value: a finite number, output: a string }.`
  );
}
function refusal(db, stored2, asked) {
  if (stored2.design !== asked.design || stored2.seed !== asked.seed || stored2.replicates !== asked.replicates) {
    return `${db} holds the sweep --design ${stored2.design} --seed ${stored2.seed} --replicates ${stored2.replicates}, not --design ${asked.design} --seed ${asked.seed} --replicates ${asked.replicates}. Run with those options to resume it, or give another --db.`;
  }
  if (stored2.baseline !== asked.baseline) {
    return `${db} holds a sweep of the baseline ${JSON.stringify(stored2.baselineValues)}, not ${JSON.stringify(asked.baselineValues)}. Give another --db.`;
  }
  if (stored2.fingerprint !== asked.fingerprint) {
    return `${db} holds a sweep of other configurations: the experiment's space changed since it started. Give another --db.`;
  }
  if (stored2.kind !== asked.kind) {
    return `${db} holds a ${stored2.kind} sweep, and the experiment is of the ${asked.kind} kind. Give another --db.`;
  }
  if (stored2.kind === "quality" && asked.kind === "quality") {
    for (const part of ["rule", "measures"]) {
      const before = canonicalJson(stored2[part]);
      const now = canonicalJson(asked[part]);
      if (before !== now) {
        return `${db} holds a sweep decided by the ${part} ${before}, not ${now}: the decision is fixed before any score. Give another --db to sweep with the new ${part}.`;
      }
    }
    const held = (split) => split === void 0 ? "no split" : `the split ${canonicalJson(split)}`;
    if (held(stored2.split) !== held(asked.split)) {
      return `${db} holds a sweep with ${held(stored2.split)}, not ${held(asked.split)}: the cases held out are fixed before any score. Give another --db to sweep with the new split.`;
    }
  }
  return void 0;
}
function parsed() {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      design: { type: "string", default: "screening" },
      seed: { type: "string", default: "1" },
      replicates: { type: "string" },
      limit: { type: "string", default: "1" },
      db: { type: "string", default: "sweep.sqlite" },
      smoke: { type: "boolean", default: false },
      help: { type: "boolean", short: "h" }
    }
  });
  if (options.help) {
    console.log(usage);
    return void 0;
  }
  const [file, ...rest] = positionals;
  if (file === void 0 || rest.length > 0) {
    throw new UsageError("Give one experiment file.");
  }
  const seed = Number(options.seed);
  if (!Number.isSafeInteger(seed) || seed < 0) {
    throw new UsageError(
      `--seed must be a whole number of at least 0, not "${options.seed}".`
    );
  }
  if (options.smoke && options.replicates !== void 0) {
    throw new UsageError(
      "--smoke runs each configuration once: drop --replicates."
    );
  }
  return {
    file,
    design: parseDesign(options.design),
    seed,
    replicates: options.replicates === void 0 ? void 0 : count(options.replicates, "--replicates"),
    limit: count(options.limit, "--limit"),
    db: resolve(options.db),
    smoke: options.smoke
  };
}
var timingRun = (experiment) => ({
  async run(run, signal) {
    const load = loadavg()[0] ?? Number.NaN;
    const { value: value2, output } = await measured(
      experiment,
      run.configuration.values,
      signal,
      { smoke: false }
    );
    return {
      run: run.order,
      configuration: run.configuration.id,
      values: run.configuration.values,
      replicate: run.replicate,
      value: value2,
      output: sha256(output),
      load
    };
  },
  insert: insertResponses,
  line: (response) => `${response.value}`
});
var means = (scores) => [...scores].map(
  ([name, cases]) => `${name} ${Number(mean([...cases.values()]).toPrecision(4))}`
).join(", ");
function checkSplit(split, cases) {
  const refused2 = split && refusedSplit(split, cases);
  if (refused2 !== void 0) throw new RefusedError(refused2);
}
function qualityRun(experiment, first) {
  let cases = first;
  return {
    async run(run, signal) {
      const load = loadavg()[0] ?? Number.NaN;
      const at = (/* @__PURE__ */ new Date()).toISOString();
      const values = run.configuration.values;
      const scores = checkedScores(
        await experiment.measure(values, signal, { smoke: false }),
        experiment.measures,
        values
      );
      const scored = caseIds(scores);
      cases ??= scored;
      if (scored.join("\n") !== cases.join("\n")) {
        throw new RefusedError(
          `measure(${JSON.stringify(values)}) scored the cases ${scored.join(", ")}, not the cases of the first run, ${cases.join(", ")}: every configuration scores the same cases, so each case pairs a variant with the baseline.`
        );
      }
      checkSplit(experiment.split, scored);
      return {
        run: run.order,
        configuration: run.configuration.id,
        values,
        replicate: run.replicate,
        load,
        at,
        scores
      };
    },
    insert: insertQualityResponses,
    line: (response) => means(response.scores)
  };
}
var sha256 = (text2) => hash2("sha256", text2);
var nextRun = {
  version: 1,
  encode: (order2) => order2,
  decode: (version, json2) => {
    if (version !== 1 || typeof json2 !== "number") {
      throw new TypeError(
        `Unknown checkpoint position ${JSON.stringify(json2)} of version ${version}`
      );
    }
    return json2;
  }
};
async function smoke(experiment, configurations, { design, db, limit }, signal) {
  console.log(
    `smoke ${designName(design)}: ${configurations.length} configurations, once each; db ${db}`
  );
  const trial = { smoke: true };
  const smoked = await ErrGroup.map(
    configurations,
    { limit, signal },
    async (configuration, signal2) => {
      const { values } = configuration;
      if (experiment.kind === "timing") {
        const { value: value2, output } = await measured(
          experiment,
          values,
          signal2,
          trial
        );
        return {
          configuration,
          line: `${value2}`,
          measured: JSON.stringify({ value: value2, output: sha256(output) }),
          cases: []
        };
      }
      const scores = checkedScores(
        await experiment.measure(values, signal2, trial),
        experiment.measures,
        values
      );
      return {
        configuration,
        line: `${caseIds(scores).length} cases, ${means(scores)}`,
        measured: JSON.stringify(
          Object.fromEntries(
            [...scores].map(([name, cases]) => [
              name,
              Object.fromEntries(cases)
            ])
          )
        ),
        cases: caseIds(scores)
      };
    }
  );
  const [reference] = smoked;
  const other = smoked.find(
    ({ cases }) => cases.join("\n") !== reference?.cases.join("\n")
  );
  if (other !== void 0 && reference !== void 0) {
    throw new RefusedError(
      `measure(${JSON.stringify(other.configuration.values)}) scored the cases ${other.cases.join(", ")}, and measure(${JSON.stringify(reference.configuration.values)}) ${reference.cases.join(", ")}: every configuration scores the same cases, so each case pairs a variant with the baseline.`
    );
  }
  using database = open(db);
  declareTables(database);
  const started = (/* @__PURE__ */ new Date()).toISOString();
  transaction(
    database,
    () => {
      insertSmoke(
        database,
        started,
        smoked.map(({ configuration, measured: measured2 }) => ({
          configuration: configuration.id,
          values: configuration.values,
          measured: measured2
        }))
      );
    },
    { mode: "immediate" }
  );
  for (const { configuration, line } of smoked) {
    console.log(
      `smoke ${label(configuration.values, experiment.baseline.values)}: ${line}`
    );
  }
  console.log(
    `smoke done: ${smoked.length} configurations in the smoke table of ${db}, which compare never reads; sweep without --smoke to measure.`
  );
}
async function main() {
  const options = parsed();
  if (options === void 0) return;
  const { design, seed, limit, db } = options;
  const experiment = await loadExperiment(options.file);
  const { space, baseline } = experiment;
  const configurations = designed(design, space, baseline, seed);
  const withBaseline = [
    baseline,
    ...configurations.filter(
      (configuration) => configuration.id !== baseline.id
    )
  ];
  if (experiment.kind === "quality" && experiment.split === void 0 && withBaseline.length > 2) {
    throw new RefusedError(
      `--design ${designName(design)} gives ${withBaseline.length} configurations, and ${options.file} exports no split: choosing the best of three or more on the cases you report favours the luckiest one. Export split = { test: [case ids] }, the cases held out of the choice: compare decides on the other (dev) cases, and compare --test scores the test cases once, for the dev winner and the runner-up.`
    );
  }
  using shutdown = new Shutdown();
  if (options.smoke) {
    await smoke(experiment, withBaseline, options, shutdown.signal);
    return;
  }
  const replicates = options.replicates ?? (experiment.kind === "timing" ? 10 : 1);
  const list = runs(withBaseline, {
    randomize: defaultRng(seed),
    replicates
  });
  const plan = {
    factors: space.factors,
    bans: space.bans,
    design: designName(design),
    seed,
    replicates,
    baseline: baseline.id,
    baselineValues: baseline.values,
    runs: list.length,
    fingerprint: sha256(
      list.map((run) => `${run.configuration.id}:${run.replicate}`).join("\n")
    )
  };
  const asked = experiment.kind === "timing" ? { ...plan, kind: "timing" } : {
    ...plan,
    kind: "quality",
    rule: experiment.rule,
    measures: experiment.measures,
    ...experiment.split && { split: experiment.split }
  };
  using database = open(db);
  declareTables(database);
  const stored2 = readMeta(database, db);
  const refused2 = stored2 && refusal(db, stored2, asked);
  if (refused2 !== void 0) throw new RefusedError(refused2);
  const context = await new ConsumerGroup(
    "sweep",
    new CheckpointStore(new SqliteDatabase(database))
  ).claim(
    {
      stream: "runs",
      partition: `${plan.design}/seed=${seed}/replicates=${replicates}`
    },
    nextRun
  );
  const start = context.checkpoint?.position ?? 0;
  console.log(
    `sweep ${plan.design}, seed ${seed}, ${replicates} replicates: ${withBaseline.length} configurations, ${list.length} runs, ${start} done; db ${db}`
  );
  if (start < list.length) {
    if (asked.kind === "timing") {
      const warmUp = await measured(
        experiment,
        baseline.values,
        shutdown.signal,
        {
          smoke: false
        }
      );
      const oracle = sha256(warmUp.output);
      if (stored2 === void 0) {
        writeMeta(database, { ...asked, oracle });
      } else if (stored2.kind === "timing" && stored2.oracle !== oracle) {
        throw new RefusedError(
          `The baseline's warm-up output differs from the oracle ${db} recorded: the baseline is not deterministic, or what it measures changed. Freeze what varies (step 4) and start a new --db.`
        );
      }
    } else if (stored2 === void 0) {
      writeMeta(database, asked);
    }
  }
  const measureRuns = async (kind2) => {
    for (let at = start; at < list.length; at += limit) {
      const batch = list.slice(at, at + limit);
      const responses = await ErrGroup.map(
        batch,
        { limit, signal: shutdown.signal },
        kind2.run
      ).catch((error) => {
        if (!shutdown.signal.aborted) throw error;
        return void 0;
      });
      if (responses === void 0) {
        console.log(
          `stopped: ${at} of ${list.length} runs committed in ${db}; run the same command to resume.`
        );
        return "stopped";
      }
      await context.commit(at + batch.length, {
        write: (transaction2) => {
          kind2.insert(transaction2.connection, responses);
        }
      });
      for (const response of responses) {
        console.log(
          `run ${response.run + 1}/${list.length} replicate ${response.replicate + 1} ${label(response.values, baseline.values)}: ${kind2.line(response)} (load ${response.load.toFixed(2)})`
        );
      }
    }
    return "done";
  };
  const ended = experiment.kind === "timing" ? await measureRuns(timingRun(experiment)) : await measureRuns(qualityRun(experiment, readCases(database)));
  if (ended === "stopped") return;
  console.log(
    `done: ${list.length} runs in ${db}
next: node ${join(import.meta.dirname, `compare${extname(import.meta.filename)}`)} --db ${db}`
  );
}
try {
  await main();
} catch (error) {
  if (error instanceof UsageError) {
    console.error(`${error.message}

${usage}`);
    process.exit(2);
  }
  if (error instanceof RefusedError || error instanceof StaleSweepError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
