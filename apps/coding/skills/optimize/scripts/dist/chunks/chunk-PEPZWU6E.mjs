import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  BcaInterval,
  DifferenceInterval,
  GraphicalBonferroni,
  IidBootstrap,
  Linear,
  PairedPermutation,
  std
} from "./chunk-2MJB5N7L.mjs";

// node_modules/@zukhruf/random/dist/arguments.js
function toInteger(bound) {
  if (Number.isNaN(bound))
    throw new RangeError("cannot convert float NaN to integer");
  if (!Number.isFinite(bound))
    throw new RangeError("cannot convert float infinity to integer");
  return Math.trunc(bound);
}
function checkSize(size) {
  if (!Number.isInteger(size))
    throw new TypeError(`expected a sequence of integers or a single integer, got '${size}'`);
  if (size < 0)
    throw new RangeError("negative dimensions are not allowed");
}
function checkExactBounds(low, high) {
  if (low < -(2 ** 53) || high > 2 ** 53)
    throw new RangeError(`This port draws integers from -2^53 to 2^53, not from ${low} to ${high}`);
}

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
    checkSize(nWords);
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
  // holds exactly, with both bounds from -2^53 to 2^53. NumPy draws int64
  // ranges above 2^53 too. A size of 0 draws nothing and checks no bounds, as
  // _rand_int64 returns before its checks.
  integers(low, high, size) {
    if (size === 0)
      return [];
    const from = toInteger(low);
    const to = toInteger(high);
    const range = BigInt(to) - BigInt(from);
    if (range <= 0n)
      throw new RangeError(from === 0 ? "high <= 0" : "low >= high");
    checkSize(size);
    if (range > 2n ** 53n)
      throw new RangeError(`This port draws ranges of at most 2^53, not ${range}`);
    checkExactBounds(from, to);
    const rng = Number(range - 1n);
    return Array.from({ length: size }, () => from + this.#boundedUint64(rng));
  }
  // random(size): size floats of 53 bits in [0, 1), each the next_double of
  // the bit generator (random_standard_uniform_fill).
  random(size) {
    checkSize(size);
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
    if (typeof x === "number" && !Number.isInteger(x))
      throw new RangeError("axis 0 is out of bounds for array of dimension 0");
    const values = typeof x === "number" ? Array.from({ length: x }, (_, index) => index) : [...x];
    this.shuffle(values);
    return values;
  }
  choice(a, size, { replace = true } = {}) {
    const popSize = typeof a === "number" ? a : a.length;
    if (!Number.isInteger(popSize))
      throw new RangeError("a must be a sequence or an integer, not <class 'float'>");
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
    const count2 = Math.trunc(size);
    if (count2 > popSize)
      throw new RangeError("Cannot take a larger sample than population when replace is False");
    if (count2 < 0)
      throw new RangeError("negative dimensions are not allowed");
    checkSize(size);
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
function defaultRng(seed = osEntropy()) {
  return new Generator(new PCG64(new SeedSequence(seed)));
}
function osEntropy() {
  return BigInt(`0x${crypto.getRandomValues(new Uint8Array(16)).toHex()}`);
}

// node_modules/@zukhruf/random/dist/generator/random-state.js
var FLOAT32_EPSILON = 2 ** -23;

// node_modules/@zukhruf/evals/dist/aggregation/ratio.js
var Ratio = class _Ratio {
  part;
  whole;
  constructor(part, whole) {
    this.part = part;
    this.whole = whole;
  }
  // 0 when the whole is 0, as the ratio() of SOB's evaluate.py gives.
  get value() {
    return this.whole === 0 ? 0 : this.part / this.whole;
  }
  // The part divided by the whole, and no value when the whole is 0: a ratio
  // of no whole has no value, so a page shows none and a bootstrap leaves out
  // a resample with none (#6267). value gives SOB's 0 there.
  get quotient() {
    return this.whole === 0 ? void 0 : this.part / this.whole;
  }
  // Ratio(value, 1).times(weight) is Ratio(value × weight, weight): the term
  // of a weighted mean.
  times(weight) {
    return new _Ratio(this.part * weight, this.whole * weight);
  }
};

// node_modules/@zukhruf/python/dist/compare-strings.js
var SURROGATE = /[\u{10000}-\u{10FFFF}]/u;
function compareStrings(left, right) {
  if (!SURROGATE.test(left) && !SURROGATE.test(right))
    return left < right ? -1 : left > right ? 1 : 0;
  const leftCodePoints = Array.from(left);
  const rightCodePoints = Array.from(right);
  for (let index = 0; index < Math.min(leftCodePoints.length, rightCodePoints.length); index++) {
    const difference = (leftCodePoints[index]?.codePointAt(0) ?? 0) - (rightCodePoints[index]?.codePointAt(0) ?? 0);
    if (difference !== 0)
      return difference;
  }
  return leftCodePoints.length - rightCodePoints.length;
}

// node_modules/jsonc-parser/lib/esm/impl/scanner.js
var CharacterCodes;
(function(CharacterCodes2) {
  CharacterCodes2[CharacterCodes2["lineFeed"] = 10] = "lineFeed";
  CharacterCodes2[CharacterCodes2["carriageReturn"] = 13] = "carriageReturn";
  CharacterCodes2[CharacterCodes2["space"] = 32] = "space";
  CharacterCodes2[CharacterCodes2["_0"] = 48] = "_0";
  CharacterCodes2[CharacterCodes2["_1"] = 49] = "_1";
  CharacterCodes2[CharacterCodes2["_2"] = 50] = "_2";
  CharacterCodes2[CharacterCodes2["_3"] = 51] = "_3";
  CharacterCodes2[CharacterCodes2["_4"] = 52] = "_4";
  CharacterCodes2[CharacterCodes2["_5"] = 53] = "_5";
  CharacterCodes2[CharacterCodes2["_6"] = 54] = "_6";
  CharacterCodes2[CharacterCodes2["_7"] = 55] = "_7";
  CharacterCodes2[CharacterCodes2["_8"] = 56] = "_8";
  CharacterCodes2[CharacterCodes2["_9"] = 57] = "_9";
  CharacterCodes2[CharacterCodes2["a"] = 97] = "a";
  CharacterCodes2[CharacterCodes2["b"] = 98] = "b";
  CharacterCodes2[CharacterCodes2["c"] = 99] = "c";
  CharacterCodes2[CharacterCodes2["d"] = 100] = "d";
  CharacterCodes2[CharacterCodes2["e"] = 101] = "e";
  CharacterCodes2[CharacterCodes2["f"] = 102] = "f";
  CharacterCodes2[CharacterCodes2["g"] = 103] = "g";
  CharacterCodes2[CharacterCodes2["h"] = 104] = "h";
  CharacterCodes2[CharacterCodes2["i"] = 105] = "i";
  CharacterCodes2[CharacterCodes2["j"] = 106] = "j";
  CharacterCodes2[CharacterCodes2["k"] = 107] = "k";
  CharacterCodes2[CharacterCodes2["l"] = 108] = "l";
  CharacterCodes2[CharacterCodes2["m"] = 109] = "m";
  CharacterCodes2[CharacterCodes2["n"] = 110] = "n";
  CharacterCodes2[CharacterCodes2["o"] = 111] = "o";
  CharacterCodes2[CharacterCodes2["p"] = 112] = "p";
  CharacterCodes2[CharacterCodes2["q"] = 113] = "q";
  CharacterCodes2[CharacterCodes2["r"] = 114] = "r";
  CharacterCodes2[CharacterCodes2["s"] = 115] = "s";
  CharacterCodes2[CharacterCodes2["t"] = 116] = "t";
  CharacterCodes2[CharacterCodes2["u"] = 117] = "u";
  CharacterCodes2[CharacterCodes2["v"] = 118] = "v";
  CharacterCodes2[CharacterCodes2["w"] = 119] = "w";
  CharacterCodes2[CharacterCodes2["x"] = 120] = "x";
  CharacterCodes2[CharacterCodes2["y"] = 121] = "y";
  CharacterCodes2[CharacterCodes2["z"] = 122] = "z";
  CharacterCodes2[CharacterCodes2["A"] = 65] = "A";
  CharacterCodes2[CharacterCodes2["B"] = 66] = "B";
  CharacterCodes2[CharacterCodes2["C"] = 67] = "C";
  CharacterCodes2[CharacterCodes2["D"] = 68] = "D";
  CharacterCodes2[CharacterCodes2["E"] = 69] = "E";
  CharacterCodes2[CharacterCodes2["F"] = 70] = "F";
  CharacterCodes2[CharacterCodes2["G"] = 71] = "G";
  CharacterCodes2[CharacterCodes2["H"] = 72] = "H";
  CharacterCodes2[CharacterCodes2["I"] = 73] = "I";
  CharacterCodes2[CharacterCodes2["J"] = 74] = "J";
  CharacterCodes2[CharacterCodes2["K"] = 75] = "K";
  CharacterCodes2[CharacterCodes2["L"] = 76] = "L";
  CharacterCodes2[CharacterCodes2["M"] = 77] = "M";
  CharacterCodes2[CharacterCodes2["N"] = 78] = "N";
  CharacterCodes2[CharacterCodes2["O"] = 79] = "O";
  CharacterCodes2[CharacterCodes2["P"] = 80] = "P";
  CharacterCodes2[CharacterCodes2["Q"] = 81] = "Q";
  CharacterCodes2[CharacterCodes2["R"] = 82] = "R";
  CharacterCodes2[CharacterCodes2["S"] = 83] = "S";
  CharacterCodes2[CharacterCodes2["T"] = 84] = "T";
  CharacterCodes2[CharacterCodes2["U"] = 85] = "U";
  CharacterCodes2[CharacterCodes2["V"] = 86] = "V";
  CharacterCodes2[CharacterCodes2["W"] = 87] = "W";
  CharacterCodes2[CharacterCodes2["X"] = 88] = "X";
  CharacterCodes2[CharacterCodes2["Y"] = 89] = "Y";
  CharacterCodes2[CharacterCodes2["Z"] = 90] = "Z";
  CharacterCodes2[CharacterCodes2["asterisk"] = 42] = "asterisk";
  CharacterCodes2[CharacterCodes2["backslash"] = 92] = "backslash";
  CharacterCodes2[CharacterCodes2["closeBrace"] = 125] = "closeBrace";
  CharacterCodes2[CharacterCodes2["closeBracket"] = 93] = "closeBracket";
  CharacterCodes2[CharacterCodes2["colon"] = 58] = "colon";
  CharacterCodes2[CharacterCodes2["comma"] = 44] = "comma";
  CharacterCodes2[CharacterCodes2["dot"] = 46] = "dot";
  CharacterCodes2[CharacterCodes2["doubleQuote"] = 34] = "doubleQuote";
  CharacterCodes2[CharacterCodes2["minus"] = 45] = "minus";
  CharacterCodes2[CharacterCodes2["openBrace"] = 123] = "openBrace";
  CharacterCodes2[CharacterCodes2["openBracket"] = 91] = "openBracket";
  CharacterCodes2[CharacterCodes2["plus"] = 43] = "plus";
  CharacterCodes2[CharacterCodes2["slash"] = 47] = "slash";
  CharacterCodes2[CharacterCodes2["formFeed"] = 12] = "formFeed";
  CharacterCodes2[CharacterCodes2["tab"] = 9] = "tab";
})(CharacterCodes || (CharacterCodes = {}));

// node_modules/jsonc-parser/lib/esm/impl/string-intern.js
var cachedSpaces = new Array(20).fill(0).map((_, index) => {
  return " ".repeat(index);
});
var maxCachedValues = 200;
var cachedBreakLinesWithSpaces = {
  " ": {
    "\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\n" + " ".repeat(index);
    }),
    "\r": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r" + " ".repeat(index);
    }),
    "\r\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r\n" + " ".repeat(index);
    })
  },
  "	": {
    "\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\n" + "	".repeat(index);
    }),
    "\r": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r" + "	".repeat(index);
    }),
    "\r\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r\n" + "	".repeat(index);
    })
  }
};

