import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  At
} from "./chunk-TBPU2GFV.mjs";
import "./chunk-JO3HUCP3.mjs";

// node_modules/covertable/dist/optimize-parallel-node-B1mSwYfF.js
var R = `
  const { parentPort, workerData } = require('worker_threads');
  (async () => {
    try {
      const mod = await import(workerData.modulePath);
      const res = mod.__workerReduce(workerData.params,
        (rows, elapsedMs) => parentPort.postMessage({ t: 'p', rows, elapsedMs }));
      parentPort.postMessage({ t: 'd', res });
    } catch (e) {
      parentPort.postMessage({ t: 'e', e: String((e && e.stack) || e) });
    }
  })();
`;
async function P(p, m, a, r, _, i, w, k) {
  const { Worker: y } = await Promise.resolve().then(() => b), M = k ?? import.meta.url, n = new Int32Array(new SharedArrayBuffer((3 + a + 1) * 4)), d = new Uint8Array(new SharedArrayBuffer(a * r));
  Atomics.store(n, 0, a);
  for (let e = 0; e < a; e++) {
    const c = e * r, o = p.intRows[e];
    for (let t = 0; t < r; t++) d[c + t] = o[t];
  }
  w && (w.aborted ? Atomics.store(n, 2, 1) : w.addEventListener("abort", () => Atomics.store(n, 2, 1), { once: true }));
  let f = 1 / 0;
  await Promise.all(
    m.map(
      (e) => new Promise((c) => {
        let o = false;
        const t = () => {
          o || (o = true, c(), l.terminate());
        }, A = {
          ctrl: n,
          best: d,
          maxN: a,
          K: r,
          patience: _,
          isScout: e.isScout === true
        }, h = {
          ...p,
          seed: e.seed,
          minCollateralSamples: e.minCollateralSamples,
          targetedMoveRate: e.targetedMoveRate,
          coop: A
        }, l = new y(R, { eval: true, workerData: { modulePath: M, params: h } });
        l.on("message", (s) => {
          s.t === "p" ? s.rows < f && (f = s.rows, i == null || i({ rows: s.rows, elapsedMs: s.elapsedMs })) : (s.t === "d" || s.t === "e") && t();
        }), l.on("error", () => t()), l.on("exit", () => t());
      })
    )
  );
  const S = Atomics.load(n, 0), u = [];
  for (let e = 0; e < S; e++) {
    const c = e * r, o = new Array(r);
    for (let t = 0; t < r; t++) o[t] = d[c + t];
    u.push(o);
  }
  return u;
}
var b = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null
}, Symbol.toStringTag, { value: "Module" }));
export {
  At as __workerReduce,
  P as runCooperative
};
