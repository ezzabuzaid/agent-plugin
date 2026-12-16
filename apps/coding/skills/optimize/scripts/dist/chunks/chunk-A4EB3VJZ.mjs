import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// node_modules/@zukhruf/random/dist/seed/seed-sequence.js
var MASK32 = 0xffffffffn;
var POOL_SIZE = 4;
var INIT_A = 1135663077;
var MULT_A = 2468251765;
var INIT_B = 2337405405;
var MULT_B = 1492356589;
var MIX_MULT_L = 3389127133;
var MIX_MULT_R = 1232336661;
var SeedSequence = class _SeedSequence {
  #pool;
  constructor(seed) {
    this.#pool = _SeedSequence.#mixEntropy(_SeedSequence.#entropy(_SeedSequence.#seedValue(seed)));
  }
  // generate_state(nWords, dtype=np.uint32): nWords words from the pool, in
  // turn.
  generateState(nWords) {
    const state = new Uint32Array(nWords);
    let hashConst = INIT_B;
    for (let index = 0; index < nWords; index++) {
      let value = ((this.#pool[index % POOL_SIZE] ?? 0) ^ hashConst) >>> 0;
      hashConst = Math.imul(hashConst, MULT_B) >>> 0;
      value = Math.imul(value, hashConst) >>> 0;
      state[index] = (value ^ value >>> 16) >>> 0;
    }
    return state;
  }
  // A seed as NumPy reads it: an int of any size, from 0 up.
  static #seedValue(seed) {
    if (typeof seed === "number" && !Number.isInteger(seed))
      throw new TypeError(`SeedSequence expects int or sequence of ints for entropy not ${seed}`);
    const value = BigInt(seed);
    if (value < 0n)
      throw new RangeError("expected non-negative integer");
    return value;
  }
  // _coerce_to_uint32_array: the words of 32 bits of the seed, the low word
  // first; the seed 0 is one word.
  static #entropy(seed) {
    const words = [];
    let rest = seed;
    do {
      words.push(Number(rest & MASK32));
      rest >>= 32n;
    } while (rest > 0n);
    return words;
  }
  // mix_entropy: each word of the pool takes the hash of each other word,
  // then each word of the entropy past the pool.
  static #mixEntropy(entropy) {
    let hashConst = INIT_A;
    const hashmix = (value) => {
      let mixed = (value ^ hashConst) >>> 0;
      hashConst = Math.imul(hashConst, MULT_A) >>> 0;
      mixed = Math.imul(mixed, hashConst) >>> 0;
      return (mixed ^ mixed >>> 16) >>> 0;
    };
    const mix = (x, y) => {
      const result = Math.imul(MIX_MULT_L, x) - Math.imul(MIX_MULT_R, y) >>> 0;
      return (result ^ result >>> 16) >>> 0;
    };
    const pool = Array.from({ length: POOL_SIZE }, (_, index) => hashmix(entropy[index] ?? 0));
    for (let source = 0; source < POOL_SIZE; source++)
      for (let target = 0; target < POOL_SIZE; target++)
        if (source !== target)
          pool[target] = mix(pool[target] ?? 0, hashmix(pool[source] ?? 0));
    for (let source = POOL_SIZE; source < entropy.length; source++)
      for (let target = 0; target < POOL_SIZE; target++)
        pool[target] = mix(pool[target] ?? 0, hashmix(entropy[source] ?? 0));
    return pool;
  }
};

// node_modules/@zukhruf/random/dist/bit-generator/pcg64.js
var MASK322 = 0xffffffffn;
var MASK64 = (1n << 64n) - 1n;
var MASK128 = (1n << 128n) - 1n;
var MULTIPLIER = 0x2360ed051fc65da44385df649fccf645n;
var PCG64 = class {
  #state = 0n;
  #increment;
  // The high half of the last 64-bit output, which the next 32-bit call
  // takes, as NumPy keeps it in the bit generator.
  #halves = [];
  constructor(seed) {
    const sequence = seed instanceof SeedSequence ? seed : new SeedSequence(seed);
    const words = sequence.generateState(8);
    const [s0, s1, i0, i1] = [0, 2, 4, 6].map((index) => BigInt(words[index + 1] ?? 0) << 32n | BigInt(words[index] ?? 0));
    this.#increment = (((i0 ?? 0n) << 64n | (i1 ?? 0n)) << 1n | 1n) & MASK128;
    this.#step();
    this.#state = this.#state + ((s0 ?? 0n) << 64n | (s1 ?? 0n)) & MASK128;
    this.#step();
  }
  nextUint32() {
    const half = this.#halves.pop();
    if (half !== void 0)
      return half;
    const next = this.#next64();
    this.#halves.push(Number(next >> 32n));
    return Number(next & MASK322);
  }
  // pcg64_next64: a new 64-bit output. It does not take the buffered half, so
  // the next 32-bit call still takes it.
  nextUint64() {
    return this.#next64();
  }
  // pcg64_double: uint64_to_double of a new 64-bit output. It does not take
  // the buffered half, so the next 32-bit call still takes it.
  nextDouble() {
    return Number(this.#next64() >> 11n) * 2 ** -53;
  }
  #next64() {
    this.#step();
    const high = this.#state >> 64n;
    const value = high ^ this.#state & MASK64;
    const rotation = high >> 58n;
    return (value >> rotation | value << (64n - rotation & 63n)) & MASK64;
  }
  #step() {
    this.#state = this.#state * MULTIPLIER + this.#increment & MASK128;
  }
};