// node_modules/jsonc-parser/lib/esm/impl/parser.js
var ParseOptions;
(function(ParseOptions2) {
  ParseOptions2.DEFAULT = {
    allowTrailingComma: false
  };
})(ParseOptions || (ParseOptions = {}));

// node_modules/jsonc-parser/lib/esm/main.js
var ScanError;
(function(ScanError2) {
  ScanError2[ScanError2["None"] = 0] = "None";
  ScanError2[ScanError2["UnexpectedEndOfComment"] = 1] = "UnexpectedEndOfComment";
  ScanError2[ScanError2["UnexpectedEndOfString"] = 2] = "UnexpectedEndOfString";
  ScanError2[ScanError2["UnexpectedEndOfNumber"] = 3] = "UnexpectedEndOfNumber";
  ScanError2[ScanError2["InvalidUnicode"] = 4] = "InvalidUnicode";
  ScanError2[ScanError2["InvalidEscapeCharacter"] = 5] = "InvalidEscapeCharacter";
  ScanError2[ScanError2["InvalidCharacter"] = 6] = "InvalidCharacter";
})(ScanError || (ScanError = {}));
var SyntaxKind;
(function(SyntaxKind2) {
  SyntaxKind2[SyntaxKind2["OpenBraceToken"] = 1] = "OpenBraceToken";
  SyntaxKind2[SyntaxKind2["CloseBraceToken"] = 2] = "CloseBraceToken";
  SyntaxKind2[SyntaxKind2["OpenBracketToken"] = 3] = "OpenBracketToken";
  SyntaxKind2[SyntaxKind2["CloseBracketToken"] = 4] = "CloseBracketToken";
  SyntaxKind2[SyntaxKind2["CommaToken"] = 5] = "CommaToken";
  SyntaxKind2[SyntaxKind2["ColonToken"] = 6] = "ColonToken";
  SyntaxKind2[SyntaxKind2["NullKeyword"] = 7] = "NullKeyword";
  SyntaxKind2[SyntaxKind2["TrueKeyword"] = 8] = "TrueKeyword";
  SyntaxKind2[SyntaxKind2["FalseKeyword"] = 9] = "FalseKeyword";
  SyntaxKind2[SyntaxKind2["StringLiteral"] = 10] = "StringLiteral";
  SyntaxKind2[SyntaxKind2["NumericLiteral"] = 11] = "NumericLiteral";
  SyntaxKind2[SyntaxKind2["LineCommentTrivia"] = 12] = "LineCommentTrivia";
  SyntaxKind2[SyntaxKind2["BlockCommentTrivia"] = 13] = "BlockCommentTrivia";
  SyntaxKind2[SyntaxKind2["LineBreakTrivia"] = 14] = "LineBreakTrivia";
  SyntaxKind2[SyntaxKind2["Trivia"] = 15] = "Trivia";
  SyntaxKind2[SyntaxKind2["Unknown"] = 16] = "Unknown";
  SyntaxKind2[SyntaxKind2["EOF"] = 17] = "EOF";
})(SyntaxKind || (SyntaxKind = {}));
var ParseErrorCode;
(function(ParseErrorCode2) {
  ParseErrorCode2[ParseErrorCode2["InvalidSymbol"] = 1] = "InvalidSymbol";
  ParseErrorCode2[ParseErrorCode2["InvalidNumberFormat"] = 2] = "InvalidNumberFormat";
  ParseErrorCode2[ParseErrorCode2["PropertyNameExpected"] = 3] = "PropertyNameExpected";
  ParseErrorCode2[ParseErrorCode2["ValueExpected"] = 4] = "ValueExpected";
  ParseErrorCode2[ParseErrorCode2["ColonExpected"] = 5] = "ColonExpected";
  ParseErrorCode2[ParseErrorCode2["CommaExpected"] = 6] = "CommaExpected";
  ParseErrorCode2[ParseErrorCode2["CloseBraceExpected"] = 7] = "CloseBraceExpected";
  ParseErrorCode2[ParseErrorCode2["CloseBracketExpected"] = 8] = "CloseBracketExpected";
  ParseErrorCode2[ParseErrorCode2["EndOfFileExpected"] = 9] = "EndOfFileExpected";
  ParseErrorCode2[ParseErrorCode2["InvalidCommentToken"] = 10] = "InvalidCommentToken";
  ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfComment"] = 11] = "UnexpectedEndOfComment";
  ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfString"] = 12] = "UnexpectedEndOfString";
  ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfNumber"] = 13] = "UnexpectedEndOfNumber";
  ParseErrorCode2[ParseErrorCode2["InvalidUnicode"] = 14] = "InvalidUnicode";
  ParseErrorCode2[ParseErrorCode2["InvalidEscapeCharacter"] = 15] = "InvalidEscapeCharacter";
  ParseErrorCode2[ParseErrorCode2["InvalidCharacter"] = 16] = "InvalidCharacter";
})(ParseErrorCode || (ParseErrorCode = {}));

