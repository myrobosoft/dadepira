// Ranking methods: SAW (WSM), WASPAS, TOPSIS, VIKOR, PROMETHEE I and II, ELECTRE I and III, MOORA, COPRAS, EDAS, MABAC, CODAS, ARAS.  X[i][j], weights sum to 1, dirs per criterion.
import { col, EPS, mean, normalizeWeights, rankScores, sum, type Direction, type MethodResult } from './types';

export type NormKind = 'vector' | 'max' | 'minmax' | 'sum';

/** Normalised matrix. `max` = x/max (benefit) or min/x (cost); falls back to min–max for columns with non-positive values (reported in `warnings`). */
export function normalizeMatrix(X: number[][], dirs: Direction[], kind: NormKind): { R: number[][]; warnings: string[] } {
  const m = X.length, n = dirs.length, warnings: string[] = [];
  const R = X.map((r) => r.slice());
  for (let j = 0; j < n; j++) {
    const v = col(X, j), lo = Math.min(...v), hi = Math.max(...v);
    let k: NormKind = kind;
    if ((k === 'max' || k === 'sum') && lo <= 0) { k = 'minmax'; warnings.push(`column ${j + 1} has values ≤ 0: min–max normalisation used`); }
    for (let i = 0; i < m; i++) {
      const x = X[i][j];
      if (k === 'vector') { const nr = Math.sqrt(sum(v.map((t) => t * t))); R[i][j] = nr < EPS ? 0 : x / nr; }
      else if (k === 'max') R[i][j] = dirs[j] === 'benefit' ? x / hi : lo / x;
      else if (k === 'sum') R[i][j] = dirs[j] === 'benefit' ? x / sum(v) : (1 / x) / sum(v.map((t) => 1 / t));
      else R[i][j] = hi - lo < EPS ? 0 : dirs[j] === 'benefit' ? (x - lo) / (hi - lo) : (hi - x) / (hi - lo);
    }
  }
  return { R, warnings };
}

const result = (method: string, score: number[], higherBetter: boolean, extra: Record<string, unknown> = {}, warnings: string[] = []): MethodResult =>
  ({ method, score, rank: rankScores(score, higherBetter), extra, warnings });

/** Simple Additive Weighting (weighted sum of linearly normalised values). */
export function saw(X: number[][], w: number[], dirs: Direction[]): MethodResult {
  const { R, warnings } = normalizeMatrix(X, dirs, 'max');
  return result('saw', R.map((r) => sum(r.map((v, j) => v * w[j]))), true, { normalized: R }, warnings);
}

/** WASPAS: λ·WSM + (1−λ)·WPM (λ = 0.5 by default). */
export function waspas(X: number[][], w: number[], dirs: Direction[], lambda = 0.5): MethodResult {
  const { R, warnings } = normalizeMatrix(X, dirs, 'max');
  const q1 = R.map((r) => sum(r.map((v, j) => v * w[j])));
  const q2 = R.map((r) => r.reduce((p, v, j) => p * Math.pow(Math.max(v, 0), w[j]), 1));
  return result('waspas', q1.map((a, i) => lambda * a + (1 - lambda) * q2[i]), true, { wsm: q1, wpm: q2, lambda }, warnings);
}

/** TOPSIS: closeness to the ideal solution and distance from the anti-ideal (vector normalisation, Euclidean distance). */
export function topsis(X: number[][], w: number[], dirs: Direction[]): MethodResult {
  const { R } = normalizeMatrix(X, dirs, 'vector');
  const V = R.map((r) => r.map((v, j) => v * w[j]));
  const n = dirs.length;
  const ideal: number[] = [], anti: number[] = [];
  for (let j = 0; j < n; j++) { const v = col(V, j); const hi = Math.max(...v), lo = Math.min(...v); ideal.push(dirs[j] === 'benefit' ? hi : lo); anti.push(dirs[j] === 'benefit' ? lo : hi); }
  const dp = V.map((r) => Math.sqrt(sum(r.map((v, j) => (v - ideal[j]) ** 2))));
  const dm = V.map((r) => Math.sqrt(sum(r.map((v, j) => (v - anti[j]) ** 2))));
  return result('topsis', dp.map((d, i) => (d + dm[i] < EPS ? 0 : dm[i] / (d + dm[i]))), true, { dPlus: dp, dMinus: dm, ideal, anti });
}

