// Multi-criteria decision making (MCDM): shared types. All modules in this folder are pure (no DOM, no store).
export type Direction = 'benefit' | 'cost';

export interface Criterion { name: string; dir: Direction }

/** X[i][j] = value of alternative i on criterion j. */
export interface Problem { alts: string[]; crit: Criterion[]; X: number[][] }

export interface MethodResult {
  method: string;
  /** one score per alternative (what the method ranks by) */
  score: number[];
  /** 1 = best; equal scores share a rank */
  rank: number[];
  /** method-specific details (matrices, S/R/Q, flows …) */
  extra: Record<string, unknown>;
  warnings: string[];
}

export const EPS = 1e-12;

export const sum = (a: number[]): number => a.reduce((s, v) => s + v, 0);
export const mean = (a: number[]): number => (a.length ? sum(a) / a.length : 0);
export const col = (X: number[][], j: number): number[] => X.map((r) => r[j]);
export const nAlts = (p: Problem): number => p.X.length;
export const nCrit = (p: Problem): number => p.crit.length;

/** Competition ranking (1,2,2,4). `higherBetter` = larger score is better. */
export function rankScores(score: number[], higherBetter = true): number[] {
  return score.map((s) => 1 + score.filter((t) => (higherBetter ? t > s + 1e-12 : t < s - 1e-12)).length);
}

/** Weights → positive numbers summing to 1; if they cannot be used, equal weights. */
export function normalizeWeights(w: number[]): number[] {
  const ok = w.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const s = sum(ok);
  return s > 0 ? ok.map((v) => v / s) : w.map(() => 1 / w.length);
}

export interface Issue { level: 'error' | 'warn'; msg: string }

/** Checks a decision matrix before any method runs. */
export function validateProblem(p: Problem): Issue[] {
  const out: Issue[] = [];
  if (p.X.length < 2) out.push({ level: 'error', msg: 'at least 2 alternatives' });
  if (p.crit.length < 2) out.push({ level: 'error', msg: 'at least 2 criteria' });
  if (p.alts.length !== p.X.length) out.push({ level: 'error', msg: 'alternative names and matrix rows differ' });
  p.X.forEach((r, i) => {
    if (r.length !== p.crit.length) out.push({ level: 'error', msg: `row ${i + 1} has ${r.length} values, expected ${p.crit.length}` });
    r.forEach((v, j) => { if (typeof v !== 'number' || !Number.isFinite(v)) out.push({ level: 'error', msg: `missing or non-numeric value: ${p.alts[i]} / ${p.crit[j]?.name ?? j + 1}` }); });
  });
  if (!out.some((x) => x.level === 'error')) {
    p.crit.forEach((c, j) => { const v = col(p.X, j); if (Math.max(...v) - Math.min(...v) < EPS) out.push({ level: 'warn', msg: `criterion "${c.name}" has the same value for every alternative (it cannot change the ranking)` }); });
    const seen = new Set<string>();
    p.alts.forEach((a) => { if (seen.has(a)) out.push({ level: 'warn', msg: `duplicate alternative name "${a}"` }); seen.add(a); });
  }
  return out;
}
