import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  H,
  et
} from "./chunk-TBPU2GFV.mjs";

// node_modules/@zukhruf/search-space/dist/space.js
import { hash } from "node:crypto";

// node_modules/@zukhruf/search-space/dist/nth.js
function nth(list, index) {
  const entry = list[index];
  if (entry === void 0)
    throw new RangeError(`The index ${index} is outside a list of ${list.length} entries.`);
  return entry;
}

// node_modules/@zukhruf/search-space/dist/space.js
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
    const pairs = Object.entries(values).sort(([a], [b]) => compareKeys(a, b)).map(([key, value]) => `${JSON.stringify(key)}:${JSON.stringify(value)}`);
    this.id = hash("sha256", `{${pairs.join(",")}}`, "hex");
  }
};
var label = (value) => typeof value === "string" ? `"${value}"` : String(value);
var isObject = (value) => value !== null && typeof value === "object";
var isScalar = (value) => typeof value === "string" || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value);
var quoted = (names) => names.map((name) => `"${name}"`).join(" and ");
var isRange = (factor) => !Array.isArray(factor);
var isStepped = (range) => "step" in range;
var isContinuous = (range) => range.type === "float" && !isStepped(range);
var isList = (clause) => Array.isArray(clause);
var ON_STEP = 1e-8;
function countDecimals(value) {
  const digits = /^-?\d+(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(value));
  if (digits === null)
    throw new RangeError(`${value} is not a finite number.`);
  const [, fraction, exponent] = digits;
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
  index(value) {
    return Math.round((value - this.#low) / this.#width);
  }
  /** The value of the step nearest to `value`. */
  nearest(value) {
    return this.valueAt(this.index(value));
  }
};
function inRange(range, value) {
  if (typeof value !== "number" || !Number.isFinite(value))
    return false;
  if (range.type === "int" && !Number.isInteger(value))
    return false;
  if (!isStepped(range))
    return value >= range.low && value <= range.high;
  const step = (value - range.low) / range.step;
  if (Math.abs(step - Math.round(step)) >= ON_STEP)
    return false;
  const snapped = new Steps(range).nearest(value);
  return snapped >= range.low && snapped <= range.high;
}
var RANGE_KEYS = /* @__PURE__ */ new Set(["type", "low", "high", "step", "log", "source"]);
function checkRange(name, range) {
  if (!isObject(range))
    throw new SearchSpaceError(`The factor "${name}" is neither a list of levels nor a range.`);
  const refuse = (why) => new SearchSpaceError(`The range of the factor "${name}" ${why}.`);
  for (const key of Object.keys(range))
    if (!RANGE_KEYS.has(key))
      throw refuse(`has the key "${key}"; a range has type, low, high, source, and a step or a log scale`);
  const type = range.type;
  if (type !== "int" && type !== "float")
    throw refuse(`has the type ${label(type)}; a range is "int" or "float"`);
  if (!Number.isFinite(range.low) || !Number.isFinite(range.high))
    throw refuse(`goes from ${label(range.low)} to ${label(range.high)}; low and high are finite numbers`);
  if (range.low >= range.high)
    throw refuse(`has low ${range.low}, which is not below high ${range.high}`);
  if (!Number.isFinite(range.high - range.low))
    throw refuse(`spans ${range.high - range.low} from ${range.low} to ${range.high}; the span is a finite number`);
  if ("step" in range && "log" in range)
    throw refuse("sets both a step and a log scale; it takes at most one");
  if ("log" in range) {
    const log = range.log;
    if (log !== true)
      throw refuse(`has log ${label(log)}; log is true when it is set`);
    if (range.low <= 0)
      throw refuse(`is on a log scale from ${range.low}; a log scale needs low above 0`);
  }
  if (range.type === "int" && (!Number.isInteger(range.low) || !Number.isInteger(range.high)))
    throw refuse(`is "int" from ${range.low} to ${range.high}; an int range has whole-number bounds`);
  if (isStepped(range)) {
    if (!Number.isFinite(range.step) || range.step <= 0)
      throw refuse(`has the step ${label(range.step)}; a step is above 0`);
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
  const names = /* @__PURE__ */ new Set();
  const nodes = [];
  const continuous = [];
  for (const [name, factor] of Object.entries(factors)) {
    if (ancestors.has(name) || names.has(name))
      throw clash(name);
    const compiled = compileFactor(name, factor, /* @__PURE__ */ new Set([...ancestors, name]));
    for (const member of compiled.names) {
      if (names.has(member))
        throw clash(member);
      names.add(member);
    }
    if (compiled.kind === "finite")
      nodes.push(compiled.node);
    else
      continuous.push(compiled.factor);
  }
  const [first] = continuous;
  return first === void 0 ? {
    kind: "finite",
    nodes,
    names,
    size: nodes.reduce((product2, factor) => product2 * factor.size, 1n)
  } : { kind: "continuous", factor: first, names };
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
    if (!isObject(level))
      throw new SearchSpaceError(`A level of the factor "${name}" is ${label(level)}; a level is an object with a value and a source.`);
    if (!isScalar(level.value))
      throw new SearchSpaceError(`A level of the factor "${name}" has the value ${label(level.value)}; a value is a string, a boolean or a finite number.`);
    for (const key2 of Object.keys(level))
      if (!LEVEL_KEYS.has(key2))
        throw new SearchSpaceError(`The level ${label(level.value)} of the factor "${name}" has the key "${key2}"; a level has value, source and factors.`);
    const key = `${typeof level.value}:${String(level.value)}`;
    if (seen.has(key))
      throw new SearchSpaceError(`The factor "${name}" has two levels with the value ${label(level.value)}.`);
    seen.add(key);
    if (typeof level.source !== "string" || level.source.trim() === "")
      throw new SearchSpaceError(`The level ${label(level.value)} of the factor "${name}" has no source; each level names why it is in the space.`);
    if (level.factors === void 0) {
      levels.push({ value: level.value, factors: [], size: 1n });
      continue;
    }
    const owned2 = level.factors;
    if (owned2 === null || typeof owned2 !== "object" || Array.isArray(owned2) || Object.keys(owned2).length === 0)
      throw new SearchSpaceError(`The level ${label(level.value)} of the factor "${name}" has factors that are not an object naming at least one factor; a level that owns none leaves factors out.`);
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
    const [x, y] = [nth(a.path, depth), nth(b.path, depth)];
    if (x.levels !== y.levels)
      return true;
    if (x.index !== y.index)
      return false;
  }
  return true;
}
function someTogether(chosen2, rest) {
  const [candidates2, ...others2] = rest;
  if (candidates2 === void 0)
    return true;
  return candidates2.some((candidate) => chosen2.every((other) => together(other, candidate)) && someTogether([...chosen2, candidate], others2));
}
var BOUND_KEYS = /* @__PURE__ */ new Set(["gt", "gte", "lt", "lte"]);
function clauseRefusal(factor, clause) {
  if (!isObject(clause))
    return `gives ${label(clause)}; a clause is a list of values or a bound`;
  if (isList(clause)) {
    if (clause.length === 0)
      return "gives an empty list";
    if (isRange(factor) && isContinuous(factor))
      return "lists values of a continuous range, which holds no list of values; give a bound";
    for (const value of clause)
      if (isRange(factor) ? !inRange(factor, value) : !factor.some((level) => level.value === value))
        return `lists ${label(value)}, which is not a value of the factor`;
    return void 0;
  }
  if (!isRange(factor))
    return "gives a bound, which only a range takes; list its levels";
  const bounds = Object.entries(clause);
  if (bounds.length === 0)
    return "gives a bound with no bound in it";
  for (const [key, bound] of bounds)
    if (!BOUND_KEYS.has(key) || !Number.isFinite(bound))
      return `gives the bound ${key} ${label(bound)}; a bound is gt, gte, lt or lte with a finite number`;
  if (!satisfiable(factor, clause))
    return `gives the bound ${JSON.stringify(clause)}, which no value of the range from ${factor.low} to ${factor.high} satisfies`;
  return void 0;
}
var aboveLowerBounds = (bound, value) => (bound.gt === void 0 || value > bound.gt) && (bound.gte === void 0 || value >= bound.gte);
var belowUpperBounds = (bound, value) => (bound.lt === void 0 || value < bound.lt) && (bound.lte === void 0 || value <= bound.lte);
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
  if (!isObject(ban))
    throw new SearchSpaceError(`A ban is ${label(ban)}; a ban is an object with when and source.`);
  if (!isObject(ban.when))
    throw new SearchSpaceError(`The ban at position ${position} has the when ${label(ban.when)}; when is an object of clauses.`);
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
    const refusals = declared.map(({ factor }) => clauseRefusal(factor, clause));
    const fitting = declared.filter((_, index) => refusals[index] === void 0);
    if (fitting.length === 0)
      throw refuse(`on the factor "${name}" ${nth(refusals, 0)}`);
    return fitting.map((declaration) => ({ declaration, clause }));
  });
  const clauseOn = new Map(choices.flat().map(({ declaration, clause }) => [declaration.factor, clause]));
  const reachable = ({ path }) => path.every(({ levels, index }) => {
    const clause = clauseOn.get(levels);
    return clause === void 0 || !isList(clause) || clause.includes(nth(levels, index).value);
  });
  if (!someTogether([], choices.map((fitting) => fitting.map(({ declaration }) => declaration).filter((declaration) => reachable(declaration)))))
    throw refuse(`names ${quoted(clauses.map(([name]) => name))}, which never appear together in one configuration`);
}
var canonicalValue = (factor, value) => isRange(factor) && !isContinuous(factor) && typeof value === "number" ? new Steps(factor).nearest(value) : value;
function clauseMatches(factor, clause, value) {
  if (isList(clause)) {
    return clause.some((item) => canonicalValue(factor, item) === canonicalValue(factor, value));
  }
  const canonical = canonicalValue(factor, value);
  return typeof canonical === "number" && aboveLowerBounds(clause, canonical) && belowUpperBounds(clause, canonical);
}
function clauseHolds(factor, clause, value) {
  return clause !== void 0 && clauseMatches(factor, clause, value) && clauseRefusal(factor, clause) === void 0;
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
    return `${label(values)} is not an object of factor values`;
  const entries = new Map(Object.entries(values));
  const factors = /* @__PURE__ */ new Map();
  chosen(space.factors, entries, factors);
  for (const [name, factor] of factors) {
    if (!entries.has(name))
      return `the factor "${name}" has no value`;
    const value = entries.get(name);
    if (isRange(factor) && !inRange(factor, value))
      return `${label(value)} is not a value of the range of the factor "${name}"`;
    if (!isRange(factor) && !factor.some((level) => level.value === value))
      return `${label(value)} is not a level of the factor "${name}"`;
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
function deepFreeze(value) {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value))
      deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
var SearchSpace = class {
  /** The declaration, read-only; a change to the object passed in does not change the space. */
  factors;
  /** The forbidden combinations, read-only (ADR 0008). */
  bans;
  /** How many configurations the space holds, computed from the declaration without listing them. */
  size;
  constructor(factors, options) {
    if (!isObject(factors) || Object.keys(factors).length === 0)
      throw new SearchSpaceError("A search space is declared as an object of at least one factor.");
    const compiled = compile(factors, /* @__PURE__ */ new Set());
    if (options !== void 0) {
      if (!isObject(options))
        throw new SearchSpaceError(`The options are ${label(options)}; options are an object with bans.`);
      if (!Array.isArray(options.bans))
        throw new SearchSpaceError(`The bans are ${label(options.bans)}; bans are a list.`);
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
    if (compiled.kind === "continuous") {
      this.size = { kind: "infinite" };
      trees.set(this, compiled);
      return;
    }
    const size = {
      kind: this.bans.length === 0 ? "exact" : "atMost",
      count: compiled.size
    };
    this.size = size;
    trees.set(this, { kind: "finite", factors: compiled.nodes, size });
  }
  /** Whether `values` choose a legal value of each factor that exists under the chosen levels, nothing else, and match no ban. */
  contains(values) {
    return whyRefused(this, values) === void 0;
  }
  /** The configuration of `values`, such as a stored configuration to run again; a value on a step within float error takes the step's value. */
  configuration(values) {
    const refusal = whyRefused(this, values);
    if (refusal !== void 0)
      throw new SearchSpaceError(`The values ${JSON.stringify(values)} are not a configuration of this space: ${refusal}.`);
    const factors = /* @__PURE__ */ new Map();
    chosen(this.factors, new Map(Object.entries(values)), factors);
    const canonical = { ...values };
    for (const [name, value] of Object.entries(values)) {
      const factor = factors.get(name);
      if (factor !== void 0)
        Object.assign(canonical, { [name]: canonicalValue(factor, value) });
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
var present = (cell) => ["string", "number", "boolean"].includes(typeof cell);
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
        const value = clause[operator];
        if (value !== void 0)
          clauses.push({ operator, left, value });
      }
    }
    constraints.push({
      operator: "not",
      condition: { operator: "and", conditions: clauses }
    });
  }
  const rows2 = h(factors, {
    strength,
    constraints,
    ...salt === void 0 ? {} : { salt }
  });
  return rows2.map((row) => {
    if (!(row instanceof Object))
      throw new TypeError(`covertable gave the row ${String(row)}, not an object.`);
    const cells = new Map(Object.entries(row));
    const named2 = {};
    for (const column of columns) {
      const value = cells.get(key(column.name));
      if (present(value))
        named2[column.name] = value;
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
    for (const [index, value] of domain(node).entries()) {
      const owns = node.kind === "levels" && nth(node.levels, index).factors.length > 0;
      if (seen.has(value) && (owns || owning.has(value)))
        return false;
      seen.add(value);
      if (owns)
        owning.add(value);
    }
  return true;
}
function flatten(factors) {
  const columns = [];
  const names = [];
  const add = (name, column, children) => {
    names.push(name);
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
  return { columns, names };
}
function coveringArray(space, options) {
  const { columns, names } = flatten(compiledTree(space).factors);
  const columnsOf = Map.groupBy(names.map((name, index) => ({ name, column: String(index) })), (entry) => entry.name);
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
    for (const [column, value] of Object.entries(row))
      values[nth(names, Number(column))] = value;
    if (space.contains(values))
      return space.configuration(values);
    throw new Error(`covertable gave a row this space does not contain: ${String(whyRefused(space, values))}.`);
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
          values: factor.map(({ value }) => value)
        }
      ]
    ];
    result = result.flatMap((prefix) => alternatives.map((alternative) => [...prefix, ...alternative]));
  }
  return result;
}

// node_modules/@zukhruf/search-space/dist/designs/full-factorial.js
var fullFactorial = (counts) => counts.reduce((rows2, count2) => rows2.flatMap((row) => Array.from({ length: count2 }, (_, level) => [...row, level])), [[]]);

// node_modules/@zukhruf/search-space/dist/designs/gsd.js
var ReductionTooLargeError = class extends Error {
  name = "ReductionTooLargeError";
  constructor() {
    super("reduction too large compared to factor levels");
  }
};
function gsd(levels, reduction, n = 1) {
  for (const count2 of levels)
    if (!Number.isInteger(count2))
      throw new RangeError(`levels holds whole numbers, not ${count2} (in [${levels.join(", ")}]).`);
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
    const sets = levels.map((count2, factor) => partitionLevels(count2, parts, row[factor] ?? 0));
    if (sets.some((set) => set.length === 0))
      continue;
    for (const combination of product(sets))
      design.push(combination.map((level) => level - 1));
  }
  return design;
}
function product(sets) {
  return sets.reduce((combinations, set) => combinations.flatMap((prefix) => set.map((value) => [...prefix, value])), [[]]);
}
function partitionLevels(count2, parts, partition) {
  const part = [];
  for (let level = 0; level < count2; level++) {
    const index = partition + 1 + level * parts;
    if (index <= count2)
      part.push(index);
  }
  return part;
}

