// A saved multi-criteria decision (what the user fills in) and the function that solves it end to end.
import { ahpAggregate, kendallW, ahpWeights, bwmWeights, checkPairwise, criticWeights, dematelWeights, entropyWeights, equalWeights, merecWeights, rankWeights, swaraWeights, type RankKind } from './weights';
import { fuzzyAhp, fuzzyTopsis, saatyTfn, IMPORTANCE_SCALE, RATING_SCALE, type Tfn } from './fuzzy';
import { METHOD_IDS, paretoFront, runMethod, type MethodId, type MethodOptions, type Pref } from './methods';
import { compareMethods, monteCarlo, weightSweep, type Agreement, type MonteCarlo, type Sweep } from './sensitivity';
import { normalizeWeights, validateProblem, type Direction, type Issue, type MethodResult, type Problem } from './types';

export type WeightMethod = 'manual' | 'equal' | 'entropy' | 'critic' | 'ahp' | 'bwm' | 'fuzzy-ahp' | 'ahp-group' | 'merec' | 'swara' | 'roc' | 'dematel';

export interface DecisionCriterion { name: string; dir: Direction; unit?: string }

export interface DecisionDef {
  id: string;
  name: string;
  note?: string;
  alts: string[];
  crit: DecisionCriterion[];
  /** matrix[i][j]; null = not filled in yet */
  X: (number | null)[][];
  weighting: {
    method: WeightMethod;
    manual: number[];
    /** full reciprocal pairwise matrix (n × n) */
    ahp: number[][];
    bwm: { best: number; worst: number; bo: number[]; ow: number[] };
    /** Group AHP: one pairwise matrix per expert (combined by weighted geometric mean). */
    experts?: { name: string; weight: number; ahp: number[][] }[];
    /** SWARA: criteria from most to least important, and each one's comparative importance s (0–1) against the one before it. */
    swara?: { order: number[]; s: number[] };
    /** ROC / rank sum / rank reciprocal: rank of each criterion (1 = most important; equal ranks share). */
    ranks?: number[];
    rankKind?: RankKind;
    /** DEMATEL: direct-influence matrix, 0 (none) … 4 (very high); row i influences column j. */
    dematel?: number[][];
  };
  methods: MethodId[];
  primary: MethodId;
  params: { lambda: number; v: number; prefs?: Pref[]; c?: number; d?: number; /** ELECTRE III thresholds as a share of each criterion's range */ e3q?: number; e3p?: number; e3v?: number };
  sens: { runs: number; weightSd: number; dataSd: number; seed: number };
  /** Linguistic ratings (VL…VH) per alternative × criterion and importance per criterion for fuzzy TOPSIS. */
  fuzzy?: { ratings: string[][]; importance: string[] };
  /** Excel export: recalculate formulas automatically (default) or only on F9. */
  calc?: 'auto' | 'manual';
  /** Where the matrix came from, so it can be refreshed. */
  source?: { table: string; altCol: string; critCols: string[] };
  /** A decision tree (EMV roll-back). When present the decision is shown as a tree, not as a criteria matrix. */
  tree?: import('./decisionTree').TreeDef;
}

export const newDecisionId = (): string => 'dc_' + Math.random().toString(36).slice(2, 9);

const identity = (n: number): number[][] => Array.from({ length: n }, () => new Array<number>(n).fill(1));

