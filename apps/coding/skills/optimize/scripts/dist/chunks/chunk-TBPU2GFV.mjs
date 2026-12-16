import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// node_modules/covertable/dist/controller-k43DqhCo.js
var et = class extends Error {
  constructor(t, e = []) {
    super(t), this.uncoveredPairs = e;
  }
};
var D = (n, t, e = 1) => Array.from({ length: (t - n - 1) / e + 1 }, (s, i) => n + i * e);
var ht = (...n) => {
  const t = n[0].length;
  return D(0, t).map((e) => n.map((s) => s[e]));
};
var V = (n, t) => {
  const e = t - 1, s = [], i = D(0, t);
  for (; i[0] < n.length - e; ) {
    s.push(i.map((o) => n[o])), i[e]++;
    for (let o = e; o > 0; o--)
      i[o] >= n.length - (e - o) && i[o - 1]++;
    for (let o = 1; o <= e; o++)
      i[o] >= n.length - (e - o) && (i[o] = i[o - 1] + 1);
  }
  return s;
};
var st = (...n) => {
  const t = [], e = (s, i) => {
    if (s.length === n.length) {
      t.push(s);
      return;
    }
    for (let o of n[i])
      e([...s, o], i + 1);
  };
  return e([], 0), t;
};
var nt = (n) => Array.isArray(n) ? n.length : Object.keys(n).length;
var G = (n) => Array.isArray(n) ? n.map((t, e) => [e, t]) : n instanceof Map ? [...n.entries()] : [...Object.entries(n)];
var ft = (n, t) => {
  const e = n.map((s) => t.get(s) || 0);
  return ht(e, n);
};
var X = (n, t) => n > t ? 1 : -1;
var E = (n) => {
  const t = n.reduce((e, s) => e * s);
  return Number.isSafeInteger(t) ? t : n.sort(X).toString();
};
var ut = (n) => {
  if (n % 2 === 0)
    return false;
  let t = D(3, Math.sqrt(n) + 1, 2);
  for (; t.length > 0; ) {
    const e = t[0];
    if (n % e === 0)
      return false;
    t = t.filter((s) => s % e !== 0);
  }
  return true;
};
function* dt() {
  yield 2;
  for (let n = 3; ; n += 2)
    ut(n) && (yield n);
}
var it = (n) => {
  let t = 2166136261;
  for (let e = 0; e < n.length; e++)
    t ^= n.charCodeAt(e), t = Math.imul(t, 16777619);
  return (t >>> 0).toString(16).padStart(8, "0");
};
function pt(n, t) {
  const { salt: e, indices: s } = t, i = (o, a) => {
    const c = `${o.map((h) => s.get(h))} ${e}`, r = `${a.map((h) => s.get(h))} ${e}`;
    return it(c) > it(r) ? 1 : -1;
  };
  return n.sort(i);
}
var mt = (n, t, e, s) => {
  let i = 0;
  for (const o of e)
    if (o === 2) {
      const a = [...n], c = a.length;
      for (let r = 0; r < c - 1; r++) {
        const h = a[r];
        for (let u = r + 1; u < c; u++) {
          const l = h * a[u];
          t.has(l) && (!s || !s.has(l)) && i++;
        }
      }
    } else
      for (let a of V([...n], o)) {
        const c = E(a);
        t.has(c) && (!s || !s.has(c)) && i++;
      }
  return i;
};
function* gt(n) {
  var e, s;
  const t = (((s = (e = n.options) == null ? void 0 : e.constraints) == null ? void 0 : s.length) ?? 0) > 0;
  for (; ; ) {
    let i = null, o = null;
    const a = /* @__PURE__ */ new Set();
    if (n.row.size > 0)
      for (const c of n.allStrengths)
        for (const r of V([...n.row.values()], c))
          a.add(E(r));
    for (const [c, r] of n.incomplete.entries()) {
      const h = n.row.size;
      if (n.isFilled(n.row))
        break;
      if (a.has(c) || n.row.invalidPairs.has(c)) continue;
      const u = h === 0 ? r.length : n.isCompatible(r);
      if (u === null || u === 0)
        continue;
      let l = u;
      if (t) {
        const d = n.storable(n.getCandidate(r));
        if (d === null || d === 0)
          continue;
        l = d;
      }
      const f = Math.abs(l), { tolerance: p = 0 } = n.options, m = mt(
        /* @__PURE__ */ new Set([...n.row.values(), ...r]),
        n.incomplete,
        n.allStrengths,
        a
      );
      if (m + p > h * f) {
        o = r;
        break;
      }
      (i === null || i < m) && (i = m, o = r);
    }
    if (o === null)
      break;
    yield o;
  }
}
function lt(n, t) {
  const e = t.split(".");
  let s = n;
  for (const i of e) {
    if (s == null) return;
    s = s[i];
  }
  return s;
}
var yt = {
  add: (n, t) => n + t,
  sub: (n, t) => n - t,
  mul: (n, t) => n * t,
  div: (n, t) => n / t,
  mod: (n, t) => n % t,
  pow: (n, t) => n ** t
};
function $(n, t) {
  if (typeof t == "string")
    return lt(n, t);
  const e = $(n, t.left);
  if (e === void 0) return;
  const s = "right" in t ? $(n, t.right) : t.value;
  if (s === void 0) return;
  const i = yt[t.operator];
  return i(e, s);
}
function Y(n) {
  if (typeof n == "string")
    return /* @__PURE__ */ new Set([n.split(".")[0]]);
  const t = Y(n.left);
  if ("right" in n)
    for (const e of Y(n.right)) t.add(e);
  return t;
}
function Z(n) {
  switch (n.operator) {
    case "not":
      return Z(n.condition);
    case "and":
    case "or": {
      const t = /* @__PURE__ */ new Set();
      for (const e of n.conditions)
        for (const s of Z(e)) t.add(s);
      return t;
    }
    case "fn":
      return new Set(n.requires);
    default: {
      const t = Y(n.left);
      if ("right" in n)
        for (const e of Y(n.right)) t.add(e);
      return t;
    }
  }
}
var ot = {
  eq: (n, t) => n === t,
  ne: (n, t) => n !== t,
  gt: (n, t) => n > t,
  lt: (n, t) => n < t,
  gte: (n, t) => n >= t,
  lte: (n, t) => n <= t,
  in: (n, t) => t.has(n)
};
function O(n, t, e = {}) {
  switch (n.operator) {
    // -- logical --
    case "not": {
      const s = O(n.condition, t, e);
      return s === null ? null : !s;
    }
    case "and": {
      let s = false;
      for (const i of n.conditions) {
        const o = O(i, t, e);
        if (o === false) return false;
        o === null && (s = true);
      }
      return s ? null : true;
    }
    case "or": {
      let s = false;
      for (const i of n.conditions) {
        const o = O(i, t, e);
        if (o === true) return true;
        o === null && (s = true);
      }
      return s ? null : false;
    }
    // -- custom --
    case "fn": {
      for (const s of n.requires)
        if (lt(t, s) === void 0) return null;
      return n.evaluate(t);
    }
    // -- in --
    case "in": {
      const s = $(t, n.left);
      return s === void 0 ? null : (e.in ?? ot.in)(s, n.values);
    }
    // -- comparison --
    default: {
      const s = $(t, n.left);
      if (s === void 0) return null;
      let i;
      if ("right" in n) {
        if (i = $(t, n.right), i === void 0) return null;
      } else
        i = n.value;
      return (e[n.operator] ?? ot[n.operator])(s, i);
    }
  }
}
function bt(n) {
  let t = n >>> 0;
  return () => {
    t |= 0, t = t + 1831565813 | 0;
    let e = Math.imul(t ^ t >>> 15, 1 | t);
    return e = e + Math.imul(e ^ e >>> 7, 61 | e) ^ e, ((e ^ e >>> 14) >>> 0) / 4294967296;
  };
}
var T = () => typeof performance < "u" && typeof performance.now == "function" ? performance.now() : Date.now();
function q(n) {
  return n.operator === "in" && Array.isArray(n.values) ? { ...n, values: new Set(n.values) } : n.operator === "and" || n.operator === "or" ? { ...n, conditions: n.conditions.map(q) } : n.operator === "not" ? { ...n, condition: q(n.condition) } : n;
}
var tt = class {
  constructor(t, e, s, i, o, a, c) {
    this.uncLen = 0, this.objBuf = {}, this.minCollateralSamples = 1, this.reheatStuck = 2e5, this.reheatFrac = 0.3, this.reheatRestore = true, this.reheatMaxRows = 96, this.reheatArmed = false, this.keys = t, this.valuesPerFactor = e, this.levels = e.map((f) => f.length), this.K = t.length, this.t = i, this.t2 = i === 2, this.rng = bt(c), this.constraints = o, this.hasConstraints = o.length > 0, this.comparer = a;
    const r = V(D(0, this.K), this.t);
    this.M = r.length, this.comboCols = new Int32Array(this.M * this.t), this.comboStride = new Int32Array(this.M * this.t), this.comboBase = new Int32Array(this.M);
    const h = Array.from({ length: this.K }, () => []), u = Array.from({ length: this.K }, () => []);
    let l = 0;
    for (let f = 0; f < this.M; f++) {
      const p = r[f];
      let m = 1;
      for (let d = this.t - 1; d >= 0; d--) {
        const g = p[d];
        this.comboCols[f * this.t + d] = g, this.comboStride[f * this.t + d] = m, m *= this.levels[g], h[g].push(f), u[g].push(d);
      }
      this.comboBase[f] = l, l += m;
    }
    this.T = l, this.tupleCombo = new Int32Array(this.T);
    for (let f = 0; f < this.M; f++) {
      const p = this.comboBase[f], m = f + 1 < this.M ? this.comboBase[f + 1] : this.T;
      for (let d = p; d < m; d++) this.tupleCombo[d] = f;
    }
    if (this.colCombos = h.map((f) => Int32Array.from(f)), this.colPos = u.map((f) => Int32Array.from(f)), this.t2) {
      this.pairBase = new Int32Array(this.K * this.K), this.decI = new Int32Array(this.T), this.decJ = new Int32Array(this.T), this.decVi = new Int32Array(this.T), this.decVj = new Int32Array(this.T);
      for (let f = 0; f < this.M; f++) {
        const p = this.comboCols[f * 2], m = this.comboCols[f * 2 + 1], d = this.comboBase[f];
        this.pairBase[p * this.K + m] = d;
        let g = d;
        for (let b = 0; b < this.levels[p]; b++)
          for (let v = 0; v < this.levels[m]; v++)
            this.decI[g] = p, this.decJ[g] = m, this.decVi[g] = b, this.decVj[g] = v, g++;
      }
    }
    this.isTarget = new Uint8Array(this.T);
    for (const f of s)
      for (let p = 0; p < this.M; p++)
        this.isTarget[this.comboId(f, p)] = 1;
    this.cov = new Int32Array(this.T), this.uncList = new Int32Array(this.T), this.uncPos = new Int32Array(this.T);
  }
  /** Dense id of the tuple that `row` realizes for column-combination `m`. */
  comboId(t, e) {
    const s = e * this.t;
    let i = this.comboBase[e];
    for (let o = 0; o < this.t; o++)
      i += t[this.comboCols[s + o]] * this.comboStride[s + o];
    return i;
  }
  addUnc(t) {
    this.uncPos[t] = this.uncLen, this.uncList[this.uncLen++] = t;
  }
  delUnc(t) {
    const e = this.uncPos[t], s = this.uncList[--this.uncLen];
    this.uncList[e] = s, this.uncPos[s] = e, this.uncPos[t] = -1;
  }
  /** Recompute cov and the uncovered-target list from scratch for `rows`. */
  build(t) {
    this.cov.fill(0);
    for (const e of t)
      for (let s = 0; s < this.M; s++) this.cov[this.comboId(e, s)]++;
    this.uncLen = 0;
    for (let e = 0; e < this.T; e++)
      this.isTarget[e] && this.cov[e] === 0 && this.addUnc(e);
  }
  /** Change one cell, keeping cov and the uncovered-target list in sync. */
  setCell(t, e, s, i) {
    const o = t[e], a = o[s];
    if (a === i) return;
    if (this.t2) {
      const u = this.K, l = this.pairBase, f = this.levels, p = this.cov, m = this.isTarget;
      for (let d = 0; d < u; d++) {
        if (d === s) continue;
        let g, b;
        if (s < d) {
          const v = l[s * u + d] + o[d], S = f[d];
          g = v + a * S, b = v + i * S;
        } else {
          const v = l[d * u + s] + o[d] * f[s];
          g = v + a, b = v + i;
        }
        --p[g] === 0 && m[g] && this.addUnc(g), p[b]++ === 0 && m[b] && this.delUnc(b);
      }
      o[s] = i;
      return;
    }
    const c = this.colCombos[s], r = this.colPos[s], h = this.t;
    for (let u = 0; u < c.length; u++) {
      const l = c[u], f = this.comboStride[l * h + r[u]], p = this.comboId(o, l), m = p - a * f + i * f;
      --this.cov[p] === 0 && this.isTarget[p] && this.addUnc(p), this.cov[m]++ === 0 && this.isTarget[m] && this.delUnc(m);
    }
    o[s] = i;
  }
  /** Build a {key: value} object for `row` into the reusable buffer. */
  toObj(t) {
    const e = this.objBuf;
    for (let s = 0; s < this.K; s++)
      e[this.keys[s]] = this.valuesPerFactor[s][t[s]];
    return e;
  }
  /** A row is valid when no constraint evaluates to a definitive `false`. */
  isValidRow(t) {
    if (!this.hasConstraints) return true;
    const e = this.toObj(t);
    for (let s = 0; s < this.constraints.length; s++)
      if (O(this.constraints[s], e, this.comparer) === false) return false;
    return true;
  }
  /**
   * Simulated annealing: try to drive energy (uncovered target tuples) to 0
   * for the given `rows`, which are mutated in place. Constraint-violating
   * moves are always rejected. Returns the remaining energy (0 = success).
   */
  /**
   * Force the tuple `id` into row `r`, recording each changed cell into the undo
   * buffers from index 0. Returns the number of cells changed. Handles the t=2
   * fast decode and the general path. Consumes no RNG.
   */
  forceTuple(t, e, s, i, o, a) {
    let c = 0;
    if (this.t2) {
      const r = this.decI[s], h = this.decJ[s], u = this.decVi[s], l = this.decVj[s];
      t[e][r] !== u && (i[c] = e, o[c] = r, a[c] = t[e][r], c++, this.setCell(t, e, r, u)), t[e][h] !== l && (i[c] = e, o[c] = h, a[c] = t[e][h], c++, this.setCell(t, e, h, l));
    } else {
      const r = this.t, h = this.levels, u = this.tupleCombo[s], l = this.comboBase[u];
      for (let f = 0; f < r; f++) {
        const p = this.comboCols[u * r + f], m = this.comboStride[u * r + f], d = Math.floor((s - l) / m) % h[p];
        t[e][p] !== d && (i[c] = e, o[c] = p, a[c] = t[e][p], c++, this.setCell(t, e, p, d));
      }
    }
    return c;
  }
  anneal(t, e, s, i, o, a) {
    var K, _;
    this.build(t);
    let c = this.uncLen, r = s;
    const h = this.K, u = this.t, l = this.rng, f = this.levels, p = Math.max(u, 1), m = new Int32Array(p), d = new Int32Array(p), g = new Int32Array(p), b = this.reheatStuck > 0 && this.reheatArmed ? this.reheatStuck : 0, v = s * this.reheatFrac;
    let S = c, k = 0;
    const x = b > 0 && this.reheatRestore ? t.map((j) => j.slice()) : null;
    for (let j = 0; j < e; j++) {
      if (c === 0) return 0;
      if ((j & 8191) === 0 && (T() > a || (K = this.signal) != null && K.aborted || (_ = this.coopChannel) != null && _.shouldStop())) break;
      let I = 0, C;
      if (this.uncLen > 0 && l() < o) {
        const w = this.uncList[l() * this.uncLen | 0];
        if (this.minCollateralSamples > 1) {
          let y = -1, M = 1 / 0, A = false;
          for (let P = 0; P < this.minCollateralSamples; P++) {
            const z = l() * t.length | 0, B = this.forceTuple(t, z, w, m, d, g), J = this.uncLen - c, N = !this.hasConstraints || this.isValidRow(t[z]);
            for (let F = B - 1; F >= 0; F--) this.setCell(t, m[F], d[F], g[F]);
            (y < 0 || N && !A || N === A && J < M) && (y = z, M = J, A = N);
          }
          C = y;
        } else
          C = l() * t.length | 0;
        if (I = this.forceTuple(t, C, w, m, d, g), I === 0) {
          C = l() * t.length | 0;
          const y = l() * h | 0, M = l() * f[y] | 0;
          m[I] = C, d[I] = y, g[I] = t[C][y], I++, this.setCell(t, C, y, M);
        }
      } else {
        C = l() * t.length | 0;
        const w = l() * h | 0, y = l() * f[w] | 0;
        m[I] = C, d[I] = w, g[I] = t[C][w], I++, this.setCell(t, C, w, y);
      }
      if (this.hasConstraints && !this.isValidRow(t[C])) {
        for (let w = I - 1; w >= 0; w--) this.setCell(t, m[w], d[w], g[w]);
        r *= i;
        continue;
      }
      const R = this.uncLen, U = R - c;
      if (U <= 0 || l() < Math.exp(-U / r))
        c = R;
      else
        for (let w = I - 1; w >= 0; w--) this.setCell(t, m[w], d[w], g[w]);
      if (b > 0) {
        if (c < S) {
          if (S = c, k = 0, x)
            for (let w = 0; w < t.length; w++) {
              const y = x[w], M = t[w];
              for (let A = 0; A < h; A++) y[A] = M[A];
            }
        } else if (++k >= b) {
          if (x) {
            for (let w = 0; w < t.length; w++) {
              const y = t[w], M = x[w];
              for (let A = 0; A < h; A++) y[A] = M[A];
            }
            this.build(t), c = this.uncLen;
          }
          r = v, k = 0;
        }
      }
      r *= i;
    }
    return this.uncLen;
  }
  /**
   * Async twin of {@link anneal} for the single-thread MAIN-thread path: it is a
   * faithful copy of the loop above that additionally awaits a macrotask roughly
   * every 12ms so the host event loop keeps breathing — progress paints, the
   * ticker advances, and `signal` cancellation can actually fire. Worker/`reduce`
   * paths stay on the tight synchronous `anneal`. KEEP THE TWO BODIES IN SYNC.
   */
  async annealAsync(t, e, s, i, o, a) {
    var _, j;
    this.build(t);
    let c = this.uncLen, r = s;
    const h = this.K, u = this.t, l = this.rng, f = this.levels, p = Math.max(u, 1), m = new Int32Array(p), d = new Int32Array(p), g = new Int32Array(p);
    let b = T();
    const v = this.reheatStuck, S = s * this.reheatFrac;
    let k = c, x = 0;
    const K = v > 0 && this.reheatRestore ? t.map((I) => I.slice()) : null;
    for (let I = 0; I < e; I++) {
      if (c === 0) return 0;
      if ((I & 8191) === 0) {
        if (T() > a || (_ = this.signal) != null && _.aborted || (j = this.coopChannel) != null && j.shouldStop()) break;
        T() - b > 12 && (await new Promise((y) => setTimeout(y)), b = T());
      }
      let C = 0, R;
      if (this.uncLen > 0 && l() < o) {
        const y = this.uncList[l() * this.uncLen | 0];
        if (this.minCollateralSamples > 1) {
          let M = -1, A = 1 / 0, P = false;
          for (let z = 0; z < this.minCollateralSamples; z++) {
            const B = l() * t.length | 0, J = this.forceTuple(t, B, y, m, d, g), N = this.uncLen - c, F = !this.hasConstraints || this.isValidRow(t[B]);
            for (let W = J - 1; W >= 0; W--) this.setCell(t, m[W], d[W], g[W]);
            (M < 0 || F && !P || F === P && N < A) && (M = B, A = N, P = F);
          }
          R = M;
        } else
          R = l() * t.length | 0;
        if (C = this.forceTuple(t, R, y, m, d, g), C === 0) {
          R = l() * t.length | 0;
          const M = l() * h | 0, A = l() * f[M] | 0;
          m[C] = R, d[C] = M, g[C] = t[R][M], C++, this.setCell(t, R, M, A);
        }
      } else {
        R = l() * t.length | 0;
        const y = l() * h | 0, M = l() * f[y] | 0;
        m[C] = R, d[C] = y, g[C] = t[R][y], C++, this.setCell(t, R, y, M);
      }
      if (this.hasConstraints && !this.isValidRow(t[R])) {
        for (let y = C - 1; y >= 0; y--) this.setCell(t, m[y], d[y], g[y]);
        r *= i;
        continue;
      }
      const U = this.uncLen, w = U - c;
      if (w <= 0 || l() < Math.exp(-w / r))
        c = U;
      else
        for (let y = C - 1; y >= 0; y--) this.setCell(t, m[y], d[y], g[y]);
      if (v > 0) {
        if (c < k) {
          if (k = c, x = 0, K)
            for (let y = 0; y < t.length; y++) {
              const M = K[y], A = t[y];
              for (let P = 0; P < h; P++) M[P] = A[P];
            }
        } else if (++x >= v) {
          if (K) {
            for (let y = 0; y < t.length; y++) {
              const M = t[y], A = K[y];
              for (let P = 0; P < h; P++) M[P] = A[P];
            }
            this.build(t), c = this.uncLen;
          }
          r = S, x = 0;
        }
      }
      r *= i;
    }
    return this.uncLen;
  }
  /** Drop the row that covers the fewest target tuples uniquely (cov === 1). */
  seed(t) {
    this.build(t);
    let e = 0, s = 1 / 0;
    for (let i = 0; i < t.length; i++) {
      const o = t[i];
      let a = 0;
      for (let c = 0; c < this.M; c++) {
        const r = this.comboId(o, c);
        this.isTarget[r] && this.cov[r] === 1 && a++;
      }
      a < s && (s = a, e = i);
    }
    return t.filter((i, o) => o !== e).map((i) => i.slice());
  }
  /**
   * Anytime reduction: repeatedly attempt N -> N-1 by annealing. On success,
   * adopt the smaller array and try again; on failure grow the iteration
   * budget and retry until the time budget is spent.
   */
  reduce(t, e, s, i, o, a, c, r) {
    var p, m;
    const h = T(), u = h + e;
    let l = t.map((d) => d.slice()), f = l;
    for (; l.length > 1 && T() < u && !((p = this.signal) != null && p.aborted); ) {
      let d = null, g = s;
      for (this.reheatArmed = l.length <= this.reheatMaxRows; T() < u && !((m = this.signal) != null && m.aborted); ) {
        const b = Math.pow(a / o, 1 / Math.max(1, g)), v = this.seed(l);
        if (this.anneal(v, g, o, b, c, u) === 0) {
          d = v;
          break;
        }
        g = Math.floor(g * i);
      }
      if (!d) break;
      l = d, f = l, r == null || r({ rows: l.length, elapsedMs: T() - h });
    }
    return f;
  }
  /**
   * Async twin of {@link reduce} for the single-thread MAIN-thread path (used
   * when the run can't be parallelized — e.g. `fn` constraints can't cross a
   * worker). Identical anytime loop, but it anneals via {@link annealAsync} so
   * the event loop stays responsive (live progress, working Cancel).
   */
  async reduceAsync(t, e, s, i, o, a, c, r) {
    var p, m;
    const h = T(), u = h + e;
    let l = t.map((d) => d.slice()), f = l;
    for (; l.length > 1 && T() < u && !((p = this.signal) != null && p.aborted); ) {
      let d = null, g = s;
      for (this.reheatArmed = l.length <= this.reheatMaxRows; T() < u && !((m = this.signal) != null && m.aborted); ) {
        const b = Math.pow(a / o, 1 / Math.max(1, g)), v = this.seed(l);
        if (await this.annealAsync(v, g, o, b, c, u) === 0) {
          d = v;
          break;
        }
        g = Math.floor(g * i);
      }
      if (!d) break;
      l = d, f = l, r == null || r({ rows: l.length, elapsedMs: T() - h });
    }
    return f;
  }
  /**
   * Cooperative (island-model) reduction. Same anytime loop as `reduce`, but the
   * worker consults a shared `CoopChannel`: when it falls behind the global best
   * AND stalls past `patience × (the leader's cost for this stage)`, it adopts
   * the global-best array and continues from there (unless it is a scout).
   * Successful row reductions are published back so other workers can catch up.
   * This removes the redundant re-descent of independent best-of-K and lets the
   * whole fleet concentrate on the frontier, while scouts preserve diversity.
   */
  reduceCooperative(t, e, s, i, o, a, c, r, h) {
    const u = T(), l = u + e;
    this.coopChannel = r;
    let f = t.map((g) => g.slice()), p = f.length, m = 0, d = s;
    for (; p > 1 && T() < l && !r.shouldStop(); ) {
      if (!r.isScout && p > r.bestRows()) {
        const S = r.stageCost(p);
        if (S > 0 && m > r.patience * S) {
          const k = r.adopt();
          if (k && k.length < p) {
            f = k, p = k.length, m = 0, d = s;
            continue;
          }
        }
      }
      this.reheatArmed = p <= this.reheatMaxRows;
      const g = Math.pow(a / o, 1 / Math.max(1, d)), b = this.seed(f), v = this.anneal(b, d, o, g, c, l);
      if (m += d, v === 0) {
        f = b;
        const S = p - 1;
        r.publish(S, f, m, p), h == null || h(S, T() - u), p = S, m = 0, d = s;
      } else
        d = Math.floor(d * i);
    }
    return f;
  }
  /**
   * Independent safety valve: recompute coverage from scratch and confirm
   * every original target tuple is still covered and every row is valid.
   * Does not touch the annealer's incremental state.
   */
  verify(t) {
    for (const s of t)
      if (!this.isValidRow(s)) return false;
    const e = new Uint8Array(this.T);
    for (const s of t)
      for (let i = 0; i < this.M; i++) e[this.comboId(s, i)] = 1;
    for (let s = 0; s < this.T; s++)
      if (this.isTarget[s] && !e[s]) return false;
    return true;
  }
};
function ct(n, t) {
  const e = Array.isArray(t), s = G(t), i = s.map(([h]) => h), o = s.map(([, h]) => h), a = i.length, c = (h) => {
    if (e)
      return h.map((l, f) => o[f][l]);
    const u = {};
    for (let l = 0; l < a; l++) u[i[l]] = o[l][h[l]];
    return u;
  }, r = n.map((h) => {
    const u = new Array(a);
    for (let l = 0; l < a; l++) {
      const f = e ? h[l] : h[i[l]], p = o[l].indexOf(f);
      if (p === -1)
        throw new Error(
          `optimize: value ${JSON.stringify(f)} for factor ${String(
            i[l]
          )} is not one of the declared factor values`
        );
      u[l] = p;
    }
    return u;
  });
  return { keys: i, valuesPerFactor: o, K: a, intRows: r, decode: c };
}
function vt(n, t, e = {}) {
  const {
    budgetMs: s = 1e3,
    seed: i = 2654435769,
    onProgress: o,
    signal: a,
    initialIterations: c = 4e5,
    iterationGrowth: r = 1.6,
    startTemperature: h = 2.5,
    endTemperature: u = 0.02,
    targetedMoveRate: l = 0.5,
    minCollateralSamples: f = 1
  } = e, p = n.strength, m = n.options.constraints ?? [], d = n.options.comparer ?? {}, { keys: g, valuesPerFactor: b, K: v, intRows: S, decode: k } = ct(t, n.factors);
  if (S.length <= 1 || v < p)
    return S.map(k);
  const x = m.map(q), K = new tt(
    g,
    b,
    S,
    p,
    x,
    d,
    i
  );
  K.minCollateralSamples = Math.max(1, Math.floor(f)), K.signal = a;
  const _ = K.reduce(
    S,
    s,
    c,
    r,
    h,
    u,
    l,
    o
  );
  return (K.verify(_) ? _ : S).map(k);
}
var rt = 1;
var wt = 2;
var Q = 3;
function Ct(n) {
  const { ctrl: t, best: e, K: s, patience: i, isScout: o } = n, a = () => {
    for (; Atomics.compareExchange(t, rt, 0, 1) !== 0; )
      ;
  }, c = () => {
    Atomics.store(t, rt, 0);
  };
  return {
    isScout: o,
    patience: i,
    bestRows: () => Atomics.load(t, 0),
    stageCost: (r) => Atomics.load(t, Q + r),
    shouldStop: () => Atomics.load(t, wt) !== 0,
    adopt: () => {
      a();
      const r = Atomics.load(t, 0), h = [];
      for (let u = 0; u < r; u++) {
        const l = u * s, f = new Array(s);
        for (let p = 0; p < s; p++) f[p] = e[l + p];
        h.push(f);
      }
      return c(), h.length ? h : null;
    },
    publish: (r, h, u, l) => {
      if (a(), Atomics.load(t, Q + l) === 0 && Atomics.store(t, Q + l, Math.min(u, 2147483647)), r < Atomics.load(t, 0)) {
        for (let f = 0; f < r; f++) {
          const p = f * s, m = h[f];
          for (let d = 0; d < s; d++) e[p + d] = m[d];
        }
        Atomics.store(t, 0, r);
      }
      c();
    }
  };
}
function At(n, t) {
  const e = n.keys ?? n.levels.map((c, r) => r), s = n.valuesPerFactor ?? n.levels.map((c) => Array.from({ length: c }, (r, h) => h)), i = n.constraints.map(q), o = new tt(e, s, n.intRows, n.strength, i, {}, n.seed);
  o.minCollateralSamples = Math.max(1, Math.floor(n.minCollateralSamples ?? 1));
  const a = n.coop ? o.reduceCooperative(
    n.intRows,
    n.budgetMs,
    n.initialIterations,
    n.iterationGrowth,
    n.startTemperature,
    n.endTemperature,
    n.targetedMoveRate,
    Ct(n.coop),
    t
  ) : o.reduce(
    n.intRows,
    n.budgetMs,
    n.initialIterations,
    n.iterationGrowth,
    n.startTemperature,
    n.endTemperature,
    n.targetedMoveRate,
    t ? (c) => t(c.rows, c.elapsedMs) : void 0
  );
  return { rows: a.length, data: a };
}
function kt(n, t) {
  if (n && Object.keys(n).length > 0) return true;
  const e = (s) => s.operator === "fn" ? true : s.operator === "and" || s.operator === "or" ? s.conditions.some(e) : s.operator === "not" ? e(s.condition) : false;
  return t.some(e);
}
var at = [
  { minCollateralSamples: 1, targetedMoveRate: 0.5 },
  { minCollateralSamples: 4, targetedMoveRate: 0.5 },
  { minCollateralSamples: 1, targetedMoveRate: 0.5 },
  { minCollateralSamples: 8, targetedMoveRate: 0.5 },
  { minCollateralSamples: 4, targetedMoveRate: 0.7 },
  { minCollateralSamples: 1, targetedMoveRate: 0.3 },
  { minCollateralSamples: 2, targetedMoveRate: 0.6 },
  { minCollateralSamples: 4, targetedMoveRate: 0.5 }
];
async function St(n, t, e, s, i, o, a, c) {
  if (typeof SharedArrayBuffer > "u") return null;
  const r = globalThis, u = !(typeof r.Deno < "u") && typeof process < "u" && !!process.versions && (!!process.versions.node || !!process.versions.bun), l = [];
  u && l.push(() => import("./optimize-parallel-node-B1mSwYfF-CI2WCDTZ.mjs")), typeof r.Worker < "u" && l.push(() => import("./optimize-parallel-web-BiqxEfZr-4AD5UPXG.mjs"));
  for (const f of l)
    try {
      return await (await f()).runCooperative(n, t, e, s, i, o, a, c);
    } catch {
    }
  return null;
}
async function Mt(n, t, e = {}) {
  const {
    budgetMs: s = 1e3,
    seed: i = 2654435769,
    onProgress: o,
    signal: a,
    initialIterations: c = 4e5,
    iterationGrowth: r = 1.6,
    startTemperature: h = 2.5,
    endTemperature: u = 0.02,
    targetedMoveRate: l = 0.5,
    workers: f = 1,
    workerUrl: p
  } = e, m = n.strength, d = n.options.constraints ?? [], g = n.options.comparer ?? {}, { keys: b, valuesPerFactor: v, K: S, intRows: k, decode: x } = ct(t, n.factors);
  if (k.length <= 1 || S < m)
    return k.map(x);
  const K = d.map(q), _ = new tt(b, v, k, m, K, g, i);
  _.signal = a;
  const j = Math.max(1, Math.floor(f)), I = j > 1 && !kt(g, d);
  let C;
  if (!I)
    C = await _.reduceAsync(
      k,
      s,
      c,
      r,
      h,
      u,
      l,
      o
    );
  else {
    const U = v.map((z) => z.length), w = d.length > 0, y = {
      levels: U,
      // only ship keys/values when constraints actually need them (values may be non-clonable)
      keys: w ? b : void 0,
      valuesPerFactor: w ? v : void 0,
      intRows: k,
      strength: m,
      constraints: d,
      budgetMs: s,
      initialIterations: c,
      iterationGrowth: r,
      startTemperature: h,
      endTemperature: u
    }, M = j >= 4 ? 2 : j >= 2 ? 1 : 0, A = Array.from({ length: j }, (z, B) => ({
      seed: i + B | 0,
      ...at[B % at.length],
      isScout: B < M
    }));
    C = await St(y, A, k.length, S, 3, o, a, p) ?? _.reduce(
      k,
      s,
      c,
      r,
      h,
      u,
      l,
      o
    );
  }
  return (_.verify(C) ? C : k).map(x);
}
var L = class extends Map {
  constructor(t) {
    super(), this.invalidPairs = /* @__PURE__ */ new Set();
    for (const [e, s] of t)
      this.set(e, s);
  }
  getPairKey(...t) {
    const e = [...this.values(), ...t];
    return E(e);
  }
  copy(t) {
    for (let [e, s] of t.entries())
      this.set(e, s);
  }
};
var H = class _H {
  constructor(t, e = {}) {
    this.factors = t, this.options = e, this.serials = /* @__PURE__ */ new Map(), this.parents = /* @__PURE__ */ new Map(), this.indices = /* @__PURE__ */ new Map(), this.incomplete = /* @__PURE__ */ new Map(), this.rejected = /* @__PURE__ */ new Set(), this._totalPairs = 0, this._prunedPairs = 0, this._rowCount = 0, this._uncoveredPairs = [], this._completions = {}, this.constraints = [], this.constraintsByKey = /* @__PURE__ */ new Map(), this.passedIndexes = /* @__PURE__ */ new Set(), this.comparer = e.comparer ?? {}, this.serialize(t), this.factorLength = nt(t), this.factorIsArray = t instanceof Array, this.resolveConstraints(), this.setIncomplete(), this._totalPairs = this.incomplete.size, this.row = new L([]);
    for (const [s, i] of this.incomplete.entries()) {
      const o = this.getCandidate(i);
      if (this.storableCheck(o) === false)
        this.incomplete.delete(s);
      else if (this.constraints.length > 0) {
        const a = new L(o);
        this.forwardCheck(a) || this.incomplete.delete(s);
      }
    }
    this._prunedPairs = this._totalPairs - this.incomplete.size;
  }
  get stats() {
    return {
      totalPairs: this._totalPairs,
      prunedPairs: this._prunedPairs,
      coveredPairs: this._totalPairs - this._prunedPairs - this.incomplete.size,
      progress: this._totalPairs === 0 ? 0 : 1 - this.incomplete.size / this._totalPairs,
      rowCount: this._rowCount,
      uncoveredPairs: this._uncoveredPairs,
      completions: this._completions
    };
  }
  /** Normalize `in` conditions: convert `values` arrays to Sets for O(1) lookup. */
  static normalizeCondition(t) {
    return t.operator === "in" && Array.isArray(t.values) ? { ...t, values: new Set(t.values) } : t.operator === "and" || t.operator === "or" ? { ...t, conditions: t.conditions.map(_H.normalizeCondition) } : t.operator === "not" ? { ...t, condition: _H.normalizeCondition(t.condition) } : t;
  }
  resolveConstraints() {
    const t = this.options.constraints ?? [];
    for (let e = 0; e < t.length; e++) {
      const s = _H.normalizeCondition(t[e]), i = Z(s);
      this.constraints.push({ condition: s, keys: i });
      for (const o of i) {
        let a = this.constraintsByKey.get(o);
        a || (a = /* @__PURE__ */ new Set(), this.constraintsByKey.set(o, a)), a.add(e);
      }
    }
  }
  serialize(t) {
    let e = 0;
    const s = dt();
    G(t).map(([i, o]) => {
      const a = nt(o), c = [];
      D(e, e + a).map((r) => {
        const h = s.next().value;
        c.push(h), this.parents.set(h, i), this.indices.set(h, r);
      }), this.serials.set(i, c), e += a;
    });
  }
  setIncomplete() {
    const { sorter: t = pt, salt: e = "" } = this.options, s = [], i = G(this.serials).map(([r, h]) => r), o = this.options.subModels ?? [], a = o.map((r) => new Set(r.fields)), c = (r) => a.some((h) => r.every((u) => h.has(u)));
    for (const r of V(i, this.strength)) {
      if (c(r)) continue;
      const h = D(0, this.strength).map((u) => this.serials.get(r[u]));
      for (let u of st(...h))
        s.push(u.sort(X));
    }
    for (const r of o) {
      const h = r.strength ?? this.strength;
      for (const u of V(r.fields, h)) {
        const l = D(0, h).map((f) => this.serials.get(u[f]));
        for (let f of st(...l))
          s.push(f.sort(X));
      }
    }
    for (let r of t(s, { salt: e, indices: this.indices }))
      this.incomplete.set(E(r), r);
  }
  /**
   * Try to add a candidate pair to the current row. Evaluates constraints
   * against a snapshot (row + pair) without mutating `this.row`. If all
   * constraints pass (or are unknown), the pair is committed to `this.row`
   * and `true` is returned. If any constraint definitively fails, `this.row`
   * is unchanged and `false` is returned.
   */
  setPair(t) {
    const e = this.getCandidate(t), s = new L([...this.row.entries(), ...e]), i = this.toObject(s);
    for (let o = 0; o < this.constraints.length; o++) {
      if (this.passedIndexes.has(o)) continue;
      if (O(this.constraints[o].condition, i, this.comparer) === false) return false;
    }
    if (!this.forwardCheck(s)) return false;
    for (const [o, a] of e)
      this.row.set(o, a);
    return this.markPassedConstraints(this.row), true;
  }
  consumePairs(t) {
    for (const e of this.allStrengths)
      for (let s of V([...t.values()], e)) {
        const i = E(s);
        this.incomplete.delete(i);
      }
  }
  getCandidate(t) {
    return ft(t, this.parents);
  }
  isCompatible(t) {
    let e = 0;
    for (const s of t) {
      const i = this.parents.get(s), o = this.row.get(i);
      if (typeof o > "u")
        e++;
      else if (o !== s)
        return null;
    }
    return e;
  }
  /**
   * Check whether adding `candidate` to `row` would violate any constraint.
   * Returns `true` (OK), `false` (definitively violated), or `null`
   * (some dependency is still missing — defer).
   *
   * Constraints already in `passedIndexes` are skipped.
   */
  storableCheck(t, e = this.row) {
    if (this.constraints.length === 0) return true;
    let s = null;
    for (let i = 0; i < this.constraints.length; i++) {
      if (this.passedIndexes.has(i)) continue;
      if (s === null) {
        const a = new L([...e.entries(), ...t]);
        s = this.toObject(a);
      }
      if (O(this.constraints[i].condition, s, this.comparer) === false) return false;
    }
    return true;
  }
  /**
   * Returns the number of new keys this candidate would add to `row`, or
   * `null` if the candidate is incompatible or would definitively violate a
   * constraint. `null` results from three-valued evaluation are treated
   * as "OK for now" — they will be rechecked once more keys are known.
   */
  storable(t, e = this.row) {
    let s = 0;
    for (let [o, a] of t) {
      let c = e.get(o);
      if (typeof c > "u")
        s++;
      else if (c != a)
        return null;
    }
    return this.storableCheck(t, e) === false ? null : s;
  }
  /**
   * Evaluate constraints against `row` and mark those that pass as done.
   * Returns `false` if any constraint definitively fails (= the row is
   * unsalvageable and should be abandoned), `true` otherwise.
   */
  markPassedConstraints(t) {
    if (this.constraints.length === 0) return true;
    let e = null;
    for (let s = 0; s < this.constraints.length; s++) {
      if (this.passedIndexes.has(s)) continue;
      e === null && (e = this.toObject(t));
      const i = O(this.constraints[s].condition, e, this.comparer);
      if (i === true)
        this.passedIndexes.add(s);
      else if (i === false)
        return false;
    }
    return true;
  }
  /**
   * Forward checking: given a snapshot row, propagate constraints to prune
   * domains of unfilled factors. If any factor's domain becomes empty, the
   * current assignment is unsolvable — return false.
   *
   * This is read-only: it does NOT modify this.row. It builds a temporary
   * domain map and iteratively narrows it by evaluating constraints with
   * each candidate value.
   */
  forwardCheck(t) {
    if (this.constraints.length === 0) return true;
    const e = /* @__PURE__ */ new Map();
    for (const [a, c] of this.serials.entries())
      t.has(a) || e.set(a, [...c]);
    if (e.size === 0) return true;
    const s = new Set(this.constraints.map((a, c) => c)), i = new L([...t.entries()]);
    let o = true;
    for (; o; ) {
      o = false;
      for (const [a, c] of e.entries()) {
        if (c.length === 0) return false;
        const r = this.constraintsByKey.get(a);
        if (!r) continue;
        let h = false;
        for (const l of r)
          if (s.has(l)) {
            h = true;
            break;
          }
        if (!h) continue;
        const u = [];
        for (const l of c) {
          i.set(a, l);
          const f = this.toObject(i);
          let p = true;
          for (const m of r)
            if (!this.passedIndexes.has(m) && O(this.constraints[m].condition, f, this.comparer) === false) {
              p = false;
              break;
            }
          p && u.push(l);
        }
        if (i.delete(a), u.length === 0) return false;
        if (u.length < c.length && (e.set(a, u), o = true, u.length === 1)) {
          i.set(a, u[0]), e.delete(a);
          const l = this.constraintsByKey.get(a);
          if (l)
            for (const f of l) s.add(f);
        }
        if (u.length > 1)
          for (const [l, f] of e.entries()) {
            if (l === a) continue;
            const p = this.constraintsByKey.get(l);
            if (!p) continue;
            let m = false;
            for (const b of p)
              if (r.has(b)) {
                m = true;
                break;
              }
            if (!m) continue;
            const d = /* @__PURE__ */ new Set();
            for (const b of u) {
              i.set(a, b);
              for (const v of f) {
                if (d.has(v)) continue;
                i.set(l, v);
                const S = this.toObject(i);
                let k = true;
                for (const x of p)
                  if (!this.passedIndexes.has(x) && O(this.constraints[x].condition, S, this.comparer) === false) {
                    k = false;
                    break;
                  }
                k && d.add(v);
              }
              i.delete(l);
            }
            i.delete(a);
            const g = f.filter((b) => d.has(b));
            if (g.length === 0) return false;
            if (g.length < f.length && (e.set(l, g), o = true, g.length === 1)) {
              i.set(l, g[0]), e.delete(l);
              const b = this.constraintsByKey.get(l);
              if (b)
                for (const v of b) s.add(v);
            }
          }
      }
    }
    return true;
  }
  isFilled(t) {
    return t.size === this.factorLength;
  }
  toMap(t) {
    const e = /* @__PURE__ */ new Map();
    for (let [s, i] of t.entries()) {
      const o = this.indices.get(i), a = this.indices.get(this.serials.get(s)[0]);
      e.set(s, this.factors[s][o - a]);
    }
    return e;
  }
  toObject(t) {
    const e = {};
    for (let [s, i] of this.toMap(t).entries())
      e[s] = i;
    return e;
  }
  reset() {
    this.row = new L([]), this.passedIndexes.clear();
  }
  restore() {
    const t = this.row;
    if (this.row = new L([]), this.passedIndexes.clear(), this.factorIsArray) {
      const e = this.toMap(t);
      return G(e).sort((s, i) => s[0] > i[0] ? 1 : -1).map(([s, i]) => i);
    }
    return this.toObject(t);
  }
  /**
   * Fill the remaining unfilled factors of `this.row` and check constraints.
   * Uses depth-first backtracking: each unfilled factor tries its values in
   * order (weight-sorted on the first pass). When a value causes a
   * constraint to evaluate to `false` (via three-valued `storable`), the
   * next candidate is tried; if all candidates are exhausted, the previous
   * factor is backtracked.
   *
   * Returns `true` when a valid completion is found (the row is updated in
   * place), or `false` when no valid completion exists.
   */
  /**
   * Result of close(): `true` = valid completion found; `false` = failed;
   * or an object with the conflict keys from the first failing constraint.
   */
  close() {
    const t = G(this.serials), e = [];
    for (const [r, h] of t)
      this.row.has(r) || e.push({ key: r, values: this.orderByWeight(r, h) });
    if (e.length === 0)
      return this.passedIndexes.clear(), this.markPassedConstraints(this.row), this.isComplete ? true : { conflictKeys: this.findConflictKeys() };
    const s = new L([...this.row.entries()]), i = e.length, o = new Array(i).fill(0);
    let a = 0, c = null;
    for (s.set(e[0].key, e[0].values[0]); ; ) {
      const r = e[a], h = r.values[o[a]], u = [[r.key, h]];
      if (this.storable(u, s) !== null)
        if (a === i - 1) {
          if (this.row.copy(s), this.passedIndexes.clear(), this.markPassedConstraints(this.row), this.isComplete) return true;
          c = this.findConflictKeys();
        } else {
          a++, o[a] = 0, s.set(e[a].key, e[a].values[0]);
          continue;
        }
      for (; ; ) {
        if (o[a]++, o[a] < e[a].values.length) {
          s.set(e[a].key, e[a].values[o[a]]);
          break;
        }
        if (s.delete(e[a].key), a--, a < 0)
          return this.reset(), { conflictKeys: c };
      }
    }
  }
  get strength() {
    return this.options.strength || 2;
  }
  get allStrengths() {
    const t = /* @__PURE__ */ new Set([this.strength]);
    for (const e of this.options.subModels ?? [])
      t.add(e.strength ?? this.strength);
    return [...t];
  }
  valueToSerial(t, e) {
    const s = this.factors[t];
    if (!s) return null;
    const i = s.indexOf(e);
    if (i === -1) return null;
    const o = this.serials.get(t);
    return o ? o[i] : null;
  }
  applyPreset(t) {
    const e = [];
    for (const [s, i] of G(t)) {
      const o = this.valueToSerial(s, i);
      if (o === null) return false;
      e.push([s, o]);
    }
    if (e.length === 0) return false;
    for (const [s, i] of e)
      this.row.set(s, i);
    return true;
  }
  orderByWeight(t, e) {
    const s = this.options.weights;
    if (!s) return e;
    const i = s[t];
    if (!i) return e;
    const o = this.indices.get(e[0]);
    return [...e].sort((a, c) => {
      const r = i[this.indices.get(a) - o] ?? 1;
      return (i[this.indices.get(c) - o] ?? 1) - r;
    });
  }
  get isComplete() {
    if (!this.isFilled(this.row)) return false;
    if (this.constraints.length === 0) return true;
    const t = this.toObject(this.row);
    for (let e = 0; e < this.constraints.length; e++) {
      if (this.passedIndexes.has(e)) continue;
      if (O(this.constraints[e].condition, t, this.comparer) === false) return false;
    }
    return true;
  }
  /**
   * Find the keys of the first failing constraint on the current row.
   * Returns the set of factor keys that participate in the conflict,
   * or null if the row passes all constraints.
   */
  findConflictKeys() {
    if (!this.isFilled(this.row)) return null;
    const t = this.toObject(this.row);
    for (let e = 0; e < this.constraints.length; e++)
      if (!this.passedIndexes.has(e) && O(this.constraints[e].condition, t, this.comparer) === false)
        return this.constraints[e].keys;
    return null;
  }
  /**
   * Analyse remaining incomplete pairs and identify which constraint(s)
   * make each pair infeasible. Used to build a diagnostic when throwing
   * NeverMatch.
   */
  diagnoseUncoveredPairs() {
    const t = [];
    for (const [, e] of this.incomplete.entries()) {
      const s = this.getCandidate(e), i = {};
      for (const [r, h] of s) {
        const u = this.indices.get(h), l = this.serials.get(r), f = this.indices.get(l[0]);
        i[r] = this.factors[r][u - f];
      }
      const o = new L(s), a = this.toObject(o), c = [];
      for (let r = 0; r < this.constraints.length; r++)
        O(this.constraints[r].condition, a, this.comparer) === false && c.push(r);
      if (c.length === 0) {
        const r = new Set(Object.keys(i));
        for (let h = 0; h < this.constraints.length; h++)
          for (const u of this.constraints[h].keys)
            if (r.has(u)) {
              c.push(h);
              break;
            }
      }
      t.push({ pair: i, constraints: c });
    }
    return t;
  }
  /**
   * Record which factor values were filled by close() (completion) rather
   * than by greedy. `greedyKeys` are the keys that were already in the row
   * before close() ran.
   */
  recordCompletions(t, e) {
    for (const [s, i] of t.entries()) {
      if (e.has(s)) continue;
      const o = this.indices.get(i), a = this.serials.get(s), c = this.indices.get(a[0]), r = String(this.factors[s][o - c]), h = String(s);
      this._completions[h] || (this._completions[h] = {}), this._completions[h][r] = (this._completions[h][r] ?? 0) + 1;
    }
  }
  get progress() {
    return this.stats.progress;
  }
  make() {
    const t = [...this.makeAsync()];
    return this._madeRows = t, t;
  }
  /**
   * SA post-process (single-threaded). Shrinks `rows` — defaulting to this
   * Controller's last `make()` output — reusing this Controller's `strength`,
   * `constraints`, and `comparer`, so they can never drift out of sync.
   */
  optimize(t, e) {
    return vt(this, t ?? this._madeRows ?? [], e);
  }
  /**
   * SA post-process with cooperative-island-model parallelism (opt in via
   * `tuning.workers`). Returns a Promise; falls back to a single thread when no
   * worker backend is available. Same config source as {@link optimize}.
   */
  optimizeParallel(t, e) {
    return Mt(this, t ?? this._madeRows ?? [], e);
  }
  *makeAsync() {
    const { criterion: t = gt, presets: e = [] } = this.options;
    for (const i of e) {
      if (!this.applyPreset(i)) continue;
      const o = new Set(this.row.keys());
      try {
        this.close() === true && (this.recordCompletions(this.row, o), this.consumePairs(this.row), this._rowCount++, yield this.restore());
      } catch (a) {
        if (a instanceof et)
          this.row = new L([]), this.passedIndexes.clear();
        else
          throw a;
      }
    }
    let s = 0;
    for (; this.incomplete.size; ) {
      for (let o of t(this)) {
        if (this.isFilled(this.row)) break;
        const a = E(o);
        this.row.invalidPairs.has(a) || this.setPair(o) || this.row.invalidPairs.add(a);
      }
      const i = new Set(this.row.keys());
      try {
        if (this.close() === true)
          this.recordCompletions(this.row, i), this.consumePairs(this.row), this._rowCount++, yield this.restore(), s = 0;
        else {
          if (s++, s > this.incomplete.size)
            break;
          const a = this.row.invalidPairs;
          for (const c of this.allStrengths)
            for (let r of V([...this.row.values()], c))
              a.add(E(r));
          this.reset(), this.rejected.clear();
          for (const c of a)
            this.row.invalidPairs.add(c);
        }
      } catch (o) {
        if (o instanceof et) {
          this.reset(), this.rejected.clear();
          continue;
        }
        throw o;
      }
    }
    for (const [, i] of [...this.incomplete.entries()]) {
      if (this.reset(), !this.setPair(i)) continue;
      const o = new Set(this.row.keys());
      this.close() === true ? (this.recordCompletions(this.row, o), this.consumePairs(this.row), this._rowCount++, yield this.restore()) : this.reset();
    }
    this.incomplete.size > 0 && (this._uncoveredPairs = this.diagnoseUncoveredPairs());
  }
};

export {
  et,
  At,
  H
};
