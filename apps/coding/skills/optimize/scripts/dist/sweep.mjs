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
} from "./chunks/chunk-YTYADJEE.mjs";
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
} from "./chunks/chunk-WSLWZWMG.mjs";
import {
  ErrGroup,
  mean,
  open
} from "./chunks/chunk-LHMHTEBU.mjs";
import "./chunks/chunk-TBPU2GFV.mjs";
import "./chunks/chunk-JO3HUCP3.mjs";

// scripts/sweep.ts
import { hash } from "node:crypto";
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
            const count2 = Number(database.prepare(`SELECT count(*) AS n FROM ${quoteIdentifier(found.object.name)}`).get()?.n);
            return count2 === 0 ? [] : [
              {
                name: found.object.name,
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
    return database.prepare(`SELECT kind, name FROM ${LEDGER} WHERE owner = ?`).all(this.#name).map((row) => ({ kind: String(row.kind), name: String(row.name) })).filter(({ kind: owned, name }) => !(owned === "trigger" ? triggerNames : otherNames).has(name.toLowerCase())).map((row) => ({ ...row, found: present(database, row) }));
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
    for (const { kind: owned, name } of database.prepare(`SELECT kind, name FROM ${LEDGER} WHERE owner = ?`).all(this.#name))
      if (!declared.has(`${String(owned)} ${String(name).toLowerCase()}`))
        forget.run(this.#name, String(owned), String(name));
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
function toJson(parsed2) {
  if (parsed2 === null || typeof parsed2 === "boolean" || typeof parsed2 === "number" || typeof parsed2 === "string")
    return parsed2;
  if (Array.isArray(parsed2))
    return parsed2.map(toJson);
  if (typeof parsed2 === "object")
    return Object.fromEntries(Object.entries(parsed2).map(([name, item]) => [name, toJson(item)]));
  throw new TypeError(`JSON.parse gave ${typeof parsed2}`);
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
      `${what} must be a whole number of at least 1, not "${text2}".`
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
async function loadExperiment(file) {
  const module = await import(pathToFileURL(resolve(file)).href);
  const {
    factors,
    bans = [],
    baseline,
    measure,
    measures,
    rule,
    split
  } = module;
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
  const refused = refusedDeclaration({ rule, measures });
  if (refused !== void 0) throw new UsageError(`${file}: ${refused}`);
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
  if (stored3.kind !== asked.kind) {
    return `${db} holds a ${stored3.kind} sweep, and the experiment is of the ${asked.kind} kind. Give another --db.`;
  }
  if (stored3.kind === "quality" && asked.kind === "quality") {
    for (const part of ["rule", "measures"]) {
      const before = canonicalJson(stored3[part]);
      const now = canonicalJson(asked[part]);
      if (before !== now) {
        return `${db} holds a sweep decided by the ${part} ${before}, not ${now}: the decision is fixed before any score. Give another --db to sweep with the new ${part}.`;
      }
    }
    const held = (split) => split === void 0 ? "no split" : `the split ${canonicalJson(split)}`;
    if (held(stored3.split) !== held(asked.split)) {
      return `${db} holds a sweep with ${held(stored3.split)}, not ${held(asked.split)}: the cases held out are fixed before any score. Give another --db to sweep with the new split.`;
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
  const refused = split && refusedSplit(split, cases);
  if (refused !== void 0) throw new RefusedError(refused);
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
var sha256 = (text2) => hash("sha256", text2);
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
  SqliteCheckpointStore.declaration.apply(database, { rows: "keep" });
  declareTables(database);
  const stored3 = readMeta(database, db);
  const refused = stored3 && refusal(db, stored3, asked);
  if (refused !== void 0) throw new RefusedError(refused);
  const context = await new ConsumerGroup(
    "sweep",
    new SqliteCheckpointStore({ database })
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
      if (stored3 === void 0) {
        writeMeta(database, { ...asked, oracle });
      } else if (stored3.kind === "timing" && stored3.oracle !== oracle) {
        throw new RefusedError(
          `The baseline's warm-up output differs from the oracle ${db} recorded: the baseline is not deterministic, or what it measures changed. Freeze what varies (step 4) and start a new --db.`
        );
      }
    } else if (stored3 === void 0) {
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
          kind2.insert(transaction2, responses);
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