/** Keeps every array of a decision consistent with the number of alternatives/criteria (after rows or columns were added/removed). */
export function normalizeDecision(d: DecisionDef): DecisionDef {
  const m = d.alts.length, n = d.crit.length;
  const X = Array.from({ length: m }, (_, i) => Array.from({ length: n }, (_, j) => d.X[i]?.[j] ?? null));
  const manual = Array.from({ length: n }, (_, j) => d.weighting.manual[j] ?? 1);
  let ahp = d.weighting.ahp;
  if (ahp.length !== n || ahp.some((r) => r.length !== n)) {
    const base = identity(n);
    for (let i = 0; i < Math.min(n, ahp.length); i++) for (let j = 0; j < Math.min(n, ahp.length); j++) base[i][j] = ahp[i]?.[j] ?? 1;
    ahp = base;
  }
  const fit = (A: number[][]): number[][] => { if (A.length === n && A.every((r) => r.length === n)) return A; const base = identity(n); for (let i = 0; i < Math.min(n, A.length); i++) for (let j = 0; j < Math.min(n, A.length); j++) base[i][j] = A[i]?.[j] ?? 1; return base; };
  const experts = d.weighting.experts?.map((e) => ({ ...e, ahp: fit(e.ahp) }));
  const b = d.weighting.bwm;
  const swara = d.weighting.swara ? { order: fitOrder(d.weighting.swara.order, n), s: Array.from({ length: n }, (_, j) => d.weighting.swara!.s[j] ?? 0) } : undefined;
  const ranks = d.weighting.ranks ? Array.from({ length: n }, (_, j) => d.weighting.ranks![j] ?? j + 1) : undefined;
  const dematel = d.weighting.dematel ? Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : d.weighting.dematel![i]?.[j] ?? 0))) : undefined;
  const bwm = { best: Math.min(b.best, n - 1), worst: Math.min(b.worst, n - 1), bo: Array.from({ length: n }, (_, j) => b.bo[j] ?? 1), ow: Array.from({ length: n }, (_, j) => b.ow[j] ?? 1) };
  const fuzzy = d.fuzzy ? { ratings: Array.from({ length: m }, (_, i) => Array.from({ length: n }, (_, j) => d.fuzzy!.ratings[i]?.[j] ?? '')), importance: Array.from({ length: n }, (_, j) => d.fuzzy!.importance[j] ?? '') } : undefined;
  return { ...d, X, weighting: { ...d.weighting, manual, ahp, bwm, ...(experts ? { experts } : {}), ...(swara ? { swara } : {}), ...(ranks ? { ranks } : {}), ...(dematel ? { dematel } : {}) }, fuzzy };
}

/** A permutation of 0…n−1 that keeps the given order where it is valid and appends what is missing. */
function fitOrder(order: number[], n: number): number[] {
  const seen = new Set<number>(), out: number[] = [];
  for (const j of order) if (Number.isInteger(j) && j >= 0 && j < n && !seen.has(j)) { seen.add(j); out.push(j); }
  for (let j = 0; j < n; j++) if (!seen.has(j)) out.push(j);
  return out;
}

export function blankDecision(name = ''): DecisionDef {
  return normalizeDecision({
    id: newDecisionId(), name, alts: ['A', 'B', 'C'], crit: [{ name: 'C1', dir: 'benefit' }, { name: 'C2', dir: 'cost' }, { name: 'C3', dir: 'benefit' }],
    X: [], weighting: { method: 'equal', manual: [], ahp: [], bwm: { best: 0, worst: 1, bo: [], ow: [] } },
    methods: ['saw', 'topsis', 'vikor', 'promethee'], primary: 'topsis', params: { lambda: 0.5, v: 0.5 }, sens: { runs: 2000, weightSd: 0.2, dataSd: 0.05, seed: 1 },
  });
}

export interface WeightInfo { w: number[]; method: WeightMethod; cr?: number; consistent?: boolean; xi?: number; lambdaMax?: number; fuzzyW?: Tfn[]; experts?: { name: string; w: number[]; cr: number; consistent: boolean }[]; agreement?: number; dematel?: { prominence: number[]; relation: number[] }; warnings: string[] }

const filled = (X: (number | null)[][]): number[][] => X.map((r) => r.map((v) => (v === null || !Number.isFinite(v) ? NaN : v)));