/** VIKOR compromise ranking. Lower Q is better; `extra` holds S, R, Q, the two acceptance conditions and the compromise set. */
export function vikor(X: number[][], w: number[], dirs: Direction[], v = 0.5): MethodResult {
  const m = X.length, n = dirs.length;
  const best: number[] = [], worst: number[] = [];
  for (let j = 0; j < n; j++) { const c = col(X, j); const hi = Math.max(...c), lo = Math.min(...c); best.push(dirs[j] === 'benefit' ? hi : lo); worst.push(dirs[j] === 'benefit' ? lo : hi); }
  const S: number[] = [], Rr: number[] = [];
  for (let i = 0; i < m; i++) {
    const t = best.map((b, j) => (Math.abs(b - worst[j]) < EPS ? 0 : w[j] * Math.abs(b - X[i][j]) / Math.abs(b - worst[j])));
    S.push(sum(t)); Rr.push(Math.max(...t));
  }
  const sMin = Math.min(...S), sMax = Math.max(...S), rMin = Math.min(...Rr), rMax = Math.max(...Rr);
  const Q = S.map((s, i) => v * (sMax - sMin < EPS ? 0 : (s - sMin) / (sMax - sMin)) + (1 - v) * (rMax - rMin < EPS ? 0 : (Rr[i] - rMin) / (rMax - rMin)));
  const order = Q.map((_q, i) => i).sort((a, b) => Q[a] - Q[b]);
  const dq = m <= 4 ? 0.25 : 1 / (m - 1);
  const a1 = order[0], a2 = order[1];
  const c1 = Q[a2] - Q[a1] >= dq - 1e-12;
  const bestS = S[a1] <= sMin + 1e-12, bestR = Rr[a1] <= rMin + 1e-12;
  const c2 = bestS || bestR;
  let compromise = [a1];
  if (!c2) compromise = [a1, a2];
  else if (!c1) compromise = order.filter((i) => Q[i] - Q[a1] < dq - 1e-12);
  return result('vikor', Q, false, { S, R: Rr, Q, v, dq, c1, c2, compromise }, []);
}

export type PrefKind = 'usual' | 'ushape' | 'vshape' | 'level' | 'linear' | 'gaussian';
export interface Pref { kind: PrefKind; q?: number; p?: number; s?: number }

const prefValue = (pf: Pref, d: number): number => {
  if (d <= 0) return 0;
  const q = pf.q ?? 0, p = pf.p ?? 1, s = pf.s ?? 1;
  switch (pf.kind) {
    case 'usual': return 1;
    case 'ushape': return d > q ? 1 : 0;
    case 'vshape': return d >= p ? 1 : d / p;
    case 'level': return d <= q ? 0 : d <= p ? 0.5 : 1;
    case 'linear': return d <= q ? 0 : d >= p ? 1 : (d - q) / (p - q);
    case 'gaussian': return 1 - Math.exp(-(d * d) / (2 * s * s));
  }
};

/** PROMETHEE II (net outranking flow). Without preference functions each criterion gets a V-shape with p = its range (no parameters to guess). */
export function promethee2(X: number[][], w: number[], dirs: Direction[], prefs?: Pref[]): MethodResult {
  const m = X.length, n = dirs.length;
  const pf: Pref[] = dirs.map((_, j) => prefs?.[j] ?? { kind: 'vshape', p: Math.max(EPS, Math.max(...col(X, j)) - Math.min(...col(X, j))) });
  const pi = Array.from({ length: m }, () => new Array(m).fill(0));
  for (let i = 0; i < m; i++) for (let k = 0; k < m; k++) {
    if (i === k) continue;
    let t = 0;
    for (let j = 0; j < n; j++) t += w[j] * prefValue(pf[j], dirs[j] === 'benefit' ? X[i][j] - X[k][j] : X[k][j] - X[i][j]);
    pi[i][k] = t;
  }
  const plus = pi.map((r) => sum(r) / (m - 1));
  const minus = pi.map((_, i) => sum(pi.map((r) => r[i])) / (m - 1));
  return result('promethee', plus.map((p, i) => p - minus[i]), true, { phiPlus: plus, phiMinus: minus, pi, prefs: pf });
}

