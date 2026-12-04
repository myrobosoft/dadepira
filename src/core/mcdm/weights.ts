// Criteria weights: equal, entropy, CRITIC (from data) and AHP, BWM (from judgements).
import { simplex } from './lp';
import { col, EPS, mean, normalizeWeights, sum, type Direction } from './types';

export const equalWeights = (n: number): number[] => new Array(n).fill(1 / n);

/** Shannon-entropy weights: a criterion whose values differ more between alternatives carries more information. */
export function entropyWeights(X: number[][]): number[] {
  const m = X.length, n = X[0]?.length ?? 0;
  if (m < 2 || n === 0) return equalWeights(n);
  const d: number[] = [];
  for (let j = 0; j < n; j++) {
    let v = col(X, j);
    const lo = Math.min(...v);
    if (lo <= 0) v = v.map((x) => x - lo + 1e-9); // shift so that every value is positive
    const s = sum(v);
    const p = v.map((x) => x / s);
    const e = -p.reduce((t, q) => t + (q > 0 ? q * Math.log(q) : 0), 0) / Math.log(m);
    d.push(Math.max(0, 1 - e));
  }
  return sum(d) < EPS ? equalWeights(n) : normalizeWeights(d);
}

const minmax = (v: number[], dir: Direction): number[] => {
  const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo;
  return v.map((x) => (r < EPS ? 0 : dir === 'benefit' ? (x - lo) / r : (hi - x) / r));
};

const pearson = (a: number[], b: number[]): number => {
  const ma = mean(a), mb = mean(b);
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
  return saa < EPS || sbb < EPS ? 0 : sab / Math.sqrt(saa * sbb);
};

/** CRITIC (Diakoulaki 1995): contrast (standard deviation) × conflict (1 − correlation with the other criteria). */
export function criticWeights(X: number[][], dirs: Direction[]): number[] {
  const n = dirs.length;
  if (X.length < 2) return equalWeights(n);
  const N = dirs.map((d, j) => minmax(col(X, j), d));
  const sd = N.map((v) => { const mu = mean(v); return Math.sqrt(mean(v.map((x) => (x - mu) ** 2))); }); // population SD
  const C = N.map((v, j) => sd[j] * sum(N.map((u, k) => (k === j ? 0 : 1 - pearson(v, u)))));
  return sum(C) < EPS ? equalWeights(n) : normalizeWeights(C);
}

// ------------------------------------------------------------------ AHP
const RI = [0, 0, 0.58, 0.9, 1.12, 1.24, 1.32, 1.41, 1.45, 1.49, 1.51, 1.48, 1.56, 1.57, 1.59];

export interface AhpResult { w: number[]; lambdaMax: number; ci: number; cr: number; consistent: boolean }

/** Builds a reciprocal matrix from judgements [i, j, value] meaning "i is `value` times as important as j" (Saaty 1–9 or its inverse). */
export function pairwiseMatrix(n: number, judgements: [number, number, number][]): number[][] {
  const A = Array.from({ length: n }, () => new Array<number>(n).fill(1));
  for (const [i, j, v] of judgements) { if (i === j || !(v > 0)) continue; A[i][j] = v; A[j][i] = 1 / v; }
  return A;
}

/** Problems with a pairwise matrix (empty list = fine). */
export function checkPairwise(A: number[][]): string[] {
  const out: string[] = [];
  const n = A.length;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (!(A[i][j] > 0) || !Number.isFinite(A[i][j])) out.push(`entry ${i + 1},${j + 1} must be a positive number`);
    else if (i === j && Math.abs(A[i][j] - 1) > 1e-9) out.push(`diagonal entry ${i + 1} must be 1`);
    else if (j > i && Math.abs(A[i][j] * A[j][i] - 1) > 1e-6) out.push(`entries ${i + 1},${j + 1} and ${j + 1},${i + 1} must be reciprocal`);
  }
  return out;
}

/** AHP priorities by the principal eigenvector (power iteration) with Saaty's consistency ratio (CR < 0.1 is acceptable). */
export function ahpWeights(A: number[][]): AhpResult {
  const n = A.length;
  let w = new Array(n).fill(1 / n);
  for (let it = 0; it < 2000; it++) {
    const y = A.map((r) => sum(r.map((a, j) => a * w[j])));
    const s = sum(y);
    const nw = y.map((v) => v / s);
    const d = Math.max(...nw.map((v, i) => Math.abs(v - w[i])));
    w = nw;
    if (d < 1e-14) break;
  }
  const Aw = A.map((r) => sum(r.map((a, j) => a * w[j])));
  const lambdaMax = mean(Aw.map((v, i) => v / w[i]));
  const ci = n > 1 ? (lambdaMax - n) / (n - 1) : 0;
  const ri = RI[Math.min(n, RI.length) - 1] ?? 1.59;
  const cr = n <= 2 || ri === 0 ? 0 : Math.max(0, ci) / ri;
  return { w, lambdaMax, ci, cr, consistent: cr < 0.1 };
}