// node_modules/@zukhruf/random/dist/generator/bounded-lemire.js
var MASK323 = 0xffffffffn;
var MASK642 = 0xffffffffffffffffn;
function boundedLemire32(bits, range) {
  const exclusive = BigInt(range) + 1n;
  let m = BigInt(bits.nextUint32()) * exclusive;
  let leftover = m & MASK323;
  if (leftover < exclusive) {
    const threshold = (MASK323 - BigInt(range)) % exclusive;
    while (leftover < threshold) {
      m = BigInt(bits.nextUint32()) * exclusive;
      leftover = m & MASK323;
    }
  }
  return Number(m >> 32n);
}
function boundedLemire64(bits, range) {
  const exclusive = BigInt(range) + 1n;
  let m = bits.nextUint64() * exclusive;
  let leftover = m & MASK642;
  if (leftover < exclusive) {
    const threshold = (MASK642 - BigInt(range)) % exclusive;
    while (leftover < threshold) {
      m = bits.nextUint64() * exclusive;
      leftover = m & MASK642;
    }
  }
  return Number(m >> 64n);
}

// node_modules/@zukhruf/random/dist/generator/random-interval.js
function randomInterval(bits, max) {
  if (max === 0)
    return 0;
  const mask = max >= 2147483648 ? 4294967295 : 2 ** (32 - Math.clz32(max)) - 1;
  let value = (bits.nextUint32() & mask) >>> 0;
  while (value > max)
    value = (bits.nextUint32() & mask) >>> 0;
  return value;
}