// node_modules/@zukhruf/python/dist/neumaier-sum.js
var NeumaierSum = class _NeumaierSum {
  #sum = 0;
  #compensation = 0;
  // The sum() of the values, in their order.
  static of(values) {
    const sum2 = new _NeumaierSum();
    for (const value of values)
      sum2.add(value);
    return sum2.value;
  }
  // sum(values) / len(values) (ADR 0003). The values are read once, so a
  // one-pass iterator gives its own count.
  static mean(values) {
    const sum2 = new _NeumaierSum();
    let count2 = 0;
    for (const value of values) {
      sum2.add(value);
      count2++;
    }
    if (count2 === 0)
      throw new RangeError("The mean of no value, for which Python raises ZeroDivisionError.");
    return sum2.value / count2;
  }
  add(value) {
    const total = this.#sum + value;
    this.#compensation += Math.abs(this.#sum) >= Math.abs(value) ? this.#sum - total + value : value - total + this.#sum;
    this.#sum = total;
  }
  get value() {
    return this.#compensation !== 0 && Number.isFinite(this.#compensation) ? this.#sum + this.#compensation : this.#sum;
  }
};

// node_modules/@zukhruf/python/dist/python-space.js
var PYTHON_SPACE = String.raw`\t\n\v\f\r\x1c-\x1f \x85\xa0\u{1680}\u{2000}-\u{200a}\u{2028}\u{2029}\u{202f}\u{205f}\u{3000}`;

// node_modules/@zukhruf/python/dist/python-word.js
var PYTHON_WORD = String.raw`\p{L}\p{N}_`;

// node_modules/@zukhruf/evals/dist/aggregation/ratio-of-sums.js
var RatioOfSums = class _RatioOfSums {
  #parts = new NeumaierSum();
  #wholes = new NeumaierSum();
  // The ratio of sums of the ratios, in their order.
  static of(ratios) {
    const sum2 = new _RatioOfSums();
    for (const ratio of ratios)
      sum2.add(ratio);
    return sum2;
  }
  add(ratio) {
    this.#parts.add(ratio.part);
    this.#wholes.add(ratio.whole);
  }
  get ratio() {
    return new Ratio(this.#parts.value, this.#wholes.value);
  }
  get value() {
    return this.ratio.value;
  }
};

// node_modules/@zukhruf/evals/dist/aggregation/counts.js
var Counts = class {
  hits;
  actual;
  expected;
  constructor({ hits, actual, expected }) {
    this.hits = hits;
    this.actual = actual;
    this.expected = expected;
  }
};

// node_modules/@zukhruf/evals/dist/scoring/totals.js
var Totals = class {
  #sums = /* @__PURE__ */ new Map();
  add(scorecard, weight) {
    for (const [name, ratio] of scorecard.ratios) {
      this.#sums.getOrInsertComputed(name, () => new RatioOfSums()).add(ratio.times(weight));
    }
  }
  get(name) {
    const sum2 = this.#sums.get(name);
    if (sum2 === void 0)
      throw new Error(`No scorecard gave a ratio named "${name}"`);
    return sum2;
  }
  names() {
    return this.#sums.keys();
  }
};

// node_modules/@zukhruf/evals/dist/scoring/test-epochs.js
var TestEpochs = class {
  weight;
  #scorecards = [];
  constructor(weight) {
    this.weight = weight;
  }
  add(scorecard) {
    this.#scorecards.push(scorecard);
  }
  gives(name) {
    return this.#scorecards.some((scorecard) => scorecard.ratios.has(name));
  }
  // The mean of the epochs: Ratio(sum of the parts / k, sum of the wholes / k)
  // for k epochs (Miller 2024, §3.1). A scorecard without the name counts as
  // Ratio(0, 0), as in Totals.
  mean(name) {
    const sum2 = RatioOfSums.of(this.#scorecards.map((scorecard) => scorecard.ratios.get(name) ?? new Ratio(0, 0))).ratio;
    const k = this.#scorecards.length;
    return new Ratio(sum2.part / k, sum2.whole / k);
  }
};

// node_modules/@zukhruf/evals/dist/scoring/experiment.js
var testsOfExperiment = /* @__PURE__ */ new WeakMap();
var testsOf = (experiment) => testsOfExperiment.getOrInsertComputed(experiment, () => /* @__PURE__ */ new Map());
var Experiment = class {
  add(testId, scorecard, weight) {
    const test = testsOf(this).getOrInsertComputed(testId, () => new TestEpochs(weight));
    if (test.weight !== weight)
      throw new RangeError(`Test "${testId}" has the weight ${test.weight}, not ${weight}: the weight belongs to the case`);
    test.add(scorecard);
  }
  // The value of one name over the experiment: the ratio of sums of each test's
  // unit (testUnit), the statistic that Bootstrap resamples (ADR 0010), so
  // an interval of the name belongs to this number. It equals Totals of all
  // the scorecards only when each test has the same number of epochs.
  total(name) {
    return RatioOfSums.of(experimentUnits(this, name));
  }
};
function experimentTests(experiment) {
  return testsOf(experiment);
}
function testUnit(test, name) {
  return test.mean(name).times(test.weight);
}
function experimentUnits(experiment, name) {
  const tests = testsOf(experiment);
  if (tests.size > 0 && !tests.values().some((test) => test.gives(name)))
    throw new Error(`No scorecard of the experiment gave a ratio named "${name}"`);
  return tests.values().map((test) => testUnit(test, name)).toArray();
}
function pairTests(baseline, change, subject) {
  const baselineTests = testsOf(baseline);
  const changeTests = testsOf(change);
  const unpaired = [...baselineTests.keys(), ...changeTests.keys()].filter((id) => !(baselineTests.has(id) && changeTests.has(id)));
  if (unpaired.length > 0)
    throw new RangeError(`${subject} needs the same test ids in the baseline and the change. Not in both: ${unpaired.join(", ")}`);
  const joined = [...baselineTests].flatMap(([id, test]) => {
    const changeTest = changeTests.get(id);
    return changeTest === void 0 ? [] : [{ id, baseline: test, change: changeTest }];
  });
  const reweighted = joined.filter((test) => test.baseline.weight !== test.change.weight);
  if (reweighted.length > 0)
    throw new RangeError(`A test has the same weight in the baseline and the change. Other weights: ${reweighted.map((test) => `${test.id} (${test.baseline.weight} and ${test.change.weight})`).join(", ")}`);
  return joined;
}

// node_modules/@zukhruf/evals/dist/scoring/nauc.js
var ABSTENTION_RATES = Array.from({ length: 10 }, (_, index) => index * 0.1);

// node_modules/@zukhruf/evals/dist/scoring/run-log.js
var RunLog = class {
  info;
  samples;
  constructor(info, samples) {
    this.info = info;
    this.samples = [...samples];
    const seen = /* @__PURE__ */ new Set();
    const doubled = this.samples.filter(({ test, epoch }) => {
      const key = JSON.stringify([test, epoch]);
      if (seen.has(key))
        return true;
      seen.add(key);
      return false;
    });
    if (doubled.length > 0)
      throw new RangeError(`A run log has one sample for each test and epoch. Twice: ${doubled.map(({ test, epoch }) => `${test} (epoch ${epoch})`).join(", ")}`);
    this.experiment();
  }
  // The Experiment of ADR 0004: the scorecard of each sample, with the weight
  // of its case, in the order of the samples.
  experiment() {
    const experiment = new Experiment();
    for (const { test, scorecard, case: testCase } of this.samples)
      experiment.add(test, scorecard, testCase.weight);
    return experiment;
  }
};
var RunPair = class {
  baseline;
  change;
  constructor(baseline, change) {
    pairTests(baseline.experiment(), change.experiment(), "A run pair");
    this.baseline = baseline;
    this.change = change;
  }
};

// node_modules/@zukhruf/evals/dist/scoring/paired-comparison.js
var ALPHA = 0.05;
var resultOf = (rejected, observed, higherIsBetter) => {
  if (!rejected)
    return "inconclusive";
  return observed * (higherIsBetter ? 1 : -1) > 0 ? "better" : "worse";
};
var decide = (p, observed, higherIsBetter) => resultOf(p <= ALPHA, observed, higherIsBetter);
var assertOwnIds = (experiments) => {
  const seen = /* @__PURE__ */ new Set();
  for (const { id } of experiments) {
    if (seen.has(id))
      throw new RangeError(`Two experiments have the id "${id}": each experiment of a comparison has its own id`);
    seen.add(id);
  }
};
var ratioMeans = (baseline, change) => {
  const baselineQuotient = RatioOfSums.of(baseline).ratio.quotient;
  const changeQuotient = RatioOfSums.of(change).ratio.quotient;
  return baselineQuotient === void 0 || changeQuotient === void 0 ? void 0 : { baseline: baselineQuotient, change: changeQuotient };
};
var observedOf = (means) => means === void 0 ? void 0 : means.change - means.baseline;
var differenceOf = (baseline, change) => {
  return observedOf(ratioMeans(baseline, change));
};
var pairMeans = (pairs) => ratioMeans(pairs.map((pair) => pair.baseline), pairs.map((pair) => pair.change));
var pairDifference = (pairs) => observedOf(pairMeans(pairs));
var linearized = (units, quotient) => {
  const average = RatioOfSums.of(units).ratio.whole / units.length;
  return (unit) => (unit.part - quotient * unit.whole) / average;
};
var pairedEffectSize = (pairs, means) => {
  const observed = means.change - means.baseline;
  const change = linearized(pairs.map((pair) => pair.change), means.change);
  const baseline = linearized(pairs.map((pair) => pair.baseline), means.baseline);
  const terms = pairs.map((pair) => change(pair.change) - baseline(pair.baseline));
  const [first = 0] = terms;
  if (terms.every((each) => Math.abs(each - first) <= 1e-12 + 1e-9 * Math.abs(first)))
    return { kind: "constant", difference: observed };
  return { kind: "standardized", value: observed / std(terms, { ddof: 1 }) };
};
var joinedTests = (baseline, change, name) => {
  const joined = pairTests(baseline, change, "A paired comparison");
  const baselineTests = experimentTests(baseline);
  const changeTests = experimentTests(change);
  for (const [side, tests] of [
    ["baseline", baselineTests],
    ["change", changeTests]
  ])
    if (!tests.values().some((test) => test.gives(name)))
      throw new Error(`No scorecard of the ${side} experiment gave a ratio named "${name}"`);
  return joined;
};
var PairedComparison = class {
  #stream;
  #interval;
  #nResamples;
  constructor({ nResamples, stream, interval }) {
    this.#stream = stream;
    this.#interval = interval;
    this.#nResamples = nResamples;
  }
  verdict(baseline, change, name, direction) {
    return this.draw(baseline, change, name, direction).verdict;
  }
  // The verdict, and for a tested one the cut of its bootstrap distribution
  // at any alpha above 0: its BCa interval at alpha
  // (BcaConfidenceInterval#atAlpha).
  draw(baseline, change, name, { higherIsBetter }) {
    const joined = joinedTests(baseline.experiment, change.experiment, name);
    const pairs = joined.map((test) => ({
      baseline: testUnit(test.baseline, name),
      change: testUnit(test.change, name)
    }));
    const direction = higherIsBetter ? 1 : -1;
    const differences2 = joined.map((test) => test.change.mean(name).value - test.baseline.mean(name).value);
    const signs = differences2.map((each) => Math.sign(each * direction));
    const counts2 = {
      name,
      improvements: signs.filter((sign) => sign > 0).length,
      regressions: signs.filter((sign) => sign < 0).length,
      ties: signs.filter((sign) => sign === 0).length,
      tests: pairs.length
    };
    const untested = {
      verdict: { ...counts2, result: "untested" }
    };
    if (pairs.length < 2)
      return untested;
    const randomIndex = this.#stream({
      baseline: baseline.id,
      change: change.id,
      name
    });
    const nResamples = this.#nResamples;
    const distribution = new IidBootstrap({
      nResamples,
      randomIndex
    }).distribution(pairs, pairDifference);
    const means = pairMeans(pairs);
    if (means === void 0 || distribution.length === 0)
      return untested;
    const observed = means.change - means.baseline;
    const permutation = new PairedPermutation({ nResamples, randomIndex }).test(pairs.map((pair) => pair.baseline), pairs.map((pair) => pair.change), differenceOf);
    if (permutation === void 0)
      return untested;
    const jackknife = pairs.map((_, at) => pairDifference(pairs.toSpliced(at, 1))).filter((value) => value !== void 0);
    const interval = this.#interval.of({ distribution, observed, jackknife });
    if (interval === void 0)
      return untested;
    return {
      verdict: {
        ...counts2,
        result: decide(permutation.p, observed, higherIsBetter),
        difference: new DifferenceInterval(interval.low, interval.high, observed),
        p: permutation.p,
        smallestP: permutation.smallestP,
        resamples: distribution.length,
        nResamples,
        means,
        effectSize: pairedEffectSize(pairs, means)
      },
      cut: (alpha) => interval.atAlpha(alpha)
    };
  }
};

