/** vector-math.ts — small numeric helpers for dense retrieval. */

/** Dot product; equals cosine similarity when both inputs are L2-normalized. */
export function dot(a: number[], b: number[]): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i];
    const y = b[i];
    if (x === undefined || y === undefined) break;
    s += x * y;
  }
  return s;
}