/** Weights from the chosen method. Any problem is reported in `warnings` and falls back to equal weights. */
export function computeWeights(d: DecisionDef): WeightInfo {
  const n = d.crit.length, warnings: string[] = [];
  const fallback = (msg: string): WeightInfo => ({ w: equalWeights(n), method: 'equal', warnings: [...warnings, msg] });
  const dirs = d.crit.map((c) => c.dir);
  const X = filled(d.X);
  const dataOk = X.length >= 2 && X.every((r) => r.every(Number.isFinite));
  switch (d.weighting.method) {
    case 'equal': return { w: equalWeights(n), method: 'equal', warnings };
    case 'manual': {
      const raw = d.weighting.manual;
      if (raw.length !== n || raw.some((v) => !Number.isFinite(v) || v < 0) || raw.every((v) => v === 0)) return fallback('manual weights are not valid numbers ≥ 0');
      return { w: normalizeWeights(raw), method: 'manual', warnings };
    }
    case 'entropy': return dataOk ? { w: entropyWeights(X), method: 'entropy', warnings } : fallback('entropy weights need a complete matrix');
    case 'critic': return dataOk ? { w: criticWeights(X, dirs), method: 'critic', warnings } : fallback('CRITIC weights need a complete matrix');
    case 'ahp': {
      const bad = checkPairwise(d.weighting.ahp);
      if (bad.length) return fallback(bad[0]);
      const r = ahpWeights(d.weighting.ahp);
      if (!r.consistent) warnings.push(`AHP consistency ratio ${r.cr.toFixed(3)} is above 0.1: revisit the comparisons`);
      return { w: r.w, method: 'ahp', cr: r.cr, consistent: r.consistent, lambdaMax: r.lambdaMax, warnings };
    }
    case 'fuzzy-ahp': {
      const bad = checkPairwise(d.weighting.ahp);
      if (bad.length) return fallback(bad[0]);
      const A: Tfn[][] = d.weighting.ahp.map((r, i) => r.map((v, j) => (j > i ? saatyTfn(v) : i === j ? [1, 1, 1] as Tfn : [1, 1, 1] as Tfn)));
      const f = fuzzyAhp(A);
      const crisp = ahpWeights(d.weighting.ahp);
      return { w: f.w, method: 'fuzzy-ahp', cr: crisp.cr, consistent: crisp.consistent, fuzzyW: f.fuzzy, warnings };
    }
    case 'ahp-group': {
      const ex = d.weighting.experts ?? [];
      if (ex.length < 2) return fallback('group AHP needs at least two experts');
      for (const e of ex) { const bad = checkPairwise(e.ahp); if (bad.length) return fallback(`${e.name || 'expert'}: ${bad[0]}`); }
      const per = ex.map((e) => ({ e, r: ahpWeights(e.ahp) }));
      const agg = ahpAggregate(ex.map((e) => e.ahp), ex.map((e) => e.weight));
      const g = ahpWeights(agg);
      for (const { e, r } of per) if (!r.consistent) warnings.push(`${e.name || 'expert'}: consistency ratio ${r.cr.toFixed(3)} is above 0.1`);
      const agreement = kendallW(per.map((x) => x.r.w));
      if (agreement < 0.5) warnings.push(`the experts disagree on the order of the criteria (Kendall W = ${agreement.toFixed(2)}): discuss before relying on the combined weights`);
      return { w: g.w, method: 'ahp-group', cr: g.cr, consistent: g.consistent, lambdaMax: g.lambdaMax, experts: per.map(({ e, r }) => ({ name: e.name, w: r.w, cr: r.cr, consistent: r.consistent })), agreement, warnings };
    }
    case 'merec': return dataOk ? { w: merecWeights(X, dirs), method: 'merec', warnings } : fallback('MEREC weights need a complete matrix');
    case 'swara': {
      const sw = d.weighting.swara;
      if (!sw) return fallback('SWARA: put the criteria in order of importance and give the comparative importance of each');
      if (sw.s.some((v, j) => j !== sw.order[0] && (!Number.isFinite(v) || v < 0 || v > 1))) return fallback('SWARA: comparative importance must be a number between 0 and 1');
      return { w: swaraWeights(sw.order, sw.s), method: 'swara', warnings };
    }
    case 'roc': {
      const rk = d.weighting.ranks;
      if (!rk || rk.length !== n || rk.some((v) => !Number.isFinite(v))) return fallback('rank weights need a rank for every criterion');
      return { w: rankWeights(rk, d.weighting.rankKind ?? 'roc'), method: 'roc', warnings };
    }
    case 'dematel': {
      const z = d.weighting.dematel;
      if (!z) return fallback('DEMATEL: fill in how strongly each criterion influences the others');
      const r = dematelWeights(z);
      if ('error' in r) return fallback(r.error);
      return { w: r.w, method: 'dematel', dematel: { prominence: r.prominence, relation: r.relation }, warnings };
    }
    case 'bwm': {
      const b = d.weighting.bwm;
      const r = bwmWeights(n, b.best, b.worst, b.bo, b.ow);
      if ('error' in r) return fallback(r.error);
      if (!r.consistent) warnings.push(`BWM consistency ratio ${r.cr.toFixed(3)} is above 0.1: revisit the comparisons`);
      return { w: r.w, method: 'bwm', cr: r.cr, consistent: r.consistent, xi: r.xi, warnings };
    }
  }
}