// node_modules/@zukhruf/evals/dist/scoring/simultaneous-interval.js
var twoSidedInterval = (alpha, cut) => {
  if (alpha === 0)
    return { bounds: "none" };
  const { low, high } = cut(alpha);
  return { bounds: "both", alpha, low, high };
};
var halfLineInterval = (observed) => observed > 0 ? { bounds: "low", low: 0 } : { bounds: "high", high: 0 };

// node_modules/@zukhruf/evals/dist/scoring/many-to-one-verdicts.js
var EPSILON = 2 ** -20;
var outside = { adjusted: 1, rejected: false, alpha: 0 };
var adjustedVerdict = ({ verdict, cut }, { adjusted, rejected, alpha }, higherIsBetter) => {
  const { observed } = verdict.difference;
  const result = resultOf(rejected, observed, higherIsBetter);
  return result === "inconclusive" ? {
    verdict,
    adjusted,
    result,
    simultaneous: twoSidedInterval(alpha, cut)
  } : { verdict, adjusted, result, simultaneous: halfLineInterval(observed) };
};
var decided = ({ score, verdict }, rejected) => resultOf(rejected, verdict.difference.observed, score.higherIsBetter);
var adjustedOf = (nodes) => {
  if (nodes.length === 0)
    return /* @__PURE__ */ new Map();
  const k = nodes.filter(({ primary }) => primary).length;
  const transitions = nodes.map((from) => {
    const own = nodes.filter((to) => !to.primary && to.change === from.change);
    const m = own.length;
    const others = (share) => (to) => to.primary && to.change !== from.change ? share / (k - 1) : 0;
    if (from.primary)
      return m === 0 || decided(from, true) === "worse" ? nodes.map(others(1)) : nodes.map((to) => own.includes(to) ? 1 / m : 0);
    const last = own.at(-1) === from;
    return nodes.map((to) => {
      if (to === from)
        return 0;
      if (own.includes(to))
        return last && k > 1 ? (1 - EPSILON) / (m - 1) : 1 / (m - 1);
      return last ? others(m === 1 ? 1 : EPSILON)(to) : 0;
    });
  });
  const { adjusted, rejected, levels } = new GraphicalBonferroni({
    weights: nodes.map(({ primary }) => primary ? 1 / k : 0),
    transitions
  }).test(nodes.map(({ verdict }) => verdict.p), { alpha: ALPHA });
  return new Map(nodes.map(({ verdict }, at) => [
    verdict,
    {
      adjusted: adjusted[at] ?? 1,
      rejected: rejected[at] ?? false,
      alpha: levels[at] ?? 0
    }
  ]));
};
var ManyToOneVerdicts = class {
  #primary;
  #secondaries;
  #comparison;
  constructor({ primary, secondaries, comparison }) {
    this.#primary = primary;
    this.#secondaries = secondaries;
    this.#comparison = comparison;
  }
  // One entry for each change, in the order of the changes. Each score of each
  // change draws from its own stream (PairedComparison), so its verdict does not
  // depend on the other scores and changes that the family holds (#8224).
  verdicts({ baseline, changes }) {
    assertOwnIds([baseline, ...changes]);
    const draw = (change, score) => ({
      score,
      drawn: this.#comparison.draw(baseline, change, score.name, {
        higherIsBetter: score.higherIsBetter
      })
    });
    const drawn = (change) => ({
      change,
      primary: draw(change, this.#primary),
      secondaries: this.#secondaries.map((score) => draw(change, score))
    });
    const [head, ...tail] = changes;
    const all = [
      drawn(head),
      ...tail.map(drawn)
    ];
    const nodes = all.flatMap(({ primary, secondaries }, change) => "cut" in primary.drawn ? [primary, ...secondaries].flatMap(({ score, drawn: drawn2 }, at) => "cut" in drawn2 ? [{ change, primary: at === 0, score, verdict: drawn2.verdict }] : []) : []);
    const adjusted = adjustedOf(nodes);
    const family = nodes.filter(({ primary }) => primary).length;
    const adjustedScore = (score, drawn2) => adjustedVerdict(drawn2, adjusted.get(drawn2.verdict) ?? outside, score.higherIsBetter);
    const verdictsOf = ({ change, primary: { score, drawn: primary }, secondaries }) => {
      const ids = { baseline: baseline.id, change: change.id, family };
      const closed = secondaries.map(({ drawn: drawn2 }) => {
        if (!("cut" in drawn2))
          return { verdict: drawn2.verdict, result: "untested" };
        const tested = adjusted.get(drawn2.verdict) ?? outside;
        return {
          verdict: drawn2.verdict,
          adjusted: tested.adjusted,
          result: "inconclusive",
          simultaneous: twoSidedInterval(tested.alpha, drawn2.cut)
        };
      });
      if (!("cut" in primary))
        return {
          ...ids,
          gate: "closed",
          primary: { verdict: primary.verdict, result: "untested" },
          secondaries: closed
        };
      const head2 = adjustedScore(score, primary);
      if (head2.result !== "better")
        return { ...ids, gate: "closed", primary: head2, secondaries: closed };
      return {
        ...ids,
        gate: "open",
        primary: head2,
        secondaries: secondaries.map(({ score: secondary, drawn: drawn2 }) => "cut" in drawn2 ? adjustedScore(secondary, drawn2) : { verdict: drawn2.verdict, result: "untested" })
      };
    };
    const [first, ...rest] = all;
    return [verdictsOf(first), ...rest.map(verdictsOf)];
  }
};