/** ELECTRE I: concordance/discordance → outranking relation, kernel (alternatives nobody outranks) and a net-outranking-count ranking. Thresholds default to the matrix means. */
export function electre1(X: number[][], w: number[], dirs: Direction[], opts: { c?: number; d?: number } = {}): MethodResult {
  const m = X.length, n = dirs.length;
  const { R } = normalizeMatrix(X, dirs, 'vector');
  const V = R.map((r) => r.map((v, j) => v * w[j]));
  const C = Array.from({ length: m }, () => new Array(m).fill(0));
  const D = Array.from({ length: m }, () => new Array(m).fill(0));
  for (let i = 0; i < m; i++) for (let k = 0; k < m; k++) {
    if (i === k) continue;
    let c = 0, num = 0, den = 0;
    for (let j = 0; j < n; j++) {
      const a = dirs[j] === 'benefit' ? V[i][j] : -V[i][j], b = dirs[j] === 'benefit' ? V[k][j] : -V[k][j];
      if (a >= b - EPS) c += w[j]; else num = Math.max(num, b - a);
      den = Math.max(den, Math.abs(a - b));
    }
    C[i][k] = c; D[i][k] = den < EPS ? 0 : num / den;
  }
  const off = <T,>(M: number[][], f: (v: number) => T): T[] => M.flatMap((r, i) => r.filter((_, k) => k !== i).map(f));
  const cBar = opts.c ?? mean(off(C, (v) => v)), dBar = opts.d ?? mean(off(D, (v) => v));
  const E = C.map((r, i) => r.map((c, k) => (i !== k && c >= cBar - 1e-12 && D[i][k] <= dBar + 1e-12 ? 1 : 0)));
  const outs = E.map((r) => sum(r)), ins = E.map((_, i) => sum(E.map((r) => r[i])));
  const kernel = ins.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
  return result('electre', outs.map((o, i) => o - ins[i]), true, { concordance: C, discordance: D, outranking: E, cBar, dBar, kernel });
}

/** Pairwise relation matrix from two flows / two preorders: 1 = row beats column, 0 = no, and `inc` lists incomparable pairs. */
function partialOrder(better: (a: number, b: number) => 'P' | 'Q' | 'I' | 'R', m: number) {
  const P = Array.from({ length: m }, () => new Array(m).fill(0));
  const inc: [number, number][] = [], ind: [number, number][] = [];
  for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) {
    if (a === b) continue;
    const r = better(a, b);
    if (r === 'P') P[a][b] = 1;
    else if (r === 'R' && a < b) inc.push([a, b]);
    else if (r === 'I' && a < b) ind.push([a, b]);
  }
  return { P, incomparable: inc, indifferent: ind, score: P.map((r, a) => sum(r) - sum(P.map((x) => x[a]))) };
}

/**
 * PROMETHEE I: the partial ranking from the two flows. a outranks b when φ⁺(a) ≥ φ⁺(b) and φ⁻(a) ≤ φ⁻(b) with at least one strict;
 * equal in both = indifferent; otherwise incomparable. The score is "alternatives it outranks − alternatives that outrank it".
 */
export function promethee1(X: number[][], w: number[], dirs: Direction[], prefs?: Pref[]): MethodResult {
  const base = promethee2(X, w, dirs, prefs);
  const plus = base.extra.phiPlus as number[], minus = base.extra.phiMinus as number[];
  const t = 1e-9, m = X.length;
  const po = partialOrder((a, b) => {
    const geP = plus[a] >= plus[b] - t, leM = minus[a] <= minus[b] + t, eqP = Math.abs(plus[a] - plus[b]) <= t, eqM = Math.abs(minus[a] - minus[b]) <= t;
    if (eqP && eqM) return 'I';
    if (geP && leM) return 'P';
    if (plus[b] >= plus[a] - t && minus[b] <= minus[a] + t) return 'Q';
    return 'R';
  }, m);
  return result('promethee1', po.score, true, { phiPlus: plus, phiMinus: minus, pi: base.extra.pi, outranks: po.P, incomparable: po.incomparable, indifferent: po.indifferent, prefs: base.extra.prefs });
}

