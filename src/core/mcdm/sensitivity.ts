// Robustness of a decision: Monte-Carlo perturbation of weights/data, one-at-a-time weight sweep, agreement between methods.
import { runMethod, type MethodId, type MethodOptions } from './methods';
import { mean, normalizeWeights, rankScores, sum, type Direction } from './types';

/** Small seeded generator (mulberry32) so a result can be reproduced. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

export interface MonteCarlo { runs: number; rankProb: number[][]; meanRank: number[]; sdRank: number[]; pBest: number[]; order: number[] }

/** Re-ranks `runs` times with weights multiplied by exp(N(0, weightSd)) and data by (1 + N(0, dataSd)). rankProb[i][r] = share of runs where alternative i had rank r+1. */
export function monteCarlo(X: number[][], weights: number[], dirs: Direction[], method: MethodId, o: { runs?: number; weightSd?: number; dataSd?: number; seed?: number; options?: MethodOptions } = {}): MonteCarlo {
  const runs = Math.max(10, Math.min(20000, o.runs ?? 2000)), wsd = o.weightSd ?? 0.2, dsd = o.dataSd ?? 0.05, r = rng(o.seed ?? 1);
  const m = X.length;
  const counts = Array.from({ length: m }, () => new Array(m).fill(0));
  const rankSum = new Array(m).fill(0), rankSq = new Array(m).fill(0);
  for (let t = 0; t < runs; t++) {
    const w = normalizeWeights(weights.map((v) => v * Math.exp(wsd * gauss(r))));
    const Xp = X.map((row) => row.map((v) => v * (1 + dsd * gauss(r))));
    const rk = runMethod(method, Xp, w, dirs, o.options).rank;
    // ties share the better rank; clamp for safety
    rk.forEach((k, i) => { const c = Math.min(m, Math.max(1, k)); counts[i][c - 1]++; rankSum[i] += c; rankSq[i] += c * c; });
  }
  const meanRank = rankSum.map((s) => s / runs);
  const sdRank = rankSq.map((s, i) => Math.sqrt(Math.max(0, s / runs - meanRank[i] ** 2)));
  const rankProb = counts.map((c) => c.map((v) => v / runs));
  const order = meanRank.map((_, i) => i).sort((a, b) => meanRank[a] - meanRank[b]);
  return { runs, rankProb, meanRank, sdRank, pBest: rankProb.map((p) => p[0]), order };
}

export interface Sweep { t: number[]; scores: number[][]; winner: number[]; switches: { t: number; from: number; to: number }[] }

/** Sets criterion j's weight to t (0…1) and rescales the others proportionally; records the scores and the winner at each step. */
export function weightSweep(X: number[][], weights: number[], dirs: Direction[], method: MethodId, j: number, steps = 21, options?: MethodOptions): Sweep {
  const base = normalizeWeights(weights), rest = sum(base) - base[j];
  const t: number[] = [], scores: number[][] = [], winner: number[] = [];
  const higher = method !== 'vikor';
  for (let s = 0; s < steps; s++) {
    const tj = s / (steps - 1);
    const w = base.map((v, k) => (k === j ? tj : rest > 0 ? (v / rest) * (1 - tj) : (1 - tj) / (base.length - 1)));
    const res = runMethod(method, X, w, dirs, options);
    t.push(tj); scores.push(res.score);
    const rk = rankScores(res.score, higher);
    winner.push(rk.indexOf(1));
  }
  const switches: Sweep['switches'] = [];
  for (let s = 1; s < steps; s++) if (winner[s] !== winner[s - 1]) switches.push({ t: (t[s] + t[s - 1]) / 2, from: winner[s - 1], to: winner[s] });
  return { t, scores, winner, switches };
}

export function spearman(a: number[], b: number[]): number {
  const n = a.length; if (n < 2) return 1;
  const d2 = sum(a.map((v, i) => (v - b[i]) ** 2));
  return 1 - (6 * d2) / (n * (n * n - 1));
}
export function kendall(a: number[], b: number[]): number {
  let c = 0, d = 0;
  for (let i = 0; i < a.length; i++) for (let k = i + 1; k < a.length; k++) { const s = Math.sign(a[i] - a[k]) * Math.sign(b[i] - b[k]); if (s > 0) c++; else if (s < 0) d++; }
  const tot = (a.length * (a.length - 1)) / 2;
  return tot === 0 ? 1 : (c - d) / tot;
}

export interface Agreement { methods: MethodId[]; ranks: number[][]; spearman: number[][]; kendall: number[][]; borda: number[]; consensusRank: number[]; wins: number[] }

/** Runs several methods on the same data and weights; reports rank correlations and a Borda (mean rank) consensus. */
export function compareMethods(X: number[][], weights: number[], dirs: Direction[], methods: MethodId[], options?: MethodOptions): Agreement {
  const ranks = methods.map((id) => runMethod(id, X, weights, dirs, options).rank);
  const sp = ranks.map((a) => ranks.map((b) => spearman(a, b)));
  const kd = ranks.map((a) => ranks.map((b) => kendall(a, b)));
  const borda = X.map((_, i) => mean(ranks.map((r) => r[i])));
  return { methods, ranks, spearman: sp, kendall: kd, borda, consensusRank: rankScores(borda, false), wins: X.map((_, i) => ranks.filter((r) => r[i] === 1).length) };
}
