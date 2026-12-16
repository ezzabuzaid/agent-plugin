import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  declareTables,
  defaultRng,
  insertResponses,
  isFactorValues,
  label,
  readMeta,
  writeMeta
} from "./chunks/chunk-A4EB3VJZ.mjs";
import {
  ErrGroup,
  open
} from "./chunks/chunk-6LSHVSGL.mjs";
import {
  H,
  et
} from "./chunks/chunk-TBPU2GFV.mjs";
import "./chunks/chunk-JO3HUCP3.mjs";

// scripts/sweep.ts
import { hash as hash2 } from "node:crypto";
import { loadavg } from "node:os";
import { extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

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

// node_modules/@zukhruf/checkpoint/dist/map-state.js
var MapStateView = class {
  #store;
  #key;
  #name;
  #format;
  #pending;
  constructor(store, key, name, format, pending) {
    this.#store = store;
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
    const stored3 = await this.#store.get(this.#key, this.#name, [key], options);
    const value2 = stored3.get(key);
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
    const stored3 = await this.#store.get(this.#key, this.#name, [key], options);
    return stored3.has(key);
  }
  async *entries(options) {
    options?.signal?.throwIfAborted();
    const pending = this.#pending.get(this.#name);
    if (pending?.kind !== "replace") {
      for await (const [key, value2] of this.#store.scan(this.#key, this.#name, options)) {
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
  #store;
  #key;
  #format;
  #pending = /* @__PURE__ */ new Map();
  #checkpointId;
  constructor(store, key, epoch, format, checkpoint) {
    this.#store = store;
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
    return new MapStateView(this.#store, this.#key, name, format, this.#pending);
  }
  /**
   * Saves the position, the changes of each map state and the next checkpoint
   * id, all of them or none (ADR 0007). With `write`, the store runs it in the
   * same transaction, after it checks the epoch. A commit that throws keeps
   * the changes, so that a retry commits them.
   */
  async commit(position, options) {
    options?.signal?.throwIfAborted();
    const checkpointId = this.#checkpointId + 1;
    await this.#store.commit(this.#key, this.epoch, {
      checkpointId,
      version: this.#format.version,
      json: this.#format.encode(position)
    }, this.#changes(), options);
    this.#pending.clear();
    this.#checkpointId = checkpointId;
    return { position, checkpointId };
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
  constructor(name, store) {
    this.name = name;
    this.#store = store;
  }
  /**
   * Takes the partition with a new epoch, which fences each older claim, and
   * reads its checkpoint (ADRs 0005 and 0008).
   */
  async claim(partition, format, options) {
    options?.signal?.throwIfAborted();
    const key = {
      consumerGroup: this.name,
      stream: partition.stream,
      partition: partition.partition
    };
    const epoch = await this.#store.claim(key, options);
    const stored3 = await this.#store.read(key, options);
    return new PartitionContext(this.#store, key, epoch, format, stored3 === void 0 ? void 0 : {
      position: decode(key, format, stored3),
      checkpointId: stored3.checkpointId
    });
  }
  /** The partitions of this group that have a checkpoint (ADR 0009). */
  async *list(options) {
    options?.signal?.throwIfAborted();
    yield* this.#store.list(this.name, options);
  }
  /**
   * Removes the checkpoint and the map states of one partition, or of each
   * partition of a stream, and fences their live owners (ADR 0009).
   */
  async reset(target, options) {
    options?.signal?.throwIfAborted();
    await this.#store.reset(this.name, target, options);
  }
};
function decode(key, format, stored3) {
  try {
    return format.decode(stored3.version, stored3.json);
  } catch (cause) {
    throw new IncompatibleCheckpointError(key, stored3.version, cause);
  }
}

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

// node_modules/@zukhruf/schema-drift/dist/sqlite/sqlite-declaration.js
import { randomUUID } from "node:crypto";

// node_modules/@zukhruf/sql/dist/sqlite/quote-identifier.js
function quoteIdentifier(name) {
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
  if (typeof name !== "string" || name.length === 0 || name.length > 400)
    throw new TypeError(`A declaration needs a name of 1 to 400 characters: '<npm package>/<declaration>'. It got ${String(name)}.`);
  return name;
}
function refuseOthers(name, declared) {
  const others = [];
  for (const object of declared)
    if (object.kind !== "schema" && object.owner !== null && object.owner !== name)
      others.push(`${object.qualified} (${object.kind}) belongs to '${String(object.owner)}'`);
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
var LEDGER = "zukhruf_schema_drift";
var LEDGER_TABLE = `CREATE TABLE ${LEDGER} (name TEXT NOT NULL COLLATE NOCASE, kind TEXT NOT NULL, owner TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ')), PRIMARY KEY (kind, name)) STRICT, WITHOUT ROWID`;
var SqliteDeclaration = class {
  // The statements as the caller gave them, in order, frozen, so a package can
  // compose another package's declaration into its own.
  statements;
  #name;
  #objects;
  // name owns each object of the declaration: the package gives it,
  // '<npm package>/<declaration>', the same on every host (ADR 0002).
  // devDatabase opens the empty database in memory. SQLite keeps modules,
  // functions and collations on the connection, so the connection that makes
  // the objects must have those that the statements use (ADR 0005). The
  // declaration closes it.
  constructor(statements, options) {
    this.#name = declarationName(options);
    using blank = (options.devDatabase ?? (() => open(":memory:")))();
    empty(blank);
    this.statements = Object.freeze([...statements]);
    this.#objects = this.statements.map((statement) => declare(blank, statement));
  }
  // The drift of the declaration, and each declared object that the database
  // does not store as declared, in the order of the declaration (ADR 0008).
  drift(database) {
    const objects = this.#objects.flatMap((object) => {
      const found = stored(database, object.name);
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
    if (rows !== "replace" && rows !== "keep")
      throw new TypeError(`apply needs rows: 'replace' or 'keep'. It has no default. It got ${String(rows)}.`);
    if (this.drift(database).drift === "fits" && this.#undeclared(database).length === 0 && this.#claimed(database) && this.#removed(database).length === 0)
      return;
    if (rows === "keep") {
      for (const { object, found } of this.#stale(database))
        if (virtual(object) || virtual(found))
          throw new Error(`The virtual table ${object.name} cannot keep its rows: declare it in its own declaration, and apply that one with rows: 'replace'.`);
    }
    const unchecked = rows === "keep" && this.#keepNeedsForeignKeysOff(database);
    if (unchecked) {
      if (database.isTransaction)
        throw new Error("Keeping the rows of a table that other tables reference needs foreign keys off, which SQLite cannot change inside a transaction. Call apply outside a transaction, or turn foreign keys off before it.");
      database.exec("PRAGMA foreign_keys = OFF");
    }
    try {
      transaction(database, () => {
        const owners = this.#owners(database);
        refuseOthers(this.#name, this.#objects.map((object, index) => ({
          qualified: object.name,
          kind: kind(object),
          owner: owners?.[index] ?? null
        })));
        const removed = this.#removed(database);
        if (rows === "keep") {
          const full = removed.flatMap(({ found }) => {
            if (found?.object.type !== "table")
              return [];
            const count3 = Number(database.prepare(`SELECT count(*) AS n FROM ${quoteIdentifier(found.object.name)}`).get()?.n);
            return count3 === 0 ? [] : [
              {
                name: found.object.name,
                kind: "table",
                drift: "removed",
                rows: count3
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
              views.delete(found.object.name);
            }
        for (const object of this.#undeclared(database))
          drop(database, object);
        const stale = this.#stale(database);
        if (rows === "keep") {
          const rebuilt = this.#keep(database, stale);
          this.#create(database);
          verify(database, rebuilt, views);
        } else {
          if (stale.length > 0)
            for (const object of this.#objects.toReversed()) {
              const found = stored(database, object.name);
              if (found !== void 0)
                drop(database, found);
            }
          this.#create(database);
        }
        for (const table of goneTables) {
          const referrer = database.prepare(`SELECT "s"."name" FROM sqlite_schema AS "s", pragma_foreign_key_list("s"."name") AS "f" WHERE "s"."type" = 'table' AND lower("f"."table") = lower(?)`).all(table.name).map(({ name }) => String(name)).find((name) => !gone.has(name.toLowerCase()));
          if (referrer !== void 0)
            throw new Error(`${referrer} references ${table.name}, which the declaration no longer names.`);
        }
        for (const table of dependentsFirst(database, goneTables))
          drop(database, table);
        if (goneTables.length > 0)
          for (const view of views)
            try {
              database.prepare(`SELECT * FROM ${quoteIdentifier(view)} WHERE 0`);
            } catch (error) {
              throw new Error(`The removal of ${goneTables.map(({ name }) => name).join(", ")} breaks the view ${view}.`, { cause: error });
            }
        for (const table of triggers(database))
          if (triggered.has(table))
            write(database, table);
        this.#record(database);
      }, { mode: "immediate" });
    } finally {
      if (unchecked)
        database.exec("PRAGMA foreign_keys = ON");
    }
  }
  // The objects that the ledger says this name owns and that the declaration
  // no longer names, each with what the database stores under its name. A
  // trigger has a namespace of its own; tables, indexes and views share one,
  // so a table that becomes a view under its name is stale, not removed.
  #removed(database) {
    if (stored(database, LEDGER) === void 0)
      return [];
    const named2 = (trigger) => new Set(this.#objects.filter(({ type }) => type === "trigger" === trigger).map(({ name }) => name.toLowerCase()));
    const triggerNames = named2(true);
    const otherNames = named2(false);
    return database.prepare(`SELECT kind, name FROM ${LEDGER} WHERE owner = ?`).all(this.#name).map((row) => ({ kind: String(row.kind), name: String(row.name) })).filter(({ kind: owned2, name }) => !(owned2 === "trigger" ? triggerNames : otherNames).has(name.toLowerCase())).map((row) => ({ ...row, found: present(database, row) }));
  }
  // Whether the ledger holds a row of this name for each declared object.
  #claimed(database) {
    return this.#owners(database)?.every((owner) => owner === this.#name) ?? false;
  }
  // The owner that the ledger holds for each declared object, in the order of
  // the declaration, or undefined when the database has no ledger. The lookup
  // in sqlite_schema predicts rather than tries: a read of a missing table
  // fails only with SQLite's generic error 1.
  #owners(database) {
    if (stored(database, LEDGER) === void 0)
      return void 0;
    const row = database.prepare(`SELECT owner FROM ${LEDGER} WHERE kind = ? AND name = ?`);
    return this.#objects.map((object) => row.get(kind(object), object.name)?.owner);
  }
  // The ledger records the name that owns each declared object, as a kubectl
  // ApplySet records its members (ADR 0002). It holds no checksum: drift
  // compares the stored text with the dev database (ADR 0008). An object of a
  // version before the ledger gets the row of the first declaration that
  // names it.
  #record(database) {
    if (stored(database, LEDGER) === void 0)
      database.exec(LEDGER_TABLE);
    const declared = new Set(this.#objects.map((object) => `${kind(object)} ${object.name.toLowerCase()}`));
    const forget = database.prepare(`DELETE FROM ${LEDGER} WHERE owner = ? AND kind = ? AND name = ?`);
    for (const { kind: owned2, name } of database.prepare(`SELECT kind, name FROM ${LEDGER} WHERE owner = ?`).all(this.#name))
      if (!declared.has(`${String(owned2)} ${String(name).toLowerCase()}`))
        forget.run(this.#name, String(owned2), String(name));
    const row = database.prepare(`INSERT INTO ${LEDGER} (name, kind, owner) VALUES (?, ?, ?) ON CONFLICT (kind, name) DO UPDATE SET name = excluded.name, owner = excluded.owner, applied_at = excluded.applied_at`);
    for (const object of this.#objects)
      row.run(object.name, kind(object), this.#name);
  }
  #keepNeedsForeignKeysOff(database) {
    const foreignKeysOn = Number(database.prepare("PRAGMA foreign_keys").get()?.foreign_keys) === 1;
    return foreignKeysOn && this.#stale(database).some(({ object, found }) => object.type === "table" && found.type === "table" && referenced(database, found.name));
  }
  // The indexes and triggers on the declared tables that the declaration does
  // not name. An index that the CREATE TABLE makes for a PRIMARY KEY or a
  // UNIQUE has no SQL in sqlite_schema, so it is never one of them.
  #undeclared(database) {
    const tables = new Set(this.#objects.filter(({ type }) => type === "table").map(({ name }) => name.toLowerCase()));
    const declared = new Set(this.#objects.map(({ name }) => name.toLowerCase()));
    return database.prepare(`SELECT "type", "name", "sql", "tbl_name" FROM sqlite_schema WHERE "type" IN ('index', 'trigger') AND "sql" IS NOT NULL`).all().filter(({ name, tbl_name }) => tables.has(String(tbl_name).toLowerCase()) && !declared.has(String(name).toLowerCase())).map(({ type, name, sql }) => ({
      type: String(type),
      name: String(name),
      sql: String(sql)
    }));
  }
  #create(database) {
    for (const object of this.#objects)
      if (stored(database, object.name) === void 0)
        database.exec(object.sql);
  }
  #stale(database) {
    return this.#objects.flatMap((object) => {
      const found = stored(database, object.name);
      return found !== void 0 && !same(object, found) ? [{ object, found }] : [];
    });
  }
  // Drops each stale index, trigger and view, rebuilds each stale table, and
  // gives the names of the rebuilt tables. SQLite keeps PRAGMA
  // legacy_alter_table after a rollback, so the old value comes back in any
  // case.
  #keep(database, stale) {
    const tables = stale.filter(({ object, found }) => object.type === "table" && found.type === "table");
    for (const entry of stale)
      if (!tables.includes(entry))
        drop(database, entry.found);
    if (tables.length === 0)
      return [];
    const legacy = Number(database.prepare("PRAGMA legacy_alter_table").get()?.legacy_alter_table);
    database.exec("PRAGMA legacy_alter_table = ON");
    try {
      for (const { object, found } of tables)
        this.#rebuild(database, object, found);
    } finally {
      database.exec(`PRAGMA legacy_alter_table = ${legacy}`);
    }
    const broken = database.prepare("PRAGMA foreign_key_check").get();
    if (broken !== void 0)
      throw new Error(`The kept rows break a foreign key: row ${String(broken.rowid)} of ${String(broken.table)} refers to a row of ${String(broken.parent)} that does not exist.`);
    return tables.map(({ object }) => object.name);
  }
  // Renames the stored table away, makes it from its declared text, and copies
  // the columns that both have, by name. With legacy_alter_table on, the
  // rename leaves the references of other tables, views and triggers to the
  // name. A column only the declaration has gets its default, and a column
  // only the stored table has is discarded. The indexes and triggers on the
  // table go with the old table, and apply makes the declared ones again when
  // it makes the missing objects.
  #rebuild(database, object, found) {
    const old = `${found.name}_${randomUUID().replaceAll("-", "")}`;
    database.exec(`ALTER TABLE ${quoteIdentifier(found.name)} RENAME TO ${quoteIdentifier(old)}`);
    const counter = sequence(database, old);
    database.exec(object.sql);
    const columns = new Set(names(database, object.name).map((name) => name.toLowerCase()));
    const shared = names(database, old).filter((name) => columns.has(name.toLowerCase())).map(quoteIdentifier);
    const into = [...shared];
    const from = [...shared];
    const target = rowid(database, object.name);
    const source = rowid(database, old);
    if (target !== void 0 && source !== void 0) {
      into.unshift(target);
      from.unshift(source);
    }
    if (into.length > 0)
      database.exec(`INSERT INTO ${quoteIdentifier(object.name)} (${into.join(", ")}) SELECT ${from.join(", ")} FROM ${quoteIdentifier(old)}`);
    if (counter !== void 0 && /\bAUTOINCREMENT\b/i.test(object.sql)) {
      database.prepare('DELETE FROM sqlite_sequence WHERE "name" = ?').run(object.name);
      database.prepare('INSERT INTO sqlite_sequence ("name", "seq") VALUES (?, ?)').run(object.name, counter);
    }
    database.exec(`DROP TABLE ${quoteIdentifier(old)}`);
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
    database.prepare(text2);
    return true;
  } catch (error) {
    return !(Error.isError(error) && "code" in error && error.code === "ERR_INVALID_ARG_VALUE");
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
  for (const [token] of sql.matchAll(/[ \t\n\f\r]+|--[^\n]*|\/\*[^]*?\*\/|'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|[^]/gy)) {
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
  const list = database.prepare('SELECT "wr" FROM pragma_table_list(?)').get(table);
  if (Number(list?.wr) === 1)
    return void 0;
  const columns = new Set(names(database, table).map((name) => name.toLowerCase()));
  return ["rowid", "_rowid_", "oid"].find((name) => !columns.has(name));
}
function sequence(database, table) {
  if (stored(database, "sqlite_sequence") === void 0)
    return void 0;
  const row = database.prepare('SELECT "seq" FROM sqlite_sequence WHERE "name" = ?').get(table);
  return row === void 0 ? void 0 : Number(row.seq);
}
function stored(database, name) {
  const row = database.prepare('SELECT "type", "name", "sql" FROM sqlite_schema WHERE lower("name") = lower(?)').get(name);
  return row === void 0 ? void 0 : { type: String(row.type), name: String(row.name), sql: String(row.sql) };
}
function drop(database, object) {
  database.exec(`DROP ${object.type.toUpperCase()} ${quoteIdentifier(object.name)}`);
}
function names(database, table) {
  return database.prepare('SELECT "name" FROM pragma_table_info(?)').all(table).map(({ name }) => String(name));
}
function compiled(database) {
  return new Set(database.prepare(`SELECT "name" FROM sqlite_schema WHERE "type" = 'view'`).all().map(({ name }) => String(name)).filter((name) => {
    try {
      database.prepare(`SELECT * FROM ${quoteIdentifier(name)} WHERE 0`);
      return true;
    } catch {
      return false;
    }
  }));
}
function write(database, table) {
  const columns = names(database, table).map(quoteIdentifier);
  const name = quoteIdentifier(table);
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
  for (const table of tables)
    write(database, table);
  for (const view of views)
    try {
      database.prepare(`SELECT * FROM ${quoteIdentifier(view)} WHERE 0`);
    } catch (error) {
      throw new Error(`The rebuild breaks the view ${view}.`, {
        cause: error
      });
    }
}
function referenced(database, table) {
  return database.prepare(`SELECT 1 FROM sqlite_schema AS "s", pragma_foreign_key_list("s"."name") AS "f" WHERE "s"."type" = 'table' AND lower("f"."table") = lower(?)`).get(table) !== void 0;
}
function present(database, row) {
  const found = database.prepare(`SELECT "type", "name", "sql", "tbl_name" FROM sqlite_schema WHERE lower("name") = lower(?) AND ("type" = 'trigger') = ? AND "sql" IS NOT NULL`).get(row.name, row.kind === "trigger" ? 1 : 0);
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
    const index = left.findIndex((table) => !left.some((other) => other !== table && database.prepare('SELECT 1 FROM pragma_foreign_key_list(?) WHERE lower("table") = lower(?)').get(other.name, table.name) !== void 0));
    ordered.push(...left.splice(index === -1 ? 0 : index, 1));
  }
  return ordered;
}
function order(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

// node_modules/@zukhruf/checkpoint/dist/sqlite/sqlite-checkpoint-store.js
var PAGE = 1e3;
var SqliteCheckpointStore = class _SqliteCheckpointStore {
  /**
   * The two tables of the store. The host applies it before the first store
   * opens (ADR 0014).
   */
  static declaration = new SqliteDeclaration([
    `CREATE TABLE zukhruf_checkpoints (consumer_group TEXT NOT NULL, stream TEXT NOT NULL, partition TEXT NOT NULL, epoch INTEGER NOT NULL, checkpoint_id INTEGER, version INTEGER, position TEXT, PRIMARY KEY (consumer_group, stream, partition)) STRICT`,
    `CREATE TABLE zukhruf_checkpoint_states (consumer_group TEXT NOT NULL, stream TEXT NOT NULL, partition TEXT NOT NULL, state TEXT NOT NULL, key TEXT NOT NULL, version INTEGER NOT NULL, value TEXT NOT NULL, PRIMARY KEY (consumer_group, stream, partition, state, key)) STRICT, WITHOUT ROWID`
  ], { name: "@zukhruf/checkpoint/sqlite" });
  #database;
  /** Throws SchemaDriftError when a table is missing or stale, and runs no DDL. */
  constructor(options) {
    _SqliteCheckpointStore.declaration.check(options.database);
    this.#database = options.database;
  }
  async claim(key, options) {
    options?.signal?.throwIfAborted();
    const row = this.#database.prepare(`INSERT INTO zukhruf_checkpoints (consumer_group, stream, partition, epoch) VALUES (?, ?, ?, 1)
         ON CONFLICT DO UPDATE SET epoch = epoch + 1 RETURNING epoch`).get(key.consumerGroup, key.stream, key.partition);
    return new FencingToken(integer(key, row, "epoch"));
  }
  async read(key, options) {
    options?.signal?.throwIfAborted();
    const row = this.#database.prepare(`SELECT checkpoint_id, version, position FROM zukhruf_checkpoints
         WHERE consumer_group = ? AND stream = ? AND partition = ? AND checkpoint_id IS NOT NULL`).get(key.consumerGroup, key.stream, key.partition);
    if (row === void 0)
      return void 0;
    return {
      checkpointId: Number(integer(key, row, "checkpoint_id")),
      version: Number(integer(key, row, "version")),
      json: json(key, row, "position")
    };
  }
  async get(key, state, keys, options) {
    options?.signal?.throwIfAborted();
    const select = this.#database.prepare(`SELECT version, value FROM zukhruf_checkpoint_states
       WHERE consumer_group = ? AND stream = ? AND partition = ? AND state = ? AND key = ?`);
    const found = /* @__PURE__ */ new Map();
    for (const name of keys) {
      const row = select.get(key.consumerGroup, key.stream, key.partition, state, stored2(name));
      if (row !== void 0)
        found.set(name, value(key, row));
    }
    return found;
  }
  async *scan(key, state, options) {
    options?.signal?.throwIfAborted();
    const where = [key.consumerGroup, key.stream, key.partition, state];
    const select = (after) => this.#database.prepare(`SELECT key, version, value FROM zukhruf_checkpoint_states
         WHERE consumer_group = ? AND stream = ? AND partition = ? AND state = ? ${after}
         ORDER BY key LIMIT ${PAGE}`);
    const next = select("AND key > ?");
    let rows = select("").all(...where);
    for (; ; ) {
      let last = "";
      for (const row of rows) {
        yield [named(key, row), value(key, row)];
        last = text(key, row, "key");
      }
      if (rows.length < PAGE)
        return;
      rows = next.all(...where, last);
    }
  }
  async commit(key, epoch, checkpoint, changes, options) {
    options?.signal?.throwIfAborted();
    const database = this.#database;
    const where = [key.consumerGroup, key.stream, key.partition];
    transaction(database, () => {
      const row = database.prepare(`SELECT epoch FROM zukhruf_checkpoints WHERE consumer_group = ? AND stream = ? AND partition = ?`).get(...where);
      if (row === void 0 || integer(key, row, "epoch") !== epoch.value)
        throw new CheckpointFencedError(key, epoch);
      const written = options?.write?.(database);
      if (written instanceof Promise)
        throw new TypeError("A write of the SQLite store runs in its transaction, so it cannot return a promise");
      const clear = database.prepare(`DELETE FROM zukhruf_checkpoint_states WHERE consumer_group = ? AND stream = ? AND partition = ? AND state = ?`);
      for (const state of changes.cleared)
        clear.run(...where, state);
      const remove = database.prepare(`DELETE FROM zukhruf_checkpoint_states WHERE consumer_group = ? AND stream = ? AND partition = ? AND state = ? AND key = ?`);
      for (const [state, keys] of changes.deleted)
        for (const removed of keys)
          remove.run(...where, state, stored2(removed));
      const put = database.prepare(`INSERT INTO zukhruf_checkpoint_states (consumer_group, stream, partition, state, key, version, value) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT DO UPDATE SET version = excluded.version, value = excluded.value`);
      for (const [state, values] of changes.set)
        for (const [name, entry] of values)
          put.run(...where, state, stored2(name), entry.version, JSON.stringify(entry.json));
      database.prepare(`UPDATE zukhruf_checkpoints SET checkpoint_id = ?, version = ?, position = ?
             WHERE consumer_group = ? AND stream = ? AND partition = ?`).run(checkpoint.checkpointId, checkpoint.version, JSON.stringify(checkpoint.json), ...where);
    }, { mode: "immediate" });
  }
  async *list(consumerGroup, options) {
    options?.signal?.throwIfAborted();
    const stream = options?.stream ?? null;
    const where = [consumerGroup, stream, stream];
    const select = (after) => this.#database.prepare(`SELECT stream, partition, checkpoint_id, epoch FROM zukhruf_checkpoints
         WHERE consumer_group = ? AND (? IS NULL OR stream = ?) AND checkpoint_id IS NOT NULL ${after}
         ORDER BY stream, partition LIMIT ${PAGE}`);
    const next = select("AND (stream, partition) > (?, ?)");
    let rows = select("").all(...where);
    for (; ; ) {
      let last = { consumerGroup, stream: "", partition: "" };
      for (const row of rows) {
        last = {
          consumerGroup,
          stream: String(row["stream"]),
          partition: String(row["partition"])
        };
        yield {
          stream: last.stream,
          partition: last.partition,
          checkpointId: Number(integer(last, row, "checkpoint_id")),
          epoch: new FencingToken(integer(last, row, "epoch"))
        };
      }
      if (rows.length < PAGE)
        return;
      rows = next.all(...where, last.stream, last.partition);
    }
  }
  async reset(consumerGroup, target, options) {
    options?.signal?.throwIfAborted();
    const database = this.#database;
    const partition = target.partition ?? null;
    transaction(database, () => {
      database.prepare(`UPDATE zukhruf_checkpoints SET epoch = epoch + 1, checkpoint_id = NULL, version = NULL, position = NULL
             WHERE consumer_group = ? AND stream = ? AND (? IS NULL OR partition = ?)`).run(consumerGroup, target.stream, partition, partition);
      database.prepare(`DELETE FROM zukhruf_checkpoint_states
             WHERE consumer_group = ? AND stream = ? AND (? IS NULL OR partition = ?)`).run(consumerGroup, target.stream, partition, partition);
    }, { mode: "immediate" });
  }
};
function integer(key, row, column) {
  const cell = row?.[column];
  if (typeof cell === "number" && Number.isInteger(cell))
    return BigInt(cell);
  if (typeof cell === "bigint")
    return cell;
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
function toJson(parsed) {
  if (parsed === null || typeof parsed === "boolean" || typeof parsed === "number" || typeof parsed === "string")
    return parsed;
  if (Array.isArray(parsed))
    return parsed.map(toJson);
  if (typeof parsed === "object")
    return Object.fromEntries(Object.entries(parsed).map(([name, item]) => [name, toJson(item)]));
  throw new TypeError(`JSON.parse gave ${typeof parsed}`);
}
function stored2(name) {
  return JSON.stringify(name);
}
function named(key, row) {
  const name = json(key, row, "key");
  if (typeof name === "string")
    return name;
  throw new CorruptCheckpointError(key, "key is not a JSON string");
}

// node_modules/@zukhruf/search-space/dist/space.js
import { hash } from "node:crypto";
var SearchSpaceError = class extends Error {
  name = "SearchSpaceError";
};
function compareKeys(a, b) {
  if (a < b)
    return -1;
  if (a > b)
    return 1;
  return 0;
}
var Configuration = class {
  /** The SHA-256 of the values as JSON with sorted keys (ADR 0005). */
  id;
  values;
  constructor(values) {
    Object.freeze(values);
    this.values = values;
    const pairs = Object.entries(values).sort(([a], [b]) => compareKeys(a, b)).map(([key, value2]) => `${JSON.stringify(key)}:${JSON.stringify(value2)}`);
    this.id = hash("sha256", `{${pairs.join(",")}}`, "hex");
  }
};
var label2 = (value2) => typeof value2 === "string" ? `"${value2}"` : String(value2);
var isScalar = (value2) => typeof value2 === "string" || typeof value2 === "boolean" || typeof value2 === "number" && Number.isFinite(value2);
var quoted = (names2) => names2.map((name) => `"${name}"`).join(" and ");
var isRange = (factor) => !Array.isArray(factor);
var isStepped = (range) => "step" in range;
var isContinuous = (range) => range.type === "float" && !isStepped(range);
var isList = (clause) => Array.isArray(clause);
var ON_STEP = 1e-8;
function countDecimals(value2) {
  const [, fraction, exponent] = /^-?\d+(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(value2));
  return Math.max(0, (fraction?.length ?? 0) - Number(exponent ?? 0));
}
var MAX_DECIMALS = 100;
var decimalsIn = (range) => Math.max(countDecimals(range.low), countDecimals(range.high), countDecimals(range.step));
var Steps = class {
  /** The number of values, counted exactly. */
  size;
  #low;
  #width;
  #decimals;
  constructor(range) {
    this.#low = range.low;
    if (isStepped(range)) {
      this.#width = range.step;
      this.#decimals = decimalsIn(range);
    } else {
      this.#width = 1;
      this.#decimals = 0;
    }
    this.size = range.type === "int" ? (BigInt(range.high) - BigInt(range.low)) / BigInt(this.#width) + 1n : BigInt(Math.round((range.high - range.low) / this.#width)) + 1n;
  }
  valueAt(step) {
    return Number((this.#low + step * this.#width).toFixed(this.#decimals));
  }
  /** Every value of the range, from `low` up. */
  values() {
    return Array.from({ length: Number(this.size) }, (_, step) => this.valueAt(step));
  }
  /** The index of the step nearest to `value`, counted from `low`. */
  index(value2) {
    return Math.round((value2 - this.#low) / this.#width);
  }
  /** The value of the step nearest to `value`. */
  nearest(value2) {
    return this.valueAt(this.index(value2));
  }
};
function inRange(range, value2) {
  if (typeof value2 !== "number" || !Number.isFinite(value2))
    return false;
  if (range.type === "int" && !Number.isInteger(value2))
    return false;
  if (!isStepped(range))
    return value2 >= range.low && value2 <= range.high;
  const step = (value2 - range.low) / range.step;
  if (Math.abs(step - Math.round(step)) >= ON_STEP)
    return false;
  const snapped = new Steps(range).nearest(value2);
  return snapped >= range.low && snapped <= range.high;
}
var RANGE_KEYS = /* @__PURE__ */ new Set(["type", "low", "high", "step", "log", "source"]);
function checkRange(name, range) {
  if (range === null || typeof range !== "object")
    throw new SearchSpaceError(`The factor "${name}" is neither a list of levels nor a range.`);
  const refuse = (why) => new SearchSpaceError(`The range of the factor "${name}" ${why}.`);
  for (const key of Object.keys(range))
    if (!RANGE_KEYS.has(key))
      throw refuse(`has the key "${key}"; a range has type, low, high, source, and a step or a log scale`);
  const type = range.type;
  if (type !== "int" && type !== "float")
    throw refuse(`has the type ${label2(type)}; a range is "int" or "float"`);
  if (!Number.isFinite(range.low) || !Number.isFinite(range.high))
    throw refuse(`goes from ${label2(range.low)} to ${label2(range.high)}; low and high are finite numbers`);
  if (range.low >= range.high)
    throw refuse(`has low ${range.low}, which is not below high ${range.high}`);
  if (!Number.isFinite(range.high - range.low))
    throw refuse(`spans ${range.high - range.low} from ${range.low} to ${range.high}; the span is a finite number`);
  if ("step" in range && "log" in range)
    throw refuse("sets both a step and a log scale; it takes at most one");
  if ("log" in range) {
    if (range.log !== true)
      throw refuse(`has log ${label2(range.log)}; log is true when it is set`);
    if (range.low <= 0)
      throw refuse(`is on a log scale from ${range.low}; a log scale needs low above 0`);
  }
  if (range.type === "int" && (!Number.isInteger(range.low) || !Number.isInteger(range.high)))
    throw refuse(`is "int" from ${range.low} to ${range.high}; an int range has whole-number bounds`);
  if (isStepped(range)) {
    if (!Number.isFinite(range.step) || range.step <= 0)
      throw refuse(`has the step ${label2(range.step)}; a step is above 0`);
    if (range.type === "int" && !Number.isInteger(range.step))
      throw refuse(`is "int" with the step ${range.step}; an int range has a whole-number step`);
    const steps = (range.high - range.low) / range.step;
    if (!Number.isFinite(steps))
      throw refuse(`has more steps of ${range.step} from ${range.low} to ${range.high} than a number can count`);
    if (Math.abs(steps - Math.round(steps)) >= ON_STEP)
      throw refuse(`spans ${range.high - range.low}, which is not a whole number of steps of ${range.step}`);
    if (decimalsIn(range) > MAX_DECIMALS)
      throw refuse(`has more than ${MAX_DECIMALS} decimals`);
  }
  if (typeof range.source !== "string" || range.source.trim() === "")
    throw refuse("has no source; each range names why it is in the space");
}
var LEVEL_KEYS = /* @__PURE__ */ new Set(["value", "source", "factors"]);
var clash = (name) => new SearchSpaceError(`The factor "${name}" can appear twice in one configuration; factors that appear together need distinct names, because a configuration's values are flat.`);
function compile(factors, ancestors) {
  const names2 = /* @__PURE__ */ new Set();
  const nodes = [];
  const continuous = [];
  for (const [name, factor] of Object.entries(factors)) {
    if (ancestors.has(name) || names2.has(name))
      throw clash(name);
    const compiled2 = compileFactor(name, factor, /* @__PURE__ */ new Set([...ancestors, name]));
    for (const member of compiled2.names) {
      if (names2.has(member))
        throw clash(member);
      names2.add(member);
    }
    if (compiled2.kind === "finite")
      nodes.push(compiled2.node);
    else
      continuous.push(compiled2.factor);
  }
  const [first] = continuous;
  return first === void 0 ? {
    kind: "finite",
    nodes,
    names: names2,
    size: nodes.reduce((product2, factor) => product2 * factor.size, 1n)
  } : { kind: "continuous", factor: first, names: names2 };
}
function compileFactor(name, factor, within) {
  if (isRange(factor)) {
    checkRange(name, factor);
    if (isContinuous(factor))
      return { kind: "continuous", factor: name, names: /* @__PURE__ */ new Set([name]) };
    const steps = new Steps(factor);
    return {
      kind: "finite",
      node: {
        kind: "steps",
        name,
        size: steps.size,
        valueAt: (step) => steps.valueAt(step)
      },
      names: /* @__PURE__ */ new Set([name])
    };
  }
  if (factor.length === 0)
    throw new SearchSpaceError(`The factor "${name}" has no level.`);
  const subtree = /* @__PURE__ */ new Set([name]);
  const seen = /* @__PURE__ */ new Set();
  const levels = [];
  const continuous = [];
  for (const level of factor) {
    if (level === null || typeof level !== "object")
      throw new SearchSpaceError(`A level of the factor "${name}" is ${label2(level)}; a level is an object with a value and a source.`);
    if (!isScalar(level.value))
      throw new SearchSpaceError(`A level of the factor "${name}" has the value ${label2(level.value)}; a value is a string, a boolean or a finite number.`);
    for (const key2 of Object.keys(level))
      if (!LEVEL_KEYS.has(key2))
        throw new SearchSpaceError(`The level ${label2(level.value)} of the factor "${name}" has the key "${key2}"; a level has value, source and factors.`);
    const key = `${typeof level.value}:${String(level.value)}`;
    if (seen.has(key))
      throw new SearchSpaceError(`The factor "${name}" has two levels with the value ${label2(level.value)}.`);
    seen.add(key);
    if (typeof level.source !== "string" || level.source.trim() === "")
      throw new SearchSpaceError(`The level ${label2(level.value)} of the factor "${name}" has no source; each level names why it is in the space.`);
    if (level.factors === void 0) {
      levels.push({ value: level.value, factors: [], size: 1n });
      continue;
    }
    const owned2 = level.factors;
    if (owned2 === null || typeof owned2 !== "object" || Array.isArray(owned2) || Object.keys(owned2).length === 0)
      throw new SearchSpaceError(`The level ${label2(level.value)} of the factor "${name}" has factors that are not an object naming at least one factor; a level that owns none leaves factors out.`);
    const children = compile(level.factors, within);
    for (const child of children.names)
      subtree.add(child);
    if (children.kind === "finite")
      levels.push({
        value: level.value,
        factors: children.nodes,
        size: children.size
      });
    else
      continuous.push(children.factor);
  }
  const [first] = continuous;
  return first === void 0 ? {
    kind: "finite",
    node: {
      kind: "levels",
      name,
      levels,
      size: levels.reduce((sum, level) => sum + level.size, 0n)
    },
    names: subtree
  } : { kind: "continuous", factor: first, names: subtree };
}
function* declarationsIn(factors, path) {
  for (const [name, factor] of Object.entries(factors)) {
    yield { name, factor, path };
    if (isRange(factor))
      continue;
    for (const [index, level] of factor.entries())
      if (level.factors)
        yield* declarationsIn(level.factors, [
          ...path,
          { levels: factor, index }
        ]);
  }
}
function together(a, b) {
  for (let depth = 0; depth < Math.min(a.path.length, b.path.length); depth++) {
    const [x, y] = [a.path[depth], b.path[depth]];
    if (x.levels !== y.levels)
      return true;
    if (x.index !== y.index)
      return false;
  }
  return true;
}
function someTogether(chosen2, rest) {
  const [candidates, ...others] = rest;
  if (candidates === void 0)
    return true;
  return candidates.some((candidate) => chosen2.every((other) => together(other, candidate)) && someTogether([...chosen2, candidate], others));
}
var BOUND_KEYS = /* @__PURE__ */ new Set(["gt", "gte", "lt", "lte"]);
function clauseRefusal(factor, clause) {
  if (clause === null || typeof clause !== "object")
    return `gives ${label2(clause)}; a clause is a list of values or a bound`;
  if (isList(clause)) {
    if (clause.length === 0)
      return "gives an empty list";
    if (isRange(factor) && isContinuous(factor))
      return "lists values of a continuous range, which holds no list of values; give a bound";
    for (const value2 of clause)
      if (isRange(factor) ? !inRange(factor, value2) : !factor.some((level) => level.value === value2))
        return `lists ${label2(value2)}, which is not a value of the factor`;
    return void 0;
  }
  if (!isRange(factor))
    return "gives a bound, which only a range takes; list its levels";
  const bounds = Object.entries(clause);
  if (bounds.length === 0)
    return "gives a bound with no bound in it";
  for (const [key, bound] of bounds)
    if (!BOUND_KEYS.has(key) || !Number.isFinite(bound))
      return `gives the bound ${key} ${label2(bound)}; a bound is gt, gte, lt or lte with a finite number`;
  if (!satisfiable(factor, clause))
    return `gives the bound ${JSON.stringify(clause)}, which no value of the range from ${factor.low} to ${factor.high} satisfies`;
  return void 0;
}
var aboveLowerBounds = (bound, value2) => (bound.gt === void 0 || value2 > bound.gt) && (bound.gte === void 0 || value2 >= bound.gte);
var belowUpperBounds = (bound, value2) => (bound.lt === void 0 || value2 < bound.lt) && (bound.lte === void 0 || value2 <= bound.lte);
function satisfiable(range, bound) {
  if (isContinuous(range)) {
    const lower = [
      { at: range.low, open: false },
      ...bound.gt === void 0 ? [] : [{ at: bound.gt, open: true }],
      ...bound.gte === void 0 ? [] : [{ at: bound.gte, open: false }]
    ];
    const upper = [
      { at: range.high, open: false },
      ...bound.lt === void 0 ? [] : [{ at: bound.lt, open: true }],
      ...bound.lte === void 0 ? [] : [{ at: bound.lte, open: false }]
    ];
    return lower.every((from) => upper.every((to) => from.at < to.at || from.at === to.at && !from.open && !to.open));
  }
  const steps = new Steps(range);
  let [first, last] = [0n, steps.size];
  while (first < last) {
    const middle = (first + last) / 2n;
    if (aboveLowerBounds(bound, steps.valueAt(Number(middle))))
      last = middle;
    else
      first = middle + 1n;
  }
  return first < steps.size && belowUpperBounds(bound, steps.valueAt(Number(first)));
}
function checkBan(ban, position, declarations) {
  if (ban === null || typeof ban !== "object")
    throw new SearchSpaceError(`A ban is ${label2(ban)}; a ban is an object with when and source.`);
  if (ban.when === null || typeof ban.when !== "object")
    throw new SearchSpaceError(`The ban at position ${position} has the when ${label2(ban.when)}; when is an object of clauses.`);
  const clauses = Object.entries(ban.when);
  if (typeof ban.source !== "string" || ban.source.trim() === "")
    throw new SearchSpaceError(`The ban on ${quoted(clauses.map(([name]) => name))} has no source; each ban names why it is in the space.`);
  const refuse = (why) => new SearchSpaceError(`The ban "${ban.source}" ${why}.`);
  if (clauses.length === 0)
    throw refuse("names no factor");
  const choices = clauses.map(([name, clause]) => {
    const declared = declarations.get(name);
    if (declared === void 0)
      throw refuse(`names the factor "${name}", which the space does not have`);
    const fitting = declared.filter((declaration) => clauseRefusal(declaration.factor, clause) === void 0);
    if (fitting.length === 0)
      throw refuse(`on the factor "${name}" ${clauseRefusal(declared[0].factor, clause)}`);
    return fitting.map((declaration) => ({ declaration, clause }));
  });
  const clauseOn = new Map(choices.flat().map(({ declaration, clause }) => [declaration.factor, clause]));
  const reachable = ({ path }) => path.every(({ levels, index }) => {
    const clause = clauseOn.get(levels);
    return clause === void 0 || !isList(clause) || clause.includes(levels[index].value);
  });
  if (!someTogether([], choices.map((fitting) => fitting.map(({ declaration }) => declaration).filter((declaration) => reachable(declaration)))))
    throw refuse(`names ${quoted(clauses.map(([name]) => name))}, which never appear together in one configuration`);
}
var canonicalValue = (factor, value2) => isRange(factor) && !isContinuous(factor) && typeof value2 === "number" ? new Steps(factor).nearest(value2) : value2;
function clauseMatches(factor, clause, value2) {
  if (isList(clause)) {
    return clause.some((item) => canonicalValue(factor, item) === canonicalValue(factor, value2));
  }
  const canonical = canonicalValue(factor, value2);
  return typeof canonical === "number" && aboveLowerBounds(clause, canonical) && belowUpperBounds(clause, canonical);
}
function clauseHolds(factor, clause, value2) {
  return clause !== void 0 && clauseMatches(factor, clause, value2) && clauseRefusal(factor, clause) === void 0;
}
function chosen(factors, values, into) {
  for (const [name, factor] of Object.entries(factors)) {
    into.set(name, factor);
    if (isRange(factor))
      continue;
    const level = factor.find((candidate) => candidate.value === values.get(name));
    if (level?.factors)
      chosen(level.factors, values, into);
  }
}
var trees = /* @__PURE__ */ new WeakMap();
function compiledTree(space) {
  const tree = trees.get(space);
  if (!tree)
    throw new TypeError("Not a SearchSpace built by this package.");
  if (tree.kind === "continuous")
    throw new SearchSpaceError(`The factor "${tree.factor}" is a continuous range, which has no grid; give it a step to put it in a grid.`);
  return tree;
}
function whyRefused(space, values) {
  if (values === null || typeof values !== "object")
    return `${label2(values)} is not an object of factor values`;
  const entries = new Map(Object.entries(values));
  const factors = /* @__PURE__ */ new Map();
  chosen(space.factors, entries, factors);
  for (const [name, factor] of factors) {
    if (!entries.has(name))
      return `the factor "${name}" has no value`;
    const value2 = entries.get(name);
    if (isRange(factor) && !inRange(factor, value2))
      return `${label2(value2)} is not a value of the range of the factor "${name}"`;
    if (!isRange(factor) && !factor.some((level) => level.value === value2))
      return `${label2(value2)} is not a level of the factor "${name}"`;
  }
  for (const name of entries.keys())
    if (!factors.has(name))
      return `"${name}" is not a factor under the chosen levels`;
  const bans = space.bans;
  const ban = bans.find((candidate) => Object.entries(candidate.when).every(([name, clause]) => {
    const factor = factors.get(name);
    return factor !== void 0 && clauseHolds(factor, clause, entries.get(name));
  }));
  return ban === void 0 ? void 0 : `they match the ban "${ban.source}" on ${quoted(Object.keys(ban.when))}`;
}
function deepFreeze(value2) {
  if (value2 !== null && typeof value2 === "object") {
    for (const child of Object.values(value2))
      deepFreeze(child);
    Object.freeze(value2);
  }
  return value2;
}
var SearchSpace = class {
  /** The declaration, read-only; a change to the object passed in does not change the space. */
  factors;
  /** The forbidden combinations, read-only (ADR 0008). */
  bans;
  /** How many configurations the space holds, computed from the declaration without listing them. */
  size;
  constructor(factors, options) {
    if (factors === null || typeof factors !== "object" || Object.keys(factors).length === 0)
      throw new SearchSpaceError("A search space is declared as an object of at least one factor.");
    const compiled2 = compile(factors, /* @__PURE__ */ new Set());
    if (options !== void 0) {
      if (options === null || typeof options !== "object")
        throw new SearchSpaceError(`The options are ${label2(options)}; options are an object with bans.`);
      if (!Array.isArray(options.bans))
        throw new SearchSpaceError(`The bans are ${label2(options.bans)}; bans are a list.`);
    }
    try {
      this.factors = deepFreeze(structuredClone(factors));
      this.bans = options === void 0 ? Object.freeze([]) : deepFreeze(structuredClone(options.bans));
    } catch (error) {
      if (error instanceof DOMException && error.name === "DataCloneError")
        throw new SearchSpaceError(`The factors or the bans hold a value that cannot be copied: ${error.message}`);
      throw error;
    }
    const declarations = Map.groupBy(declarationsIn(this.factors, []), (declaration) => declaration.name);
    for (const [index, ban] of this.bans.entries())
      checkBan(ban, index + 1, declarations);
    if (compiled2.kind === "continuous") {
      this.size = { kind: "infinite" };
      trees.set(this, compiled2);
      return;
    }
    const size = {
      kind: this.bans.length === 0 ? "exact" : "atMost",
      count: compiled2.size
    };
    this.size = size;
    trees.set(this, { kind: "finite", factors: compiled2.nodes, size });
  }
  /** Whether `values` choose a legal value of each factor that exists under the chosen levels, nothing else, and match no ban. */
  contains(values) {
    return whyRefused(this, values) === void 0;
  }
  /** The configuration of `values`, such as a stored configuration to run again; a value on a step within float error takes the step's value. */
  configuration(values) {
    const refusal2 = whyRefused(this, values);
    if (refusal2 !== void 0)
      throw new SearchSpaceError(`The values ${JSON.stringify(values)} are not a configuration of this space: ${refusal2}.`);
    const factors = /* @__PURE__ */ new Map();
    chosen(this.factors, new Map(Object.entries(values)), factors);
    const canonical = { ...values };
    for (const [name, value2] of Object.entries(values)) {
      const factor = factors.get(name);
      if (factor !== void 0)
        Object.assign(canonical, { [name]: canonicalValue(factor, value2) });
    }
    return new Configuration(canonical);
  }
};

// node_modules/covertable/dist/index.js
var h = (t, n = {}) => {
  const e = new H(t, n), o = e.make();
  if (e.stats.uncoveredPairs.length > 0)
    throw new et(
      `Unable to cover ${e.stats.uncoveredPairs.length} remaining pair(s) without violating constraints`,
      e.stats.uncoveredPairs
    );
  return o;
};

// node_modules/@zukhruf/search-space/dist/designs/covering-array-core.js
var absent = Object.freeze({});
var present2 = (cell) => cell !== absent;
var isLevels = (clause) => Array.isArray(clause);
function cover(columns, bans, strength, salt) {
  if (!Number.isInteger(strength) || strength < 1 || strength > columns.length)
    throw new RangeError(`strength is a whole number from 1 to the number of columns (${columns.length}), not ${strength}.`);
  const keys = new Map(columns.map((column, index) => [column.name, `c${index}`]));
  const key = (name) => {
    const found = keys.get(name);
    if (found === void 0)
      throw new RangeError(`No column is named '${name}'.`);
    return found;
  };
  const conditional = /* @__PURE__ */ new Set();
  const factors = {};
  const constraints = [];
  for (const column of columns) {
    const left = key(column.name);
    if (!("parent" in column)) {
      factors[left] = [...column.values];
      continue;
    }
    conditional.add(column.name);
    const parent = key(column.parent);
    factors[left] = [
      ...new Set(column.branches.flatMap((branch) => branch.values)),
      absent
    ];
    const owners = {
      operator: "in",
      left: parent,
      values: column.branches.flatMap((branch) => branch.parentValues)
    };
    constraints.push({
      operator: "or",
      conditions: [
        {
          operator: "and",
          conditions: [owners, { operator: "ne", left, value: absent }]
        },
        {
          operator: "and",
          conditions: [
            { operator: "not", condition: owners },
            { operator: "eq", left, value: absent }
          ]
        }
      ]
    });
    for (const branch of column.branches)
      constraints.push({
        operator: "or",
        conditions: [
          {
            operator: "not",
            condition: {
              operator: "in",
              left: parent,
              values: [...branch.parentValues]
            }
          },
          { operator: "in", left, values: [...branch.values] }
        ]
      });
  }
  for (const ban of bans) {
    const clauses = [];
    for (const [name, clause] of Object.entries(ban.when)) {
      const left = key(name);
      if (conditional.has(name))
        clauses.push({ operator: "ne", left, value: absent });
      if (isLevels(clause)) {
        clauses.push({ operator: "in", left, values: [...clause] });
        continue;
      }
      for (const operator of ["gt", "gte", "lt", "lte"]) {
        const value2 = clause[operator];
        if (value2 !== void 0)
          clauses.push({ operator, left, value: value2 });
      }
    }
    constraints.push({
      operator: "not",
      condition: { operator: "and", conditions: clauses }
    });
  }
  const rows = h(factors, {
    strength,
    constraints,
    ...salt === void 0 ? {} : { salt }
  });
  return rows.map((row) => {
    const named2 = {};
    for (const column of columns) {
      const value2 = row[key(column.name)];
      if (value2 !== void 0 && present2(value2))
        named2[column.name] = value2;
    }
    return named2;
  });
}

// node_modules/@zukhruf/search-space/dist/designs/covering-array.js
function nonEmpty(items) {
  const [first, ...rest] = items;
  if (first === void 0)
    throw new TypeError("A compiled factor or branch is never empty.");
  return [first, ...rest];
}
var domain = (node) => nonEmpty(node.kind === "levels" ? node.levels.map((level) => level.value) : Array.from({ length: Number(node.size) }, (_, step) => node.valueAt(step)));
var owned = (node) => node.kind === "levels" ? node.levels.flatMap((level) => level.factors.map((child) => ({ node: child, owner: level.value }))) : [];
function mergeable(occurrences) {
  const seen = /* @__PURE__ */ new Set();
  const owning = /* @__PURE__ */ new Set();
  for (const { node } of occurrences)
    for (const [index, value2] of domain(node).entries()) {
      const owns = node.kind === "levels" && node.levels[index].factors.length > 0;
      if (seen.has(value2) && (owns || owning.has(value2)))
        return false;
      seen.add(value2);
      if (owns)
        owning.add(value2);
    }
  return true;
}
function flatten(factors) {
  const columns = [];
  const names2 = [];
  const add = (name, column, children) => {
    names2.push(name);
    columns.push(column);
    place(column.name, children);
  };
  const place = (parent, group) => {
    const byName = Map.groupBy(group, (occurrence) => occurrence.node.name);
    for (const [name, occurrences] of byName) {
      const shares = mergeable(occurrences) ? [occurrences] : occurrences.map((occurrence) => [occurrence]);
      for (const share of shares)
        add(name, {
          name: String(columns.length),
          parent,
          branches: nonEmpty(share.map(({ node, owner }) => ({
            parentValues: [owner],
            values: domain(node)
          })))
        }, share.flatMap(({ node }) => owned(node)));
    }
  };
  for (const node of factors)
    add(node.name, { name: String(columns.length), values: domain(node) }, owned(node));
  return { columns, names: names2 };
}
function coveringArray(space, options) {
  const { columns, names: names2 } = flatten(compiledTree(space).factors);
  const columnsOf = Map.groupBy(names2.map((name, index) => ({ name, column: String(index) })), (entry) => entry.name);
  const bans = space.bans.flatMap((ban) => {
    const clauses = Object.entries(ban.when);
    let whens = [{}];
    for (const [name, clause] of clauses) {
      if (clause === void 0)
        continue;
      whens = whens.flatMap((when) => (columnsOf.get(name) ?? []).map(({ column }) => ({
        ...when,
        [column]: clause
      })));
    }
    return whens.map((when) => ({ when }));
  });
  return cover(columns, bans, options.strength).map((row) => {
    const values = {};
    for (const [column, value2] of Object.entries(row))
      values[names2[Number(column)]] = value2;
    if (space.contains(values))
      return space.configuration(values);
    throw new Error(`covertable gave a row this space does not contain: ${whyRefused(space, values)}.`);
  });
}

// node_modules/@zukhruf/search-space/dist/designs/branches.js
function branches(factors, fix) {
  return split(factors, fix);
}
function split(factors, fix) {
  let result = [[]];
  for (const [name, factor] of Object.entries(factors)) {
    const alternatives = isRange(factor) ? [[{ kind: "range", name, range: factor }]] : fix === "levels" || factor.some((level) => level.factors) ? factor.flatMap((level) => (level.factors ? split(level.factors, fix) : [[]]).map((rest) => [
      { kind: "fixed", name, value: level.value },
      ...rest
    ])) : [
      [
        {
          kind: "levels",
          name,
          values: factor.map(({ value: value2 }) => value2)
        }
      ]
    ];
    result = result.flatMap((prefix) => alternatives.map((alternative) => [...prefix, ...alternative]));
  }
  return result;
}

// node_modules/@zukhruf/search-space/dist/designs/full-factorial.js
var fullFactorial = (counts) => counts.reduce((rows, count3) => rows.flatMap((row) => Array.from({ length: count3 }, (_, level) => [...row, level])), [[]]);

// node_modules/@zukhruf/search-space/dist/designs/gsd.js
var ReductionTooLargeError = class extends Error {
  name = "ReductionTooLargeError";
  constructor() {
    super("reduction too large compared to factor levels");
  }
};
function gsd(levels, reduction, n = 1) {
  for (const count3 of levels)
    if (!Number.isInteger(count3))
      throw new RangeError(`levels holds whole numbers, not ${count3} (in [${levels.join(", ")}]).`);
  if (!Number.isInteger(reduction) || reduction <= 1)
    throw new RangeError(`reduction is a whole number larger than 1, not ${reduction}.`);
  if (!Number.isInteger(n) || n <= 0)
    throw new RangeError(`n is a whole number of at least 1, not ${n}.`);
  const orthogonalArrays = makeOrthogonalArrays(reduction, levels.length);
  const designs = orthogonalArrays.map((array) => {
    const design = mapPartitionsToDesign(levels, reduction, array);
    if (design.length === 0)
      throw new ReductionTooLargeError();
    return design;
  });
  return designs.slice(0, n);
}
function makeOrthogonalArrays(symbols, columns) {
  let arrays = Array.from({ length: symbols }, (_, symbol) => [[symbol]]);
  for (let width = 1; width < columns; width++) {
    const previous = arrays;
    arrays = previous.map((_, i) => [...previous.slice(i), ...previous.slice(0, i)].flatMap((other, constant) => other.map((row) => [constant, ...row])));
  }
  return arrays;
}
function mapPartitionsToDesign(levels, parts, orthogonalArray) {
  let low = Infinity;
  let high = -Infinity;
  for (const row of orthogonalArray)
    for (const symbol of row) {
      if (symbol < low)
        low = symbol;
      if (symbol > high)
        high = symbol;
    }
  if (parts !== high + 1 || low !== 0)
    throw new Error("Orthogonal array indexing does not match partition structure");
  const design = [];
  for (const row of orthogonalArray) {
    const sets = levels.map((count3, factor) => partitionLevels(count3, parts, row[factor] ?? 0));
    if (sets.some((set) => set.length === 0))
      continue;
    for (const combination of product(sets))
      design.push(combination.map((level) => level - 1));
  }
  return design;
}
function product(sets) {
  return sets.reduce((combinations, set) => combinations.flatMap((prefix) => set.map((value2) => [...prefix, value2])), [[]]);
}
function partitionLevels(count3, parts, partition) {
  const part = [];
  for (let level = 0; level < count3; level++) {
    const index = partition + 1 + level * parts;
    if (index <= count3)
      part.push(index);
  }
  return part;
}

// node_modules/@zukhruf/search-space/dist/designs/fractional.js
function subsetRows(counts, reduction) {
  const gridSize = counts.reduce((product2, count3) => product2 * count3, 1);
  if (counts.length < 2 || gridSize < reduction)
    return fullFactorial(counts);
  try {
    return gsd(counts, reduction)[0];
  } catch (error) {
    if (error instanceof ReductionTooLargeError)
      return fullFactorial(counts);
    throw error;
  }
}
function fractional(space, options) {
  const { reduction } = options;
  if (!Number.isInteger(reduction) || reduction < 2)
    throw new RangeError(`reduction is a whole number of at least 2, not ${reduction}.`);
  compiledTree(space);
  return branches(space.factors, "owners").flatMap((branch) => {
    const free = branch.flatMap((slot) => {
      if (slot.kind === "fixed")
        return [];
      if (slot.kind === "levels")
        return [slot.values];
      if (isContinuous(slot.range))
        throw new TypeError("compiledTree refuses a space with a continuous range.");
      return [new Steps(slot.range).values()];
    });
    return subsetRows(free.map((values) => values.length), reduction).flatMap((row) => {
      const values = {};
      let column = 0;
      for (const slot of branch)
        values[slot.name] = slot.kind === "fixed" ? slot.value : free[column][row[column++]];
      return space.contains(values) ? [space.configuration(values)] : [];
    });
  });
}

// node_modules/@zukhruf/search-space/dist/designs/grid.js
function decode2(factors, index, into) {
  const digits = new Array(factors.length);
  let rest = index;
  for (let position = factors.length - 1; position >= 0; position--) {
    const radix = Number(factors[position].size);
    digits[position] = rest % radix;
    rest = Math.floor(rest / radix);
  }
  factors.forEach((factor, position) => {
    let digit = digits[position];
    if (factor.kind === "steps") {
      into[factor.name] = factor.valueAt(digit);
      return;
    }
    for (const level of factor.levels) {
      const size = Number(level.size);
      if (digit < size) {
        into[factor.name] = level.value;
        decode2(level.factors, digit, into);
        return;
      }
      digit -= size;
    }
  });
}
function grid(space) {
  const { factors, size } = compiledTree(space);
  if (size.count > BigInt(Number.MAX_SAFE_INTEGER))
    throw new SearchSpaceError(`The space holds ${size.count} configurations, more than a grid can index: an index is a number, exact up to ${Number.MAX_SAFE_INTEGER}.`);
  const length = Number(size.count);
  const valuesAt = (index) => {
    const values = {};
    decode2(factors, index, values);
    return values;
  };
  return {
    length,
    size,
    at(index) {
      if (!Number.isInteger(index) || index < 0 || index >= length)
        throw new RangeError(`The index ${index} is outside the grid of ${length} configurations (0 to ${length - 1}).`);
      const values = valuesAt(index);
      if (!space.contains(values))
        throw new RangeError(`The index ${index} is a hole in the grid: ${whyRefused(space, values)}.`);
      return new Configuration(values);
    },
    *[Symbol.iterator]() {
      for (let index = 0; index < length; index++) {
        const values = valuesAt(index);
        if (space.contains(values))
          yield new Configuration(values);
      }
    }
  };
}

// node_modules/@zukhruf/search-space/dist/designs/response-surface.js
var corners = (k) => fullFactorial(new Array(k).fill(2)).map((row) => row.map((level) => level === 0 ? -1 : 1));
var centre = (k) => new Array(k).fill(0);
function faceCentered(k) {
  const faces = Array.from({ length: k }, (_, factor) => [-1, 1].map((code) => centre(k).with(factor, code))).flat();
  return [...corners(k), ...faces, centre(k)];
}
function boxBehnken(k) {
  const points = [];
  for (let first = 0; first < k - 1; first++)
    for (let second = first + 1; second < k; second++)
      for (const [a, b] of corners(2))
        points.push(centre(k).with(first, a).with(second, b));
  return [...points, centre(k)];
}
function natural(range, code) {
  if (code === -1)
    return range.low;
  if (code === 1)
    return range.high;
  if ("log" in range) {
    const middle = Math.sqrt(range.low) * Math.sqrt(range.high);
    return isContinuous(range) ? middle : new Steps(range).nearest(middle);
  }
  if (isContinuous(range))
    return (range.low + range.high) / 2;
  const steps = new Steps(range);
  return steps.valueAt(Number(steps.size / 2n));
}
var DESIGNS = {
  "face-centered": faceCentered,
  "box-behnken": boxBehnken
};
function responseSurface(space, options) {
  const chosen2 = /* @__PURE__ */ new Map();
  for (const combination of branches(space.factors, "levels")) {
    const ranges = combination.filter((slot) => slot.kind === "range");
    const named2 = () => JSON.stringify(Object.fromEntries(combination.flatMap((slot) => slot.kind === "fixed" ? [[slot.name, slot.value]] : [])));
    if (ranges.length === 0)
      throw new SearchSpaceError(`The combination ${named2()} has no range factor; a response surface varies ranges.`);
    if (options.design === "box-behnken" && ranges.length < 3)
      throw new SearchSpaceError(`The combination ${named2()} has ${ranges.length} range factors (${ranges.map((slot) => `"${slot.name}"`).join(" and ")}); a Box-Behnken design needs at least 3.`);
    const position = new Map(ranges.map((slot, index) => [slot.name, index]));
    for (const point of DESIGNS[options.design](ranges.length)) {
      const values = {};
      for (const slot of combination)
        values[slot.name] = slot.kind === "fixed" ? slot.value : natural(slot.range, point[position.get(slot.name)]);
      if (!space.contains(values))
        continue;
      const configuration = space.configuration(values);
      if (!chosen2.has(configuration.id))
        chosen2.set(configuration.id, configuration);
    }
  }
  return [...chosen2.values()];
}

// node_modules/@zukhruf/search-space/dist/designs/sample.js
var PATIENCE = 1e3;
var LISTABLE = 2e5;
var count = (value2) => value2.toLocaleString("en-US");
function drawLog(range, random) {
  const [low, high] = range.type === "int" ? [range.low - 0.5, range.high + 0.5] : [range.low, range.high];
  const [unit] = random.random(1);
  const drawn = Math.exp(Math.log(low) + unit * (Math.log(high) - Math.log(low)));
  const value2 = range.type === "int" ? Math.round(drawn) : drawn;
  return Math.min(range.high, Math.max(range.low, value2));
}
function drawRange(range, random) {
  if ("log" in range)
    return drawLog(range, random);
  if (!isContinuous(range)) {
    const steps = new Steps(range);
    const [step] = random.integers(0, Number(steps.size), 1);
    return steps.valueAt(step);
  }
  const [unit] = random.random(1);
  return range.low + unit * (range.high - range.low);
}
var everyLevel = (levels) => levels;
var holdsContinuous = (factors) => Object.values(factors).some((factor) => isRange(factor) ? isContinuous(factor) : factor.some((level) => level.factors !== void 0 && holdsContinuous(level.factors)));
function continuousLevels() {
  const choices = /* @__PURE__ */ new Map();
  return (levels) => {
    let chosen2 = choices.get(levels);
    if (chosen2 === void 0) {
      const holding = levels.filter((level) => level.factors !== void 0 && holdsContinuous(level.factors));
      chosen2 = holding.length > 0 ? holding : levels;
      choices.set(levels, chosen2);
    }
    return chosen2;
  };
}
function draw(factors, random, choices, into) {
  for (const [name, factor] of Object.entries(factors)) {
    if (isRange(factor)) {
      into[name] = drawRange(factor, random);
      continue;
    }
    const levels = choices(factor);
    const [index] = random.integers(0, levels.length, 1);
    const level = levels[index];
    into[name] = level.value;
    if (level.factors)
      draw(level.factors, random, choices, into);
  }
}
function drawInto(space, n, random, choices, chosen2) {
  for (let misses = 0; chosen2.size < n && misses < PATIENCE; ) {
    const values = {};
    draw(space.factors, random, choices, values);
    const configuration = space.contains(values) ? space.configuration(values) : void 0;
    if (!configuration || chosen2.has(configuration.id))
      misses++;
    else {
      chosen2.set(configuration.id, configuration);
      misses = 0;
    }
  }
}
function sample(space, n, random) {
  if (!Number.isInteger(n) || n < 1)
    throw new RangeError(`A sample holds a positive whole number of configurations, not ${n}.`);
  const chosen2 = /* @__PURE__ */ new Map();
  drawInto(space, n, random, everyLevel, chosen2);
  if (chosen2.size === n)
    return [...chosen2.values()];
  const bans = space.bans.length === 0 ? "" : ` Bans: ${space.bans.map((ban) => `"${ban.source}"`).join(", ")}.`;
  if (space.size.kind === "infinite") {
    drawInto(space, n, random, continuousLevels(), chosen2);
    if (chosen2.size === n)
      return [...chosen2.values()];
    throw new SearchSpaceError(space.bans.length === 0 ? `${chosen2.size} of ${n} configurations: ${count(PATIENCE)} draws in a row from the continuous ranges added none.` : `${chosen2.size} of ${n} configurations: the bans reject the draws from the continuous ranges.${bans}`);
  }
  if (space.size.count > BigInt(LISTABLE))
    throw new SearchSpaceError(`${chosen2.size} of ${n} configurations after ${count(PATIENCE)} draws in a row added none; the grid of ${count(space.size.count)} is too large to list.${bans}`);
  const rest = [...grid(space)].filter((configuration) => !chosen2.has(configuration.id));
  const order2 = random.permutation(rest.length).slice(0, n - chosen2.size);
  return [...chosen2.values(), ...order2.map((index) => rest[index])];
}

// node_modules/@zukhruf/search-space/dist/designs/runs.js
var wholeAtLeastOne = (name, value2) => {
  if (!Number.isInteger(value2) || value2 < 1)
    throw new RangeError(`${name} is a whole number of at least 1, not ${value2}.`);
};
function runs(configurations, options) {
  const { randomize, replicates = 1, repeats = 1, blocks = ["all"] } = options;
  wholeAtLeastOne("replicates", replicates);
  wholeAtLeastOne("repeats", repeats);
  const duplicate = blocks.find((name, index) => blocks.indexOf(name) !== index);
  if (duplicate !== void 0)
    throw new RangeError(`The block name '${duplicate}' is used twice; each block needs its own name.`);
  const list = [];
  for (const block of blocks)
    for (let replicate = 0; replicate < replicates; replicate++) {
      const standardOrders = randomize ? randomize.permutation(configurations.length) : configurations.map((_, index) => index);
      for (const standardOrder of standardOrders)
        for (let repeat = 0; repeat < repeats; repeat++)
          list.push({
            configuration: configurations[standardOrder],
            order: list.length,
            standardOrder,
            replicate,
            repeat,
            block
          });
    }
  return list;
}

// node_modules/@zukhruf/search-space/dist/designs/screening.js
var WALK = 2 ** 16;

// node_modules/@zukhruf/shutdown/dist/shutdown.js
import { convertProcessSignalToExitCode } from "node:util";
var terminationSignals = ["SIGINT", "SIGTERM", "SIGHUP"];
var TerminationSignalReceived = class extends DOMException {
  terminationSignal;
  constructor(terminationSignal) {
    super(`The process received ${terminationSignal}`, "AbortError");
    this.terminationSignal = terminationSignal;
  }
};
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
      process.exitCode ||= 1;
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
var usage = `Usage: node scripts/dist/sweep.mjs <experiment.ts> [--design screen] [--seed 1] [--replicates 10] [--limit 1] [--db sweep.sqlite]

Runs the configurations of a design in a seeded random order, each replicate
shuffled on its own, and stores each response in SQLite. A stopped sweep
(Ctrl-C) resumes where its last commit ended when run again with the same
design, seed and replicates.

<experiment.ts> exports plain data and one function, and needs no package
(assets/experiment.ts is a template; scripts/experiment.ts has its types):
  factors    each factor a list of levels [{ value, source }, ...] or a range
             { type: 'int' | 'float', low, high, step? | log?, source }
  bans       optional: [{ when: { factor: [values] | { gt, gte, lt, lte } },
             source }, ...], the combinations that cannot run
  baseline   the values of the configuration every variant is compared with
  measure    (values, signal) => Promise<{ value: number; output: string }>
             value is the response; output is what the run returned, held
             to the baseline's output (the oracle)

  --design D       screen (default): the baseline and each other level of
                   one factor at a time (a range: its low and high)
                   grid | sample=N | response-surface[=face-centered|box-behnken]
                   | fractional=K | covering=T; the baseline is always added
  --seed N         seeds the run order and sample= (default 1)
  --replicates N   runs of the whole design, each shuffled (default 10)
  --limit N        runs at once (default 1; keep 1 for timings)
  --db PATH        the SQLite file (default sweep.sqlite)
  -h, --help       print this help`;
var UsageError = class extends Error {
  name = "UsageError";
};
var RefusedError = class extends Error {
  name = "RefusedError";
};
function count2(text2, what) {
  const value2 = Number(text2);
  if (text2 === void 0 || !Number.isInteger(value2) || value2 < 1) {
    throw new UsageError(
      `${what} must be a whole number of at least 1, not "${text2}".`
    );
  }
  return value2;
}
function parseDesign(text2) {
  const [kind2, argument] = text2.split("=", 2);
  switch (kind2) {
    case "screen":
    case "grid": {
      if (argument !== void 0) {
        throw new UsageError(`--design ${kind2} takes no "=".`);
      }
      return { kind: kind2 };
    }
    case "sample": {
      return { kind: kind2, n: count2(argument, "--design sample=N") };
    }
    case "fractional": {
      return { kind: kind2, reduction: count2(argument, "--design fractional=K") };
    }
    case "covering": {
      return { kind: kind2, strength: count2(argument, "--design covering=T") };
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
    case "screen":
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
function chosenFactors(factors, baseline) {
  return Object.entries(factors).flatMap(([name, factor]) => {
    if ("type" in factor) return [[name, factor]];
    const chosen2 = factor.find((level) => level.value === baseline[name]);
    return [
      [name, factor],
      ...chosen2?.factors === void 0 ? [] : chosenFactors(chosen2.factors, baseline)
    ];
  });
}
function screen(space, baseline) {
  const configurations = [];
  const skipped = [];
  for (const [name, factor] of chosenFactors(space.factors, baseline)) {
    const candidates = "type" in factor ? [factor.low, factor.high] : factor.map((level) => level.value);
    for (const candidate of candidates.filter(
      (value2) => value2 !== baseline[name]
    )) {
      try {
        configurations.push(
          space.configuration({
            ...baseline,
            [name]: candidate
          })
        );
      } catch (error) {
        if (!(error instanceof SearchSpaceError)) throw error;
        skipped.push(`${name}=${String(candidate)}: ${error.message}`);
      }
    }
  }
  return { configurations, skipped };
}
function generated(design, space, seed) {
  switch (design.kind) {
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
  if (design.kind === "screen") return screen(space, baseline);
  return { configurations: generated(design, space, seed), skipped: [] };
}
function isFactors(value2) {
  return typeof value2 === "object" && value2 !== null && !Array.isArray(value2);
}
function isBans(value2) {
  return Array.isArray(value2);
}
function isMeasure(value2) {
  return typeof value2 === "function";
}
async function loadExperiment(file) {
  const module = await import(pathToFileURL(resolve(file)).href);
  const { factors, bans = [], baseline, measure } = module;
  if (!isFactors(factors) || !isBans(bans) || !isFactorValues(baseline) || !isMeasure(measure)) {
    throw new UsageError(
      `${file} must export factors (an object of factors), optionally bans (a list), baseline (its values) and measure(values, signal).`
    );
  }
  try {
    const space = new SearchSpace(factors, { bans });
    return { space, baseline: space.configuration(baseline), measure };
  } catch (error) {
    if (!(error instanceof SearchSpaceError)) throw error;
    throw new UsageError(`${file}: ${error.message}`);
  }
}
async function measured(experiment, values, signal) {
  const result = await experiment.measure(values, signal);
  if (typeof result === "object" && result !== null && "value" in result && typeof result.value === "number" && Number.isFinite(result.value) && "output" in result && typeof result.output === "string") {
    return { value: result.value, output: result.output };
  }
  throw new TypeError(
    `measure(${JSON.stringify(values)}) gave ${JSON.stringify(result)}; it must give { value: a finite number, output: a string }.`
  );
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
function refusal(db, stored3, asked) {
  if (stored3.design !== asked.design || stored3.seed !== asked.seed || stored3.replicates !== asked.replicates) {
    return `${db} holds the sweep --design ${stored3.design} --seed ${stored3.seed} --replicates ${stored3.replicates}, not --design ${asked.design} --seed ${asked.seed} --replicates ${asked.replicates}. Run with those options to resume it, or give another --db.`;
  }
  if (stored3.baseline !== asked.baseline) {
    return `${db} holds a sweep of the baseline ${JSON.stringify(stored3.baselineValues)}, not ${JSON.stringify(asked.baselineValues)}. Give another --db.`;
  }
  if (stored3.fingerprint !== asked.fingerprint) {
    return `${db} holds a sweep of other configurations: the experiment's space changed since it started. Give another --db.`;
  }
  return void 0;
}
async function main() {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      design: { type: "string", default: "screen" },
      seed: { type: "string", default: "1" },
      replicates: { type: "string", default: "10" },
      limit: { type: "string", default: "1" },
      db: { type: "string", default: "sweep.sqlite" },
      help: { type: "boolean", short: "h" }
    }
  });
  if (options.help) {
    console.log(usage);
    return;
  }
  const [file, ...rest] = positionals;
  if (file === void 0 || rest.length > 0) {
    throw new UsageError("Give one experiment file.");
  }
  const design = parseDesign(options.design);
  const seed = Number(options.seed);
  if (!Number.isSafeInteger(seed) || seed < 0) {
    throw new UsageError(
      `--seed must be a whole number of at least 0, not "${options.seed}".`
    );
  }
  const replicates = count2(options.replicates, "--replicates");
  const limit = count2(options.limit, "--limit");
  const db = resolve(options.db);
  const experiment = await loadExperiment(file);
  const { space, baseline } = experiment;
  const { configurations, skipped } = designed(
    design,
    space,
    baseline.values,
    seed
  );
  for (const reason of skipped) console.log(`skipped ${reason}`);
  const withBaseline = [
    baseline,
    ...configurations.filter(
      (configuration) => configuration.id !== baseline.id
    )
  ];
  const list = runs(withBaseline, {
    randomize: defaultRng(seed),
    replicates
  });
  const asked = {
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
  using shutdown = new Shutdown();
  using database = open(db);
  SqliteCheckpointStore.declaration.apply(database, { rows: "keep" });
  declareTables(database);
  const stored3 = readMeta(database);
  const refused = stored3 && refusal(db, stored3, asked);
  if (refused !== void 0) throw new RefusedError(refused);
  const context = await new ConsumerGroup(
    "sweep",
    new SqliteCheckpointStore({ database })
  ).claim(
    {
      stream: "runs",
      partition: `${asked.design}/seed=${seed}/replicates=${replicates}`
    },
    nextRun
  );
  const start = context.checkpoint?.position ?? 0;
  console.log(
    `sweep ${asked.design}, seed ${seed}, ${replicates} replicates: ${withBaseline.length} configurations, ${list.length} runs, ${start} done; db ${db}`
  );
  if (start < list.length) {
    const warmUp = await measured(experiment, baseline.values, shutdown.signal);
    const oracle = sha256(warmUp.output);
    if (stored3 === void 0) {
      writeMeta(database, { ...asked, oracle });
    } else if (stored3.oracle !== oracle) {
      throw new RefusedError(
        `The baseline's warm-up output differs from the oracle ${db} recorded: the baseline is not deterministic, or what it measures changed. Freeze what varies (step 4) and start a new --db.`
      );
    }
  }
  for (let at = start; at < list.length; at += limit) {
    const batch = list.slice(at, at + limit);
    const responses = await ErrGroup.map(
      batch,
      { limit, signal: shutdown.signal },
      async (run, signal) => {
        const load = loadavg()[0] ?? Number.NaN;
        const { value: value2, output } = await measured(
          experiment,
          run.configuration.values,
          signal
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
      }
    ).catch((error) => {
      if (!shutdown.signal.aborted) throw error;
      return void 0;
    });
    if (responses === void 0) {
      console.log(
        `stopped: ${at} of ${list.length} runs committed in ${db}; run the same command to resume.`
      );
      return;
    }
    await context.commit(at + batch.length, {
      write: (transaction2) => {
        insertResponses(transaction2, responses);
      }
    });
    for (const response of responses) {
      console.log(
        `run ${response.run + 1}/${list.length} replicate ${response.replicate + 1} ${label(response.values, baseline.values)}: ${response.value} (load ${response.load.toFixed(2)})`
      );
    }
  }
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
  if (error instanceof RefusedError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