/** ELECTRE III thresholds as a share of each criterion's range (q = indifference, p = preference, v = veto; v ≥ p, 0 = no veto). */
export interface E3Options { q?: number; p?: number; v?: number }

/**
 * ELECTRE III: credibility of "a is at least as good as b" from concordance with indifference/preference thresholds and veto,
 * then the classical ascending and descending distillations; their intersection is a partial preorder.
 * Score = alternatives it precedes − alternatives that precede it.
 */
export function electre3(X: number[][], w: number[], dirs: Direction[], o: E3Options = {}): MethodResult {
  const m = X.length, n = dirs.length;
  const qf = o.q ?? 0.05, pf = Math.max(o.p ?? 0.2, qf + 1e-9), vf = o.v ?? 0.6;
  const rng = dirs.map((_, j) => Math.max(EPS, Math.max(...col(X, j)) - Math.min(...col(X, j))));
  const q = rng.map((r) => qf * r), p = rng.map((r) => pf * r), v = rng.map((r) => (vf > 0 ? Math.max(vf, pf + 1e-9) * r : Infinity));
  const sigma = Array.from({ length: m }, () => new Array(m).fill(0));
  for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) {
    if (a === b) { sigma[a][b] = 1; continue; }
    let C = 0;
    const dj: number[] = [];
    for (let j = 0; j < n; j++) {
      const d = dirs[j] === 'benefit' ? X[b][j] - X[a][j] : X[a][j] - X[b][j]; // how much b beats a
      C += w[j] * (d <= q[j] ? 1 : d >= p[j] ? 0 : (p[j] - d) / (p[j] - q[j]));
      dj.push(d <= p[j] ? 0 : d >= v[j] ? 1 : (d - p[j]) / (v[j] - p[j]));
    }
    let s = C;
    for (const d of dj) if (d > C) s *= (1 - d) / (1 - C);
    sigma[a][b] = s;
  }
  const sFn = (l: number) => 0.3 - 0.15 * l;
  /** one distillation: returns class index per alternative, 0 = first class (best for descending, worst for ascending → mapped to rank later) */
  const distil = (desc: boolean): number[] => {
    let remaining = Array.from({ length: m }, (_, i) => i);
    const classes: number[][] = [];
    while (remaining.length) {
      let D = remaining.slice();
      let lam = Math.max(...D.flatMap((a) => D.filter((b) => b !== a).map((b) => sigma[a][b])), 0);
      while (D.length > 1) {
        const cut = lam - sFn(lam);
        const cand = D.flatMap((a) => D.filter((b) => b !== a).map((b) => sigma[a][b])).filter((x) => x < cut - 1e-12);
        if (!cand.length) break;
        lam = Math.max(...cand);
        const beats = (a: number, b: number) => sigma[a][b] > lam && sigma[a][b] - sigma[b][a] > sFn(sigma[a][b]);
        const qual = new Map(D.map((a) => [a, D.filter((b) => b !== a && beats(a, b)).length - D.filter((b) => b !== a && beats(b, a)).length] as const));
        const target = desc ? Math.max(...qual.values()) : Math.min(...qual.values());
        D = D.filter((a) => qual.get(a) === target);
      }
      classes.push(D);
      remaining = remaining.filter((a) => !D.includes(a));
    }
    const pos = new Array(m).fill(0);
    classes.forEach((c, k) => c.forEach((a) => { pos[a] = k; }));
    return pos;
  };
  const down = distil(true); // 0 = best first
  const upRaw = distil(false); // 0 = worst extracted first
  const upMax = Math.max(...upRaw);
  const up = upRaw.map((k) => upMax - k); // 0 = best
  const po = partialOrder((a, b) => {
    if (down[a] === down[b] && up[a] === up[b]) return 'I';
    if (down[a] <= down[b] && up[a] <= up[b]) return 'P';
    if (down[b] <= down[a] && up[b] <= up[a]) return 'Q';
    return 'R';
  }, m);
  return result('electre3', po.score, true, { credibility: sigma, descending: down.map((k) => k + 1), ascending: up.map((k) => k + 1), outranks: po.P, incomparable: po.incomparable, indifferent: po.indifferent, thresholds: { q, p, v: v.map((x) => (Number.isFinite(x) ? x : 0)) } });
}