export interface RankRow { index: number; name: string; rank: number; score: number; consensusRank: number; borda: number; wins: number; pBest?: number; meanRank?: number; pareto: boolean }

export interface DecisionResult {
  ok: boolean;
  issues: Issue[];
  problem?: Problem;
  weights?: WeightInfo;
  results: Partial<Record<MethodId, MethodResult>>;
  primary?: MethodResult;
  agreement?: Agreement;
  pareto: number[];
  mc?: MonteCarlo;
  sweeps?: Sweep[];
  fuzzy?: MethodResult;
  rows: RankRow[];
}

export interface SolveOptions { monteCarlo?: boolean; sweeps?: boolean }

export function methodOptions(d: DecisionDef): MethodOptions { return { lambda: d.params.lambda, v: d.params.v, prefs: d.params.prefs, c: d.params.c, d: d.params.d, e3: { q: d.params.e3q, p: d.params.e3p, v: d.params.e3v } }; }

/** Runs everything the Results page shows. Never throws: problems are returned as `issues`. */
export function solveDecision(d0: DecisionDef, o: SolveOptions = {}): DecisionResult {
  const d = normalizeDecision(d0);
  const problem: Problem = { alts: d.alts, crit: d.crit.map((c) => ({ name: c.name, dir: c.dir })), X: filled(d.X) };
  const issues = validateProblem(problem);
  const empty: DecisionResult = { ok: false, issues, results: {}, pareto: [], rows: [] };
  if (issues.some((i) => i.level === 'error')) return empty;
  const weights = computeWeights(d);
  weights.warnings.forEach((m) => issues.push({ level: 'warn', msg: m }));
  const dirs = problem.crit.map((c) => c.dir), opt = methodOptions(d);
  const ids = Array.from(new Set<MethodId>([d.primary, ...d.methods])).filter((x) => METHOD_IDS.includes(x));
  const results: DecisionResult['results'] = {};
  for (const id of ids) { const r = runMethod(id, problem.X, weights.w, dirs, opt); results[id] = r; r.warnings.forEach((m) => issues.push({ level: 'warn', msg: `${id}: ${m}` })); }
  const primary = results[d.primary] as MethodResult;
  const agreement = compareMethods(problem.X, weights.w, dirs, ids, opt);
  const pareto = paretoFront(problem.X, dirs);
  const mc = o.monteCarlo === false ? undefined : monteCarlo(problem.X, weights.w, dirs, d.primary, { runs: d.sens.runs, weightSd: d.sens.weightSd, dataSd: d.sens.dataSd, seed: d.sens.seed, options: opt });
  const sweeps = o.sweeps === false ? undefined : dirs.map((_, j) => weightSweep(problem.X, weights.w, dirs, d.primary, j, 21, opt));
  let fuzzy: MethodResult | undefined;
  if (d.fuzzy && d.fuzzy.importance.every((c) => IMPORTANCE_SCALE[c]) && d.fuzzy.ratings.every((r) => r.every((c) => RATING_SCALE[c]))) {
    fuzzy = fuzzyTopsis(d.fuzzy.ratings.map((r) => r.map((c) => RATING_SCALE[c])), d.fuzzy.importance.map((c) => IMPORTANCE_SCALE[c]), dirs);
  }
  const rows: RankRow[] = d.alts.map((name, i) => ({
    index: i, name, rank: primary.rank[i], score: primary.score[i], consensusRank: agreement.consensusRank[i], borda: agreement.borda[i], wins: agreement.wins[i],
    pBest: mc?.pBest[i], meanRank: mc?.meanRank[i], pareto: pareto.includes(i),
  })).sort((a, b) => a.rank - b.rank || a.index - b.index);
  return { ok: true, issues, problem, weights, results, primary, agreement, pareto, mc, sweeps, fuzzy, rows };
}