// node_modules/@zukhruf/evals/dist/scoring/by-name.js
function byName(scores) {
  const named = /* @__PURE__ */ new Map();
  const twice = /* @__PURE__ */ new Set();
  for (const score of scores)
    if (named.has(score.name))
      twice.add(score.name);
    else
      named.set(score.name, score);
  if (twice.size > 0)
    throw new RangeError(`A list of measures names each measure once; named again: ${[...twice].join(", ")}`);
  return named;
}

// node_modules/@zukhruf/evals/dist/scoring/all-pairs-verdicts.js
var holmGraph = (m) => new GraphicalBonferroni({
  weights: Array.from({ length: m }, () => 1 / m),
  transitions: Array.from({ length: m }, (_, from) => Array.from({ length: m }, (_2, to) => from === to ? 0 : 1 / (m - 1)))
});
var AllPairsVerdicts = class {
  #score;
  #comparison;
  constructor({ score, comparison }) {
    this.#score = score;
    this.#comparison = comparison;
  }
  // The pairs (i, j) with i < j in the order of the experiments: (0, 1),
  // (0, 2), ..., (1, 2), and so on. Each pair draws from its own stream
  // (PairedComparison), so its verdict does not depend on the other experiments
  // (#8224). Two experiments with one id are a RangeError.
  verdicts(experiments) {
    assertOwnIds(experiments);
    const drawn = experiments.flatMap((first, at) => experiments.slice(at + 1).map((second) => ({
      first: first.id,
      second: second.id,
      drawn: this.#comparison.draw(first, second, this.#score.name, {
        higherIsBetter: this.#score.higherIsBetter
      })
    })));
    const tested = drawn.flatMap(({ drawn: each }) => "cut" in each ? [each.verdict] : []);
    const family = tested.length === 0 ? { adjusted: [], rejected: [], levels: [] } : holmGraph(tested.length).test(tested.map(({ p }) => p), { alpha: ALPHA });
    const testedOf = new Map(tested.map((verdict, at) => [
      verdict,
      {
        adjusted: family.adjusted[at] ?? 1,
        rejected: family.rejected[at] ?? false,
        alpha: family.levels[at] ?? 0
      }
    ]));
    return drawn.map(({ first, second, drawn: each }) => {
      if (!("cut" in each))
        return { first, second, verdict: each.verdict, result: "untested" };
      return {
        first,
        second,
        ...adjustedVerdict(each, testedOf.get(each.verdict) ?? outside, this.#score.higherIsBetter)
      };
    });
  }
};

// node_modules/@zukhruf/evals/dist/scoring/risk-aware-decision.js
var superiorityAlpha = (rule) => ALPHA / rule.success.length;
var deteriorationAlpha = (rule) => ALPHA / (rule.success.length + rule.guardrails.length);
var rejects = (bound) => bound.low === void 0 ? bound.high < bound.threshold : bound.low > bound.threshold;
var nonInferiorityThreshold = ({ measure, margin }, baseline, higherIsBetter) => {
  if (margin.relative !== void 0 && !(baseline > 0))
    throw new RangeError(`The relative margin of ${measure} is a share of the baseline's mean, and that mean is ${baseline}, not above 0: declare an absolute margin`);
  const value = margin.relative === void 0 ? margin.absolute : margin.relative * baseline;
  return higherIsBetter ? 0 - value : value;
};
var successStatus = ({ superiority, deterioration }) => {
  if (rejects(deterioration))
    return "lost";
  return rejects(superiority) ? "won" : "neutral";
};
var guardrailStatus = ({ nonInferiority, deterioration }) => {
  if (rejects(deterioration))
    return "lost";
  return rejects(nonInferiority) ? "safe" : "neutral";
};
var applyDecisionRule = (measures) => {
  const success = measures.filter((measure) => measure.role === "success");
  const guardrails = measures.filter((measure) => measure.role === "guardrail");
  const ship = (success.length === 0 || success.some((measure) => measure.status === "won")) && success.every((measure) => measure.status !== "lost") && guardrails.every((measure) => measure.status === "safe");
  return ship ? "ship" : "dont-ship";
};
var betterThan = (cut, alpha, threshold, higherIsBetter) => {
  const { low, high } = cut(2 * alpha);
  return higherIsBetter ? { level: 1 - alpha, threshold, low } : { level: 1 - alpha, threshold, high };
};
var worseThanBaseline = (cut, alpha, higherIsBetter) => betterThan(cut, alpha, 0, !higherIsBetter);
var RiskAwareDecision = class {
  #rule;
  #measures;
  #comparison;
  constructor({ rule, measures, comparison }) {
    const names = [
      ...rule.success,
      ...rule.guardrails.map(({ measure }) => measure),
      ...rule.secondaries
    ];
    const twice = names.filter((name, at) => names.indexOf(name) !== at);
    if (twice.length > 0)
      throw new RangeError(`A decision rule names each measure once, in one role; named again: ${[...new Set(twice)].join(", ")}`);
    if (rule.success.length === 0 && rule.guardrails.length === 0)
      throw new RangeError(`A decision rule has a success measure or a guardrail, not ${JSON.stringify(rule)}`);
    for (const { measure, margin } of rule.guardrails) {
      const value = margin.relative ?? margin.absolute;
      if (!(Number.isFinite(value) && value > 0))
        throw new RangeError(`The margin of ${measure} is a finite number above 0, not ${value}`);
    }
    const named = byName(measures);
    const directionless = names.filter((name) => !named.has(name));
    if (directionless.length > 0)
      throw new TypeError(`A decision reads each measure in its direction; no direction is of ${directionless.join(", ")}; directions: ${[...named.keys()].join(", ")}`);
    this.#rule = rule;
    this.#measures = named;
    this.#comparison = comparison;
  }
  decide({ baseline, change }) {
    assertOwnIds([baseline, change]);
    const rule = this.#rule;
    const drawn = (measure) => {
      const higherIsBetter = this.#higherIsBetter(measure);
      const draw = this.#comparison.draw(baseline, change, measure, {
        higherIsBetter
      });
      const { verdict } = draw;
      const measured = {
        measure,
        higherIsBetter,
        paired: verdict.tests,
        ties: verdict.ties
      };
      if (!("cut" in draw))
        return { measured };
      const tested = {
        cut: draw.cut,
        means: {
          ...draw.verdict.means,
          difference: draw.verdict.difference.observed
        }
      };
      return { measured, tested };
    };
    const success = rule.success.map((measure) => {
      const { measured, tested } = drawn(measure);
      if (tested === void 0)
        return { role: "success", ...measured, status: "untested" };
      const { higherIsBetter } = measured;
      const bounds = {
        superiority: betterThan(tested.cut, superiorityAlpha(rule), 0, higherIsBetter),
        deterioration: worseThanBaseline(tested.cut, deteriorationAlpha(rule), higherIsBetter)
      };
      return {
        role: "success",
        ...measured,
        ...tested.means,
        status: successStatus(bounds),
        ...bounds
      };
    });
    const guardrails = rule.guardrails.map((guardrail) => {
      const { measure, margin } = guardrail;
      const { measured, tested } = drawn(measure);
      if (tested === void 0)
        return { role: "guardrail", ...measured, margin, status: "untested" };
      const { higherIsBetter } = measured;
      const bounds = {
        nonInferiority: betterThan(tested.cut, ALPHA, nonInferiorityThreshold(guardrail, tested.means.baseline, higherIsBetter), higherIsBetter),
        deterioration: worseThanBaseline(tested.cut, deteriorationAlpha(rule), higherIsBetter)
      };
      return {
        role: "guardrail",
        ...measured,
        margin,
        ...tested.means,
        status: guardrailStatus(bounds),
        ...bounds
      };
    });
    const secondaries = rule.secondaries.map((measure) => {
      const { measured, tested } = drawn(measure);
      if (tested === void 0)
        return { role: "secondary", ...measured, status: "untested" };
      const { low, high } = tested.cut(ALPHA);
      return {
        role: "secondary",
        ...measured,
        ...tested.means,
        status: "reported",
        interval: { level: 1 - ALPHA, low, high }
      };
    });
    const measures = [...success, ...guardrails, ...secondaries];
    return {
      baseline: baseline.id,
      change: change.id,
      rule,
      decision: applyDecisionRule(measures),
      measures
    };
  }
  #higherIsBetter(measure) {
    const direction = this.#measures.get(measure);
    if (direction === void 0)
      throw new TypeError(`No direction is of ${measure}`);
    return direction.higherIsBetter;
  }
};