/** Geometric-mean (row) method: simpler alternative to the eigenvector. */
export function ahpGeometric(A: number[][]): number[] {
  return normalizeWeights(A.map((r) => Math.exp(mean(r.map(Math.log)))));
}

/** Group AHP: the element-wise geometric mean of several experts' matrices (AIJ). */
export function ahpAggregate(mats: number[][][], expertWeights?: number[]): number[][] {
  const n = mats[0].length;
  const w = expertWeights && expertWeights.length === mats.length && expertWeights.every((x) => x >= 0) && expertWeights.some((x) => x > 0) ? expertWeights : mats.map(() => 1);
  const tot = sum(w);
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => Math.exp(sum(mats.map((M, k) => w[k] * Math.log(M[i][j]))) / tot)));
}

/** Kendall's W (coefficient of concordance, 0 = no agreement, 1 = identical rankings) of several weight vectors. */
export function kendallW(vectors: number[][]): number {
  const m = vectors.length, n = vectors[0]?.length ?? 0;
  if (m < 2 || n < 2) return 1;
  const ranks = vectors.map((v) => v.map((x) => 1 + v.filter((y) => y > x).length)); // competition ranks, 1 = largest (no tie correction)
  const tot = Array.from({ length: n }, (_, j) => sum(ranks.map((r) => r[j])));
  const mt = mean(tot);
  const s = sum(tot.map((t) => (t - mt) ** 2));
  return (12 * s) / (m * m * (n ** 3 - n));
}

// ------------------------------------------------------------------ BWM
const BWM_CI = [0, 0, 0.44, 1.0, 1.63, 2.3, 3.0, 3.73, 4.47, 5.23]; // by a_BW = 1…9 (index = value)

export interface BwmResult { w: number[]; xi: number; cr: number; consistent: boolean }

/** Best-Worst Method (Rezaei 2015, linear model). `best`, `worst` = criterion indexes; `bo[j]` = how much the best is preferred to j (1–9); `ow[j]` = how much j is preferred to the worst. */
export function bwmWeights(n: number, best: number, worst: number, bo: number[], ow: number[]): BwmResult | { error: string } {
  if (best === worst) return { error: 'best and worst criterion must differ' };
  if (n < 3) return { error: 'BWM needs at least 3 criteria' };
  for (let j = 0; j < n; j++) if (!(bo[j] >= 1 && bo[j] <= 9) || !(ow[j] >= 1 && ow[j] <= 9)) return { error: 'comparisons must be between 1 and 9' };
  // variables: w_0…w_{n-1}, ξ.  minimise ξ
  const rows: { a: number[]; op: '<=' | '='; b: number }[] = [];
  const row = (): number[] => new Array(n + 1).fill(0);
  for (let j = 0; j < n; j++) {
    if (j !== best) { // |w_B − a_Bj w_j| ≤ ξ
      const r1 = row(); r1[best] = 1; r1[j] = -bo[j]; r1[n] = -1; rows.push({ a: r1, op: '<=', b: 0 });
      const r2 = row(); r2[best] = -1; r2[j] = bo[j]; r2[n] = -1; rows.push({ a: r2, op: '<=', b: 0 });
    }
    if (j !== worst) { // |w_j − a_jW w_W| ≤ ξ
      const r1 = row(); r1[j] = 1; r1[worst] = -ow[j]; r1[n] = -1; rows.push({ a: r1, op: '<=', b: 0 });
      const r2 = row(); r2[j] = -1; r2[worst] = ow[j]; r2[n] = -1; rows.push({ a: r2, op: '<=', b: 0 });
    }
  }
  const eq = row(); for (let j = 0; j < n; j++) eq[j] = 1; rows.push({ a: eq, op: '=', b: 1 });
  const c = row(); c[n] = 1;
  const r = simplex(c, rows);
  if (!r.ok) return { error: 'the comparisons cannot be solved' };
  const w = normalizeWeights(r.x.slice(0, n));
  const xi = Math.max(0, r.x[n]);
  const abw = Math.round(bo[worst]);
  const ci = BWM_CI[Math.max(1, Math.min(9, abw))];
  const cr = ci > 0 ? xi / ci : 0;
  return { w, xi, cr, consistent: cr < 0.1 };
}