/** Parses "1,234.5", "۱٬۲۳۴٫۵" (Persian/Arabic digits) or a number. Returns null when it is not a number. */
export function parseNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/[٬,\s]/g, '').replace(/٫/g, '.');
  if (t === '' || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return null;
  return Number(t);
}

/** Alternatives and matrix from a data table (first column = names unless altCol is given). */
export function matrixFromTable(columns: string[], rows: unknown[][], altCol: string, critCols: string[]): { alts: string[]; X: (number | null)[][]; skipped: number } {
  const ai = columns.indexOf(altCol), cj = critCols.map((c) => columns.indexOf(c));
  if (ai < 0 || cj.some((j) => j < 0)) return { alts: [], X: [], skipped: 0 };
  const alts: string[] = [], X: (number | null)[][] = [];
  let skipped = 0;
  for (const r of rows) {
    const name = String(r[ai] ?? '').trim();
    if (!name) { skipped++; continue; }
    alts.push(name); X.push(cj.map((j) => parseNumber(r[j])));
  }
  return { alts, X, skipped };
}

/**
 * Re-reads the matrix from the table the decision was imported from. Criteria keep their type, unit and weights by name;
 * new alternatives are added, removed ones dropped. Returns null when there is no source or it cannot be read.
 */
export function refreshFromSource(d: DecisionDef, tables: { name: string; columns: { name: string }[]; rows: unknown[][] }[]): { next: DecisionDef; changed: boolean; reason?: string } | null {
  const src = d.source;
  if (!src) return null;
  const t = tables.find((x) => x.name === src.table);
  if (!t) return null;
  const cols = t.columns.map((c) => c.name);
  const critCols = src.critCols.filter((c) => cols.includes(c));
  if (!cols.includes(src.altCol) || critCols.length < 2) return null;
  const m = matrixFromTable(cols, t.rows, src.altCol, critCols);
  if (m.alts.length < 2) return null;
  const oldIdx = new Map(d.crit.map((c, j) => [c.name, j]));
  const crit = critCols.map((c) => d.crit[oldIdx.get(c) ?? -1] ?? { name: c, dir: 'benefit' as Direction });
  const manual = critCols.map((c) => d.weighting.manual[oldIdx.get(c) ?? -1] ?? 1);
  const keep = critCols.map((c) => oldIdx.get(c));
  const ahp = critCols.map((_, i) => critCols.map((__, j) => (keep[i] !== undefined && keep[j] !== undefined ? d.weighting.ahp[keep[i]!]?.[keep[j]!] ?? 1 : 1)));
  const same = JSON.stringify([d.alts, d.X, d.crit.map((c) => c.name)]) === JSON.stringify([m.alts, m.X, critCols]);
  const next = normalizeDecision({ ...d, alts: m.alts, crit, X: m.X, source: { ...src, critCols }, weighting: { ...d.weighting, manual, ahp, bwm: critCols.length === d.crit.length && critCols.every((c, j) => d.crit[j].name === c) ? d.weighting.bwm : { best: 0, worst: 1, bo: [], ow: [] } }, fuzzy: undefined });
  return { next, changed: !same };
}