/** Columns with values ≤ 0 are shifted so their minimum becomes 1 (methods built on ratios need positive numbers); reports it. */
function positive(X: number[][]): { P: number[][]; warnings: string[] } {
  const warnings: string[] = [];
  const P = X.map((r) => r.slice());
  for (let j = 0; j < (X[0]?.length ?? 0); j++) {
    const lo = Math.min(...col(X, j));
    if (lo <= 0) { warnings.push(`column ${j + 1} has values ≤ 0: shifted so its minimum is 1`); for (const r of P) r[j] += 1 - lo; }
  }
  return { P, warnings };
}

/** MOORA (ratio system): vector-normalise, then Σ weighted benefit − Σ weighted cost. */
export function moora(X: number[][], w: number[], dirs: Direction[]): MethodResult {
  const { R } = normalizeMatrix(X, dirs, 'vector');
  const y = R.map((r) => sum(r.map((v, j) => (dirs[j] === 'benefit' ? 1 : -1) * v * w[j])));
  return result('moora', y, true);
}

/** COPRAS: Q = S⁺ + (min S⁻ · ΣS⁻) / (S⁻ · Σ(min S⁻ / S⁻)); `extra.utility` is Q as a percentage of the best. */
export function copras(X: number[][], w: number[], dirs: Direction[]): MethodResult {
  const { P, warnings } = positive(X);
  const m = P.length;
  const tot = P[0].map((_, j) => sum(col(P, j)));
  const Sp: number[] = [], Sm: number[] = [];
  for (let i = 0; i < m; i++) {
    let a = 0, b = 0;
    P[i].forEach((v, j) => { const d = (v / tot[j]) * w[j]; if (dirs[j] === 'benefit') a += d; else b += d; });
    Sp.push(a); Sm.push(b);
  }
  const minM = Math.min(...Sm), sumM = sum(Sm);
  const k = Sm.every((v) => v < EPS) ? 0 : sum(Sm.map((v) => minM / v));
  const Q = Sp.map((a, i) => (k === 0 ? a : a + (minM * sumM) / (Sm[i] * k)));
  const qMax = Math.max(...Q);
  return result('copras', Q, true, { sPlus: Sp, sMinus: Sm, utility: Q.map((q) => (qMax < EPS ? 0 : (100 * q) / qMax)) }, warnings);
}

/** EDAS: distance from the average solution (positive / negative distances), appraisal score AS ∈ [0, 1]. */
export function edas(X: number[][], w: number[], dirs: Direction[]): MethodResult {
  const { P, warnings } = positive(X);
  const m = P.length;
  const av = P[0].map((_, j) => mean(col(P, j)));
  const SP: number[] = [], SN: number[] = [];
  for (let i = 0; i < m; i++) {
    let a = 0, b = 0;
    P[i].forEach((v, j) => {
      const up = Math.max(0, v - av[j]) / av[j], dn = Math.max(0, av[j] - v) / av[j];
      a += w[j] * (dirs[j] === 'benefit' ? up : dn); b += w[j] * (dirs[j] === 'benefit' ? dn : up);
    });
    SP.push(a); SN.push(b);
  }
  const mp = Math.max(...SP), mn = Math.max(...SN);
  const NSP = SP.map((v) => (mp < EPS ? 0 : v / mp)), NSN = SN.map((v) => 1 - (mn < EPS ? 0 : v / mn));
  return result('edas', NSP.map((a, i) => (a + NSN[i]) / 2), true, { SP, SN, NSP, NSN }, warnings);
}

/** MABAC: distance of every alternative from the border approximation area (geometric mean of the weighted matrix). */
export function mabac(X: number[][], w: number[], dirs: Direction[]): MethodResult {
  const { R } = normalizeMatrix(X, dirs, 'minmax');
  const m = X.length;
  const V = R.map((r) => r.map((v, j) => w[j] * (v + 1)));
  const G = V[0].map((_, j) => Math.exp(sum(col(V, j).map((v) => Math.log(Math.max(v, EPS)))) / m));
  const Q = V.map((r) => r.map((v, j) => v - G[j]));
  return result('mabac', Q.map((r) => sum(r)), true, { border: G, distance: Q });
}

