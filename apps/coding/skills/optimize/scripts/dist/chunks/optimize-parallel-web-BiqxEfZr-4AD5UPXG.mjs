import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  At
} from "./chunk-TBPU2GFV.mjs";
import "./chunk-JO3HUCP3.mjs";

// node_modules/covertable/dist/optimize-parallel-web-BiqxEfZr.js
var U = `
  self.onmessage = async (e) => {
    const { modulePath, params } = e.data;
    try {
      const mod = await import(modulePath);
      const res = mod.__workerReduce(params,
        (rows, elapsedMs) => self.postMessage({ t: 'p', rows, elapsedMs }));
      self.postMessage({ t: 'd', res });
    } catch (err) {
      self.postMessage({ t: 'e', e: String((err && err.stack) || err) });
    }
  };
`;
async function _(m, R, a, o, b, f, i, M) {
  const c = globalThis, A = M ?? import.meta.url, w = c.URL.createObjectURL(new c.Blob([U], { type: "text/javascript" })), n = new Int32Array(new SharedArrayBuffer((3 + a + 1) * 4)), p = new Uint8Array(new SharedArrayBuffer(a * o));
  Atomics.store(n, 0, a);
  for (let e = 0; e < a; e++) {
    const l = e * o, s = m.intRows[e];
    for (let t = 0; t < o; t++) p[l + t] = s[t];
  }
  i && (i.aborted ? Atomics.store(n, 2, 1) : i.addEventListener("abort", () => Atomics.store(n, 2, 1), { once: true }));
  let u = 1 / 0;
  try {
    await Promise.all(
      R.map(
        (e) => new Promise((l) => {
          let s = false;
          const t = () => {
            s || (s = true, l(), d.terminate());
          }, S = {
            ctrl: n,
            best: p,
            maxN: a,
            K: o,
            patience: b,
            isScout: e.isScout === true
          }, g = {
            ...m,
            seed: e.seed,
            minCollateralSamples: e.minCollateralSamples,
            targetedMoveRate: e.targetedMoveRate,
            coop: S
          }, d = new c.Worker(w, { type: "module" });
          d.onmessage = (k) => {
            const r = k.data;
            r.t === "p" ? r.rows < u && (u = r.rows, f == null || f({ rows: r.rows, elapsedMs: r.elapsedMs })) : (r.t === "d" || r.t === "e") && t();
          }, d.onerror = () => t(), d.postMessage({ modulePath: A, params: g });
        })
      )
    );
  } finally {
    c.URL.revokeObjectURL(w);
  }
  const h = Atomics.load(n, 0), y = [];
  for (let e = 0; e < h; e++) {
    const l = e * o, s = new Array(o);
    for (let t = 0; t < o; t++) s[t] = p[l + t];
    y.push(s);
  }
  return y;
}
export {
  At as __workerReduce,
  _ as runCooperative
};