/** MEREC: a criterion matters when removing it changes the overall performance of the alternatives a lot (log measure, values ≤ 0 are shifted to start at 1). */
export function merecWeights(X: number[][], dirs: Direction[]): number[] {
  const m = X.length, n = X[0]?.length ?? 0;
  if (m < 2 || n < 2) return equalWeights(n);
  const P = X.map((r) => r.slice());
  for (let j = 0; j < n; j++) { const lo = Math.min(...col(X, j)); if (lo <= 0) for (const r of P) r[j] += 1 - lo; }
  const lo = Array.from({ length: n }, (_, j) => Math.min(...col(P, j))), hi = Array.from({ length: n }, (_, j) => Math.max(...col(P, j)));
  const L = P.map((r) => r.map((v, j) => Math.abs(Math.log(dirs[j] === 'benefit' ? lo[j] / v : v / hi[j]))));
  const S = L.map((r) => Math.log(1 + sum(r) / n));
  const E = Array.from({ length: n }, (_, j) => sum(L.map((r, i) => Math.abs(Math.log(1 + (sum(r) - r[j]) / n) - S[i]))));
  return sum(E) < EPS ? equalWeights(n) : normalizeWeights(E);
}

/** SWARA: `order` lists criteria from most to least important; s[j] = how much less important criterion j is than the one before it (0–1; ignored for the first). */
export function swaraWeights(order: number[], s: number[]): number[] {
  const n = s.length, q = new Array<number>(n).fill(0);
  let prev = 1;
  order.forEach((j, pos) => { q[j] = pos === 0 ? 1 : prev / ((s[j] ?? 0) + 1); prev = q[j]; });
  return normalizeWeights(q);
}

export type RankKind = 'roc' | 'rs' | 'rr';
/** Weights from ranks (1 = most important): rank-order centroid, rank sum or rank reciprocal. Tied criteria share the average weight of their positions. */
export function rankWeights(ranks: number[], kind: RankKind = 'roc'): number[] {
  const n = ranks.length;
  if (n === 0) return [];
  const base = Array.from({ length: n }, (_, k) => {
    const i = k + 1;
    if (kind === 'roc') { let t = 0; for (let q = i; q <= n; q++) t += 1 / q; return t / n; }
    if (kind === 'rs') return (2 * (n + 1 - i)) / (n * (n + 1));
    return 1 / i;
  });
  const order = ranks.map((_, j) => j).sort((a, b) => ranks[a] - ranks[b] || a - b);
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < n;) {
    let j = i;
    while (j + 1 < n && ranks[order[j + 1]] === ranks[order[i]]) j++;
    const avg = mean(base.slice(i, j + 1));
    for (let k = i; k <= j; k++) out[order[k]] = avg;
    i = j + 1;
  }
  return normalizeWeights(out);
}

export interface DematelResult { w: number[]; prominence: number[]; relation: number[]; total: number[][] }
/** DEMATEL: from the direct-influence matrix Z (0 = none … 4 = very high; diagonal ignored) to the total-influence matrix T = N(I−N)⁻¹ and weights √((r+c)² + (r−c)²). */
export function dematelWeights(Z: number[][]): DematelResult | { error: string } {
  const n = Z.length;
  if (n < 2 || Z.some((r) => r.length !== n)) return { error: 'DEMATEL needs a square influence matrix with at least two criteria' };
  const A = Z.map((r, i) => r.map((v, j) => (i === j ? 0 : v)));
  if (A.some((r) => r.some((v) => !Number.isFinite(v) || v < 0))) return { error: 'DEMATEL influences must be numbers ≥ 0' };
  const s = Math.max(...A.map((r) => sum(r)), ...Array.from({ length: n }, (_, j) => sum(col(A, j))));
  if (s < EPS) return { error: 'DEMATEL: all influences are zero' };
  const N = A.map((r) => r.map((v) => v / s));
  // T = N (I − N)^-1 by Gauss–Jordan on [I − N | N]ᵀ-free form: solve (I − N)ᵀ Tᵀ = Nᵀ
  const M = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0) - N[j][i]), ...Array.from({ length: n }, (_, j) => N[j][i])]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return { error: 'DEMATEL: the influence matrix is degenerate (every row and column sums to the same maximum)' };
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c];
    for (let k = 0; k < 2 * n; k++) M[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f !== 0) for (let k = 0; k < 2 * n; k++) M[r][k] -= f * M[c][k]; }
  }
  const T = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => M[j][n + i]));
  const r = T.map((row) => sum(row)), c = Array.from({ length: n }, (_, j) => sum(col(T, j)));
  const w = r.map((ri, i) => Math.hypot(ri + c[i], ri - c[i]));
  return { w: normalizeWeights(w), prominence: r.map((ri, i) => ri + c[i]), relation: r.map((ri, i) => ri - c[i]), total: T };
}