// node_modules/@zukhruf/random/dist/generator/generator.js
var Generator = class {
  #bits;
  constructor(bitGenerator) {
    this.#bits = bitGenerator;
  }
  // integers(low, high, size): size integers in [low, high), for a range
  // high - low from 1 to 2^53, the largest range whose integers a number
  // holds exactly. NumPy draws int64 ranges above 2^53 too. A size of 0 draws
  // nothing and checks no bounds, as _rand_int64 returns before its checks.
  integers(low, high, size) {
    if (size === 0)
      return [];
    if (!Number.isFinite(low) || !Number.isFinite(high))
      throw new RangeError(`integers takes finite bounds, not ${low} and ${high}`);
    const from = Math.trunc(low);
    const to = Math.trunc(high);
    const range = BigInt(to) - BigInt(from);
    if (range <= 0n)
      throw new RangeError(from === 0 ? "high <= 0" : "low >= high");
    if (range > 2n ** 53n)
      throw new RangeError(`This port draws ranges of at most 2^53, not ${range}`);
    const rng = Number(range - 1n);
    return Array.from({ length: size }, () => from + this.#boundedUint64(rng));
  }
  // random(size): size floats of 53 bits in [0, 1), each the next_double of
  // the bit generator (random_standard_uniform_fill).
  random(size) {
    return Array.from({ length: size }, () => this.#bits.nextDouble());
  }
  // shuffle(x) of a list or a 1-D array, in place: from the last index down,
  // each item swaps with the item at random_interval(i).
  shuffle(values) {
    for (let i = values.length - 1; i >= 1; i--) {
      const j = randomInterval(this.#bits, i);
      [values[i], values[j]] = [values[j], values[i]];
    }
  }
  permutation(x) {
    const values = typeof x === "number" ? Array.from({ length: x }, (_, index) => index) : [...x];
    this.shuffle(values);
    return values;
  }
  choice(a, size, { replace = true } = {}) {
    const popSize = typeof a === "number" ? a : a.length;
    if (popSize <= 0 && size !== 0)
      throw new RangeError(typeof a === "number" ? "a must be a positive integer unless no samples are taken" : "a cannot be empty unless no samples are taken");
    const indices = replace ? this.integers(0, popSize, size) : this.#floyd(popSize, size);
    return typeof a === "number" ? indices : indices.map((index) => {
      const item = a[index];
      if (item === void 0)
        throw new RangeError(`No item at ${index}`);
      return item;
    });
  }
  // Without replacement: Floyd's algorithm draws size distinct indices, and
  // _shuffle_int shuffles them. NumPy shuffles the tail of a permutation for
  // a population above 10,000 and a size above a 50th of it, a path this
  // port does not prove.
  #floyd(popSize, size) {
    if (size > popSize)
      throw new RangeError("Cannot take a larger sample than population when replace is False");
    if (popSize > 2 ** 53)
      throw new RangeError(`This port draws ranges of at most 2^53, not ${popSize}`);
    if (popSize > 1e4 && size > Math.floor(popSize / 50))
      throw new RangeError("This port chooses without replacement by Floyd's algorithm only");
    const drawn = /* @__PURE__ */ new Set();
    const indices = [];
    for (let j = popSize - size; j < popSize; j++) {
      const value = this.#boundedUint64(j);
      const index = drawn.has(value) ? j : value;
      drawn.add(index);
      indices.push(index);
    }
    this.#shuffleInt(indices);
    return indices;
  }
  // _shuffle_int: from the last index down, each item swaps with the item at
  // random_bounded_uint64(0, i).
  #shuffleInt(values) {
    for (let i = values.length - 1; i >= 1; i--) {
      const j = this.#boundedUint64(i);
      [values[i], values[j]] = [values[j], values[i]];
    }
  }
  // random_bounded_uint64(off=0, rng) without the mask: no draw for rng 0,
  // Lemire's method on 32-bit draws up to 2^32 - 1, on 64-bit draws above.
  #boundedUint64(rng) {
    if (rng === 0)
      return 0;
    return rng <= 4294967295 ? boundedLemire32(this.#bits, rng) : boundedLemire64(this.#bits, rng);
  }
};

// node_modules/@zukhruf/random/dist/generator/default-rng.js
function defaultRng(seed) {
  return new Generator(new PCG64(new SeedSequence(seed)));
}

// node_modules/@zukhruf/random/dist/generator/random-state.js
var FLOAT32_EPSILON = 2 ** -23;

// scripts/sweep-store.ts
function declareTables(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      design TEXT NOT NULL,
      seed INTEGER NOT NULL,
      replicates INTEGER NOT NULL,
      baseline TEXT NOT NULL,
      baseline_values TEXT NOT NULL,
      oracle TEXT NOT NULL,
      runs INTEGER NOT NULL,
      fingerprint TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS responses (
      run INTEGER PRIMARY KEY,
      configuration TEXT NOT NULL,
      configuration_values TEXT NOT NULL,
      replicate INTEGER NOT NULL,
      value REAL NOT NULL,
      output TEXT NOT NULL,
      load REAL NOT NULL
    ) STRICT;
  `);
}
function text(row, column) {
  const value = row[column];
  if (typeof value !== "string") {
    throw new TypeError(
      `The column ${column} holds ${typeof value}, not text.`
    );
  }
  return value;
}
function number(row, column) {
  const value = row[column];
  if (typeof value !== "number") {
    throw new TypeError(
      `The column ${column} holds ${typeof value}, not a number.`
    );
  }
  return value;
}
function isFactorValues(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.values(value).every(
    (one) => ["string", "number", "boolean"].includes(typeof one)
  );
}
function factorValues(row, column) {
  const parsed = JSON.parse(text(row, column));
  if (!isFactorValues(parsed)) {
    throw new TypeError(
      `The column ${column} holds ${text(row, column)}, not factor values.`
    );
  }
  return parsed;
}
function readMeta(database) {
  const row = database.prepare("SELECT * FROM meta WHERE id = 1").get();
  return row === void 0 ? void 0 : {
    design: text(row, "design"),
    seed: number(row, "seed"),
    replicates: number(row, "replicates"),
    baseline: text(row, "baseline"),
    baselineValues: factorValues(row, "baseline_values"),
    oracle: text(row, "oracle"),
    runs: number(row, "runs"),
    fingerprint: text(row, "fingerprint")
  };
}
function writeMeta(database, meta) {
  database.prepare(
    "INSERT INTO meta (id, design, seed, replicates, baseline, baseline_values, oracle, runs, fingerprint) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(
    meta.design,
    meta.seed,
    meta.replicates,
    meta.baseline,
    JSON.stringify(meta.baselineValues),
    meta.oracle,
    meta.runs,
    meta.fingerprint
  );
}
function insertResponses(database, responses) {
  const insert = database.prepare(
    "INSERT INTO responses (run, configuration, configuration_values, replicate, value, output, load) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  for (const response of responses) {
    insert.run(
      response.run,
      response.configuration,
      JSON.stringify(response.values),
      response.replicate,
      response.value,
      response.output,
      response.load
    );
  }
}
function readResponses(database) {
  return database.prepare("SELECT * FROM responses ORDER BY run").all().map((row) => ({
    run: number(row, "run"),
    configuration: text(row, "configuration"),
    values: factorValues(row, "configuration_values"),
    replicate: number(row, "replicate"),
    value: number(row, "value"),
    output: text(row, "output"),
    load: number(row, "load")
  }));
}
function label(values, baseline) {
  const changed = Object.entries(values).filter(([name, value]) => baseline[name] !== value).map(([name, value]) => `${name}=${String(value)}`);
  const dropped = Object.keys(baseline).filter((name) => !(name in values));
  return changed.length === 0 && dropped.length === 0 ? "baseline" : [...changed, ...dropped.map((name) => `-${name}`)].join(" ");
}

export {
  defaultRng,
  declareTables,
  isFactorValues,
  readMeta,
  writeMeta,
  insertResponses,
  readResponses,
  label
};