// node_modules/@zukhruf/evals/dist/presentation/primitives.js
var Table = class {
  columns;
  rows;
  constructor(columns, rows) {
    this.columns = columns;
    this.rows = rows;
  }
  accept(visitor) {
    return visitor.table(this);
  }
};
var Scatter = class {
  x;
  y;
  points;
  table;
  constructor({ x, y, points, table }) {
    this.x = x;
    this.y = y;
    this.points = points;
    this.table = table;
  }
  accept(visitor) {
    return visitor.scatter(this);
  }
};
var Heatmap = class {
  rows;
  columns;
  values;
  table;
  constructor({ rows, columns, values, table }) {
    if (values.length !== rows.length || values.some((row) => row.length !== columns.length))
      throw new RangeError(`A heatmap of ${rows.length} rows and ${columns.length} columns has values of another shape`);
    this.rows = rows;
    this.columns = columns;
    this.values = values;
    this.table = table;
  }
  accept(visitor) {
    return visitor.heatmap(this);
  }
};
var Note = class {
  text;
  constructor(text2) {
    this.text = text2;
  }
  accept(visitor) {
    return visitor.note(this);
  }
};

// node_modules/@zukhruf/evals/dist/presentation/count.js
var counts = new Intl.NumberFormat("en");
var count = (value) => counts.format(value);

// node_modules/@zukhruf/evals/dist/presentation/number-formats.js
var percents = new Intl.NumberFormat("en", {
  style: "percent",
  maximumFractionDigits: 1
});
var differences = new Intl.NumberFormat("en", {
  signDisplay: "exceptZero",
  minimumFractionDigits: 3,
  maximumFractionDigits: 3
});
var signed = (value) => differences.format(value);
var confidenceLevel = (level) => {
  const at = (digits2) => new Intl.NumberFormat("en", {
    style: "percent",
    maximumFractionDigits: digits2
  }).format(level);
  let digits = 1;
  while (level < 1 && at(digits) === "100%" && digits < 20)
    digits += 1;
  return at(digits);
};

// node_modules/@zukhruf/evals/dist/presentation/simultaneous-notation.js
var simultaneousNotation = (interval) => {
  if (interval.bounds === "low")
    return "[0, \u221E)";
  if (interval.bounds === "high")
    return "(\u2212\u221E, 0]";
  if (interval.bounds === "none")
    return "(\u2212\u221E, \u221E)";
  const { low, high, alpha } = interval;
  return `[${signed(low)}, ${signed(high)}] at ${confidenceLevel(1 - alpha)}`;
};

// node_modules/@zukhruf/evals/dist/scorers/precision.js
var Precision = class {
  higherIsBetter = true;
  #matches;
  constructor(matches) {
    this.#matches = matches;
  }
  score(input) {
    const { hits, actual } = this.#matches.counts(input);
    return new Ratio(hits, actual);
  }
};

// node_modules/@zukhruf/evals/dist/scorers/recall.js
var Recall = class {
  higherIsBetter = true;
  #matches;
  constructor(matches) {
    this.#matches = matches;
  }
  score(input) {
    const { hits, expected } = this.#matches.counts(input);
    return new Ratio(hits, expected);
  }
};

// node_modules/@zukhruf/evals/dist/scorers/penalty.js
var Penalty = class {
  higherIsBetter = true;
  score(input) {
    return new Ratio(this.factor(input), 1);
  }
};

// node_modules/@zukhruf/evals/dist/scorers/gate.js
var Gate = class extends Penalty {
  factor(input) {
    return this.holds(input) ? 1 : 0;
  }
};