// node_modules/@zukhruf/search-space/dist/designs/fractional.js
function subsetRows(counts, reduction) {
  const gridSize = counts.reduce((product2, count2) => product2 * count2, 1);
  if (counts.length < 2 || gridSize < reduction)
    return fullFactorial(counts);
  try {
    return nth(gsd(counts, reduction), 0);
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
        values[slot.name] = slot.kind === "fixed" ? slot.value : nth(nth(free, column), nth(row, column++));
      return space.contains(values) ? [space.configuration(values)] : [];
    });
  });
}

// node_modules/@zukhruf/search-space/dist/designs/grid.js
function decode(factors, index, into) {
  const digits = new Array(factors.length);
  let rest = index;
  for (let position = factors.length - 1; position >= 0; position--) {
    const radix = Number(nth(factors, position).size);
    digits[position] = rest % radix;
    rest = Math.floor(rest / radix);
  }
  factors.forEach((factor, position) => {
    let digit = nth(digits, position);
    if (factor.kind === "steps") {
      into[factor.name] = factor.valueAt(digit);
      return;
    }
    for (const level of factor.levels) {
      const size = Number(level.size);
      if (digit < size) {
        into[factor.name] = level.value;
        decode(level.factors, digit, into);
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
    decode(factors, index, values);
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
        throw new RangeError(`The index ${index} is a hole in the grid: ${String(whyRefused(space, values))}.`);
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

// node_modules/@zukhruf/search-space/dist/designs/neighbourhood.js
function settle(factors, from, changed, into) {
  for (const [name, factor] of Object.entries(factors)) {
    const value = from?.has(name) ? from.get(name) : isRange(factor) ? factor.low : factor[0].value;
    into[name] = value;
    if (isRange(factor))
      continue;
    const level = factor.find((candidate) => candidate.value === value);
    if (level?.factors)
      settle(level.factors, name === changed ? void 0 : from, changed, into);
  }
}
function others(name, factor, value) {
  if (!isRange(factor))
    return factor.filter((level) => level.value !== value).map((level) => level.value);
  if (isContinuous(factor))
    throw new SearchSpaceError(`The factor "${name}" is a continuous range, which has no next step; give it a step to change it in a neighbourhood.`);
  const steps = new Steps(factor);
  const step = steps.index(Number(value));
  return [step - 1, step + 1].filter((other) => other >= 0 && BigInt(other) < steps.size).map((other) => steps.valueAt(other));
}
function neighbourhood(space, configuration) {
  const centre2 = new Map(Object.entries(space.configuration(configuration.values).values));
  const factors = /* @__PURE__ */ new Map();
  chosen(space.factors, centre2, factors);
  const changes = [...factors].map(([name, factor]) => [name, others(name, factor, centre2.get(name))]);
  const result = [];
  for (const [name, alternatives] of changes)
    for (const value of alternatives) {
      const values = {};
      settle(space.factors, new Map(centre2).set(name, value), name, values);
      if (space.contains(values))
        result.push(space.configuration(values));
    }
  return result;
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
      for (const corner of corners(2))
        points.push(centre(k).with(first, nth(corner, 0)).with(second, nth(corner, 1)));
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
    for (const point of DESIGNS[options.design](ranges.length)) {
      const values = {};
      let range = 0;
      for (const slot of combination)
        values[slot.name] = slot.kind === "fixed" ? slot.value : natural(slot.range, nth(point, range++));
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
var count = (value) => value.toLocaleString("en-US");
function drawLog(range, random) {
  const [low, high] = range.type === "int" ? [range.low - 0.5, range.high + 0.5] : [range.low, range.high];
  const unit = nth(random.random(1), 0);
  const drawn = Math.exp(Math.log(low) + unit * (Math.log(high) - Math.log(low)));
  const value = range.type === "int" ? Math.round(drawn) : drawn;
  return Math.min(range.high, Math.max(range.low, value));
}
function drawRange(range, random) {
  if ("log" in range)
    return drawLog(range, random);
  if (!isContinuous(range)) {
    const steps = new Steps(range);
    return steps.valueAt(nth(random.integers(0, Number(steps.size), 1), 0));
  }
  const unit = nth(random.random(1), 0);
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
    const level = nth(levels, nth(random.integers(0, levels.length, 1), 0));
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
  const order = random.permutation(rest.length).slice(0, n - chosen2.size);
  return [...chosen2.values(), ...order.map((index) => nth(rest, index))];
}

// node_modules/@zukhruf/search-space/dist/designs/runs.js
var wholeAtLeastOne = (name, value) => {
  if (!Number.isInteger(value) || value < 1)
    throw new RangeError(`${name} is a whole number of at least 1, not ${value}.`);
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
      const standardOrders = randomize === false ? configurations.map((_, index) => index) : randomize.permutation(configurations.length);
      for (const standardOrder of standardOrders)
        for (let repeat = 0; repeat < repeats; repeat++)
          list.push({
            configuration: nth(configurations, standardOrder),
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
var RESTARTS = 100;
var DESIGNS2 = 100;
var PAIRS = 5e7;
var STARTS = 5;
var EXCHANGES = 100;
var GAIN = 1e-6;
var CANDIDATES = 4096;
var WALK = 2 ** 16;
var outside = (length, index) => new RangeError(`The index ${index} is outside ${length} entries.`);
function int32(entries, index) {
  const entry = entries[index];
  if (entry === void 0)
    throw outside(entries.length, index);
  return entry;
}
function bigint(entries, index) {
  const entry = entries[index];
  if (entry === void 0)
    throw outside(entries.length, index);
  return entry;
}
function float64(entries, index) {
  const entry = entries[index];
  if (entry === void 0)
    throw outside(entries.length, index);
  return entry;
}
var gcd = (a, b) => b === 0 ? a : gcd(b, a % b);
var lcm = (a, b) => a / gcd(a, b) * b;
var roundUp = (value, step) => Math.ceil(value / step) * step;
var matched = (bans, levels) => bans.some((clauses) => clauses.every(({ place, holds }) => holds[nth(levels, place)]));
var Echelon = class {
  #rows = [];
  #pivots = [];
  get rank() {
    return this.#rows.length;
  }
  // Whether `row` raised the rank: it is outside the span of the rows added before it.
  add(row) {
    let reduced = row.map(BigInt);
    for (const [index, kept] of this.#rows.entries()) {
      const pivot2 = nth(this.#pivots, index);
      const factor = nth(reduced, pivot2);
      if (factor === 0n)
        continue;
      const head = nth(kept, pivot2);
      reduced = reduced.map((entry, at) => entry * head - factor * nth(kept, at));
    }
    const pivot = reduced.findIndex((entry) => entry !== 0n);
    if (pivot === -1)
      return false;
    const divisor = reduced.reduce((common, entry) => gcdBig(common, entry < 0n ? -entry : entry), 0n);
    this.#rows.push(reduced.map((entry) => entry / divisor));
    this.#pivots.push(pivot);
    return true;
  }
};
var gcdBig = (a, b) => b === 0n ? a : gcdBig(b, a % b);
function* walk(counts, ends, budget, step = 1, fixed) {
  const before = counts.map((count2, place2) => place2 === fixed?.[0] ? fixed[1] - step : step === 1 ? -1 : count2);
  const after = counts.map((count2, place2) => place2 === fixed?.[0] ? fixed[1] + step : step === 1 ? count2 : -1);
  const levels = [...before];
  const last = counts.length - 1;
  let place = 0;
  while (place >= 0) {
    const level = nth(levels, place) + step;
    levels[place] = level;
    if (level === after[place]) {
      levels[place] = nth(before, place);
      place--;
    } else if (++budget.placed > WALK) {
      budget.cut = true;
      return;
    } else if (!matched(nth(ends, place), levels)) {
      if (place < last)
        place++;
      else
        yield [...levels];
    }
  }
}
var Component = class {
  columns;
  counts;
  bans;
  // The sum-coded main-effect parameters of the component: its intercept and Σ(L − 1).
  parameters;
  // The allowed rows, in the order walked, that raised the rank of the rows walked before them.
  basis = [];
  // ends[place]: the bans whose last column is at that place.
  #ends;
  #echelon = new Echelon();
  #budget = { placed: 0, cut: false };
  constructor(columns, counts, bans) {
    this.columns = columns;
    this.counts = columns.map((column) => nth(counts, column));
    this.bans = bans;
    this.parameters = minimumRuns(this.counts);
    const ends = columns.map(() => []);
    for (const { clauses } of bans)
      nth(ends, columns.indexOf(nth(clauses, clauses.length - 1).column)).push(clauses.map(({ column, holds }) => ({
        place: columns.indexOf(column),
        holds
      })));
    this.#ends = ends;
  }
  get rank() {
    return this.#echelon.rank;
  }
  // Whether the walks stopped at WALK levels placed.
  get cut() {
    return this.#budget.cut;
  }
  // Walks until the rows walked reach the rank of the parameters, the grid ends or the walks are cut.
  estimate() {
    for (const step of [1, -1])
      for (const [place, count2] of this.counts.entries())
        for (let level = 0; level < count2; level++) {
          if (this.rank === this.parameters)
            return;
          const first = walk(this.counts, this.#ends, this.#budget, step, [
            place,
            level
          ]).next();
          if (!first.done)
            this.#add(first.value);
        }
    for (const row of walk(this.counts, this.#ends, this.#budget)) {
      if (this.rank === this.parameters)
        return;
      this.#add(row);
    }
  }
  // Every allowed row, when there are at most `limit` and a walk of its own reaches the end of the grid.
  listed(limit) {
    const budget = { placed: 0, cut: false };
    const rows2 = [];
    for (const row of walk(this.counts, this.#ends, budget)) {
      if (rows2.length === limit)
        return void 0;
      rows2.push(row);
    }
    return budget.cut ? void 0 : rows2;
  }
  /**
   * Up to `count` allowed rows drawn with `random` by rejection, one column at a time: each level is
   * drawn among those that complete no ban with the levels before it, and a row with a column whose
   * every level completes a ban is drawn again, at most `count` times in all.
   */
  drawn(random, count2) {
    const rows2 = [];
    for (let rejected = 0; rows2.length < count2 && rejected < count2; ) {
      const levels = [];
      for (const [place, size] of this.counts.entries()) {
        const open = Array.from({ length: size }, (_, level) => level).filter((level) => !matched(nth(this.#ends, place), [...levels, level]));
        if (open.length === 0)
          break;
        levels.push(nth(open, nth(random.integers(0, open.length, 1), 0)));
      }
      if (levels.length === this.counts.length)
        rows2.push(levels);
      else
        rejected++;
    }
    return rows2;
  }
  // The factors of the component whose main effects the rows walked leave inestimable: those whose
  // columns, left out, lower the rank by less than their L − 1 parameters.
  inestimable() {
    const rows2 = this.basis.map((levels) => coded(levels, this.counts));
    let first = 1;
    return this.columns.filter((_, place) => {
      const width = nth(this.counts, place) - 1;
      const without = new Echelon();
      for (const row of rows2)
        without.add(row.toSpliced(first, width));
      first += width;
      return this.rank - without.rank < width;
    });
  }
  #add(row) {
    if (this.#echelon.add(coded(row, this.counts)))
      this.basis.push(row);
  }
};
function runSize(counts) {
  const effects = minimumRuns(counts);
  let orthogonal = 1;
  for (const [index, first] of counts.entries())
    for (const second of counts.slice(index + 1))
      orthogonal = lcm(orthogonal, first * second);
  const size = roundUp(effects, orthogonal);
  return size <= 2 * effects ? size : roundUp(effects, balancedStep(counts));
}
var minimumRuns = (counts) => counts.reduce((sum, count2) => sum + count2 - 1, 1);
var balancedStep = (counts) => counts.reduce(lcm, 1);
function lowerBound(n, counts) {
  const sum = counts.reduce((total, count2) => total + n / count2, 0);
  const squares = counts.reduce((total, count2) => total + (count2 - 1) * (n / count2) ** 2, 0);
  return (sum * sum + squares - n * counts.length ** 2) / 2;
}
function coded(levels, counts) {
  const row = [1];
  for (const [index, count2] of counts.entries())
    for (let level = 0; level < count2 - 1; level++)
      row.push(levels[index] === level ? 1 : levels[index] === count2 - 1 ? -1 : 0);
  return row;
}
function rank(matrix) {
  const width = matrix[0]?.length ?? 0;
  let found = 0;
  let previous = 1n;
  for (let column = 0; column < width && found < matrix.length; column++) {
    let row = found;
    while (row < matrix.length && nth(matrix, row)[column] === 0n)
      row++;
    if (row === matrix.length)
      continue;
    [matrix[found], matrix[row]] = [nth(matrix, row), nth(matrix, found)];
    const top = nth(matrix, found);
    const head = bigint(top, column);
    for (let below = found + 1; below < matrix.length; below++) {
      const current = nth(matrix, below);
      const factor = bigint(current, column);
      for (let other = column + 1; other < width; other++)
        current[other] = (head * bigint(current, other) - factor * bigint(top, other)) / previous;
      current[column] = 0n;
    }
    previous = head;
    found++;
  }
  return found;
}
function fullRank(columns, counts) {
  const n = nth(columns, 0).length;
  const width = minimumRuns(counts);
  if (width > n)
    return false;
  const matrix = Array.from({ length: n }, (_, row) => {
    const levels = [];
    for (const column of columns)
      levels.push(int32(column, row));
    return coded(levels, counts).map(BigInt);
  });
  return rank(matrix) === width;
}
function search(n, counts, bans, random, work) {
  const matches = new Int32Array(n * n);
  const columns = [];
  for (const [placed, levels] of counts.entries()) {
    const placing = counts.slice(0, placed + 1);
    const bound = lowerBound(n, placing);
    const banned = new Int32Array(n * levels);
    for (const { clauses } of bans) {
      const last = nth(clauses, clauses.length - 1);
      if (last.column !== placed)
        continue;
      for (let row = 0; row < n; row++)
        if (clauses.every(({ column: column2, holds }) => column2 === placed || holds[int32(nth(columns, column2), row)])) {
          for (const [level, holds] of last.holds.entries())
            if (holds)
              banned[row * levels + level] = 1;
        }
    }
    const acceptable = (column2) => column2.every((level, row) => banned[row * levels + level] === 0) && fullRank([...columns, column2], placing);
    const per = n / levels;
    const fixed = placed === 0 ? Int32Array.from({ length: n }, (_, row) => Math.floor(row / per)) : placed === 1 ? Int32Array.from({ length: n }, (_, row) => row % levels) : void 0;
    const column = fixed !== void 0 && acceptable(fixed) ? fixed : bestColumn(n, levels, placed, matches, banned, bound, random, acceptable, work);
    if (column === void 0)
      return void 0;
    columns.push(column);
    for (let row = 0; row < n; row++)
      for (let other = 0; other < n; other++)
        if (column[row] === column[other]) {
          const pair = row * n + other;
          matches[pair] = int32(matches, pair) + 1;
        }
  }
  let j2 = 0;
  for (let row = 0; row < n; row++)
    for (let other = row + 1; other < n; other++)
      j2 += int32(matches, row * n + other) ** 2;
  return { columns, j2 };
}
var holdsOrthogonal = (n, counts) => counts.every((first, index) => counts.slice(index + 1).every((second) => n % (first * second) === 0));
function best(n, counts, bans, random) {
  const bound = lowerBound(n, counts);
  const work = { pairs: 0 };
  const designs = holdsOrthogonal(n, counts) ? DESIGNS2 : 1;
  let kept = search(n, counts, bans, random, work);
  for (let design = 1; kept !== void 0 && kept.j2 > bound && design < designs && work.pairs < PAIRS; design++) {
    const next = search(n, counts, bans, random, work);
    if (next !== void 0 && next.j2 < kept.j2)
      kept = next;
  }
  return kept?.columns;
}
function bestColumn(n, levels, placed, matches, banned, bound, random, acceptable, work) {
  let best2;
  for (let restart = 0; restart < RESTARTS; restart++) {
    const column = Int32Array.from(random.permutation(n), (row) => row % levels);
    const j2 = interchange(n, levels, placed, matches, banned, bound, column, work);
    if (j2 === void 0)
      continue;
    if ((best2 === void 0 || j2 < best2.j2) && acceptable(column))
      best2 = { column, j2 };
    if (best2 !== void 0 && best2.j2 <= bound)
      break;
  }
  return best2?.column;
}
function interchange(n, levels, placed, matches, banned, bound, column, work) {
  const sums = new Int32Array(n * levels);
  let j2 = 0;
  let badness = 0;
  work.pairs += n * (n - 1) / 2;
  for (let row = 0; row < n; row++) {
    const own = int32(column, row);
    badness += int32(banned, row * levels + own);
    for (let other = 0; other < n; other++) {
      const level = int32(column, other);
      const matched2 = int32(matches, row * n + other);
      const held = row * levels + level;
      sums[held] = int32(sums, held) + matched2;
      if (other > row) {
        const delta = matched2 + (own === level ? 1 : 0);
        j2 += delta * delta;
      }
    }
  }
  while (badness > 0 || j2 > bound) {
    work.pairs += n * (n - 1) / 2;
    let [first, second, fewer, lower] = [-1, -1, 0, 0];
    for (let a = 0; a < n; a++) {
      const x2 = int32(column, a);
      const [bannedNow, sumNow] = [
        int32(banned, a * levels + x2),
        int32(sums, a * levels + x2)
      ];
      for (let b = a + 1; b < n; b++) {
        const y2 = int32(column, b);
        if (x2 === y2)
          continue;
        const banRelief = bannedNow + int32(banned, b * levels + y2) - int32(banned, a * levels + y2) - int32(banned, b * levels + x2);
        const relief = 2 * (sumNow - int32(sums, b * levels + x2) - int32(sums, a * levels + y2) + int32(sums, b * levels + y2) + 2 * int32(matches, a * n + b) - 2 * placed);
        if (banRelief > fewer || banRelief === fewer && relief > lower)
          [first, second, fewer, lower] = [a, b, banRelief, relief];
      }
    }
    if (first === -1)
      break;
    const [x, y] = [int32(column, first), int32(column, second)];
    for (let row = 0; row < n; row++) {
      const shift = int32(matches, row * n + second) - int32(matches, row * n + first);
      const [held, freed] = [row * levels + x, row * levels + y];
      sums[held] = int32(sums, held) + shift;
      sums[freed] = int32(sums, freed) - shift;
    }
    [column[first], column[second]] = [y, x];
    badness -= fewer;
    j2 -= lower;
  }
  return badness === 0 ? j2 : void 0;
}
function components(counts, bans) {
  const parent = counts.map((_, column) => column);
  const root = (column) => {
    let top = column;
    while (parent[top] !== top)
      top = nth(parent, top);
    return top;
  };
  for (const { clauses } of bans)
    for (const { column } of clauses)
      parent[root(column)] = root(nth(clauses, 0).column);
  const groups = Map.groupBy(counts.keys(), root);
  return [...groups.values()].map((columns) => new Component(columns, counts, bans.filter((ban) => columns.includes(nth(ban.clauses, 0).column))));
}
var named = (indices, names) => indices.toSorted((a, b) => a - b).map((index) => `"${nth(names, index)}"`).join(", ");
var banList = (bans) => bans.map(({ source }) => `"${source}"`).join(", ");
function checkEstimable(parts, counts, order, names) {
  const short = parts.filter((part) => part.rank < part.parameters);
  if (short.length === 0)
    return;
  const columns = new Set(short.flatMap((part) => part.inestimable()));
  const touching = short.flatMap((part) => part.bans.filter((ban) => ban.clauses.some(({ column }) => columns.has(column))));
  const bans = `${touching.length === 1 ? "The ban" : "The bans"} ${banList(touching)} ${touching.length === 1 ? "leaves" : "leave"}`;
  const factors = named([...columns].map((column) => nth(order, column)), names);
  const found = parts.reduce((sum, part) => sum + part.rank - 1, 1);
  throw new SearchSpaceError(`${bans} the main effects of ${factors} inestimable: only ${found} of the ${minimumRuns(counts)} parameters can be estimated on the rows they allow, at any run size.`);
}
function candidates(counts, parts, random) {
  const row = (choice) => {
    const levels = new Array(counts.length);
    for (const [index, part] of parts.entries())
      for (const [place, column] of part.columns.entries())
        levels[column] = nth(nth(choice, index), place);
    return levels;
  };
  const lists = parts.map((part) => part.listed(CANDIDATES));
  const sizes = lists.map((list) => list?.length ?? Infinity);
  if (sizes.reduce((product2, size) => product2 * size, 1) <= CANDIDATES)
    return fullFactorial(sizes).map((choice) => row(choice.map((index, part) => nth(nth(lists, part), index))));
  const base = parts.map((part) => nth(part.basis, 0));
  const changed = parts.flatMap((part, index) => part.basis.slice(1).map((other) => row(base.with(index, other))));
  const draws = parts.map((part, index) => {
    const list = lists[index];
    return list === void 0 ? part.drawn(random, CANDIDATES) : random.integers(0, list.length, CANDIDATES).map((at) => nth(list, at));
  });
  const drawn = Array.from({ length: Math.min(...draws.map((draw2) => draw2.length)) }, (_, draw2) => row(draws.map((rows2) => nth(rows2, draw2))));
  return [row(base), ...changed, ...drawn];
}
function inverted(matrix, width) {
  const span = 2 * width;
  const rows2 = new Float64Array(width * span);
  for (let row = 0; row < width; row++) {
    rows2.set(matrix.subarray(row * width, (row + 1) * width), row * span);
    rows2[row * span + width + row] = 1;
  }
  let logDeterminant = 0;
  for (let column = 0; column < width; column++) {
    let pivot = column;
    for (let row = column + 1; row < width; row++)
      if (Math.abs(float64(rows2, row * span + column)) > Math.abs(float64(rows2, pivot * span + column)))
        pivot = row;
    if (pivot !== column)
      for (let index = 0; index < span; index++)
        [rows2[column * span + index], rows2[pivot * span + index]] = [
          float64(rows2, pivot * span + index),
          float64(rows2, column * span + index)
        ];
    const head = float64(rows2, column * span + column);
    logDeterminant += Math.log(Math.abs(head));
    for (let index = 0; index < span; index++)
      rows2[column * span + index] = float64(rows2, column * span + index) / head;
    for (let row = 0; row < width; row++) {
      const factor = float64(rows2, row * span + column);
      if (row === column || factor === 0)
        continue;
      for (let index = 0; index < span; index++)
        rows2[row * span + index] = float64(rows2, row * span + index) - factor * float64(rows2, column * span + index);
    }
  }
  const inverse = new Float64Array(width * width);
  for (let row = 0; row < width; row++)
    inverse.set(rows2.subarray(row * span + width, (row + 1) * span), row * width);
  return { inverse, logDeterminant };
}
function information(x, design) {
  const { values, width } = x;
  const sums = new Float64Array(width * width);
  for (const index of design)
    for (let a = 0; a < width; a++) {
      const entry = float64(values, index * width + a);
      if (entry !== 0)
        for (let b = 0; b < width; b++)
          sums[a * width + b] = float64(sums, a * width + b) + entry * float64(values, index * width + b);
    }
  return sums;
}
function start(x, n, random) {
  const { count: count2, width } = x;
  const residual = Float64Array.from(x.values);
  const unit = new Float64Array(width);
  const design = [];
  let next = nth(random.integers(0, count2, 1), 0);
  while (design.length < width) {
    design.push(next);
    let norm = 0;
    for (let a = 0; a < width; a++)
      norm += float64(residual, next * width + a) ** 2;
    for (let a = 0; a < width; a++)
      unit[a] = float64(residual, next * width + a) / Math.sqrt(norm);
    let longest = -1;
    for (let row = 0; row < count2; row++) {
      let along = 0;
      for (let a = 0; a < width; a++)
        along += float64(unit, a) * float64(residual, row * width + a);
      let length = 0;
      for (let a = 0; a < width; a++) {
        const left = float64(residual, row * width + a) - along * float64(unit, a);
        residual[row * width + a] = left;
        length += left ** 2;
      }
      if (length > longest)
        [next, longest] = [row, length];
    }
  }
  return [...design, ...random.integers(0, count2, n - width)];
}
function exchange(x, design) {
  const { values, count: count2, width } = x;
  const toward = new Float64Array(count2 * width);
  const spread = new Float64Array(count2);
  for (let round = 0; round < EXCHANGES; round++) {
    const { inverse } = inverted(information(x, design), width);
    spread.fill(0);
    for (let row = 0; row < count2; row++)
      for (let a = 0; a < width; a++) {
        let sum = 0;
        for (let b = 0; b < width; b++)
          sum += float64(inverse, a * width + b) * float64(values, row * width + b);
        toward[row * width + a] = sum;
        spread[row] = float64(spread, row) + sum * float64(values, row * width + a);
      }
    let [out, into, gain] = [-1, -1, 1 + GAIN];
    for (const [place, index] of design.entries()) {
      const own = float64(spread, index);
      for (let candidate = 0; candidate < count2; candidate++) {
        let cross = 0;
        for (let a = 0; a < width; a++)
          cross += float64(toward, index * width + a) * float64(values, candidate * width + a);
        const factor = (1 + float64(spread, candidate)) * (1 - own) + cross * cross;
        if (factor > gain)
          [out, into, gain] = [place, candidate, factor];
      }
    }
    if (out === -1)
      break;
    design[out] = into;
  }
  return {
    design,
    logDeterminant: inverted(information(x, design), width).logDeterminant
  };
}
function optimal(n, counts, rows2, random) {
  const width = minimumRuns(counts);
  const x = {
    values: Float64Array.from(rows2.flatMap((levels) => coded(levels, counts))),
    count: rows2.length,
    width
  };
  let kept = exchange(x, start(x, n, random));
  for (let attempt = 1; attempt < STARTS; attempt++) {
    const next = exchange(x, start(x, n, random));
    if (next.logDeterminant > kept.logDeterminant)
      kept = next;
  }
  return kept.design.map((index) => nth(rows2, index));
}
var screened = (slot) => slot.kind === "levels" ? slot.values : [slot.range.low, slot.range.high];
function screenBranch(space, branch, random, runs2) {
  const free = branch.flatMap((slot) => slot.kind === "fixed" ? [] : [{ name: slot.name, values: screened(slot) }]);
  const fixed = new Map(branch.flatMap((slot) => slot.kind === "fixed" ? [[slot.name, slot.value]] : []));
  const configuration = (row) => {
    const values = {};
    let column = 0;
    for (const slot of branch)
      values[slot.name] = slot.kind === "fixed" ? slot.value : nth(nth(free, column).values, nth(row, column++));
    return values;
  };
  const order = free.map((_, index) => index).sort((a, b) => nth(free, b).values.length - nth(free, a).values.length);
  const position = new Map(order.map((index, column) => [nth(free, index).name, column]));
  const counts = order.map((index) => nth(free, index).values.length);
  const declared = /* @__PURE__ */ new Map();
  chosen(space.factors, fixed, declared);
  const bans = [];
  const declaredBans = space.bans;
  for (const ban of declaredBans) {
    const clauses = [];
    let applies = true;
    const when = Object.entries(ban.when);
    for (const [name, clause] of when) {
      const factor = declared.get(name);
      const column = position.get(name);
      if (factor === void 0)
        applies = false;
      else if (column === void 0)
        applies = clauseHolds(factor, clause, fixed.get(name));
      else {
        const holds = nth(free, nth(order, column)).values.map((value) => clauseHolds(factor, clause, value));
        applies = holds.includes(true);
        clauses.push({ column, holds });
      }
      if (!applies)
        break;
    }
    if (!applies)
      continue;
    if (clauses.length === 0)
      return [];
    bans.push({
      source: ban.source,
      clauses: clauses.sort((a, b) => a.column - b.column)
    });
  }
  const parts = components(counts, bans);
  for (const part of parts)
    part.estimate();
  if (parts.some((part) => part.rank === 0 && !part.cut))
    return [];
  const tied = parts.find((part) => part.cut);
  if (tied !== void 0)
    throw new SearchSpaceError(`Too many factors are tied together by bans to check that their main effects can be estimated: the bans ${banList(tied.bans)} join ${named(tied.columns.map((column) => nth(order, column)), free.map((slot) => slot.name))}, and ${WALK.toLocaleString("en-US")} levels placed in a walk of their grid reached ${tied.rank} of their ${tied.parameters} parameters.`);
  checkEstimable(parts, counts, order, free.map((slot) => slot.name));
  return rows(counts, order, parts, bans, random, runs2 ?? runSize(counts)).flatMap((row) => {
    const levels = [];
    for (const [column, index] of order.entries())
      levels[index] = nth(row, column);
    const values = configuration(levels);
    return space.contains(values) ? [space.configuration(values)] : [];
  });
}
function rows(counts, order, parts, bans, random, n) {
  const columns = best(n, counts, bans, random);
  if (columns !== void 0)
    return Array.from({ length: n }, (_, row) => columns.map((column) => int32(column, row)));
  const declaration = order.map((_, index) => order.indexOf(index));
  return optimal(n, counts, candidates(counts, parts, random), random).sort((a, b) => {
    const column = declaration.find((other) => a[other] !== b[other]);
    return column === void 0 ? 0 : nth(a, column) - nth(b, column);
  });
}
function screening(space, options) {
  const { random, runs: runs2 } = options;
  const split2 = branches(space.factors, "owners");
  if (runs2 !== void 0) {
    if (split2.length > 1)
      throw new RangeError(`runs sets the run size of a flat space; this space has ${split2.length} branches, each with its own run size.`);
    const counts = nth(split2, 0).flatMap((slot) => slot.kind === "fixed" ? [] : [screened(slot).length]);
    const step = balancedStep(counts);
    const effects = minimumRuns(counts);
    if (!Number.isInteger(runs2) || runs2 % step !== 0 || runs2 < effects)
      throw new RangeError(`runs is a multiple of ${step}, the least common multiple of the level counts, and at least ${effects}, the main-effect parameters; not ${runs2}.`);
  }
  return split2.flatMap((branch) => screenBranch(space, branch, random, runs2));
}

export {
  nth,
  SearchSpaceError,
  quoted,
  SearchSpace,
  coveringArray,
  branches,
  fractional,
  grid,
  neighbourhood,
  responseSurface,
  sample,
  runs,
  screening
};
