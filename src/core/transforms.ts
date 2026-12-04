// Column transforms for analysis: standardize, rescale, log/sqrt/Box-Cox, binning. Each makes a NEW column; the source stays.
import type { Cell, Column, Table } from './types';

export type TransformKind = 'zscore' | 'minmax' | 'log' | 'log10' | 'sqrt' | 'boxcox' | 'rank' | 'binWidth' | 'binQuantile';
export const TRANSFORMS: TransformKind[] = ['zscore', 'minmax', 'log', 'log10', 'sqrt', 'boxcox', 'rank', 'binWidth', 'binQuantile'];
export type TransformError = 'not_numeric' | 'few_values' | 'not_positive' | 'negative' | 'constant' | 'bad_bins' | 'name_used';
export interface TransformOut { column: Column; values: Cell[]; note?: string }

const isN = (v: Cell): v is number => typeof v === 'number' && Number.isFinite(v);
const suffix: Record<TransformKind, string> = { zscore: 'z', minmax: 'scaled', log: 'ln', log10: 'log10', sqrt: 'sqrt', boxcox: 'boxcox', rank: 'rank', binWidth: 'bin', binQuantile: 'qbin' };

function boxcoxT(x: number, l: number): number { return Math.abs(l) < 1e-12 ? Math.log(x) : (x ** l - 1) / l; }
/** λ maximising the Box-Cox profile log-likelihood (grid −3…3, step 0.01 then refined). */
export function boxcoxLambda(xs: number[]): number {
  const n = xs.length, sl = xs.reduce((a, x) => a + Math.log(x), 0);
  const ll = (l: number) => { const y = xs.map((x) => boxcoxT(x, l)); const m = y.reduce((a, b) => a + b, 0) / n; const v = y.reduce((a, b) => a + (b - m) ** 2, 0) / n; return v <= 0 ? -Infinity : -(n / 2) * Math.log(v) + (l - 1) * sl; };
  let best = 0, bl = -Infinity;
  for (let i = -300; i <= 300; i++) { const l = i / 100, v = ll(l); if (v > bl) { bl = v; best = l; } }
  return best;
}

function quantile(sorted: number[], p: number): number { const h = (sorted.length - 1) * p, lo = Math.floor(h), hi = Math.ceil(h); return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo); }
const r6 = (x: number) => Math.round(x * 1e9) / 1e9;

export function transformColumn(table: Table, col: number, kind: TransformKind, bins = 5): TransformOut | { error: TransformError } {
  const c = table.columns[col];
  if (c.type !== 'integer' && c.type !== 'real') return { error: 'not_numeric' };
  const xs = table.rows.map((r) => r[col]).filter(isN);
  if (xs.length < 2) return { error: 'few_values' };
  const name = `${c.name}_${suffix[kind]}`;
  const map = (f: (x: number) => number): Cell[] => table.rows.map((r) => (isN(r[col]) ? f(r[col] as number) : null));
  const real = (values: Cell[], note?: string): TransformOut => ({ column: { name, type: 'real' }, values, note });
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  switch (kind) {
    case 'zscore': { const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1)); if (!(sd > 0)) return { error: 'constant' }; return real(map((x) => (x - mean) / sd)); }
    case 'minmax': { const lo = Math.min(...xs), hi = Math.max(...xs); if (hi === lo) return { error: 'constant' }; return real(map((x) => (x - lo) / (hi - lo))); }
    case 'log': case 'log10': if (xs.some((x) => x <= 0)) return { error: 'not_positive' }; return real(map(kind === 'log' ? Math.log : Math.log10));
    case 'sqrt': if (xs.some((x) => x < 0)) return { error: 'negative' }; return real(map(Math.sqrt));
    case 'boxcox': { if (xs.some((x) => x <= 0)) return { error: 'not_positive' }; const l = boxcoxLambda(xs); return real(map((x) => boxcoxT(x, l)), `λ = ${r6(l)}`); }
    case 'rank': { // average rank for ties
      const idx = table.rows.map((r, i) => (isN(r[col]) ? i : -1)).filter((i) => i >= 0).sort((a, b) => (table.rows[a][col] as number) - (table.rows[b][col] as number));
      const rk = new Map<number, number>();
      for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && table.rows[idx[j + 1]][col] === table.rows[idx[i]][col]) j++; for (let k = i; k <= j; k++) rk.set(idx[k], (i + j) / 2 + 1); i = j + 1; }
      return real(table.rows.map((_, i) => rk.get(i) ?? null));
    }
    case 'binWidth': case 'binQuantile': {
      if (!Number.isInteger(bins) || bins < 2 || bins > 100) return { error: 'bad_bins' };
      const s = [...xs].sort((a, b) => a - b);
      const edges = kind === 'binWidth' ? Array.from({ length: bins + 1 }, (_, i) => s[0] + ((s[s.length - 1] - s[0]) * i) / bins) : Array.from({ length: bins + 1 }, (_, i) => quantile(s, i / bins));
      if (edges[edges.length - 1] === edges[0]) return { error: 'constant' };
      const lab = (i: number) => `${i + 1}: ${r6(edges[i])}–${r6(edges[i + 1])}`;
      const at = (x: number) => { for (let i = 0; i < bins; i++) if (x <= edges[i + 1]) return i; return bins - 1; };
      return { column: { name, type: 'text' }, values: map((x) => lab(at(x)) as unknown as number) };
    }
  }
}

/** Table with the transformed column added right after the source column. */
export function addTransformed(table: Table, col: number, kind: TransformKind, bins = 5): { table: Table; note?: string } | { error: TransformError } {
  const r = transformColumn(table, col, kind, bins);
  if ('error' in r) return r;
  if (table.columns.some((c) => c.name === r.column.name)) return { error: 'name_used' };
  const columns = [...table.columns.slice(0, col + 1), r.column, ...table.columns.slice(col + 1)];
  const rows = table.rows.map((row, i) => [...row.slice(0, col + 1), r.values[i], ...row.slice(col + 1)]);
  return { table: { ...table, columns, rows }, note: r.note };
}