// node_modules/@zukhruf/evals/dist/scorers/sample-averaged.js
var SampleAveraged = class {
  higherIsBetter;
  #scorer;
  #whenEmpty;
  constructor(scorer, { whenEmpty }) {
    this.higherIsBetter = scorer.higherIsBetter;
    this.#scorer = scorer;
    this.#whenEmpty = whenEmpty;
  }
  score(input) {
    const ratio = this.#scorer.score(input);
    return new Ratio(ratio.whole === 0 ? this.#whenEmpty : ratio.value, 1);
  }
};

// node_modules/@zukhruf/evals/dist/scoring/grouped.js
var Grouped = class {
  #scorer;
  constructor(scorer) {
    this.#scorer = scorer;
  }
  ratios(input, label2) {
    return [...this.groups(input)].map(([group, part]) => [
      `${group} ${label2}`,
      this.#scorer.score(part)
    ]).filter(([, ratio]) => ratio.whole !== 0);
  }
};

// node_modules/@zukhruf/evals/dist/scoring/scorer-set.js
var ScorerSet = class {
  #entries;
  #comparer;
  constructor(entries, { comparer }) {
    this.#entries = Object.entries(entries);
    this.#comparer = comparer;
  }
  score(actual, testCase) {
    const input = this.#comparer.compare(actual, testCase);
    const ratios = [];
    const mean2 = new RatioOfSums();
    const checks = [];
    for (const [label2, entry] of this.#entries) {
      if (entry instanceof Grouped) {
        ratios.push(...entry.ratios(input, label2));
        continue;
      }
      const ratio = entry.score(input);
      ratios.push([label2, ratio]);
      mean2.add(new Ratio(ratio.value, 1));
      if (entry instanceof Gate) {
        const holds = entry.holds(input);
        checks.push({
          name: label2,
          passed: holds,
          score: ratio.value,
          reason: holds ? `${label2} holds` : `${label2}: ${entry.explain(input)}`
        });
      }
    }
    const failed = checks.filter((check) => !check.passed);
    return {
      passed: failed.length === 0,
      score: mean2.value,
      reason: failed.length === 0 ? "each gate holds" : failed.map((check) => check.reason).join("; "),
      ratios: new Map(ratios),
      checks
    };
  }
};

// scripts/quality.ts
function ruleMeasures(rule) {
  return [
    ...rule.success,
    ...rule.guardrails.map(({ measure }) => measure),
    ...rule.secondaries
  ];
}
function pairedComparison(seed) {
  return new PairedComparison({
    nResamples: 1e4,
    stream: () => {
      const generator = defaultRng(seed);
      return (n) => {
        const [index] = generator.integers(0, n, 1);
        if (index === void 0) {
          throw new RangeError(`The generator gave no integer below ${n}.`);
        }
        return index;
      };
    },
    interval: new BcaInterval({ alpha: 0.05, method: new Linear() })
  });
}
function refusedDeclaration({
  rule,
  measures
}) {
  if (rule.success.length === 0 && rule.guardrails.length === 0) {
    return "The rule declares no success measure and no guardrail, so it decides nothing.";
  }
  const named = ruleMeasures(rule);
  const unruled = measures.map(({ name }) => name).filter((name) => !named.includes(name));
  if (unruled.length > 0) {
    return `The rule names no role for the measures ${unruled.join(", ")}; name each in rule.secondaries to report it.`;
  }
  try {
    new RiskAwareDecision({ rule, measures, comparison: pairedComparison(0) });
    return void 0;
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) {
      return error.message;
    }
    throw error;
  }
}
function checkedScores(result, measures, values) {
  const names = measures.map(({ name }) => name);
  const fail = (why) => new TypeError(
    `measure(${JSON.stringify(values)}) gave ${JSON.stringify(result)}: ${why}; it must give { [measure]: { [case id]: a finite number } } for the measures ${names.join(", ")}, every measure over the same cases.`
  );
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    throw fail("not an object");
  }
  const given = Object.keys(result);
  const missing = names.filter((name) => !given.includes(name));
  if (missing.length > 0) throw fail(`it lacks ${missing.join(", ")}`);
  const undeclared = given.filter((name) => !names.includes(name));
  if (undeclared.length > 0) {
    throw fail(`measures does not declare ${undeclared.join(", ")}`);
  }
  const scores = /* @__PURE__ */ new Map();
  const measured = Object.entries(result);
  for (const [name, cases] of measured) {
    if (typeof cases !== "object" || cases === null || Array.isArray(cases)) {
      throw fail(`${name} is not an object of cases`);
    }
    const entries = Object.entries(cases);
    if (entries.length === 0) throw fail(`${name} has no case`);
    const scored = /* @__PURE__ */ new Map();
    for (const [id, value] of entries) {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw fail(`${name} of the case ${id} is not a finite number`);
      }
      scored.set(id, value);
    }
    scores.set(name, scored);
  }
  const [first, ...rest] = [...scores.values()].map(
    (cases) => [...cases.keys()].toSorted().join("\n")
  );
  if (rest.some((cases) => cases !== first)) {
    throw fail("the measures score other cases");
  }
  return scores;
}
function caseIds(scores) {
  const [first] = scores.values();
  return [...first?.keys() ?? []].toSorted();
}
function exportedSplit(value) {
  const shape = "split must be { test: [case ids] }, the cases held out of the choice";
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { refused: `${shape}, not ${JSON.stringify(value)}.` };
  }
  const keys = Object.keys(value);
  if (keys.join() !== "test" || !("test" in value)) {
    return {
      refused: `${shape}; it has the keys ${keys.join(", ") || "none"}. Every case it does not name is a dev case.`
    };
  }
  const { test } = value;
  if (!Array.isArray(test) || !test.every((id) => typeof id === "string")) {
    return { refused: `${shape}: test is not a list of case ids.` };
  }
  const sorted = test.toSorted();
  const [first, ...rest] = sorted;
  if (first === void 0) {
    return { refused: `${shape}: test names no case.` };
  }
  const twice = sorted.filter((id, at) => id === sorted[at - 1]);
  if (twice.length > 0) {
    return {
      refused: `${shape}: test names ${[...new Set(twice)].join(", ")} twice.`
    };
  }
  return { split: { test: [first, ...rest] } };
}
function devCases(split, cases) {
  return cases.filter((id) => !split.test.includes(id)).toSorted();
}
function refusedSplit(split, cases) {
  const unknown = split.test.filter((id) => !cases.includes(id));
  if (unknown.length > 0) {
    return `The split holds out ${unknown.join(", ")}, which measure did not score; it scored ${cases.join(", ")}.`;
  }
  if (devCases(split, cases).length === 0) {
    return `The split holds out every case measure scored, so no dev case is left to choose on.`;
  }
  return void 0;
}

// node_modules/canonicalize/lib/canonicalize.js
function serializeString(value) {
  if (!value.isWellFormed()) {
    throw new Error("Lone surrogate is not allowed");
  }
  return JSON.stringify(value);
}
function serializePrimitive(value) {
  switch (typeof value) {
    case "number":
      if (isNaN(value)) {
        throw new Error("NaN is not allowed");
      }
      if (!isFinite(value)) {
        throw new Error("Infinity is not allowed");
      }
      return JSON.stringify(value);
    case "string":
      return serializeString(value);
    case "boolean":
      return value ? "true" : "false";
    default:
      return JSON.stringify(value);
  }
}
function enterValue(value, seen) {
  let wrappers = null;
  while (value !== null && typeof value === "object" && typeof value.toJSON === "function") {
    if (seen.has(value)) {
      throw new Error("Circular reference detected");
    }
    seen.add(value);
    (wrappers ??= []).push(value);
    value = value.toJSON();
  }
  if (value instanceof Number || value instanceof String || value instanceof Boolean) {
    value = value.valueOf();
  }
  if (value === null || typeof value !== "object") {
    if (wrappers !== null) {
      for (const wrapper of wrappers) seen.delete(wrapper);
    }
    return serializePrimitive(value);
  }
  if (seen.has(value)) {
    throw new Error("Circular reference detected");
  }
  seen.add(value);
  return {
    container: value,
    // null marks an array frame; object frames carry their sorted keys.
    // `sort()`'s default comparator orders by UTF-16 code unit, which is the
    // order JCS requires.
    keys: Array.isArray(value) ? null : Object.keys(value).sort(),
    // Next child to serialize; the frame resumes here after a nested
    // container's subtree completes.
    index: 0,
    // Whether no member has been emitted yet (controls comma placement).
    first: true,
    // toJSON wrappers to release from `seen` when this frame completes.
    wrappers
  };
}
function canonicalize(object) {
  if (object === null || typeof object !== "object") {
    return serializePrimitive(object);
  }
  const seen = /* @__PURE__ */ new Set();
  const root = enterValue(object, seen);
  if (typeof root !== "object") {
    return root;
  }
  let result = root.keys === null ? "[" : "{";
  const stack = [root];
  outer:
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const container = frame.container;
      if (frame.keys === null) {
        while (frame.index < container.length) {
          const i = frame.index++;
          if (i > 0) {
            result += ",";
          }
          const element = container[i];
          const value = element === void 0 || typeof element === "symbol" || typeof element === "function" ? null : element;
          if (value === null || typeof value !== "object") {
            result += serializePrimitive(value);
            continue;
          }
          const child = enterValue(value, seen);
          if (typeof child !== "object") {
            result += child === void 0 ? "null" : child;
            continue;
          }
          result += child.keys === null ? "[" : "{";
          stack.push(child);
          continue outer;
        }
        result += "]";
      } else {
        const keys = frame.keys;
        while (frame.index < keys.length) {
          const key = keys[frame.index++];
          const value = container[key];
          if (value === void 0 || typeof value === "symbol" || typeof value === "function") {
            continue;
          }
          if (value === null || typeof value !== "object") {
            if (frame.first) {
              frame.first = false;
            } else {
              result += ",";
            }
            result += serializeString(key) + ":" + serializePrimitive(value);
            continue;
          }
          const child = enterValue(value, seen);
          if (child === void 0) {
            continue;
          }
          if (frame.first) {
            frame.first = false;
          } else {
            result += ",";
          }
          result += serializeString(key) + ":";
          if (typeof child !== "object") {
            result += child;
            continue;
          }
          result += child.keys === null ? "[" : "{";
          stack.push(child);
          continue outer;
        }
        result += "}";
      }
      seen.delete(container);
      if (frame.wrappers !== null) {
        for (const wrapper of frame.wrappers) seen.delete(wrapper);
      }
      stack.pop();
    }
  return result;
}

