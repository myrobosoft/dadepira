// Fuzzy MCDM with triangular fuzzy numbers (l, m, u): fuzzy TOPSIS (Chen 2000) and fuzzy AHP (Buckley geometric mean).
import { normalizeWeights, rankScores, sum, type Direction, type MethodResult } from './types';

export type Tfn = [number, number, number];

/** 7-level linguistic scales (rating of an alternative on a criterion / importance of a criterion). */
export const RATING_SCALE: Record<string, Tfn> = {
  VL: [0, 0, 1], L: [0, 1, 3], ML: [1, 3, 5], M: [3, 5, 7], MH: [5, 7, 9], H: [7, 9, 10], VH: [9, 10, 10],
};
export const IMPORTANCE_SCALE: Record<string, Tfn> = {
  VL: [0, 0, 0.1], L: [0, 0.1, 0.3], ML: [0.1, 0.3, 0.5], M: [0.3, 0.5, 0.7], MH: [0.5, 0.7, 0.9], H: [0.7, 0.9, 1], VH: [0.9, 1, 1],
};

export const tfnDefuzz = (t: Tfn): number => (t[0] + t[1] + t[2]) / 3;
const mul = (a: Tfn, b: Tfn): Tfn => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const vdist = (a: Tfn, b: Tfn): number => Math.sqrt(((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2) / 3);

/** Makes sure l ≤ m ≤ u (sorts) so that a typing slip does not break the maths. */
export const tfn = (a: number, b: number, c: number): Tfn => { const s = [a, b, c].sort((x, y) => x - y); return [s[0], s[1], s[2]]; };

/** Fuzzy TOPSIS. F[i][j] = rating (TFN) of alternative i on criterion j; W[j] = importance (TFN) of criterion j. */
export function fuzzyTopsis(F: Tfn[][], W: Tfn[], dirs: Direction[]): MethodResult {
  const m = F.length, n = dirs.length;
  const V: Tfn[][] = Array.from({ length: m }, () => new Array<Tfn>(n));
  for (let j = 0; j < n; j++) {
    const uMax = Math.max(...F.map((r) => r[j][2])), lMin = Math.min(...F.map((r) => r[j][0]));
    for (let i = 0; i < m; i++) {
      const [l, md, u] = F[i][j];
      const r: Tfn = dirs[j] === 'benefit'
        ? (uMax > 0 ? [l / uMax, md / uMax, u / uMax] : [0, 0, 0])
        : [u > 0 ? lMin / u : 0, md > 0 ? lMin / md : 0, l > 0 ? lMin / l : 0].map((x) => Math.min(1, x)) as Tfn;
      V[i][j] = mul(r, W[j]);
    }
  }
  const dp = V.map((r) => sum(r.map((v) => vdist(v, [1, 1, 1]))));
  const dm = V.map((r) => sum(r.map((v) => vdist(v, [0, 0, 0]))));
  const cc = dp.map((d, i) => (d + dm[i] === 0 ? 0 : dm[i] / (d + dm[i])));
  return { method: 'fuzzy-topsis', score: cc, rank: rankScores(cc), extra: { dPlus: dp, dMinus: dm, weighted: V }, warnings: [] };
}

const inv = (t: Tfn): Tfn => [1 / t[2], 1 / t[1], 1 / t[0]];

/** Fuzzy AHP (Buckley). A[i][j] = TFN "i over j" (reciprocals are taken from the upper triangle). Returns defuzzified, normalised weights and the fuzzy weights. */
export function fuzzyAhp(A: Tfn[][]): { w: number[]; fuzzy: Tfn[] } {
  const n = A.length;
  const M: Tfn[][] = A.map((r, i) => r.map((t, j) => (i === j ? [1, 1, 1] : j > i ? t : inv(A[j][i]))));
  const g: Tfn[] = M.map((r) => [0, 1, 2].map((k) => Math.pow(r.reduce((p, t) => p * t[k], 1), 1 / n)) as Tfn);
  const tot: Tfn = [sum(g.map((t) => t[0])), sum(g.map((t) => t[1])), sum(g.map((t) => t[2]))];
  const fuzzy = g.map((t) => mul(t, inv(tot)));
  return { w: normalizeWeights(fuzzy.map(tfnDefuzz)), fuzzy };
}

/** Saaty value → TFN (v−1, v, v+1) clipped to [1, 9]; reciprocal values are handled by fuzzyAhp. */
export const saatyTfn = (v: number): Tfn => (v >= 1 ? [Math.max(1, v - 1), v, Math.min(9, v + 1)] : inv([Math.max(1, 1 / v - 1), 1 / v, Math.min(9, 1 / v + 1)]));