/** CODAS: Euclidean and taxicab distance from the negative-ideal solution, compared pairwise (threshold τ = 0.02). */
export function codas(X: number[][], w: number[], dirs: Direction[], tau = 0.02): MethodResult {
  const { R, warnings } = normalizeMatrix(X, dirs, 'max');
  const V = R.map((r) => r.map((v, j) => v * w[j]));
  const ni = V[0].map((_, j) => Math.min(...col(V, j)));
  const Ed = V.map((r) => Math.sqrt(sum(r.map((v, j) => (v - ni[j]) ** 2))));
  const Td = V.map((r) => sum(r.map((v, j) => Math.abs(v - ni[j]))));
  const m = X.length;
  const H = Ed.map((e, i) => {
    let h = 0;
    for (let k = 0; k < m; k++) { const de = e - Ed[k]; h += de + (Math.abs(de) >= tau ? 1 : 0) * (Td[i] - Td[k]); }
    return h;
  });
  return result('codas', H, true, { euclid: Ed, taxicab: Td, tau }, warnings);
}

/** ARAS: utility degree K = S_i / S_0 against the optimal alternative (cost columns enter as 1/x). */
export function aras(X: number[][], w: number[], dirs: Direction[]): MethodResult {
  const { P, warnings } = positive(X);
  const n = dirs.length;
  const opt = Array.from({ length: n }, (_, j) => (dirs[j] === 'benefit' ? Math.max(...col(P, j)) : Math.min(...col(P, j))));
  const A = [opt, ...P].map((r) => r.map((v, j) => (dirs[j] === 'benefit' ? v : 1 / v)));
  const tot = Array.from({ length: n }, (_, j) => sum(col(A, j)));
  const S = A.map((r) => sum(r.map((v, j) => (v / tot[j]) * w[j])));
  return result('aras', S.slice(1).map((s) => s / S[0]), true, { S, optimal: opt }, warnings);
}

export type MethodId = 'saw' | 'waspas' | 'topsis' | 'vikor' | 'promethee' | 'promethee1' | 'electre' | 'electre3' | 'moora' | 'copras' | 'edas' | 'mabac' | 'codas' | 'aras';
export interface MethodOptions { lambda?: number; v?: number; prefs?: Pref[]; c?: number; d?: number; e3?: E3Options }

export function runMethod(id: MethodId, X: number[][], weights: number[], dirs: Direction[], o: MethodOptions = {}): MethodResult {
  const w = normalizeWeights(weights);
  switch (id) {
    case 'saw': return saw(X, w, dirs);
    case 'waspas': return waspas(X, w, dirs, o.lambda ?? 0.5);
    case 'topsis': return topsis(X, w, dirs);
    case 'vikor': return vikor(X, w, dirs, o.v ?? 0.5);
    case 'promethee': return promethee2(X, w, dirs, o.prefs);
    case 'electre': return electre1(X, w, dirs, { c: o.c, d: o.d });
    case 'promethee1': return promethee1(X, w, dirs, o.prefs);
    case 'electre3': return electre3(X, w, dirs, o.e3);
    case 'moora': return moora(X, w, dirs);
    case 'copras': return copras(X, w, dirs);
    case 'edas': return edas(X, w, dirs);
    case 'mabac': return mabac(X, w, dirs);
    case 'codas': return codas(X, w, dirs);
    case 'aras': return aras(X, w, dirs);
  }
}

export const METHOD_IDS: MethodId[] = ['saw', 'waspas', 'topsis', 'vikor', 'promethee', 'promethee1', 'electre', 'electre3', 'moora', 'copras', 'edas', 'mabac', 'codas', 'aras'];

/** Alternatives that no other alternative beats on every criterion (Pareto front). */
export function paretoFront(X: number[][], dirs: Direction[]): number[] {
  const better = (a: number[], b: number[]) => a.every((v, j) => (dirs[j] === 'benefit' ? v >= b[j] : v <= b[j])) && a.some((v, j) => (dirs[j] === 'benefit' ? v > b[j] : v < b[j]));
  return X.map((_r, i) => i).filter((i) => !X.some((o, k) => k !== i && better(o, X[i])));
}