// scripts/sweep-store.ts
function declareTables(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      kind TEXT NOT NULL CHECK (kind IN ('timing', 'quality')),
      factors TEXT NOT NULL,
      bans TEXT NOT NULL,
      design TEXT NOT NULL,
      seed INTEGER NOT NULL,
      replicates INTEGER NOT NULL,
      baseline TEXT NOT NULL,
      baseline_values TEXT NOT NULL,
      oracle TEXT CHECK ((kind = 'timing') = (oracle IS NOT NULL)),
      rule TEXT CHECK ((kind = 'quality') = (rule IS NOT NULL)),
      measures TEXT CHECK ((kind = 'quality') = (measures IS NOT NULL)),
      split TEXT CHECK (kind = 'quality' OR split IS NULL),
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
    CREATE TABLE IF NOT EXISTS quality_responses (
      run INTEGER PRIMARY KEY,
      configuration TEXT NOT NULL,
      configuration_values TEXT NOT NULL,
      replicate INTEGER NOT NULL,
      load REAL NOT NULL,
      at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS scores (
      run INTEGER NOT NULL REFERENCES quality_responses (run),
      measure TEXT NOT NULL,
      case_id TEXT NOT NULL,
      value REAL NOT NULL,
      PRIMARY KEY (run, measure, case_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS test_read (
      once INTEGER NOT NULL UNIQUE CHECK (once = 1),
      at TEXT NOT NULL,
      configurations TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS smoke (
      smoke TEXT NOT NULL,
      configuration TEXT NOT NULL,
      configuration_values TEXT NOT NULL,
      measured TEXT NOT NULL,
      PRIMARY KEY (smoke, configuration)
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
var isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function isFactorValues(value) {
  return isObject(value) && Object.values(value).every(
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
function isFactors(value) {
  return isObject(value);
}
function isBans(value) {
  return Array.isArray(value);
}
function isMeasures(value) {
  return Array.isArray(value) && value.every(
    (one) => isObject(one) && typeof one["name"] === "string" && typeof one["higherIsBetter"] === "boolean"
  );
}
function isDecisionRule(value) {
  return isObject(value) && Array.isArray(value["success"]) && Array.isArray(value["guardrails"]) && Array.isArray(value["secondaries"]);
}
function isSplit(value) {
  if (!isObject(value) || Object.keys(value).join() !== "test") return false;
  const test = value["test"];
  return Array.isArray(test) && test.length > 0 && test.every(
    (id, at) => typeof id === "string" && (at === 0 || String(test[at - 1]) < id)
  );
}
function json(row, column, is) {
  const parsed = JSON.parse(text(row, column));
  if (!is(parsed)) {
    throw new TypeError(
      `The column ${column} holds ${text(row, column)}, not ${column}.`
    );
  }
  return parsed;
}
var StaleSweepError = class extends Error {
  name = "StaleSweepError";
};
function selectMeta(database, db) {
  try {
    return database.prepare(
      "SELECT kind, factors, bans, design, seed, replicates, baseline, baseline_values, oracle, rule, measures, split, runs, fingerprint FROM meta WHERE id = 1"
    ).get();
  } catch (error) {
    if (Error.isError(error) && "errcode" in error && error.errcode === 1 && error.message.startsWith("no such column:")) {
      throw new StaleSweepError(
        `${db} holds a sweep of an earlier version of this skill, whose tables this version cannot read: it can neither resume nor be compared. Start a new --db.`,
        { cause: error }
      );
    }
    throw error;
  }
}
function readMeta(database, db) {
  const row = selectMeta(database, db);
  if (row === void 0) return void 0;
  const plan = {
    factors: json(row, "factors", isFactors),
    bans: json(row, "bans", isBans),
    design: text(row, "design"),
    seed: number(row, "seed"),
    replicates: number(row, "replicates"),
    baseline: text(row, "baseline"),
    baselineValues: factorValues(row, "baseline_values"),
    runs: number(row, "runs"),
    fingerprint: text(row, "fingerprint")
  };
  const kind = text(row, "kind");
  switch (kind) {
    case "timing": {
      return { ...plan, kind, oracle: text(row, "oracle") };
    }
    case "quality": {
      const declared = {
        ...plan,
        kind,
        rule: json(row, "rule", isDecisionRule),
        measures: json(row, "measures", isMeasures)
      };
      return row["split"] === null ? declared : { ...declared, split: json(row, "split", isSplit) };
    }
    default: {
      throw new TypeError(`The column kind holds ${kind}.`);
    }
  }
}
function canonicalJson(value) {
  const canonical = canonicalize(value);
  if (canonical === void 0) {
    throw new TypeError(`${JSON.stringify(value)} has no JSON.`);
  }
  return canonical;
}
function writeMeta(database, meta) {
  database.prepare(
    "INSERT INTO meta (id, kind, factors, bans, design, seed, replicates, baseline, baseline_values, oracle, rule, measures, split, runs, fingerprint) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(
    meta.kind,
    JSON.stringify(meta.factors),
    JSON.stringify(meta.bans),
    meta.design,
    meta.seed,
    meta.replicates,
    meta.baseline,
    JSON.stringify(meta.baselineValues),
    meta.kind === "timing" ? meta.oracle : null,
    meta.kind === "quality" ? canonicalJson(meta.rule) : null,
    meta.kind === "quality" ? canonicalJson(meta.measures) : null,
    meta.kind === "quality" && meta.split !== void 0 ? canonicalJson(meta.split) : null,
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
function insertQualityResponses(database, responses) {
  const insert = database.prepare(
    "INSERT INTO quality_responses (run, configuration, configuration_values, replicate, load, at) VALUES (?, ?, ?, ?, ?, ?)"
  );
  const score = database.prepare(
    "INSERT INTO scores (run, measure, case_id, value) VALUES (?, ?, ?, ?)"
  );
  for (const response of responses) {
    insert.run(
      response.run,
      response.configuration,
      JSON.stringify(response.values),
      response.replicate,
      response.load,
      response.at
    );
    for (const [measure, cases] of response.scores) {
      for (const [id, value] of cases) {
        score.run(response.run, measure, id, value);
      }
    }
  }
}
function readQualityResponses(database) {
  const scores = /* @__PURE__ */ new Map();
  for (const row of database.prepare("SELECT * FROM scores ORDER BY run, measure, case_id").all()) {
    scores.getOrInsertComputed(number(row, "run"), () => /* @__PURE__ */ new Map()).getOrInsertComputed(text(row, "measure"), () => /* @__PURE__ */ new Map()).set(text(row, "case_id"), number(row, "value"));
  }
  return database.prepare("SELECT * FROM quality_responses ORDER BY run").all().map((row) => ({
    run: number(row, "run"),
    configuration: text(row, "configuration"),
    values: factorValues(row, "configuration_values"),
    replicate: number(row, "replicate"),
    load: number(row, "load"),
    at: text(row, "at"),
    scores: scores.get(number(row, "run")) ?? /* @__PURE__ */ new Map()
  }));
}
function readCases(database) {
  const rows = database.prepare(
    "SELECT DISTINCT case_id FROM scores WHERE run = (SELECT min(run) FROM scores) ORDER BY case_id"
  ).all();
  return rows.length === 0 ? void 0 : rows.map((row) => text(row, "case_id"));
}
var isLabels = (value) => Array.isArray(value) && value.every((one) => typeof one === "string");
function readTestRead(database) {
  const row = database.prepare("SELECT at, configurations FROM test_read").get();
  return row === void 0 ? void 0 : {
    at: text(row, "at"),
    configurations: json(row, "configurations", isLabels)
  };
}
function insertTestRead(database, read) {
  database.prepare(
    "INSERT INTO test_read (once, at, configurations) VALUES (1, ?, ?)"
  ).run(read.at, JSON.stringify(read.configurations));
}
function insertSmoke(database, smoke, smoked) {
  const insert = database.prepare(
    "INSERT INTO smoke (smoke, configuration, configuration_values, measured) VALUES (?, ?, ?, ?)"
  );
  for (const one of smoked) {
    insert.run(
      smoke,
      one.configuration,
      JSON.stringify(one.values),
      one.measured
    );
  }
}
function label(values, baseline) {
  const changed = Object.entries(values).filter(([name, value]) => baseline[name] !== value).map(([name, value]) => `${name}=${String(value)}`);
  const dropped = Object.keys(baseline).filter((name) => !(name in values));
  return changed.length === 0 && dropped.length === 0 ? "baseline" : [...changed, ...dropped.map((name) => `-${name}`)].join(" ");
}

export {
  defaultRng,
  Ratio,
  compareStrings,
  Counts,
  Totals,
  Experiment,
  pairTests,
  RunLog,
  RunPair,
  PairedComparison,
  ManyToOneVerdicts,
  byName,
  AllPairsVerdicts,
  RiskAwareDecision,
  Table,
  Scatter,
  Heatmap,
  Note,
  count,
  signed,
  simultaneousNotation,
  Precision,
  Recall,
  SampleAveraged,
  ScorerSet,
  ruleMeasures,
  pairedComparison,
  refusedDeclaration,
  checkedScores,
  caseIds,
  exportedSplit,
  devCases,
  refusedSplit,
  declareTables,
  isFactorValues,
  isFactors,
  isBans,
  isMeasures,
  isDecisionRule,
  StaleSweepError,
  readMeta,
  canonicalJson,
  writeMeta,
  insertResponses,
  readResponses,
  insertQualityResponses,
  readQualityResponses,
  readCases,
  readTestRead,
  insertTestRead,
  insertSmoke,
  label
};
